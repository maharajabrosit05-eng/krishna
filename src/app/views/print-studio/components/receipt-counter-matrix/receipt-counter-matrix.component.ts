import {
  Component, Input, Output, EventEmitter, OnInit, OnChanges, OnDestroy, SimpleChanges, HostListener, ChangeDetectorRef, inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { ReceiptCounterRouting } from '../../models/print-studio.model';
import { PrinterService } from '../../../masters/printer/printer.service';
import { BranchService } from '../../../masters/branch/branch.service';
import { PrintAgentService } from '../../../../shared/services/print-agent.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { ElectronSpoolerService } from '../../../../core/printing/electron-spooler.service';
import { DualPrintEngineService } from '../../../../core/printing/engines/dual-print-engine.service';

@Component({
  selector: 'app-receipt-counter-matrix',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './receipt-counter-matrix.component.html',
  styleUrls: ['./receipt-counter-matrix.component.scss']
})
export class ReceiptCounterMatrixComponent implements OnInit, OnChanges, OnDestroy {
  @Input() counters: ReceiptCounterRouting[] = [];
  @Input() printerList: string[] = [];
  @Input() isSaving = false;
  @Input() branchCode: string = 'B00001';
  @Input() defaultReceiptPrinter: string = '';

  @Output() saveAll = new EventEmitter<void>();
  @Output() testCounter = new EventEmitter<ReceiptCounterRouting>();
  @Output() defaultReceiptPrinterChange = new EventEmitter<string>();
  @Output() printersChanged = new EventEmitter<void>();

  private dualPrintEngine = inject(DualPrintEngineService);
  private subs = new Subscription();

  // Matrix Options
  interfaceOptions: Array<'Ethernet' | 'Printer Driver' | 'Bluetooth'> = ['Ethernet', 'Printer Driver', 'Bluetooth'];
  paperWidthOptions: Array<{ label: string; value: string }> = [
    { label: '80mm (48 Cols)', value: '80mm-48' },
    { label: '80mm (42 Cols)', value: '80mm-42' },
    { label: '58mm (32 Cols)', value: '58mm' }
  ];

  endCommandOptions = [
    { label: 'None', value: 'None' },
    { label: 'FullCut-1-GS;V;0', value: 'FullCut-1-GS;V;0' },
    { label: 'PartialCut-1-GS;V;1', value: 'PartialCut-1-GS;V;1' }
  ];

  drawerCommandOptions = [
    { label: 'None', value: 'None' },
    { label: 'Standard', value: 'Standard' }
  ];

  // ─────────────────────────────────────────────────────────────────────────────
  // MY PRINTERS (LOCAL) STATE
  // ─────────────────────────────────────────────────────────────────────────────
  printerMasterList: any[] = [];
  selectedPrinterCode: string = '';
  branches: any[] = [];
  branchName: string = 'Main Branch';

  // Windows Discovery Banner (removed Printer_Master dependency; property kept for compatibility)
  isDiscovering: boolean = false;
  showDiscoveredBanner: boolean = true;
  isTesting: boolean = false;

  // Add Local Printer Modal State
  showAddPrinterModal: boolean = false;
  savingPrinterModal: boolean = false;
  isScanningModal: boolean = false;
  /** Print service (BOT-Print-Service localhost:8081 / desktop app) kidaikkala */
  printAgentOffline: boolean = false;
  modalDiscoveredPrinters: Array<{ name: string; port?: string; isDefault?: boolean }> = [];
  availableUsbPrinters: string[] = [];
  usbSearchFilter: string = '';
  showUsbDropdown: boolean = false;

  modalPrinter: {
    name: string;
    connectionType: 'usb' | 'network';
    address: string;
    port: string;
    paperWidth: string;
    printerUse: string;
    autoCut: boolean;
    isDefault: boolean;
    branchCode: string;
  } = {
    name: '',
    connectionType: 'usb',
    address: '',
    port: '9100',
    paperWidth: '80mm-48',
    printerUse: 'Receipt / Bill',
    autoCut: true,
    isDefault: false,
    branchCode: 'B00001'
  };

  constructor(
    private printerService: PrinterService,
    private branchService: BranchService,
    private electronSpooler: ElectronSpoolerService,
    private printAgentService: PrintAgentService,
    private toastService: ToastService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const savedDefault = localStorage.getItem('Default_Receipt_Printer');
    if (savedDefault && !this.defaultReceiptPrinter) {
      this.defaultReceiptPrinter = savedDefault;
    }
    this.loadBranches();
    this.discoverWindowsPrinters(false);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['branchCode'] && !changes['branchCode'].firstChange) {
      this.discoverWindowsPrinters(false);
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.showUsbDropdown = false;
  }

  getVal(obj: any, key: string, defaultValue: any = ''): any {
    if (!obj) return defaultValue;
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
    const lowerKey = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lowerKey && obj[k] !== undefined && obj[k] !== null) {
        return obj[k];
      }
    }
    return defaultValue;
  }

  loadBranches(): void {
    this.subs.add(
      this.branchService.getBranches().subscribe({
        next: (res: any) => {
          this.branches = res?.data || res || [];
          const cur = this.branches.find(b => b.Branch_Code === this.branchCode);
          if (cur) this.branchName = cur.Branch_Name;
        },
        error: () => {}
      })
    );
  }

  private get localPrintersStorageKey(): string {
    return `SmartPOS_Local_Printers_${this.branchCode || 'B00001'}`;
  }

  private get hiddenPrintersStorageKey(): string {
    return `SmartPOS_Hidden_WinPrinters_${this.branchCode || 'B00001'}`;
  }

  private readStoredLocalPrinters(): any[] {
    try {
      const raw = localStorage.getItem(this.localPrintersStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeStoredLocalPrinters(list: any[]): void {
    try {
      localStorage.setItem(this.localPrintersStorageKey, JSON.stringify(list));
    } catch {}
  }

  private readHiddenWinPrinters(): string[] {
    try {
      const raw = localStorage.getItem(this.hiddenPrintersStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(x => String(x).toLowerCase().trim()) : [];
    } catch {
      return [];
    }
  }

  private writeHiddenWinPrinters(names: string[]): void {
    try {
      localStorage.setItem(this.hiddenPrintersStorageKey, JSON.stringify(names));
    } catch {}
  }

  loadPrinterMasterList(autoSelectName?: string): void {
    const customPrinters = this.readStoredLocalPrinters();
    const hiddenWin = new Set(this.readHiddenWinPrinters());
    const combined: any[] = [];
    const seenLower = new Set<string>();

    // 1. Live Windows Control Panel printers (from Electron Spooler or Print Agent)
    for (const wp of this.discoveredWindowsPrinters) {
      const name = (wp?.name || '').trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (hiddenWin.has(lower) || seenLower.has(lower)) continue;
      seenLower.add(lower);

      const savedOverride = customPrinters.find(
        c => (this.getVal(c, 'Printer_Name', '') || '').toLowerCase().trim() === lower
      );

      combined.push({
        Printer_Code: savedOverride?.Printer_Code || `WIN_${combined.length + 1}`,
        Printer_Name: name,
        Printer_Interface: 'Printer Driver',
        Paper_Size: savedOverride?.Paper_Size || '80mm',
        Port_Name: wp.port || '',
        Is_Offline: !!wp.offline,
        Is_Windows_Default: !!wp.isDefault,
        Source: 'ELECTRON'
      });
    }

    // 2. Custom added local / network printers (IP:Port or manually saved)
    for (const cp of customPrinters) {
      const name = (this.getVal(cp, 'Printer_Name', '') || '').trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      combined.push({
        ...cp,
        Is_Offline: false,
        Source: 'CUSTOM'
      });
    }

    this.printerMasterList = combined;

    if (autoSelectName) {
      this.selectedPrinterCode = autoSelectName;
    }

    if (!this.defaultReceiptPrinter && this.printerMasterList.length > 0) {
      const winDefault = this.printerMasterList.find(p => p.Is_Windows_Default);
      this.defaultReceiptPrinter = this.getVal(winDefault || this.printerMasterList[0], 'Printer_Name');
      this.defaultReceiptPrinterChange.emit(this.defaultReceiptPrinter);
    }

    this.cdr.detectChanges();
  }

  isDefaultPrinter(p: any): boolean {
    const pName = (this.getVal(p, 'Printer_Name') || '').toLowerCase().trim();
    const curDefault = (this.defaultReceiptPrinter || '').toLowerCase().trim();
    if (curDefault && pName === curDefault) return true;
    const code = this.getVal(p, 'Printer_Code');
    return this.selectedPrinterCode === code;
  }

  setAsActivePrinter(p: any): void {
    const name = this.getVal(p, 'Printer_Name');
    const code = this.getVal(p, 'Printer_Code');
    this.selectedPrinterCode = code;
    this.defaultReceiptPrinter = name;
    this.defaultReceiptPrinterChange.emit(name);
    try {
      localStorage.setItem('Default_Receipt_Printer', name);
    } catch {}
    this.toastService.success('Default Printer', `"${name}" is now the default receipt printer.`);
    this.cdr.detectChanges();
  }

  deleteConfiguredPrinter(p: any): void {
    const name = (this.getVal(p, 'Printer_Name') || '').trim();
    if (!name) return;

    Swal.fire({
      title: 'Remove Printer?',
      text: p?.Source === 'ELECTRON'
        ? `Hide "${name}" from My Printers? (Click "Discover" anytime to restore Windows printers)`
        : `Are you sure you want to remove "${name}" from My Printers?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, remove it'
    }).then((result) => {
      if (result.isConfirmed) {
        const lower = name.toLowerCase();
        const custom = this.readStoredLocalPrinters().filter(
          c => (this.getVal(c, 'Printer_Name', '') || '').toLowerCase().trim() !== lower
        );
        this.writeStoredLocalPrinters(custom);

        if (p?.Source === 'ELECTRON') {
          const hidden = this.readHiddenWinPrinters();
          if (!hidden.includes(lower)) {
            hidden.push(lower);
            this.writeHiddenWinPrinters(hidden);
          }
        }

        if ((this.defaultReceiptPrinter || '').toLowerCase().trim() === lower) {
          this.defaultReceiptPrinter = '';
          this.defaultReceiptPrinterChange.emit('');
          try { localStorage.removeItem('Default_Receipt_Printer'); } catch {}
        }

        this.loadPrinterMasterList();
        this.printersChanged.emit();
        this.toastService.success('Printer Removed', `Printer "${name}" has been removed.`);
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // WINDOWS PRINTER DISCOVERY (ELECTRON DIRECT — NO PRINTER_MASTER DB)
  // ─────────────────────────────────────────────────────────────────────────────
  discoveredWindowsPrinters: Array<{ name: string; offline: boolean; port?: string; isDefault?: boolean }> = [];

  async discoverWindowsPrinters(restoreHidden: boolean = false): Promise<void> {
    this.isDiscovering = true;
    this.cdr.detectChanges();

    if (restoreHidden) {
      this.writeHiddenWinPrinters([]);
    }

    try {
      if (this.electronSpooler.isElectronApp) {
        const printers = await this.electronSpooler.getPrinters();
        this.discoveredWindowsPrinters = (printers || []).map(p => ({
          name: p.name,
          offline: p.status ? p.status.toLowerCase().includes('offline') || p.status.toLowerCase().includes('error') : false,
          port: p.port || '',
          isDefault: !!p.isDefault
        }));
        this.availableUsbPrinters = this.discoveredWindowsPrinters.map(p => p.name);
      } else {
        try {
          const res: any = await this.http.get('http://localhost:8081/printers').toPromise();
          if (Array.isArray(res)) {
            this.discoveredWindowsPrinters = res.map((p: any) => ({
              name: typeof p === 'string' ? p : p.name,
              offline: false,
              port: typeof p === 'object' ? (p.port || '') : '',
              isDefault: typeof p === 'object' ? !!p.isDefault : false
            }));
            this.availableUsbPrinters = this.discoveredWindowsPrinters.map(p => p.name);
          }
        } catch {
          this.discoveredWindowsPrinters = [];
          this.availableUsbPrinters = [];
        }
      }
      this.loadPrinterMasterList();
      if (restoreHidden) {
        this.printersChanged.emit();
        this.toastService.success('Printers Refreshed', `Found ${this.printerMasterList.length} local printer(s).`);
      }
    } catch (e) {
      console.warn('Printer discovery warning:', e);
    } finally {
      this.isDiscovering = false;
      this.cdr.detectChanges();
    }
  }

  getUnaddedDiscoveredPrinters(): Array<{ name: string; offline: boolean; port?: string }> {
    return [];
  }

  addDiscoveredPrinter(_p: { name: string; offline: boolean; port?: string }): void {
    this.loadPrinterMasterList();
  }

  dismissDiscoveredBanner(): void {
    this.showDiscoveredBanner = false;
    this.cdr.detectChanges();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // ADD LOCAL PRINTER MODAL
  // ─────────────────────────────────────────────────────────────────────────────
  openAddPrinterModal(): void {
    this.modalPrinter = {
      name: '',
      connectionType: 'usb',
      address: '',
      port: '9100',
      paperWidth: '80mm-48',   // dropdown option-oda match aaganum (munnadi '80mm' -> blank)
      printerUse: 'Receipt / Bill',
      autoCut: true,
      isDefault: this.printerMasterList.length === 0,
      branchCode: this.branchCode
    };
    this.usbSearchFilter = '';
    this.showUsbDropdown = false;
    this.showAddPrinterModal = true;
    this.cdr.detectChanges();

    this.scanModalPrinters();
  }

  closeAddPrinterModal(): void {
    this.showAddPrinterModal = false;
    this.showUsbDropdown = false;
    this.cdr.detectChanges();
  }

  async scanModalPrinters(): Promise<void> {
    this.isScanningModal = true;
    this.printAgentOffline = false;
    this.cdr.detectChanges();

    try {
      if (this.electronSpooler.isElectronApp) {
        const printers = await this.electronSpooler.getPrinters();
        this.modalDiscoveredPrinters = printers || [];
        this.availableUsbPrinters = (printers || []).map(p => p.name);
      } else {
        try {
          const res: any = await this.http.get('http://localhost:8081/printers').toPromise();
          if (Array.isArray(res)) {
            this.availableUsbPrinters = res.map((p: any) => typeof p === 'string' ? p : p.name);
            this.modalDiscoveredPrinters = this.availableUsbPrinters.map(name => ({ name, isDefault: false }));
          }
        } catch {
          // Print service run aagala -> fake list kaatakoodaadhu (adhu real printer illa).
          // User printer name-ah manual-aa type pannalaam.
          this.availableUsbPrinters = [];
          this.modalDiscoveredPrinters = [];
          this.printAgentOffline = true;
        }
      }
    } catch (e) {
      console.warn('Scan printers warning:', e);
    } finally {
      this.isScanningModal = false;
      this.cdr.detectChanges();
    }
  }

  getFilteredUsbPrinters(): string[] {
    if (!this.usbSearchFilter?.trim()) {
      return this.availableUsbPrinters;
    }
    const q = this.usbSearchFilter.toLowerCase().trim();
    return this.availableUsbPrinters.filter(p => p.toLowerCase().includes(q));
  }

  toggleUsbDropdown(event?: Event): void {
    if (event) event.stopPropagation();
    this.showUsbDropdown = !this.showUsbDropdown;
    if (this.showUsbDropdown && this.availableUsbPrinters.length === 0) {
      this.scanModalPrinters();
    }
  }

  selectUsbPrinter(pName: string): void {
    this.modalPrinter.address = pName;
    if (!this.modalPrinter.name || this.modalPrinter.name.trim() === '') {
      this.modalPrinter.name = pName;
    }
    this.showUsbDropdown = false;
    this.cdr.detectChanges();
  }

  selectDiscoveredPrinter(p: any): void {
    this.modalPrinter.connectionType = 'usb';
    this.modalPrinter.address = p.name;
    if (!this.modalPrinter.name || this.modalPrinter.name.trim() === '') {
      this.modalPrinter.name = p.name;
    }
    this.modalPrinter.paperWidth = '80mm-48';
    this.cdr.detectChanges();
  }

  async testPrintFromModal(): Promise<void> {
    if (!this.modalPrinter.address?.trim()) {
      this.toastService.error('Test Print', 'Please select a printer or enter IP Address first.');
      return;
    }

    const targetName = this.modalPrinter.address.trim();
    const width = this.modalPrinter.paperWidth || '80mm-48';
    const paperProfile = this.dualPrintEngine.getPaperProfile(width);

    const storeName = this.modalPrinter.name || 'Bros IT Solution';
    const builder = this.dualPrintEngine.buildHardwareTestReceipt(paperProfile, storeName);
    const dataToSend = Array.from(builder.toUint8Array());
    const base64 = builder.toBase64();

    this.isTesting = true;
    this.cdr.detectChanges();

    if (this.electronSpooler.isElectronApp && this.modalPrinter.connectionType === 'usb') {
      try {
        const result = await this.electronSpooler.printRaw(targetName, dataToSend, 'SmartPOS Test Print');
        this.isTesting = false;
        this.cdr.detectChanges();
        if (result.success) {
          this.toastService.success('Printer Test', `Test print sent successfully to "${targetName}"!`);
        } else {
          this.toastService.error('Printer Test', `Print failed on "${targetName}": ${result.message}`);
        }
        return;
      } catch (e: any) {
        console.warn('Electron test print error:', e);
      }
    }

    const config = {
      Printer_Interface: this.modalPrinter.connectionType === 'usb' ? 'Printer Driver' : 'Ethernet',
      IP_Address: this.modalPrinter.connectionType === 'network' ? targetName : '',
      Port_Number: this.modalPrinter.port || '9100',
      Printer_Width: this.modalPrinter.paperWidth
    };

    this.printAgentService.sendRawBytesToPrintAgent(targetName, base64, 1, config)
      .pipe(finalize(() => {
        this.isTesting = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.success('Printer Test', `Test print sent successfully to "${targetName}"!`);
        },
        error: () => {
          this.toastService.error('Printer Test', `Cannot reach printer "${targetName}". Please verify connection.`);
        }
      });
  }

  saveNewPrinter(): void {
    if (!this.modalPrinter.address?.trim()) {
      this.toastService.error('Printer', this.modalPrinter.connectionType === 'usb' ? 'Please select a USB printer.' : 'Please enter IP Address.');
      return;
    }

    const displayName = (this.modalPrinter.name || this.modalPrinter.address).trim();
    if (!displayName) {
      this.toastService.error('Printer', 'Display Name is required.');
      return;
    }

    const existing = this.readStoredLocalPrinters();
    const localCode = `LOCAL_${Date.now()}`;
    const newEntry = {
      Printer_Code: localCode,
      Branch_Code: this.branchCode,
      Printer_Name: displayName,
      Printer_Interface: this.modalPrinter.connectionType === 'network' ? 'Ethernet' : 'Printer Driver',
      IP_Address: this.modalPrinter.connectionType === 'network' ? this.modalPrinter.address.trim() : '',
      Port_Number: this.modalPrinter.connectionType === 'network' ? Number(this.modalPrinter.port) || 9100 : 9100,
      Paper_Size: this.modalPrinter.paperWidth || '80mm',
      Is_Active: 'A'
    };

    const filtered = existing.filter(
      p => (this.getVal(p, 'Printer_Name', '') || '').toLowerCase().trim() !== displayName.toLowerCase()
    );
    filtered.push(newEntry);
    this.writeStoredLocalPrinters(filtered);

    // Ensure it is not hidden if it matches a Windows printer
    const hidden = this.readHiddenWinPrinters().filter(h => h !== displayName.toLowerCase());
    this.writeHiddenWinPrinters(hidden);

    const shouldSetDefault = this.modalPrinter.isDefault;
    this.closeAddPrinterModal();
    this.loadPrinterMasterList(localCode);

    if (shouldSetDefault) {
      const matched = this.printerMasterList.find(
        p => (this.getVal(p, 'Printer_Name', '') || '').toLowerCase().trim() === displayName.toLowerCase()
      );
      if (matched) {
        this.setAsActivePrinter(matched);
      }
    }

    this.printersChanged.emit();
    this.toastService.success('Printer Added', `Printer "${displayName}" saved locally.`);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // TEST PRINT DIRECT (delegates to DualPrintEngineService -> UnifiedReceiptBuilder)
  // ─────────────────────────────────────────────────────────────────────────────

  async testPrint(printerObj: any): Promise<void> {
    const targetPrinter = printerObj;
    const iface = this.getVal(targetPrinter, 'Printer_Interface', 'Printer Driver');
    const targetPrinterName = this.getVal(targetPrinter, 'Printer_Name', 'RP80 PRINTER');
    const paperSize = this.getVal(targetPrinter, 'Paper_Size', '80mm-48');
    const paperProfile = this.dualPrintEngine.getPaperProfile(paperSize);

    const builder = this.dualPrintEngine.buildHardwareTestReceipt(paperProfile, 'Bros IT Solution', `TEST - ${targetPrinterName}`);
    const dataToSend = Array.from(builder.toUint8Array());
    const base64 = builder.toBase64();

    this.isTesting = true;
    this.cdr.detectChanges();

    if (this.electronSpooler.isElectronApp && iface === 'Printer Driver') {
      try {
        const result = await this.electronSpooler.printRaw(targetPrinterName, dataToSend, 'SmartPOS Test Print');
        this.isTesting = false;
        this.cdr.detectChanges();
        if (result.success) {
          this.toastService.success('Printer', `Test print sent successfully to "${targetPrinterName}"!`);
        } else {
          this.toastService.error('Printer', `Print failed on "${targetPrinterName}": ${result.message}`);
        }
        return;
      } catch (err: any) {
        console.error('Electron print error:', err);
      }
    }

    if (this.electronSpooler.isElectronApp && iface === 'Ethernet') {
      const ip = String(this.getVal(targetPrinter, 'IP_Address', '')).trim();
      const port = Number(this.getVal(targetPrinter, 'Port_Number', 9100)) || 9100;
      try {
        const netRes = await this.electronSpooler.printNet(ip, port, dataToSend);
        this.isTesting = false;
        this.cdr.detectChanges();
        if (netRes.success) {
          this.toastService.success('Printer', `Test print sent successfully to ${ip}:${port}!`);
        } else {
          this.toastService.error('Printer', `Network print failed (${ip}:${port}): ${netRes.message}`);
        }
        return;
      } catch (err: any) {
        console.error('Electron network print error:', err);
      }
    }

    const config = {
      Printer_Interface: iface,
      IP_Address: this.getVal(targetPrinter, 'IP_Address'),
      Port_Number: this.getVal(targetPrinter, 'Port_Number', 9100),
      Bluetooth_Name: this.getVal(targetPrinter, 'Bluetooth_Name'),
      Bluetooth_Add: this.getVal(targetPrinter, 'Bluetooth_Address'),
      Printer_Width: paperSize
    };

    this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, 1, config)
      .pipe(finalize(() => {
        this.isTesting = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          const text = (typeof res === 'string' ? res : res?.message || '').trim().toUpperCase();
          if (text.includes('FAILED') || text.includes('ERROR')) {
            this.toastService.error('Printer', `Print failed on "${targetPrinterName}". Please check connection settings.`);
          } else {
            this.toastService.success('Printer', `Test print sent successfully to "${targetPrinterName}"!`);
          }
        },
        error: (err) => {
          console.warn('[ReceiptCounterMatrix] Print agent offline at localhost:8081', err);
          this.toastService.error('Print Service', `Cannot connect to print service for "${targetPrinterName}".`);
        }
      });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // COUNTER ROUTING MATRIX LOGIC
  // ─────────────────────────────────────────────────────────────────────────────
  toggleExpand(targetCounter: ReceiptCounterRouting): void {
    const isCurrentlyExpanded = !!targetCounter.isExpanded;
    this.counters.forEach(c => c.isExpanded = false);
    targetCounter.isExpanded = !isCurrentlyExpanded;
  }

  onAutoCutChange(c: ReceiptCounterRouting): void {
    if (c.autoCut) {
      if (!c.endCommand || c.endCommand === 'None') {
        c.endCommand = 'FullCut-1-GS;V;0';
      }
    } else {
      c.endCommand = 'None';
    }
  }

  onEndCommandChange(c: ReceiptCounterRouting): void {
    if (c.endCommand && c.endCommand !== 'None') {
      c.autoCut = true;
    } else {
      c.autoCut = false;
    }
  }

  toggleStatus(c: ReceiptCounterRouting): void {
    c.status = (c.status === 'A' || c.status === 'Active') ? 'D' : 'A';
  }

  onSaveAll(): void {
    this.saveAll.emit();
  }

  onTestCounter(c: ReceiptCounterRouting): void {
    this.testCounter.emit(c);
  }

  trackByCode(_: number, c: ReceiptCounterRouting): string {
    return c.counterCode;
  }
}
