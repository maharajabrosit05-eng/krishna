import { Component, OnInit, OnChanges, OnDestroy, AfterViewInit, SimpleChanges, Input, Output, EventEmitter, ChangeDetectorRef, NgZone, ViewChild, ElementRef, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, from, of, Subject, Subscription, timer } from 'rxjs';
import { finalize, debounce, distinctUntilChanged, switchMap, map, catchError } from 'rxjs/operators';
import { PreOrderService } from './pre-order.service';
import { CustomerService } from '../masters/customer/customer.service';
import { ProductService } from '../masters/product/product.service';
import { CategoryService } from '../masters/category/category.service';
import { TenderService } from '../masters/tender/tender.service';
import { ToastService } from '../../shared/services/toast.service';
import { PrintAgentService } from '../../shared/services/print-agent.service';
import { ReceiptPrinterSettingService } from '../settings/receipt-printer-setting/receipt-printer-setting.service';
import { PrintStudioService } from '../print-studio/services/print-studio.service';
import { DualPrintEngineService } from '../../core/printing/engines/dual-print-engine.service';
import { extractCounterPaperSize } from '../../core/printing/engines/escpos-builder';
import { resolveCounterDisplayName } from '../../core/printing/builders/receipt-print.builder';
import { PrintReceiptParams } from '../../core/printing/models/printing.model';
import { resolveBranchHeaderPrintLines } from '../../core/printing/branch-print-extras';
import { KgWeightModalComponent, isItemKgUom } from '../../shared/components/kg-weight-modal/kg-weight-modal.component';
import {
  PreOrderItem,
  SavePreOrderPayload,
  PreOrderListItem,
  SettlePreOrderPayload,
  UpdatePreOrderStatusPayload,
  CancelPreOrderPayload,
  PreOrderTenderLine
} from './models/pre-order.model';

export interface PreOrderFormItem extends PreOrderItem {
  tempId: string;
  searchQuery?: string;
  showDropdown?: boolean;
}

export interface PreOrderDrawerToast {
  id: number;
  type: 'error' | 'success' | 'warning' | 'info';
  message: string;
  closing?: boolean;
}

@Component({
  selector: 'app-pre-order',
  standalone: true,
  imports: [CommonModule, FormsModule, KgWeightModalComponent],
  templateUrl: './pre-order.component.html',
  styleUrls: ['./pre-order.component.scss']
})
export class PreOrderComponent implements OnInit, OnChanges, OnDestroy, AfterViewInit {
  @Input() isDrawerMode: boolean = false;
  @Input() branchCode: string = '';
  @Input() cashierCode: string = '';
  @Input() cashierName: string = '';
  @Input() tillCode: string = '';
  @Input() shiftCode: string = '';
  @Input() productsList: any[] = [];
  @Output() closeDrawer = new EventEmitter<void>();
  @Output() orderSettled = new EventEmitter<any>();

  get currentCashierCode(): string {
    if (this.cashierCode && this.cashierCode.trim()) {
      return this.cashierCode.trim();
    }
    try {
      const loginData = localStorage.getItem('Login_Details');
      if (loginData) {
        const parsed = JSON.parse(loginData);
        const code = parsed.Employee_Code || parsed.employeeCode || parsed.UserNo || parsed.userNo || parsed.Login_Id || parsed.UserName || '';
        if (code) return String(code).trim();
      }
    } catch { }
    const authSession = localStorage.getItem('SMARTPOS_AUTH_SESSION');
    if (authSession) {
      try {
        const parsed = JSON.parse(authSession);
        const code = parsed.User_Code || parsed.userCode || parsed.Employee_Code || parsed.employeeCode || '';
        if (code) return String(code).trim();
      } catch { }
    }
    const directCode = localStorage.getItem('userCode') || localStorage.getItem('Employee_Code') || localStorage.getItem('employeeCode');
    if (directCode && directCode.trim()) return directCode.trim();

    return 'admin';
  }

  activeReceiptLayout: any = null;
  private lastReceiptLayoutTs: string | null = null;

  private getStoredBranchProfile(): any {
    try {
      const activeBranchJson = localStorage.getItem('POS_ACTIVE_BRANCH') || localStorage.getItem('activeBranch') || localStorage.getItem('Branch_Details');
      if (activeBranchJson) return JSON.parse(activeBranchJson);
    } catch { }
    try {
      const prof = localStorage.getItem('restaurant_profile');
      if (prof) return JSON.parse(prof);
    } catch { }
    return {};
  }

  private getCachedReceiptLayoutSync(branchCode?: string): any {
    if (this.activeReceiptLayout && this.activeReceiptLayout.header) {
      const savedTs = typeof localStorage !== 'undefined' ? localStorage.getItem('Active_Receipt_Layout_TS') : null;
      if (!savedTs || savedTs === this.lastReceiptLayoutTs) {
        return this.activeReceiptLayout;
      }
    }
    const bCode = (branchCode || this.branchCode || localStorage.getItem('Branch_Code') || localStorage.getItem('selectedBranchCode') || 'B00001').trim();
    try {
      const raw = localStorage.getItem('Active_Receipt_Layout_' + bCode) || localStorage.getItem('Active_Receipt_Layout');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.header) {
          this.activeReceiptLayout = parsed;
          this.lastReceiptLayoutTs = localStorage.getItem('Active_Receipt_Layout_TS');
          return parsed;
        }
      }
    } catch { }
    return this.activeReceiptLayout;
  }

  private getResolvedLogoUrl(layout?: any, branchCode?: string): string {
    const l = layout || this.getCachedReceiptLayoutSync(branchCode);
    if (l?.logo?.enabled === false) return '';
    const dataUrlLogo = typeof localStorage !== 'undefined' ? localStorage.getItem('Receipt_Logo_DataURL') : '';
    const bCode = (branchCode || this.branchCode || localStorage.getItem('Branch_Code') || localStorage.getItem('selectedBranchCode') || 'B00001').trim();
    const storedLogo = typeof localStorage !== 'undefined'
      ? (localStorage.getItem('Receipt_Logo') || localStorage.getItem('Branch_Receipt_Logo_' + bCode) || '')
      : '';
    return l?.logo?.dataUrl || dataUrlLogo || l?.logo?.logoUrl || storedLogo || '';
  }

  get receiptLogoUrl(): string {
    return this.getResolvedLogoUrl();
  }

  get storeHeaderLines(): Array<{ id: string; text: string; isTitle: boolean; isHeaderNote: boolean; fontSize: number }> {
    const b = this.getStoredBranchProfile();
    const layout = this.getCachedReceiptLayoutSync();
    return resolveBranchHeaderPrintLines(b, layout).topLines;
  }

  get storeHeadingLines(): Array<{ id: string; text: string; isTitle: boolean; isHeaderNote: boolean; fontSize: number }> {
    return this.storeHeaderLines.filter(ln => ln.isTitle);
  }

  get storeDetailLines(): Array<{ id: string; text: string; isTitle: boolean; isHeaderNote: boolean; fontSize: number }> {
    return this.storeHeaderLines.filter(ln => !ln.isTitle);
  }

  get storeNameWrap(): boolean {
    const b = this.getStoredBranchProfile();
    const layout = this.getCachedReceiptLayoutSync();
    return !!resolveBranchHeaderPrintLines(b, layout).storeNameWrap;
  }

  get storeDocTypeFontSize(): number {
    const b = this.getStoredBranchProfile();
    const layout = this.getCachedReceiptLayoutSync();
    return resolveBranchHeaderPrintLines(b, layout).docTypeFontSize || 0;
  }

  get storeDocTypeLines(): string[] {
    const b = this.getStoredBranchProfile();
    const layout = this.getCachedReceiptLayoutSync();
    return resolveBranchHeaderPrintLines(b, layout).docTypeLines;
  }

  get storeName(): string {
    const layout = this.getCachedReceiptLayoutSync();
    if (layout?.header?.storeName) return layout.header.storeName;
    if (layout?.storeDetails?.name) return layout.storeDetails.name;
    const b = this.getStoredBranchProfile();
    return b.Branch_Name || b.Restaurant_Name || b.Company_Name || b.branchName || b.restaurantName || 'SmartPOS';
  }

  get storeTagline(): string {
    const layout = this.getCachedReceiptLayoutSync();
    const tag = layout?.header?.tagline || layout?.storeDetails?.tagline;
    if (tag && String(tag).trim()) return String(tag).trim();
    const b = this.getStoredBranchProfile();
    return String(b.Header_Text || b.headerText || '').trim();
  }

  get storeAddress(): string {
    const layout = this.getCachedReceiptLayoutSync();
    const addr = layout?.header?.address || layout?.storeDetails?.address;
    if (addr && String(addr).trim()) return String(addr).trim();
    const b = this.getStoredBranchProfile();
    return String(b.Address || b.address || b.Address_Line1 || b.addressLine1 || '').trim();
  }

  get storePhoneLabel(): string {
    const layout = this.getCachedReceiptLayoutSync();
    return String(layout?.header?.phoneLabel || 'Ph').trim() || 'Ph';
  }

  get storePhone(): string {
    const layout = this.getCachedReceiptLayoutSync();
    const ph = layout?.header?.phoneNumbers || layout?.storeDetails?.phone;
    if (ph && String(ph).trim()) return String(ph).trim();
    const b = this.getStoredBranchProfile();
    return String(b.Phone_No || b.Phone || b.Mobile_No || b.Telephone || b.phone || b.phoneNo || b.mobile || '').trim();
  }

  get storeGstin(): string {
    const layout = this.getCachedReceiptLayoutSync();
    const gst = layout?.header?.gstin || layout?.storeDetails?.gstin;
    if (gst && String(gst).trim()) return String(gst).trim();
    const b = this.getStoredBranchProfile();
    return String(b.GSTIN || b.Gstin || b.Gst_No || b.GST || b.gstin || b.gstNo || '').trim();
  }

  get storeFssai(): string {
    const layout = this.getCachedReceiptLayoutSync();
    const fssai = layout?.header?.fssaiNumber || layout?.storeDetails?.fssai;
    if (fssai && String(fssai).trim()) return String(fssai).trim();
    const b = this.getStoredBranchProfile();
    return String(b.FSSAI_No || b.Fssai_No || b.FSSAI || b.fssai || '').trim();
  }

  isPrintingReceipt: boolean = false;

  cleanQty(qty: any): string {
    if (qty === null || qty === undefined || qty === '') return '0';
    const n = Number(qty);
    if (!isNaN(n)) {
      return Number.isInteger(n) ? n.toString() : n.toFixed(3).replace(/\.?0+$/, '');
    }
    return String(qty).replace(/[^\d.]/g, '');
  }

  getTotalItemsCount(): number {
    return this.selectedOrderDetail?.items?.length || 0;
  }

  getTotalItemsQty(): string {
    if (!this.selectedOrderDetail?.items) return '0';
    const total = this.selectedOrderDetail.items.reduce((sum: number, it: any) => sum + Number(this.getVal(it, 'Qty', 0) || 0), 0);
    return this.cleanQty(total);
  }

  // ── Pre-Order Right-Side Toast Notifications ────────────────────────────────
  drawerToasts: PreOrderDrawerToast[] = [];
  private nextDrawerToastId: number = 0;

  // ── Mode / Tabs ────────────────────────────────────────────────────────────
  activeTab: 'BOOKING' | 'LIST' = 'LIST';

  // ── Products & Customers Master Data ───────────────────────────────────────
  products: any[] = [];
  customers: any[] = [];
  filteredCustomers: any[] = [];
  customerSearchQuery: string = '';
  showCustomerDropdown: boolean = false;
  isQuickAddCustomer: boolean = false;
  highlightedCustomerIndex: number = -1;
  private customerSearchSubject$ = new Subject<{ query: string; force?: boolean; openEmpty?: boolean }>();
  private customerSearchSub?: Subscription;

  // ── Pre-Order Booking Form State ───────────────────────────────────────────
  orderNoPreview: string = 'Auto-Generated (POR)';
  customerName: string = '';
  customerMobile: string = '';
  deliveryAddress: string = '';
  deliveryDate: string = '';
  deliveryAfterDays: number | string = 1;
  deliveryTime: string = '05:00 PM';

  // ── Custom Attractive Date & Time Picker State ─────────────────────────────
  isDatePickerOpen: boolean = false;
  isTimePickerOpen: boolean = false;
  isDateTimePickerOpen: boolean = false;

  calendarCurrentDate: Date = new Date();
  calendarDays: Array<{
    date?: Date;
    dayNumber?: number | null;
    isEmpty?: boolean;
    isCurrentMonth?: boolean;
    isToday?: boolean;
    isSelected?: boolean;
    isPast?: boolean;
  }> = [];

  timeHour: number = 5;
  timeMinute: number = 0;
  timePeriod: 'AM' | 'PM' = 'PM';
  deliveryType: 'PICKUP' | 'HOME_DELIVERY' = 'PICKUP';
  remarks: string = '';
  @ViewChild('customerSearchInput') customerSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('remarksInput') remarksInput?: ElementRef<HTMLInputElement>;
  @ViewChild('remarksTextarea') remarksTextarea?: ElementRef<HTMLTextAreaElement>;

  items: PreOrderFormItem[] = [];

  // ── Order Charges State ───────────────────────────────────────────────────
  discountType: 'AMT' | 'PCT' = 'AMT';
  discountValue: number = 0;
  discountPercent: number = 0;
  discountAmount: number = 0;
  discountNote: string = '';
  showDiscountNote: boolean = false;

  addChargeType: 'AMT' | 'PCT' = 'AMT';
  addChargeValue: number = 0;
  additionalCharges: number = 0;
  additionalChargesNote: string = '';
  showAddChargeNote: boolean = false;
  showAddChargeField: boolean = false;

  serviceChargeType: 'AMT' | 'PCT' = 'AMT';
  serviceChargeValue: number = 0;
  serviceCharge: number = 0;
  serviceChargeNote: string = '';
  showServiceChargeNote: boolean = false;

  deliveryChargeType: 'AMT' | 'PCT' = 'AMT';
  deliveryChargeValue: number = 0;
  deliveryCharge: number = 0;
  deliveryChargeNote: string = '';
  showDeliveryChargeNote: boolean = false;
  advanceAmount: number = 0;
  advancePaymentMode: string = 'CASH';
  advancePaymentRef: string = '';

  isSavingOrder: boolean = false;

  // ── Classic Fast Entry Bar State & ViewChildren ───────────────────────────
  @ViewChild('fastBarcodeInput') fastBarcodeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastItemSearchInput') fastItemSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastNoteInput') fastNoteInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastQtyInput') fastQtyInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastPriceInput') fastPriceInput?: ElementRef<HTMLInputElement>;

  // ── Order Charges & Delivery Controls ViewChildren ─────────────────────────
  @ViewChild('discountInput') discountInput?: ElementRef<HTMLInputElement>;
  @ViewChild('serviceChargeInput') serviceChargeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('deliveryChargeInput') deliveryChargeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('additionalChargesInput') additionalChargesInput?: ElementRef<HTMLInputElement>;
  @ViewChild('deliveryAddressInput') deliveryAddressInput?: ElementRef<HTMLInputElement>;
  @ViewChild('afterDaysInput') afterDaysInput?: ElementRef<HTMLInputElement>;

  // ── Add New Customer Modal State & ViewChildren ──────────────────────────
  @ViewChild('newCustNameInput') newCustNameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('newCustPhoneInput') newCustPhoneInput?: ElementRef<HTMLInputElement>;
  @ViewChild('newCustAddressInput') newCustAddressInput?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('newCustGstinInput') newCustGstinInput?: ElementRef<HTMLInputElement>;
  showAddCustomerModal: boolean = false;
  isSavingNewCustomer: boolean = false;
  newCustomerName: string = '';
  newCustomerPhone: string = '';
  newCustomerAddress: string = '';
  newCustomerGstin: string = '';

  fastSelectedItem: any = null;
  fastBarcodeQuery: string = '';
  fastSearchQuery: string = '';
  fastEntryNote: string = '';
  fastEntryQty: number | string = 1;
  fastEntryRate: number | null = null;
  fastBarcodeResults: any[] = [];
  fastSearchResults: any[] = [];
  fastBarcodeDropdownOpen: boolean = false;
  fastSearchDropdownOpen: boolean = false;
  fastSelectedBarcodeIndex: number = -1;
  fastSelectedSearchIndex: number = -1;

  // ── KG / Grams Weight Modal State ─────────────────────────────────────────
  showKgWeightModal: boolean = false;
  kgModalProduct: any = null;
  kgModalItem: PreOrderFormItem | null = null;
  kgModalTarget: 'FAST_ENTRY' | 'ROW' = 'FAST_ENTRY';
  kgModalInitialQty: number = 0;

  // ── Pre-Order List View State ──────────────────────────────────────────────
  orderList: PreOrderListItem[] = [];
  filteredOrderList: PreOrderListItem[] = [];
  isLoadingList: boolean = false;
  selectedStatusFilter: string = 'TODAY_DELIVERY';
  listSearchQuery: string = '';
  listFromDate: string = '';
  listToDate: string = '';

  get pendingCount(): number {
    return (this.orderList || []).filter(o => {
      const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
      return st !== 'DELIVERED' && st !== 'CANCELLED';
    }).length;
  }

  get todayDeliveryCount(): number {
    const today = this.formatDateIso(new Date());
    return (this.orderList || []).filter(o => {
      const badge = (this.getVal(o, 'Display_Badge') || '').toUpperCase();
      const dDate = this.getVal(o, 'Delivery_Date') || '';
      const dDateStr = this.normalizeDateIso(dDate);
      const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
      return (badge === 'DUE_TODAY' || dDateStr === today) && st !== 'DELIVERED' && st !== 'CANCELLED';
    }).length;
  }

  get completedCount(): number {
    return (this.orderList || []).filter(o => {
      const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
      return st === 'DELIVERED' || st === 'COMPLETED';
    }).length;
  }

  get cancelledCount(): number {
    return (this.orderList || []).filter(o => {
      const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
      return st === 'CANCELLED';
    }).length;
  }

  // ── Settlement Modal State ─────────────────────────────────────────────────
  showSettleModal: boolean = false;
  selectedOrderForSettle: PreOrderListItem | null = null;
  settleBalancePaidAmount: number = 0;
  settlePaymentMode: string = 'CASH';
  settlePaymentRef: string = '';
  isSettlingOrder: boolean = false;
  settleTenders: Array<{ code: string; name: string; amount: number; order: number }> = [];
  settleWithPrint: boolean = false;

  // ── Cancellation Modal State ───────────────────────────────────────────────
  showCancelModal: boolean = false;
  selectedOrderForCancel: PreOrderListItem | null = null;
  cancellationReason: string = '';
  cancellationRefundAmount: number = 0;
  isCancellingOrder: boolean = false;

  // ── Ticket / View Details Modal State ──────────────────────────────────────
  showDetailModal: boolean = false;
  selectedOrderDetail: { header: any; items: any[]; tenders?: any[] } | null = null;
  isLoadingDetail: boolean = false;
  isJustBookedOrder: boolean = false;

  // ── Dynamic Tender Advance Payment Modal State ─────────────────────────────
  showAdvancePayModal: boolean = false;
  activeTenders: { code: string; name: string; amount: number; order: number; reference?: string }[] = [];

  private dualPrintEngineService = inject(DualPrintEngineService);
  private printStudioService = inject(PrintStudioService);

  constructor(
    private preOrderService: PreOrderService,
    private customerService: CustomerService,
    private productService: ProductService,
    private categoryService: CategoryService,
    private tenderService: TenderService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    private printAgentService: PrintAgentService,
    private receiptPrinterSettingService: ReceiptPrinterSettingService
  ) {}

  ngOnInit(): void {
    this.selectedStatusFilter = 'TODAY_DELIVERY';
    this.resolveContext();
    this.loadActiveReceiptLayout();
    this.initDefaultDates();
    this.initCustomerSearchStream();
    this.loadProducts();
    this.loadCustomers();
    this.loadTenders();
    this.resetBookingForm();
    this.loadOrdersList();
  }

  ngAfterViewInit(): void {
    if (this.activeTab === 'BOOKING') {
      this.focusCustomerInput();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['productsList'] && this.productsList && this.productsList.length > 0) {
      this.products = this.productsList;
    }
    if (changes['branchCode'] && this.branchCode) {
      this.loadActiveReceiptLayout();
      if (this.activeTab === 'LIST') {
        this.loadOrdersList();
      }
    }
    if (changes['isDrawerMode'] && this.isDrawerMode) {
      if (this.activeTab === 'BOOKING') {
        this.focusCustomerInput();
      }
    }
  }

  // ── Context Resolution ─────────────────────────────────────────────────────
  private resolveContext(): void {
    if (!this.branchCode) {
      let storedBranch = localStorage.getItem('Branch_Code')
        || localStorage.getItem('selectedBranchCode')
        || localStorage.getItem('selectedBranch')
        || localStorage.getItem('branchCode')
        || '';
      if (!storedBranch) {
        try {
          const activeBranchJson = localStorage.getItem('POS_ACTIVE_BRANCH') || localStorage.getItem('activeBranch') || localStorage.getItem('Branch_Details');
          if (activeBranchJson) {
            const b = JSON.parse(activeBranchJson);
            storedBranch = b.Branch_Code || b.branchCode || '';
          }
        } catch {}
      }
      this.branchCode = storedBranch || 'B00001';
    }
    if (!this.tillCode) {
      this.tillCode = localStorage.getItem('Till_Code')
        || localStorage.getItem('till_code')
        || localStorage.getItem('selected_till_code')
        || '';
    }
    if (!this.cashierName) {
      this.cashierName = localStorage.getItem('userName') || localStorage.getItem('cashierName') || 'admin';
    }
  }

  private initDefaultDates(): void {
    const today = new Date();
    // Default delivery date to tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    this.deliveryDate = this.formatDateIso(tomorrow);
    this.deliveryAfterDays = 1;
    this.calendarCurrentDate = new Date(tomorrow);
    this.buildCalendarDays();

    // Default time: 05:00 PM (12-hour format)
    this.timeHour = 5;
    this.timeMinute = 0;
    this.timePeriod = 'PM';
    this.updateDeliveryTimeString();

    // Default list filter to today's date
    const todayStr = this.formatDateIso(today);
    this.listFromDate = todayStr;
    this.listToDate = todayStr;
  }

  private formatDateIso(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // ── Custom Date & Time Picker Methods ──────────────────────────────────────
  get formattedDeliveryDateDisplay(): string {
    if (!this.deliveryDate) return 'Select Date';
    try {
      const parts = this.deliveryDate.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        const today = new Date();
        const tomorrow = new Date();
        tomorrow.setDate(today.getDate() + 1);

        const isToday = d.toDateString() === today.toDateString();
        const isTomorrow = d.toDateString() === tomorrow.toDateString();

        const dayName = d.toLocaleDateString('en-IN', { weekday: 'short' });
        const dayNum = String(d.getDate()).padStart(2, '0');
        const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
        const year = d.getFullYear();

        if (isToday) return `Today, ${dayNum} ${monthName}`;
        if (isTomorrow) return `Tomorrow, ${dayNum} ${monthName}`;
        return `${dayName}, ${dayNum} ${monthName} ${year}`;
      }
    } catch { }
    return this.deliveryDate;
  }

  get calendarMonthYearLabel(): string {
    const m = this.calendarCurrentDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    return m.charAt(0).toUpperCase() + m.slice(1);
  }

  toggleDateTimePicker(event?: Event): void {
    if (event) event.stopPropagation();
    this.isDateTimePickerOpen = !this.isDateTimePickerOpen;
    if (this.isDateTimePickerOpen) {
      this.isDatePickerOpen = false;
      this.isTimePickerOpen = false;
      if (this.deliveryDate) {
        const parts = this.deliveryDate.split('-');
        if (parts.length === 3) {
          this.calendarCurrentDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        }
      }
      this.buildCalendarDays();
      this.parseDeliveryTime(this.deliveryTime);
    }
  }

  closeDateTimePicker(event?: Event): void {
    if (event) event.stopPropagation();
    this.isDateTimePickerOpen = false;
  }

  toggleDatePicker(event: Event): void {
    event.stopPropagation();
    this.isDatePickerOpen = !this.isDatePickerOpen;
    if (this.isDatePickerOpen) {
      this.isTimePickerOpen = false;
      if (this.deliveryDate) {
        const parts = this.deliveryDate.split('-');
        if (parts.length === 3) {
          this.calendarCurrentDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        }
      }
      this.buildCalendarDays();
    }
  }

  toggleTimePicker(event: Event): void {
    event.stopPropagation();
    this.isTimePickerOpen = !this.isTimePickerOpen;
    if (this.isTimePickerOpen) {
      this.isDatePickerOpen = false;
    }
  }

  isPrevMonthDisabled(): boolean {
    const today = new Date();
    return (
      this.calendarCurrentDate.getFullYear() < today.getFullYear() ||
      (this.calendarCurrentDate.getFullYear() === today.getFullYear() &&
        this.calendarCurrentDate.getMonth() <= today.getMonth())
    );
  }

  prevCalendarMonth(event?: Event): void {
    if (event) event.stopPropagation();
    if (this.isPrevMonthDisabled()) return;
    this.calendarCurrentDate = new Date(this.calendarCurrentDate.getFullYear(), this.calendarCurrentDate.getMonth() - 1, 1);
    this.buildCalendarDays();
  }

  nextCalendarMonth(event?: Event): void {
    if (event) event.stopPropagation();
    this.calendarCurrentDate = new Date(this.calendarCurrentDate.getFullYear(), this.calendarCurrentDate.getMonth() + 1, 1);
    this.buildCalendarDays();
  }

  selectDatePreset(preset: 'today' | 'tomorrow' | 'dayAfter' | 'nextSun', event?: Event): void {
    if (event) event.stopPropagation();
    const d = new Date();
    if (preset === 'tomorrow') {
      d.setDate(d.getDate() + 1);
    } else if (preset === 'dayAfter') {
      d.setDate(d.getDate() + 2);
    } else if (preset === 'nextSun') {
      const day = d.getDay();
      const diff = (7 - day) % 7 || 7;
      d.setDate(d.getDate() + diff);
    }
    this.deliveryDate = this.formatDateIso(d);
    this.calendarCurrentDate = new Date(d);
    this.syncAfterDaysFromDeliveryDate();
    this.buildCalendarDays();
    if (!this.isDateTimePickerOpen) {
      this.isDatePickerOpen = false;
    }
  }

  buildCalendarDays(): void {
    const year = this.calendarCurrentDate.getFullYear();
    const month = this.calendarCurrentDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let selectedD: Date | null = null;
    if (this.deliveryDate) {
      const parts = this.deliveryDate.split('-');
      if (parts.length === 3) {
        selectedD = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        selectedD.setHours(0, 0, 0, 0);
      }
    }

    const days: any[] = [];
    const startingDayOfWeek = firstDayOfMonth.getDay();

    // Empty leading placeholder slots (no previous month numbers)
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push({
        dayNumber: null,
        isEmpty: true,
        isCurrentMonth: false
      });
    }

    // Only dates of the current month
    for (let d = 1; d <= lastDayOfMonth.getDate(); d++) {
      const date = new Date(year, month, d);
      date.setHours(0, 0, 0, 0);
      days.push({
        date,
        dayNumber: d,
        isEmpty: false,
        isCurrentMonth: true,
        isToday: date.getTime() === today.getTime(),
        isSelected: selectedD ? date.getTime() === selectedD.getTime() : false,
        isPast: date.getTime() < today.getTime()
      });
    }

    this.calendarDays = days;
  }

  onCalendarDayClick(day: any, event?: Event): void {
    if (event) event.stopPropagation();
    if (!day || day.isEmpty || !day.date) return;
    if (day.isPast) {
      this.showPreOrderToast('warning', 'Past dates cannot be selected for delivery.');
      return;
    }
    this.deliveryDate = this.formatDateIso(day.date);
    this.syncAfterDaysFromDeliveryDate();
    this.buildCalendarDays();
    if (!this.isDateTimePickerOpen) {
      this.isDatePickerOpen = false;
    }
    this.safeDetectChanges();
  }

  // ── Bi-directional Sync for "After [N] Days" ──────────────────────────────
  syncAfterDaysFromDeliveryDate(): void {
    if (!this.deliveryDate) {
      this.deliveryAfterDays = '';
      return;
    }
    try {
      const parts = this.deliveryDate.split('-');
      if (parts.length === 3) {
        const delYear = Number(parts[0]);
        const delMonth = Number(parts[1]) - 1;
        const delDay = Number(parts[2]);
        const delDate = new Date(delYear, delMonth, delDay);

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        const diffMs = delDate.getTime() - today.getTime();
        const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
        this.deliveryAfterDays = diffDays >= 0 ? diffDays : 0;
      }
    } catch {
      this.deliveryAfterDays = '';
    }
  }

  onAfterDaysInput(): void {
    if (this.deliveryAfterDays === null || this.deliveryAfterDays === undefined || (this.deliveryAfterDays as any) === '') {
      return;
    }
    const days = Math.floor(Number(this.deliveryAfterDays));
    if (isNaN(days) || days < 0) {
      return;
    }

    const now = new Date();
    const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

    this.deliveryDate = this.formatDateIso(targetDate);
    this.calendarCurrentDate = new Date(targetDate);
    this.buildCalendarDays();
    this.safeDetectChanges();
  }

  onAfterDaysBlur(): void {
    if (this.deliveryAfterDays === null || this.deliveryAfterDays === undefined || (this.deliveryAfterDays as any) === '' || isNaN(Number(this.deliveryAfterDays))) {
      this.syncAfterDaysFromDeliveryDate();
    }
  }

  quickSelectTimePreset(preset: string, event?: Event): void {
    if (event) event.stopPropagation();
    this.parseDeliveryTime(preset);
    this.isTimePickerOpen = false;
  }

  setTimeHour(h: number, event?: Event): void {
    if (event) event.stopPropagation();
    this.timeHour = h;
    this.updateDeliveryTimeString();
  }

  setTimeMinute(m: number, event?: Event): void {
    if (event) event.stopPropagation();
    this.timeMinute = m;
    this.updateDeliveryTimeString();
  }

  setTimePeriod(p: 'AM' | 'PM', event?: Event): void {
    if (event) event.stopPropagation();
    this.timePeriod = p;
    this.updateDeliveryTimeString();
  }

  closeTimePicker(event?: Event): void {
    if (event) event.stopPropagation();
    this.isTimePickerOpen = false;
  }

  updateDeliveryTimeString(): void {
    const hh = String(this.timeHour).padStart(2, '0');
    const mm = String(this.timeMinute).padStart(2, '0');
    this.deliveryTime = `${hh}:${mm} ${this.timePeriod}`;
  }

  parseDeliveryTime(val?: string): void {
    if (!val) {
      this.timeHour = 5;
      this.timeMinute = 0;
      this.timePeriod = 'PM';
      this.updateDeliveryTimeString();
      return;
    }
    const clean = val.trim().toUpperCase();
    if (clean.includes('AM') || clean.includes('PM')) {
      const parts = clean.split(' ');
      const period = parts[1] === 'AM' ? 'AM' : 'PM';
      const timeParts = (parts[0] || '').split(':');
      let hour = parseInt(timeParts[0], 10) || 5;
      let min = parseInt(timeParts[1], 10) || 0;
      if (hour < 1 || hour > 12) hour = 5;
      this.timeHour = hour;
      this.timeMinute = min;
      this.timePeriod = period;
    } else if (clean.includes(':')) {
      const parts = clean.split(':');
      let hour24 = parseInt(parts[0], 10) || 17;
      let min = parseInt(parts[1], 10) || 0;
      let period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
      let hour12 = hour24 % 12;
      if (hour12 === 0) hour12 = 12;
      this.timeHour = hour12;
      this.timeMinute = min;
      this.timePeriod = period;
    }
    this.updateDeliveryTimeString();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target && !target.closest('.delivery-datepicker-container')) {
      this.isDatePickerOpen = false;
    }
    if (target && !target.closest('.delivery-timepicker-container')) {
      this.isTimePickerOpen = false;
    }
  }

  // ── Dynamic Tender Advance Payment Methods (From Tender Master) ─────────────
  loadTenders(): void {
    this.tenderService.getTenders().subscribe({
      next: (res: any) => {
        const list = res?.data || res || [];
        this.populateActiveTenders(list);
      },
      error: (err: any) => {
        console.error('Failed to load tenders in pre-order', err);
        this.populateActiveTenders([]);
      }
    });
  }

  populateActiveTenders(tenderList: any[]): void {
    const activeOnly = (tenderList || []).filter((t: any) => {
      const activeVal = t.Is_Active;
      return activeVal === 'A' || activeVal === 'Y' || activeVal === true || activeVal === 'Active';
    });

    activeOnly.sort((a: any, b: any) => {
      const orderA = a.Display_Order != null && a.Display_Order !== '' ? Number(a.Display_Order) : 999999;
      const orderB = b.Display_Order != null && b.Display_Order !== '' ? Number(b.Display_Order) : 999999;
      if (orderA !== orderB) return orderA - orderB;
      return (a.Tender_Code || '').localeCompare(b.Tender_Code || '');
    });

    this.activeTenders = activeOnly.map((t: any) => ({
      code: t.Tender_Code,
      name: (t.Tender_Name || '').trim(),
      amount: 0,
      order: t.Display_Order != null && t.Display_Order !== '' ? Number(t.Display_Order) : 999999
    }));

    if (this.activeTenders.length === 0) {
      this.activeTenders = [
        { code: 'T00001', name: 'CASH', amount: 0, order: 1 },
        { code: 'T00002', name: 'UPI', amount: 0, order: 2 },
        { code: 'T00003', name: 'CARD', amount: 0, order: 3 }
      ];
    }
  }

  get modalTenderTotal(): number {
    return this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  }

  get modalBalanceDue(): number {
    const bal = this.grandTotal - this.modalTenderTotal;
    return bal > 0 ? bal : 0;
  }

  openAdvancePayModal(): void {
    this.showAdvancePayModal = true;
    if (this.advanceAmount > 0) {
      const currentSum = this.modalTenderTotal;
      if (Math.abs(currentSum - this.advanceAmount) > 0.01) {
        this.activeTenders.forEach(t => t.amount = 0);
        const match = this.activeTenders.find(t => t.name.toUpperCase() === (this.advancePaymentMode || '').toUpperCase()) || this.activeTenders[0];
        if (match) match.amount = this.advanceAmount;
      }
    } else {
      this.activeTenders.forEach(t => t.amount = 0);
    }
    this.safeDetectChanges();

    // Auto-focus first tender input with text selected
    setTimeout(() => {
      const firstInput = document.getElementById('advanceTenderInput_0') as HTMLInputElement;
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
      }
    }, 80);
  }

  closeAdvancePayModal(): void {
    this.showAdvancePayModal = false;
  }

  selectSingleTenderMode(tender: any): void {
    const otherTendersTotal = this.activeTenders
      .filter(t => t !== tender)
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const remaining = Math.max(0, this.grandTotal - otherTendersTotal);
    tender.amount = remaining;
    this.safeDetectChanges();
  }

  onDynamicPaymentAmountChange(): void {
    this.safeDetectChanges();
  }

  onTenderInputFocus(event: FocusEvent | MouseEvent | Event): void {
    const input = event.target as HTMLInputElement;
    if (input && typeof input.select === 'function') {
      setTimeout(() => {
        try {
          input.select();
        } catch (e) {}
      }, 0);
    }
  }

  // ── Inline Advance Payment Mode Handlers ──────────────────────────────────
  onInlineTenderChange(): void {
    const total = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    this.advanceAmount = total;

    const activeWithAmount = this.activeTenders.filter(t => (Number(t.amount) || 0) > 0);
    if (activeWithAmount.length === 1) {
      this.advancePaymentMode = activeWithAmount[0].name.toUpperCase();
    } else if (activeWithAmount.length > 1) {
      this.advancePaymentMode = 'SPLIT';
      const breakdown = activeWithAmount.map(t => `${t.name}: ₹${t.amount}`).join(', ');
      this.advancePaymentRef = breakdown;
    } else {
      this.advancePaymentMode = 'CASH';
      this.advanceAmount = 0;
      this.advancePaymentRef = '';
    }

    this.recalculateTotals();
    this.safeDetectChanges();
  }

  onInlineTenderKeydown(idx: number, event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;

    const isEnter = event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13;
    if (isEnter) {
      event.preventDefault();
      event.stopPropagation();
      if (idx < this.activeTenders.length - 1) {
        const nextInput = document.getElementById('inlineAdvanceTender_' + (idx + 1)) as HTMLInputElement;
        if (nextInput) {
          nextInput.focus();
          setTimeout(() => {
            try {
              nextInput.select();
            } catch (e) {}
          }, 0);
        }
      } else {
        // Final enter on last tender mode: Trigger Book and Print button!
        const btn = document.getElementById('preorderBookPrintBtn') as HTMLButtonElement;
        if (btn) {
          btn.focus();
          btn.click();
        } else if (!this.isSavingOrder) {
          this.savePreOrder();
        }
      }
    }
  }

  /**
   * Alt + Enter shortcut handler for Book & Print Pre-Order.
   * Works globally across the window and from inside any active input field.
   */
  checkAltEnterBookPrint(event: KeyboardEvent): boolean {
    if (!event) return false;
    const isEnter = event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13;
    const isAlt = !!(event.altKey || (event.getModifierState && event.getModifierState('Alt')));

    if (isAlt && isEnter) {
      event.preventDefault();
      event.stopPropagation();
      if (this.activeTab === 'BOOKING' && !this.isSavingOrder && !this.showAddCustomerModal) {
        // Clear any lingering advance pay modal flag
        this.showAdvancePayModal = false;

        // Blur any focused input so pending model changes commit immediately
        if (document.activeElement && typeof (document.activeElement as HTMLElement).blur === 'function') {
          try {
            (document.activeElement as HTMLElement).blur();
          } catch (e) {}
        }

        const btn = document.getElementById('preorderBookPrintBtn') as HTMLButtonElement;
        if (btn && !btn.disabled) {
          btn.click();
        } else {
          this.savePreOrder();
        }
      }
      return true;
    }
    return false;
  }

  checkCtrlEnterAdvancePay(event: KeyboardEvent): boolean {
    if (!event) return false;
    // If Alt is pressed, it is Alt + Enter, NEVER Ctrl + Enter
    if (event.altKey || (event.getModifierState && event.getModifierState('Alt'))) return false;
    const isEnter = event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13;
    const isCtrl = event.ctrlKey || event.metaKey;

    if (isCtrl && isEnter) {
      event.preventDefault();
      event.stopPropagation();
      if (!this.showAdvancePayModal) {
        this.openAdvancePayModal();
      } else {
        this.confirmAdvancePayment();
      }
      return true;
    }
    return false;
  }

  onAdvanceTenderKeyDown(idx: number, event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) {
      return;
    }
    const isEnter = event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13;
    if (isEnter) {
      event.preventDefault();
      event.stopPropagation();
      if (idx < this.activeTenders.length - 1) {
        const nextInput = document.getElementById('advanceTenderInput_' + (idx + 1)) as HTMLInputElement;
        if (nextInput) {
          nextInput.focus();
          nextInput.select();
        }
      } else {
        // Final enter on last tender: save advance
        this.confirmAdvancePayment();
      }
    }
  }

  confirmAdvancePayment(): void {
    const total = this.modalTenderTotal;
    this.advanceAmount = total;

    const activeWithAmount = this.activeTenders.filter(t => (Number(t.amount) || 0) > 0);
    if (activeWithAmount.length === 1) {
      this.advancePaymentMode = activeWithAmount[0].name.toUpperCase();
    } else if (activeWithAmount.length > 1) {
      this.advancePaymentMode = 'SPLIT';
      const breakdown = activeWithAmount.map(t => `${t.name}: ₹${t.amount}`).join(', ');
      if (!this.advancePaymentRef) {
        this.advancePaymentRef = breakdown;
      }
    } else {
      this.advancePaymentMode = 'CASH';
      this.advanceAmount = 0;
    }

    this.recalculateTotals();
    this.showAdvancePayModal = false;
  }

  @HostListener('document:click', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target && !target.closest('.preorder-datetime-popup') && !target.closest('.delivery-datetime-container') && !target.closest('.preorder-chip-picker')) {
      this.isDateTimePickerOpen = false;
      this.isDatePickerOpen = false;
      this.isTimePickerOpen = false;
    }
    if (target && !target.closest('.classic-entry-field--barcode')) {
      this.fastBarcodeDropdownOpen = false;
    }
    if (target && !target.closest('.classic-entry-field--search')) {
      this.fastSearchDropdownOpen = false;
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(event: KeyboardEvent): void {
    // 1. Alt + Enter: Save / Book and Print Pre-Order (Global)
    if (this.checkAltEnterBookPrint(event)) return;

    // 2. Ctrl + Enter: Advance Pay Modal
    if (this.checkCtrlEnterAdvancePay(event)) return;

    if (this.showAddCustomerModal) {
      if (event.key === 'Escape' || event.code === 'Escape' || event.keyCode === 27) {
        event.preventDefault();
        event.stopPropagation();
        this.closeAddCustomerModal();
        return;
      }
    }

    if (this.showSettleModal) {
      if (event.key === 'Escape' || event.code === 'Escape' || event.keyCode === 27) {
        event.preventDefault();
        event.stopPropagation();
        this.closeSettleModal();
        return;
      }
      if (event.key === 'F4' || event.code === 'F4' || event.keyCode === 115) {
        event.preventDefault();
        event.stopPropagation();
        this.confirmSettleOrder(false);
        return;
      }
      if (event.key === 'F5' || event.code === 'F5' || event.keyCode === 116) {
        event.preventDefault();
        event.stopPropagation();
        this.confirmSettleOrder(true);
        return;
      }
    }

    if (!this.showAdvancePayModal) return;

    if (event.key === 'Escape' || event.code === 'Escape' || event.keyCode === 27) {
      event.preventDefault();
      event.stopPropagation();
      this.closeAdvancePayModal();
    } else if (event.key === 'F4' || event.code === 'F4' || event.keyCode === 115) {
      event.preventDefault();
      event.stopPropagation();
      this.confirmAdvancePayment();
    }
  }

  // ── Master Data Loading ────────────────────────────────────────────────────
  private loadProducts(): void {
    if (this.productsList && this.productsList.length > 0) {
      this.products = this.productsList;
      this.safeDetectChanges();
      return;
    }
    forkJoin({
      categories: this.categoryService.getCategories(),
      products: this.productService.getProducts(this.branchCode)
    }).subscribe({
      next: (res: any) => {
        const catList = res.categories?.data || res.categories || [];
        const activeCatCodes = new Set(
          (Array.isArray(catList) ? catList : [])
            .filter((c: any) => {
              const act = this.getVal(c, 'Is_Active', 'A');
              return act === 'A' || act === 'Active' || act === true || act === 'Y';
            })
            .map((c: any) => c.Category_Code)
        );

        const raw = res.products?.data || res.products || [];
        const list = Array.isArray(raw) ? raw : [];
        this.products = list.filter((p: any) => {
          const act = this.getVal(p, 'Is_Active', 'A');
          const isAct = act === 'A' || act === 'Active' || act === true || act === 'Y';
          const catCode = p.Category_Code;
          return isAct && (!catCode || activeCatCodes.has(catCode));
        });
        this.safeDetectChanges();
      },
      error: () => {
        this.products = [];
        this.safeDetectChanges();
      }
    });
  }

  private loadCustomers(): void {
    this.customerService.getCustomers().subscribe({
      next: (res: any) => {
        let raw = res?.data || res || [];
        if (typeof raw === 'string') {
          try { raw = JSON.parse(raw); } catch { }
        }
        const list = Array.isArray(raw) ? raw : [];
        this.customers = list.filter((c: any) => {
          const act = this.getVal(c, 'Is_Active', 'A');
          return act === 'A' || act === 'Active' || act === true || act === 'Y';
        });
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('Failed to load customers from master:', err);
        this.customers = [];
        this.safeDetectChanges();
      }
    });
  }

  // ── Tab Navigation ─────────────────────────────────────────────────────────
  switchTab(tab: 'BOOKING' | 'LIST'): void {
    this.activeTab = tab;
    this.safeDetectChanges();
    if (tab === 'LIST') {
      this.selectedStatusFilter = 'TODAY_DELIVERY';
      this.loadOrdersList();
    } else if (tab === 'BOOKING') {
      this.focusCustomerInput();
    }
  }

  focusCustomerInput(): void {
    setTimeout(() => {
      if (this.customerSearchInput?.nativeElement) {
        this.customerSearchInput.nativeElement.focus();
        try {
          this.customerSearchInput.nativeElement.select();
        } catch (e) {}
      }
    }, 100);
  }

  focusRemarksInput(): void {
    setTimeout(() => {
      if (this.remarksInput?.nativeElement) {
        this.remarksInput.nativeElement.focus();
        try {
          this.remarksInput.nativeElement.select();
        } catch (e) {}
      }
    }, 50);
  }

  focusBarcodeFastInput(): void {
    setTimeout(() => {
      if (this.fastBarcodeInput?.nativeElement) {
        this.fastBarcodeInput.nativeElement.focus();
        try {
          this.fastBarcodeInput.nativeElement.select();
        } catch (e) {}
      }
    }, 50);
  }

  onCustomerInputFocus(event: FocusEvent): void {
    this.autoSelectInput(event);
    if (!this.customers || this.customers.length === 0) {
      this.loadCustomers();
    }
    // Dropdown MUST NOT open on focus
    this.showCustomerDropdown = false;
  }

  // ── Pre-Order Right-Side Toast Display Methods ─────────────────────────────
  showPreOrderToast(type: 'error' | 'success' | 'warning' | 'info', message: string, durationMs: number = 2000): void {
    const id = this.nextDrawerToastId++;
    this.drawerToasts.push({ id, type, message });
    try {
      this.toastService.show(type === 'success' ? 'success' : 'error', message);
    } catch (e) {}
    this.safeDetectChanges();
    setTimeout(() => {
      this.dismissDrawerToast(id);
    }, durationMs);
  }

  dismissDrawerToast(id: number): void {
    const toast = this.drawerToasts.find(t => t.id === id);
    if (toast) {
      toast.closing = true;
      this.safeDetectChanges();
      setTimeout(() => {
        this.drawerToasts = this.drawerToasts.filter(t => t.id !== id);
        this.safeDetectChanges();
      }, 250);
    }
  }

  onClose(): void {
    document.body.classList.remove('kg-modal-open');
    this.closeDrawer.emit();
  }

  ngOnDestroy(): void {
    this.customerSearchSub?.unsubscribe();
    document.body.classList.remove('kg-modal-open');
  }

  // ── Customer Selection & Search (With Customer Master Sync & Prefix Search API) ──
  private initCustomerSearchStream(): void {
    this.customerSearchSub?.unsubscribe();
    this.customerSearchSub = this.customerSearchSubject$.pipe(
      debounce(req => (!req.query || req.force) ? timer(0) : timer(160)),
      distinctUntilChanged((a, b) => !b.force && a.query === b.query && !!a.openEmpty === !!b.openEmpty),
      switchMap(req => {
        if (!req.query && !req.openEmpty) {
          return of(null);
        }
        return this.customerService.searchCustomers(req.query, 10).pipe(
          map((res: any) => {
            let raw = res?.data || res || [];
            if (typeof raw === 'string') {
              try { raw = JSON.parse(raw); } catch { raw = []; }
            }
            const list = Array.isArray(raw) ? raw : [];
            return list.filter((c: any) => {
              const act = this.getVal(c, 'Is_Active', 'A');
              return act === 'A' || act === 'Active' || act === true || act === 'Y';
            }).slice(0, 10);
          }),
          catchError(() => of(this.filterCustomersByPrefixLocal(this.customers, req.query).slice(0, 10)))
        );
      })
    ).subscribe(results => {
      if (results === null || this.showAddCustomerModal) {
        return;
      }
      this.filteredCustomers = results;
      this.showCustomerDropdown = true;
      if (this.filteredCustomers.length > 0 || this.shouldShowAddCustomerOption) {
        this.highlightedCustomerIndex = 0;
      } else {
        this.highlightedCustomerIndex = -1;
      }
      this.safeDetectChanges();
      if (this.filteredCustomers.length > 0) {
        this.scrollToHighlightedCustomer();
      }
    });
  }

  private filterCustomersByPrefixLocal(list: any[], rawQuery: string): any[] {
    const q = (rawQuery || '').trim().toLowerCase();
    const active = (list || []).filter(c => {
      const act = this.getVal(c, 'Is_Active', 'A');
      return act === 'A' || act === 'Active' || act === true || act === 'Y';
    });
    if (!q) return active;
    return active.filter(c => {
      const name = String(this.getVal(c, 'Customer_Name', '') || '').trim().toLowerCase();
      const phone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '') || '').trim().toLowerCase();
      return name.startsWith(q) || phone.startsWith(q);
    });
  }

  onCustomerSearchInput(): void {
    const q = (this.customerSearchQuery || '').trim();
    if (!q) {
      this.filteredCustomers = [];
      this.showCustomerDropdown = false;
      this.highlightedCustomerIndex = -1;
      this.customerSearchSubject$.next({ query: '' });
      this.safeDetectChanges();
      return;
    }

    this.filteredCustomers = this.filterCustomersByPrefixLocal(this.customers, q).slice(0, 10);
    this.showCustomerDropdown = true;
    this.highlightedCustomerIndex = (this.filteredCustomers.length > 0 || this.shouldShowAddCustomerOption) ? 0 : -1;
    this.safeDetectChanges();
    this.customerSearchSubject$.next({ query: q });
  }

  get shouldShowAddCustomerOption(): boolean {
    const q = (this.customerSearchQuery || '').trim();
    if (!q) return false;
    const pool = [...(this.filteredCustomers || []), ...(this.customers || [])];
    const exactMatch = pool.some(c => {
      const name = String(this.getVal(c, 'Customer_Name', '') || '').trim().toLowerCase();
      const phone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '') || '').trim();
      return name === q.toLowerCase() || phone === q;
    });
    return !exactMatch;
  }

  searchCustomersOnEnter(): void {
    const q = (this.customerSearchQuery || '').trim();
    this.customerSearchSubject$.next({ query: q, force: true, openEmpty: !q });
  }

  toggleCustomerDropdown(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (this.showCustomerDropdown) {
      this.showCustomerDropdown = false;
    } else {
      this.searchCustomersOnEnter();
    }
    this.safeDetectChanges();
  }

  onInlineCustomerNameInput(): void {
    if (!this.customers || this.customers.length === 0) {
      this.loadCustomers();
    }
    const q = (this.customerName || '').trim().toLowerCase();
    if (!q) {
      this.filteredCustomers = [];
      this.showCustomerDropdown = false;
      this.highlightedCustomerIndex = -1;
      this.safeDetectChanges();
      return;
    }
    this.filteredCustomers = (this.customers || []).filter(c => {
      const name = String(this.getVal(c, 'Customer_Name', '')).toLowerCase();
      const phone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '')).toLowerCase();
      return name.includes(q) || phone.includes(q);
    }).slice(0, 8);
    this.showCustomerDropdown = this.filteredCustomers.length > 0;
    this.highlightedCustomerIndex = this.filteredCustomers.length > 0 ? 0 : -1;
    this.safeDetectChanges();
  }

  onMobileInput(event: any): void {
    const raw = event?.target?.value || this.customerMobile || '';
    let val = raw.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    this.customerMobile = val;
    if (val.length === 10 && this.customerName && this.customerName.trim()) {
      this.saveCustomerToMasterIfNeeded();
    }
  }

  onMobileBlur(): void {
    if (this.customerMobile && this.customerMobile.length === 10 && this.customerName && this.customerName.trim()) {
      this.saveCustomerToMasterIfNeeded();
    }
  }

  saveCustomerToMasterIfNeeded(onDone?: () => void): void {
    const name = (this.customerName || '').trim();
    const phone = (this.customerMobile || '').trim().replace(/\D/g, '');

    if (!name || phone.length !== 10) {
      if (onDone) onDone();
      return;
    }

    // Check if phone already exists in loaded customers list
    const exists = (this.customers || []).some(c => {
      const cPhone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '')).trim().replace(/\D/g, '');
      return cPhone === phone;
    });

    if (exists) {
      if (onDone) onDone();
      return;
    }

    const now = new Date().toISOString();
    const payload = {
      Customer_Id: '',
      Customer_Code: '',
      Customer_Name: name.toUpperCase(),
      Phone_No: phone,
      Is_Active: 'A',
      Created_By: this.currentCashierCode,
      Created_On: now,
      Updated_By: this.currentCashierCode,
      Updated_On: now
    };

    this.customerService.createCustomer(payload).subscribe({
      next: (res: any) => {
        const createdCode = res?.data?.Customer_Code || res?.Customer_Code || ('CUST_' + Date.now());
        const createdCust = {
          Customer_Code: createdCode,
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Is_Active: 'A'
        };
        this.customers = [createdCust, ...this.customers];
        this.toastService.show('success', `Customer '${name}' saved to Customer Master.`);
        this.safeDetectChanges();
        if (onDone) onDone();
      },
      error: (err: any) => {
        console.warn('Customer auto-create in master error (proceeding)', err);
        const tempCust = {
          Customer_Code: 'CUST_' + Date.now(),
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Is_Active: 'A'
        };
        this.customers = [tempCust, ...this.customers];
        if (onDone) onDone();
      }
    });
  }

  onCustomerBlur(): void {
    setTimeout(() => {
      this.showCustomerDropdown = false;
      this.safeDetectChanges();
    }, 250);
  }

  onCustomerKeyDown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;

    // When dropdown is NOT open:
    if (!this.showCustomerDropdown) {
      if (event.key === 'ArrowDown' || event.key === 'Down') {
        event.preventDefault();
        this.searchCustomersOnEnter();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        const q = (this.customerSearchQuery || '').trim();
        if (q) {
          const exact = (this.customers || []).find(c => {
            const name = String(this.getVal(c, 'Customer_Name', '') || '').trim().toLowerCase();
            const phone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '') || '').trim();
            return name === q.toLowerCase() || phone === q;
          });
          if (exact) {
            this.selectCustomer(exact);
          } else {
            this.quickAddCustomerFromDropdown();
          }
        } else {
          this.searchCustomersOnEnter();
        }
        return;
      }
      return;
    }

    // When dropdown IS open:
    const totalItems = this.filteredCustomers.length + (this.shouldShowAddCustomerOption ? 1 : 0);

    if (event.key === 'ArrowDown' || event.key === 'Down') {
      event.preventDefault();
      event.stopPropagation();
      if (totalItems > 0) {
        this.highlightedCustomerIndex = (this.highlightedCustomerIndex + 1) % totalItems;
        this.scrollToHighlightedCustomer();
        this.safeDetectChanges();
      }
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'Up') {
      event.preventDefault();
      event.stopPropagation();
      if (totalItems > 0) {
        this.highlightedCustomerIndex = (this.highlightedCustomerIndex - 1 + totalItems) % totalItems;
        this.scrollToHighlightedCustomer();
        this.safeDetectChanges();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();

      // If user highlighted the "Add to Master" option (at index = filteredCustomers.length)
      if (this.shouldShowAddCustomerOption && this.highlightedCustomerIndex === this.filteredCustomers.length) {
        this.quickAddCustomerFromDropdown();
        return;
      }

      // If a customer from the filtered list is highlighted
      if (this.highlightedCustomerIndex >= 0 && this.highlightedCustomerIndex < this.filteredCustomers.length) {
        this.selectCustomer(this.filteredCustomers[this.highlightedCustomerIndex]);
        return;
      }

      // If filteredCustomers is empty and Add to Master is available
      if (this.filteredCustomers.length === 0 && this.shouldShowAddCustomerOption) {
        this.quickAddCustomerFromDropdown();
        return;
      }

      if (this.filteredCustomers && this.filteredCustomers.length === 1) {
        this.selectCustomer(this.filteredCustomers[0]);
        return;
      }

      const q = (this.customerSearchQuery || '').trim();
      if (q) {
        this.quickAddCustomerFromDropdown();
      } else {
        this.showCustomerDropdown = false;
        this.safeDetectChanges();
        this.focusRemarksInput();
      }
      return;
    }

    if (event.key === 'Escape' || event.key === 'Tab') {
      this.showCustomerDropdown = false;
      this.safeDetectChanges();
    }
  }

  scrollToHighlightedCustomer(): void {
    setTimeout(() => {
      const el = document.getElementById('custItem_' + this.highlightedCustomerIndex);
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 20);
  }

  selectCustomer(cust: any): void {
    const name = this.getVal(cust, 'Customer_Name', '');
    const phone = this.getVal(cust, 'Phone_No', '') || this.getVal(cust, 'Mobile_No', '');
    this.customerName = name;
    this.customerMobile = phone;
    this.deliveryAddress = this.getVal(cust, 'Address', '') || this.deliveryAddress;
    this.customerSearchQuery = phone ? `${name} - ${phone}` : name;
    this.customerSearchSubject$.next({ query: '' });
    this.showCustomerDropdown = false;
    this.highlightedCustomerIndex = -1;
    this.safeDetectChanges();
    this.focusRemarksInput();
  }

  getCustomerInitial(cust: any): string {
    const name = String(this.getVal(cust, 'Customer_Name', 'C') || 'C').trim();
    return (name.charAt(0) || 'C').toUpperCase();
  }

  toggleQuickAddCustomer(): void {
    this.openAddCustomerModal();
  }

  // ── Add New Customer Modal Handlers ─────────────────────────────────────────
  openAddCustomerModal(initialName: string = '', initialPhone: string = ''): void {
    this.newCustomerName = initialName;
    this.newCustomerPhone = initialPhone;
    this.newCustomerAddress = '';
    this.newCustomerGstin = '';
    this.isSavingNewCustomer = false;
    this.customerSearchSubject$.next({ query: '' });
    this.showAddCustomerModal = true;
    this.showCustomerDropdown = false;
    this.safeDetectChanges();
    setTimeout(() => {
      if (initialPhone && !initialName) {
        this.newCustPhoneInput?.nativeElement?.focus();
        this.newCustPhoneInput?.nativeElement?.select();
      } else {
        this.newCustNameInput?.nativeElement?.focus();
        this.newCustNameInput?.nativeElement?.select();
      }
    }, 120);
  }

  quickAddCustomerFromDropdown(): void {
    const raw = (this.customerSearchQuery || '').trim();
    if (!raw) {
      this.openAddCustomerModal();
      return;
    }
    const isDigits = /^\d+$/.test(raw.replace(/[\s\-+]/g, ''));
    if (isDigits) {
      const digits = raw.replace(/\D/g, '').substring(0, 10);
      this.openAddCustomerModal('', digits);
    } else {
      this.openAddCustomerModal(raw.toUpperCase(), '');
    }
  }

  closeAddCustomerModal(): void {
    this.showAddCustomerModal = false;
    this.isSavingNewCustomer = false;
    this.safeDetectChanges();
  }

  onCustNameEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.newCustomerName || !this.newCustomerName.trim()) {
      this.showPreOrderToast('error', 'Please enter Customer Name.');
      this.newCustNameInput?.nativeElement?.focus();
      return;
    }
    setTimeout(() => {
      this.newCustPhoneInput?.nativeElement?.focus();
      this.newCustPhoneInput?.nativeElement?.select();
    }, 50);
  }

  onCustPhoneEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const phone = (this.newCustomerPhone || '').trim().replace(/\D/g, '');
    if (!phone) {
      this.showPreOrderToast('error', 'Please enter 10-digit Mobile Number.');
      this.newCustPhoneInput?.nativeElement?.focus();
      return;
    }
    if (phone.length !== 10) {
      this.showPreOrderToast('error', `Mobile number must be exactly 10 digits (${phone.length}/10 entered).`);
      this.newCustPhoneInput?.nativeElement?.focus();
      return;
    }
    if (!this.newCustomerName || !this.newCustomerName.trim()) {
      setTimeout(() => {
        this.newCustNameInput?.nativeElement?.focus();
        this.newCustNameInput?.nativeElement?.select();
      }, 50);
      return;
    }
    setTimeout(() => {
      this.newCustAddressInput?.nativeElement?.focus();
    }, 50);
  }

  onCustAddressEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    setTimeout(() => {
      this.newCustGstinInput?.nativeElement?.focus();
      this.newCustGstinInput?.nativeElement?.select();
    }, 50);
  }

  onCustGstinEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.saveNewCustomerFromModal();
  }

  onNewCustPhoneInput(event: any): void {
    const input = event.target;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    input.value = val;
    this.newCustomerPhone = val;
  }

  saveNewCustomerFromModal(): void {
    const name = (this.newCustomerName || '').trim();
    const phone = (this.newCustomerPhone || '').trim().replace(/\D/g, '');

    if (!name) {
      this.showPreOrderToast('error', 'Please enter Customer Name.');
      this.newCustNameInput?.nativeElement?.focus();
      return;
    }

    if (!phone) {
      this.showPreOrderToast('error', 'Please enter 10-digit Mobile Number.');
      this.newCustPhoneInput?.nativeElement?.focus();
      return;
    }

    if (phone.length !== 10) {
      this.showPreOrderToast('error', `Mobile number must be exactly 10 digits (currently ${phone.length} digits entered).`);
      this.newCustPhoneInput?.nativeElement?.focus();
      return;
    }

    // Check if phone already exists in loaded customers list
    const existing = (this.customers || []).find(c => {
      const cPhone = String(this.getVal(c, 'Phone_No', '') || this.getVal(c, 'Mobile_No', '')).trim().replace(/\D/g, '');
      return cPhone === phone;
    });

    if (existing) {
      this.selectCustomer(existing);
      this.showPreOrderToast('success', `Existing customer '${this.getVal(existing, 'Customer_Name')}' selected.`);
      this.closeAddCustomerModal();
      return;
    }

    this.isSavingNewCustomer = true;
    const now = new Date().toISOString();
    const payload = {
      Customer_Id: '',
      Customer_Code: '',
      Customer_Name: name.toUpperCase(),
      Phone_No: phone,
      Address: (this.newCustomerAddress || '').trim(),
      GSTIN_No: (this.newCustomerGstin || '').trim().toUpperCase(),
      Is_Active: 'A',
      Created_By: this.currentCashierCode,
      Created_On: now,
      Updated_By: this.currentCashierCode,
      Updated_On: now
    };

    this.customerService.createCustomer(payload).pipe(
      finalize(() => {
        this.isSavingNewCustomer = false;
        this.safeDetectChanges();
      })
    ).subscribe({
      next: (res: any) => {
        const createdCode = res?.data?.Customer_Code || res?.Customer_Code || ('CUST_' + Date.now());
        const createdCust = {
          Customer_Code: createdCode,
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Address: payload.Address,
          GSTIN_No: payload.GSTIN_No,
          Is_Active: 'A'
        };
        this.customers = [createdCust, ...this.customers];
        this.selectCustomer(createdCust);
        this.showPreOrderToast('success', `Customer '${payload.Customer_Name}' added and selected.`);
        this.closeAddCustomerModal();
      },
      error: (err: any) => {
        console.error('Customer create error:', err);
        // Fallback local selection so cashier order is never blocked
        const tempCust = {
          Customer_Code: 'CUST_' + Date.now(),
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Is_Active: 'A'
        };
        this.customers = [tempCust, ...this.customers];
        this.selectCustomer(tempCust);
        this.showPreOrderToast('warning', `Saved locally as '${payload.Customer_Name}'.`);
        this.closeAddCustomerModal();
      }
    });
  }

  // ── Line Items Management ──────────────────────────────────────────────────

  removeRow(index: number): void {
    this.items.splice(index, 1);
    this.recalculateTotals();
  }

  // ── Helper Getters for Fast Entry Bar ──────────────────────────────────────
  isItemKg(item: any): boolean {
    return isItemKgUom(item);
  }

  isOpenPriceItem(item: any): boolean {
    if (!item) return false;
    const val = (this.getVal(item, 'Is_Open_Price') || this.getVal(item, 'is_open_price') || '').toString().trim().toUpperCase();
    return val === 'Y';
  }

  get fastEntryTaxPercentage(): number {
    if (!this.fastSelectedItem) return 0;
    let rawGst = this.getVal(this.fastSelectedItem, 'GST_Percentage') ?? 
                 this.getVal(this.fastSelectedItem, 'GST_Name') ?? 
                 this.getVal(this.fastSelectedItem, 'Tax_Percentage') ?? 
                 this.getVal(this.fastSelectedItem, 'GST_Percent') ?? 
                 this.getVal(this.fastSelectedItem, 'Tax_Percent') ?? 
                 this.getVal(this.fastSelectedItem, 'GST') ?? 0;
    if (typeof rawGst === 'string') rawGst = rawGst.replace('%', '').trim();
    const gst = parseFloat(rawGst);
    return !isNaN(gst) && gst >= 0 ? gst : 0;
  }

  get fastEntryAmount(): number {
    if (!this.fastSelectedItem) return 0;
    const qty = Number(this.fastEntryQty) || 0;
    const rate = this.isOpenPriceItem(this.fastSelectedItem) 
      ? (Number(this.fastEntryRate) || 0) 
      : Number(this.fastEntryRate ?? this.getVal(this.fastSelectedItem, 'Selling_Price') ?? 0);
    const gst = this.fastEntryTaxPercentage;
    const base = qty * rate;
    const tax = (base * gst) / 100;
    return parseFloat((base + tax).toFixed(2));
  }

  // ── Fast Entry Bar Focus Helpers ───────────────────────────────────────────
  focusFastBarcode(): void {
    setTimeout(() => this.fastBarcodeInput?.nativeElement.focus(), 60);
  }

  focusFastSearch(): void {
    setTimeout(() => this.fastItemSearchInput?.nativeElement.focus(), 60);
  }

  focusFastNote(): void {
    setTimeout(() => this.fastNoteInput?.nativeElement.focus(), 60);
  }

  focusFastQty(): void {
    setTimeout(() => {
      this.fastQtyInput?.nativeElement.focus();
      this.fastQtyInput?.nativeElement.select();
    }, 60);
  }

  focusFastPrice(): void {
    setTimeout(() => {
      this.fastPriceInput?.nativeElement.focus();
      this.fastPriceInput?.nativeElement.select();
    }, 60);
  }

  // ── 1. Barcode / Shortcode Fast Input ─────────────────────────────────────
  onFastBarcodeInput(): void {
    const q = (this.fastBarcodeQuery || '').trim().toLowerCase();
    if (!q) {
      this.fastBarcodeResults = [];
      this.fastBarcodeDropdownOpen = false;
      this.fastSelectedBarcodeIndex = -1;
      return;
    }
    // EXACT MATCH ONLY: Entering "1" or "6" matches only product with that exact code/barcode
    const exactMatches = (this.products || []).filter(p => {
      const bar = String(this.getVal(p, 'Barcode', '')).trim().toLowerCase();
      const code = String(this.getVal(p, 'Product_Code', '')).trim().toLowerCase();
      const short = String(this.getVal(p, 'Short_Name', '')).trim().toLowerCase();
      return bar === q || code === q || short === q;
    });
    this.fastBarcodeResults = exactMatches;
    this.fastBarcodeDropdownOpen = this.fastBarcodeResults.length > 0;
    this.fastSelectedBarcodeIndex = this.fastBarcodeResults.length > 0 ? 0 : -1;
    this.safeDetectChanges();
  }

  onFastBarcodeKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (this.fastBarcodeResults.length > 0) {
        this.fastSelectedBarcodeIndex = (this.fastSelectedBarcodeIndex + 1) % this.fastBarcodeResults.length;
        this.scrollToFastBarcodeItem();
        this.safeDetectChanges();
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.fastBarcodeResults.length > 0) {
        this.fastSelectedBarcodeIndex = (this.fastSelectedBarcodeIndex - 1 + this.fastBarcodeResults.length) % this.fastBarcodeResults.length;
        this.scrollToFastBarcodeItem();
        this.safeDetectChanges();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const q = (this.fastBarcodeQuery || '').trim().toLowerCase();
      if (!q) {
        this.focusFastSearch();
        return;
      }
      // Exact match check first
      const exactMatch = (this.products || []).find(p => {
        const bar = (this.getVal(p, 'Barcode', '')).toLowerCase();
        const code = (this.getVal(p, 'Product_Code', '')).toLowerCase();
        return bar === q || code === q;
      });
      if (exactMatch) {
        this.selectFastBarcodeItem(exactMatch);
        return;
      }
      if (this.fastSelectedBarcodeIndex >= 0 && this.fastSelectedBarcodeIndex < this.fastBarcodeResults.length) {
        this.selectFastBarcodeItem(this.fastBarcodeResults[this.fastSelectedBarcodeIndex]);
      } else if (this.fastBarcodeResults.length > 0) {
        this.selectFastBarcodeItem(this.fastBarcodeResults[0]);
      } else {
        this.focusFastSearch();
      }
      return;
    }
    if (event.key === 'Escape') {
      this.fastBarcodeDropdownOpen = false;
      this.safeDetectChanges();
    }
  }

  selectFastBarcodeItem(item: any): void {
    this.justClosedKgModal = false;
    this.fastEntryKgPrompted = false;
    this.fastSelectedItem = item;
    this.fastBarcodeQuery = this.getVal(item, 'Barcode') || this.getVal(item, 'Product_Code') || '';
    this.fastSearchQuery = this.getVal(item, 'Product_Name', '');
    this.fastBarcodeDropdownOpen = false;
    this.fastSearchDropdownOpen = false;

    if (this.isOpenPriceItem(item)) {
      this.fastEntryRate = null;
    } else {
      this.fastEntryRate = Number(this.getVal(item, 'Selling_Price') || this.getVal(item, 'MRP_Price') || 0);
    }
    this.safeDetectChanges();
    if (this.isItemKg(item)) {
      this.openKgWeightModalForFastEntry();
      return;
    }
    this.focusFastNote();
  }

  // ── 2. Product Name Autocomplete Search ────────────────────────────────────
  onFastSearchInput(): void {
    const q = (this.fastSearchQuery || '').trim().toLowerCase();
    if (!q) {
      this.fastSearchResults = [];
      this.fastSearchDropdownOpen = false;
      this.fastSelectedSearchIndex = -1;
      return;
    }
    this.fastSearchResults = (this.products || []).filter(p => {
      const name = (this.getVal(p, 'Product_Name', '')).toLowerCase();
      const short = (this.getVal(p, 'Short_Name', '')).toLowerCase();
      const code = (this.getVal(p, 'Product_Code', '')).toLowerCase();
      return name.includes(q) || short.includes(q) || code.includes(q);
    }).slice(0, 10);
    this.fastSearchDropdownOpen = this.fastSearchResults.length > 0;
    this.fastSelectedSearchIndex = this.fastSearchResults.length > 0 ? 0 : -1;
    this.safeDetectChanges();
  }

  onFastSearchKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (this.fastSearchResults.length > 0) {
        this.fastSelectedSearchIndex = (this.fastSelectedSearchIndex + 1) % this.fastSearchResults.length;
        this.scrollToFastSearchItem();
        this.safeDetectChanges();
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.fastSearchResults.length > 0) {
        this.fastSelectedSearchIndex = (this.fastSelectedSearchIndex - 1 + this.fastSearchResults.length) % this.fastSearchResults.length;
        this.scrollToFastSearchItem();
        this.safeDetectChanges();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.fastSelectedSearchIndex >= 0 && this.fastSelectedSearchIndex < this.fastSearchResults.length) {
        this.selectFastSearchItem(this.fastSearchResults[this.fastSelectedSearchIndex]);
      } else if (this.fastSearchResults.length > 0) {
        this.selectFastSearchItem(this.fastSearchResults[0]);
      } else if (this.fastSelectedItem) {
        this.focusFastNote();
      }
      return;
    }
    if (event.key === 'Escape') {
      this.fastSearchDropdownOpen = false;
      this.safeDetectChanges();
    }
  }

  selectFastSearchItem(item: any): void {
    this.justClosedKgModal = false;
    this.fastEntryKgPrompted = false;
    this.fastSelectedItem = item;
    this.fastSearchQuery = this.getVal(item, 'Product_Name', '');
    this.fastBarcodeQuery = this.getVal(item, 'Barcode') || this.getVal(item, 'Product_Code') || '';
    this.fastSearchDropdownOpen = false;
    this.fastBarcodeDropdownOpen = false;

    if (this.isOpenPriceItem(item)) {
      this.fastEntryRate = null;
    } else {
      this.fastEntryRate = Number(this.getVal(item, 'Selling_Price') || this.getVal(item, 'MRP_Price') || 0);
    }
    this.safeDetectChanges();
    if (this.isItemKg(item)) {
      this.openKgWeightModalForFastEntry();
      return;
    }
    this.focusFastNote();
  }

  scrollToFastBarcodeItem(): void {
    setTimeout(() => {
      const el = document.getElementById('fastBarcodeItem_' + this.fastSelectedBarcodeIndex);
      if (el) el.scrollIntoView({ block: 'nearest' });
    }, 10);
  }

  scrollToFastSearchItem(): void {
    setTimeout(() => {
      const el = document.getElementById('fastSearchItem_' + this.fastSelectedSearchIndex);
      if (el) el.scrollIntoView({ block: 'nearest' });
    }, 10);
  }

  // ── 3. Sequential Keydown Navigation ───────────────────────────────────────
  private justClosedKgModal = false;
  private fastEntryKgPrompted = false;

  onFastNoteKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (this.showKgWeightModal) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (this.fastSelectedItem && this.isItemKg(this.fastSelectedItem)) {
        this.openKgWeightModalForFastEntry();
        return;
      }
      this.focusFastQty();
    }
  }

  onFastQtyFocus(): void {
    if (this.justClosedKgModal || this.showKgWeightModal) {
      return;
    }
    if (this.fastSelectedItem && this.isItemKg(this.fastSelectedItem)) {
      this.openKgWeightModalForFastEntry();
    }
  }

  /** Classic maari: Qty box click / focus panna value select -> type panna replace aagum */
  selectQtyText(event: any): void {
    if (this.fastSelectedItem && this.isItemKg(this.fastSelectedItem)) return;
    const el = event?.target as HTMLInputElement | null;
    if (el) setTimeout(() => { try { el.select(); } catch { } }, 0);
  }

  /** Qty kaali-aa vittaa 1 */
  onFastQtyBlur(): void {
    if (this.fastEntryQty === '' || this.fastEntryQty === null || this.fastEntryQty === undefined) {
      this.fastEntryQty = 1;
    }
  }

  /** Order Charges / Advance card: Down arrow -> adutha field, Up arrow -> munnaadi field */
  onCardArrowNav(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== 'INPUT') return;
    const card = event.currentTarget as HTMLElement | null;
    if (!card) return;
    const inputs = Array.from(card.querySelectorAll<HTMLInputElement>('input'))
      .filter(i => i.type !== 'hidden' && i.type !== 'checkbox' && i.type !== 'radio'
        && !i.disabled && !i.readOnly && i.offsetParent !== null);
    const idx = inputs.indexOf(target as HTMLInputElement);
    if (idx < 0) return;
    const next = event.key === 'ArrowDown' ? inputs[idx + 1] : inputs[idx - 1];
    if (!next) return;
    event.preventDefault();      // number field value maaraadhu
    event.stopPropagation();
    next.focus();
    setTimeout(() => { try { next.select(); } catch { } }, 0);
  }

  onFastQtyKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (this.showKgWeightModal) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.fastSelectedItem) {
        this.focusFastSearch();
        return;
      }
      if (this.isItemKg(this.fastSelectedItem) && !this.fastEntryKgPrompted && !this.showKgWeightModal) {
        this.openKgWeightModalForFastEntry();
        return;
      }
      if (this.isOpenPriceItem(this.fastSelectedItem)) {
        this.focusFastPrice();
      } else {
        this.commitFastEntry();
      }
    }
  }

  onFastPriceKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitFastEntry();
    }
  }

  // ── 4. Commit Fast Entry to Table Grid ─────────────────────────────────────
  commitFastEntry(): void {
    if (!this.fastSelectedItem) {
      this.showPreOrderToast('error', 'Please select a product first.');
      this.focusFastSearch();
      return;
    }

    if (this.isItemKg(this.fastSelectedItem) && !this.fastEntryKgPrompted && !this.showKgWeightModal) {
      this.openKgWeightModalForFastEntry();
      return;
    }

    // Qty kaali-aa irundhaa 1 (Classic maari)
    if (this.fastEntryQty === '' || this.fastEntryQty === null || this.fastEntryQty === undefined) {
      this.fastEntryQty = 1;
    }
    const qty = Number(this.fastEntryQty) || 0;
    if (qty <= 0) {
      this.showPreOrderToast('error', 'Please enter a valid quantity (minimum 1).');
      this.focusFastQty();
      return;
    }

    const isOpen = this.isOpenPriceItem(this.fastSelectedItem);
    const enteredPrice = isOpen 
      ? Number(this.fastEntryRate) 
      : Number(this.fastEntryRate ?? this.getVal(this.fastSelectedItem, 'Selling_Price') ?? 0);

    if (isOpen && (isNaN(enteredPrice) || enteredPrice <= 0)) {
      this.showPreOrderToast('error', 'Please enter a valid price for Open Price item.');
      this.focusFastPrice();
      return;
    }

    const rate = Math.max(0, enteredPrice);
    const gstPct = this.fastEntryTaxPercentage;
    const note = (this.fastEntryNote || '').trim();
    const prodCode = this.getVal(this.fastSelectedItem, 'Product_Code', '');

    // Same product + same rate + same note -> merge quantity!
    const existingIndex = this.items.findIndex(it => 
      it.Product_Code === prodCode && 
      Number(it.Rate) === Number(rate) &&
      (it.Item_Notes || '').trim() === note
    );

    if (existingIndex !== -1) {
      const existing = this.items[existingIndex];
      existing.Qty = parseFloat((Number(existing.Qty) + qty).toFixed(3));
      this.recalculateRow(existing);
    } else {
      // Remove any dummy row without product code
      this.items = this.items.filter(it => !!it.Product_Code);

      const amount = parseFloat((qty * rate).toFixed(2));
      const taxAmt = parseFloat(((amount * gstPct) / 100).toFixed(2));
      const netAmt = parseFloat((amount + taxAmt).toFixed(2));

      const newRow: PreOrderFormItem = {
        tempId: 'row_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        Product_Code: prodCode,
        Product_Name: this.getVal(this.fastSelectedItem, 'Product_Name', ''),
        Category_Code: this.getVal(this.fastSelectedItem, 'Category_Code', ''),
        Variant_Code: this.getVal(this.fastSelectedItem, 'Variant_Code', ''),
        Variant_Name: this.getVal(this.fastSelectedItem, 'Variant_Name', ''),
        UOM: this.getVal(this.fastSelectedItem, 'UOM_Name') || this.getVal(this.fastSelectedItem, 'UOM') || 'NOS',
        UOM_Code: this.getVal(this.fastSelectedItem, 'UOM_Code', ''),
        Decimal_Places: Number(this.getVal(this.fastSelectedItem, 'Decimal_Places') || 0) || undefined,
        Qty: qty,
        Rate: rate,
        Amount: amount,
        Tax_Percentage: gstPct,
        Tax_Amount: taxAmt,
        Discount_Amount: 0,
        Net_Amount: netAmt,
        Item_Notes: note,
        Message_Text: note
      };
      this.items.push(newRow);
      this.recalculateTotals();
    }

    this.resetFastEntry();
    this.focusFastBarcode();
  }

  resetFastEntry(): void {
    this.fastSelectedItem = null;
    this.fastEntryKgPrompted = false;
    this.fastBarcodeQuery = '';
    this.fastSearchQuery = '';
    this.fastEntryNote = '';
    this.fastEntryQty = 1;
    this.fastEntryRate = null;
    this.fastBarcodeResults = [];
    this.fastSearchResults = [];
    this.fastBarcodeDropdownOpen = false;
    this.fastSearchDropdownOpen = false;
    this.fastSelectedBarcodeIndex = -1;
    this.fastSelectedSearchIndex = -1;
    this.safeDetectChanges();
  }

  // ── 5. Row Quantity Up / Down Helpers ─────────────────────────────────────
  updateRowQty(item: PreOrderFormItem, delta: number): void {
    if (!item) return;
    const current = Number(item.Qty) || 1;
    const isKg = this.isItemKg(item);
    const step = isKg ? 0.100 : 1;
    const minVal = isKg ? 0.050 : 1;
    if (delta < 0 && current <= minVal) {
      item.Qty = minVal;
      this.recalculateRow(item);
      return;
    }
    item.Qty = isKg 
      ? parseFloat((current + (delta > 0 ? step : -step)).toFixed(3)) 
      : Math.max(1, Math.round(current + delta));
    this.recalculateRow(item);
  }

  onRowQtyInputChange(item: PreOrderFormItem, event: any): void {
    if (!item) return;
    const rawVal = event?.target?.value;
    if (rawVal === '' || rawVal === null || rawVal === undefined) return;
    const isKg = this.isItemKg(item);
    if (!isKg && String(rawVal).includes('.')) {
      const sanitized = Math.max(1, parseInt(rawVal, 10) || 1);
      item.Qty = sanitized;
      if (event?.target) event.target.value = String(sanitized);
    } else {
      const parsed = parseFloat(rawVal);
      item.Qty = !isNaN(parsed) && parsed > 0 ? parsed : (isKg ? 0.1 : 1);
    }
    this.recalculateRow(item);
  }

  // ── 6. KG / Grams Weight Modal Methods (Shared Component) ──────────────────
  openKgWeightModalForFastEntry(): void {
    if (!this.fastSelectedItem) {
      this.toastService.show('error', 'Please select a product first.');
      this.focusFastSearch();
      return;
    }
    this.fastEntryKgPrompted = true;
    this.kgModalTarget = 'FAST_ENTRY';
    this.kgModalProduct = this.fastSelectedItem;
    this.kgModalItem = null;
    this.kgModalInitialQty = Number(this.fastEntryQty) || 0;
    this.showKgWeightModal = true;
    document.body.classList.add('kg-modal-open');
    this.safeDetectChanges();
  }

  openKgWeightModalForRow(item: PreOrderFormItem): void {
    this.kgModalTarget = 'ROW';
    this.kgModalProduct = item;
    this.kgModalItem = item;
    this.kgModalInitialQty = Number(item.Qty) || 0;
    this.showKgWeightModal = true;
    document.body.classList.add('kg-modal-open');
    this.safeDetectChanges();
  }

  onTableRowNoteEnter(item: PreOrderFormItem, event?: Event | any): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    if (this.isItemKg(item)) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      setTimeout(() => {
        this.openKgWeightModalForRow(item);
      }, 50);
    }
  }

  closeKgWeightModal(fromUserDismiss: boolean = false): void {
    const wasFast = this.kgModalTarget === 'FAST_ENTRY';
    this.showKgWeightModal = false;
    document.body.classList.remove('kg-modal-open');
    this.kgModalProduct = null;
    this.kgModalItem = null;
    this.kgModalInitialQty = 0;
    this.justClosedKgModal = true;
    setTimeout(() => { this.justClosedKgModal = false; }, 400);
    this.safeDetectChanges();
    if (fromUserDismiss && wasFast) {
      this.focusFastQty();
    }
  }

  onKgModalConfirmed(finalQtyKg: number): void {
    if (this.kgModalTarget === 'FAST_ENTRY') {
      this.fastEntryQty = finalQtyKg;
      this.closeKgWeightModal(false);
      if (this.isOpenPriceItem(this.fastSelectedItem)) {
        this.focusFastPrice();
      } else {
        this.commitFastEntry();
      }
    } else if (this.kgModalTarget === 'ROW' && this.kgModalItem) {
      this.kgModalItem.Qty = finalQtyKg;
      this.recalculateRow(this.kgModalItem);
      this.closeKgWeightModal(false);
    }
  }

  recalculateRow(item: PreOrderFormItem): void {
    const qty = Math.max(0, Number(item.Qty) || 0);
    const rate = Math.max(0, Number(item.Rate) || 0);
    const gstPct = Math.max(0, Number(item.Tax_Percentage) || 0);

    const amount = parseFloat((qty * rate).toFixed(2));
    const taxAmt = parseFloat(((amount * gstPct) / 100).toFixed(2));
    const netAmt = parseFloat((amount + taxAmt).toFixed(2));

    item.Amount = amount;
    item.Tax_Amount = taxAmt;
    item.Net_Amount = netAmt;

    this.recalculateTotals();
  }

  // ── Totals & Summary Calculation ──────────────────────────────────────────
  get totalQuantity(): number {
    return this.items.reduce((sum, it) => sum + (Number(it.Qty) || 0), 0);
  }

  get subTotal(): number {
    return this.items.reduce((sum, it) => sum + (Number(it.Amount) || 0), 0);
  }

  get totalTax(): number {
    return this.items.reduce((sum, it) => sum + (Number(it.Tax_Amount) || 0), 0);
  }

  // ── Dynamic Charges Calculation ──────────────────────────────────────────
  setDiscountType(type: 'AMT' | 'PCT'): void {
    this.discountType = type;
    this.recalcDiscount();
  }

  onDiscountValueChange(): void {
    this.recalcDiscount();
  }

  // ── Keyboard Flow & Focus Management for Charges ───────────────────────────
  autoSelectInput(event: Event): void {
    const target = event?.target as HTMLInputElement;
    if (target && typeof target.select === 'function') {
      setTimeout(() => {
        try {
          target.select();
        } catch (e) {}
      }, 0);
    }
  }

  onDiscountEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    if (this.deliveryType === 'PICKUP' && this.serviceChargeInput?.nativeElement) {
      this.serviceChargeInput.nativeElement.focus();
      this.serviceChargeInput.nativeElement.select();
    } else if (this.deliveryType === 'HOME_DELIVERY' && this.deliveryChargeInput?.nativeElement) {
      this.deliveryChargeInput.nativeElement.focus();
      this.deliveryChargeInput.nativeElement.select();
    } else if (this.additionalChargesInput?.nativeElement) {
      this.additionalChargesInput.nativeElement.focus();
      this.additionalChargesInput.nativeElement.select();
    }
  }

  onServiceChargeEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    if (this.additionalChargesInput?.nativeElement) {
      this.additionalChargesInput.nativeElement.focus();
      this.additionalChargesInput.nativeElement.select();
    }
  }

  onDeliveryChargeEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    if (this.additionalChargesInput?.nativeElement) {
      this.additionalChargesInput.nativeElement.focus();
      this.additionalChargesInput.nativeElement.select();
    }
  }

  onAddChargesEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    if (this.deliveryType === 'HOME_DELIVERY' && this.deliveryAddressInput?.nativeElement) {
      this.deliveryAddressInput.nativeElement.focus();
      this.deliveryAddressInput.nativeElement.select();
    } else if (this.afterDaysInput?.nativeElement) {
      this.afterDaysInput.nativeElement.focus();
      this.afterDaysInput.nativeElement.select();
    }
  }

  onDeliveryAddressEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    if (this.afterDaysInput?.nativeElement) {
      this.afterDaysInput.nativeElement.focus();
      this.afterDaysInput.nativeElement.select();
    }
  }

  onAfterDaysEnter(event: Event): void {
    if (event instanceof KeyboardEvent && this.checkAltEnterBookPrint(event)) return;
    event.preventDefault();
    this.isDateTimePickerOpen = true;
    this.safeDetectChanges();
  }

  recalcDiscount(): void {
    const sub = this.subTotal;
    const val = Math.max(0, Number(this.discountValue) || 0);
    if (this.discountType === 'PCT') {
      const pct = Math.min(100, val);
      this.discountPercent = pct;
      this.discountAmount = parseFloat(((sub * pct) / 100).toFixed(2));
    } else {
      this.discountAmount = val;
      this.discountPercent = sub > 0 ? parseFloat(((val / sub) * 100).toFixed(2)) : 0;
    }
  }

  setAddChargeType(type: 'AMT' | 'PCT'): void {
    this.addChargeType = type;
    this.recalcAddCharge();
  }

  onAddChargeValueChange(): void {
    this.recalcAddCharge();
  }

  recalcAddCharge(): void {
    const sub = this.subTotal;
    const val = Math.max(0, Number(this.addChargeValue) || 0);
    if (this.addChargeType === 'PCT') {
      this.additionalCharges = parseFloat(((sub * val) / 100).toFixed(2));
    } else {
      this.additionalCharges = val;
    }
  }

  closeAddCharge(): void {
    if (this.additionalCharges > 0 || this.addChargeValue > 0) {
      this.addChargeValue = 0;
      this.additionalCharges = 0;
      this.additionalChargesNote = '';
      this.onAddChargeValueChange();
    }
    this.showAddChargeField = false;
    this.showAddChargeNote = false;
  }

  setServiceChargeType(type: 'AMT' | 'PCT'): void {
    this.serviceChargeType = type;
    this.recalcServiceCharge();
  }

  onServiceChargeValueChange(): void {
    this.recalcServiceCharge();
  }

  recalcServiceCharge(): void {
    const sub = this.subTotal;
    const val = Math.max(0, Number(this.serviceChargeValue) || 0);
    if (this.serviceChargeType === 'PCT') {
      this.serviceCharge = parseFloat(((sub * val) / 100).toFixed(2));
    } else {
      this.serviceCharge = val;
    }
  }

  setDeliveryChargeType(type: 'AMT' | 'PCT'): void {
    this.deliveryChargeType = type;
    this.recalcDeliveryCharge();
  }

  onDeliveryChargeValueChange(): void {
    this.recalcDeliveryCharge();
  }

  recalcDeliveryCharge(): void {
    const sub = this.subTotal;
    const val = Math.max(0, Number(this.deliveryChargeValue) || 0);
    if (this.deliveryChargeType === 'PCT') {
      this.deliveryCharge = parseFloat(((sub * val) / 100).toFixed(2));
    } else {
      this.deliveryCharge = val;
    }
  }

  setDeliveryType(type: 'PICKUP' | 'HOME_DELIVERY'): void {
    this.deliveryType = type;
    if (type === 'PICKUP') {
      this.deliveryCharge = 0;
      this.deliveryChargeValue = 0;
      this.deliveryChargeNote = '';
      this.showDeliveryChargeNote = false;
    } else {
      this.serviceCharge = 0;
      this.serviceChargeValue = 0;
      this.serviceChargeNote = '';
      this.showServiceChargeNote = false;
    }
    this.recalculateTotals();
  }

  recalcAllCharges(): void {
    this.recalcDiscount();
    this.recalcAddCharge();
    if (this.deliveryType === 'PICKUP') {
      this.recalcServiceCharge();
      this.deliveryCharge = 0;
    } else {
      this.recalcDeliveryCharge();
      this.serviceCharge = 0;
    }
  }

  get grandTotal(): number {
    const charges = (Number(this.additionalCharges) || 0) + (Number(this.serviceCharge) || 0) + (Number(this.deliveryCharge) || 0);
    const raw = (this.subTotal + this.totalTax + charges) - (Number(this.discountAmount) || 0);
    return Math.max(0, parseFloat(raw.toFixed(2)));
  }

  get balanceAmount(): number {
    const bal = this.grandTotal - (Number(this.advanceAmount) || 0);
    return Math.max(0, parseFloat(bal.toFixed(2)));
  }

  recalculateTotals(): void {
    this.recalcAllCharges();
    this.safeDetectChanges();
  }

  // ── Save Pre-Order ────────────────────────────────────────────────────────
  savePreOrder(): void {
    // 1. Validation - Customer Name & Mobile
    let custName = (this.customerName || '').trim();
    let custMobile = (this.customerMobile || '').trim().replace(/\D/g, '');

    // Fallback if typed into customerSearchQuery without picking dropdown
    if (!custName && this.customerSearchQuery && this.customerSearchQuery.trim()) {
      const parts = this.customerSearchQuery.split('-');
      if (parts.length >= 2) {
        custName = parts[0].trim();
        custMobile = parts.slice(1).join('-').replace(/\D/g, '').trim();
      } else {
        custName = this.customerSearchQuery.trim();
      }
      this.customerName = custName;
      this.customerMobile = custMobile;
    }

    if (!custName) {
      this.showPreOrderToast('error', 'Please enter or select Customer Name.');
      this.focusCustomerInput();
      return;
    }

    if (!custMobile || custMobile.length !== 10) {
      this.showPreOrderToast('error', custMobile ? `Customer Mobile Number must be exactly 10 digits (currently ${custMobile.length} digits entered).` : 'Please enter 10-digit Customer Mobile Number.');
      this.focusCustomerInput();
      return;
    }

    // 2. Validation - Products / Items in Order
    const validItems = (this.items || []).filter(it => it.Product_Code && it.Product_Name && Number(it.Qty) > 0);
    if (validItems.length === 0) {
      this.showPreOrderToast('error', 'Please add at least one product to the order.');
      this.focusBarcodeFastInput();
      return;
    }

    // 3. Validation - Advance Amount: minimum >= 1 required
    const adv = Number(this.advanceAmount) || 0;
    if (adv < 1) {
      this.showPreOrderToast('error', 'Please enter Advance Amount');
      const firstTender = document.getElementById('inlineAdvanceTender_0') as HTMLInputElement;
      if (firstTender) {
        firstTender.focus();
        firstTender.select();
      }
      return;
    }

    if (adv > this.grandTotal) {
      this.showPreOrderToast('error', `Advance amount (₹${adv.toFixed(2)}) cannot be greater than Total Order Amount (₹${this.grandTotal.toFixed(2)}).`);
      return;
    }

    // 4. Validation - Delivery Address for Home Delivery
    if (this.deliveryType === 'HOME_DELIVERY' && (!this.deliveryAddress || !this.deliveryAddress.trim())) {
      this.showPreOrderToast('error', 'Please enter Delivery Address for Home Delivery.');
      if (this.deliveryAddressInput?.nativeElement) {
        this.deliveryAddressInput.nativeElement.focus();
        this.deliveryAddressInput.nativeElement.select();
      }
      return;
    }

    // 5. Validation - Delivery Date
    if (!this.deliveryDate) {
      this.showPreOrderToast('error', 'Please select Delivery Date.');
      this.isDateTimePickerOpen = true;
      return;
    }
    const now = new Date();
    const todayIso = this.formatDateIso(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
    if (this.deliveryDate < todayIso) {
      this.showPreOrderToast('error', 'Delivery date cannot be in the past.');
      this.isDateTimePickerOpen = true;
      return;
    }

    // Ensure customer is stored in Customer Master if new
    this.saveCustomerToMasterIfNeeded();

    const advTenders: PreOrderTenderLine[] = [];
    if (adv > 0) {
      const activeWithAmt = (this.activeTenders || []).filter(t => (Number(t.amount) || 0) > 0);
      if (activeWithAmt.length > 0) {
        for (const t of activeWithAmt) {
          advTenders.push({
            Payment_Mode: (t.name || 'CASH').toUpperCase(),
            Amount: parseFloat((Number(t.amount) || 0).toFixed(2)),
            Reference_No: undefined
          });
        }
      } else {
        advTenders.push({
          Payment_Mode: (this.advancePaymentMode || 'CASH').toUpperCase(),
          Amount: parseFloat(adv.toFixed(2)),
          Reference_No: undefined
        });
      }
    }

    const payload: SavePreOrderPayload = {
      Branch_Code: this.branchCode,
      Till_Code: this.tillCode || undefined,
      Shift_Code: this.shiftCode || undefined,
      Cashier_Code: this.currentCashierCode,
      Customer_Name: custName,
      Customer_Mobile: custMobile,
      Delivery_Address: this.deliveryAddress ? this.deliveryAddress.trim() : undefined,
      Delivery_Date: this.deliveryDate,
      Delivery_Time: this.deliveryTime || undefined,
      Delivery_Type: this.deliveryType,
      Sub_Total: this.subTotal,
      Discount_Percentage: Number(this.discountPercent) || 0,
      Discount_Amount: Number(this.discountAmount) || 0,
      Discount_Note: (this.discountNote || '').trim() || undefined,
      Add_Charge: Number(this.additionalCharges) || 0,
      Add_Charge_Note: (this.additionalChargesNote || '').trim() || undefined,
      Service_Charge: Number(this.serviceCharge) || 0,
      Service_Charge_Note: (this.serviceChargeNote || '').trim() || undefined,
      Delivery_Charge: Number(this.deliveryCharge) || 0,
      Delivery_Charge_Note: (this.deliveryChargeNote || '').trim() || undefined,
      Tax_Amount: this.totalTax,
      Round_Off: 0,
      Net_Amount: this.grandTotal,
      Advance_Amount: adv,
      Advance_Payment_Mode: this.advancePaymentMode || 'CASH',
      Advance_Payment_Ref: undefined,
      Adv_Tenders: advTenders,
      Remarks: this.remarks ? this.remarks.trim() : undefined,
      Created_By: this.currentCashierCode,
      Items: validItems.map(it => ({
        Product_Code: it.Product_Code,
        Product_Name: it.Product_Name,
        Category_Code: it.Category_Code,
        Variant_Code: it.Variant_Code,
        Variant_Name: it.Variant_Name,
        UOM: it.UOM || 'NOS',
        Qty: Number(it.Qty),
        Rate: Number(it.Rate),
        Amount: Number(it.Amount),
        Tax_Percentage: Number(it.Tax_Percentage),
        Tax_Amount: Number(it.Tax_Amount),
        Discount_Amount: Number(it.Discount_Amount) || 0,
        Net_Amount: Number(it.Net_Amount),
        Item_Notes: it.Item_Notes ? it.Item_Notes.trim() : undefined,
        Message_Text: it.Message_Text ? it.Message_Text.trim() : undefined,
        Customization_Json: undefined
      }))
    };

    this.isSavingOrder = true;
    this.safeDetectChanges();
    this.preOrderService.savePreOrder(payload).subscribe({
      next: (res: any) => {
        this.isSavingOrder = false;
        if (res && res.status) {
          const bookedNo = this.getVal(res?.data, 'PreOrder_No') || res?.data?.PreOrder_No || 'Pre-Order';
          const rawId = this.getVal(res?.data, 'PreOrder_Id') || res?.data?.PreOrder_Id || res?.data?.id;
          const bookedId = Number(rawId);
          this.showPreOrderToast('success', `Pre-Order ${bookedNo} booked successfully!`);
          if (bookedId && !isNaN(bookedId)) {
            this.openReceiptModalById(bookedId, true);
          } else {
            this.resetBookingForm();
            this.switchTab('LIST');
          }
        } else {
          this.showPreOrderToast('error', res?.message || 'Failed to book pre-order.');
          this.safeDetectChanges();
        }
      },
      error: (err: any) => {
        this.isSavingOrder = false;
        this.showPreOrderToast('error', err?.error?.message || err?.message || 'Server error booking pre-order.');
        this.safeDetectChanges();
      }
    });
  }

  resetBookingForm(): void {
    this.customerName = '';
    this.customerMobile = '';
    this.deliveryAddress = '';
    this.customerSearchQuery = '';
    this.isQuickAddCustomer = false;
    this.initDefaultDates();
    this.deliveryType = 'PICKUP';
    this.remarks = '';
    this.discountType = 'AMT';
    this.discountValue = 0;
    this.discountPercent = 0;
    this.discountAmount = 0;
    this.discountNote = '';
    this.showDiscountNote = false;

    this.addChargeType = 'AMT';
    this.addChargeValue = 0;
    this.additionalCharges = 0;
    this.additionalChargesNote = '';
    this.showAddChargeNote = false;
    this.showAddChargeField = false;

    this.serviceChargeType = 'AMT';
    this.serviceChargeValue = 0;
    this.serviceCharge = 0;
    this.serviceChargeNote = '';
    this.showServiceChargeNote = false;

    this.deliveryChargeType = 'AMT';
    this.deliveryChargeValue = 0;
    this.deliveryCharge = 0;
    this.deliveryChargeNote = '';
    this.showDeliveryChargeNote = false;
    this.advanceAmount = 0;
    this.advancePaymentMode = 'CASH';
    this.advancePaymentRef = '';
    if (this.activeTenders && this.activeTenders.length) {
      this.activeTenders.forEach(t => t.amount = 0);
    }
    this.items = [];
    this.resetFastEntry();
    this.recalculateTotals();
    this.updateNextOrderNoPreview();
    if (this.remarksTextarea?.nativeElement) {
      this.remarksTextarea.nativeElement.style.height = '31px';
      this.remarksTextarea.nativeElement.style.overflowY = 'hidden';
    }
    this.safeDetectChanges();
    if (this.activeTab === 'BOOKING') {
      this.focusCustomerInput();
    }
  }

  autoExpandRemarks(event?: any): void {
    const el = event?.target || this.remarksTextarea?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    const scrollH = el.scrollHeight;
    const newHeight = Math.min(Math.max(scrollH, 31), 120);
    el.style.height = newHeight + 'px';
    el.style.overflowY = scrollH > 120 ? 'auto' : 'hidden';
  }

  onRemarksKeydown(event: KeyboardEvent): void {
    if (this.checkAltEnterBookPrint(event)) return;
    if (this.checkCtrlEnterAdvancePay(event)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.focusBarcodeFastInput();
    }
  }

  // ── Pre-Order List & Filtering ─────────────────────────────────────────────
  loadOrdersList(): void {
    this.isLoadingList = true;
    this.safeDetectChanges();

    this.preOrderService.getPreOrderList(
      this.branchCode,
      '',
      '',
      'ALL',
      this.listSearchQuery
    ).subscribe({
      next: (res: any) => {
        this.isLoadingList = false;
        const raw = res?.data || [];
        this.orderList = Array.isArray(raw) ? raw : [];
        this.applyListFilter();
        this.updateNextOrderNoPreview();
        this.safeDetectChanges();
      },
      error: () => {
        this.isLoadingList = false;
        this.orderList = [];
        this.filteredOrderList = [];
        this.updateNextOrderNoPreview();
        this.safeDetectChanges();
        this.toastService.show('error', 'Failed to load pre-orders list.');
      }
    });
  }

  setStatusFilter(status: string): void {
    this.selectedStatusFilter = status;
    this.applyListFilter();
    this.safeDetectChanges();
  }

  onListDateFilterChange(): void {
    this.applyListFilter();
    this.safeDetectChanges();
  }

  clearListDateFilter(): void {
    this.listFromDate = '';
    this.listToDate = '';
    this.applyListFilter();
    this.safeDetectChanges();
  }

  onListSearchInput(): void {
    this.applyListFilter();
  }

  applyListFilter(): void {
    let list = [...(this.orderList || [])];

    if (this.selectedStatusFilter === 'PENDING') {
      list = list.filter(o => {
        const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
        return st !== 'DELIVERED' && st !== 'CANCELLED';
      });
    } else if (this.selectedStatusFilter === 'TODAY_DELIVERY') {
      const today = this.formatDateIso(new Date());
      list = list.filter(o => {
        const badge = (this.getVal(o, 'Display_Badge') || '').toUpperCase();
        const dDate = this.getVal(o, 'Delivery_Date') || '';
        const dDateStr = this.normalizeDateIso(dDate);
        const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
        return (badge === 'DUE_TODAY' || dDateStr === today) && st !== 'DELIVERED' && st !== 'CANCELLED';
      });
    } else if (this.selectedStatusFilter === 'COMPLETED') {
      list = list.filter(o => {
        const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
        return st === 'DELIVERED' || st === 'COMPLETED';
      });
    } else if (this.selectedStatusFilter === 'CANCELLED') {
      list = list.filter(o => {
        const st = (this.getVal(o, 'Order_Status') || '').toUpperCase();
        return st === 'CANCELLED';
      });
    }

    // Optional date range filter if user selected dates on COMPLETED or CANCELLED
    if (this.selectedStatusFilter === 'COMPLETED' || this.selectedStatusFilter === 'CANCELLED') {
      if (this.listFromDate) {
        list = list.filter(o => {
          const dDate = this.getVal(o, 'Delivery_Date') || this.getVal(o, 'Booking_Date') || '';
          const dDateStr = this.normalizeDateIso(dDate);
          return !dDateStr || dDateStr >= this.listFromDate;
        });
      }
      if (this.listToDate) {
        list = list.filter(o => {
          const dDate = this.getVal(o, 'Delivery_Date') || this.getVal(o, 'Booking_Date') || '';
          const dDateStr = this.normalizeDateIso(dDate);
          return !dDateStr || dDateStr <= this.listToDate;
        });
      }
    }

    const q = (this.listSearchQuery || '').trim().toLowerCase();
    if (q) {
      list = list.filter(o => {
        const no = (o.PreOrder_No || '').toLowerCase();
        const name = (o.Customer_Name || '').toLowerCase();
        const mob = (o.Customer_Mobile || '').toLowerCase();
        const bill = (o.Bill_No || '').toLowerCase();
        return no.includes(q) || name.includes(q) || mob.includes(q) || bill.includes(q);
      });
    }

    this.filteredOrderList = list;
  }

  // ── Settle & Deliver Order ────────────────────────────────────────────────
  openSettleModal(order: PreOrderListItem): void {
    this.selectedOrderForSettle = order;
    const due = Number(order.Balance_Amount) || 0;

    // Initialize settleTenders from activeTenders
    if (this.activeTenders && this.activeTenders.length > 0) {
      this.settleTenders = this.activeTenders.map(t => ({
        code: t.code,
        name: t.name,
        amount: 0,
        order: t.order
      }));
    } else {
      this.settleTenders = [
        { code: 'T00001', name: 'CASH', amount: 0, order: 1 },
        { code: 'T00002', name: 'UPI', amount: 0, order: 2 },
        { code: 'T00003', name: 'CARD', amount: 0, order: 3 }
      ];
    }

    // Pre-fill primary tender (CASH) with the full remaining balance
    if (this.settleTenders.length > 0) {
      this.settleTenders[0].amount = due;
    }

    this.settleBalancePaidAmount = due;
    this.settlePaymentMode = this.settleTenders[0]?.name || 'CASH';
    this.settlePaymentRef = '';
    this.settleWithPrint = false;
    this.showSettleModal = true;
    this.safeDetectChanges();

    setTimeout(() => {
      this.focusSettleTenderInput(0);
    }, 100);
  }

  closeSettleModal(): void {
    this.showSettleModal = false;
    this.selectedOrderForSettle = null;
    this.isSettlingOrder = false;
    this.safeDetectChanges();
  }

  get settleTenderTotal(): number {
    return this.settleTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  }

  get settleBalanceDue(): number {
    if (!this.selectedOrderForSettle) return 0;
    const due = Number(this.selectedOrderForSettle.Balance_Amount) || 0;
    const rem = due - this.settleTenderTotal;
    return rem > 0 ? rem : 0;
  }

  selectSingleSettleTenderMode(tender: any): void {
    if (!this.selectedOrderForSettle) return;
    const due = Number(this.selectedOrderForSettle.Balance_Amount) || 0;
    this.settleTenders.forEach(t => {
      if (t === tender) {
        t.amount = due;
      } else {
        t.amount = 0;
      }
    });
    this.safeDetectChanges();
    const idx = this.settleTenders.indexOf(tender);
    if (idx >= 0) {
      this.focusSettleTenderInput(idx);
    }
  }

  onSettlePaymentAmountChange(): void {
    this.safeDetectChanges();
  }

  onSettleTenderKeyDown(idx: number, event: KeyboardEvent): void {
    if (event.key === 'F4') {
      event.preventDefault();
      event.stopPropagation();
      this.confirmSettleOrder(false);
      return;
    }
    if (event.key === 'F5') {
      event.preventDefault();
      event.stopPropagation();
      this.confirmSettleOrder(true);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeSettleModal();
      return;
    }

    const isCtrlEnter = (event.ctrlKey || event.metaKey) && (event.key === 'Enter' || event.keyCode === 13);
    if (isCtrlEnter) {
      event.preventDefault();
      event.stopPropagation();
      this.confirmSettleOrder(true);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      const nextIdx = (idx + 1) % this.settleTenders.length;
      this.focusSettleTenderInput(nextIdx);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const prevIdx = (idx - 1 + this.settleTenders.length) % this.settleTenders.length;
      this.focusSettleTenderInput(prevIdx);
      return;
    }

    const isEnter = event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13;
    if (isEnter) {
      event.preventDefault();
      event.stopPropagation();
      if (idx >= this.settleTenders.length - 1) {
        // Last tender Enter: trigger Save & Print
        this.confirmSettleOrder(true);
      } else {
        // Carry shortfall forward if needed
        const nextIdx = idx + 1;
        const due = Number(this.selectedOrderForSettle?.Balance_Amount) || 0;
        const currentPaid = this.settleTenderTotal;
        if (due > currentPaid) {
          const shortfall = parseFloat((due - currentPaid).toFixed(2));
          this.settleTenders[nextIdx].amount = parseFloat(((Number(this.settleTenders[nextIdx].amount) || 0) + shortfall).toFixed(2));
        }
        this.safeDetectChanges();
        this.focusSettleTenderInput(nextIdx);
      }
    }
  }

  focusSettleTenderInput(idx: number): void {
    setTimeout(() => {
      const input = document.getElementById('settleTenderInput_' + idx) as HTMLInputElement;
      if (input) {
        input.focus();
        input.select();
      }
    }, 40);
  }

  confirmSettleOrder(shouldPrint: boolean = false): void {
    if (!this.selectedOrderForSettle) return;
    this.settleWithPrint = shouldPrint;

    const due = Number(this.selectedOrderForSettle.Balance_Amount) || 0;
    const paid = this.settleTenderTotal;

    if (due > 0 && paid < (due - 0.05)) {
      this.toastService.show('error', `Entered amount (₹${paid.toFixed(2)}) is less than balance due (₹${due.toFixed(2)}).`);
      return;
    }

    // Determine payment mode & breakdown
    const activeWithAmount = this.settleTenders.filter(t => (Number(t.amount) || 0) > 0);
    let resolvedMode = 'CASH';

    const balTenders: PreOrderTenderLine[] = (this.settleTenders || [])
      .filter(t => (Number(t.amount) || 0) > 0)
      .map(t => ({
        Payment_Mode: (t.name || 'CASH').toUpperCase(),
        Amount: parseFloat((Number(t.amount) || 0).toFixed(2)),
        Reference_No: undefined
      }));

    if (activeWithAmount.length === 1) {
      resolvedMode = activeWithAmount[0].name.toUpperCase();
    } else if (activeWithAmount.length > 1) {
      resolvedMode = 'SPLIT';
    } else if (due <= 0) {
      resolvedMode = 'ADVANCE';
    }

    const payload: SettlePreOrderPayload = {
      PreOrder_Id: this.selectedOrderForSettle.PreOrder_Id,
      Balance_Paid_Amount: paid,
      Balance_Payment_Mode: resolvedMode,
      Balance_Payment_Ref: undefined,
      Bal_Tenders: balTenders,
      Cashier_Code: this.currentCashierCode,
      Till_Code: this.tillCode || undefined,
      Shift_Code: this.shiftCode || undefined
    };

    const settledOrder = this.selectedOrderForSettle;
    this.isSettlingOrder = true;
    this.safeDetectChanges();
    this.preOrderService.settlePreOrder(payload).subscribe({
      next: (res: any) => {
        if (res && res.status) {
          const billNo = res?.data?.Bill_No || '';
          const modeMsg = resolvedMode === 'SPLIT' ? 'SPLIT payment' : resolvedMode;
          this.toastService.show('success', `Pre-Order settled via ${modeMsg}! Official Bill: ${billNo}`);
          this.closeSettleModal();
          this.loadOrdersList();

          if (shouldPrint) {
            this.printSettledPreOrderBill(
              settledOrder.PreOrder_Id,
              res?.data || {},
              paid,
              resolvedMode,
              () => {
                this.isSettlingOrder = false;
                this.safeDetectChanges();
                this.orderSettled.emit({ ...res?.data, printReceipt: true });
              }
            );
          } else {
            this.isSettlingOrder = false;
            this.safeDetectChanges();
            this.orderSettled.emit({ ...res?.data, printReceipt: false });
          }
        } else {
          this.isSettlingOrder = false;
          this.toastService.show('error', res?.message || 'Settlement failed.');
          this.safeDetectChanges();
        }
      },
      error: (err: any) => {
        this.isSettlingOrder = false;
        this.toastService.show('error', err?.error?.message || 'Server error during settlement.');
        this.safeDetectChanges();
      }
    });
  }

  // ── Update Status (e.g. Mark READY) ───────────────────────────────────────
  markAsReady(order: PreOrderListItem): void {
    const payload: UpdatePreOrderStatusPayload = {
      PreOrder_Id: order.PreOrder_Id,
      New_Status: 'READY',
      Updated_By: this.currentCashierCode
    };
    this.preOrderService.updateStatus(payload).subscribe({
      next: (res: any) => {
        if (res && res.status) {
          this.toastService.show('success', `Pre-Order ${order.PreOrder_No} marked as READY.`);
          order.Order_Status = 'READY';
          this.cdr.detectChanges();
        } else {
          this.toastService.show('error', res?.message || 'Could not update status.');
        }
      },
      error: (err: any) => {
        this.toastService.show('error', err?.error?.message || 'Server error.');
      }
    });
  }

  // ── Cancel Order ──────────────────────────────────────────────────────────
  openCancelModal(order: PreOrderListItem): void {
    this.selectedOrderForCancel = order;
    this.cancellationReason = '';
    this.cancellationRefundAmount = 0; // Strictly 0 (Non-refundable advance policy)
    this.showCancelModal = true;
  }

  closeCancelModal(): void {
    this.showCancelModal = false;
    this.selectedOrderForCancel = null;
  }

  confirmCancelOrder(): void {
    if (!this.selectedOrderForCancel) return;

    const rawReason = (this.cancellationReason || '').trim();
    const reason = rawReason.length > 0 ? rawReason : null;

    const payload: CancelPreOrderPayload = {
      PreOrder_Id: this.selectedOrderForCancel.PreOrder_Id,
      Cancellation_Reason: reason,
      Refund_Amount: 0, // Non-refundable advance
      Cancelled_By: this.currentCashierCode
    };

    this.isCancellingOrder = true;
    this.preOrderService.cancelPreOrder(payload).subscribe({
      next: (res: any) => {
        this.isCancellingOrder = false;
        if (res && res.status) {
          this.toastService.show('success', `Pre-Order ${this.selectedOrderForCancel?.PreOrder_No} cancelled.`);
          this.closeCancelModal();
          this.loadOrdersList();
        } else {
          this.toastService.show('error', res?.message || 'Cancellation failed.');
        }
      },
      error: (err: any) => {
        this.isCancellingOrder = false;
        this.toastService.show('error', err?.error?.message || 'Server error during cancellation.');
      }
    });
  }

  // ── View Order Details / Advance Receipt Modal ────────────────────────────
  openReceiptModalById(preOrderId: number, isNewBooking: boolean = false): void {
    if (!preOrderId || isNaN(preOrderId)) {
      this.showPreOrderToast('error', 'Invalid Pre-Order ID.');
      return;
    }
    this.isJustBookedOrder = isNewBooking;
    this.isLoadingDetail = true;
    this.showDetailModal = true;
    this.selectedOrderDetail = null;
    this.safeDetectChanges();

    this.preOrderService.getPreOrderById(preOrderId).subscribe({
      next: (res: any) => {
        this.isLoadingDetail = false;
        if (res && res.status && res.data) {
          this.selectedOrderDetail = {
            header:  res?.data?.header  || {},
            items:   res?.data?.items   || [],
            tenders: res?.data?.tenders || []
          };
          this.safeDetectChanges();
        } else {
          this.showPreOrderToast('error', res?.message || 'Could not load receipt details.');
          this.showDetailModal = false;
          if (isNewBooking) {
            this.resetBookingForm();
            this.switchTab('LIST');
          }
        }
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.isLoadingDetail = false;
        this.showPreOrderToast('error', err?.error?.message || err?.message || 'Server error loading receipt details.');
        this.showDetailModal = false;
        if (isNewBooking) {
          this.resetBookingForm();
          this.switchTab('LIST');
        }
        this.safeDetectChanges();
      }
    });
  }

  viewOrderDetails(order: any): void {
    const rawId = this.getVal(order, 'PreOrder_Id') || order?.PreOrder_Id || order?.preOrder_Id || order?.id;
    const pId = Number(rawId);
    if (pId && !isNaN(pId)) {
      this.openReceiptModalById(pId, false);
    } else {
      this.showPreOrderToast('warning', 'Could not find Pre-Order ID.');
    }
  }

  closeDetailModal(): void {
    this.showDetailModal = false;
    this.selectedOrderDetail = null;
    if (this.isJustBookedOrder) {
      this.isJustBookedOrder = false;
      this.resetBookingForm();
      this.switchTab('LIST');
      this.loadOrdersList();
    }
    this.safeDetectChanges();
  }

  printTicket(): void {
    this.printAdvanceReceipt();
  }

  private loadActiveReceiptLayout(): void {
    const bCode = (
      this.branchCode
      || localStorage.getItem('Branch_Code')
      || localStorage.getItem('selectedBranchCode')
      || localStorage.getItem('branchCode')
      || 'B00001'
    ).trim();

    this.printStudioService.getDefaultTemplate(bCode, 'Sale bill').pipe(
      catchError(() => of(null))
    ).subscribe((layout: any) => {
      if (layout && layout.header) {
        this.activeReceiptLayout = layout;
        this.lastReceiptLayoutTs = localStorage.getItem('Active_Receipt_Layout_TS');
        try {
          localStorage.setItem('Active_Receipt_Layout_' + bCode, JSON.stringify(layout));
        } catch {}
        this.safeDetectChanges();
      }
    });
  }

  private resolvePreOrderReceiptLayout$(branch: string) {
    const savedTs = typeof localStorage !== 'undefined' ? localStorage.getItem('Active_Receipt_Layout_TS') : null;
    if (this.activeReceiptLayout && this.activeReceiptLayout.header && (!savedTs || savedTs === this.lastReceiptLayoutTs)) {
      return of(this.activeReceiptLayout);
    }
    return this.printStudioService.getDefaultTemplate(branch, 'Sale bill').pipe(
      map((layout: any) => {
        if (layout && layout.header) {
          this.activeReceiptLayout = layout;
          this.lastReceiptLayoutTs = savedTs;
          try {
            localStorage.setItem('Active_Receipt_Layout_' + branch, JSON.stringify(layout));
          } catch {}
          return layout;
        }
        return this.getCachedReceiptLayoutSync(branch);
      }),
      catchError(() => of(this.getCachedReceiptLayoutSync(branch)))
    );
  }

  private resolvePreOrderBranchAndTill(): { branch: string; till: string } {
    const storedTill = (localStorage.getItem('Till_Code') || localStorage.getItem('till_code') || localStorage.getItem('selected_till_code') || '').trim();
    let till = (this.tillCode || '').trim();
    if (!till || till.toUpperCase() === 'DEFAULT' || till.toUpperCase() === 'C0000') {
      till = (storedTill && storedTill.toUpperCase() !== 'DEFAULT' && storedTill.toUpperCase() !== 'C0000') ? storedTill : 'C00001';
    }
    const branch = (
      this.branchCode
      || localStorage.getItem('Branch_Code')
      || localStorage.getItem('selectedBranchCode')
      || localStorage.getItem('branchCode')
      || 'B00001'
    ).trim();
    return { branch, till };
  }

  private normalizeCounterPrinterConfig(rawSetting: any, till: string, layout: any) {
    if (!rawSetting) {
      throw new Error(`Printer is not configured for counter "${till}". Please configure it in Print Studio.`);
    }

    const iface = String(this.getVal(rawSetting, 'Printer_Interface', 'Printer Driver') || 'Printer Driver').trim();
    let ifaceDetailStr = this.getVal(rawSetting, 'Interface_Detail', '');
    let pName = String(this.getVal(rawSetting, 'Printer_Name', '') || this.getVal(rawSetting, 'Printer_Device', '') || '').trim();
    let ipAddress = String(this.getVal(rawSetting, 'IP_Address', '') || '').trim();
    let portNumber = Number(this.getVal(rawSetting, 'Port_Number', this.getVal(rawSetting, 'Port', 9100))) || 9100;
    let status = String(this.getVal(rawSetting, 'Status', 'A') || 'A').trim();
    let parsedDetail: any = null;

    if (ifaceDetailStr) {
      try {
        parsedDetail = typeof ifaceDetailStr === 'string' ? JSON.parse(ifaceDetailStr) : ifaceDetailStr;
        if (parsedDetail?.Printer_Driver && !pName) pName = String(parsedDetail.Printer_Driver).trim();
        if (parsedDetail?.IP_Address && !ipAddress) ipAddress = String(parsedDetail.IP_Address).trim();
        if (parsedDetail?.Port_Number) portNumber = Number(parsedDetail.Port_Number) || 9100;
        if (parsedDetail?.Status) status = String(parsedDetail.Status).trim();
      } catch {}
    }

    if (status === 'D' || status === 'Inactive' || status === '0') {
      throw new Error(`Printer for counter "${till}" is deactivated in Print Studio.`);
    }

    const ifaceLower = iface.toLowerCase();
    const hasValidTarget =
      ((ifaceLower === 'printer driver' || ifaceLower === 'driver') && !!pName && pName.toLowerCase() !== 'none' && pName.toLowerCase() !== 'null') ||
      ((ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') && !!ipAddress) ||
      (ifaceLower === 'bluetooth' && !!(this.getVal(rawSetting, 'Bluetooth_Name') || this.getVal(rawSetting, 'Bluetooth_Address') || parsedDetail?.Bluetooth_Name || parsedDetail?.Bluetooth_Address));

    if (!hasValidTarget) {
      throw new Error(`Printer is not configured for counter "${till}". Please assign a printer in Print Studio.`);
    }

    if ((ifaceLower === 'printer driver' || ifaceLower === 'driver') && pName && (!ifaceDetailStr || ifaceDetailStr === '{}')) {
      ifaceDetailStr = JSON.stringify({ Printer_Driver: pName });
    } else if ((ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') && ipAddress && (!ifaceDetailStr || ifaceDetailStr === '{}')) {
      ifaceDetailStr = JSON.stringify({ IP_Address: ipAddress, Port_Number: portNumber });
    }

    const rawPrinterWidth = this.getVal(rawSetting, 'Printer_Width', '');
    const resolvedCounterSize = extractCounterPaperSize({
      Printer_Width: rawPrinterWidth,
      Interface_Detail: ifaceDetailStr,
      Paper_Width: this.getVal(rawSetting, 'Paper_Width', '')
    }) || layout?.paperSize || '80mm-48';
    const effectiveLayout = layout ? { ...layout, paperSize: resolvedCounterSize } : layout;

    const normalizedSetting = {
      ...rawSetting,
      layoutConfig: effectiveLayout,
      Printer_Name: pName,
      Printer_Interface: iface,
      Interface_Detail: ifaceDetailStr,
      IP_Address: ipAddress,
      Port_Number: portNumber,
      Printer_Width: rawPrinterWidth || resolvedCounterSize,
      Paper_Width: resolvedCounterSize,
      No_Of_Print: Number(this.getVal(rawSetting, 'No_Of_Print', 1)) || 1
    };

    return { normalizedSetting, effectiveLayout };
  }

  private resolveHardwareCutOptions(printerSetting: any): { autoCut: boolean; feedLinesBeforeCut: number; endCommand: string } {
    let autoCutVal: any = this.getVal(printerSetting, 'Auto_Cut', undefined);
    if (autoCutVal === undefined && printerSetting?.Interface_Detail) {
      try {
        const parsed = typeof printerSetting.Interface_Detail === 'string'
          ? JSON.parse(printerSetting.Interface_Detail)
          : printerSetting.Interface_Detail;
        if (parsed && parsed.Auto_Cut !== undefined) autoCutVal = parsed.Auto_Cut;
        else if (parsed && parsed.Auto_Cut_Paper !== undefined) autoCutVal = parsed.Auto_Cut_Paper;
      } catch {}
    }
    const isAutoCutOff = autoCutVal === 0 || autoCutVal === false || autoCutVal === '0' || autoCutVal === 'false';
    const rawEndFeed = this.getVal(printerSetting, 'End_Feed_Length', '2');
    const feedLines = Number(rawEndFeed) >= 0 && String(rawEndFeed).trim() !== '' ? Number(rawEndFeed) : 2;
    const endCmd = String(this.getVal(printerSetting, 'End_Command', '') || '').trim();
    return { autoCut: !isAutoCutOff, feedLinesBeforeCut: feedLines, endCommand: endCmd };
  }

  private buildPreOrderBranchProfile(layout: any, branch: string): any {
    const storedBranch = this.getStoredBranchProfile();
    return {
      branchData: storedBranch,
      restaurantName: String(storedBranch?.Branch_Name || layout?.header?.storeName || this.storeName || '').trim(),
      addressLine1: String(storedBranch?.Address || layout?.header?.address || this.storeAddress || '').trim(),
      phone: String(storedBranch?.Phone_No || layout?.header?.phoneNumbers || this.storePhone || '').trim(),
      mobile: String(storedBranch?.Mobile_No || '').trim(),
      gstin: String(storedBranch?.GST_UIN || layout?.header?.gstin || this.storeGstin || '').trim(),
      headerText: String(storedBranch?.Header || layout?.header?.tagline || this.storeTagline || '').trim(),
      footerText: String(storedBranch?.Footer || layout?.footer?.thankYouMessage || '*** THANK YOU - VISIT AGAIN ***').trim(),
      logoUrl: this.getResolvedLogoUrl(layout, branch)
    };
  }

  printSettledPreOrderBill(
    preOrderId: number,
    settledData: any,
    balancePaidNow: number,
    paymentMode: string,
    onDone?: () => void
  ): void {
    const { branch, till } = this.resolvePreOrderBranchAndTill();
    forkJoin({
      detailRes: this.preOrderService.getPreOrderById(preOrderId).pipe(catchError(() => of(null))),
      printerRes: this.receiptPrinterSettingService.getAllPrintReceipt(branch, till),
      layout: this.resolvePreOrderReceiptLayout$(branch)
    }).pipe(
      switchMap(({ detailRes, printerRes, layout }) => {
        const rawSetting = printerRes && printerRes.data && (Array.isArray(printerRes.data) ? printerRes.data[0] : printerRes.data);
        const { normalizedSetting, effectiveLayout } = this.normalizeCounterPrinterConfig(rawSetting, till, layout);

        const header = detailRes?.data?.header || settledData || {};
        const items = detailRes?.data?.items || settledData?.items || [];
        const mergedHeader = { ...header, ...settledData };

        const receiptParams = this.buildSettledPreOrderBillParams(
          mergedHeader,
          items,
          branch,
          till,
          normalizedSetting,
          effectiveLayout,
          balancePaidNow,
          paymentMode
        );

        return this.dualPrintEngineService.printDocument({
          type: 'SALE',
          params: receiptParams,
          config: normalizedSetting,
          layoutConfig: effectiveLayout
        });
      })
    ).subscribe({
      next: () => {
        this.toastService.show('success', 'Pre-Order bill printed successfully.');
        if (onDone) onDone();
      },
      error: (err: any) => {
        console.error('[PREORDER] Settled bill print failed:', err);
        this.showPreOrderToast('warning', err?.message || `Settled, but failed to print on counter "${till}".`);
        if (onDone) onDone();
      }
    });
  }

  printAdvanceReceipt(): void {
    if (!this.selectedOrderDetail) return;
    this.isPrintingReceipt = true;
    this.safeDetectChanges();

    const { branch, till } = this.resolvePreOrderBranchAndTill();

    forkJoin({
      printerRes: this.receiptPrinterSettingService.getAllPrintReceipt(branch, till),
      layout: this.resolvePreOrderReceiptLayout$(branch)
    }).pipe(
      switchMap(({ printerRes, layout }) => {
        const rawSetting = printerRes && printerRes.data && (Array.isArray(printerRes.data) ? printerRes.data[0] : printerRes.data);
        const { normalizedSetting, effectiveLayout } = this.normalizeCounterPrinterConfig(rawSetting, till, layout);

        const h = this.selectedOrderDetail!.header || {};
        const items = this.selectedOrderDetail!.items || [];
        const isDeliveredBill = String(this.getVal(h, 'Order_Status', '')).toUpperCase() === 'DELIVERED'
          && !!String(this.getVal(h, 'Bill_No', '')).trim();

        const receiptParams = isDeliveredBill
          ? this.buildSettledPreOrderBillParams(h, items, branch, till, normalizedSetting, effectiveLayout)
          : this.buildPreOrderReceiptParams(h, items, branch, normalizedSetting, effectiveLayout);

        return this.dualPrintEngineService.printDocument({
          type: isDeliveredBill ? 'SALE' : 'PRE_ORDER_ADVANCE',
          params: receiptParams,
          config: normalizedSetting,
          layoutConfig: effectiveLayout
        });
      })
    ).subscribe({
      next: () => {
        this.isPrintingReceipt = false;
        this.safeDetectChanges();
        this.showPreOrderToast('success', 'Receipt printed successfully.');
      },
      error: (err: any) => {
        console.error('[PREORDER] Counter printer dispatch failed:', err);
        this.isPrintingReceipt = false;
        this.safeDetectChanges();
        this.showPreOrderToast('warning', err?.message || `Failed to print on counter "${till}" printer.`);
      }
    });
  }

  private buildSettledPreOrderBillParams(
    h: any,
    items: any[],
    branch: string,
    till: string,
    printerSetting?: any,
    layout?: any,
    balancePaidNow?: number,
    paymentModeOverride?: string
  ): PrintReceiptParams {
    const cutOpts = this.resolveHardwareCutOptions(printerSetting);
    const billNo = String(this.getVal(h, 'Bill_No', '') || this.getVal(h, 'PreOrder_No', '-'));
    const billDate = String(this.getVal(h, 'Bill_Date', '') || this.getVal(h, 'Delivered_On', '') || new Date().toISOString());
    const netAmount = Number(this.getVal(h, 'Net_Amount', 0)) || 0;
    const advanceAmt = Number(this.getVal(h, 'Advance_Amount', 0)) || 0;
    const paidAmount = balancePaidNow !== undefined
      ? (advanceAmt + balancePaidNow)
      : (Number(this.getVal(h, 'Paid_Amount', netAmount)) || netAmount);
    const counterName = resolveCounterDisplayName(localStorage.getItem('Till_Name') || till);
    const deliveryType = this.getVal(h, 'Delivery_Type', 'PICKUP') === 'HOME_DELIVERY' ? 'Home Delivery' : 'Pre-Order';

    return {
      slipKind: 'SALE',
      branchCode: branch,
      orderNo: billNo,
      dateStr: billDate,
      cashierName: this.currentCashierCode || 'Admin',
      waiterName: '',
      tableName: '',
      tillCode: counterName,
      tillName: counterName,
      tillCodeActual: till,
      orderType: deliveryType,
      customer: String(this.getVal(h, 'Customer_Name', 'Walk-in Customer')),
      customerPhone: String(this.getVal(h, 'Customer_Mobile', '') || this.getVal(h, 'Mobile_No', '') || ''),
      cart: (items || []).map((it: any) => {
        const rawQty = this.cleanQty(this.getVal(it, 'Qty', 1));
        const qtyNum = Number(rawQty) || 1;
        const rate = Number(this.getVal(it, 'Rate', 0)) || 0;
        const netAmt = Number(this.getVal(it, 'Net_Amount', this.getVal(it, 'Amount', rate * qtyNum))) || 0;
        return {
          Product_Name: String(this.getVal(it, 'Product_Name', '')),
          Variant_Name: String(this.getVal(it, 'Variant_Name', '')),
          qty: rawQty as any,
          Selling_Price: rate,
          MRP_Price: rate,
          GST_Percentage: Number(this.getVal(it, 'Tax_Percentage', 0)) || 0,
          discountAmount: Number(this.getVal(it, 'Discount_Amount', 0)) || 0,
          Total_Amount: netAmt
        };
      }) as any,
      subTotal: Number(this.getVal(h, 'Sub_Total', 0)) || 0,
      discountAmount: Number(this.getVal(h, 'Discount_Amount', 0)) || 0,
      receiptServiceCharge: Number(this.getVal(h, 'Service_Charge', 0)) || 0,
      deliveryCharge: Number(this.getVal(h, 'Delivery_Charge', 0)) || 0,
      additionalCharge: Number(this.getVal(h, 'Add_Charge', 0)) || 0,
      gstAmount: Number(this.getVal(h, 'Tax_Amount', 0)) || 0,
      roundOffAmount: Number(this.getVal(h, 'Round_Off', 0)) || 0,
      receiptGrandTotal: netAmount,
      paymentMode: paymentModeOverride || String(this.getVal(h, 'Payment_Mode', '') || this.getVal(h, 'Balance_Payment_Mode', 'CASH')),
      receiptCashPaid: paidAmount,
      receiptChangeDue: Math.max(0, Number((paidAmount - netAmount).toFixed(2))),
      advancePaid: advanceAmt > 0 ? advanceAmt : undefined,
      autoCut: cutOpts.autoCut,
      feedLinesBeforeCut: cutOpts.feedLinesBeforeCut,
      endCommand: cutOpts.endCommand,
      branchProfile: this.buildPreOrderBranchProfile(layout, branch)
    };
  }

  private buildPreOrderReceiptParams(
    h: any,
    items: any[],
    branch: string,
    printerSetting?: any,
    layout?: any
  ): PrintReceiptParams {
    const preOrderNo = String(this.getVal(h, 'PreOrder_No', '-'));
    const bookingDate = this.formatDisplayDate(this.getVal(h, 'Booking_Date') || this.getVal(h, 'Created_On'), true);
    const deliveryDate = this.formatDisplayDate(this.getVal(h, 'Delivery_Date'));
    const deliveryTime = String(this.getVal(h, 'Delivery_Time') || '05:00 PM');
    const deliveryType = this.getVal(h, 'Delivery_Type', 'PICKUP') === 'HOME_DELIVERY' ? 'HOME_DELIVERY' : 'STORE_PICKUP';
    const custName = String(this.getVal(h, 'Customer_Name', 'Walk-in Customer'));
    const custMobile = String(this.getVal(h, 'Customer_Mobile', '-'));
    const deliveryAddress = String(this.getVal(h, 'Delivery_Address', '') || '').trim();
    const remarks = String(this.getVal(h, 'Remarks', '') || '').trim();
    const cutOpts = this.resolveHardwareCutOptions(printerSetting);

    return {
      slipKind: 'PRE_ORDER_ADVANCE',
      documentTitle: 'PRE-ORDER ADVANCE RECEIPT',
      hidePayment: true,
      branchCode: branch,
      orderNo: preOrderNo,
      preOrderNo,
      bookingDate,
      dateStr: bookingDate,
      orderType: deliveryType,
      deliveryDue: `${deliveryDate} ${deliveryTime}`,
      customer: custName,
      customerPhone: custMobile,
      deliveryAddress,
      remarks,
      tableName: '',
      waiterName: '',
      cart: (items || []).map((it: any, idx: number) => ({
        Product_Name: `${idx + 1}. ${String(this.getVal(it, 'Product_Name', ''))}`,
        qty: this.cleanQty(this.getVal(it, 'Qty', 1)),
        Selling_Price: Number(this.getVal(it, 'Rate', 0)),
        rate: Number(this.getVal(it, 'Rate', 0)),
        Total_Amount: Number(this.getVal(it, 'Net_Amount', this.getVal(it, 'Amount', 0)))
      })) as any,
      subTotal: Number(this.getVal(h, 'Sub_Total', 0)),
      discountAmount: Number(this.getVal(h, 'Discount_Amount', 0)),
      receiptServiceCharge: Number(this.getVal(h, 'Service_Charge', 0)),
      deliveryCharge: Number(this.getVal(h, 'Delivery_Charge', 0)),
      additionalCharge: Number(this.getVal(h, 'Add_Charge', 0)),
      gstAmount: Number(this.getVal(h, 'Tax_Amount', 0)),
      receiptGrandTotal: Number(this.getVal(h, 'Net_Amount', 0)),
      receiptCashPaid: Number(this.getVal(h, 'Advance_Amount', 0)),
      receiptChangeDue: 0,
      advancePaid: Number(this.getVal(h, 'Advance_Amount', 0)),
      balanceDue: Number(this.getVal(h, 'Balance_Amount', 0)),
      totalLabel: 'TOTAL ORDER AMOUNT',
      autoCut: cutOpts.autoCut,
      feedLinesBeforeCut: cutOpts.feedLinesBeforeCut,
      endCommand: cutOpts.endCommand,
      customFooterLines: [
        '* Please produce this receipt during collection.',
        '* Pre-order items once prepared are non-refundable.'
      ],
      branchProfile: this.buildPreOrderBranchProfile(layout, branch)
    };
  }

  generateAdvanceReceiptThermalHtml(h: any, items: any[], tenders: any[], printerWidth: string = '576'): string {
    const branch = (this.branchCode || localStorage.getItem('Branch_Code') || 'B00001').trim();
    const layout = this.getCachedReceiptLayoutSync(branch);
    const params = this.buildPreOrderReceiptParams(h, items, branch, { Printer_Width: printerWidth }, layout);
    const resolvedPaperSize = extractCounterPaperSize(printerWidth) || layout?.paperSize || '80mm-48';
    return this.dualPrintEngineService.buildReceiptHtml(params, undefined, { ...(layout || {}), paperSize: resolvedPaperSize });
  }

  fallbackIframePrint(receiptHtml: string): void {
    try {
      let printFrame = document.getElementById('preorderPrintIframe') as HTMLIFrameElement;
      if (!printFrame) {
        printFrame = document.createElement('iframe') as HTMLIFrameElement;
        printFrame.id = 'preorderPrintIframe';
        printFrame.style.position = 'fixed';
        printFrame.style.top = '-9999px';
        printFrame.style.left = '-9999px';
        printFrame.style.width = '0px';
        printFrame.style.height = '0px';
        printFrame.style.border = 'none';
        document.body.appendChild(printFrame);
      }

      const doc = printFrame.contentWindow?.document || printFrame.contentDocument;
      if (doc && printFrame.contentWindow) {
        doc.open();
        doc.write(receiptHtml);
        doc.close();
        setTimeout(() => {
          try {
            printFrame.contentWindow?.focus();
            printFrame.contentWindow?.print();
          } catch {
            const printWin = window.open('', '_blank', 'width=450,height=700');
            if (printWin) {
              printWin.document.open();
              printWin.document.write(receiptHtml);
              printWin.document.close();
            }
          }
        }, 200);
        return;
      }
    } catch { }

    const printWin = window.open('', '_blank', 'width=450,height=700');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(receiptHtml);
      printWin.document.close();
    } else {
      window.print();
    }
  }

  getAdvTenders(tenders?: any[]): any[] {
    if (!tenders) return [];
    return tenders.filter(t => (t.Payment_Phase || '').toUpperCase() === 'ADV');
  }

  getBalTenders(tenders?: any[]): any[] {
    if (!tenders) return [];
    return tenders.filter(t => (t.Payment_Phase || '').toUpperCase() === 'BAL');
  }

  // ── Dynamic Next Pre-Order Number Preview ──────────────────────────────────
  updateNextOrderNoPreview(): void {
    this.preOrderService.getNextPreOrderNo(this.branchCode).subscribe({
      next: (res: any) => {
        const serverNo = res?.data || res?.nextNumber || res?.preOrderNo;
        if (serverNo && typeof serverNo === 'string') {
          this.orderNoPreview = serverNo.trim();
          this.safeDetectChanges();
          return;
        }
        this.computeClientNextOrderNo();
      },
      error: () => {
        this.computeClientNextOrderNo();
      }
    });
  }

  computeClientNextOrderNo(): void {
    const today = new Date();
    const curYear = today.getFullYear();
    const curMonth = today.getMonth() + 1;
    const startYear = curMonth >= 4 ? curYear : curYear - 1;
    const endYear = startYear + 1;
    const fy = String(startYear).slice(-2) + '-' + String(endYear).slice(-2);

    let prefix = '';
    if (this.orderList && this.orderList.length > 0) {
      for (const ord of this.orderList) {
        const no = this.getVal(ord, 'PreOrder_No', '');
        if (no && no.includes('/POR/')) {
          const parts = no.split('/');
          if (parts.length >= 4 && parts[0]) {
            prefix = parts[0];
            break;
          }
        }
      }
    }

    if (!prefix) {
      prefix = localStorage.getItem('branchPrefix') || (this.branchCode ? this.branchCode.substring(0, 2) : 'Ki');
      if (prefix.length >= 2) {
        prefix = prefix.charAt(0).toUpperCase() + prefix.slice(1).toLowerCase();
      }
    }

    let maxSeq = 0;
    if (this.orderList && this.orderList.length > 0) {
      for (const ord of this.orderList) {
        const no = this.getVal(ord, 'PreOrder_No', '');
        if (no && no.includes('/POR/' + fy)) {
          const parts = no.split('/');
          if (parts.length >= 4) {
            const seq = parseInt(parts[1], 10);
            if (!isNaN(seq) && seq > maxSeq) {
              maxSeq = seq;
            }
          }
        }
      }
    }

    const nextSeq = maxSeq + 1;
    this.orderNoPreview = `${prefix}/${nextSeq}/POR/${fy}`;
    this.safeDetectChanges();
  }

  // ── Safe Helpers for Case-Insensitive Property Resolution & Dates ──────────
  getVal(data: any, key: string, defaultValue: any = ''): any {
    if (!data) return defaultValue;
    if (data[key] !== undefined && data[key] !== null) return data[key];
    const camel = key.charAt(0).toLowerCase() + key.slice(1);
    if (data[camel] !== undefined && data[camel] !== null) return data[camel];
    const lower = key.toLowerCase();
    for (const k of Object.keys(data)) {
      if (k.toLowerCase() === lower && data[k] !== undefined && data[k] !== null) {
        return data[k];
      }
    }
    return defaultValue;
  }

  parseDateSafe(val: any): Date | null {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
    if (typeof val !== 'string') {
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
    }
    const clean = val.trim();
    if (!clean) return null;

    // 1. ISO format: YYYY-MM-DD or YYYY/MM/DD (e.g. "2026-10-26" or "2026-10-24 15:29:51.063")
    const isoMatch = clean.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10);
      const month = parseInt(isoMatch[2], 10) - 1;
      const day = parseInt(isoMatch[3], 10);
      const hr = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
      const min = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
      const sec = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
      const d = new Date(year, month, day, hr, min, sec);
      return isNaN(d.getTime()) ? null : d;
    }

    // 2. Slashed or dashed with 1-2 digits: MM/DD/YYYY or DD/MM/YYYY (e.g. "10/26/2026 12:00:00 AM")
    const slashMatch = clean.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?(\s*[aApP][mM])?/);
    if (slashMatch) {
      const n1 = parseInt(slashMatch[1], 10);
      const n2 = parseInt(slashMatch[2], 10);
      const year = parseInt(slashMatch[3], 10);
      let hr = slashMatch[4] ? parseInt(slashMatch[4], 10) : 0;
      const min = slashMatch[5] ? parseInt(slashMatch[5], 10) : 0;
      const sec = slashMatch[6] ? parseInt(slashMatch[6], 10) : 0;
      const ampm = slashMatch[7] ? slashMatch[7].trim().toUpperCase() : '';

      if (ampm === 'PM' && hr < 12) hr += 12;
      if (ampm === 'AM' && hr === 12) hr = 0;

      let day = n1;
      let month = n2 - 1;

      // Disambiguate day vs month
      if (n1 > 12 && n2 <= 12) {
        // e.g. "26/10/2026" -> n1=26 (day), n2=10 (month)
        day = n1;
        month = n2 - 1;
      } else if (n2 > 12 && n1 <= 12) {
        // e.g. "10/26/2026" (.NET US default) -> n1=10 (month), n2=26 (day)
        day = n2;
        month = n1 - 1;
      } else {
        // If both <= 12, native JS Date parser handles MM/DD/YYYY
        const native = new Date(clean);
        if (!isNaN(native.getTime())) {
          return native;
        }
      }

      const d = new Date(year, month, day, hr, min, sec);
      return isNaN(d.getTime()) ? null : d;
    }

    // 3. Fallback to standard JS Date
    const fallback = new Date(clean);
    return isNaN(fallback.getTime()) ? null : fallback;
  }

  normalizeDateIso(val: any): string {
    const d = this.parseDateSafe(val);
    if (!d) return '';
    return this.formatDateIso(d);
  }

  formatDisplayDate(val: any, showTime: boolean = false): string {
    if (!val) return '';
    try {
      const d = this.parseDateSafe(val);
      if (d) {
        return this.formatDateObj(d, showTime);
      }
    } catch {}
    return String(val || '');
  }

  private formatDateObj(d: Date, showTime: boolean): string {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    const dateStr = `${day} ${month} ${year}`;
    if (!showTime) return dateStr;
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'pm' : 'am';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${dateStr}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
  }

  safeDetectChanges(): void {
    this.ngZone.run(() => {
      try {
        this.cdr.detectChanges();
      } catch {
        try {
          this.cdr.markForCheck();
        } catch {}
      }
    });
  }
}

