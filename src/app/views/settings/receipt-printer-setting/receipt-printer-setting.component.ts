import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ReceiptPrinterSettingService } from './receipt-printer-setting.service';
import { CounterService } from '../../masters/counter/counter.service';
import { ToastService } from '../../../shared/services/toast.service';
import { ReceiptPrinterModel } from './models/receipt-printer-setting.model';
import { RouterModule } from '@angular/router';
import { PrinterService } from '../../masters/printer/printer.service';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { DualPrintEngineService } from '../../../core/printing/engines/dual-print-engine.service';
import { PrintReceiptParams } from '../../../core/printing/models/printing.model';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-receipt-printer-setting',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './receipt-printer-setting.component.html',
  styleUrls: ['./receipt-printer-setting.component.scss']
})
export class ReceiptPrinterSettingComponent implements OnInit, OnDestroy {
  public printWidthList: any[] = [
    { Pixel: '576', Printer_Width: '80mm (576px)' },
    { Pixel: '384', Printer_Width: '58mm (384px)' }
  ];
  public interfaceList: any[] = [
    { Printer_Interface: 'Ethernet' },
    { Printer_Interface: 'Printer Driver' },
    { Printer_Interface: 'Bluetooth' }
  ];
  public escposCommands: any[] = [];

  public drawerCommandList: any[] = [
    { Command_Name: 'None' },
    { Command_Name: 'Standard' }
  ];
  public startCommandList: any[] = [
    { Command_Name: 'None' },
    { Command_Name: 'Standard' }
  ];
  public endCommandList: any[] = [
    { Command_Name: 'None' },
    { Command_Name: 'Standard' }
  ];
  public imgCommandList: any[] = [
    { Command_Name: 'None' },
    { Command_Name: 'Standard' }
  ];

  public tillList: any[] = [];
  public tillCode: string = '';
  public previousTillCode: string = '';
  public branchCode: string = '';
  public branchName: string = '';
  public receipt: ReceiptPrinterModel = new ReceiptPrinterModel();

  public loading: boolean = false;
  public saving: boolean = false;

  public showDriver: boolean = false;
  public showBluetooth: boolean = false;
  public showEthernet: boolean = true;

  public printerMasterList: any[] = [];
  public selectedPrinterCode: string = '';

  private dualPrintEngine = inject(DualPrintEngineService);
  private subscription?: Subscription;

  constructor(
    private service: ReceiptPrinterSettingService,
    private counterService: CounterService,
    private toastService: ToastService,
    private printerMasterService: PrinterService,
    private printAgentService: PrintAgentService,
    private cdr: ChangeDetectorRef
  ) {
    const branchData = localStorage.getItem('Login_Details');
    if (branchData) {
      try {
        const parsed = JSON.parse(branchData);
        this.branchCode = parsed.Branch_Code || '';
        this.branchName = parsed.Branch_Name || 'General Branch';
      } catch (e) {
        console.error('Error parsing Login_Details', e);
      }
    }
    const savedTill = localStorage.getItem('Till_Code');
    if (savedTill) {
      this.tillCode = savedTill;
      this.previousTillCode = savedTill;
    }
  }

  ngOnInit() {
    this.loadDropdowns();
    this.loadPrinterMasterList();
    this.loadTills();
  }

  ngOnDestroy() {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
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

  loadDropdowns() {
    this.service.printerWidth().subscribe({
      next: (res: any) => {
        if (res && res.data && res.data.length > 0) {
          this.printWidthList = res.data;
        }
        this.cdr.detectChanges();
      }
    });

    this.service.printInterface().subscribe({
      next: (res: any) => {
        if (res && res.data && res.data.length > 0) {
          this.interfaceList = res.data;
        }
        this.cdr.detectChanges();
      }
    });

    this.service.ESCPCommand().subscribe({
      next: (res: any) => {
        if (res && res.data && res.data.length > 0) {
          this.escposCommands = res.data;
          this.drawerCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Drawer');
          this.startCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Start');
          this.endCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'End');
          this.imgCommandList = this.escposCommands.filter((x: any) => this.getVal(x, 'Command_Type') === 'Image');
        }
        this.cdr.detectChanges();
      }
    });
  }

  loadTills() {
    this.loading = true;
    this.cdr.detectChanges();

    this.counterService.getCounters().subscribe({
      next: (res: any) => {
        const counters = res?.data || (Array.isArray(res) ? res : []);
        this.tillList = counters.map((c: any) => ({
          Till_Code: c.Counter_Code,
          Till_Name: c.Counter_Name,
          Custom_Label: `${c.Counter_Code} - ${c.Counter_Name}`
        }));

        // Select Main Counter by default
        const mainCounter = this.tillList.find((t: any) =>
          (this.getVal(t, 'Till_Name', '')).toLowerCase().includes('main')
        );

        if (mainCounter) {
          this.tillCode = mainCounter.Till_Code;
        } else if (this.tillList.length > 0) {
          this.tillCode = this.tillList[0].Till_Code;
        }

        if (this.tillCode && typeof localStorage !== 'undefined') {
          try { localStorage.setItem('Till_Code', this.tillCode); } catch {}
        }

        this.previousTillCode = this.tillCode;
        this.loadPrinterSetting();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  selectTill(code: string) {
    if (this.previousTillCode === code) return;

    Swal.fire({
      title: 'Are you sure?',
      text: 'Any unsaved printer settings on the current counter will be lost.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, switch Till',
      cancelButtonText: 'No, keep current',
      confirmButtonColor: '#3b82f6',
      cancelButtonColor: '#475569'
    }).then((result) => {
      if (result.isConfirmed) {
        this.tillCode = code;
        this.previousTillCode = code;
        this.loadPrinterSetting();
      } else {
        // Revert the selector dropdown back to previous selected till
        this.tillCode = this.previousTillCode;
        this.cdr.detectChanges();
      }
    });
  }

  loadPrinterSetting() {
    if (!this.tillCode) {
      this.loading = false;
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    this.service.getAllPrintReceipt(this.branchCode, this.tillCode)
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res && res.status && res.data) {
            const data = res.data;
            this.receipt.Printer_Width = this.getVal(data, 'Printer_Width', '576');
            this.receipt.Printer_Interface = this.getVal(data, 'Printer_Interface', 'Ethernet');
            this.receipt.Start_Feed_Length = this.getVal(data, 'Start_Feed_Length', '0');
            this.receipt.End_Feed_Length = this.getVal(data, 'End_Feed_Length', '0');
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
            // Default setup for a fresh till
            this.receipt = new ReceiptPrinterModel();
            this.selectedPrinterCode = '';
          }
          this.updateInterfaceVisibility(this.receipt.Printer_Interface);
        },
        error: (err) => {
          console.error('Error fetching receipt printer setting', err);
          this.toastService.show('error', 'Failed to load printer settings');
        }
      });
  }

  parseInterfaceDetail(detailStr: string, ifaceType: string) {
    // Reset helper fields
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
        this.receipt.Port_Number = details.Port_Number || '9100';
      } else if (ifaceType === 'Bluetooth') {
        this.receipt.Bluetooth_Name = details.Bluetooth_Name || '';
        this.receipt.Bluetooth_Add = details.Bluetooth_Address || '';
      }
    } catch (e) {
      console.error('Error parsing Interface_Detail JSON', e);
    }
  }

  selectInterface(iface: string) {
    this.receipt.Printer_Interface = iface;
    this.selectedPrinterCode = ''; // Reset selection on interface change
    this.updateInterfaceVisibility(iface);
  }

  updateInterfaceVisibility(iface: string) {
    this.showDriver = iface === 'Printer Driver';
    this.showBluetooth = iface === 'Bluetooth';
    this.showEthernet = iface === 'Ethernet';
    this.cdr.detectChanges();
  }

  CheckItem(event: any) {
    this.receipt.Print_As_Image = event.target.checked ? '1' : '0';
    this.cdr.detectChanges();
  }

  saveSettings() {
    if (!this.tillCode) {
      this.toastService.show('error', 'Please select a valid Till first');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();

    let printData: any = {};
    if (this.receipt.Printer_Interface === 'Printer Driver') {
      printData = { Printer_Driver: this.receipt.Printer_Name };
    } else if (this.receipt.Printer_Interface === 'Ethernet') {
      printData = { IP_Address: this.receipt.IP_Address, Port_Number: this.receipt.Port_Number };
    } else if (this.receipt.Printer_Interface === 'Bluetooth') {
      printData = { Bluetooth_Name: this.receipt.Bluetooth_Name, Bluetooth_Address: this.receipt.Bluetooth_Add };
    }
    const payload = {
      Branch_Code: this.branchCode,
      Till_Code: this.tillCode,
      Printer_Width: this.receipt.Printer_Width,
      Printer_Interface: this.receipt.Printer_Interface,
      Interface_Detail: JSON.stringify(printData),
      No_Of_Print: this.receipt.No_Of_Print || 1,
      Start_Feed_Length: this.receipt.Start_Feed_Length,
      End_Feed_Length: this.receipt.End_Feed_Length,
      Start_Command: this.receipt.Start_Command,
      End_Command: this.receipt.End_Command,
      Print_As_Image: this.receipt.Print_As_Image,
      Image_Print_Command: this.receipt.Image_Print_Command,
      Cash_Drawer_Command: this.receipt.Cash_Drawer_Command,
      Test_Print_Text: this.receipt.Test_Print_Text || ''
    };

    this.service.savePrintReceipt(this.branchCode, this.tillCode, payload)
      .pipe(finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res && res.status) {
            this.toastService.show('success', 'Printer settings updated successfully');
            if (typeof localStorage !== 'undefined') {
              try {
                const currentActiveTill = localStorage.getItem('Till_Code');
                if (!currentActiveTill || currentActiveTill === this.tillCode) {
                  localStorage.setItem('Receipt_Printer_Config', JSON.stringify({
                    ...payload,
                    Printer_Name: this.receipt.Printer_Name
                  }));
                  localStorage.setItem('Receipt_Printer_Config_TS', Date.now().toString());
                }
              } catch {}
            }
            this.loadPrinterSetting();
          } else {
            this.toastService.show('error', res.message || 'Failed to save printer settings');
          }
        },
        error: (err) => {
          console.error('Error saving settings', err);
          this.toastService.show('error', 'Network error while saving settings');
        }
      });
  }

  testPrint() {
    const selectedTill = this.tillList.find((t: any) => t.Till_Code === this.tillCode);
    const tillName = selectedTill ? selectedTill.Till_Name : 'Main Till';
    const now = new Date();
    const nowFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
      now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    let storedBranch: any = undefined;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('POS_ACTIVE_BRANCH') : null;
      if (raw) storedBranch = JSON.parse(raw);
    } catch {}

    const testParams: PrintReceiptParams = {
      slipKind: 'TEST_PRINT',
      documentTitle: 'RECEIPT TEST PRINT SUCCESSFUL',
      documentSubtitle: '<-- Hi I am Working -->',
      testMessage: this.receipt.Test_Print_Text || '',
      branchCode: this.branchCode || 'B00001',
      orderNo: 'TEST-001',
      dateStr: nowFormatted,
      tillCode: this.tillCode || 'C00001',
      tillName: `${this.tillCode || 'C00001'} - ${tillName}`,
      cashierName: 'Admin',
      orderType: this.receipt.Printer_Interface || 'Printer Driver',
      tableName: '',
      waiterName: '',
      cart: [
        { Product_Name: 'Test Item 1', qty: 1, Selling_Price: 100, MRP_Price: 100, Total_Amount: 100 } as any
      ],
      subTotal: 100,
      gstAmount: 0,
      receiptServiceCharge: 0,
      receiptGrandTotal: 100,
      receiptCashPaid: 100,
      receiptChangeDue: 0,
      paymentMode: 'CASH',
      customFooterLines: [
        `Printer: ${this.receipt.Printer_Name || 'RP80 PRINTER'} | Width: ${this.receipt.Printer_Width || '80mm'}`
      ],
      branchProfile: {
        branchData: storedBranch,
        restaurantName: String(storedBranch?.Branch_Name || this.branchName || 'Main Branch').trim(),
        addressLine1: String(storedBranch?.Address || '').trim(),
        phone: String(storedBranch?.Phone_No || '').trim(),
        gstin: String(storedBranch?.GST_UIN || '').trim()
      } as any
    };

    const printhtml = this.dualPrintEngine.buildReceiptHtml(testParams);

    let printData: any = {};
    if (this.receipt.Printer_Interface === 'Printer Driver') {
      printData = { Printer_Driver: this.receipt.Printer_Name };
    } else if (this.receipt.Printer_Interface === 'Ethernet') {
      printData = { IP_Address: this.receipt.IP_Address, Port_Number: this.receipt.Port_Number };
    } else if (this.receipt.Printer_Interface === 'Bluetooth') {
      printData = { Bluetooth_Name: this.receipt.Bluetooth_Name, Bluetooth_Address: this.receipt.Bluetooth_Add };
    }

    const postdata = [
      {
        No_Of_Print: this.receipt.No_Of_Print || 1,
        Test_Print_Text: `Branch: ${this.branchCode} - ${this.branchName}\nTill: ${this.tillCode} - ${tillName}\n${this.receipt.Test_Print_Text || ''}`,
        Data_To_Print: printhtml,
        Printer_Width: this.receipt.Printer_Width,
        Printer_Interface: this.receipt.Printer_Interface,
        Interface_Detail: JSON.stringify(printData),
        Start_Feed_Length: this.receipt.Start_Feed_Length || '0',
        End_Feed_Length: this.receipt.End_Feed_Length || '6',
        Start_Command: this.receipt.Start_Command,
        End_Command: this.receipt.End_Command,
        Print_As_Image: this.receipt.Print_As_Image,
        Image_Print_Command: this.receipt.Image_Print_Command,
        Cash_Drawer_Command: this.receipt.Cash_Drawer_Command
      }
    ];

    if (this.receipt.No_Of_Print > 2) {
      Swal.fire({
        title: 'Confirm Print Copies',
        text: `You have requested to print ${this.receipt.No_Of_Print} copies. Are you sure you want to proceed?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Yes, Print',
        cancelButtonText: 'Cancel'
      }).then((result) => {
        if (result.isConfirmed) {
          this.executeTestPrint(postdata);
        }
      });
    } else {
      this.executeTestPrint(postdata);
    }
  }

  executeTestPrint(postdata: any[]) {
    const printHtml = postdata[0].Data_To_Print;
    this.printAgentService.sendToPrintAgent(printHtml, this.receipt).subscribe({
      next: (res: any) => {
        const text = (typeof res === 'string' ? res : res?.message || '').trim().toUpperCase();
        if (text.includes('FAILED') || text.includes('ERROR')) {
          console.warn(`[ReceiptSettings] Print Agent returned ${text}. Printer Name in Windows might not match "${this.receipt.Printer_Name}". Opening browser print fallback.`);
          this.fallbackBrowserPrint(printHtml);
          this.toastService.show('error', `Print failed on "${this.receipt.Printer_Name}". Check Windows Printer Name.`);
        } else {
          this.toastService.show('success', `Test print sent to ${this.receipt.Printer_Name || 'printer'}`);
        }
      },
      error: (err) => {
        console.warn('[ReceiptSettings] Print Agent offline or unreachable, opening Browser Print fallback:', err);
        this.fallbackBrowserPrint(printHtml);
        this.toastService.show('success', 'Print agent offline. Opened browser print preview.');
      }
    });
  }

  private fallbackBrowserPrint(html: string) {
    const printWindow = window.open('', '_blank', 'width=380,height=600');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
      }, 300);
    }
  }

  loadPrinterMasterList() {
    this.printerMasterService.getPrinters().subscribe({
      next: (res: any) => {
        this.printerMasterList = res?.data || [];
        this.syncSelectedPrinterCode();
        this.cdr.detectChanges();
      }
    });
  }

  syncSelectedPrinterCode() {
    if (!this.receipt || !this.printerMasterList.length) {
      this.selectedPrinterCode = '';
      return;
    }
    const iface = this.receipt.Printer_Interface;
    const matched = this.printerMasterList.find((p: any) => {
      const pIface = this.getVal(p, 'Printer_Interface', '');
      if (pIface.toLowerCase() !== iface.toLowerCase()) return false;
      if (iface === 'Printer Driver') {
        return this.getVal(p, 'Printer_Name', '').toLowerCase() === this.receipt.Printer_Name?.toLowerCase();
      } else if (iface === 'Ethernet') {
        return this.getVal(p, 'IP_Address', '') === this.receipt.IP_Address &&
          this.getVal(p, 'Port_Number', 9100).toString() === this.receipt.Port_Number;
      } else if (iface === 'Bluetooth') {
        return this.getVal(p, 'Bluetooth_Name', '').toLowerCase() === this.receipt.Bluetooth_Name?.toLowerCase() &&
          this.getVal(p, 'Bluetooth_Address', '') === this.receipt.Bluetooth_Add;
      }
      return false;
    });
    this.selectedPrinterCode = matched ? this.getVal(matched, 'Printer_Code') : '';
    this.cdr.detectChanges();
  }

  getFilteredPrinters(iface: string): any[] {
    return this.printerMasterList.filter((p: any) =>
      this.getVal(p, 'Printer_Interface', '').toLowerCase() === iface.toLowerCase() &&
      this.getVal(p, 'Is_Active', 'A') === 'A'
    );
  }

  onPrinterMasterSelect(code: string) {
    const p = this.printerMasterList.find((x: any) => this.getVal(x, 'Printer_Code') === code);
    if (p) {
      const paperSize = this.getVal(p, 'Paper_Size', '').toLowerCase();
      if (paperSize.includes('2 inch') || paperSize.includes('58mm') || paperSize.includes('48 mm')) {
        this.receipt.Printer_Width = '384';
      } else {
        this.receipt.Printer_Width = '576';
      }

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
}
