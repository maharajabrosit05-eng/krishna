import { Component, OnInit, OnDestroy, ChangeDetectorRef, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription, forkJoin, of } from 'rxjs';
import { finalize, switchMap, map, catchError } from 'rxjs/operators';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ReceiptTemplate } from './models/receipt-template.model';
import { ReceiptTemplateService } from './services/receipt-template.service';
import { CounterService } from '../../masters/counter/counter.service';
import { ToastService } from '../../../shared/services/toast.service';
import { PosService } from '../../pos/pos.service';
import { BranchSettingsService } from '../branch-settings.service';
import { BranchService } from '../../masters/branch/branch.service';
import { ReceiptPrinterSettingService } from '../receipt-printer-setting/receipt-printer-setting.service';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { DualPrintEngineService } from '../../../core/printing/engines/dual-print-engine.service';
import { ThermalRasterizer } from '../../../core/printing/engines/thermal-rasterizer';
import { buildReceiptHtml, PrintReceiptParams } from '../../pos/pos-print.templates';
import { resolveCounterDisplayName, formatKotLast6Digits } from '../../../core/printing/builders/receipt-print.builder';


@Component({
  selector: 'app-receipt-template',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './receipt-template.component.html',
  styleUrls: ['./receipt-template.component.scss']
})
export class ReceiptTemplateComponent implements OnInit, OnDestroy, OnChanges {
  public LangList = ['English', 'Tamil'];
  public tillCode: string = '';
  @Input() public branchCode: string = '';
  public receiptModel: ReceiptTemplate = new ReceiptTemplate();
  public TillList: any[] = [];
  public loading: boolean = true;
  public saving: boolean = false;
  public safeThermalReceiptHtml: SafeHtml = '';

  // Print & Preview Mode Input Properties
  @Input() public mode: 'edit' | 'print' | 'preview' = 'edit';
  @Input() public isInvoice: boolean = false;
  @Input() public orderId: number | null = null;
  @Input() public currentTokenNo: number = 0;
  @Input() public tokenIncludeBillSetting: boolean = false;
  @Input() public printData: any = null;

  public printModel: any = null;

  public dummyCart = [
    { Product_Name: 'Paneer Pizza', Variant_Name: 'Small', qty: 5, Selling_Price: 299.00, totalAmount: 1495.00, Product_Code: 'P-010', SKU_Code: 'SKU-PIZZA-01', HSN_Code: '9963', Is_Taxable: 'Y', Gst_Name: '5', Sub_KOT_No: 1, discountAmount: 0 },
    { Product_Name: 'French Fries', Variant_Name: '', qty: 3, Selling_Price: 90.00, totalAmount: 270.00, Product_Code: 'P-012', SKU_Code: '', HSN_Code: '', Is_Taxable: 'Y', Gst_Name: '5', Sub_KOT_No: 1, discountAmount: 0 }
  ];

  get cartItems(): any[] {
    return (this.printModel && this.printModel.cart) ? this.printModel.cart : this.dummyCart;
  }

  get totalQtySum(): number {
    return this.cartItems.reduce((sum, item) => sum + (parseFloat(item.qty) || 0), 0);
  }

  get orderNo(): string {
    // 1. If printModel has real DB Bill_No (e.g. Bo/4/26-27)
    if (this.printModel?.orderNo && String(this.printModel.orderNo).includes('/')) {
      return String(this.printModel.orderNo).replace(/^#\s*/, '');
    }
    // 2. If printData has real DB Bill_No
    const pBillNo = (this.printData as any)?.Bill_No || (this.printData as any)?.billNo;
    if (pBillNo && String(pBillNo).includes('/')) {
      return String(pBillNo).replace(/^#\s*/, '');
    }
    const pOrderNo = this.printData?.orderNo;
    if (pOrderNo && String(pOrderNo).includes('/')) {
      return String(pOrderNo).replace(/^#\s*/, '');
    }
    if (this.printModel?.orderNo) return String(this.printModel.orderNo).replace(/^#\s*/, '');
    const fromPrint = (this.printData as any)?.billNo || this.printData?.orderNo || (this.printData as any)?.Bill_No || (this.printData as any)?.Bill_Id;
    if (fromPrint) return String(fromPrint).replace(/^#\s*/, '');
    if (this.printModel?.orderNo) return String(this.printModel.orderNo).replace(/^#\s*/, '');
    if (this.orderId) return String(this.orderId);
    return '';
  }

  get shortBillNo(): string {
    const full = this.orderNo;
    return full ? full.substring(Math.max(0, full.length - 6)) : '';
  }

  get kotNo(): string {
    const fromPrint = this.printData?.kotNo || (this.printData as any)?.KOT_No || (this.printData as any)?.kot_no;
    if (fromPrint) return formatKotLast6Digits(fromPrint);
    if (this.printModel?.kotNo) return formatKotLast6Digits(this.printModel.kotNo);
    return '';
  }

  public get displayCounterName(): string {
    const fromPrint = (this.printData as any)?.tillName || (this.printData as any)?.tillCode;
    return resolveCounterDisplayName(fromPrint);
  }

  get savingsAmount(): number {
    return this.printModel ? this.printModel.savingsAmount : 45.00;
  }

  get printDate(): string {
    return this.printModel ? this.printModel.dateStr : (new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  }

  get orderType(): string {
    return this.printModel ? this.printModel.orderType : 'Dine In';
  }

  get tableName(): string {
    return this.printModel ? this.printModel.tableName : 'T-04';
  }

  get loggedInUserName(): string {
    try {
      const loginData = localStorage.getItem('Login_Details');
      if (loginData) {
        const parsed = JSON.parse(loginData);
        const raw = parsed.Employee_Name || parsed.employeeName || parsed.UserName || parsed.userName || parsed.Login_Id || parsed.Employee_Code || '';
        return (raw || '').replace(/^(?:CASHIER|WAITER|CAPTAIN|ADMIN|STAFF)\s*[-:\/]?\s*/i, '').trim();
      }
    } catch {}
    return '';
  }

  get waiterName(): string {
    const raw = this.printModel ? this.printModel.waiterName : '';
    return (raw || '').replace(/^(?:CASHIER|WAITER|CAPTAIN|ADMIN|STAFF)\s*[-:\/]?\s*/i, '').trim() || 'Admin';
  }

  get cashierName(): string {
    const val = this.printModel ? this.printModel.cashierName : '';
    const resolved = (val && val !== 'Admin' && val !== 'API ERROR') ? val : (this.loggedInUserName || val || 'Admin');
    return (resolved || '').replace(/^(?:CASHIER|WAITER|CAPTAIN|ADMIN|STAFF)\s*[-:\/]?\s*/i, '').trim() || 'Admin';
  }

  get customerName(): string {
    return this.printModel ? (this.printModel.customer || '') : 'Suresh Kumar';
  }

  get customerPhone(): string {
    return this.printModel ? this.printModel.customerPhone : '9876543210';
  }

  get customerAddress(): string {
    return this.printModel ? (this.printModel.customerAddress || '') : '12, Gandhi Road, Chennai';
  }

  get tokenNumber(): number {
    return this.printModel ? (this.printModel.tokenNo || 0) : 42;
  }

  get subTotalAmount(): number {
    if (this.printModel) return this.printModel.subTotal;
    return this.dummyCart.reduce((sum, item) => sum + item.totalAmount, 0); // 1765.00
  }

  get totalTaxAmount(): number {
    if (this.printModel) return this.printModel.gstAmount;
    return 88.25;
  }

  get grandTotalAmount(): number {
    if (this.printModel) return this.printModel.receiptGrandTotal;
    return 1853.00;
  }

  get taxableSumAmount(): number {
    if (this.printModel) {
      return this.cartItems.reduce((sum, item) => {
        if (item.Is_Taxable === 'Y') {
          return sum + (item.totalAmount || 0);
        }
        return sum;
      }, 0);
    }
    return 1765.00;
  }

  // Dynamic GST slab grouping from cart items
  get gstSlabs(): { name: string; rate: number; taxable: number; tax: number }[] {
    if (!this.printModel) {
      return [
        { name: 'SGST (2.5%)', rate: 2.5, taxable: 1765.00, tax: 44.13 },
        { name: 'CGST (2.5%)', rate: 2.5, taxable: 1765.00, tax: 44.13 }
      ];
    }
    const slabMap: { [key: number]: { taxable: number; tax: number } } = {};
    this.cartItems.forEach((item: any) => {
      if (item.Is_Taxable === 'Y') {
        const rate = parseFloat(item.Gst_Name) || 0;
        if (!slabMap[rate]) slabMap[rate] = { taxable: 0, tax: 0 };
        slabMap[rate].taxable += item.totalAmount || 0;
        slabMap[rate].tax += (item.totalAmount || 0) * rate / 100;
      }
    });
    return Object.keys(slabMap).map(rateStr => {
      const rate = parseFloat(rateStr);
      const half = rate / 2;
      const { taxable, tax } = slabMap[rate];
      return [
        { name: `SGST (${half.toFixed(1)}%)`, rate: half, taxable, tax: tax / 2 },
        { name: `CGST (${half.toFixed(1)}%)`, rate: half, taxable, tax: tax / 2 }
      ];
    }).flat();
  }

  // Payment summary fields
  get paymentMode(): string {
    return this.printModel ? (this.printModel.paymentMode || 'CASH') : 'CASH';
  }

  get paidAmount(): number {
    return this.printModel ? (this.printModel.paidAmount ?? this.printModel.receiptGrandTotal ?? 0) : 1853.00;
  }

  get balanceAmount(): number {
    return this.printModel ? (this.printModel.balanceAmount ?? 0) : 0.00;
  }

  isCityAlreadyShown(): boolean {
    const c = (this.profileData?.City || '').trim().toLowerCase();
    if (!c) return true;
    const a1 = (this.profileData?.Address_Line1 || '').trim().toLowerCase();
    const a2 = (this.profileData?.Address_Line2 || '').trim().toLowerCase();
    return a1.includes(c) || a2.includes(c);
  }

  private subscription?: Subscription;

  public profileData: any = {};

  constructor(
    private service: ReceiptTemplateService,
    private counterService: CounterService,
    private toastService: ToastService,
    private posService: PosService,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef,
    private branchSettingsService: BranchSettingsService,
    private branchService: BranchService,
    private receiptPrinterSettingService: ReceiptPrinterSettingService,
    private printAgentService: PrintAgentService,
    private dualPrintEngineService: DualPrintEngineService,
    private sanitizer: DomSanitizer
  ) {
    const branchData = localStorage.getItem('Login_Details');
    if (branchData) {
      const parsed = JSON.parse(branchData);
      this.branchCode = parsed.Branch_Code || '';
    }
    const savedTill = localStorage.getItem('Till_Code');
    if (savedTill) {
      this.tillCode = savedTill;
    }
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      // Prioritize query params on route or fall back to input properties
      if (params['mode']) this.mode = params['mode'] as any;
      if (params['isInvoice']) this.isInvoice = params['isInvoice'] === 'true';

      // Strip any '#' prefix from orderId param before parsing
      if (params['orderId']) {
        const cleanId = String(params['orderId']).replace('#', '');
        this.orderId = parseInt(cleanId, 10);
      }

      if (this.mode === 'edit') {
        if (params['branchCode']) this.branchCode = params['branchCode'];
        if (params['tillCode']) this.tillCode = params['tillCode'];
      }

      if (this.mode === 'print') {
        document.body.classList.add('print-layout-mode');
      }

      if (this.mode === 'print' || this.mode === 'preview') {
        this.loadPrintData();
      } else {
        this.loadTillsAndData();
      }
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['orderId'] || changes['mode'] || changes['isInvoice'] || changes['branchCode'] || changes['printData']) {
      if (this.mode === 'print' || this.mode === 'preview') {
        this.loadPrintData();
      }
    }
  }

  ngOnDestroy() {
    document.body.classList.remove('print-layout-mode');
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
  }

  loadTillsAndData() {
    this.loading = true;
    this.cdr.detectChanges();

    this.branchService.getBranchByCode(this.branchCode || 'B00014').subscribe({
      next: (res: any) => {
        const branch = res?.data?.[0];
        if (branch) {
          const rawAddr = (branch.Address || '').replace(/\r\n/g, '\n').trim();
          const addrLines = rawAddr.split('\n').map((l: string) => l.trim()).filter((l: string) => l.length > 0);
          const rawCity = (branch.City || '').trim();

          this.profileData = {
            Restaurant_Name: branch.Branch_Name || 'BROSIT SMARTPOS',
            Address_Line1: addrLines.length > 0 ? addrLines[0] : '',
            Address_Line2: addrLines.length > 1 ? addrLines.slice(1).join(', ') : '',
            City: rawCity,
            Phone: branch.Phone_No || '',
            Mobile: branch.Mobile_No || '',
            Email: branch.Email || '',
            GSTIN: branch.GST_UIN || '',
            FSSAI_Number: branch.FSSAI_No || ''
          };
        } else {
          this.profileData = {
            Restaurant_Name: 'BROSIT SMARTPOS',
            Address_Line1: 'Poonamallee',
            Address_Line2: 'Chennai',
            City: 'Chennai',
            Phone: '044-45500333',
            Mobile: '',
            Email: '',
            GSTIN: '33CDIPD6173N1ZA',
            FSSAI_Number: ''
          };
        }
        this.cdr.detectChanges();
      }
    });

    this.tillCode = 'DEFAULT';
    this.getSingleData();
  }

  selectTill(code: string) {
    this.tillCode = code;
    this.getSingleData();
  }

  getSingleData() {
    if (!this.tillCode) {
      this.loading = false;
      this.cdr.detectChanges();
      return;
    }
    this.loading = true;
    this.cdr.detectChanges();

    this.service.getReceiptTemp(this.branchCode || 'B00014', this.tillCode).subscribe({
      next: (res: any) => {
        const data = res?.data;
        if (!data || Object.keys(data).length === 0) {
          this.receiptModel = new ReceiptTemplate();
        } else {
          this.mapSettings(data);
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.receiptModel = new ReceiptTemplate();
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private mapSettings(data: any) {
    const apiLogo = this.getVal(data, 'Logo_Image', '');
    const isDummyPixel = !apiLogo || apiLogo.includes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB') || apiLogo === 'test' || apiLogo.length < 250;
    const localLogo = (typeof localStorage !== 'undefined')
      ? (localStorage.getItem('Receipt_Logo') || localStorage.getItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001')) || localStorage.getItem('Branch_Receipt_Logo_B00001') || '')
      : '';
    const finalLogo = (!isDummyPixel && apiLogo) ? apiLogo : localLogo;
    this.receiptModel.Logo_Image = finalLogo || '';
    if (finalLogo) {
      this.receiptModel.Print_Logo = 1;
      if (!isDummyPixel && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001'), finalLogo);
          localStorage.setItem('Receipt_Logo', finalLogo);
        } catch {}
      }
    }
    let align = this.getVal(data, 'Logo_Align', 'C');
    if (align === 'Center' || align === 'C' || !align) {
      align = 'C';
    } else if (align === 'Left' || align === 'L') {
      align = 'L';
    } else if (align === 'Right' || align === 'R') {
      align = 'R';
    }
    this.receiptModel.Logo_Align = align;
    this.receiptModel.Print_Language = this.getVal(data, 'Print_Language', 'English');
    this.receiptModel.Print_Header_Text = this.getVal(data, 'Print_Header_Text', '');
    this.receiptModel.Print_Footer_Text = this.getVal(data, 'Print_Footer_Text', '');

    const parsedLogoFlag = this.parseFlag(this.getVal(data, 'Print_Logo', null), 1);
    this.receiptModel.Print_Logo = (this.receiptModel.Logo_Image && parsedLogoFlag !== 0) ? 1 : parsedLogoFlag;
    if (this.receiptModel.Logo_Image && !this.receiptModel.Print_Logo) {
      this.receiptModel.Print_Logo = 1;
    }
    this.receiptModel.Print_Company_Name = this.parseFlag(this.getVal(data, 'Print_Company_Name', null), 1);
    this.receiptModel.Print_Address_Detail = this.parseFlag(this.getVal(data, 'Print_Address_Detail', null), 0);
    this.receiptModel.Print_Address_Line1 = this.parseFlag(this.getVal(data, 'Print_Address_Line1', null), 1);
    this.receiptModel.Print_Address_Line2 = this.parseFlag(this.getVal(data, 'Print_Address_Line2', null), 1);
    this.receiptModel.Print_City = this.parseFlag(this.getVal(data, 'Print_City', null), 1);
    this.receiptModel.Print_Tax_Detail = this.parseFlag(this.getVal(data, 'Print_Tax_Detail', null), 1);
    this.receiptModel.Print_Contact_Detail = this.parseFlag(this.getVal(data, 'Print_Contact_Detail', null), 1);
    this.receiptModel.Print_Phone = this.parseFlag(this.getVal(data, 'Print_Phone', null), 1);
    this.receiptModel.Print_Email = this.parseFlag(this.getVal(data, 'Print_Email', null), 1);
    this.receiptModel.Print_Customer_Detail = this.parseFlag(this.getVal(data, 'Print_Customer_Detail', null), 1);
    this.receiptModel.Print_Sale_Order_Type = this.parseFlag(this.getVal(data, 'Print_Sale_Order_Type', null), 1);
    this.receiptModel.Print_DateWithTime = this.parseFlag(this.getVal(data, 'Print_DateWithTime', null), 1);
    this.receiptModel.Print_Till_Detail = this.parseFlag(this.getVal(data, 'Print_Till_Detail', null), 1);
    this.receiptModel.Print_Table_Detail = this.parseFlag(this.getVal(data, 'Print_Table_Detail', null), 0);
    this.receiptModel.Print_KOT_Number = this.parseFlag(this.getVal(data, 'Print_KOT_Number', null), 0);
    this.receiptModel.Print_Captain_Detail = this.parseFlag(this.getVal(data, 'Print_Captain_Detail', null), 0);
    this.receiptModel.Print_Cashier_Detail = this.parseFlag(this.getVal(data, 'Print_Cashier_Detail', null), 1);
    this.receiptModel.Print_Short_BillNo = this.parseFlag(this.getVal(data, 'Print_Short_BillNo', null), 0);
    this.receiptModel.Print_Total_ItemsQty = this.parseFlag(this.getVal(data, 'Print_Total_ItemsQty', null), 1);
    this.receiptModel.Print_Addon_Detail = this.parseFlag(this.getVal(data, 'Print_Addon_Detail', null), 0);
    this.receiptModel.Print_FSS_Detail = this.parseFlag(this.getVal(data, 'Print_FSS_Detail', null), 0);
    this.receiptModel.Print_Wide_Product_Name = this.parseFlag(this.getVal(data, 'Print_Wide_Product_Name', null), 0);
    this.receiptModel.Print_Product_Name_Wrapping = this.parseFlag(this.getVal(data, 'Print_Product_Name_Wrapping', null), 1);
    this.receiptModel.Print_Product_Code = this.parseFlag(this.getVal(data, 'Print_Product_Code', null), 0);
    this.receiptModel.Print_SKU_Code = this.parseFlag(this.getVal(data, 'Print_SKU_Code', null), 0);
    this.receiptModel.Print_HSN_SAC_Code = this.parseFlag(this.getVal(data, 'Print_HSN_SAC_Code', null), 0);
    this.receiptModel.Print_Tax_Column = this.parseFlag(this.getVal(data, 'Print_Tax_Column', null), 1);
    this.receiptModel.Print_Line_Item_Discount = this.parseFlag(this.getVal(data, 'Print_Line_Item_Discount', null), 0);
    this.receiptModel.Print_Total_Savings = this.parseFlag(this.getVal(data, 'Print_Total_Savings', null), 0);
    this.receiptModel.Print_Tax_Summary = this.parseFlag(this.getVal(data, 'Print_Tax_Summary', null), 1);
    this.receiptModel.Print_Payment_Summary = this.parseFlag(this.getVal(data, 'Print_Payment_Summary', null), 1);
    this.receiptModel.Print_Terms_Conditions = this.parseFlag(this.getVal(data, 'Print_Terms_Conditions', null), 0);
    this.receiptModel.Print_Customer_Outstanding = this.parseFlag(this.getVal(data, 'Print_Customer_Outstanding', null), 0);
    this.receiptModel.Print_Customer_Loyalty = this.parseFlag(this.getVal(data, 'Print_Customer_Loyalty', null), 0);
    this.receiptModel.Print_Bar_Code = this.parseFlag(this.getVal(data, 'Print_Bar_Code', null), 0);
    this.receiptModel.Print_OnTime = this.parseFlag(this.getVal(data, 'Print_OnTime', null), 0);
    this.receiptModel.Print_Token_Number = this.parseFlag(this.getVal(data, 'Print_Token_Number', null), 0);
  }

  private getVal(data: any, pascalKey: string, defaultValue: any): any {
    if (!data) return defaultValue;
    const camelKey = pascalKey.charAt(0).toLowerCase() + pascalKey.slice(1);
    if (data[camelKey] !== undefined && data[camelKey] !== null) return data[camelKey];
    if (data[pascalKey] !== undefined && data[pascalKey] !== null) return data[pascalKey];
    
    // extra: case-insensitive/lowercase scan
    const lo = pascalKey.toLowerCase();
    for (const k of Object.keys(data)) {
      if (k.toLowerCase() === lo && data[k] !== undefined && data[k] !== null) {
        return data[k];
      }
    }
    return defaultValue;
  }

  private parseFlag(value: any, defaultValue: number): number {
    if (value === undefined || value === null) return defaultValue;
    if (value === true || value === 'true') return 1;
    if (value === false || value === 'false') return 0;
    if (typeof value === 'number') return value;
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  loadPrintData() {
    // ✅ FIX: Reset printModel so stale data from previous Print & Design session does NOT bleed into live preview
    this.printModel = null;

    const targetKotId = this.orderId || (this.printData ? (this.printData.kotId || parseFloat(this.printData.kotNo)) : 0);

    this.loading = true;
    this.cdr.detectChanges();

    const resolvedBranchCode = this.branchCode
      || (typeof localStorage !== 'undefined' ? (localStorage.getItem('POS_Branch_Code') || localStorage.getItem('Branch_Code') || localStorage.getItem('Active_Branch_Code')) : null)
      || 'B00001';

    const requests: any = {
      profile: this.branchService.getBranchByCode(resolvedBranchCode),
      template: this.service.getReceiptTemp(resolvedBranchCode, 'DEFAULT'),
      products: this.posService.getAvailableProducts()
    };

    if (targetKotId) {
      requests.kot = this.posService.getKOTById(targetKotId);
      requests.bill = this.posService.getBillByKotId(targetKotId);
      requests.token = this.posService.getNextDirectBillToken(resolvedBranchCode, targetKotId);
    }

    forkJoin(requests).pipe(
      switchMap((res: any) => {
        const billData = (res.bill && res.bill.status === true && res.bill.data && res.bill.data.length > 0) ? res.bill.data[0] : null;
        const billType = billData ? String(this.getVal(billData, 'Bill_Type', '')).toUpperCase() : '';
        const billIdVal = billData ? Number(this.getVal(billData, 'Bill_Id', 0)) : 0;
        const isMerged = !!(this.printData?.isMergedBill || billType === 'MERGED');
        if (isMerged && billIdVal > 0) {
          return this.posService.getBillFullDetails(billIdVal).pipe(
            catchError(() => of(null)),
            map((mergedRes: any) => ({ ...res, mergedFull: mergedRes?.data || null }))
          );
        }
        return of({ ...res, mergedFull: null });
      })
    ).subscribe({
      next: (res: any) => {
        const branch = res.profile?.data?.[0];
        const bp = this.printData?.branchProfile;
        if (bp && (bp.restaurantName || bp.addressLine1)) {
          this.profileData = {
            Restaurant_Name: bp.restaurantName || branch?.Branch_Name || 'Bros IT Solution',
            Address_Line1: bp.addressLine1 || '',
            Address_Line2: bp.addressLine2 || '',
            City: bp.city || '',
            Phone: bp.phone || '',
            Mobile: bp.mobile || '',
            Email: branch?.Email || '',
            GSTIN: bp.gstin || '',
            FSSAI_Number: bp.fssai || ''
          };
        } else if (branch) {
          const rawAddr = (branch.Address || '').replace(/\r\n/g, '\n').trim();
          const addrLines = rawAddr.split('\n').map((l: string) => l.trim()).filter((l: string) => l.length > 0);
          const rawCity = (branch.City || '').trim();

          this.profileData = {
            Restaurant_Name: branch.Branch_Name || 'Bros IT Solution',
            Address_Line1: addrLines.length > 0 ? addrLines[0] : '',
            Address_Line2: addrLines.length > 1 ? addrLines.slice(1).join(', ') : '',
            City: rawCity,
            Phone: branch.Phone_No || '',
            Mobile: branch.Mobile_No || '',
            Email: branch.Email || '',
            GSTIN: branch.GST_UIN || '',
            FSSAI_Number: branch.FSSAI_No || ''
          };
        } else {
          this.profileData = {
            Restaurant_Name: 'Bros IT Solution',
            Address_Line1: '123 , Villivakkam , chennai',
            Address_Line2: '',
            City: 'chennai',
            Phone: '9876543210',
            Mobile: '9876543210',
            Email: '',
            GSTIN: '33AAAAA0000A1Z5',
            FSSAI_Number: '12423008000142'
          };
        }

        if (res.template && res.template.data) {
          this.mapSettings(res.template.data);
        } else {
          this.receiptModel = new ReceiptTemplate();
          const localLogo = (typeof localStorage !== 'undefined')
            ? (localStorage.getItem('Receipt_Logo') || localStorage.getItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001')) || localStorage.getItem('Branch_Receipt_Logo_B00001') || '')
            : '';
          if (localLogo) {
            this.receiptModel.Logo_Image = localLogo;
            this.receiptModel.Print_Logo = 1;
          }
        }

        // Active layout & SmartPOS logo from Print Studio overrides old DB image
        let activeLayout: any = null;
        if (typeof localStorage !== 'undefined') {
          const rawLayout = localStorage.getItem('Active_Receipt_Layout_' + resolvedBranchCode) || localStorage.getItem('Active_Receipt_Layout');
          if (rawLayout) {
            try { activeLayout = JSON.parse(rawLayout); } catch {}
          }
        }
        const dataUrlLogo = (typeof localStorage !== 'undefined') ? (localStorage.getItem('Receipt_Logo_DataURL') || localStorage.getItem('Receipt_Logo')) : '';
        const layoutLogo = activeLayout?.logo?.dataUrl || activeLayout?.logo?.logoUrl;
        const printDataLogo = this.printData?.branchProfile?.logoUrl;
        const resolvedLogo = layoutLogo || printDataLogo || dataUrlLogo;
        if (resolvedLogo) {
          this.receiptModel.Logo_Image = resolvedLogo;
          this.receiptModel.Print_Logo = (activeLayout?.logo?.enabled !== false) ? 1 : 0;
          if (activeLayout?.logo?.alignment) {
            this.receiptModel.Logo_Align = activeLayout.logo.alignment === 'left' ? 'L' : activeLayout.logo.alignment === 'right' ? 'R' : 'C';
          }
        }

        const products = res.products?.data || [];
        const orderData = res.kot?.data;
        const billData = (res.bill && res.bill.status === true && res.bill.data && res.bill.data.length > 0) ? res.bill.data[0] : null;
        const tokenNoVal = res.token && res.token.status ? res.token.token_no : (orderData?.main ? this.getVal(orderData.main, 'Token_No', 0) : this.currentTokenNo);

        let items: any[] = [];
        let subTotal = 0;
        let gstAmount = 0;
        let discount = 0;
        let grandTotal = 0;
        let roundOff = 0;
        let paidAmount = 0;
        let balanceAmount = 0;
        let orderNo = '';
        let kotNo = '';
        let tableName = '';
        let waiterNameVal = '';
        let cashierNameVal = '';
        let paymentMode = 'CASH';
        let orderType = 'TAKEAWAY';
        let customer = '';
        let customerPhone = '';
        let dateStr = '';

        if (this.printData) {
          const cartItemsList = (this.printData.cart || []).filter((item: any) => {
            const statusUpper = (item.Item_Status || item.Status || item.status || '').toString().trim().toUpperCase();
            const isActiveUpper = (item.Is_Active || item.is_active || 'A').toString().trim().toUpperCase();
            return statusUpper !== 'CANCELLED' && statusUpper !== 'CANCEL' && isActiveUpper !== 'D';
          });
          items = cartItemsList.map((item: any) => {
            return {
              Product_Code: item.Product_Code,
              Product_Name: item.Product_Name,
              Variant_Name: item.Variant_Name || '',
              qty: parseFloat(item.qty) || 0,
              Selling_Price: parseFloat(item.Selling_Price) || 0,
              totalAmount: parseFloat(item.totalAmount) || (parseFloat(item.qty) * parseFloat(item.Selling_Price)) || 0,
              SKU_Code: item.SKU_Code || '',
              HSN_Code: item.HSN_Code || '9963',
              Is_Taxable: item.Is_Taxable || 'Y',
              Gst_Name: item.Gst_Name || '5',
              Sub_KOT_No: item.Sub_KOT_No || 1
            };
          });

          subTotal = parseFloat(this.printData.subTotal) || 0;
          gstAmount = parseFloat(this.printData.gstAmount) || 0;
          discount = parseFloat(this.printData.discountAmount) || 0;
          grandTotal = parseFloat(this.printData.grandTotal !== undefined ? this.printData.grandTotal : this.printData.receiptGrandTotal) || 0;
          paidAmount = parseFloat(this.printData.receiptCashPaid || this.printData.paidAmount || grandTotal) || 0;
          balanceAmount = parseFloat(this.printData.receiptChangeDue || this.printData.balanceAmount) || 0;
          orderNo = this.printData.orderNo || '';
          kotNo = this.printData.kotNo || '';
          tableName = this.printData.tableName || '';
          waiterNameVal = this.printData.waiterName || '';
          cashierNameVal = this.printData.cashierName || this.printData.waiterName || '';
          paymentMode = this.printData.paymentMode || 'CASH';
          orderType = this.printData.orderType || 'TAKEAWAY';
          customer = this.printData.customer || this.printData.customerName || '';
          customerPhone = this.printData.customerPhone || '';
          dateStr = this.printData.dateStr || new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        }

        if (orderData && orderData.main) {
          const main = orderData.main;
          const mergedFull = res.mergedFull;
          const isMergedBill = !!(
            this.printData?.isMergedBill ||
            (billData && String(this.getVal(billData, 'Bill_Type', '')).toUpperCase() === 'MERGED') ||
            (mergedFull && Array.isArray(mergedFull.details) && mergedFull.details.length > 0)
          );

          if (isMergedBill) {
            // Merged Multi-KOT Bill: preserve full merged cart from printData OR load all Bill_Details lines!
            if (items.length === 0 && mergedFull && Array.isArray(mergedFull.details) && mergedFull.details.length > 0) {
              items = mergedFull.details.map((d: any) => {
                const prod = products.find((p: any) => p.Product_Code === d.Product_Code);
                const subKotNo = d.Sub_KOT_No !== undefined ? d.Sub_KOT_No : 1;
                return {
                  Product_Code: d.Product_Code,
                  Product_Name: d.Product_Name,
                  Variant_Name: d.Variant_Name || '',
                  qty: parseFloat(d.Qty) || 0,
                  Selling_Price: parseFloat(d.Rate) || 0,
                  totalAmount: parseFloat(d.Amount) || (parseFloat(d.Qty) * parseFloat(d.Rate)) || 0,
                  SKU_Code: d.SKU_Code || '',
                  HSN_Code: d.HSN_Code || '9963',
                  Is_Taxable: prod ? (prod.Is_Taxable || 'N') : 'Y',
                  Gst_Name: prod ? (prod.Gst_Name || '5') : '5',
                  Sub_KOT_No: subKotNo
                };
              });
            }
            if (!tableName && mergedFull && Array.isArray(mergedFull.sources) && mergedFull.sources.length > 0) {
              tableName = mergedFull.sources
                .map((s: any) => `${s.Source_Table_Name || s.Source_Table_Code} (Party ${s.Source_Sub_Bill_Group || 'A'})`)
                .join(' + ');
            }
          } else {
            const rawDetails = orderData.details || [];
            const details = rawDetails.filter((d: any) => {
              const statusUpper = (d.Item_Status || d.Status || d.status || '').toString().trim().toUpperCase();
              const isActiveUpper = (d.Is_Active || d.is_active || 'A').toString().trim().toUpperCase();
              return statusUpper !== 'CANCELLED' && statusUpper !== 'CANCEL' && isActiveUpper !== 'D';
            });

            items = details.map((d: any) => {
              const prod = products.find((p: any) => p.Product_Code === d.Product_Code);
              const subKotNo = d.Sub_KOT_No !== undefined ? d.Sub_KOT_No :
                (d.sub_kot_no !== undefined ? d.sub_kot_no :
                  (d.Sub_Kot_No !== undefined ? d.Sub_Kot_No : 1));
              return {
                Product_Code: d.Product_Code,
                Product_Name: d.Product_Name,
                Variant_Name: d.Variant_Name || '',
                qty: parseFloat(d.Qty) || 0,
                Selling_Price: parseFloat(d.Rate) || 0,
                totalAmount: parseFloat(d.Amount) || (parseFloat(d.Qty) * parseFloat(d.Rate)) || 0,
                SKU_Code: d.SKU_Code || '',
                HSN_Code: d.HSN_Code || '9963',
                Is_Taxable: prod ? (prod.Is_Taxable || 'N') : 'Y',
                Gst_Name: prod ? (prod.Gst_Name || '5') : '5',
                Sub_KOT_No: subKotNo
              };
            });
          }

          if (billData) {
            subTotal = parseFloat(this.getVal(billData, 'Sub_Total', 0)) || 0;
            gstAmount = parseFloat(this.getVal(billData, 'Tax_Amount', 0)) || 0;
            discount = parseFloat(this.getVal(billData, 'Discount_Amount', 0)) || 0;
            grandTotal = parseFloat(this.getVal(billData, 'Net_Amount', 0)) || 0;
            roundOff = parseFloat(this.getVal(billData, 'Round_Off', 0)) || 0;
            paidAmount = parseFloat(this.getVal(billData, 'Paid_Amount', 0)) || 0;
            balanceAmount = parseFloat(this.getVal(billData, 'Balance_Amount', 0)) || 0;

            const dbBillNo = this.getVal(billData, 'Bill_No', '') || this.getVal(billData, 'Bill_Id', '');
            orderNo = dbBillNo || this.printData?.orderNo || (this.printData as any)?.billNo || '';
            if (isMergedBill && mergedFull && Array.isArray(mergedFull.sources) && mergedFull.sources.length > 0 && !this.printData?.kotNo) {
              const allSrcKots = mergedFull.sources.map((s: any) => formatKotLast6Digits(s.Source_Kot_No)).filter(Boolean);
              kotNo = allSrcKots.length <= 3 ? allSrcKots.join(', ') : `${allSrcKots.slice(0, 2).join(', ')} (+${allSrcKots.length - 2} KOTs)`;
            } else {
              const rawKot = this.getVal(billData, 'KOT_No', null) || this.getVal(main, 'KOT_No', '') || this.printData?.kotNo || '';
              kotNo = formatKotLast6Digits(rawKot);
            }
            waiterNameVal = this.getVal(billData, 'Created_By', null) || this.getVal(main, 'Created_By', null) || this.loggedInUserName || 'Admin';
            cashierNameVal = this.getVal(billData, 'Updated_By', null) || this.getVal(billData, 'Created_By', null) || this.getVal(main, 'Updated_By', null) || this.getVal(main, 'Created_By', null) || this.loggedInUserName || 'Admin';
            paymentMode = this.getVal(billData, 'Payment_Mode', null);
            orderType = this.getVal(billData, 'Order_Type', null) || this.getVal(main, 'Order_Type', 'TAKEAWAY');
            customer = this.getVal(billData, 'Customer_Name', null) || this.getVal(main, 'Customer_Name', '');
            customerPhone = this.getVal(billData, 'Mobile_No', null) || this.getVal(main, 'Mobile_No', '');
            dateStr = this.getVal(billData, 'Bill_Date', null) || this.getVal(main, 'KOT_Date', null) || this.getVal(main, 'Created_On', '');
          } else {
            const rawKot = this.getVal(main, 'KOT_No', '') || this.printData?.kotNo || '';
            kotNo = formatKotLast6Digits(rawKot);
            orderNo = this.printData?.orderNo || (this.printData as any)?.billNo || (orderData?.main ? (this.getVal(orderData.main, 'Bill_No', '') || this.getVal(orderData.main, 'KOT_Id', '')) : '');
            tableName = this.getVal(main, 'Table_Name', '') || this.getVal(main, 'Table_Code', '');
            waiterNameVal = this.getVal(main, 'Created_By', null) || this.loggedInUserName || 'Admin';
            cashierNameVal = this.getVal(main, 'Created_By', null) || this.loggedInUserName || 'Admin';
            orderType = this.getVal(main, 'Order_Type', 'TAKEAWAY');
            customer = this.getVal(main, 'Customer_Name', '');
            customerPhone = this.getVal(main, 'Mobile_No', '');
            dateStr = this.getVal(main, 'KOT_Date', null) || this.getVal(main, 'Created_On', '');
          }
        }

        const resolvedDbBillNo = (billData ? (this.getVal(billData, 'Bill_No', '') || this.getVal(billData, 'Bill_Id', '')) : '')
          || (orderData?.main ? (this.getVal(orderData.main, 'Bill_No', '') || this.getVal(orderData.main, 'Bill_Id', '')) : '');
        const pBillNo = (this.printData as any)?.Bill_No || (this.printData as any)?.billNo;
        const finalOrderNo = String(
          (resolvedDbBillNo && String(resolvedDbBillNo).includes('/')) ? resolvedDbBillNo :
          (pBillNo && String(pBillNo).includes('/')) ? pBillNo :
          resolvedDbBillNo || (this.printData as any)?.billNo || this.printData?.orderNo || (this.printData as any)?.Bill_Id || orderNo || this.orderNo || ''
        ).replace(/^#\s*/, '');
        const finalKotNo = formatKotLast6Digits(this.printData?.kotNo || (this.printData as any)?.KOT_No || (this.printData as any)?.kot_no || kotNo || this.kotNo || '');

        this.printModel = {
          orderNo: finalOrderNo,
          shortBillNo: finalOrderNo ? finalOrderNo.substring(Math.max(0, finalOrderNo.length - 6)) : '',
          kotNo: finalKotNo,
          tableName: tableName || (orderData?.main ? (this.getVal(orderData.main, 'Table_Name', '') || this.getVal(orderData.main, 'Table_Code', '')) : ''),
          waiterName: waiterNameVal,
          cashierName: cashierNameVal,
          cart: items,
          subTotal: subTotal,
          gstAmount: gstAmount,
          discountAmount: discount,
          roundOff: roundOff,
          receiptGrandTotal: grandTotal,
          paidAmount: paidAmount,
          balanceAmount: balanceAmount,
          paymentMode: paymentMode,
          savingsAmount: discount || 0,
          receiptCashPaid: paidAmount,
          receiptChangeDue: balanceAmount,
          orderType: orderType,
          customer: customer,
          customerPhone: customerPhone,
          dateStr: dateStr,
          Branch_Name: orderData?.main ? this.getVal(orderData.main, 'Branch_Name', null) : null,
          Address: orderData?.main ? this.getVal(orderData.main, 'Branch_Name', null) : null,
          tokenNo: tokenNoVal
        };

        this.updateThermalReceiptHtml(activeLayout);

        this.loading = false;
        this.cdr.detectChanges();
        if (this.mode === 'print') {
          this.triggerPrint();
        }
      },
      error: (err: any) => {
        console.error('Print parallel load failed:', err);
        this.loading = false;
        this.toastService.show('error', 'Failed to load print order details');
        this.cdr.detectChanges();
      }
    });
  }

  public updateThermalReceiptHtml(activeLayout?: any) {
    try {
      const bCode = this.branchCode
        || (typeof localStorage !== 'undefined' ? (localStorage.getItem('POS_Branch_Code') || localStorage.getItem('Branch_Code') || localStorage.getItem('Active_Branch_Code')) : null)
        || 'B00001';

      if (!activeLayout) {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem('Active_Receipt_Layout_' + bCode) || localStorage.getItem('Active_Receipt_Layout');
          if (raw) {
            try { activeLayout = JSON.parse(raw); } catch {}
          }
        }
      }

      const pData: any = this.printData || {};
      const rawCart = (pData.cart && pData.cart.length > 0)
        ? pData.cart
        : ((this.printModel?.cart && this.printModel.cart.length > 0) ? this.printModel.cart : (this.cartItems || []));
      const finalOrderNo = String(
        (this.printModel?.orderNo && String(this.printModel.orderNo).includes('/')) ? this.printModel.orderNo :
        (pData.billNo && String(pData.billNo).includes('/')) ? pData.billNo :
        (pData.orderNo && String(pData.orderNo).includes('/')) ? pData.orderNo :
        ((pData as any).Bill_No && String((pData as any).Bill_No).includes('/')) ? (pData as any).Bill_No :
        this.printModel?.orderNo || pData.billNo || pData.orderNo || (pData as any).Bill_No || (pData as any).Bill_Id || this.orderNo || ''
      ).replace(/^#\s*/, '');
      const finalKotNo = formatKotLast6Digits(pData.kotNo || (pData as any).KOT_No || (pData as any).kot_no || this.printModel?.kotNo || this.kotNo || '');

      // ✅ FIX: Resolve counter name — reject raw counter codes like C00003 and use resolveCounterDisplayName
      const rawTill = pData.tillName || pData.tillCode || '';
      const resolvedTillName = resolveCounterDisplayName(rawTill || this.displayCounterName);

      const printParams: PrintReceiptParams = {
        orderNo: finalOrderNo,
        kotNo: finalKotNo,
        tableName: pData.tableName || this.printModel?.tableName || this.tableName || '',
        cashierName: pData.cashierName || this.cashierName || 'Admin',
        waiterName: pData.waiterName || this.cashierName || 'Admin',
        cart: rawCart,
        subTotal: pData.subTotal !== undefined ? Number(pData.subTotal) : (this.printModel?.subTotal || this.subTotalAmount || 0),
        gstAmount: pData.gstAmount !== undefined ? Number(pData.gstAmount) : (this.printModel?.gstAmount || this.totalTaxAmount || 0),
        receiptServiceCharge: pData.receiptServiceCharge !== undefined ? Number(pData.receiptServiceCharge) : (this.printModel?.receiptServiceCharge || 0),
        receiptGrandTotal: pData.receiptGrandTotal !== undefined ? Number(pData.receiptGrandTotal) : (pData.grandTotal !== undefined ? Number(pData.grandTotal) : (this.printModel?.receiptGrandTotal || this.grandTotalAmount || 0)),
        receiptCashPaid: pData.receiptCashPaid !== undefined ? Number(pData.receiptCashPaid) : (pData.paidAmount !== undefined ? Number(pData.paidAmount) : (this.printModel?.paidAmount || this.grandTotalAmount || 0)),
        receiptChangeDue: pData.receiptChangeDue !== undefined ? Number(pData.receiptChangeDue) : (pData.balanceAmount !== undefined ? Number(pData.balanceAmount) : (this.printModel?.balanceAmount || 0)),
        orderType: pData.orderType || this.orderType || 'Takeaway',
        customer: pData.customer || pData.customerName || this.customerName || '',
        customerPhone: pData.customerPhone || this.customerPhone || '',
        discountAmount: pData.discountAmount !== undefined ? Number(pData.discountAmount) : (this.printModel?.discountAmount || this.savingsAmount || 0),
        tokenNumber: pData.tokenNumber !== undefined ? Number(pData.tokenNumber) : (this.tokenNumber || 0),
        tillCode: resolvedTillName,
        tillName: resolvedTillName,
        paymentMode: pData.paymentMode || this.paymentMode || 'CASH',
        dateStr: pData.dateStr || this.printDate || '',
        branchProfile: pData.branchProfile || {
          restaurantName: this.profileData?.Restaurant_Name || 'Bros IT Solution',
          addressLine1: this.profileData?.Address_Line1 || '123 , Villivakkam , chennai',
          addressLine2: this.profileData?.Address_Line2 || '',
          city: this.profileData?.City || 'chennai',
          phone: this.profileData?.Phone || this.profileData?.Mobile || '9876543210',
          gstin: this.profileData?.GSTIN || '33AAAAA0000A1Z5',
          fssai: this.profileData?.FSSAI_Number || '12423008000142',
          logoUrl: this.receiptModel?.Logo_Image || ''
        }
      };

      const rawHtml = buildReceiptHtml(printParams, this.receiptModel, activeLayout);
      this.safeThermalReceiptHtml = this.sanitizer.bypassSecurityTrustHtml(rawHtml);
    } catch (err) {
      console.error('[ReceiptTemplate] Failed to generate thermal receipt HTML:', err);
    }
  }

  private triggerPrint() {
    // Fetch printer settings first
    this.receiptPrinterSettingService.getAllPrintReceipt(this.branchCode || '', this.tillCode || '').subscribe({
      next: (res: any) => {
        const printerSetting = res?.data?.[0] || res?.data || {};

        // Build PrintReceiptParams from the current receiptModel settings + dummyCart
        // This produces self-contained inline-CSS HTML for html2canvas capture.
        const testParams: PrintReceiptParams = {
          orderNo:              'TEST-001',
          kotNo:                'KOT-001',
          tableName:            'T001',
          waiterName:           'Admin',
          cart:                 this.dummyCart as any,
          subTotal:             420.00,
          gstAmount:            21.00,
          receiptServiceCharge: 0,
          receiptGrandTotal:    400.00,
          receiptCashPaid:      400.00,
          receiptChangeDue:     0,
          orderType:            'DINE_IN',
          customer:             '',
          customerPhone:        '',
          discountAmount:       41.00,
          tokenNumber:          1,
          branchProfile: {
            restaurantName: String(this.receiptModel.Print_Company_Name || 'TEST RESTAURANT'),
            addressLine1:   String(this.receiptModel.Print_Address_Line1 || 'Test Address'),
            phone:          String(this.receiptModel.Print_Phone || '9876543210'),
            mobile:         '8939280707',
            gstin:          '',
            fssai:          '',
            headerText:     this.receiptModel.Print_Header_Text || '',
            footerText:     this.receiptModel.Print_Footer_Text || '',
            logoUrl:        ''
          }
        };

        const previewEl = document.querySelector('.receipt-paper-sim') as HTMLElement;
        const targetPrinterName = printerSetting.Printer_Name || printerSetting.Printer_Device || 'RP80 PRINTER';

        if (previewEl) {
          console.log('[ReceiptTemplate] WYSIWYG: Rasterizing on-screen preview (.receipt-paper-sim)...');
          const paperProfile = this.dualPrintEngineService.getPaperProfile('80mm');
          ThermalRasterizer.rasterizeElement(previewEl, paperProfile).then(bytes => {
            const base64 = this.dualPrintEngineService.toBase64(bytes);
            this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, 1).subscribe({
              next: () => this.toastService.show('success', `Test print sent to ${targetPrinterName}`),
              error: (err) => {
                console.error('[ReceiptTemplate] Print error:', err);
                this.toastService.show('error', 'Print failed: check printer service.');
              }
            });
          }).catch(err => {
            console.error('[ReceiptTemplate] Rasterize error:', err);
            this.fallbackNativePrint();
          });
          return;
        }

        const printHtml = buildReceiptHtml(testParams, this.receiptModel);

        // ── Direct WebView2 Vector Path ──
        console.log('[ReceiptTemplate] Dispatching test print via WebView2 vector path...');
        this.printAgentService.sendToPrintAgent(printHtml, printerSetting).subscribe({
          next: (printRes: any) => {
            console.log('[ReceiptTemplate] ✅ Test print dispatched:', printRes);
          },
          error: (printErr: any) => {
            console.error('[ReceiptTemplate] ❌ Vector print failed, falling back to native:', printErr);
            this.fallbackNativePrint();
          }
        });
      },
      error: (err: any) => {
        console.error('[ReceiptTemplate] Failed to fetch printer settings for test print:', err);
        this.fallbackNativePrint();
      }
    });
  }


  private fallbackNativePrint() {
    window.focus();
    window.print();
    setTimeout(() => {
      window.close();
    }, 500);
  }

  saveSettings() {
    if (!this.tillCode) {
      this.toastService.show('error', 'Please select a valid Till first');
      return;
    }
    this.saving = true;
    this.cdr.detectChanges();

    const payload: any = {
      Till_Code: this.tillCode,
      Logo_Image: this.receiptModel.Logo_Image || '',
      Logo_Align: this.receiptModel.Logo_Align || 'C',
      Print_Language: this.receiptModel.Print_Language,
      Print_Header_Text: this.receiptModel.Print_Header_Text || '',
      Print_Footer_Text: this.receiptModel.Print_Footer_Text || '',

      Print_Logo: String(this.receiptModel.Print_Logo),
      Print_Company_Name: String(this.receiptModel.Print_Company_Name),
      Print_Address_Detail: String(this.receiptModel.Print_Address_Detail),
      Print_Address_Line1: String(this.receiptModel.Print_Address_Line1),
      Print_Address_Line2: String(this.receiptModel.Print_Address_Line2),
      Print_City: String(this.receiptModel.Print_City),
      Print_Tax_Detail: String(this.receiptModel.Print_Tax_Detail),
      Print_Contact_Detail: String(this.receiptModel.Print_Contact_Detail),
      Print_Phone: String(this.receiptModel.Print_Phone),
      Print_Email: String(this.receiptModel.Print_Email),
      Print_Customer_Detail: String(this.receiptModel.Print_Customer_Detail),
      Print_Sale_Order_Type: String(this.receiptModel.Print_Sale_Order_Type),
      Print_DateWithTime: String(this.receiptModel.Print_DateWithTime),
      Print_Till_Detail: String(this.receiptModel.Print_Till_Detail),
      Print_Table_Detail: String(this.receiptModel.Print_Table_Detail),
      Print_KOT_Number: String(this.receiptModel.Print_KOT_Number),
      Print_Captain_Detail: String(this.receiptModel.Print_Captain_Detail),
      Print_Cashier_Detail: String(this.receiptModel.Print_Cashier_Detail),
      Print_Short_BillNo: String(this.receiptModel.Print_Short_BillNo),
      Print_Total_ItemsQty: String(this.receiptModel.Print_Total_ItemsQty),
      Print_Addon_Detail: String(this.receiptModel.Print_Addon_Detail),
      Print_FSS_Detail: String(this.receiptModel.Print_FSS_Detail),
      Print_Wide_Product_Name: String(this.receiptModel.Print_Wide_Product_Name),
      Print_Product_Name_Wrapping: String(this.receiptModel.Print_Product_Name_Wrapping),
      Print_Product_Code: String(this.receiptModel.Print_Product_Code),
      Print_SKU_Code: String(this.receiptModel.Print_SKU_Code),
      Print_HSN_SAC_Code: String(this.receiptModel.Print_HSN_SAC_Code),
      Print_Tax_Column: String(this.receiptModel.Print_Tax_Column),
      Print_Line_Item_Discount: String(this.receiptModel.Print_Line_Item_Discount),
      Print_Total_Savings: String(this.receiptModel.Print_Total_Savings),
      Print_Tax_Summary: String(this.receiptModel.Print_Tax_Summary),
      Print_Payment_Summary: String(this.receiptModel.Print_Payment_Summary),
      Print_Terms_Conditions: String(this.receiptModel.Print_Terms_Conditions),
      Print_Customer_Outstanding: String(this.receiptModel.Print_Customer_Outstanding),
      Print_Customer_Loyalty: String(this.receiptModel.Print_Customer_Loyalty),
      Print_Bar_Code: String(this.receiptModel.Print_Bar_Code),
      Print_OnTime: String(this.receiptModel.Print_OnTime),
      Print_Token_Number: String(this.receiptModel.Print_Token_Number)
    };

    this.service.saveReceiptTemp(this.branchCode || 'B00014', this.tillCode, payload)
      .pipe(finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res && res.status === true) {
            this.toastService.show('success', 'Receipt template settings saved successfully');
            try {
              if (this.receiptModel.Logo_Image) {
                localStorage.setItem('Receipt_Logo', this.receiptModel.Logo_Image);
                localStorage.setItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001'), this.receiptModel.Logo_Image);
              }
              localStorage.setItem('Receipt_Template_Config', JSON.stringify(payload));
            } catch {}
            // Mirror to DEFAULT / C00001 for seamless cross-till printing
            if (this.tillCode !== 'DEFAULT') {
              this.service.saveReceiptTemp(this.branchCode || 'B00014', 'DEFAULT', { ...payload, Till_Code: 'DEFAULT' }).subscribe();
            }
            if (this.tillCode !== 'C00001') {
              this.service.saveReceiptTemp(this.branchCode || 'B00014', 'C00001', { ...payload, Till_Code: 'C00001' }).subscribe();
            }
            this.getSingleData();
          } else {
            this.toastService.show('error', res.message || 'Cannot save settings');
          }
        },
        error: (err) => {
          this.toastService.show('error', err?.error?.message || 'Server error saving receipt settings');
        }
      });
  }

  toggleFlag(field: keyof ReceiptTemplate) {
    if (typeof this.receiptModel[field] === 'number') {
      const current = this.receiptModel[field] as number;
      (this.receiptModel as any)[field] = current === 1 ? 0 : 1;
      this.cdr.detectChanges();
    }
  }

    onTestPrint() {
    this.toastService.show('success', 'Preparing 3-inch thermal test print...');
    
    this.receiptPrinterSettingService.getAllPrintReceipt(this.branchCode || 'B00014', this.tillCode || 'DEFAULT').subscribe({
      next: (res: any) => {
        let printerSetting = res?.data?.[0] || res?.data || {};

        if (!printerSetting.Printer_Name && !printerSetting.Printer_Driver) {
          printerSetting.Printer_Name = 'RP80 PRINTER';
        }
        if (!printerSetting.Printer_Width) {
          printerSetting.Printer_Width = '576';
        }
        if (!printerSetting.Printer_Interface) {
          printerSetting.Printer_Interface = 'Printer Driver';
        }

        const testParams: PrintReceiptParams = {
          orderNo: this.orderNo || 'ORD-10023',
          kotNo: this.kotNo || 'KOT-042',
          tableName: this.tableName || 'T-04',
          waiterName: this.cashierName || 'Admin',
          cashierName: this.cashierName || 'Admin',
          cart: this.dummyCart as any,
          subTotal: this.subTotalAmount,
          gstAmount: this.totalTaxAmount,
          receiptServiceCharge: 0,
          receiptGrandTotal: this.grandTotalAmount,
          receiptCashPaid: this.paidAmount,
          receiptChangeDue: this.balanceAmount,
          paymentMode: this.paymentMode,
          orderType: this.orderType,
          customer: this.customerName,
          customerPhone: this.customerPhone,
          tokenNumber: this.tokenNumber,
          branchProfile: {
            restaurantName: this.profileData.Restaurant_Name || 'BROSIT SMARTPOS',
            addressLine1: this.profileData.Address_Line1 || '',
            addressLine2: this.profileData.Address_Line2 || '',
            city: this.profileData.City || '',
            phone: this.profileData.Phone || '',
            mobile: this.profileData.Mobile || '',
            gstin: this.profileData.GSTIN || '',
            fssai: this.profileData.FSSAI_Number || '',
            headerText: this.receiptModel.Print_Header_Text || '',
            footerText: this.receiptModel.Print_Footer_Text || '',
            logoUrl: this.receiptModel.Logo_Image || ''
          }
        };

        const previewEl = document.querySelector('.receipt-paper-sim') as HTMLElement;
        const targetPrinterName = printerSetting.Printer_Name || printerSetting.Printer_Device || 'RP80 PRINTER';

        if (previewEl) {
          console.log('[ReceiptTemplate] WYSIWYG: Rasterizing on-screen preview (.receipt-paper-sim)...');
          const paperProfile = this.dualPrintEngineService.getPaperProfile('80mm');
          ThermalRasterizer.rasterizeElement(previewEl, paperProfile).then(bytes => {
            const base64 = this.dualPrintEngineService.toBase64(bytes);
            this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, 1).subscribe({
              next: () => this.toastService.show('success', `Test print sent to ${targetPrinterName}`),
              error: (err) => {
                console.error('[ReceiptTemplate] Print error:', err);
                this.toastService.show('error', 'Print failed: check printer service.');
              }
            });
          }).catch(err => {
            console.error('[ReceiptTemplate] Rasterize error:', err);
            this.fallbackNativePrint();
          });
          return;
        }

        const printHtml = buildReceiptHtml(testParams, this.receiptModel);

        this.printAgentService.sendToPrintAgent(printHtml, printerSetting).subscribe({
          next: (printRes: any) => {
            console.log('[ReceiptTemplate] Test print response:', printRes);
            const resStr = String(printRes || '').toUpperCase();
            if (resStr.includes('PRINT_SUCCESS') || resStr.includes('SUCCESS') || resStr.includes('200')) {
              this.toastService.show('success', `Test print sent to ${printerSetting.Printer_Name || 'RP80 PRINTER'}`);
            } else if (resStr.includes('PRINT_FAILED')) {
              this.toastService.show('error', `Agent response: ${resStr}. Check printer is connected and turned ON.`);
            } else {
              this.toastService.show('success', 'Test print command sent to printer!');
            }
          },
          error: (err: any) => {
            console.error('[ReceiptTemplate] Print error:', err);
            this.toastService.show('error', 'Print failed. Falling back to browser print.');
            this.fallbackNativePrint();
          }
        });
      },
      error: (err: any) => {
        console.error('[ReceiptTemplate] Error fetching printer setting:', err);
        this.fallbackNativePrint();
      }
    });
  }

  onLogoSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        const img = new Image();
        img.onload = () => {
          const maxW = 240;
          let w = img.width;
          let h = img.height;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/png', 0.85);
            this.receiptModel.Logo_Image = compressed;
            this.receiptModel.Print_Logo = 1;
            try {
              localStorage.setItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001'), compressed);
              localStorage.setItem('Receipt_Logo', compressed);
            } catch (e) {
              console.warn('[Logo] LocalStorage write error:', e);
            }
            console.log('[ReceiptTemplate] Resized logo base64 size:', compressed.length, 'chars');
          } else {
            this.receiptModel.Logo_Image = e.target.result;
            this.receiptModel.Print_Logo = 1;
            try {
              localStorage.setItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001'), e.target.result);
              localStorage.setItem('Receipt_Logo', e.target.result);
            } catch {}
          }
          this.cdr.detectChanges();
          this.saveSettings();
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    }
  }

  clearLogo() {
    this.receiptModel.Logo_Image = '';
    try {
      localStorage.removeItem('Branch_Receipt_Logo_' + (this.branchCode || 'B00001'));
      localStorage.removeItem('Receipt_Logo');
    } catch {}
    this.cdr.detectChanges();
    this.saveSettings();
  }
}
