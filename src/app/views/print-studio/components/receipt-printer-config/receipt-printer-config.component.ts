import { Component, OnInit, OnDestroy, Input, ChangeDetectorRef, SimpleChanges, OnChanges, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { ReceiptPrinterSettingService } from '../../../settings/receipt-printer-setting/receipt-printer-setting.service';
import { ReceiptPrinterModel } from '../../../settings/receipt-printer-setting/models/receipt-printer-setting.model';
import { PrinterService } from '../../../masters/printer/printer.service';
import { CounterService } from '../../../masters/counter/counter.service';
import { BranchService } from '../../../masters/branch/branch.service';
import { PrintAgentService } from '../../../../shared/services/print-agent.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { ElectronSpoolerService } from '../../../../core/printing/electron-spooler.service';
import { DualPrintEngineService } from '../../../../core/printing/engines/dual-print-engine.service';

@Component({
  selector: 'app-receipt-printer-config',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './receipt-printer-config.component.html',
  styleUrls: ['./receipt-printer-config.component.scss']
})
export class ReceiptPrinterConfigComponent implements OnInit, OnDestroy, OnChanges {
  private dualPrintEngine = inject(DualPrintEngineService);
  @Input() branchCode: string = 'B00001';

  branchName: string = 'Main Branch';
  receipt: ReceiptPrinterModel = new ReceiptPrinterModel();

  // Till Counters
  tillList: any[] = [];
  tillCode: string = 'C00001';
  previousTillCode: string = 'C00001';

  // Printer Master List & Selected Device
  printerMasterList: any[] = [];
  selectedPrinterCode: string = '';

  // ── Billman Screen 1: Printer Type & Paper State ──────────────────────────
  printerType: 'Thermal' | 'A4' | 'A5' = 'Thermal';
  autoPrintOnSave: boolean = false;
  autoCutPaper: boolean = true;

  // ── Billman Screen 2: Print Behavior State ────────────────────────────────
  a4PrintView: string = 'direct'; // 'direct' | 'windows'
  autoPrintCheckout: boolean = true;
  printTokenCheckout: boolean = true;
  defaultBillFormat: 'Receipt' | 'A4' | 'A5' = 'Receipt';
  billPrintCopies: number = 1;
  askCopiesBeforePrint: boolean = true;
  invoicePagePreview: boolean = false;

  // ── Billman Screen 3: My Printers (Local) - Windows Discovery State ────────
  discoveredWindowsPrinters: Array<{ name: string; offline: boolean; port?: string }> = [];
  showDiscoveredBanner: boolean = true;
  isDiscovering: boolean = false;

  // Advanced ESC/POS commands accordion
  showAdvancedSettings: boolean = false;

  // Dropdown Lists
  printWidthList: any[] = [
    { label: '80mm — 3 inch (48 Cols / Standard)', value: '80mm-48' },
    { label: '80mm — 3 inch (42 Cols / Touch POS)', value: '80mm-42' },
    { label: '58mm — 2 inch', value: '58mm' },
    { label: '112mm — 4 inch', value: '112mm' }
  ];
  interfaceList: any[] = [
    { Printer_Interface: 'Printer Driver' },
    { Printer_Interface: 'Ethernet' },
    { Printer_Interface: 'Bluetooth' }
  ];
  escposCommands: any[] = [];
  drawerCommandList: any[] = [];
  startCommandList: any[] = [];
  endCommandList: any[] = [];
  imgCommandList: any[] = [];

  // Branches list (for modal)
  branches: any[] = [];

  // UI state
  loading: boolean = false;
  saving: boolean = false;
  isTesting: boolean = false;

  // ── Billman Modal State: Exact "Add Local Printer" Modal ───────────────────
  showAddPrinterModal: boolean = false;
  savingPrinterModal: boolean = false;
  isScanningModal: boolean = false;
  modalDiscoveredPrinters: Array<{ name: string; port?: string; isDefault?: boolean }> = [];
  availableUsbPrinters: string[] = [];
  usbSearchFilter: string = '';
  showUsbDropdown: boolean = false;

  modalPrinter: {
    name: string;
    connectionType: 'usb' | 'network';
    address: string; // USB Driver Name OR Network IP Address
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
    branchCode: ''
  };

  private subs: Subscription = new Subscription();

  constructor(
    private receiptSettingService: ReceiptPrinterSettingService,
    private printerService: PrinterService,
    private counterService: CounterService,
    private branchService: BranchService,
    private printAgentService: PrintAgentService,
    public electronSpooler: ElectronSpoolerService,
    private toastService: ToastService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // POS use pannura adhe branch (Login_Details.Branch_Code) dhaan modhalla edukkanum.
    // Munnadi pazhaya 'branchCode' key (eg: B00001) eduthadhaala printer vera branch-ku save aagi,
    // POS-la "Printer Not Configured" vandhuchu.
    let loginBranch = '';
    const branchData = localStorage.getItem('Login_Details');
    if (branchData) {
      try {
        const parsed = JSON.parse(branchData);
        if (parsed.Branch_Code) loginBranch = String(parsed.Branch_Code);
        if (parsed.Branch_Name) this.branchName = parsed.Branch_Name;
      } catch (e) {}
    }
    const savedBranch = loginBranch || localStorage.getItem('Branch_Code') || localStorage.getItem('branchCode');
    if (savedBranch) {
      this.branchCode = savedBranch;
    }

    const savedTill = localStorage.getItem('Till_Code');
    if (savedTill) {
      this.tillCode = savedTill;
      this.previousTillCode = savedTill;
    }

    this.loadDropdowns();
    this.loadBranches();
    this.loadTills();
    this.discoverWindowsPrinters();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['branchCode'] && !changes['branchCode'].firstChange) {
      this.loadPrinterMasterList();
      this.loadTills();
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
    const lowerKey = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lowerKey) {
        return obj[k];
      }
    }
    return defaultValue;
  }

  /**
   * Normalizes paper width values into standardized thermal options: '80mm' | '58mm' | '112mm'
   */
  normalizePrinterWidth(val: any): string {
    const str = String(val || '').toLowerCase().trim();
    if (str.includes('112') || str.includes('832') || str.includes('4 inch')) {
      return '112mm';
    }
    if (str.includes('58') || str.includes('384') || str.includes('2 inch') || str.includes('48 mm') || str.includes('50 mm')) {
      return '58mm';
    }
    if (str.includes('42') || str === '504' || str.includes('70') || str.includes('72')) {
      return '80mm-42';
    }
    return '80mm-48';
  }

  validatePrinterConfig(): { valid: boolean; errorMsg: string } {
    const iface = this.receipt.Printer_Interface;
    if (!iface) {
      return { valid: false, errorMsg: 'Please select a Print Interface.' };
    }

    if (iface === 'Printer Driver') {
      const name = (this.receipt.Printer_Name || '').trim();
      if (!name) {
        return { valid: false, errorMsg: 'Printer Name (Driver Name) is required and cannot be empty.' };
      }
    } else if (iface === 'Ethernet') {
      const ip = (this.receipt.IP_Address || '').trim();
      const port = Number(this.receipt.Port_Number);
      const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

      if (!ip) {
        return { valid: false, errorMsg: 'Ethernet IP Address is required.' };
      }
      if (!ipv4Regex.test(ip)) {
        return { valid: false, errorMsg: `Invalid Ethernet IP Address format: "${ip}". Expected format e.g. 192.168.1.100` };
      }
      if (!port || isNaN(port) || port < 1 || port > 65535) {
        return { valid: false, errorMsg: `Invalid Port Number: "${this.receipt.Port_Number}". Expected 1 to 65535 (Default: 9100).` };
      }
    } else if (iface === 'Bluetooth') {
      if (!this.receipt.Bluetooth_Name?.trim() && !this.receipt.Bluetooth_Add?.trim()) {
        return { valid: false, errorMsg: 'Bluetooth Name or Address is required for Bluetooth printer.' };
      }
    }

    return { valid: true, errorMsg: '' };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // DROPDOWNS & MASTER DATA
  // ─────────────────────────────────────────────────────────────────────────────

  loadDropdowns(): void {
    this.receiptSettingService.printInterface().subscribe({
      next: (res: any) => {
        if (res?.data?.length > 0) {
          this.interfaceList = res.data;
        }
        this.cdr.detectChanges();
      },
      error: () => {}
    });

    this.receiptSettingService.ESCPCommand().subscribe({
      next: (res: any) => {
        if (res?.data?.length > 0) {
          this.escposCommands = res.data;
          this.drawerCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Drawer');
          this.startCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Start');
          this.endCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'End');
          this.imgCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Image');
        }
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  loadBranches(): void {
    this.branchService.getBranches().subscribe({
      next: (res: any) => {
        this.branches = (res?.data || []).filter((b: any) => b.Is_Active === 'A' || b.Is_Active === 'Y');
        const currentB = this.branches.find(b => b.Branch_Code === this.branchCode);
        if (currentB?.Branch_Name) {
          this.branchName = currentB.Branch_Name;
        }
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  loadTills(): void {
    this.loading = true;
    this.cdr.detectChanges();

    this.counterService.getCounters(this.branchCode).subscribe({
      next: (res: any) => {
        const counters = res?.data || (Array.isArray(res) ? res : []);
        this.tillList = counters.map((c: any) => ({
          Till_Code: c.Counter_Code,
          Till_Name: c.Counter_Name,
          Custom_Label: `${c.Counter_Code} - ${c.Counter_Name}`
        }));

        if (!this.tillList.some(t => t.Till_Code === this.tillCode)) {
          const mainCounter = this.tillList.find((t: any) =>
            (this.getVal(t, 'Till_Name', '')).toLowerCase().includes('main')
          );
          if (mainCounter) {
            this.tillCode = mainCounter.Till_Code;
          } else if (this.tillList.length > 0) {
            this.tillCode = this.tillList[0].Till_Code;
          }
        }

        this.previousTillCode = this.tillCode;
        this.loadPrinterMasterList();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadPrinterMasterList(autoSelectCode?: string): void {
    this.printerService.getPrinters(this.branchCode).subscribe({
      next: (res: any) => {
        this.printerMasterList = res?.data || [];
        if (autoSelectCode) {
          this.selectedPrinterCode = autoSelectCode;
          this.onPrinterMasterSelect(autoSelectCode);
        } else {
          this.loadPrinterSetting();
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadPrinterSetting();
      }
    });
  }

  loadPrinterSetting(): void {
    if (!this.tillCode) {
      this.loading = false;
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    this.receiptSettingService.getAllPrintReceipt(this.branchCode, this.tillCode)
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res?.status && res?.data) {
            const data = res.data;
            this.receipt.Printer_Width = this.normalizePrinterWidth(this.getVal(data, 'Printer_Width', '80mm'));
            this.receipt.Printer_Interface = this.getVal(data, 'Printer_Interface', 'Printer Driver');
            this.receipt.Start_Feed_Length = this.getVal(data, 'Start_Feed_Length', '0');
            this.receipt.End_Feed_Length = this.getVal(data, 'End_Feed_Length', '2');
            this.receipt.Start_Command = this.getVal(data, 'Start_Command', 'None');
            this.receipt.End_Command = this.getVal(data, 'End_Command', 'None');
            this.receipt.Print_As_Image = this.getVal(data, 'Print_As_Image', '1');
            this.receipt.Image_Print_Command = this.getVal(data, 'Image_Print_Command', 'None');
            this.receipt.Cash_Drawer_Command = this.getVal(data, 'Cash_Drawer_Command', 'None');
            this.receipt.Test_Print_Text = this.getVal(data, 'Test_Print_Text', '');
            this.receipt.No_Of_Print = this.getVal(data, 'No_Of_Print', 1);

            const interfaceDetailStr = this.getVal(data, 'Interface_Detail', '');
            this.parseInterfaceDetail(interfaceDetailStr, this.receipt.Printer_Interface);
            this.syncSelectedPrinterCode();
          } else {
            this.receipt = new ReceiptPrinterModel();
            this.receipt.Printer_Interface = 'Printer Driver';
            this.receipt.Printer_Width = '80mm';
            this.receipt.End_Feed_Length = '2';
            this.selectedPrinterCode = '';
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error fetching receipt printer setting', err);
          this.toastService.show('error', 'Failed to load printer settings');
        }
      });
  }

  parseInterfaceDetail(detailStr: string, ifaceType: string): void {
    this.receipt.Printer_Name = '';
    this.receipt.IP_Address = '';
    this.receipt.Port_Number = '9100';
    this.receipt.Bluetooth_Name = '';
    this.receipt.Bluetooth_Add = '';

    if (!detailStr) return;

    try {
      const details = JSON.parse(detailStr);
      this.receipt.No_Of_Print = this.receipt.No_Of_Print || details.No_Of_Print || 1;
      if (ifaceType === 'Printer Driver') {
        this.receipt.Printer_Name = details.Printer_Driver || '';
      } else if (ifaceType === 'Ethernet') {
        this.receipt.IP_Address = details.IP_Address || '';
        this.receipt.Port_Number = (details.Port_Number || 9100).toString();
      } else if (ifaceType === 'Bluetooth') {
        this.receipt.Bluetooth_Name = details.Bluetooth_Name || '';
        this.receipt.Bluetooth_Add = details.Bluetooth_Address || '';
      }

      // Billman Behavior Settings Hydration
      if (details.Printer_Type) this.printerType = details.Printer_Type;
      if (details.Auto_Print_On_Save !== undefined) this.autoPrintOnSave = !!details.Auto_Print_On_Save;
      if (details.Auto_Cut_Paper !== undefined) this.autoCutPaper = !!details.Auto_Cut_Paper;
      if (details.A4_Print_View) this.a4PrintView = details.A4_Print_View;
      if (details.Auto_Print_Checkout !== undefined) this.autoPrintCheckout = !!details.Auto_Print_Checkout;
      if (details.Print_Token_Checkout !== undefined) this.printTokenCheckout = !!details.Print_Token_Checkout;
      if (details.Default_Print_Format) this.defaultBillFormat = details.Default_Print_Format;
      if (details.Bill_Print_Copies) this.billPrintCopies = Number(details.Bill_Print_Copies) || 1;
      if (details.Ask_Copies_Before_Print !== undefined) this.askCopiesBeforePrint = !!details.Ask_Copies_Before_Print;
      if (details.Invoice_Page_Preview !== undefined) this.invoicePagePreview = !!details.Invoice_Page_Preview;
    } catch (e) {
      console.error('Error parsing Interface_Detail JSON', e);
    }
  }

  syncSelectedPrinterCode(): void {
    if (!this.receipt || !this.printerMasterList.length) {
      this.selectedPrinterCode = '';
      return;
    }
    const iface = this.receipt.Printer_Interface;
    const matched = this.printerMasterList.find((p: any) => {
      const pIface = this.getVal(p, 'Printer_Interface', '');
      if (pIface.toLowerCase() !== iface.toLowerCase()) return false;
      if (iface === 'Printer Driver') {
        return this.getVal(p, 'Printer_Name', '').toLowerCase() === (this.receipt.Printer_Name || '').toLowerCase();
      } else if (iface === 'Ethernet') {
        return this.getVal(p, 'IP_Address', '') === this.receipt.IP_Address &&
          this.getVal(p, 'Port_Number', 9100).toString() === (this.receipt.Port_Number || '9100');
      } else if (iface === 'Bluetooth') {
        return this.getVal(p, 'Bluetooth_Name', '').toLowerCase() === (this.receipt.Bluetooth_Name || '').toLowerCase() &&
          this.getVal(p, 'Bluetooth_Address', '') === this.receipt.Bluetooth_Add;
      }
      return false;
    });

    this.selectedPrinterCode = matched ? this.getVal(matched, 'Printer_Code') : '';
    this.cdr.detectChanges();
  }

  selectTill(code: string): void {
    if (this.previousTillCode === code) return;
    this.tillCode = code;
    this.previousTillCode = code;
    this.loadPrinterSetting();
  }

  onInterfaceChange(iface: string): void {
    this.receipt.Printer_Interface = iface;
    this.selectedPrinterCode = '';
    const filtered = this.getFilteredPrinters(iface);
    if (filtered.length > 0) {
      this.selectedPrinterCode = this.getVal(filtered[0], 'Printer_Code');
      this.onPrinterMasterSelect(this.selectedPrinterCode);
    } else {
      this.receipt.Printer_Name = '';
      this.receipt.IP_Address = '';
      this.receipt.Port_Number = '9100';
      this.receipt.Bluetooth_Name = '';
      this.receipt.Bluetooth_Add = '';
    }
    this.cdr.detectChanges();
  }

  getFilteredPrinters(iface?: string): any[] {
    const targetIface = (iface || this.receipt.Printer_Interface || '').toLowerCase();
    return this.printerMasterList.filter((p: any) => {
      const pIface = this.getVal(p, 'Printer_Interface', '').toLowerCase();
      const isActive = this.getVal(p, 'Is_Active', 'A');
      return pIface === targetIface && (isActive === 'A' || isActive === 'Y' || isActive === true);
    });
  }

  onPrinterMasterSelect(code: string): void {
    const p = this.printerMasterList.find((x: any) => this.getVal(x, 'Printer_Code') === code);
    if (p) {
      const paperSize = this.getVal(p, 'Paper_Size', '');
      this.receipt.Printer_Width = this.normalizePrinterWidth(paperSize);

      this.receipt.Printer_Name = this.getVal(p, 'Printer_Name', '');
      this.receipt.IP_Address = this.getVal(p, 'IP_Address', '');
      this.receipt.Port_Number = this.getVal(p, 'Port_Number', 9100).toString();
      this.receipt.Bluetooth_Name = this.getVal(p, 'Bluetooth_Name', '');
      this.receipt.Bluetooth_Add = this.getVal(p, 'Bluetooth_Address', '');
    } else {
      this.receipt.Printer_Name = '';
      this.receipt.IP_Address = '';
      this.receipt.Port_Number = '9100';
      this.receipt.Bluetooth_Name = '';
      this.receipt.Bluetooth_Add = '';
    }
    this.cdr.detectChanges();
  }

  togglePrintAsImage(event: any): void {
    this.receipt.Print_As_Image = event.target.checked ? '1' : '0';
  }

  setPrinterType(type: 'Thermal' | 'A4' | 'A5'): void {
    this.printerType = type;
    if (type === 'Thermal') {
      this.receipt.Printer_Width = '80mm';
    } else if (type === 'A4') {
      this.receipt.Printer_Width = 'A4';
    } else if (type === 'A5') {
      this.receipt.Printer_Width = 'A5';
    }
    this.cdr.detectChanges();
  }

  setDefaultBillFormat(format: 'Receipt' | 'A4' | 'A5'): void {
    this.defaultBillFormat = format;
    this.cdr.detectChanges();
  }

  setCopies(num: number): void {
    this.billPrintCopies = num;
    this.receipt.No_Of_Print = num;
    this.cdr.detectChanges();
  }

  isDefaultPrinter(p: any): boolean {
    const code = this.getVal(p, 'Printer_Code');
    return this.selectedPrinterCode === code || 
      (!!this.receipt.Printer_Name && this.getVal(p, 'Printer_Name')?.toLowerCase() === this.receipt.Printer_Name.toLowerCase());
  }

  setAsActivePrinter(p: any): void {
    const code = this.getVal(p, 'Printer_Code');
    this.selectedPrinterCode = code;
    this.receipt.Printer_Interface = this.getVal(p, 'Printer_Interface', 'Printer Driver');
    this.onPrinterMasterSelect(code);
    this.saveSettings();
  }

  deleteConfiguredPrinter(p: any): void {
    const code = this.getVal(p, 'Printer_Code');
    const name = this.getVal(p, 'Printer_Name');
    Swal.fire({
      title: 'Remove Printer?',
      text: `Are you sure you want to remove "${name}" from My Printers?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, remove it'
    }).then((result) => {
      if (result.isConfirmed) {
        this.printerService.deletePrinter(code).subscribe({
          next: () => {
            this.toastService.success('Printer Removed', `Printer "${name}" has been removed.`);
            this.loadPrinterMasterList();
          },
          error: () => {
            this.toastService.error('Printer', 'Failed to remove printer.');
          }
        });
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // WINDOWS PRINTER DISCOVERY (Direct Control Panel via Electron or Agent)
  // ─────────────────────────────────────────────────────────────────────────────

  async discoverWindowsPrinters(): Promise<void> {
    this.isDiscovering = true;
    this.cdr.detectChanges();

    try {
      if (this.electronSpooler.isElectronApp) {
        const printers = await this.electronSpooler.getPrinters();
        this.discoveredWindowsPrinters = (printers || []).map(p => ({
          name: p.name,
          offline: p.status ? p.status.toLowerCase().includes('offline') : false,
          port: p.port || ''
        }));
        this.availableUsbPrinters = (printers || []).map(p => p.name);
      } else {
        // Fallback discovery if running in browser
        try {
          const res: any = await this.http.get('http://localhost:8081/printers').toPromise();
          if (Array.isArray(res)) {
            this.discoveredWindowsPrinters = res.map((p: any) => ({
              name: typeof p === 'string' ? p : p.name,
              offline: false
            }));
            this.availableUsbPrinters = this.discoveredWindowsPrinters.map(p => p.name);
          }
        } catch {
          this.discoveredWindowsPrinters = [];
          // Print service illa -> fake printers kaatakoodaadhu; manual-aa name type pannalaam
          this.availableUsbPrinters = [];
        }
      }
    } catch (e) {
      console.warn('Printer discovery warning:', e);
    } finally {
      this.isDiscovering = false;
      this.cdr.detectChanges();
    }
  }

  getUnaddedDiscoveredPrinters(): Array<{ name: string; offline: boolean; port?: string }> {
    if (!this.discoveredWindowsPrinters || this.discoveredWindowsPrinters.length === 0) return [];
    const masterNames = this.printerMasterList.map(p => (this.getVal(p, 'Printer_Name', '') || '').toLowerCase().trim());
    return this.discoveredWindowsPrinters.filter(p => !masterNames.includes(p.name.toLowerCase().trim()));
  }

  addDiscoveredPrinter(p: { name: string; offline: boolean; port?: string }): void {
    const selectedBranch = this.branches.find(b => b.Branch_Code === this.branchCode);
    const branchNameStr = selectedBranch?.Branch_Name || this.branchName;
    const now = new Date().toISOString();

    const payload = {
      Printer_Code: '',
      Branch_Code: this.branchCode,
      Branch_Name: branchNameStr,
      Printer_Name: p.name,
      Printer_Interface: 'Printer Driver',
      Paper_Size: this.receipt.Printer_Width || '80mm',
      Is_Active: 'A',
      Created_By: 'admin',
      Created_On: now,
      Updated_By: 'admin',
      Updated_On: now
    };

    this.printerService.createPrinter(payload).subscribe({
      next: (res: any) => {
        this.toastService.success('Printer Added', `Printer "${p.name}" added to My Printers.`);
        const createdCode = res?.data?.Printer_Code || res?.Printer_Code;
        this.loadPrinterMasterList(createdCode);
      },
      error: () => {
        this.toastService.error('Printer', `Failed to add "${p.name}".`);
      }
    });
  }

  dismissDiscoveredBanner(): void {
    this.showDiscoveredBanner = false;
    this.cdr.detectChanges();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SAVE PRINTER SETTINGS (With All Billman Behavior Toggles)
  // ─────────────────────────────────────────────────────────────────────────────

  saveSettings(): void {
    if (!this.tillCode) {
      this.toastService.error('Counter Till', 'Please select a valid Till first.');
      return;
    }

    const validation = this.validatePrinterConfig();
    if (!validation.valid) {
      this.toastService.error('Configuration Error', validation.errorMsg);
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();

    const printData: any = {
      Printer_Type: this.printerType,
      Auto_Print_On_Save: this.autoPrintOnSave,
      Auto_Cut_Paper: this.autoCutPaper,
      A4_Print_View: this.a4PrintView,
      Auto_Print_Checkout: this.autoPrintCheckout,
      Print_Token_Checkout: this.printTokenCheckout,
      Default_Print_Format: this.defaultBillFormat,
      Bill_Print_Copies: this.billPrintCopies,
      Ask_Copies_Before_Print: this.askCopiesBeforePrint,
      Invoice_Page_Preview: this.invoicePagePreview
    };

    if (this.receipt.Printer_Interface === 'Printer Driver') {
      printData.Printer_Driver = this.receipt.Printer_Name;
    } else if (this.receipt.Printer_Interface === 'Ethernet') {
      printData.IP_Address = this.receipt.IP_Address;
      printData.Port_Number = this.receipt.Port_Number;
    } else if (this.receipt.Printer_Interface === 'Bluetooth') {
      printData.Bluetooth_Name = this.receipt.Bluetooth_Name;
      printData.Bluetooth_Address = this.receipt.Bluetooth_Add;
    }

    const payload = {
      Branch_Code: this.branchCode,
      Till_Code: this.tillCode,
      Printer_Width: this.receipt.Printer_Width,
      Printer_Interface: this.receipt.Printer_Interface,
      Interface_Detail: JSON.stringify(printData),
      No_Of_Print: this.receipt.No_Of_Print || this.billPrintCopies || 1,
      Start_Feed_Length: this.receipt.Start_Feed_Length || '0',
      End_Feed_Length: this.receipt.End_Feed_Length || '2',
      Start_Command: this.receipt.Start_Command || 'None',
      End_Command: this.receipt.End_Command || 'None',
      Print_As_Image: this.receipt.Print_As_Image || '1',
      Image_Print_Command: this.receipt.Image_Print_Command || 'None',
      Cash_Drawer_Command: this.receipt.Cash_Drawer_Command || 'None',
      Test_Print_Text: this.receipt.Test_Print_Text || ''
    };

    this.receiptSettingService.savePrintReceipt(this.branchCode, this.tillCode, payload)
      .pipe(finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.success('Printer Settings', 'Printer settings saved successfully');
            try {
              // Update local cache if this machine happens to be currently operating on this till
              const currentActiveTill = localStorage.getItem('Till_Code');
              if (!currentActiveTill || currentActiveTill === this.tillCode) {
                localStorage.setItem('Receipt_Printer_Config', JSON.stringify({
                  ...payload,
                  Printer_Name: this.receipt.Printer_Name
                }));
              }
              localStorage.setItem('Receipt_Printer_Config_TS', Date.now().toString());
            } catch {}
          } else {
            this.toastService.error('Save Failed', res?.message || 'Failed to save printer settings');
          }
        },
        error: (err) => {
          console.error('Error saving settings', err);
          this.toastService.error('Save Error', 'Network error while saving settings');
        }
      });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // TEST PRINT (Direct WinSpooler in Electron / Agent outside)
  // ─────────────────────────────────────────────────────────────────────────────

    const width = this.receipt.Printer_Width || '80mm-48';
    const paperProfile = this.dualPrintEngine.getPaperProfile(width);

    const builder = this.dualPrintEngine.buildHardwareTestReceipt(paperProfile, 'Bros IT Solution', this.receipt.Test_Print_Text);
    const dataToSend = Array.from(builder.toUint8Array());
    const base64 = builder.toBase64();

    this.isTesting = true;
    this.cdr.detectChanges();

    // 1. Direct print in Electron via winspool.drv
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

    // 2. Fallback: PrintAgentService
    const config = {
      Printer_Interface: iface,
      IP_Address: targetPrinter ? this.getVal(targetPrinter, 'IP_Address') : this.receipt.IP_Address,
      Port_Number: targetPrinter ? this.getVal(targetPrinter, 'Port_Number') : this.receipt.Port_Number,
      Bluetooth_Name: targetPrinter ? this.getVal(targetPrinter, 'Bluetooth_Name') : this.receipt.Bluetooth_Name,
      Bluetooth_Add: targetPrinter ? this.getVal(targetPrinter, 'Bluetooth_Address') : this.receipt.Bluetooth_Add,
      Printer_Width: this.receipt.Printer_Width
    };

    this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, Number(this.receipt.No_Of_Print) || 1, config)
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
          console.warn('[ReceiptPrinterConfig] Print agent offline at localhost:8081', err);
          this.toastService.error('Print Service', `Cannot connect to print service for "${targetPrinterName}".`);
        }
      });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // EXACT BILLMAN "ADD LOCAL PRINTER" MODAL LOGIC
  // ─────────────────────────────────────────────────────────────────────────────

  openAddPrinterModal(): void {
    this.modalPrinter = {
      name: '',
      connectionType: 'usb',
      address: '',
      port: '9100',
      paperWidth: this.receipt.Printer_Width || '80mm',
      printerUse: 'Receipt / Bill',
      autoCut: this.autoCutPaper !== undefined ? this.autoCutPaper : true,
      isDefault: this.printerMasterList.length === 0,
      branchCode: this.branchCode
    };
    this.usbSearchFilter = '';
    this.showUsbDropdown = false;
    this.showAddPrinterModal = true;
    this.cdr.detectChanges();

    // Auto scan printers on modal open
    this.scanModalPrinters();
  }

  closeAddPrinterModal(): void {
    this.showAddPrinterModal = false;
    this.showUsbDropdown = false;
    this.cdr.detectChanges();
  }

  async scanModalPrinters(): Promise<void> {
    this.isScanningModal = true;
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
          // Print service illa -> fake printers kaatakoodaadhu; manual-aa name type pannalaam
          this.availableUsbPrinters = [];
          this.modalDiscoveredPrinters = [];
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
    this.modalPrinter.paperWidth = '80mm';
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

    this.savingPrinterModal = true;
    this.cdr.detectChanges();

    const selectedBranch = this.branches.find(b => b.Branch_Code === this.branchCode);
    const branchNameStr = selectedBranch?.Branch_Name || this.branchName;
    const now = new Date().toISOString();

    const payload = {
      Printer_Code: '',
      Branch_Code: this.branchCode,
      Branch_Name: branchNameStr,
      Printer_Name: displayName,
      Printer_Interface: this.modalPrinter.connectionType === 'network' ? 'Ethernet' : 'Printer Driver',
      IP_Address: this.modalPrinter.connectionType === 'network' ? this.modalPrinter.address.trim() : '',
      Port_Number: this.modalPrinter.connectionType === 'network' ? Number(this.modalPrinter.port) || 9100 : 9100,
      Paper_Size: this.modalPrinter.paperWidth,
      Is_Active: 'A',
      Created_By: 'admin',
      Created_On: now,
      Updated_By: 'admin',
      Updated_On: now
    };

    this.printerService.createPrinter(payload)
      .pipe(finalize(() => {
        this.savingPrinterModal = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          this.toastService.success('Printer Added', `Printer "${displayName}" has been added successfully.`);
          const createdCode = res?.data?.Printer_Code || res?.Printer_Code;
          const shouldSetDefault = this.modalPrinter.isDefault;

          this.closeAddPrinterModal();

          this.printerService.getPrinters(this.branchCode).subscribe({
            next: (listRes: any) => {
              this.printerMasterList = listRes?.data || [];
              if (shouldSetDefault) {
                const matched = createdCode 
                  ? this.printerMasterList.find((p: any) => this.getVal(p, 'Printer_Code') === createdCode)
                  : this.printerMasterList.find((p: any) => this.getVal(p, 'Printer_Name') === displayName);
                if (matched) {
                  this.setAsActivePrinter(matched);
                }
              }
              this.cdr.detectChanges();
            }
          });
        },
        error: (err) => {
          console.error('Create printer error:', err);
          this.toastService.error('Printer', 'Failed to save printer.');
        }
      });
  }
}
