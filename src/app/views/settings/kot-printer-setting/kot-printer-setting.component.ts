import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { KOTPrinterSettingService } from './kot-printer-setting.service';
import { KitchenService } from '../../masters/kitchen/kitchen.service';
import { BranchService } from '../../masters/branch/branch.service';
import { ToastService } from '../../../shared/services/toast.service';
import { KOTPrinterModel } from './models/kot-printer-setting.model';
import { RouterModule } from '@angular/router';
import { PrinterService } from '../../masters/printer/printer.service';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { DualPrintEngineService } from '../../../core/printing/engines/dual-print-engine.service';
import { KOTPrintParams } from '../../../core/printing/models/printing.model';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-kot-printer-setting',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './kot-printer-setting.component.html',
  styleUrls: ['./kot-printer-setting.component.scss']
})
export class KOTPrinterSettingComponent implements OnInit, OnDestroy {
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

  public branchCode: string = '';
  public branchName: string = '';
  public previousBranchCode: string = '';
  public branchList: any[] = [];
  public kotPrintList: KOTPrinterModel[] = [];
  public loading: boolean = false;
  public savingIndex: number | null = null;
  
  // Track layout view format: 'grid' = cards grid, 'single' = left tab sidebar list with single kitchen settings on right
  public viewMode: 'grid' | 'single' = 'grid';
  public selectedKitchenIndex: number = 0;
  
  // Track visibility per row index
  public showDriver: boolean[] = [];
  public showBluetooth: boolean[] = [];
  public showEthernet: boolean[] = [];

  public printerMasterList: any[] = [];
  public selectedPrinterCodes: string[] = [];

  private subscription?: Subscription;

  constructor(
    private service: KOTPrinterSettingService,
    private kitchenService: KitchenService,
    private branchService: BranchService,
    private toastService: ToastService,
    private printerMasterService: PrinterService,
    private printAgentService: PrintAgentService,
    private dualPrintEngineService: DualPrintEngineService,
    private cdr: ChangeDetectorRef
  ) {
    const branchData = localStorage.getItem('Login_Details');
    if (branchData) {
      try {
        const parsed = JSON.parse(branchData);
        this.branchCode = parsed.Branch_Code || '';
        this.branchName = parsed.Branch_Name || 'General Branch';
        this.previousBranchCode = this.branchCode;
      } catch (e) {
        console.error('Error parsing Login_Details', e);
      }
    }
  }

  ngOnInit() {
    this.loadDropdowns();
    this.loadPrinterMasterList();
    this.loadBranchesAndSettings();
  }

  loadBranchesAndSettings() {
    this.loading = true;
    this.cdr.detectChanges();

    this.branchService.getBranches().subscribe({
      next: (res: any) => {
        this.branchList = res?.data || (Array.isArray(res) ? res : []);
        if (!this.branchCode && this.branchList.length > 0) {
          this.branchCode = this.branchList[0].Branch_Code;
        }
        
        this.previousBranchCode = this.branchCode;
        this.loadKOTSettings();
      },
      error: (err) => {
        console.error('Error loading branches', err);
        this.loadKOTSettings();
      }
    });
  }

  selectBranch(code: string) {
    if (this.previousBranchCode === code) return;

    Swal.fire({
      title: 'Are you sure?',
      text: 'Any unsaved printer configuration changes for the current branch kitchens will be lost.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, change branch',
      cancelButtonText: 'No, keep current',
      confirmButtonColor: '#3b82f6',
      cancelButtonColor: '#475569'
    }).then((result) => {
      if (result.isConfirmed) {
        this.branchCode = code;
        this.previousBranchCode = code;
        this.loadKOTSettings();
      } else {
        // Revert the selector dropdown back to previous selected branch
        this.branchCode = this.previousBranchCode;
        this.cdr.detectChanges();
      }
    });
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

  loadKOTSettings() {
    if (!this.branchCode) return;

    this.loading = true;
    this.cdr.detectChanges();

    this.kitchenService.getKitchens().subscribe({
      next: (kitchenRes: any) => {
        const kitchens = kitchenRes?.data || (Array.isArray(kitchenRes) ? kitchenRes : []);
        
        this.service.getAllKOTPrintList(this.branchCode).subscribe({
          next: (settingsRes: any) => {
            const settings = settingsRes?.data || [];
            this.mergeKitchensAndSettings(kitchens, settings);
          },
          error: (err) => {
            console.error('Error loading KOT settings, using master list defaults', err);
            this.mergeKitchensAndSettings(kitchens, []);
          }
        });
      },
      error: (err) => {
        console.error('Error loading kitchen master list', err);
        this.service.getAllKOTPrintList(this.branchCode).subscribe({
          next: (settingsRes: any) => {
            const settings = settingsRes?.data || [];
            this.mergeKitchensAndSettings([], settings);
          },
          error: () => {
            this.loading = false;
            this.cdr.detectChanges();
          }
        });
      }
    });
  }

  private mergeKitchensAndSettings(kitchens: any[], settings: any[]) {
    if (kitchens.length === 0 && settings.length > 0) {
      this.mapSettings(settings);
      return;
    }

    const mergedList = kitchens.map((k: any) => {
      const kitchenName = this.getVal(k, 'Kitchen_Name', '');
      const kitchenCode = this.getVal(k, 'Kitchen_Code', '');
      const savedSetting = settings.find((s: any) => {
        const skCode = this.getVal(s, 'Kitchen_Code', '');
        const skName = this.getVal(s, 'Kitchen_Name', '');
        if (skCode && kitchenCode) {
          return skCode.toLowerCase() === kitchenCode.toLowerCase();
        }
        return skName.toLowerCase() === kitchenName.toLowerCase();
      });
      
      if (savedSetting) {
        savedSetting.Kitchen_Code = kitchenCode;
        return savedSetting;
      } else {
        const defaultModel = new KOTPrinterModel();
        defaultModel.Branch_Code = this.branchCode;
        defaultModel.Kitchen_Code = kitchenCode;
        defaultModel.Kitchen_Name = kitchenName;
        return defaultModel;
      }
    });

    this.mapSettings(mergedList);
  }

  private mapSettings(settings: any[]) {
    this.kotPrintList = settings.map((s: any) => {
      const model = new KOTPrinterModel();
      model.Branch_Code = this.getVal(s, 'Branch_Code', this.branchCode);
      model.Kitchen_Code = this.getVal(s, 'Kitchen_Code', '');
      model.Kitchen_Name = this.getVal(s, 'Kitchen_Name', '');
      model.Printer_Width = this.getVal(s, 'Printer_Width', '576');
      model.Printer_Interface = this.getVal(s, 'Printer_Interface', 'Ethernet');
      model.Start_Feed_Length = this.getVal(s, 'Start_Feed_Length', '0');
      model.End_Feed_Length = this.getVal(s, 'End_Feed_Length', '0');
      model.Start_Command = this.getVal(s, 'Start_Command', 'None');
      model.End_Command = this.getVal(s, 'End_Command', 'None');
      model.Print_As_Image = this.getVal(s, 'Print_As_Image', '1');
      model.Image_Print_Command = this.getVal(s, 'Image_Print_Command', 'None');
      model.Cash_Drawer_Command = this.getVal(s, 'Cash_Drawer_Command', 'None');
      model.Test_Print_Text = this.getVal(s, 'Test_Print_Text', '');
      model.No_Of_Print = this.getVal(s, 'No_Of_Print', 1);
      
      const interfaceDetailStr = this.getVal(s, 'Interface_Detail', '');
      this.parseRowInterfaceDetail(model, interfaceDetailStr);
      return model;
    });

    // Populate row-level interface visibilities
    this.showDriver = new Array(this.kotPrintList.length).fill(false);
    this.showBluetooth = new Array(this.kotPrintList.length).fill(false);
    this.showEthernet = new Array(this.kotPrintList.length).fill(false);

    this.kotPrintList.forEach((m, idx) => {
      this.updateRowInterfaceVisibility(idx, m.Printer_Interface);
    });

    this.selectedKitchenIndex = 0;
    this.syncAllSelectedPrinterCodes();
    this.loading = false;
    this.cdr.detectChanges();
  }

  parseRowInterfaceDetail(model: KOTPrinterModel, detailStr: string) {
    if (!detailStr) return;

    try {
      const details = JSON.parse(detailStr);
      model.No_Of_Print = model.No_Of_Print || details.No_Of_Print || 1;
      const iface = model.Printer_Interface;
      if (iface === 'Printer Driver') {
        model.Printer_Name = details.Printer_Driver || '';
      } else if (iface === 'Ethernet') {
        model.IP_Address = details.IP_Address || '';
        model.Port_Number = details.Port_Number || '9100';
      } else if (iface === 'Bluetooth') {
        model.Bluetooth_Name = details.Bluetooth_Name || '';
        model.Bluetooth_Add = details.Bluetooth_Address || '';
      }
    } catch (e) {
      console.error('Error parsing row Interface_Detail', e);
    }
  }

  selectRowInterface(idx: number, iface: string) {
    this.kotPrintList[idx].Printer_Interface = iface;
    this.selectedPrinterCodes[idx] = ''; // Reset selection on interface change
    this.updateRowInterfaceVisibility(idx, iface);
  }

  updateRowInterfaceVisibility(idx: number, iface: string) {
    this.showDriver[idx] = iface === 'Printer Driver';
    this.showBluetooth[idx] = iface === 'Bluetooth';
    this.showEthernet[idx] = iface === 'Ethernet';
    this.cdr.detectChanges();
  }

  CheckRowItem(event: any, idx: number) {
    this.kotPrintList[idx].Print_As_Image = event.target.checked ? '1' : '0';
    this.cdr.detectChanges();
  }

  saveRowSettings(idx: number) {
    const item = this.kotPrintList[idx];
    this.savingIndex = idx;
    this.cdr.detectChanges();

    let printData: any = {};
    if (item.Printer_Interface === 'Printer Driver') {
      printData = { Printer_Driver: item.Printer_Name };
    } else if (item.Printer_Interface === 'Ethernet') {
      printData = { IP_Address: item.IP_Address, Port_Number: item.Port_Number };
    } else if (item.Printer_Interface === 'Bluetooth') {
      printData = { Bluetooth_Name: item.Bluetooth_Name, Bluetooth_Address: item.Bluetooth_Add };
    }
    const payload = {
      Kitchen_Code: item.Kitchen_Code,
      Kitchen_Name: item.Kitchen_Name,
      Printer_Width: item.Printer_Width,
      Printer_Interface: item.Printer_Interface,
      Interface_Detail: JSON.stringify(printData),
      No_Of_Print: item.No_Of_Print || 1,
      Start_Feed_Length: item.Start_Feed_Length,
      End_Feed_Length: item.End_Feed_Length,
      Start_Command: item.Start_Command,
      End_Command: item.End_Command,
      Print_As_Image: item.Print_As_Image,
      Image_Print_Command: item.Image_Print_Command,
      Cash_Drawer_Command: item.Cash_Drawer_Command,
      Test_Print_Text: item.Test_Print_Text || ''
    };

    this.service.saveKotPrint(this.branchCode, payload)
      .pipe(finalize(() => {
        this.savingIndex = null;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res && res.status) {
            this.toastService.show('success', `Settings for ${item.Kitchen_Name} updated successfully`);
          } else {
            this.toastService.show('error', res.message || 'Failed to save KOT printer settings');
          }
        },
        error: (err) => {
          console.error('Error saving KOT settings', err);
          this.toastService.show('error', 'Network error while saving settings');
        }
      });
  }

  testRowPrint(idx: number) {
    const item = this.kotPrintList[idx];
    const kitchenName = item.Kitchen_Name || 'MAIN KITCHEN';
    const kitchenCode = item.Kitchen_Code || 'K001';
    const now = new Date();
    const nowFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ', ' +
                         now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

    const kotParams: KOTPrintParams = {
      kotNo: '000001',
      subKotNo: 1,
      isReorder: false,
      tableName: 'TEST TABLE - A1',
      tableDisplay: 'TEST TABLE - A1',
      orderType: 'DINE_IN',
      customerName: 'Test Customer',
      kitchenName: kitchenName,
      kitchenCode: kitchenCode,
      dateStr: nowFormatted,
      items: [
        { Product_Name: 'Masala Dosa', Variant_Name: 'Regular', qty: 2, note: item.Test_Print_Text || '' },
        { Product_Name: 'Filter Coffee', Variant_Name: '', qty: 1, note: '' }
      ]
    };

    const printerConfig = {
      ...item,
      Paper_Width: item.Printer_Width === '384' ? '58mm' : '80mm',
      Printer_Width: item.Printer_Width === '384' ? '58mm' : '80mm',
      Printer_Interface: item.Printer_Interface || 'Ethernet',
      IP_Address: item.IP_Address || '',
      Port_Number: item.Port_Number || 9100,
      Printer_Name: item.Printer_Name || '',
      No_Of_Print: item.No_Of_Print || 1
    };

    if (item.No_Of_Print > 2) {
      Swal.fire({
        title: 'Confirm Print Copies',
        text: `You have requested to print ${item.No_Of_Print} copies. Are you sure you want to proceed?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Yes, Print',
        cancelButtonText: 'Cancel'
      }).then((result) => {
        if (result.isConfirmed) {
          this.executeTestRowPrint(kotParams, printerConfig, item);
        }
      });
    } else {
      this.executeTestRowPrint(kotParams, printerConfig, item);
    }
  }

  executeTestRowPrint(kotParams: KOTPrintParams, config: any, item: any) {
    const kitchenName = item.Kitchen_Name || 'Kitchen';
    this.dualPrintEngineService.printKOT(kotParams, config).subscribe({
      next: (res: any) => {
        console.log(`[KotSettings] ✅ Test KOT sent to ${kitchenName}:`, res);
        this.toastService.show('success', `Test KOT sent to ${kitchenName} successfully`);
      },
      error: (err: any) => {
        console.error(`[KotSettings] ❌ Test KOT failed on ${kitchenName}:`, err);
        const errMsg = err?.message || 'Printer unreachable or offline';
        if (item.Printer_Interface === 'Ethernet') {
          const ip = item.IP_Address || 'unknown';
          const port = item.Port_Number || 9100;
          this.toastService.show('error', `Print failed on "${kitchenName}" (${ip}:${port}): ${errMsg}`);
        } else {
          const pName = item.Printer_Name || 'Printer Driver';
          this.toastService.show('error', `Print failed on "${kitchenName}" ("${pName}"): ${errMsg}`);
        }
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
        this.syncAllSelectedPrinterCodes();
        this.cdr.detectChanges();
      }
    });
  }

  syncAllSelectedPrinterCodes() {
    if (!this.kotPrintList.length || !this.printerMasterList.length) {
      this.selectedPrinterCodes = [];
      return;
    }
    this.selectedPrinterCodes = this.kotPrintList.map(item => {
      const iface = item.Printer_Interface;
      const matched = this.printerMasterList.find((p: any) => {
        const pIface = this.getVal(p, 'Printer_Interface', '');
        if (pIface.toLowerCase() !== iface.toLowerCase()) return false;
        if (iface === 'Printer Driver') {
          return this.getVal(p, 'Printer_Name', '').toLowerCase() === item.Printer_Name?.toLowerCase();
        } else if (iface === 'Ethernet') {
          return this.getVal(p, 'IP_Address', '') === item.IP_Address &&
                 this.getVal(p, 'Port_Number', 9100).toString() === item.Port_Number;
        } else if (iface === 'Bluetooth') {
          return this.getVal(p, 'Bluetooth_Name', '').toLowerCase() === item.Bluetooth_Name?.toLowerCase() &&
                 this.getVal(p, 'Bluetooth_Address', '') === item.Bluetooth_Add;
        }
        return false;
      });
      return matched ? this.getVal(matched, 'Printer_Code', '') : '';
    });
    this.cdr.detectChanges();
  }

  getFilteredPrinters(iface: string): any[] {
    return this.printerMasterList.filter((p: any) => 
      this.getVal(p, 'Printer_Interface', '').toLowerCase() === iface.toLowerCase() &&
      this.getVal(p, 'Is_Active', 'A') === 'A'
    );
  }

  onPrinterMasterSelect(idx: number, code: string) {
    const item = this.kotPrintList[idx];
    const p = this.printerMasterList.find((x: any) => this.getVal(x, 'Printer_Code') === code);
    if (p) {
      const paperSize = this.getVal(p, 'Paper_Size', '').toLowerCase();
      if (paperSize.includes('2 inch') || paperSize.includes('58mm') || paperSize.includes('48 mm')) {
        item.Printer_Width = '384';
      } else {
        item.Printer_Width = '576';
      }

      item.Printer_Name = this.getVal(p, 'Printer_Name', '');
      item.IP_Address = this.getVal(p, 'IP_Address', '');
      item.Port_Number = this.getVal(p, 'Port_Number', 9100).toString();
      item.Bluetooth_Name = this.getVal(p, 'Bluetooth_Name', '');
      item.Bluetooth_Add = this.getVal(p, 'Bluetooth_Address', '');
    } else {
      item.Printer_Name = '';
      item.IP_Address = '';
      item.Port_Number = '9100';
      item.Bluetooth_Name = '';
      item.Bluetooth_Add = '';
    }
    this.cdr.detectChanges();
  }
}
