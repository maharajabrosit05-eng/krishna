import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import Swal from 'sweetalert2';

import {
  ReceiptLayoutConfig,
  PaperSize,
  SlipType,
  PreviewMode,
  DocumentType,
  KOTStationRouting,
  ReceiptCounterRouting
} from './models/print-studio.model';
import { DEFAULT_RECEIPT_LAYOUT } from './models/thermal-presets.data';
import { PrintStudioService } from './services/print-studio.service';
import { KitchenService } from '../masters/kitchen/kitchen.service';
import { CounterService } from '../masters/counter/counter.service';
import { BranchService } from '../masters/branch/branch.service';
import { sanitizeLayoutForTemplateSave } from '../../core/printing/branch-print-extras';
import { PrinterService } from '../masters/printer/printer.service';
import { ElectronSpoolerService } from '../../core/printing/electron-spooler.service';
import { DualPrintEngineService } from '../../core/printing/engines/dual-print-engine.service';
import { KOTPrintParams } from '../../core/printing/models/printing.model';

import { ThermalDesignerComponent } from './components/thermal-designer/thermal-designer.component';
import { LiveThermalPreviewComponent } from './components/live-thermal-preview/live-thermal-preview.component';
// import { KotRoutingMatrixComponent } from './components/kot-routing-matrix/kot-routing-matrix.component';
import { ReceiptCounterMatrixComponent } from './components/receipt-counter-matrix/receipt-counter-matrix.component';

@Component({
  selector: 'app-print-studio',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ThermalDesignerComponent,
    LiveThermalPreviewComponent,
    // KotRoutingMatrixComponent,
    ReceiptCounterMatrixComponent
  ],
  templateUrl: './print-studio.component.html',
  styleUrls: ['./print-studio.component.scss']
})
export class PrintStudioComponent implements OnInit, OnDestroy {
  // Active top navigation tab
  activeTab: 'receipt' | 'printers' = 'receipt';

  // Sub-tab under Printers & Paper: 'receipt' | 'kot'
  printerSubTab: 'receipt' | 'kot' = 'receipt';

  // Sub-document types
  documentTypes: DocumentType[] = [
    'Sale bill',
    'Quotation',
    'Estimate',
    'Sale Order',
    'Sales Return',
    'Delivery Challan'
  ];
  selectedDocType: DocumentType = 'Sale bill';

  // Active Layout State
  layout: ReceiptLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));

  // Preview State
  previewPaperSize: PaperSize = '80mm-48';
  activeSlip: SlipType = 'Bill';
  previewMode: PreviewMode = 'Normal';

  // KOT Routing Matrix
  kotStations: KOTStationRouting[] = [];
  receiptCounters: ReceiptCounterRouting[] = [];
  printerDriverList: string[] = [];
  defaultReceiptPrinter: string = '';

  // System State
  branchCode: string = 'B00001';
  branches: any[] = [];
  selectedBranchData: any = null;
  /** Branch Header / Footer switch maarinaa preview refresh counter */
  branchPrintRev = 0;
  isDirty: boolean = false;
  isSaving: boolean = false;
  isLoadingTemplate: boolean = true;
  autoSaveState: 'idle' | 'saving' | 'saved' | 'error' = 'idle';
  searchFilter: string = '';

  private autoSaveTimer: any = null;
  private pendingAutoSaveFollowup = false;
  private subs: Subscription = new Subscription();

  constructor(
    private printStudioService: PrintStudioService,
    private kitchenService: KitchenService,
    private counterService: CounterService,
    private branchService: BranchService,
    private printerService: PrinterService,
    private electronSpooler: ElectronSpoolerService,
    private dualPrintEngineService: DualPrintEngineService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.branchCode = this.resolveActiveBranchCode();
    this.loadBranches();
    this.loadSelectedBranchDetails(this.branchCode);
    this.loadActiveTemplate();
    this.loadSystemPrinters();
    this.loadKOTStations();
    this.loadReceiptCounters();
  }

  private loadBranches(): void {
    this.subs.add(
      this.branchService.getBranches().subscribe({
        next: (res: any) => {
          const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
          this.branches = list.filter((b: any) => String(b?.Is_Active ?? 'A').toUpperCase() === 'A');
          const matched = this.branches.find((b: any) => b.Branch_Code === this.branchCode);
          if (matched && !this.selectedBranchData) {
            this.selectedBranchData = matched;
            this.branchPrintRev++;
          } else if (!matched && this.branches.length > 0 && !this.selectedBranchData) {
            this.selectedBranchData = this.branches[0];
          }
          this.cdr.markForCheck();
        },
        error: () => {}
      })
    );
  }

  private loadSelectedBranchDetails(code: string): void {
    if (!code) return;
    const fromList = this.branches.find((b: any) => b.Branch_Code === code);
    if (fromList) {
      this.selectedBranchData = fromList;
      this.branchPrintRev++;
      this.cdr.markForCheck();
    }
    this.subs.add(
      this.branchService.getBranchByCode(code).subscribe({
        next: (res: any) => {
          if (code !== this.branchCode) return;
          const row = Array.isArray(res?.data) ? res.data[0] : (res?.data || null);
          if (row) {
            this.selectedBranchData = row;
            try { localStorage.setItem('POS_ACTIVE_BRANCH', JSON.stringify(row)); } catch { }
            this.branchPrintRev++;
            this.cdr.markForCheck();
          }
        },
        error: () => {}
      })
    );
  }

  onBranchChange(newBranchCode: string): void {
    const cleanCode = (newBranchCode || '').trim();
    if (!cleanCode || cleanCode === this.branchCode) return;
    this.flushPendingAutoSave();
    this.branchCode = cleanCode;
    try { sessionStorage.setItem('PS_SELECTED_BRANCH_CODE', cleanCode); } catch {}
    this.selectedBranchData = this.branches.find((b: any) => b.Branch_Code === cleanCode) || null;
    this.autoSaveState = 'idle';
    this.branchPrintRev++;
    this.loadSelectedBranchDetails(cleanCode);
    this.loadActiveTemplate();
    this.loadReceiptCounters();
    this.loadKOTStations();
    this.cdr.markForCheck();
  }

  private resolveActiveBranchCode(): string {
    try {
      const studioBranch = sessionStorage.getItem('PS_SELECTED_BRANCH_CODE');
      if (studioBranch && studioBranch.trim() && studioBranch.trim().toUpperCase() !== 'ALL') {
        return studioBranch.trim();
      }
    } catch {}

    try {
      const loginRaw = localStorage.getItem('Login_Details');
      if (loginRaw) {
        const parsed = JSON.parse(loginRaw);
        const loginBranch = parsed?.Branch_Code || parsed?.branchCode;
        if (loginBranch && String(loginBranch).trim()) {
          return String(loginBranch).trim();
        }
      }
    } catch {}

    const stored =
      localStorage.getItem('POS_Branch_Code') ||
      localStorage.getItem('Branch_Code') ||
      localStorage.getItem('selectedBranchCode') ||
      localStorage.getItem('branchCode');

    return stored && stored.trim() && stored.trim().toUpperCase() !== 'ALL' ? stored.trim() : 'B00001';
  }

  ngOnDestroy(): void {
    this.flushPendingAutoSave();
    this.subs.unsubscribe();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // TEMPLATE MANAGEMENT
  // ─────────────────────────────────────────────────────────────────────────────

  loadActiveTemplate(): void {
    const reqBranch = this.branchCode;
    const reqDocType = this.selectedDocType;
    this.isLoadingTemplate = true;
    this.cdr.markForCheck();

    this.subs.add(
      this.printStudioService.getDefaultTemplate(reqBranch, reqDocType).subscribe({
        next: (savedLayout) => {
          if (reqBranch !== this.branchCode || reqDocType !== this.selectedDocType) return;
          if (savedLayout && savedLayout.items) {
            this.layout = savedLayout;
            this.layout.branchCode = reqBranch;
            const bnWrap = Array.isArray(this.layout.branchHeaderFields)
              ? !!this.layout.branchHeaderFields.find((f: any) => f?.id === 'branchName')?.wrap
              : false;
            this.layout.header = {
              ...(this.layout.header || {}),
              phoneLabel: this.layout.header?.phoneLabel || 'Ph',
              storeNameWrap: this.layout.header?.storeNameWrap !== undefined ? !!this.layout.header.storeNameWrap : bnWrap
            };
            if (!Array.isArray(this.layout.branchHeaderFields) || this.layout.branchHeaderFields.length === 0) {
              this.layout.branchHeaderFields = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT.branchHeaderFields));
            }
            this.previewPaperSize = (!savedLayout.paperSize || savedLayout.paperSize === '80mm')
              ? '80mm-48'
              : savedLayout.paperSize;
          } else {
            this.layout = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
            this.layout.branchCode = reqBranch;
          }
          this.isLoadingTemplate = false;
          this.isDirty = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (reqBranch !== this.branchCode || reqDocType !== this.selectedDocType) return;
          this.layout = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
          this.layout.branchCode = reqBranch;
          this.isLoadingTemplate = false;
          this.cdr.markForCheck();
        }
      })
    );
  }

  onDocTypeChange(docType: DocumentType): void {
    this.flushPendingAutoSave();
    this.selectedDocType = docType;
    this.autoSaveState = 'idle';
    this.loadActiveTemplate();
  }

  private scheduleAutoSave(): void {
    if (this.isLoadingTemplate) return;
    if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
    this.autoSaveTimer = setTimeout(() => {
      this.autoSaveTimer = null;
      if (this.isLoadingTemplate) return;
      this.saveChanges(false);
    }, 550);
  }

  private flushPendingAutoSave(): void {
    if (this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = null;
      if (this.isDirty && !this.isLoadingTemplate) {
        this.saveChanges(false);
      }
    }
  }

  onLayoutChange(updatedLayout: ReceiptLayoutConfig): void {
    this.layout = updatedLayout;
    this.isDirty = true;
    this.scheduleAutoSave();
    this.cdr.markForCheck();
  }

  onPaperSizeChange(size: PaperSize): void {
    this.previewPaperSize = size;
    this.layout = {
      ...this.layout,
      paperSize: size
    };
    this.isDirty = true;
    this.scheduleAutoSave();
    this.cdr.markForCheck();
  }

  onSlipChange(slip: SlipType): void {
    this.activeSlip = slip;
    this.cdr.markForCheck();
  }

  onModeChange(mode: PreviewMode): void {
    this.previewMode = mode;
    this.cdr.markForCheck();
  }

  saveChanges(showFeedback = true): void {
    if (this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
    if (this.isSaving && !showFeedback) {
      this.pendingAutoSaveFollowup = true;
      return;
    }

    const reqBranch = this.branchCode;
    const reqDocType = this.selectedDocType;
    this.isSaving = true;
    this.autoSaveState = 'saving';
    // Persist 1/0 flags, order, fontSize, wrap & template field values in Receipt_Templates ONLY (Branch_Master untouched)
    const layoutToSave = sanitizeLayoutForTemplateSave({
      ...this.layout,
      branchCode: reqBranch
    }, this.selectedBranchData);

    const payload = {
      templateId: this.layout.templateId,
      branchCode: reqBranch,
      templateName: this.layout.templateName || 'Custom Thermal Layout',
      documentType: reqDocType,
      paperSize: this.layout.paperSize,
      themeName: this.layout.stylePreset,
      isDefault: true,
      layoutJson: JSON.stringify(layoutToSave)
    };

    this.printStudioService.saveTemplate(payload).subscribe({
      next: (res) => {
        this.isSaving = false;
        const resolvedTemplateId = res?.templateId || layoutToSave.templateId || this.layout.templateId;
        const syncedLayout: ReceiptLayoutConfig = {
          ...layoutToSave,
          ...(resolvedTemplateId ? { templateId: resolvedTemplateId } : {}),
          branchCode: reqBranch
        };
        if (this.layout?.logo?.dataUrl && syncedLayout.logo && !syncedLayout.logo.dataUrl) {
          syncedLayout.logo.dataUrl = this.layout.logo.dataUrl;
        }
        this.printStudioService.syncActiveLayoutCache(reqBranch, syncedLayout, reqDocType);

        if (reqBranch === this.branchCode && reqDocType === this.selectedDocType) {
          if (resolvedTemplateId) {
            this.layout.templateId = resolvedTemplateId;
          }
          if (showFeedback) {
            this.layout = syncedLayout;
          }
          if (!this.pendingAutoSaveFollowup) {
            this.isDirty = false;
            this.autoSaveState = 'saved';
          }
        }

        if (this.pendingAutoSaveFollowup) {
          this.pendingAutoSaveFollowup = false;
          this.saveChanges(false);
        }

        if (showFeedback) {
          Swal.fire({
            icon: 'success',
            title: 'Design Saved!',
            text: 'Receipt layout saved successfully to Receipt Templates.',
            timer: 2200,
            showConfirmButton: false
          });
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSaving = false;
        this.pendingAutoSaveFollowup = false;
        this.autoSaveState = 'error';
        console.error('Failed to save layout:', err);
        if (showFeedback) {
          Swal.fire({
            icon: 'error',
            title: 'Save Failed',
            text: 'Could not connect to database. Please verify API service.'
          });
        }
        this.cdr.markForCheck();
      }
    });
  }

  applyToAllDocuments(): void {
    Swal.fire({
      title: 'Apply to All Documents?',
      text: 'This will copy the current receipt styling, logo, and column configurations to Quotation, Estimate, Sale Order, and Delivery Challan.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, Apply to All',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#2563eb'
    }).then(res => {
      if (res.isConfirmed) {
        this.isSaving = true;
        const allTypes: DocumentType[] = ['Sale bill', 'Quotation', 'Estimate', 'Sale Order', 'Sales Return', 'Delivery Challan'];
        let completed = 0;
        const cleanLayoutJson = JSON.stringify(sanitizeLayoutForTemplateSave(this.layout, this.selectedBranchData));
        allTypes.forEach(dt => {
          const payload = {
            branchCode: this.branchCode,
            templateName: `${this.layout.templateName} (${dt})`,
            documentType: dt,
            paperSize: this.layout.paperSize,
            themeName: this.layout.stylePreset,
            isDefault: true,
            layoutJson: cleanLayoutJson
          };
          this.printStudioService.saveTemplate(payload).subscribe({
            next: () => {
              completed++;
              if (completed === allTypes.length) {
                this.isSaving = false;
                this.isDirty = false;
                Swal.fire('Success', 'Style successfully applied across all document types!', 'success');
              }
            },
            error: () => {
              this.isSaving = false;
            }
          });
        });
      }
    });
  }

  resetToDefault(): void {
    Swal.fire({
      title: 'Reset to Default?',
      text: 'This will revert all customizations to the system recommended template.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Reset',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (res.isConfirmed) {
        this.layout = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
        this.isDirty = true;
        this.cdr.markForCheck();
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // RECEIPT COUNTERS ROUTING MATRIX
  // ─────────────────────────────────────────────────────────────────────────────

  loadReceiptCounters(): void {
    const getVal = (obj: any, key: string, def: any = ''): any => {
      if (!obj) return def;
      if (obj[key] !== undefined) return obj[key];
      const lo = key.toLowerCase();
      for (const k of Object.keys(obj)) {
        if (k.toLowerCase() === lo) return obj[k];
      }
      return def;
    };

    this.subs.add(
      this.counterService.getCounters(this.branchCode).subscribe({
        next: (counterRes: any) => {
          const rawList: any[] = Array.isArray(counterRes) ? counterRes : (counterRes?.data ? counterRes.data : []);
          const counterList = rawList.filter((c: any) => {
            const active = c.Is_Active ?? c.is_active;
            return active === undefined || active === 'A' || active === 'Y' || active === true || active === 'Active';
          });

          if (!counterList || counterList.length === 0) {
            this.receiptCounters = [];
            this.cdr.detectChanges();
            return;
          }

          // Fetch saved settings for all counters simultaneously
          const fetchObservables = counterList.map((c: any) => {
            const cCode = c.Counter_Code || c.counterCode || '';
            return this.printStudioService.getReceiptCounterSetting(this.branchCode, cCode);
          });

          forkJoin(fetchObservables).subscribe({
            next: (results: any[]) => {
              this.receiptCounters = counterList.map((c: any, index: number) => {
                const cCode = c.Counter_Code || c.counterCode || '';
                const cName = c.Counter_Name || c.counterName || 'Counter';
                const settingRes = results[index];
                const rawSetting = settingRes?.data?.[0] || settingRes?.data || null;

                let iface: 'Ethernet' | 'Printer Driver' | 'Bluetooth' = 'Printer Driver';
                let ip = '';
                let port = 9100;
                let driver = this.printerDriverList[0] || '';
                let btName = '';
                let btAddress = '';
                let pWidth: PaperSize = '80mm-48';
                let autoCut = true;
                let status = 'A';
                let startFeed = '0';
                let endFeed = '2';
                let startCmd = 'None';
                let endCmd = 'FullCut-1-GS;V;0';
                let cashDrawer = 'None';
                let testText = `RECEIPT TEST - ${cName}`;

                if (rawSetting) {
                  const ifaceRaw = getVal(rawSetting, 'Printer_Interface');
                  if (ifaceRaw === 'Ethernet' || ifaceRaw === 'Printer Driver' || ifaceRaw === 'Bluetooth') {
                    iface = ifaceRaw;
                  }

                  let detailObj: any = {};
                  const rawDetail = getVal(rawSetting, 'Interface_Detail', '');
                  if (rawDetail) {
                    try {
                      detailObj = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail;
                    } catch {}
                  }

                  ip = getVal(rawSetting, 'IP_Address') || detailObj.IP_Address || '';
                  port = Number(getVal(rawSetting, 'Port') || detailObj.Port_Number || 9100);
                  driver = detailObj.Printer_Driver || getVal(rawSetting, 'Printer_Name') || driver;
                  btName = detailObj.Bluetooth_Name || '';
                  btAddress = detailObj.Bluetooth_Address || '';
                  
                  const widthVal = String(getVal(rawSetting, 'Printer_Width') || detailObj.Paper_Width || '').toLowerCase().trim();
                  if (widthVal === '384' || widthVal.includes('58')) pWidth = '58mm';
                  else if (widthVal === '832' || widthVal.includes('112')) pWidth = '112mm';
                  else if (widthVal === '504' || widthVal.includes('42') || widthVal.includes('70') || widthVal.includes('72')) pWidth = '80mm-42';
                  else pWidth = '80mm-48';

                  const autoCutVal = detailObj.Auto_Cut !== undefined ? detailObj.Auto_Cut : getVal(rawSetting, 'Auto_Cut');
                  if (autoCutVal === 0 || autoCutVal === false || autoCutVal === '0') {
                    autoCut = false;
                  } else {
                    autoCut = true;
                  }

                  const st = getVal(rawSetting, 'Status') || detailObj.Status;
                  if (st === 'D' || st === 'Inactive' || st === '0') status = 'D';

                  startFeed = String(getVal(rawSetting, 'Start_Feed_Length', '0'));
                  endFeed = String(getVal(rawSetting, 'End_Feed_Length', '2'));
                  startCmd = getVal(rawSetting, 'Start_Command', 'None');
                  endCmd = getVal(rawSetting, 'End_Command', autoCut ? 'FullCut-1-GS;V;0' : 'None');
                  cashDrawer = getVal(rawSetting, 'Cash_Drawer_Command', 'None');
                  testText = getVal(rawSetting, 'Test_Print_Text', testText);
                }

                return {
                  counterCode: cCode,
                  counterName: cName,
                  connectionType: iface,
                  ipAddress: ip,
                  port: port,
                  driverName: driver,
                  bluetoothName: btName,
                  bluetoothAddress: btAddress,
                  paperWidth: pWidth,
                  autoCut: autoCut,
                  status: status,
                  startFeedLength: startFeed,
                  endFeedLength: endFeed,
                  startCommand: startCmd,
                  endCommand: endCmd,
                  cashDrawerCommand: cashDrawer,
                  testPrintText: testText,
                  isExpanded: false
                } as ReceiptCounterRouting;
              });

              this.cdr.detectChanges();
            },
            error: () => {
              // Fallback default mapping
              this.receiptCounters = counterList.map((c: any) => ({
                counterCode: c.Counter_Code || c.counterCode || '',
                counterName: c.Counter_Name || c.counterName || 'Counter',
                connectionType: 'Printer Driver',
                ipAddress: '',
                port: 9100,
                driverName: this.printerDriverList[0] || '',
                bluetoothName: '',
                bluetoothAddress: '',
                paperWidth: '80mm-48',
                autoCut: true,
                status: 'A',
                startFeedLength: '0',
                endFeedLength: '2',
                startCommand: 'None',
                endCommand: 'FullCut-1-GS;V;0',
                cashDrawerCommand: 'None',
                testPrintText: `RECEIPT TEST - ${c.Counter_Name || 'Counter'}`,
                isExpanded: false
              } as ReceiptCounterRouting));
              this.cdr.detectChanges();
            }
          });
        },
        error: () => {
          this.receiptCounters = [];
          this.cdr.detectChanges();
        }
      })
    );
  }

  saveReceiptCounters(): void {
    const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

    // Validation
    for (const c of this.receiptCounters) {
      if (c.connectionType === 'Ethernet') {
        const ip = (c.ipAddress || '').trim();
        const port = Number(c.port);
        if (!ip) {
          Swal.fire('Configuration Error', `IP Address is required for counter "${c.counterName}".`, 'error');
          return;
        }
        if (!ipv4Regex.test(ip)) {
          Swal.fire('Configuration Error', `Invalid IP address "${ip}" for counter "${c.counterName}". Expected format e.g. 192.168.1.100`, 'error');
          return;
        }
        if (!port || isNaN(port) || port < 1 || port > 65535) {
          Swal.fire('Configuration Error', `Invalid Port "${c.port}" for counter "${c.counterName}". Expected 1 to 65535 (Default: 9100).`, 'error');
          return;
        }
      } else if (c.connectionType === 'Printer Driver') {
        if (!c.driverName || !c.driverName.trim()) {
          Swal.fire('Configuration Error', `Printer Driver is required for counter "${c.counterName}".`, 'error');
          return;
        }
      }
    }

    if (!this.receiptCounters || this.receiptCounters.length === 0) {
      Swal.fire('Information', 'No counters found to save.', 'info');
      return;
    }

    this.isSaving = true;
    this.cdr.detectChanges();

    const saveRequests = this.receiptCounters.map(c =>
      this.printStudioService.saveReceiptCounter(c, this.branchCode)
    );

    forkJoin(saveRequests).subscribe({
      next: () => {
        this.isSaving = false;
        this.cdr.detectChanges();
        Swal.fire({
          icon: 'success',
          title: 'Receipt Counters Saved',
          text: 'Receipt printer settings for all counters updated successfully.',
          timer: 2000,
          showConfirmButton: false
        });
      },
      error: (err) => {
        this.isSaving = false;
        this.cdr.detectChanges();
        Swal.fire('Save Failed', `Could not update counter printer settings: ${err?.error?.message || err?.message || 'Server error'}`, 'error');
      }
    });
  }

  testPrintCounter(c: ReceiptCounterRouting): void {
    const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

    if (c.connectionType === 'Ethernet') {
      const ip = (c.ipAddress || '').trim();
      const port = Number(c.port);
      if (!ip || !ipv4Regex.test(ip)) {
        Swal.fire('Invalid IP Address', `"${ip}" is not a valid IPv4 address for counter "${c.counterName}".`, 'error');
        return;
      }
      if (!port || isNaN(port) || port < 1 || port > 65535) {
        Swal.fire('Invalid Port', `Port "${c.port}" is invalid.`, 'error');
        return;
      }
    } else if (c.connectionType === 'Printer Driver') {
      if (!c.driverName || !c.driverName.trim()) {
        Swal.fire('Printer Driver Missing', `Please select a valid Printer Driver for counter "${c.counterName}".`, 'error');
        return;
      }
    }

    const deviceDesc = c.connectionType === 'Ethernet'
      ? `IP: ${c.ipAddress}:${c.port}`
      : `Driver: ${c.driverName}`;

    const branchRow = this.selectedBranchData || this.branches.find((b: any) => b.Branch_Code === this.branchCode) || {};
    const receiptParams: any = {
      slipKind: 'TEST_PRINT',
      testMessage: c.testPrintText || '',
      branchCode: this.branchCode,
      billNo: 'TEST-REC-001',
      orderNo: 'TEST-REC-001',
      dateStr: new Date().toLocaleDateString('en-IN') + ' ' + new Date().toLocaleTimeString('en-IN'),
      counterName: c.counterName,
      tillName: c.counterName,
      tillCode: c.counterCode,
      cashierName: 'Admin',
      customer: 'Test Customer',
      customerName: 'Test Customer',
      orderType: 'Take Away',
      subTotal: 150.00,
      gstAmount: 0.00,
      taxAmount: 0.00,
      discountAmount: 0.00,
      receiptServiceCharge: 0,
      receiptGrandTotal: 150.00,
      grandTotal: 150.00,
      receiptCashPaid: 200.00,
      paidAmount: 200.00,
      receiptChangeDue: 50.00,
      balanceAmount: 50.00,
      paymentMode: 'CASH',
      branchProfile: {
        branchData: branchRow,
        restaurantName: String(branchRow.Branch_Name || '').trim(),
        addressLine1: String(branchRow.Address || '').trim(),
        city: String(branchRow.City || '').trim(),
        phone: String(branchRow.Phone_No || '').trim(),
        mobile: String(branchRow.Mobile_No || '').trim(),
        gstin: String(branchRow.GST_UIN || '').trim(),
        headerText: String(branchRow.Header || '').trim(),
        footerText: String(branchRow.Footer || '').trim(),
        logoUrl: this.layout?.logo?.enabled ? (this.layout?.logo?.dataUrl || this.layout?.logo?.logoUrl || '') : ''
      },
      cart: [
        { Product_Name: 'Sample Product A', qty: 1, Selling_Price: 100.00, MRP_Price: 100.00, Total_Amount: 100.00 },
        { Product_Name: 'Sample Product B', qty: 1, Selling_Price: 50.00, MRP_Price: 50.00, Total_Amount: 50.00 }
      ],
      items: [
        { Product_Name: 'Sample Product A', Qty: 1, Rate: 100.00, Amount: 100.00 },
        { Product_Name: 'Sample Product B', Qty: 1, Rate: 50.00, Amount: 50.00 }
      ]
    };

    const counterConfig = {
      layoutConfig: this.layout,
      Printer_Interface: c.connectionType,
      Printer_Name: c.connectionType === 'Printer Driver' ? (c.driverName || '') : '',
      Printer_Device: c.connectionType === 'Printer Driver' ? (c.driverName || '') : '',
      IP_Address: c.connectionType === 'Ethernet' ? (c.ipAddress || '') : '',
      Port_Number: c.connectionType === 'Ethernet' ? Number(c.port || 9100) : undefined,
      Paper_Width: c.paperWidth || '80mm-48',
      Printer_Width: c.paperWidth === '58mm' ? '384' : (c.paperWidth === '112mm' ? '832' : (c.paperWidth === '80mm-42' ? '504' : '576-48')),
      Start_Feed_Length: String(c.startFeedLength ?? '0'),
      End_Feed_Length: String(c.endFeedLength ?? '2'),
      Start_Command: c.startCommand || 'None',
      End_Command: c.endCommand || (c.autoCut ? 'FullCut-1-GS;V;0' : 'None'),
      Print_As_Image: '1',
      Image_Print_Command: 'BitImageMode-GS;v;0',
      Cash_Drawer_Command: c.cashDrawerCommand || 'None',
      Test_Print_Text: c.testPrintText || `RECEIPT TEST - ${c.counterName}`,
      Auto_Cut: c.autoCut ? 1 : 0,
      No_Of_Print: 1
    };

    const targetDesc = c.connectionType === 'Ethernet' ? `${c.ipAddress}:${c.port}` : (c.driverName || 'Driver');

    this.dualPrintEngineService.printReceipt(receiptParams, counterConfig, this.layout).subscribe({
      next: () => {
        Swal.fire({
          icon: 'success',
          title: 'Test Receipt Sent',
          text: `Test receipt printed to "${c.counterName}" (${targetDesc}).`,
          timer: 2500,
          showConfirmButton: false
        });
      },
      error: (err: any) => {
        Swal.fire({
          icon: 'error',
          title: 'Print Failed',
          text: `Failed to print on "${c.counterName}" (${targetDesc}): ${err?.message || 'Printer offline or unreachable'}`
        });
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRINTERS & PAPER (KOT KITCHEN ROUTING MATRIX)
  // ─────────────────────────────────────────────────────────────────────────────

  loadKOTStations(): void {
    this.subs.add(
      this.kitchenService.getKitchens(this.branchCode).subscribe({
        next: (kitchenRes) => {
          const rawList: any[] = Array.isArray(kitchenRes) ? kitchenRes : (kitchenRes && kitchenRes.data ? kitchenRes.data : []);
          // Filter only active kitchens from Kitchen Master
          const kitchenList = rawList.filter((k: any) => {
            const active = k.Is_Active ?? k.is_active;
            return active === undefined || active === 'A' || active === 'Y' || active === true || active === 'Active';
          });

          this.printStudioService.getKOTStations(this.branchCode).subscribe({
            next: (existingConfigs) => {
              const saved = existingConfigs || [];
              if (kitchenList && kitchenList.length > 0) {
                const mappedStations = kitchenList.map((k: any) => {
                  const kCode = k.Kitchen_Code || k.kitchenCode || '';
                  const kName = k.Kitchen_Name || k.kitchenName || 'Kitchen';
                  const match = saved.find(c =>
                    (c.kitchenCode && c.kitchenCode.trim().toLowerCase() === kCode.trim().toLowerCase()) ||
                    (c.kitchenName && c.kitchenName.trim().toLowerCase() === kName.trim().toLowerCase())
                  );
                  if (match) {
                    return { ...match, kitchenCode: kCode, kitchenName: kName };
                  }
                  return {
                    kitchenCode: kCode,
                    kitchenName: kName,
                    connectionType: 'Ethernet',
                    ipAddress: '',
                    port: 9100,
                    driverName: this.printerDriverList[0] || '',
                    bluetoothName: '',
                    bluetoothAddress: '',
                    paperWidth: '80mm',
                    buzzerEnabled: false,
                    autoCut: true,
                    status: 'A',
                    startFeedLength: '0',
                    endFeedLength: '2',
                    startCommand: 'None',
                    endCommand: 'FullCut-1-GS;V;0',
                    printAsImage: true,
                    imagePrintCommand: 'BitImageMode-GS;v;0',
                    cashDrawerCommand: 'None',
                    testPrintText: `KOT TEST PRINT - ${kName}`,
                    noOfPrint: 1,
                    isExpanded: false
                  } as KOTStationRouting;
                });

                // Also include any saved DB records whose kitchenCode wasn't matched
                saved.forEach(s => {
                  if (s.kitchenCode && !mappedStations.some(m => m.kitchenCode.trim().toLowerCase() === s.kitchenCode.trim().toLowerCase())) {
                    mappedStations.push(s);
                  }
                });

                this.kotStations = mappedStations;
              } else if (saved.length > 0) {
                this.kotStations = saved;
              } else {
                this.kotStations = [];
              }
              this.cdr.detectChanges();
            },
            error: () => {
              if (kitchenList && kitchenList.length > 0) {
                this.kotStations = kitchenList.map((k: any) => ({
                  kitchenCode: k.Kitchen_Code || k.kitchenCode || '',
                  kitchenName: k.Kitchen_Name || k.kitchenName || 'Kitchen',
                  connectionType: 'Ethernet',
                  ipAddress: '',
                  port: 9100,
                  driverName: this.printerDriverList[0] || '',
                  bluetoothName: '',
                  bluetoothAddress: '',
                  paperWidth: '80mm',
                  buzzerEnabled: true,
                  autoCut: true,
                  status: 'Active',
                  startFeedLength: '0',
                  endFeedLength: '2',
                  startCommand: 'None',
                  endCommand: 'FullCut-1-GS;V;0',
                  printAsImage: true,
                  imagePrintCommand: 'BitImageMode-GS;v;0',
                  cashDrawerCommand: 'None',
                  testPrintText: `KOT TEST PRINT - ${k.Kitchen_Name || 'Kitchen'}`,
                  noOfPrint: 1,
                  isExpanded: false
                } as KOTStationRouting));
              } else {
                this.kotStations = [];
              }
              this.cdr.markForCheck();
            }
          });
        },
        error: () => {
          // If kitchen master API fails, attempt to load saved stations
          this.printStudioService.getKOTStations(this.branchCode).subscribe({
            next: (saved) => {
              this.kotStations = saved || [];
              this.cdr.markForCheck();
            },
            error: () => {
              this.kotStations = [];
              this.cdr.markForCheck();
            }
          });
        }
      })
    );
  }

  async loadSystemPrinters(): Promise<void> {
    const seenLower = new Set<string>();
    const merged: string[] = [];
    const addUnique = (rawName?: string) => {
      const name = (rawName || '').trim();
      if (!name) return;
      const lower = name.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        merged.push(name);
      }
    };

    // 1. In Electron Native Desktop mode, fetch real installed Windows Control Panel printers directly
    if (this.electronSpooler.isElectronApp) {
      try {
        const sysPrinters = await this.electronSpooler.getPrinters();
        if (Array.isArray(sysPrinters)) {
          sysPrinters.forEach(p => addUnique(p?.name));
        }
      } catch (e) {
        console.error('Failed to get Electron Windows printers:', e);
      }
    }

    // 2. Include any manually configured local USB/Driver printers saved in localStorage (zero Printer_Master DB dependency)
    try {
      const rawLocal = localStorage.getItem(`SmartPOS_Local_Printers_${this.branchCode || 'B00001'}`);
      if (rawLocal) {
        const localList = JSON.parse(rawLocal);
        if (Array.isArray(localList)) {
          localList.forEach((p: any) => {
            if ((p?.Printer_Interface || 'Printer Driver') === 'Printer Driver') {
              addUnique(p?.Printer_Name);
            }
          });
        }
      }
    } catch {}

    this.printerDriverList = merged;
    if (!this.defaultReceiptPrinter) {
      const savedDefault = localStorage.getItem('Default_Receipt_Printer');
      if (savedDefault) {
        this.defaultReceiptPrinter = savedDefault;
      } else if (this.printerDriverList.length > 0) {
        this.defaultReceiptPrinter = this.printerDriverList[0];
      }
    }
    this.cdr.markForCheck();
  }

  saveKOTRouting(): void {
    const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

    // Validate active kitchen stations before saving
    for (const station of this.kotStations) {
      const isInactive = station.status === 'D' || station.status === 'Inactive';
      if (isInactive) continue;

      if (station.connectionType === 'Ethernet') {
        const ip = (station.ipAddress || '').trim();
        const port = Number(station.port);
        if (!ip) {
          Swal.fire('Configuration Error', `IP Address is required for station "${station.kitchenName}".`, 'error');
          return;
        }
        if (!ipv4Regex.test(ip)) {
          Swal.fire('Configuration Error', `Invalid IP address "${ip}" for station "${station.kitchenName}". Expected format e.g. 192.168.1.101`, 'error');
          return;
        }
        if (!port || isNaN(port) || port < 1 || port > 65535) {
          Swal.fire('Configuration Error', `Invalid Port "${station.port}" for station "${station.kitchenName}". Expected 1 to 65535 (Default: 9100).`, 'error');
          return;
        }
      } else if (station.connectionType === 'Printer Driver') {
        if (!station.driverName || !station.driverName.trim()) {
          Swal.fire('Configuration Error', `Printer Driver is required for station "${station.kitchenName}".`, 'error');
          return;
        }
      }
    }

    if (!this.kotStations || this.kotStations.length === 0) {
      Swal.fire('Information', 'No kitchen stations to save.', 'info');
      return;
    }

    this.isSaving = true;
    this.cdr.detectChanges();

    const saveRequests = this.kotStations.map(station =>
      this.printStudioService.saveKOTStation(station, this.branchCode)
    );

    forkJoin(saveRequests).subscribe({
      next: () => {
        this.isSaving = false;
        this.loadKOTStations();
        this.cdr.detectChanges();
        Swal.fire({
          icon: 'success',
          title: 'KOT Routing Saved',
          text: 'Kitchen station printer routes updated successfully.',
          timer: 2000,
          showConfirmButton: false
        });
      },
      error: (err) => {
        this.isSaving = false;
        this.cdr.detectChanges();
        Swal.fire('Save Failed', `Could not update station settings: ${err?.error?.message || err?.message || 'Server error'}`, 'error');
      }
    });
  }

  testPrintKOT(station: KOTStationRouting): void {
    const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

    if (station.connectionType === 'Ethernet') {
      const ip = (station.ipAddress || '').trim();
      const port = Number(station.port);
      if (!ip) {
        Swal.fire('Ethernet Error', `IP Address is required for kitchen station "${station.kitchenName}".`, 'error');
        return;
      }
      if (!ipv4Regex.test(ip)) {
        Swal.fire('Invalid IP Address', `"${ip}" is not a valid IPv4 address. Expected format e.g. 192.168.1.101`, 'error');
        return;
      }
      if (!port || isNaN(port) || port < 1 || port > 65535) {
        Swal.fire('Invalid Port', `Port "${station.port}" is invalid. Expected 1 to 65535 (Default: 9100).`, 'error');
        return;
      }
    } else if (station.connectionType === 'Printer Driver') {
      if (!station.driverName || !station.driverName.trim()) {
        Swal.fire('Printer Driver Missing', `Please select a valid Printer Driver for kitchen station "${station.kitchenName}".`, 'error');
        return;
      }
    }

    const deviceDesc = station.connectionType === 'Ethernet'
      ? `IP: ${station.ipAddress}:${station.port}`
      : `Driver: ${station.driverName}`;

    const kotParams: KOTPrintParams = {
      kotNo: 'TEST-001',
      subKotNo: 1,
      isReorder: false,
      isTestPrint: true,
      testDeviceDesc: deviceDesc,
      tableName: station.kitchenName,
      tableDisplay: deviceDesc,
      orderType: 'TEST_PRINT',
      customerName: 'Test Customer',
      kitchenName: station.kitchenName,
      kitchenCode: station.kitchenCode,
      dateStr: new Date().toLocaleTimeString('en-IN') + ' - ' + new Date().toLocaleDateString('en-IN'),
      items: [
        { Product_Name: '1. TEST MASALA DOSA', qty: 2, note: 'Less spicy, crispy', Kitchen_Code: station.kitchenCode },
        { Product_Name: '2. TEST FILTER COFFEE', qty: 1, note: 'Strong aroma', Kitchen_Code: station.kitchenCode }
      ]
    };

    const stationConfig = {
      Printer_Interface: station.connectionType,
      Printer_Name: station.connectionType === 'Printer Driver' ? (station.driverName || '') : '',
      Printer_Device: station.connectionType === 'Printer Driver' ? (station.driverName || '') : '',
      IP_Address: station.connectionType === 'Ethernet' ? (station.ipAddress || '') : '',
      Port_Number: station.connectionType === 'Ethernet' ? Number(station.port || 9100) : undefined,
      Interface_Detail: JSON.stringify({
        Printer_Driver: station.connectionType === 'Printer Driver' ? (station.driverName || '') : '',
        IP_Address: station.connectionType === 'Ethernet' ? (station.ipAddress || '') : '',
        Port_Number: station.connectionType === 'Ethernet' ? Number(station.port || 9100) : 9100,
        Buzzer_Enabled: station.buzzerEnabled ? 1 : 0,
        Auto_Cut: station.autoCut ? 1 : 0
      }),
      Paper_Width: station.paperWidth || '80mm',
      Printer_Width: station.paperWidth === '58mm' ? '384' : '576',
      Start_Feed_Length: String(station.startFeedLength ?? '0'),
      End_Feed_Length: String(station.endFeedLength ?? '2'),
      Start_Command: station.startCommand || 'None',
      End_Command: station.endCommand || (station.autoCut ? 'FullCut-1-GS;V;0' : 'None'),
      Print_As_Image: '0',
      Image_Print_Command: station.imagePrintCommand || 'BitImageMode-GS;v;0',
      Cash_Drawer_Command: station.cashDrawerCommand || 'None',
      Test_Print_Text: station.testPrintText || `KOT TEST PRINT - ${station.kitchenName}`,
      Buzzer_Enabled: station.buzzerEnabled ? 1 : 0,
      Auto_Cut: station.autoCut ? 1 : 0,
      No_Of_Print: Number(station.noOfPrint) || 1
    };

    const targetDesc = station.connectionType === 'Ethernet' ? `${station.ipAddress}:${station.port}` : (station.driverName || 'Driver');

    const kotHtml = this.dualPrintEngineService.buildKOTHtml(kotParams);

    this.dualPrintEngineService.printKOT(kotParams, stationConfig, kotHtml).subscribe({
      next: () => {
        Swal.fire({
          icon: 'success',
          title: 'KOT Test Dispatched',
          text: `Test ticket successfully printed on "${station.kitchenName}" (${targetDesc}).`,
          timer: 2500,
          showConfirmButton: false
        });
      },
      error: (err: any) => {
        Swal.fire({
          icon: 'error',
          title: 'KOT Test Failed',
          text: `Failed to print on "${station.kitchenName}" (${targetDesc}): ${err?.message || 'Printer offline or unreachable'}`
        });
      }
    });
  }

  navigateToDocSettings(): void {
    this.router.navigate(['/settings/print-receipt']);
  }
}
