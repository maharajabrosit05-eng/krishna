import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, NgZone, AfterViewInit, DoCheck, ElementRef, ViewChild, ViewChildren, QueryList, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute, NavigationEnd } from '@angular/router';
import { Subscription, forkJoin, timer, of, Observable, Subject } from 'rxjs';
import { finalize, filter, catchError, map, switchMap, concatMap, debounce, distinctUntilChanged } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { PosService } from './pos.service';
import { CustomerService } from '../masters/customer/customer.service';
import { KitchenService } from '../masters/kitchen/kitchen.service';
import { CookingNotesService } from '../masters/cooking-notes/cooking-notes.service';
import { TenderService } from '../masters/tender/tender.service';
import { HsnGstService } from '../masters/hsn-gst/hsn-gst.service';
import { CartItem } from './models/cart-item.model';
import { RecentOrder, PlacedOrder, PlacedOrderItem } from './models/placed-order.model';
import { HeldOrder } from './models/held-order.model';
import {
  SplitSourceItem,
  SplitSeatBucket,
  SplitCheckLineItem,
  SplitCheckQueueItem,
  SplitPersistedQueueState
} from './models/split-bill.model';
import {
  MergeableKotSummary,
  MergeBillActiveState
} from './models/merge-bill.model';
import {
  CancelSourceItem,
  CancelSubKotGroup,
  CANCEL_REASON_PRESETS
} from './models/cancel-items.model';
import { buildInvoiceHtml, buildReceiptHtml, PrintReceiptParams, ShiftReportPrintParams } from './pos-print.templates';
import { PrintStudioService } from '../print-studio/services/print-studio.service';
import { DEFAULT_RECEIPT_LAYOUT } from '../print-studio/models/thermal-presets.data';
import { ReceiptTemplate } from '../settings/receipt-template/models/receipt-template.model';
import { ReceiptTemplateComponent } from '../settings/receipt-template/receipt-template.component';
import { TableShapeCardComponent } from './components/table-shape-card/table-shape-card.component';
import { TableOperationsService } from './services/table-operations.service';
import { SeatItem, TableViewDensity } from './models/table-operations.model';
import { TokenPrintParams } from '../../core/printing/models/printing.model';
import { formatKotToken } from '../../core/printing/builders/kot-print.builder';
import {
  calcSubTotal, calcGstAmount, calcTaxableAmount, calcTotalItems,
  calcRawTotal, calcNetTotal, calcRoundOff,
  calcServiceCharge, calcReceiptGrandTotal, calcReceiptCashPaid, calcReceiptChangeDue,
  calcCashChange, calcSplitTotal, calcSplitChange,
  resolveItemGstRate, hasGstError, getGstErrorItems,
  formatCurrency as utilFormatCurrency,
  parseSubKotNo as utilParseSubKotNo,
  getNextNewSubKotNo, getCartSubKotNumbers,
  getOrderSubKotNumbers as utilGetOrderSubKotNumbers,
  getOrderItemsBySubKot as utilGetOrderItemsBySubKot,
  PaymentSplits
} from './pos-utils';
import {
  DEFAULT_BRANCH_CODE,
  ORDER_TYPE_DINE_IN, ORDER_TYPE_TAKE_AWAY,
  KOT_STATUS_ACTIVE, KOT_STATUS_DONE,
  ORDER_STATUS,
  TOAST_DURATION_DEFAULT, TOAST_DURATION_WARNING, TOAST_DURATION_BRIEF,
  PANEL_CLOSE_ANIMATION_MS,
  KOT_NO_PREFIX, HOLD_ID_PREFIX,
  API_CREATED_BY, DEFAULT_KITCHEN_CODE,
  CATEGORY_ALL, CATEGORY_FAVORITE, FLOOR_ALL
} from './pos-constants';
import { SweetAlertService, SweetAlertConfig } from './sweet-alert.service';
import { PaymentQrService } from '../../shared/services/payment-qr.service';
import { KOTPrinterSettingService } from '../settings/kot-printer-setting/kot-printer-setting.service';
import { KdsDisplayService } from '../settings/kds-display/kds-display.service';
import { BranchSettingsService } from '../settings/branch-settings.service';
import { PrintAgentService } from '../../shared/services/print-agent.service';
import { DualPrintEngineService } from '../../core/printing/engines/dual-print-engine.service';
import { resolveCounterDisplayName, formatKotLast6Digits } from '../../core/printing/builders/receipt-print.builder';
import { buildCashRegisterReportHtml } from '../../core/printing/builders/cash-register-print.builder';
import { ReceiptPrinterSettingService } from '../settings/receipt-printer-setting/receipt-printer-setting.service';
import { PosSessionService } from './services/pos-session.service';
import { AuthService, ShiftStats } from '../../core/auth/auth.service';
import { TillShiftService, ActiveShiftInfo, ShiftSummaryData, AvailableShiftDto } from '../../core/services/till-shift.service';
import { CounterSelectionModalComponent, CounterCardItem } from '../../shared/components/counter-selection-modal/counter-selection-modal.component';
import { CustomerFormModalComponent } from '../../shared/components/customer-form-modal/customer-form-modal.component';
import { ReportsService } from '../reports/reports.service';
import { PosQuickSettingsModalComponent } from './quick-settings/pos-quick-settings-modal.component';
import { PosQuickSettingsService } from './quick-settings/services/pos-quick-settings.service';
import { PreOrderComponent } from '../pre-order/pre-order.component';
import { AppSettingsService, getCachedGeneralSetting } from '../app-settings/app-settings.service';
import { PaymentVoucherComponent } from '../accounting/payment-voucher/payment-voucher.component';
import { DeliveryQueuePanelComponent } from './components/delivery-queue-panel/delivery-queue-panel.component';
import { DeliveryOrderService } from './services/delivery-order.service';
import { DeliveryFulfillmentMode, DeliveryOrderItem, DeliveryOrderSummary } from './models/delivery-order.model';
import { KgWeightModalComponent, isItemKgUom } from '../../shared/components/kg-weight-modal/kg-weight-modal.component';
import { PosCounterService } from '../../core/services/pos-counter.service';


// Interfaces moved to models/ — imported above.
// Re-exported here for backwards compatibility with any other files that may import from pos.component.
export type { CartItem } from './models/cart-item.model';
export type { RecentOrder, PlacedOrder, PlacedOrderItem } from './models/placed-order.model';
export type { HeldOrder } from './models/held-order.model';

/** POS master data memory cache (POS <-> Classic / page maarumbodhu udane kaata) */
let POS_MASTER_CACHE: { branch: string; res: any } | null = null;

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CounterSelectionModalComponent, CustomerFormModalComponent, PosQuickSettingsModalComponent, ReceiptTemplateComponent, TableShapeCardComponent, PreOrderComponent, DeliveryQueuePanelComponent, PaymentVoucherComponent, KgWeightModalComponent],
  templateUrl: './pos.component.html',
  styleUrls: ['./pos.component.scss']
})

export class PosComponent implements OnInit, OnDestroy, AfterViewInit, DoCheck {
  public activePrintStudioLayout: any = null;
  // ── Data Lists ─────────────────────────────────────────────────────────────
  products: any[] = [];
  categories: any[] = [];
  customers: any[] = [];
  floorTables: any[] = [];
  employees: any[] = [];
  branches: any[] = [];
  kitchens: any[] = [];
  gstMasterList: any[] = [];

  // â”€â”€ Branch (dynamic Branch_Code) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /** First active branch auto-selected on load; drives KOT payload Branch_Code */
  selectedBranchCode = '';

  /** App Settings (Open Register options, branch Header/Footer print cache) */
  private appSettingsService = inject(AppSettingsService);
  private posCounterService = inject(PosCounterService);

  /** App Settings -> Opening Amount Entry (Open Shift popup-la amount kekkanuma) */
  /** Close Shift / header-la Opening cash kaatanumaa: App Settings -> Open Register ON + Opening Amount ON-aa irundha mattum */
  get showOpeningCashInShift(): boolean {
    const g: any = getCachedGeneralSetting();
    return g.Enable_Open_Register !== false && g.Ask_Opening_Amount !== false;
  }

  /** Header "Counter Bill No": indha counter-la adutha bill serial (All Orders-la varra "COUNTER2 #35" maari, DB-la irundhu) */
  get headerCounterBillNo(): number {
    if (this.headerCounterSerialFromDb && this.headerNextCounterSerial > 0) return this.headerNextCounterSerial;
    return (Number(this.headerShiftBillCount) || 0) + 1;
  }

  /** Header "Bill" badge: indha counter-la adutha bill ethanavathu (counter serial) */
  headerNextCounterSerial: number = 0;
  headerCounterSerialFromDb: boolean = false;

  get askOpeningAmountSetting(): boolean {
    return getCachedGeneralSetting().Ask_Opening_Amount !== false;
  }

  get selectedBranchName(): string {
    const targetCode = String(this.selectedBranchCode || this.authService.branchCode || '').trim().toUpperCase();
    const b = (this.branches || []).find((x: any) =>
      String(x.Branch_Code || '').trim().toUpperCase() === targetCode
    ) || (this.branches && this.branches.length > 0 ? this.branches[0] : null);
    return b
      ? (b.Branch_Name || b.Restaurant_Name || this.authService.currentUser?.BranchName || 'Main Branch')
      : (this.authService.currentUser?.BranchName || 'Main Branch');
  }

  // â”€â”€ KOT State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /** KOT_Id returned by SaveKOT API â€” used for ReorderKOT / CheckoutKOT etc. */
  currentKotId: number | null = null;
  previewOrderId: number | null = null;
  currentPrintData: any = null;
  loadingKotList = false;
  skipTokenFetch = false;

  // â”€â”€ KOT Details Modal State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  showKotDetailsModal = false;
  showTableDetailsModal = false;
  reorderNextSubKotNo: number | null = null;
  kotGuestCount: number | null = null;
  kotCustomerSearch = '';
  showKotCustomerDropdown = false;
  selectedKotCustomerCode = '';
  selectedKotCustomerName = '';
  kotCustomerMobile = '';
  isAutoSavingKotAfterTableSelect = false;

  // Performance Optimization Maps (O(1) Instant Lookup)
  cartQtyMap: { [productCode: string]: number } = {};
  categoryProductCountMap: { [catCode: string]: number } = {};
  private _sessionPersistTimer: any = null;

  occupiedTableCodes = new Set<string>();

  // â”€â”€ Checkout & Payment Modal States â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private _isCheckoutMode = false;
  get isCheckoutMode(): boolean {
    return this._isCheckoutMode;
  }
  set isCheckoutMode(val: boolean) {
    if (val) {
      const minVal = this.minOrderValueSetting || 0;
      if (minVal > 0 && this.subTotal < minVal) {
        this.showToast(`Minimum order value is \u20B9${minVal}`, TOAST_DURATION_WARNING, 'warning');
        this.openSweetAlert({
          title: 'Minimum Order Value Required',
          text: `Minimum order value for billing is \u20B9${minVal}. Current subtotal is \u20B9${this.subTotal.toFixed(2)}. Please add more items before checking out.`,
          icon: 'warning',
          confirmText: 'Ok',
          onConfirm: () => { }
        });
        return;
      }
    }
    const changed = this._isCheckoutMode !== val;
    this._isCheckoutMode = val;
    if (val && changed) {
      this.showToast('Switch payment Mode', TOAST_DURATION_DEFAULT, 'info');
    }
  }
  isKotPrintFlowActive = false;
  isDirectBillFlow = false;
  autoPrintForDirectBill = false;
  isTakeAwayPayFirstFlow = false;
  takeAwaySavedKotNo = '';
  isPrintReceiptAfterSave = false;
  showPaymentOptions = false;
  orderListTypeFilter: 'Dine In' | 'Take Away' | 'Delivery' | 'Recent' = 'Take Away';
  selectedListTab: 'KOT' | 'CHECKOUT' | 'BILLED' = 'BILLED';
  isReprintFlow = false;
  rawKotRecords: any[] = [];
  isNotificationOpen = false;
  isNotificationExpanded = false;
  isToastClosing = false;
  activeToasts: Array<{
    id: number;
    message: string;
    type: 'info' | 'warning' | 'success' | 'error';
    isClosing: boolean;
  }> = [];
  private toastIdSequence = 0;
  private toastTimers = new Map<number, { closeTimer: any; removeTimer: any; onComplete?: () => void }>();
  individualTokenSetting = false;
  tokenIncludeBillSetting = false;
  directBillHeaderText = '';
  directBillFooterText = '';
  currentTokenNumber = 0;
  receiptPrintModeSetting = 'DIRECT';

  // Printer & Receipt Template In-Memory Caches for 0ms Instant Print Dispatch
  private cachedPrinterSettingMap = new Map<string, any>();
  private cachedReceiptTemplateMap = new Map<string, ReceiptTemplate>();

  // QR Payment Flow State
  showQrPaymentModal = false;
  paymentQrCodeDataUrl = '';
  qrPaymentAmount = 0;
  showPaymentSuccessToast = false;
  successToastAmount = 0;
  successToastTimer: any = null;
  successPaymentMode = 'UPI';

  // Receipt QR State
  receiptQrCodeDataUrl = '';
  loadingReceiptQr = false;
  isReceiptFromUpiSuccess = false;

  // Cash modal properties
  showCashSalesModal = false;
  cashGivenAmount: number | null = null;

  // Split payment modal properties
  showSalesPaymentModal = false;
  showCardsDropdown = false;
  paymentSearchCustomer = '';
  showPaymentCustomerDropdown = false;
  selectedPaymentCustomerCode = '';
  selectedPaymentCustomerName = '';

  // Dynamic Settings Properties
  enableKDSSaving = false;
  enablePosSoundAlert = true;
  enablePaymentSoundAlert = true;
  enablePaymentVoiceAlert = false;
  cartWidth = 'STANDARD';
  enableKeyboardShortcuts = true;
  enableAmountReceivedPopup = true;

  // Billing Rules & Rounding Settings
  enableServiceChargeSetting = false;
  gstRegisteredSetting = true;
  gstInclusiveSetting = false;
  defaultGstSlabSetting = 5;
  roundOffModeSetting = 'NEAREST';
  minOrderValueSetting = 0;
  maxDiscountPctSetting = 60;
  autoDiscountAfterAmountSetting = 0;
  autoDiscountPctSetting = 0;
  isManualDiscountApplied = false;
  private _lastAutoAppliedPercent = 0;

  paySplitCash = 0;
  paySplitCredit = 0;
  paySplitCard = 0;
  paySplitGpay = 0;
  paySplitSwiggy = 0;
  paySplitZomato = 0;
  paySplitNetBanking = 0;

  // ── In-Cart Payment Breakdown Mode ────────────────────────────
  showInCartPaymentPanel: boolean = false;
  isInCartPanelClosing: boolean = false;
  activeTenders: { code: string; name: string; amount: number; order: number }[] = [];
  payCard: number = 0;
  payCash: number = 0;
  payUpi: number = 0;
  payCredit: number = 0;
  paymentBalanceAmount: number = 0;

  /** Payment popup-la ippo type panna total (ella tender-um) */
  get paymentEnteredTotal(): number {
    if (this.activeTenders && this.activeTenders.length > 0) {
      return this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    }
    return (Number(this.payCard) || 0) + (Number(this.payCash) || 0) +
      (Number(this.payUpi) || 0) + (Number(this.payCredit) || 0);
  }

  /** Billed amount-ku innum evlo kammi (shortage). Kammi illana 0 */
  get paymentShortAmount(): number {
    const billed = parseFloat((this.grandTotal || 0).toFixed(2));
    return Math.max(0, parseFloat((billed - this.paymentEnteredTotal).toFixed(2)));
  }

  /** Balance box-la kaatura value: kammiya irundha remaining, extra-va irundha change */
  get paymentBalanceDisplay(): number {
    return this.paymentShortAmount > 0 ? this.paymentShortAmount : (this.paymentBalanceAmount || 0);
  }


  get cashChangeAmount(): number {
    return calcCashChange(this.cashGivenAmount, this.grandTotal);
  }

  get paymentSplitTotal(): number {
    return calcSplitTotal({
      cash: this.paySplitCash,
      credit: this.paySplitCredit,
      card: this.paySplitCard,
      gpay: this.paySplitGpay,
      swiggy: this.paySplitSwiggy,
      zomato: this.paySplitZomato,
      netBanking: this.paySplitNetBanking
    });
  }

  get paymentSplitChange(): number {
    return calcSplitChange(this.paymentSplitTotal, this.grandTotal);
  }

  // â”€â”€ UI State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  loading = true;
  savingOrder = false;
  savingCustomer = false;
  currentTime = '';
  currentDate = '';
  private clockInterval?: any;

  // â”€â”€ Filters â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  selectedCategory = CATEGORY_ALL;
  searchQuery = '';
  barcodeQuery = '';
  modernSearchResults: any[] | null = null;
  modernSearchSuggestions: any[] = [];
  modernSearchDropdownOpen = false;
  modernSelectedSuggestionIndex = 0;
  private modernSuggestionNavigated = false;
  isModernSearching = false;
  isFastSearching = false;
  isFastBarcodeSearching = false;
  private modernSearchSubject = new Subject<{ query: string; branchCode: string; categoryCode: string; force?: boolean }>();
  private fastSearchSubject = new Subject<{ query: string; branchCode: string; force?: boolean }>();
  private fastBarcodeSubject = new Subject<{ query: string; branchCode: string; force?: boolean }>();
  private customerModalSearchSubject = new Subject<{ query: string; force?: boolean }>();
  modalCustomerSearchResults: any[] | null = null;
  isModalCustomerSearching = false;
  selectedFloorFilter = FLOOR_ALL;
  recentOrderFilter: 'All Orders' | 'Dine In' | 'Take Away' | 'Delivery' = 'All Orders';
  isTableViewActive = false;
  tableViewDensity: TableViewDensity = (localStorage.getItem('POS_TABLE_VIEW_DENSITY') as TableViewDensity) || 'COMPACT';

  // â”€â”€ Cart / Order â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  cart: CartItem[] = [];
  orderType: 'Dine In' | 'Take Away' | 'Delivery' = 'Take Away';

  get isBakery(): boolean {
    // Bakery Mode enforced directly (no KOT / Kitchen workflow)
    return true;
    // return this.branchSettingsService.isBakeryMode(this.selectedBranchCode);
  }

  get isTableManagementEnabled(): boolean {
    // Bakery Mode: Dining tables disabled
    return false;
    // return this.branchSettingsService.isTableManagementEnabled(this.selectedBranchCode);
  }

  get isDineInWithTables(): boolean {
    return false;
    // return this.orderType === ORDER_TYPE_DINE_IN &&
    //   (!this.isBakery || this.isTableManagementEnabled);
  }

  get isCounterShiftEnabled(): boolean {
    return this.branchSettingsService.isCounterShiftSessionEnabled(this.selectedBranchCode);
  }
  isTableViewLocked: boolean = false;
  selectedWaiterCode = '';
  selectedWaiterName = '';
  selectedCustomerCode = '';
  selectedCustomerName = '';
  selectedTableCode = '';
  selectedTableName = '';
  customerSearch = '';
  showCustomerDropdown = false;

  get currentCashierName(): string {
    try {
      const loginData = localStorage.getItem('Login_Details');
      if (loginData) {
        const parsed = JSON.parse(loginData);
        const raw = parsed.Employee_Name || parsed.employeeName || parsed.UserName || parsed.userName || parsed.Login_Id || parsed.Employee_Code || '';
        return (raw || '').replace(/^(?:CASHIER|WAITER|CAPTAIN|ADMIN|STAFF)\s*[-:\/]?\s*/i, '').trim();
      }
    } catch { }
    return '';
  }

  get currentCashierCode(): string {
    const authCode = (this.authService.userCode || '').trim();
    if (authCode) return authCode;
    try {
      const loginData = localStorage.getItem('Login_Details');
      if (loginData) {
        const parsed = JSON.parse(loginData);
        const code = parsed.Employee_Code || parsed.employeeCode || parsed.UserNo || parsed.userNo || parsed.Login_Id || parsed.UserName || '';
        if (code) return String(code).trim();
      }
    } catch { }
    return 'admin';
  }

  // Branch configuration settings (loaded from settings service)
  serviceChargePct = 10;
  serviceChargeType: 'PCT' | 'FIXED' = 'PCT';
  serviceChargeValue = 0;
  enableDeliveryChargeSetting = false;
  deliveryChargeType: 'PCT' | 'FIXED' = 'FIXED';
  deliveryChargeValue = 0;
  allowManagerOverrideCharge = true;
  allowCashierOverrideCharge = false;
  allowWaiterOverrideCharge = false;

  // Charge Overrides state (POS runtime)
  isServiceChargeOverridden = false;
  overriddenServiceCharge = 0;
  serviceChargeNote = '';

  isDeliveryChargeOverridden = false;
  overriddenDeliveryCharge = 0;
  deliveryChargeNote = '';

  discountNote = '';
  addChargeAmount = 0;
  addChargeNote = '';

  // Add Charge Modal State
  showAddChargeModal = false;
  modalAddChargeAmount = 0;
  modalAddChargeNote = '';

  // Charge Override Modal State
  showChargeOverrideModal = false;
  overrideModalType: 'SERVICE' | 'DELIVERY' = 'SERVICE';
  overrideModalUnit: 'FIXED' | 'PCT' = 'FIXED';
  overrideModalValue = 0;
  overrideModalNote = '';

  // Set to false to disable printing to hardware printers during testing/development
  enablePhysicalKOTPrinting = true;

  // Seating Details Panel State
  isTableDetailsOpen = false;
  isTableDetailsLoading = false;
  detailsTable: any = null;
  detailsTableActiveOrders: any[] = [];
  activeDetailOrder: any = null;

  // Dine In state backups to restore when switching back to Dine In
  private dineInTableCodeBackup = '';
  private dineInTableNameBackup = '';
  private dineInKotIdBackup: number | null = null;

  // Local cache of billed orders to guarantee display in the Billed history tab
  localBilledOrders: PlacedOrder[] = [];
  panelMode: 'table' | 'orders' | 'hold' | 'preorder' | 'delivery' | 'expense' | null = null;

  // ── Delivery & Call-Pickup Waiting State (Isolated) ───────────────────────
  activeDeliveryOrderId: number | null = null;
  deliveryPendingCount: number = 0;
  deliveryQueueRefreshTick: number = 0;
  showDeliveryCustomerModal: boolean = false;
  deliveryCustomerPhone: string = '';
  deliveryCustomerName: string = '';
  deliveryCustomerAddress: string = '';
  deliveryFulfillmentMode: DeliveryFulfillmentMode = 'DELIVERY';
  deliveryCustomerPhoneSuggestions: any[] = [];
  deliveryPhoneDropdownIndex: number = -1;
  autoSaveDeliveryAfterCustomerModal: boolean = false;
  isClosingPanel = false;
  private closePanelTimeout: any = null;
  isMobileCartOpen = false;
  isMobileCheckoutOpen = false;
  isMobileQuickActionsOpen = false;
  isKioskMode = false;
  /** Tracks actual browser fullscreen state â€” updated by fullscreenchange events, not just local flag. */
  isFullscreen = false;
  /** Bound fullscreen change handler â€” stored so we can remove it in ngOnDestroy. */
  private _fullscreenChangeHandler: (() => void) | null = null;
  private posHubConnection?: any;
  holdSearchQuery = '';
  toastMessage = '';
  notifications: any[] = [];

  // ── Unified Dual View Mode (Modern Touch Cards vs Classic Fast Keyboard Table) ──
  posViewMode: 'modern' | 'classic' = 'modern';

  // POS Quick Settings Modal (Modern POS & Classic POS)
  isQuickSettingsOpen: boolean = false;
  quickSettingsMode: 'modern' | 'classic' = 'modern';

  openPosQuickSettings(mode?: 'modern' | 'classic'): void {
    this.quickSettingsMode = mode || this.posViewMode || 'modern';
    this.isQuickSettingsOpen = true;
  }

  closePosQuickSettings(): void {
    this.isQuickSettingsOpen = false;
    this.safeDetectChanges();
    if (this.posViewMode === 'classic') {
      setTimeout(() => this.focusFastSearch(), 50);
    }
  }

  onPosQuickSettingsSaved(updatedSettings: any): void {
    this.isQuickSettingsOpen = false;
    this.safeDetectChanges();
    if (this.posViewMode === 'classic') {
      setTimeout(() => this.focusFastSearch(), 50);
    }
  }

  @ViewChild('fastBarcodeInput') fastBarcodeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastItemSearchInput') fastItemSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastSpecialNoteInput') fastSpecialNoteInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastQtyInput') fastQtyInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastPriceInput') fastPriceInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastDiscountInput') fastDiscountInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastTotalInput') fastTotalInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fastAddBtn') fastAddBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('fastDiscountNoteInput') fastDiscountNoteInput?: ElementRef<HTMLInputElement>;
  @ViewChild('openingFloatInput') openingFloatInput?: ElementRef<HTMLInputElement>;
  @ViewChild('classicCustPhoneInput') classicCustPhoneInput?: ElementRef<HTMLInputElement>;
  @ViewChild('classicCustNameInput') classicCustNameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('classicCustAddressInput') classicCustAddressInput?: ElementRef<HTMLTextAreaElement>;

  // Classic POS Right-Side 35% Customer Quick Details Panel
  classicPanelCustomerCode = '';
  classicPanelOriginalPhone = '';
  classicPanelCustomerName = '';
  classicPanelCustomerPhone = '';
  classicPanelCustomerAddress = '';
  classicPanelDirty = false;
  classicPanelPhoneSubmitError = false;
  classicPanelPhoneEnterError = false;
  // Compact Classic View Drawer (auto-collapses right 3-card panel into single toggle button <= 1366x768)
  isClassicRightDrawerOpen = false;
  classicPanelSaving = false;
  private classicPanelPhoneNavigated = false;
  private classicPanelNameNavigated = false;
  classicPanelPhoneSuggestions: any[] = [];
  classicPanelNameSuggestions: any[] = [];
  classicPanelPhoneDropdownOpen = false;
  classicPanelNameDropdownOpen = false;
  classicPanelPhoneIndex = 0;
  classicPanelNameIndex = 0;
  private classicPanelSearchSubject = new Subject<{ field: 'phone' | 'name'; query: string; force?: boolean }>();
  classicRecentTransactions: Array<{
    Bill_No: string;
    Bill_Time: any;
    Table_Name: string;
    Grand_Total: number;
    Payment_Mode: string;
  }> = [];
  classicRecentTxnLoading: boolean = false;
  private classicRecentTxnTimer: any = null;

  focusOpeningFloatInput(): void {
    setTimeout(() => {
      if (this.openingFloatInput?.nativeElement) {
        this.openingFloatInput.nativeElement.focus();
        this.openingFloatInput.nativeElement.select();
      }
    }, 100);
  }

  onOpeningFloatEnter(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!this.isShiftActionLoading && (this.selectedShiftCode || this.availableShifts.length === 0)) {
      this.submitOpenShift();
    }
  }

  fastBarcodeQuery: string = '';
  fastBarcodeResults: any[] = [];
  fastBarcodeDropdownOpen: boolean = false;
  fastSelectedBarcodeIndex: number = 0;

  fastSearchQuery: string = '';
  fastSearchResults: any[] = [];
  fastSearchDropdownOpen: boolean = false;
  fastSelectedSearchIndex: number = 0;
  fastSelectedItem: any | null = null;
  fastEntrySpecialNote: string = '';
  fastEntryQty: number = 1;
  fastEntryPrice: number | null = null;
  fastEntryDiscount: number = 0;
  fastEntryDiscountNote: string = '';
  fastSpecialNoteDropdownOpen: boolean = false;
  fastFilteredCookingNotes: any[] = [];
  activeTableNoteItem: CartItem | null = null;
  tableFilteredCookingNotes: any[] = [];
  isSavingTableNote: boolean = false;

  togglePosViewMode(mode?: 'modern' | 'classic'): void {
    const isModern = this.branchSettingsService.isModernPosEnabled(this.selectedBranchCode);
    const isClassic = this.branchSettingsService.isClassicPosEnabled(this.selectedBranchCode);

    let targetMode = mode || (this.posViewMode === 'modern' ? 'classic' : 'modern');
    if (targetMode === 'modern' && !isModern) {
      if (isClassic) targetMode = 'classic';
      else return;
    }
    if (targetMode === 'classic' && !isClassic) {
      if (isModern) targetMode = 'modern';
      else return;
    }
    this.posViewMode = targetMode;
    try {
      localStorage.setItem('smart_pos_view_mode', this.posViewMode);
      const targetUrl = this.posViewMode === 'classic' ? '/pos/classic' : '/pos';
      this.router.navigateByUrl(targetUrl, { replaceUrl: true });
    } catch (e) { }
    this.safeDetectChanges();
    if (this.posViewMode === 'classic') {
      setTimeout(() => this.focusFastSearch(), 150);
      this.loadClassicRecentTransactions(true);
    }
  }

  get classicTableColspan(): number {
    let count = 6;
    if (this.posQuickSettingsService.showColSpecialNote()) count++;
    if (this.posQuickSettingsService.showColGst()) count++;
    if (this.posQuickSettingsService.showColDiscount()) count++;
    return count;
  }

  private fastFocusTimeoutIds: any[] = [];
  private barcodeFocusTimeoutIds: any[] = [];

  /**
   * Authoritative check across Modern & Classic POS to verify whether any modal dialog
   * is currently visible so background search autofocus timers never steal focus from modals.
   */
  isAnyModalOpen(): boolean {
    if (
      this.isSplitBillModalOpen ||
      this.isMergeBillModalOpen ||
      this.isCancelItemsModalOpen ||
      this.showTableDetailsModal ||
      this.isTableDetailsOpen ||
      this.showShiftPartyModal ||
      this.isTransferModalOpen ||
      this.isMergeModalOpen ||
      this.isSeatSelectModalOpen ||
      this.showSweetAlert ||
      this.showDiscountModal ||
      this.showChargeOverrideModal ||
      this.showAddChargeModal ||
      this.showManualPriceModal ||
      this.showKgWeightModal ||
      this.showAddCustomerModal ||
      this.showEnterpriseCustomerModal ||
      this.showProductDetailModal ||
      this.showKotDetailsModal ||
      this.showPrintReceiptModal ||
      this.showInvoiceModal ||
      this.showOrderSuccessModal ||
      this.showKdsTestModal ||
      this.showQrPaymentModal ||
      this.showCashSalesModal ||
      this.showSalesPaymentModal ||
      this.isCounterSelectionModalOpen ||
      this.isOpenShiftModalOpen ||
      this.isCashDropModalOpen ||
      this.isCloseShiftModalOpen ||
      this.isShiftSummaryModalOpen ||
      this.isQuickSettingsOpen
    ) {
      return true;
    }
    if (typeof document !== 'undefined') {
      return Boolean(
        document.querySelector('.pos-modal-overlay, .split-clean-backdrop, .classic-pay-modal-backdrop, .modal.fade.show')
      );
    }
    return false;
  }

  clearFastFocusTimeouts(): void {
    if (this.fastFocusTimeoutIds && this.fastFocusTimeoutIds.length > 0) {
      this.fastFocusTimeoutIds.forEach(id => clearTimeout(id));
      this.fastFocusTimeoutIds = [];
    }
  }

  clearBarcodeFocusTimeouts(): void {
    if (this.barcodeFocusTimeoutIds && this.barcodeFocusTimeoutIds.length > 0) {
      this.barcodeFocusTimeoutIds.forEach(id => clearTimeout(id));
      this.barcodeFocusTimeoutIds = [];
    }
  }

  focusFastSearch(): void {
    if (this.posViewMode !== 'classic') return;
    this.clearFastFocusTimeouts();
    if (this.isAnyModalOpen()) return;

    const defaultFocus = this.posQuickSettingsService.defaultFocusField();

    const doFocus = (): boolean => {
      if (this.panelMode || this.showInCartPaymentPanel || this.showPaymentOptions || this.isAnyModalOpen()) {
        return false;
      }

      const targetId = (defaultFocus === 'PRODUCT_NAME') ? 'fastItemSearchInput' : 'fastBarcodeInput';
      const fallbackId = (defaultFocus === 'PRODUCT_NAME') ? 'fastBarcodeInput' : 'fastItemSearchInput';

      let el = (targetId === 'fastItemSearchInput' ? this.fastItemSearchInput?.nativeElement : this.fastBarcodeInput?.nativeElement)
        || (document.getElementById(targetId) as HTMLInputElement);

      if (!el) {
        el = (fallbackId === 'fastItemSearchInput' ? this.fastItemSearchInput?.nativeElement : this.fastBarcodeInput?.nativeElement)
          || (document.getElementById(fallbackId) as HTMLInputElement);
      }

      if (el) {
        const curActive = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;

        // If the element already has focus, DO NOT touch it, do not select text!
        if (curActive === el) {
          this.clearFastFocusTimeouts();
          return true;
        }

        // If user is currently typing inside either search input, DO NOT interrupt them!
        const isUserInFastInput = curActive === this.fastItemSearchInput?.nativeElement ||
          curActive === this.fastBarcodeInput?.nativeElement;
        if (isUserInFastInput) {
          this.clearFastFocusTimeouts();
          return true;
        }

        // Blur previous element (e.g. fastQtyInput) so focus returns cleanly to search field
        if (curActive && curActive !== el && typeof curActive.blur === 'function') {
          curActive.blur();
        }

        el.focus();
        // NEVER call select() which highlights text and causes typing next letter to delete first letter!
        // Instead place cursor at end without text selection:
        try {
          const pos = el.value ? el.value.length : 0;
          el.setSelectionRange(pos, pos);
        } catch (e) { }

        // Succeeded: clear remaining timeouts so they do not interrupt the user while typing!
        this.clearFastFocusTimeouts();
        return true;
      }
      return false;
    };

    // Staggered attempts to guarantee initial focus lands, stopping as soon as one succeeds
    [0, 25, 80, 150, 300, 500, 800, 1200].forEach(delay => {
      const tid = setTimeout(() => {
        doFocus();
      }, delay);
      this.fastFocusTimeoutIds.push(tid);
    });
  }

  navigateNextFastEntryFocus(from: 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT'): void {
    setTimeout(() => {
      if (from === 'ITEM') {
        if (this.posQuickSettingsService.showEntrySpecialNote() &&
          this.posQuickSettingsService.enterFocusSpecialNote() &&
          this.fastSpecialNoteInput) {
          this.fastSpecialNoteInput.nativeElement.focus();
          return;
        }
        if (this.posQuickSettingsService.enterFocusQty() && this.fastQtyInput) {
          this.fastQtyInput.nativeElement.focus();
          this.fastQtyInput.nativeElement.select();
          return;
        }
        if (this.posQuickSettingsService.showEntryPrice() &&
          (this.posQuickSettingsService.enterFocusPrice() || this.isOpenPriceItem(this.fastSelectedItem)) &&
          this.fastPriceInput) {
          this.fastPriceInput.nativeElement.focus();
          this.fastPriceInput.nativeElement.select();
          return;
        }
        if (this.posQuickSettingsService.showEntryDiscount() &&
          this.posQuickSettingsService.enterFocusDiscount() &&
          this.fastDiscountInput) {
          this.fastDiscountInput.nativeElement.focus();
          this.fastDiscountInput.nativeElement.select();
          return;
        }
        this.commitFastEntry();
        return;
      }

      if (from === 'SPECIAL_NOTE') {
        if (this.posQuickSettingsService.enterFocusQty() && this.fastQtyInput) {
          this.fastQtyInput.nativeElement.focus();
          this.fastQtyInput.nativeElement.select();
          return;
        }
        if (this.posQuickSettingsService.showEntryPrice() &&
          (this.posQuickSettingsService.enterFocusPrice() || this.isOpenPriceItem(this.fastSelectedItem)) &&
          this.fastPriceInput) {
          this.fastPriceInput.nativeElement.focus();
          this.fastPriceInput.nativeElement.select();
          return;
        }
        if (this.posQuickSettingsService.showEntryDiscount() &&
          this.posQuickSettingsService.enterFocusDiscount() &&
          this.fastDiscountInput) {
          this.fastDiscountInput.nativeElement.focus();
          this.fastDiscountInput.nativeElement.select();
          return;
        }
        this.commitFastEntry();
        return;
      }

      if (from === 'QTY') {
        if (this.posQuickSettingsService.showEntryPrice() &&
          (this.posQuickSettingsService.enterFocusPrice() || this.isOpenPriceItem(this.fastSelectedItem)) &&
          this.fastPriceInput) {
          this.fastPriceInput.nativeElement.focus();
          this.fastPriceInput.nativeElement.select();
          return;
        }
        if (this.posQuickSettingsService.showEntryDiscount() &&
          this.posQuickSettingsService.enterFocusDiscount() &&
          this.fastDiscountInput) {
          this.fastDiscountInput.nativeElement.focus();
          this.fastDiscountInput.nativeElement.select();
          return;
        }
        this.commitFastEntry();
        return;
      }

      if (from === 'PRICE') {
        if (this.posQuickSettingsService.showEntryDiscount() &&
          this.posQuickSettingsService.enterFocusDiscount() &&
          this.fastDiscountInput) {
          this.fastDiscountInput.nativeElement.focus();
          this.fastDiscountInput.nativeElement.select();
          return;
        }
        this.commitFastEntry();
        return;
      }

      if (from === 'DISCOUNT') {
        this.commitFastEntry();
        return;
      }
    }, 50);
  }

  onFastBarcodeInput(): void {
    this.clearFastFocusTimeouts();
    const rawQuery = (this.fastBarcodeQuery || '').trim();
    if (!rawQuery) {
      this.fastBarcodeResults = [];
      this.fastBarcodeDropdownOpen = false;
      this.isFastBarcodeSearching = false;
      this.fastBarcodeSubject.next({ query: '', branchCode: '' });
      return;
    }

    // Immediate local exact/contains preview while backend BARCODE search runs (Top 10 suggestions)
    this.fastSelectedItem = null;
    this.fastBarcodeResults = this.filterProductsUnifiedLocal(this.products, rawQuery, 'BARCODE').slice(0, 10);
    this.fastSelectedBarcodeIndex = 0;
    this.fastBarcodeDropdownOpen = this.fastBarcodeResults.length > 0;
    this.isFastBarcodeSearching = true;
    this.fastBarcodeSubject.next({ query: rawQuery, branchCode: this.resolveBranchCodeForApi() });
  }

  private getFastEntryFieldElement(
    field: 'BARCODE' | 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT' | 'TOTAL' | 'ADD'
  ): HTMLElement | null {
    switch (field) {
      case 'BARCODE': return this.fastBarcodeInput?.nativeElement || null;
      case 'ITEM': return this.fastItemSearchInput?.nativeElement || null;
      case 'SPECIAL_NOTE': return this.fastSpecialNoteInput?.nativeElement || null;
      case 'QTY': return this.fastQtyInput?.nativeElement || null;
      case 'PRICE': return this.fastPriceInput?.nativeElement || null;
      case 'DISCOUNT': return this.fastDiscountInput?.nativeElement || null;
      case 'TOTAL': return this.fastTotalInput?.nativeElement || null;
      case 'ADD': return this.fastAddBtn?.nativeElement || null;
    }
  }

  private getNavigableFastEntryOrder(): Array<'BARCODE' | 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT' | 'ADD'> {
    const order: Array<'BARCODE' | 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT' | 'ADD'> = ['BARCODE', 'ITEM'];
    if (this.posQuickSettingsService.showEntrySpecialNote() && this.fastSpecialNoteInput?.nativeElement) {
      order.push('SPECIAL_NOTE');
    }
    if (this.fastQtyInput?.nativeElement) {
      order.push('QTY');
    }
    if (
      this.posQuickSettingsService.showEntryPrice() &&
      this.isOpenPriceItem(this.fastSelectedItem) &&
      this.fastPriceInput?.nativeElement
    ) {
      order.push('PRICE');
    }
    if (this.posQuickSettingsService.showEntryDiscount() && this.fastDiscountInput?.nativeElement) {
      order.push('DISCOUNT');
    }
    if (this.fastAddBtn?.nativeElement) {
      order.push('ADD');
    }
    return order;
  }

  private handleFastEntryArrowNavigation(
    event: KeyboardEvent,
    currentField: 'BARCODE' | 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT' | 'TOTAL' | 'ADD'
  ): boolean {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return false;
    }
    if (this.showKgWeightModal) {
      return false;
    }

    const direction: 'left' | 'right' = event.key === 'ArrowLeft' ? 'left' : 'right';
    const order = this.getNavigableFastEntryOrder();
    if (order.length === 0) return false;

    let targetField: ('BARCODE' | 'ITEM' | 'SPECIAL_NOTE' | 'QTY' | 'PRICE' | 'DISCOUNT' | 'ADD') | null = null;
    const idx = order.indexOf(currentField as any);

    if (idx !== -1) {
      const nextIdx = direction === 'right' ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < order.length) {
        targetField = order[nextIdx];
      }
    } else if (currentField === 'PRICE') {
      // Price is readonly (skipped in order): move Left -> QTY, Right -> DISCOUNT or ADD
      targetField = direction === 'left'
        ? (order.includes('QTY') ? 'QTY' : order[0])
        : (order.includes('DISCOUNT') ? 'DISCOUNT' : 'ADD');
    } else if (currentField === 'TOTAL') {
      // Total is readonly: move Left -> DISCOUNT / PRICE / QTY, Right -> ADD
      if (direction === 'right') {
        targetField = 'ADD';
      } else {
        targetField = order.includes('DISCOUNT')
          ? 'DISCOUNT'
          : (order.includes('PRICE') ? 'PRICE' : (order.includes('QTY') ? 'QTY' : order[0]));
      }
    }

    event.preventDefault();
    event.stopPropagation();

    if (!targetField) {
      return true;
    }

    if (currentField === 'BARCODE') this.fastBarcodeDropdownOpen = false;
    if (currentField === 'ITEM') this.fastSearchDropdownOpen = false;
    if (currentField === 'SPECIAL_NOTE') this.fastSpecialNoteDropdownOpen = false;

    const targetEl = this.getFastEntryFieldElement(targetField);
    if (targetEl) {
      targetEl.focus();
      if (targetEl instanceof HTMLInputElement && typeof targetEl.select === 'function') {
        targetEl.select();
      }
    }
    return true;
  }

  onFastBarcodeKeydown(event: KeyboardEvent): void {
    this.clearFastFocusTimeouts();
    if (this.handleFastEntryArrowNavigation(event, 'BARCODE')) {
      return;
    }
    const rawQuery = (this.fastBarcodeQuery || '').trim();
    const query = rawQuery.toLowerCase();

    if (event.key === 'Enter') {
      event.preventDefault();
      if (!query) {
        if (this.fastItemSearchInput) {
          this.fastItemSearchInput.nativeElement.focus();
        }
        return;
      }

      const exact = this.findExactCodeOrBarcode(this.fastBarcodeResults, query)
        || this.findExactCodeOrBarcode(this.products, query);

      if (exact) {
        this.selectFastSearchItem(exact);
        return;
      }

      if (this.fastBarcodeDropdownOpen && this.fastBarcodeResults[this.fastSelectedBarcodeIndex]) {
        this.selectFastSearchItem(this.fastBarcodeResults[this.fastSelectedBarcodeIndex]);
        return;
      }

      // Live DB fallback in case scanned barcode was newly added after startup
      this.isFastBarcodeSearching = true;
      this.posService.searchProducts(rawQuery, this.resolveBranchCodeForApi(), '', 'BARCODE', 10).subscribe({
        next: (res: any) => {
          this.isFastBarcodeSearching = false;
          const rows = (res && res.status && Array.isArray(res.data))
            ? res.data.filter((p: any) => p.Is_Active !== 'D').map((p: any) => this.mapPosProductFields(p))
            : [];
          const liveExact = this.findExactCodeOrBarcode(rows, query);
          if (liveExact) {
            this.selectFastSearchItem(liveExact);
          } else if (rows.length === 1) {
            this.selectFastSearchItem(rows[0]);
          } else if (rows.length > 0) {
            this.fastBarcodeResults = rows;
            this.fastSelectedBarcodeIndex = 0;
            this.fastBarcodeDropdownOpen = true;
          }
          this.safeDetectChanges();
        },
        error: () => {
          this.isFastBarcodeSearching = false;
        }
      });
      return;
    }

    if (!this.fastBarcodeDropdownOpen || this.fastBarcodeResults.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.fastSelectedBarcodeIndex = (this.fastSelectedBarcodeIndex + 1) % this.fastBarcodeResults.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.fastSelectedBarcodeIndex = (this.fastSelectedBarcodeIndex - 1 + this.fastBarcodeResults.length) % this.fastBarcodeResults.length;
    } else if (event.key === 'Escape') {
      this.fastBarcodeDropdownOpen = false;
    }
  }

  onFastSearchInput(): void {
    this.clearFastFocusTimeouts();
    const query = (this.fastSearchQuery || '').trim();
    if (!query) {
      this.fastSearchResults = [];
      this.fastSearchDropdownOpen = false;
      this.fastSelectedItem = null;
      this.isFastSearching = false;
      this.fastSearchSubject.next({ query: '', branchCode: '' });
      return;
    }

    // Immediate local contains preview (ranked exact -> prefix -> contains) while backend request runs (Top 10 suggestions)
    this.fastSelectedItem = null;
    this.fastSearchResults = this.filterProductsUnifiedLocal(this.products, query, 'NAME').slice(0, 10);
    this.fastSelectedSearchIndex = 0;
    this.fastSearchDropdownOpen = this.fastSearchResults.length > 0;
    this.isFastSearching = true;
    this.fastSearchSubject.next({ query, branchCode: this.resolveBranchCodeForApi() });
  }

  onFastSearchKeydown(event: KeyboardEvent): void {
    this.clearFastFocusTimeouts();
    if (this.handleFastEntryArrowNavigation(event, 'ITEM')) {
      return;
    }
    if (!this.fastSearchDropdownOpen || this.fastSearchResults.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
        const rawQuery = (this.fastSearchQuery || '').trim();
        const query = rawQuery.toLowerCase();
        const exact = this.findExactCodeOrBarcode(this.products, query)
          || (this.products || []).find((p: any) =>
            (p.Product_Name || '').trim().toLowerCase() === query
          );
        if (exact) {
          this.selectFastSearchItem(exact);
        } else if (rawQuery) {
          this.isFastSearching = true;
          this.fastSearchSubject.next({ query: rawQuery, branchCode: this.resolveBranchCodeForApi(), force: true });
        }
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.fastSelectedSearchIndex = (this.fastSelectedSearchIndex + 1) % this.fastSearchResults.length;
      this.scrollActiveDropdownItemIntoView();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.fastSelectedSearchIndex = (this.fastSelectedSearchIndex - 1 + this.fastSearchResults.length) % this.fastSearchResults.length;
      this.scrollActiveDropdownItemIntoView();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (this.fastSearchResults[this.fastSelectedSearchIndex]) {
        this.selectFastSearchItem(this.fastSearchResults[this.fastSelectedSearchIndex]);
      }
    } else if (event.key === 'Escape') {
      this.fastSearchDropdownOpen = false;
    }
  }

  scrollActiveDropdownItemIntoView(): void {
    setTimeout(() => {
      const dropdown = document.querySelector('.fast-search-dropdown') as HTMLElement;
      if (!dropdown) return;
      const activeRow = dropdown.querySelector('.search-dropdown-row.active-row') as HTMLElement;
      if (activeRow) {
        const rowTop = activeRow.offsetTop;
        const rowBottom = rowTop + activeRow.offsetHeight;
        const containerTop = dropdown.scrollTop;
        const containerBottom = containerTop + dropdown.clientHeight;

        if (rowTop < containerTop) {
          dropdown.scrollTop = rowTop;
        } else if (rowBottom > containerBottom) {
          dropdown.scrollTop = rowBottom - dropdown.clientHeight;
        }
      }
    }, 10);
  }

  get isLowStockBadgeEnabled(): boolean {
    return this.branchSettingsService.isLowStockBadgeEnabled(this.selectedBranchCode);
  }

  selectFastSearchItem(item: any): void {
    if (this.isLowStockBadgeEnabled && item && item.Is_Stock_Item === 'Y' && (item.Current_Stock || 0) <= 0) {
      this.showToast(`"${item.Product_Name}" is Out of Stock!`, 2000, 'warning');
      this.fastSelectedItem = null;
      this.fastSearchQuery = '';
      this.fastBarcodeQuery = '';
      this.fastSearchDropdownOpen = false;
      this.fastBarcodeDropdownOpen = false;
      this.focusFastSearch();
      return;
    }
    this.suppressFastQtyModal = false;
    this.fastEntryKgPrompted = false;
    this.fastSelectedItem = item;
    this.fastSearchQuery = item.Product_Name || '';
    this.fastBarcodeQuery = item.Barcode || item.Short_Name || '';
    this.fastSearchDropdownOpen = false;
    this.fastBarcodeDropdownOpen = false;
    this.isFastSearching = false;
    this.isFastBarcodeSearching = false;
    this.fastSearchSubject.next({ query: '', branchCode: '' });
    this.fastBarcodeSubject.next({ query: '', branchCode: '' });
    this.fastEntryQty = 1;
    if (this.isOpenPriceItem(item)) {
      this.fastEntryPrice = null;
    } else {
      this.fastEntryPrice = this.getChannelSellingPrice(item);
    }
    this.fastEntrySpecialNote = '';
    this.fastEntryDiscount = 0;
    this.fastEntryDiscountNote = '';

    if (this.isKgUom(item)) {
      this.openKgWeightModal(item, undefined, true);
      return;
    }

    this.navigateNextFastEntryFocus('ITEM');
  }

  onFastSpecialNoteInput(): void {
    const q = (this.fastEntrySpecialNote || '').trim().toLowerCase();
    const source = this.cookingNotes || [];
    const seen = new Set<string>();
    const uniqueList: any[] = [];
    for (const cn of source) {
      const name = (cn.Cooking_Notes || '').trim();
      const upper = name.toUpperCase();
      if (!name || seen.has(upper)) continue;
      seen.add(upper);
      uniqueList.push(cn);
    }
    if (!q) {
      this.fastFilteredCookingNotes = uniqueList;
    } else {
      this.fastFilteredCookingNotes = uniqueList.filter((cn: any) =>
        (cn.Cooking_Notes || '').toLowerCase().includes(q)
      );
    }
    this.fastSpecialNoteDropdownOpen = true;
  }

  onFastSpecialNoteFocus(): void {
    this.onFastSpecialNoteInput();
    this.fastSpecialNoteDropdownOpen = true;
  }

  onFastSpecialNoteBlur(): void {
    setTimeout(() => {
      this.fastSpecialNoteDropdownOpen = false;
    }, 200);
  }

  selectFastCookingNote(noteText: string): void {
    this.fastEntrySpecialNote = noteText;
    this.fastSpecialNoteDropdownOpen = false;
    if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
      this.openKgWeightModal(this.fastSelectedItem, undefined, true);
      return;
    }
    this.navigateNextFastEntryFocus('SPECIAL_NOTE');
  }

  showFastAddNoteOption(val: string): boolean {
    const q = (val || '').trim().toLowerCase();
    if (!q || this.isSavingTableNote) return false;
    return !(this.cookingNotes || []).some((cn: any) => (cn.Cooking_Notes || '').toLowerCase().trim() === q);
  }

  addNewFastCookingNote(noteText: string): void {
    const cleanText = (noteText || '').trim();
    if (!cleanText) return;
    const upperText = cleanText.toUpperCase();

    const existing = (this.cookingNotes || []).find((cn: any) =>
      (cn.Cooking_Notes || '').trim().toUpperCase() === upperText
    );
    if (existing) {
      this.fastEntrySpecialNote = existing.Cooking_Notes;
      this.fastSpecialNoteDropdownOpen = false;
      if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
        this.openKgWeightModal(this.fastSelectedItem, undefined, true);
        return;
      }
      this.navigateNextFastEntryFocus('SPECIAL_NOTE');
      this.safeDetectChanges();
      return;
    }

    if (this.isSavingTableNote) return;
    this.isSavingTableNote = true;
    this.fastEntrySpecialNote = upperText;
    this.fastSpecialNoteDropdownOpen = false;

    const now = new Date().toISOString();
    const payload = {
      Cooking_Code: 'CN_' + Date.now(),
      Cooking_Notes: upperText,
      Is_Active: 'A',
      Created_By: this.currentCashierCode || 'admin',
      Created_On: now,
      Updated_By: this.currentCashierCode || 'admin',
      Updated_On: now
    };
    this.cookingNotesService.createCookingNotes(payload)
      .pipe(finalize(() => {
        this.isSavingTableNote = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          let parsedRes = res;
          if (typeof res === 'string') {
            try { parsedRes = JSON.parse(res); } catch (_) { }
          }
          if (parsedRes && parsedRes.status === false && !parsedRes.message?.includes('already exists')) {
            this.showToast(parsedRes.message || 'Cannot save cooking note', TOAST_DURATION_WARNING, 'warning');
            return;
          }

          const alreadyInList = (this.cookingNotes || []).some((cn: any) =>
            (cn.Cooking_Notes || '').trim().toUpperCase() === upperText
          );
          if (!alreadyInList) {
            const newNote = {
              Cooking_Code: parsedRes?.cooking_code || payload.Cooking_Code,
              Cooking_Notes: upperText,
              Is_Active: 'A'
            };
            this.cookingNotes = [newNote, ...(this.cookingNotes || [])];
          }
          this.onFastSpecialNoteInput();
          this.fastSpecialNoteDropdownOpen = false;
          this.showToast(`Note "${upperText}" added to master!`, TOAST_DURATION_DEFAULT, 'success');
          if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
            this.openKgWeightModal(this.fastSelectedItem, undefined, true);
            return;
          }
          this.navigateNextFastEntryFocus('SPECIAL_NOTE');
          this.safeDetectChanges();
        },
        error: (err: any) => {
          console.error('Failed to create cooking note:', err);
          this.showToast('Failed to save note to master.', TOAST_DURATION_WARNING, 'warning');
        }
      });
  }

  onTableNoteFocus(item: CartItem): void {
    this.activeTableNoteItem = item;
    this.filterTableCookingNotes(item.note || '');
  }

  onTableNoteInput(item: CartItem): void {
    this.activeTableNoteItem = item;
    this.filterTableCookingNotes(item.note || '');
  }

  onTableNoteBlur(item: CartItem): void {
    setTimeout(() => {
      if (this.activeTableNoteItem === item) {
        this.activeTableNoteItem = null;
        this.safeDetectChanges();
      }
    }, 200);
  }

  onTableNoteKeydown(item: CartItem, event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      const note = (item.note || '').trim();
      if (!note) {
        this.activeTableNoteItem = null;
        return;
      }
      const upper = note.toUpperCase();
      const exact = (this.cookingNotes || []).find((cn: any) =>
        (cn.Cooking_Notes || '').trim().toUpperCase() === upper
      );
      if (exact) {
        item.note = exact.Cooking_Notes;
        this.activeTableNoteItem = null;
        this.safeDetectChanges();
      } else if (this.showTableAddNoteOption(note)) {
        this.addNewTableCookingNote(item, note);
      } else {
        this.activeTableNoteItem = null;
        this.safeDetectChanges();
      }
    } else if (event.key === 'Escape') {
      this.activeTableNoteItem = null;
    }
  }

  filterTableCookingNotes(query: string): void {
    const q = (query || '').trim().toLowerCase();
    const source = this.cookingNotes || [];
    const seen = new Set<string>();
    const uniqueList: any[] = [];
    for (const cn of source) {
      const name = (cn.Cooking_Notes || '').trim();
      const upper = name.toUpperCase();
      if (!name || seen.has(upper)) continue;
      seen.add(upper);
      uniqueList.push(cn);
    }
    if (!q) {
      this.tableFilteredCookingNotes = uniqueList;
    } else {
      this.tableFilteredCookingNotes = uniqueList.filter((cn: any) =>
        (cn.Cooking_Notes || '').toLowerCase().includes(q)
      );
    }
  }

  selectTableCookingNote(item: CartItem, noteText: string): void {
    item.note = noteText;
    this.activeTableNoteItem = null;
    this.safeDetectChanges();
  }

  showTableAddNoteOption(val: string): boolean {
    const q = (val || '').trim().toLowerCase();
    if (!q || this.isSavingTableNote) return false;
    return !(this.cookingNotes || []).some((cn: any) => (cn.Cooking_Notes || '').toLowerCase().trim() === q);
  }

  addNewTableCookingNote(item: CartItem, noteText: string): void {
    const cleanText = (noteText || '').trim();
    if (!cleanText) return;
    const upperText = cleanText.toUpperCase();

    // 1. If already exists in local list, just select it and close
    const existing = (this.cookingNotes || []).find((cn: any) =>
      (cn.Cooking_Notes || '').trim().toUpperCase() === upperText
    );
    if (existing) {
      item.note = existing.Cooking_Notes;
      this.activeTableNoteItem = null;
      this.safeDetectChanges();
      return;
    }

    // 2. Prevent duplicate clicks / parallel in-flight saves
    if (this.isSavingTableNote) return;
    this.isSavingTableNote = true;

    // Immediately close dropdown and assign note to prevent repeated clicks
    item.note = upperText;
    this.activeTableNoteItem = null;
    this.safeDetectChanges();

    const now = new Date().toISOString();
    const payload = {
      Cooking_Code: 'CN_' + Date.now(),
      Cooking_Notes: upperText,
      Is_Active: 'A',
      Created_By: this.currentCashierCode || 'admin',
      Created_On: now,
      Updated_By: this.currentCashierCode || 'admin',
      Updated_On: now
    };
    this.cookingNotesService.createCookingNotes(payload)
      .pipe(finalize(() => {
        this.isSavingTableNote = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          let parsedRes = res;
          if (typeof res === 'string') {
            try { parsedRes = JSON.parse(res); } catch (_) { }
          }
          if (parsedRes && parsedRes.status === false && !parsedRes.message?.includes('already exists')) {
            this.showToast(parsedRes.message || 'Cannot save cooking note', TOAST_DURATION_WARNING, 'warning');
            return;
          }

          // Check again before unshifting to avoid duplicates
          const alreadyExists = (this.cookingNotes || []).some((cn: any) =>
            (cn.Cooking_Notes || '').trim().toUpperCase() === upperText
          );
          if (!alreadyExists) {
            const newNote = {
              Cooking_Code: parsedRes?.cooking_code || payload.Cooking_Code,
              Cooking_Notes: upperText,
              Is_Active: 'A'
            };
            this.cookingNotes = [newNote, ...(this.cookingNotes || [])];
          }
          this.filterTableCookingNotes('');
          this.showToast(`Note "${upperText}" added to master!`, TOAST_DURATION_DEFAULT, 'success');
          this.safeDetectChanges();
        },
        error: (err: any) => {
          console.error('Failed to create cooking note:', err);
          this.showToast('Failed to save note to master.', TOAST_DURATION_WARNING, 'warning');
        }
      });
  }

  isTableNoteOpenUp(item: CartItem): boolean {
    if (!item) return false;
    const idx = this.cart.indexOf(item);
    return idx >= 0 && idx >= (this.cart.length - 3) && this.cart.length >= 4;
  }

  isGroupWithActiveNote(group: any): boolean {
    if (!this.activeTableNoteItem || !group || !group.items) return false;
    return group.items.includes(this.activeTableNoteItem);
  }

  onFastSpecialNoteKeydown(event: KeyboardEvent): void {
    if (this.showKgWeightModal) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (this.handleFastEntryArrowNavigation(event, 'SPECIAL_NOTE')) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.fastSpecialNoteDropdownOpen = false;
      if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
        if (this.fastSpecialNoteInput) {
          this.fastSpecialNoteInput.nativeElement.blur();
        }
        this.openKgWeightModal(this.fastSelectedItem, undefined, true);
        return;
      }
      this.navigateNextFastEntryFocus('SPECIAL_NOTE');
      return;
    } else if (event.key === 'Tab') {
      if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
        event.preventDefault();
        event.stopPropagation();
        this.fastSpecialNoteDropdownOpen = false;
        if (this.fastSpecialNoteInput) {
          this.fastSpecialNoteInput.nativeElement.blur();
        }
        this.openKgWeightModal(this.fastSelectedItem, undefined, true);
        return;
      }
    }
  }

  onFastQtyKeydown(event: KeyboardEvent): void {
    if (this.handleFastEntryArrowNavigation(event, 'QTY')) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.isFastItemKg()) {
        const qVal = Number(this.fastEntryQty);
        if (!this.fastEntryQty || isNaN(qVal) || qVal <= 0) {
          this.fastEntryQty = 1;
        }
      }
      this.navigateNextFastEntryFocus('QTY');
      return;
    }

    if (event.key === 'F2') {
      if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
        event.preventDefault();
        this.openKgWeightModal(this.fastSelectedItem, undefined, true);
        return;
      }
    }

    // Disallow exponential characters 'e', 'E', '+', '-'
    if (['e', 'E', '+', '-'].includes(event.key)) {
      event.preventDefault();
      return;
    }

    // Decimal point validation: only allow '.' if selected item is KG
    if (event.key === '.' || event.key === 'Decimal') {
      if (!this.isFastItemKg()) {
        event.preventDefault();
        this.showToast('Decimal point allowed only for KG products', 1500, 'warning');
        return;
      }
      // If dot already exists in value, prevent duplicate dot
      const currentVal = String(this.fastEntryQty ?? '');
      if (currentVal.includes('.')) {
        event.preventDefault();
        return;
      }
    }

    // For non-KG products: if user presses '0' when current value is empty, 0, or selected:
    if (event.key === '0' && !this.isFastItemKg()) {
      const cur = String(this.fastEntryQty ?? '');
      const inputElem = this.fastQtyInput?.nativeElement;
      const isAllSelected = inputElem && inputElem.selectionStart === 0 && inputElem.selectionEnd === cur.length;
      if (!cur || cur === '0' || isAllSelected) {
        event.preventDefault();
        this.fastEntryQty = 1;
        if (inputElem) {
          inputElem.value = '1';
          inputElem.select();
        }
        return;
      }
    }
  }

  onFastQtyInput(event: any): void {
    if (!this.isFastItemKg()) {
      const rawVal = event?.target?.value;
      // Qty-a full-a delete pannaa kaaliyaave vidu (blur / Enter / Add-la 1 aagum)
      if (rawVal === '' || rawVal === null || rawVal === undefined) {
        return;
      }
      const numVal = Number(rawVal);
      if (rawVal === '0' || numVal === 0) {
        this.fastEntryQty = 1;
        if (event?.target) {
          event.target.value = '1';
        }
        return;
      }
      const strVal = String(this.fastEntryQty ?? '');
      if (strVal.includes('.')) {
        const intVal = parseInt(strVal.split('.')[0], 10);
        this.fastEntryQty = isNaN(intVal) || intVal <= 0 ? 1 : intVal;
        if (event?.target) {
          event.target.value = String(this.fastEntryQty);
        }
      }
    }
  }

  onFastQtyBlur(): void {
    if (!this.isFastItemKg()) {
      const numVal = Number(this.fastEntryQty);
      if (!this.fastEntryQty || isNaN(numVal) || numVal <= 0) {
        this.fastEntryQty = 1;
      }
    } else {
      if (this.fastEntryQty && Number(this.fastEntryQty) < 1 && Number(this.fastEntryQty) > 0) {
        this.fastEntryQty = this.formatClassicQty(this.fastEntryQty) as any;
      }
    }
  }

  /** Qty box-la focus / click aana ulla irukkura value full-a select aagum: type panna replace aagum */
  private selectFastQtyText(): void {
    if (this.isFastItemKg()) return;
    const el = document.getElementById('fastQtyInput') as HTMLInputElement | null;
    if (!el) return;
    setTimeout(() => { try { el.select(); } catch { } }, 0);
  }

  onFastQtyClick(): void {
    this.selectFastQtyText();
    if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
      this.openKgWeightModal(this.fastSelectedItem, undefined, true);
    }
  }

  private suppressFastQtyModal: boolean = false;
  private fastEntryKgPrompted: boolean = false;

  onFastQtyFocus(): void {
    this.selectFastQtyText();
    if (this.suppressFastQtyModal) return;
    if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem) && !this.showKgWeightModal) {
      this.openKgWeightModal(this.fastSelectedItem, undefined, true);
    }
  }

  onFastQtyDblClick(): void {
    if (this.fastSelectedItem && this.isKgUom(this.fastSelectedItem)) {
      this.openKgWeightModal(this.fastSelectedItem, undefined, true);
    }
  }

  onClassicCartQtyDblClick(item: CartItem): void {
    if (item && this.isKgUom(item)) {
      this.openKgWeightModal(item, item, false);
    }
  }


  onFastPriceKeydown(event: KeyboardEvent): void {
    if (this.handleFastEntryArrowNavigation(event, 'PRICE')) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const p = Number(this.fastEntryPrice);
      if (this.isOpenPriceItem(this.fastSelectedItem)) {
        if (this.fastEntryPrice === null || this.fastEntryPrice === undefined || isNaN(p) || p <= 0) {
          this.showToast('Please enter a valid price for this item.', TOAST_DURATION_WARNING, 'warning');
          if (this.fastPriceInput) {
            this.fastPriceInput.nativeElement.focus();
          }
          return;
        }
      }
      this.navigateNextFastEntryFocus('PRICE');
    }
  }

  onFastDiscountKeydown(event: KeyboardEvent): void {
    if (this.handleFastEntryArrowNavigation(event, 'DISCOUNT')) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.navigateNextFastEntryFocus('DISCOUNT');
    }
  }

  onFastTotalKeydown(event: KeyboardEvent): void {
    this.handleFastEntryArrowNavigation(event, 'TOTAL');
  }

  onFastAddBtnKeydown(event: KeyboardEvent): void {
    this.handleFastEntryArrowNavigation(event, 'ADD');
  }

  onFastDiscountNoteKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitFastEntry();
    }
  }

  get fastEntryTotalText(): string {
    if (!this.fastSelectedItem) return '₹ 0.00';
    const isOpenPrice = this.isOpenPriceItem(this.fastSelectedItem);
    const price = isOpenPrice
      ? (this.fastEntryPrice !== null && this.fastEntryPrice !== undefined && Number(this.fastEntryPrice) > 0 ? Number(this.fastEntryPrice) : 0)
      : (this.fastEntryPrice !== null && this.fastEntryPrice !== undefined && Number(this.fastEntryPrice) > 0 ? Number(this.fastEntryPrice) : this.getChannelSellingPrice(this.fastSelectedItem));
    let qty = Number(this.fastEntryQty);
    if (!this.isFastItemKg() && (isNaN(qty) || qty <= 0)) {
      qty = 1;
    } else if (isNaN(qty)) {
      qty = 1;
    }
    const disc = Math.max(0, Number(this.fastEntryDiscount) || 0);
    const total = Math.max(0, (price * qty) - disc);
    return '₹ ' + total.toFixed(2);
  }

  commitFastEntry(): void {
    if (!this.fastSelectedItem) {
      const bQuery = (this.fastBarcodeQuery || '').trim().toLowerCase();
      const sQuery = (this.fastSearchQuery || '').trim().toLowerCase();
      const match = (this.products || []).find((p: any) => {
        const b = (p.Barcode || '').trim().toLowerCase();
        const s = (p.Short_Name || '').trim().toLowerCase();
        const c = (p.Product_Code || '').trim().toLowerCase();
        const n = (p.Product_Name || '').trim().toLowerCase();
        if (bQuery && (b === bQuery || s === bQuery || c === bQuery)) return true;
        if (sQuery && (n === sQuery || s === sQuery || b === sQuery)) return true;
        return false;
      });
      if (match) {
        if (this.isLowStockBadgeEnabled && match.Is_Stock_Item === 'Y' && (match.Current_Stock || 0) <= 0) {
          this.showToast(`"${match.Product_Name}" is Out of Stock!`, 2000, 'warning');
          this.fastSearchQuery = '';
          this.fastBarcodeQuery = '';
          this.focusFastSearch();
          return;
        }
        this.fastSelectedItem = match;
        this.suppressFastQtyModal = false;
        this.fastEntryKgPrompted = false;
        this.fastEntryPrice = this.isOpenPriceItem(match) ? null : this.getChannelSellingPrice(match);
        if (this.isKgUom(match)) {
          this.openKgWeightModal(match, undefined, true);
          return;
        }
      } else {
        this.showToast('Please select a valid item first.', TOAST_DURATION_WARNING, 'warning');
        this.focusFastSearch();
        return;
      }
    }

    if (this.isKgUom(this.fastSelectedItem) && !this.fastEntryKgPrompted && !this.showKgWeightModal) {
      this.openKgWeightModal(this.fastSelectedItem, undefined, true);
      return;
    }

    let qty = Number(this.fastEntryQty);
    if (!this.isFastItemKg() && (isNaN(qty) || qty <= 0)) {
      qty = 1;
      this.fastEntryQty = 1;
    } else if (isNaN(qty) || qty <= 0) {
      this.showToast('Quantity must be greater than 0.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    let finalPrice: number;
    const isOpenPrice = this.isOpenPriceItem(this.fastSelectedItem);
    if (isOpenPrice) {
      const entered = Number(this.fastEntryPrice);
      if (this.fastEntryPrice === null || this.fastEntryPrice === undefined || isNaN(entered) || entered <= 0) {
        this.showToast('Please enter a valid price for this item.', TOAST_DURATION_WARNING, 'warning');
        if (this.fastPriceInput) {
          this.fastPriceInput.nativeElement.focus();
          this.fastPriceInput.nativeElement.select();
        }
        return;
      }
      finalPrice = entered;
    } else {
      finalPrice = (this.fastEntryPrice !== null && this.fastEntryPrice !== undefined && Number(this.fastEntryPrice) > 0)
        ? Number(this.fastEntryPrice)
        : this.getChannelSellingPrice(this.fastSelectedItem);
    }
    const disc = Math.max(0, Number(this.fastEntryDiscount) || 0);
    const discNote = (this.fastEntryDiscountNote || '').trim();

    this.addToCartWithDetails(this.fastSelectedItem, qty, (this.fastEntrySpecialNote || '').trim(), disc, discNote, finalPrice);

    this.fastSelectedItem = null;
    this.fastEntryKgPrompted = false;
    this.fastSearchQuery = '';
    this.fastBarcodeQuery = '';
    this.fastEntrySpecialNote = '';
    this.fastEntryQty = 1;
    this.fastEntryPrice = null;
    this.fastEntryDiscount = 0;
    this.fastEntryDiscountNote = '';
    this.fastSearchDropdownOpen = false;
    this.fastBarcodeDropdownOpen = false;

    // Explicitly blur any input like fastQtyInput
    if (typeof document !== 'undefined' && document.activeElement && typeof (document.activeElement as any).blur === 'function') {
      (document.activeElement as HTMLElement).blur();
    }

    this.safeDetectChanges();
    this.focusFastSearch();
    this.scrollCartToBottom();
  }

  addToCartWithDetails(product: any, qty: number = 1, note: string = '', disc: number = 0, discNote: string = '', customPrice?: number): void {
    if (this.isLowStockBadgeEnabled && product && product.Is_Stock_Item === 'Y' && (product.Current_Stock || 0) <= 0) {
      this.showToast(`"${product.Product_Name}" is Out of Stock!`, 2000, 'warning');
      return;
    }
    const isOpenPrice = this.isOpenPriceItem(product);
    const price = (customPrice !== undefined && customPrice !== null)
      ? Number(customPrice)
      : this.getChannelSellingPrice(product);

    // CRITICAL: Item only matches existing if SAME Product_Code AND SAME Selling_Price AND same note/disc
    const existingIndex = this.cart.findIndex(c =>
      c.Product_Code === product.Product_Code &&
      Number(c.Selling_Price) === Number(price) &&
      (c.note || '').trim() === note.trim() &&
      (c.discAmount || 0) === disc &&
      (c.discNote || '').trim() === discNote.trim() &&
      !c.isExisting
    );
    const itemTotal = price * qty;
    const discAmount = Math.min(itemTotal, Math.max(0, disc));
    const discPercent = itemTotal > 0 ? Math.round(((discAmount / itemTotal) * 100) * 100) / 100 : 0;

    if (existingIndex >= 0) {
      this.cart[existingIndex].qty = parseFloat((Number(this.cart[existingIndex].qty) + qty).toFixed(3));
      if (this.cart[existingIndex].discPercent) {
        const newTotal = this.cart[existingIndex].Selling_Price * this.cart[existingIndex].qty;
        this.cart[existingIndex].discAmount = Math.round(((newTotal * this.cart[existingIndex].discPercent!) / 100) * 100) / 100;
      }
    } else {
      const gstRate = resolveItemGstRate(product, this.gstMasterList || []);
      const isTaxable = (gstRate !== null && gstRate > 0) ? 'Y' : ((product.Is_Taxable || (product as any).is_taxable || 'Y').toString().toUpperCase() !== 'N' ? 'Y' : 'N');
      const isResolved = gstRate !== null && gstRate !== -1 && gstRate >= 0;
      const finalGst = isResolved ? gstRate : (gstRate === -1 ? (this.defaultGstSlabSetting || 5) : null);
      const finalGstName = isResolved ? `${gstRate}%` : (gstRate === -1 ? `${this.defaultGstSlabSetting || 5}%` : '!ERR');
      const newItem: CartItem = {
        Product_Code: product.Product_Code,
        Product_Name: product.Product_Name,
        Short_Name: product.Short_Name || product.Product_Name || '',
        Category_Name: product.Category_Name || '',
        Category_Code: product.Category_Code || '',
        Variant_Name: product.Variant_Name || '',
        Variant_Code: product.Variant_Code || '',
        Kitchen_Code: product.Kitchen_Code || (product as any).kitchen_Code || (product as any).kitchenCode || (this.products?.find((p: any) => p.Product_Code === product.Product_Code)?.Kitchen_Code) || '',
        UOM_Name: product.UOM_Name || 'NOS',
        UOM_Code: product.UOM_Code || (product as any).uom_Code || '',
        Decimal_Places: product.Decimal_Places !== undefined && product.Decimal_Places !== null ? Number(product.Decimal_Places) : undefined,
        Selling_Price: price,
        MRP_Price: product.MRP_Price || price,
        Is_Taxable: isTaxable,
        Gst_Name: finalGstName,
        GST_Percentage: finalGst,
        GST_Code: product.GST_Code || (product as any).Gst_Code || '',
        HSN_Code: product.HSN_Code || (product as any).Hsn_Code || '',
        qty: qty,
        note: note,
        showNoteInput: false,
        discAmount: discAmount,
        discPercent: discPercent,
        discNote: discNote,
        Sub_KOT_No: this.nextNewSubKotNo,
        Image_Url: product.Image_Url || (product as any).image_Url || (product as any).imageUrl || (product as any).Image || '',
        Is_Open_Price: isOpenPrice ? 'Y' : undefined
      };
      this.cart.push(newItem);
    }
    if (discAmount > 0) {
      this.isManualDiscountApplied = true;
      this.discountAmount = this.cart.reduce((sum, item) => sum + (Number(item.discAmount) || 0), 0);
    }
    this.updateCartQtyMap();
    this.safeDetectChanges();
    this.scrollCartToBottom();
  }

  getItemDisplayGst(item: CartItem): string {
    if (!item) return '0%';
    if (item.GST_Percentage === null || item.Gst_Name === '!ERR') {
      return '!ERR';
    }
    if (item.GST_Percentage !== null && item.GST_Percentage !== undefined && item.GST_Percentage > 0) {
      return `${item.GST_Percentage}%`;
    }
    if (item.Gst_Name && item.Gst_Name !== '!ERR' && !item.Gst_Name.includes('-1')) {
      const p = parseFloat(item.Gst_Name);
      if (!isNaN(p) && p > 0) return item.Gst_Name.includes('%') ? item.Gst_Name : `${item.Gst_Name}%`;
    }
    if (item.Is_Taxable === 'N' || (item as any).is_taxable === 'N') return '0%';
    if (item.GST_Percentage === 0) return '0%';
    return `${this.defaultGstSlabSetting || 5}%`;
  }

  updateItemQty(index: number, delta: number): void {
    if (index < 0 || index >= this.cart.length) return;
    const item = this.cart[index];
    if (item.isExisting) {
      this.showToast('Saved KOT items cannot be changed directly.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    const newQty = (Number(item.qty) || 1) + delta;
    if (newQty <= 0) {
      this.removeFromCart(item);
    } else {
      item.qty = newQty;
      this.updateCartQtyMap();
      this.safeDetectChanges();
    }
  }

  formatClassicQty(qty: number | string | null | undefined): string {
    if (qty == null || qty === '') return '';
    const num = Number(qty);
    if (isNaN(num)) return String(qty);
    if (num > 0 && num < 1) {
      const s = String(parseFloat(num.toFixed(3)));
      return s.startsWith('0.') ? s.substring(1) : s;
    }
    return String(parseFloat(num.toFixed(3)));
  }

  onClassicTableQtyKeydown(event: KeyboardEvent, item: CartItem): void {
    if (['e', 'E', '+', '-'].includes(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === '.' || event.key === 'Decimal') {
      if (!this.isItemKgUom(item)) {
        event.preventDefault();
        this.showToast('Decimal point allowed only for KG products', 1500, 'warning');
        return;
      }
      const val = (event.target as HTMLInputElement)?.value || '';
      if (val.includes('.')) {
        event.preventDefault();
      }
    }
  }

  updateClassicItemQty(item: CartItem, delta: number): void {
    if (!item) return;
    if (item.isExisting) {
      this.showToast('Saved KOT items cannot be changed directly.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    const current = Number(item.qty) || 1;
    const isKg = this.isItemKgUom(item);
    const step = isKg ? 0.100 : 1;
    const minVal = isKg ? 0.001 : 1;
    if (delta < 0 && current <= minVal) {
      item.qty = minVal;
      return;
    }
    item.qty = isKg ? parseFloat((current + (delta > 0 ? step : -step)).toFixed(3)) : Math.max(1, current + delta);
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    this.safeDetectChanges();
  }

  onClassicItemQtyInputChange(item: CartItem, event: any): void {
    if (!item || item.isExisting) return;
    let rawVal = event?.target?.value;
    if (rawVal === '' || rawVal === null || rawVal === undefined) {
      return;
    }
    const isKg = this.isItemKgUom(item);
    if (!isKg && String(rawVal).includes('.')) {
      rawVal = String(rawVal).split('.')[0] || '1';
      if (event?.target) event.target.value = rawVal;
    }
    const val = isKg ? parseFloat(rawVal) : parseInt(rawVal, 10);
    const minVal = isKg ? 0.001 : 1;
    if (isNaN(val) || val < minVal) {
      item.qty = minVal;
    } else {
      item.qty = isKg ? parseFloat(val.toFixed(3)) : val;
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    this.safeDetectChanges();
  }

  onClassicItemQtyInputBlur(item: CartItem, event: any): void {
    if (!item || item.isExisting) return;
    let rawVal = event?.target?.value;
    const isKg = this.isItemKgUom(item);
    if (!isKg && rawVal && String(rawVal).includes('.')) {
      rawVal = String(rawVal).split('.')[0] || '1';
    }
    const val = isKg ? parseFloat(rawVal) : parseInt(rawVal, 10);
    const minVal = isKg ? 0.001 : 1;
    if (isNaN(val) || val < minVal) {
      item.qty = minVal;
    } else {
      item.qty = isKg ? parseFloat(val.toFixed(3)) : val;
    }
    if (event?.target) {
      event.target.value = isKg ? this.formatClassicQty(item.qty) : String(item.qty);
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    this.safeDetectChanges();
  }

  onClassicItemDiscountAmountChange(item: CartItem, event: any): void {
    if (!item) return;
    if (item.isExisting) {
      this.showToast('Saved KOT items cannot be changed directly.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    const rawVal = event?.target?.value ?? '';
    item.discAmountDisplay = rawVal;
    let amt = parseFloat(rawVal);
    if (isNaN(amt) || amt < 0) amt = 0;
    const itemSub = item.Selling_Price * item.qty;
    if (amt > itemSub) amt = itemSub;
    item.discAmount = amt;
    item.discPercent = itemSub > 0 ? Math.round(((amt / itemSub) * 100) * 100) / 100 : 0;
    this.isManualDiscountApplied = true;
    this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
    this.safeDetectChanges();
  }

  /** Allow rate change ON: bill-la item rate maathuradhu (indha bill-ku mattum, product master maaraadhu) */
  // onClassicItemPriceChange(item: CartItem, event: any): void {
  //   if (!item || item.isExisting) return;
  //   const rawVal = event?.target?.value ?? '';
  //   (item as any).priceDisplay = rawVal;
  //   const price = parseFloat(rawVal);
  //   if (isNaN(price) || price < 0) return;
  //   if ((item as any).Original_Price === undefined) (item as any).Original_Price = item.Selling_Price;
  //   item.Selling_Price = Math.round(price * 100) / 100;
  //   (item as any).Price_Edited = item.Selling_Price !== (item as any).Original_Price;
  //   const itemSub = item.Selling_Price * item.qty;
  //   if ((item.discAmount || 0) > itemSub) {
  //     item.discAmount = itemSub;
  //     item.discPercent = itemSub > 0 ? 100 : 0;
  //   } else if (item.discAmount) {
  //     item.discPercent = itemSub > 0 ? Math.round(((item.discAmount / itemSub) * 100) * 100) / 100 : 0;
  //   }
  //   this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
  //   this.safeDetectChanges();
  // }


  onClassicItemPriceChange(item: CartItem, event: any): void {
    if (!item || item.isExisting) return;
    const rawVal = event?.target?.value ?? '';
    (item as any).priceDisplay = rawVal;
    const price = parseFloat(rawVal);
    if (isNaN(price) || price < 0) return;

    if ((item as any).Original_Price === undefined) {
      (item as any).Original_Price = item.Selling_Price;
    }
    item.Selling_Price = Math.round(price * 100) / 100;

    // Rate edit pannitta -> indha bill-ku lock (compare pannaama)
    (item as any).Price_Edited = true;
    (item as any).Rate_Locked = true;

    const itemSub = item.Selling_Price * item.qty;
    if ((item.discAmount || 0) > itemSub) {
      item.discAmount = itemSub;
      item.discPercent = itemSub > 0 ? 100 : 0;
    } else if (item.discAmount) {
      item.discPercent = itemSub > 0 ? Math.round(((item.discAmount / itemSub) * 100) * 100) / 100 : 0;
    }
    this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
    this.safeDetectChanges();
  }


  // onClassicItemPriceBlur(item: CartItem, event: any): void {
  //   if (!item) return;
  //   delete (item as any).priceDisplay;
  //   if (event?.target) event.target.value = (item.Selling_Price || 0).toFixed(2);
  //     this.updateCartQtyMap();
  //   this.safeDetectChanges();
  // }

  onClassicItemPriceBlur(item: CartItem, event: any): void {
    if (!item) return;
    delete (item as any).priceDisplay;
    if ((item as any).Rate_Locked) {
      item.MRP_Price = item.Selling_Price;   // receipt/print-la edited rate
    }
    if (event?.target) event.target.value = (item.Selling_Price || 0).toFixed(2);
    this.updateCartQtyMap();
    this.safeDetectChanges();
  }

  /** Rate box-la Up/Down arrow: value maathaama mela / keela item-oda rate box-ku focus poga */
  onRateInputKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

    // number input-oda default up/down value change-a niruthu
    event.preventDefault();
    event.stopPropagation();

    const current = event.target as HTMLInputElement;
    const all = Array.from(document.querySelectorAll<HTMLInputElement>('.cart-item__rate-input'))
      .filter(el => !el.disabled && el.getBoundingClientRect().width > 0);   // visible inputs mattum
    if (all.length === 0) return;

    const idx = all.indexOf(current);
    if (idx === -1) return;

    const nextIdx = event.key === 'ArrowDown'
      ? Math.min(idx + 1, all.length - 1)   // keela irukkura item
      : Math.max(idx - 1, 0);               // mela irukkura item

    const target = all[nextIdx];
    if (target && target !== current) {
      target.focus();
      target.select();
      target.scrollIntoView({ block: 'nearest' });
    }
  }


  onClassicItemDiscountBlur(item: CartItem, event: any): void {
    if (!item) return;
    delete item.discAmountDisplay;
    if (event?.target) {
      event.target.value = (item.discAmount || 0).toFixed(2);
    }
    this.safeDetectChanges();
  }

  // â”€â”€ SweetAlert Custom Confirmation Modal State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // State lives in SweetAlertService. These getters expose it to the template
  // exactly as before â€” the HTML template does NOT change at all.
  get showSweetAlert() { return this.sweetAlertSvc.showAlert; }
  get sweetAlertTitle() { return this.sweetAlertSvc.title; }
  get sweetAlertText() { return this.sweetAlertSvc.text; }
  get sweetAlertIcon() { return this.sweetAlertSvc.icon; }
  get sweetAlertConfirmText() { return this.sweetAlertSvc.confirmText; }
  get sweetAlertCancelText() { return this.sweetAlertSvc.cancelText; }
  get sweetAlertCancelCallback() { return this.sweetAlertSvc.cancelCallback; }

  /**
   * Opens the custom SweetAlert confirmation modal.
   * State is managed by SweetAlertService â€” template binds via getters above.
   * @param config  Title, text, icon, button labels and confirm/cancel callbacks
   */
  openSweetAlert(config: SweetAlertConfig) {
    this.sweetAlertSvc.open(config, () => this.safeDetectChanges());
  }

  onSweetAlertConfirm() {
    this.sweetAlertSvc.confirm(() => this.safeDetectChanges());
  }

  /**
   * Cancels the active SweetAlert dialog.
   */
  onSweetAlertCancel() {
    this.sweetAlertSvc.cancel(() => this.safeDetectChanges());
  }

  /**
   * Dismisses the active SweetAlert dialog via X / backdrop without triggering onCancel.
   */
  onSweetAlertDismiss() {
    this.sweetAlertSvc.dismiss(() => this.safeDetectChanges());
  }

  private isSessionRestored = false;

  /**
   * Toggles Kiosk mode state.
   */
  toggleKioskMode(): void {
    this.isKioskMode = !this.isKioskMode;
    this.safeDetectChanges();
  }

  /**
   * Enters or exits browser fullscreen mode.
   * Uses vendor-prefix fallbacks for maximum compatibility.
   * Orientation lock to landscape is attempted after entering fullscreen
   * (wrapped in its own try/catch so a failure does not affect fullscreen state).
   */
  async toggleFullscreen(): Promise<void> {
    const doc = document as any;
    const el = document.documentElement as any;

    if (!this.isFullscreen) {
      // --- Enter fullscreen ---
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else if (el.mozRequestFullScreen) {
          await el.mozRequestFullScreen();
        } else if (el.msRequestFullscreen) {
          await el.msRequestFullscreen();
        }
        // Attempt landscape lock â€” failure must not affect fullscreen itself
        try {
          if (screen.orientation && typeof (screen.orientation as any).lock === 'function') {
            await (screen.orientation as any).lock('landscape');
          }
        } catch (orientErr) {
          console.warn('Orientation lock failed (non-fatal):', orientErr);
        }
      } catch (err) {
        console.error('Failed to enter fullscreen:', err);
      }
    } else {
      // --- Exit fullscreen ---
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else if (doc.mozCancelFullScreen) {
          await doc.mozCancelFullScreen();
        } else if (doc.msExitFullscreen) {
          await doc.msExitFullscreen();
        }
      } catch (err) {
        console.error('Failed to exit fullscreen:', err);
      }
    }













  }

  toggleNotificationSection(): void {
    this.isNotificationOpen = !this.isNotificationOpen;
    if (!this.isNotificationOpen) {
      this.isNotificationExpanded = false;
    }
    this.safeDetectChanges();
  }

  toggleNotificationExpand(): void {
    this.isNotificationExpanded = !this.isNotificationExpanded;
    this.safeDetectChanges();
  }

  markAsDone(note: any): void {
    this.notifications = this.notifications.filter(n => n !== note);
    this.playSuccessSound();
    this.showToast(`KOT ${note.kotNo} marked as done.`, 2000, 'success');
    this.safeDetectChanges();
  }

  /**
   * Sets mobile cart to visible.
   */
  openMobileCart(): void {
    this.isMobileCartOpen = true;
    this.safeDetectChanges();
  }

  openMobileCheckout(): void {
    this.isMobileCheckoutOpen = true;
    this.safeDetectChanges();
  }

  closeMobileCheckout(): void {
    this.isMobileCheckoutOpen = false;
    this.safeDetectChanges();
  }

  toggleMobileCheckout(): void {
    this.isMobileCheckoutOpen = !this.isMobileCheckoutOpen;
    this.safeDetectChanges();
  }

  openMobileQuickActions(): void {
    this.isMobileQuickActionsOpen = true;
    this.safeDetectChanges();
  }

  closeMobileQuickActions(): void {
    this.isMobileQuickActionsOpen = false;
    this.safeDetectChanges();
  }

  toggleMobileQuickActions(): void {
    this.isMobileQuickActionsOpen = !this.isMobileQuickActionsOpen;
    this.safeDetectChanges();
  }

  isKitchenDrawerOpen = false;
  isClosingKitchen = false;
  kitchenActiveOrders: any[] = [];
  kitchenTimerInterval: any = null;

  openKitchenDrawer(): void {
    this.isKitchenDrawerOpen = true;
    this.isClosingKitchen = false;
    this.loadActiveKOTDetails();
    this.kitchenActiveOrders = this.computeKitchenActiveOrders();
    this.startKitchenTimer();
    this.safeDetectChanges();
  }

  closeKitchenDrawer(): void {
    this.isClosingKitchen = true;
    this.stopKitchenTimer();
    this.safeDetectChanges();

    setTimeout(() => {
      this.isKitchenDrawerOpen = false;
      this.isClosingKitchen = false;
      this.safeDetectChanges();
    }, 220); // 220ms matches exiting animation duration
  }

  loadActiveKOTDetails(): void {
    if (!Array.isArray(this.rawKotRecords)) return;

    // Use isActiveKot() helper â€” replaces the 5-line status filter duplicate
    const activeKots = this.rawKotRecords.filter(k => this.isActiveKot(k));

    activeKots.forEach((kot: any) => {
      if (!kot.Items || kot.Items.length === 0) {
        this.posService.getKOTById(kot.KOT_Id).subscribe({
          next: (res: any) => {
            const dataObj = res?.data || res;
            if (dataObj?.main) {
              (kot as any).Chair_Names = (kot as any).Chair_Names || dataObj.main.Chair_Names || '';
              (kot as any).Sub_Bill_Group = (kot as any).Sub_Bill_Group || dataObj.main.Sub_Bill_Group || 'A';
              (kot as any).Guest_Count = (kot as any).Guest_Count || dataObj.main.Guest_Count || 1;
            }
            const details = this.dropEditReplaced(dataObj?.details || dataObj?.Details);
            if (details) {
              kot.Items = details.map((i: any) => ({
                Product_Code: i.Product_Code,
                Product_Name: i.Product_Name,
                Variant_Name: i.Variant_Name || '',
                Kitchen_Code: i.Kitchen_Code || '',
                Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Is_Active: (i.Is_Active || 'A').toUpperCase(),
                Qty: parseFloat(i.Qty) || 0,
                qty: parseFloat(i.Qty) || 0,
                Selling_Price: parseFloat(i.Rate) || 0,
                totalAmount: parseFloat(i.Amount) || 0,
                Sub_KOT_No: this.parseSubKotNo(i)
              }));
              this.kitchenActiveOrders = this.computeKitchenActiveOrders();
              this.safeDetectChanges();
            }
          },
          error: (err) => {
            console.error(`Failed to load items for active KOT ${kot.KOT_Id}:`, err);
          }
        });
      }
    });
  }

  startKitchenTimer(): void {
    this.stopKitchenTimer();
    // â”€â”€ PERFORMANCE FIX â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Previously: loadActiveKOTDetails() (which makes API calls) was inside this
    // 1-second interval â€” causing up to 600 API calls/min with 10 active KOTs!
    //
    // Fix: The timer ONLY re-computes the kitchen view from already-loaded
    // rawKotRecords data (pure CPU computation, zero network calls).
    //
    // loadActiveKOTDetails() (the API-fetching version) is still called:
    //   - When openKitchenDrawer() is triggered (on-demand load)
    //   - Via SignalR events (real-time push from kitchen)
    // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    this.kitchenTimerInterval = setInterval(() => {
      this.kitchenActiveOrders = this.computeKitchenActiveOrders();
      this.safeDetectChanges();
    }, 1000);
  }

  stopKitchenTimer(): void {
    if (this.kitchenTimerInterval) {
      clearInterval(this.kitchenTimerInterval);
      this.kitchenTimerInterval = null;
    }
  }

  parseCreatedTime(createdTimeStr: any): Date | null {
    if (!createdTimeStr) return null;
    if (createdTimeStr instanceof Date) return createdTimeStr;
    const str = String(createdTimeStr).trim();
    if (!str) return null;

    const now = new Date();

    // 1. ISO format strings like '2026-09-07T10:27:24' or standard 'YYYY-MM-DD ...'
    if (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str)) {
      const normalized = str.includes('T') ? str : str.replace(' ', 'T');
      const d = new Date(normalized);
      if (!isNaN(d.getTime())) return d;
    }

    // 2. Delimited formats (DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD, DD-MM-YYYY, etc.)
    const isPM = /pm/i.test(str);
    const isAM = /am/i.test(str);
    const cleanStr = str.replace(/am|pm/gi, '').trim();

    const parts = cleanStr.split(/[ T]/);
    if (parts.length >= 2) {
      const datePart = parts[0];
      const timePart = parts[1];

      const dateSep = datePart.includes('-') ? '-' : (datePart.includes('/') ? '/' : (datePart.includes('.') ? '.' : ''));
      if (dateSep) {
        const dParts = datePart.split(dateSep).map(x => parseInt(x, 10));
        if (dParts.length === 3 && dParts.every(x => !isNaN(x))) {
          const tParts = timePart.split(':').map(x => parseInt(x, 10));
          let hour = tParts.length > 0 ? (tParts[0] || 0) : 0;
          const minute = tParts.length > 1 ? (tParts[1] || 0) : 0;
          const second = tParts.length > 2 ? (tParts[2] || 0) : 0;

          if (isPM && hour < 12) hour += 12;
          if (isAM && hour === 12) hour = 0;

          let cand1: Date | null = null;
          let cand2: Date | null = null;

          if (dParts[0] > 1000) {
            // YYYY-MM-DD or YYYY/MM/DD
            cand1 = new Date(dParts[0], dParts[1] - 1, dParts[2], hour, minute, second);
          } else {
            const year = dParts[2] < 100 ? (2000 + dParts[2]) : dParts[2];
            const n1 = dParts[0];
            const n2 = dParts[1];

            // Candidate 1: DD/MM/YYYY (Indian / European)
            if (n2 >= 1 && n2 <= 12 && n1 >= 1 && n1 <= 31) {
              cand1 = new Date(year, n2 - 1, n1, hour, minute, second);
            }

            // Candidate 2: MM/DD/YYYY (US / Cloud Server default)
            if (n1 >= 1 && n1 <= 12 && n2 >= 1 && n2 <= 31) {
              cand2 = new Date(year, n1 - 1, n2, hour, minute, second);
            }
          }

          // If both candidates are syntactically valid (e.g. 07/09 vs 09/07):
          // Pick the one closest to current time (active restaurant table/order)
          if (cand1 && cand2 && !isNaN(cand1.getTime()) && !isNaN(cand2.getTime())) {
            const diff1 = Math.abs(now.getTime() - cand1.getTime());
            const diff2 = Math.abs(now.getTime() - cand2.getTime());
            return diff1 <= diff2 ? cand1 : cand2;
          }

          if (cand1 && !isNaN(cand1.getTime())) return cand1;
          if (cand2 && !isNaN(cand2.getTime())) return cand2;
        }
      }
    }

    // 3. Fallback standard Date parse
    let d = new Date(str);
    if (!isNaN(d.getTime())) return d;

    // 4. Time only string e.g. '10:15:00' or '10:15 AM'
    const timeMatches = str.match(/(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?\s*(am|pm)?/i);
    if (timeMatches) {
      let hour = parseInt(timeMatches[1], 10);
      const minute = parseInt(timeMatches[2], 10);
      const second = timeMatches[3] ? parseInt(timeMatches[3], 10) : 0;
      const ampm = timeMatches[4]?.toLowerCase();
      if (ampm === 'pm' && hour < 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, second);
    }

    return null;
  }

  getKotElapsedSeconds(createdTimeStr: string): number {
    if (!createdTimeStr) return 0;
    const createdTime = this.parseCreatedTime(createdTimeStr);
    if (!createdTime) return 0;
    const now = new Date();
    return Math.max(0, Math.floor((now.getTime() - createdTime.getTime()) / 1000));
  }

  getKotProgressPercent(seconds: number): number {
    const limit = 180; // 3 minutes limit
    return Math.min(100, Math.floor((seconds / limit) * 100));
  }

  getKotTimerColorClass(seconds: number): string {
    if (seconds < 90) return 'timer-green';      // < 1.5 mins
    if (seconds < 150) return 'timer-yellow';    // 1.5 to 2.5 mins
    return 'timer-red';                         // > 2.5 mins (delayed or nearing limit)
  }

  formatElapsedTimer(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')} / 03:00`;
  }

  formatOrderTime(timeStr: string): string {
    if (!timeStr) return '';
    const dateObj = this.parseCreatedTime(timeStr);
    if (!dateObj) return '';
    let hours = dateObj.getHours();
    const minutes = dateObj.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // the hour '0' should be '12'
    const minutesStr = minutes < 10 ? '0' + minutes : minutes;
    return `${hours}:${minutesStr} ${ampm}`;
  }

  getTableElapsedMinutes(timeStr: string): string {
    if (!timeStr) return '0 mins';
    const dateObj = this.parseCreatedTime(timeStr);
    if (!dateObj) return '0 mins';
    const now = new Date();
    const diffMs = now.getTime() - dateObj.getTime();
    if (isNaN(diffMs) || diffMs < 0) return '0 mins';
    const diffMins = Math.floor(diffMs / 60000);
    return `${diffMins} mins`;
  }

  formatShortKotNo(kotNo: string): string {
    if (!kotNo) return '';
    const parts = kotNo.split('_');
    if (parts.length > 0) {
      const lastPart = parts[parts.length - 1];
      if (/^\d+$/.test(lastPart)) {
        return `KOT-${lastPart}`;
      }
    }
    return kotNo;
  }

  computeKitchenActiveOrders(): any[] {
    try {
      const grouped: { [kitchenCode: string]: { kitchenName: string; orders: any[] } } = {};
      if (!Array.isArray(this.rawKotRecords)) return [];

      // Use isActiveKot() helper â€” replaces the 5-line status filter duplicate
      const activeKots = this.rawKotRecords.filter(k => this.isActiveKot(k));

      activeKots.forEach((kot: any) => {
        if (!kot) return;
        const items = kot.Items || [];
        const itemsByKitchen: { [kitchenCode: string]: any[] } = {};

        items.forEach((item: any) => {
          if (!item) return;
          const itemStatus = item.Status || 'ORDERED';
          if (itemStatus !== 'SERVED') {
            const kCode = item.Kitchen_Code || 'GENERAL';
            if (!itemsByKitchen[kCode]) {
              itemsByKitchen[kCode] = [];
            }
            itemsByKitchen[kCode].push(item);
          }
        });

        Object.keys(itemsByKitchen).forEach(kCode => {
          const kitchenItems = itemsByKitchen[kCode];
          if (kitchenItems.length === 0) return;

          const kt = Array.isArray(this.kitchens) ? this.kitchens.find((k: any) => k && k.Kitchen_Code === kCode) : null;
          const kitchenName = kt ? kt.Kitchen_Name : (kCode === 'GENERAL' ? 'General Kitchen' : kCode);

          if (!grouped[kCode]) {
            grouped[kCode] = { kitchenName, orders: [] };
          }

          const createdTimeStr = kot.KOT_Date || kot.Created_On || '';

          grouped[kCode].orders.push({
            KOT_Id: kot.KOT_Id,
            KOT_No: kot.KOT_No || ('KOT-' + kot.KOT_Id),
            Customer_Name: kot.Customer_Name || 'Walk-In',
            Table_Name: kot.Table_Name || 'Takeaway',
            Created_Time: createdTimeStr,
            Items: kitchenItems
          });
        });
      });

      return Object.values(grouped);
    } catch (e) {
      console.error("Error computing kitchen active orders:", e);
      return [];
    }
  }

  /**
   * Closes mobile cart.
   */
  closeMobileCart(): void {
    this.isMobileCartOpen = false;
    this.safeDetectChanges();
  }

  // â”€â”€ Recent & Held Orders (session) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  recentOrders: RecentOrder[] = [];
  placedOrders: PlacedOrder[] = [];
  heldOrders: HeldOrder[] = [];
  private tokenCounter = 100;

  // â”€â”€ Modals â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  showOrderSuccessModal = false;
  showKdsTestModal = false;
  kdsSentItems: any[] = [];
  cookingNotes: any[] = [];
  filteredCookingNotes: any[] = [];
  activeNoteItem: any = null;
  tempNoteValue = '';
  lastOrderToken = 0;
  lastOrderId = '';

  showAddCustomerModal = false;
  newCustomer = { Customer_Name: '', Phone_No: '' };

  showProductDetailModal = false;
  selectedProduct: any = null;
  selectedProductQty = 1;

  showPrintReceiptModal = false;
  showInvoiceModal = false;

  private subscriptions = new Subscription();

  // ── Cashier / Staff Shift Tracking State ─────────────────────────────
  isShiftSummaryModalOpen = false;
  isShiftSummaryLoading = false;
  isShiftSummaryRefreshing = false;
  shiftStats: ShiftStats | any = null;
  shiftDurationText = '';
  private shiftIntervalTimer: any = null;
  private shiftSummaryPollTimer: any = null;

  // ── Till & Shift Register State (Phase 4) ─────────────────────────────
  isCounterSelectionModalOpen = false;
  isOpenShiftModalOpen = false;
  sessionConflictBlocked = false;
  isCashDropModalOpen = false;
  isCloseShiftModalOpen = false;
  isShiftActionLoading = false;
  activeTillCode = '';
  activeTillName = '';
  activeShift: ActiveShiftInfo | null = null;
  shiftXReportData: ShiftSummaryData | any = null;
  openingFloatAmount: number = 0;
  cashTxnType: 'CASH_IN' | 'CASH_OUT' | 'DROP' | 'FLOAT_ADD' = 'CASH_IN';
  cashTxnAmount: number = 0;
  cashTxnReason: string = 'Petty Cash';
  cashTxnRemarks: string = '';
  closingPhysicalCash: number = 0;
  closingShiftRemarks: string = '';

  // ── Dynamic Multi-Currency Denomination State (Phase 1) ──
  activeDenominations: any[] = [];
  denominationCounts: { [key: number]: number } = {};
  isLoadingDenominations: boolean = false;

  // ── 5-Tier Shift Master Selection State ──
  availableShifts: AvailableShiftDto[] = [];
  selectedShiftCode: string = '';
  selectedShiftName: string = '';
  isLoadingAvailableShifts = false;

  // ── Live Counter-wise Today's Bill Count ──
  todayCounterBillCount: number = 0;
  isLoadingTodayCounterBillCount: boolean = false;

  // ── POS header info (api/poscounter/headerinfo) ──
  /** Adutha bill number (preview; save aagumbodhu SP thaan real number podum) */
  headerNextBillNo: string = '';
  headerLastBillNo: string = '';
  headerBranchBillCount: number = 0;
  headerShiftBillCount: number = 0;
  /** headerinfo API work aagudhaa (DB patch 11 run aagirundha true) */
  posCounterApiReady: boolean = false;

  // ── Salesman (Cake Park style): counter-la yaar sales pannuraanga ──
  activeSalesmanCode: string = '';
  activeSalesmanName: string = '';
  isSalesmanModalOpen: boolean = false;
  salesmanList: any[] = [];
  salesmanLoading: boolean = false;
  salesmanSaving: boolean = false;
  salesmanSearch: string = '';
  /** Indha till-ku salesman popup already auto-open aachaa (thirumba thirumba varakoodaadhu) */
  private salesmanPromptedForTill: string = '';

  get filteredSalesmen(): any[] {
    const q = (this.salesmanSearch || '').trim().toUpperCase();
    if (!q) return this.salesmanList;
    return this.salesmanList.filter(e =>
      String(e.Employee_Name || '').toUpperCase().includes(q) ||
      String(e.Employee_Code || '').toUpperCase().includes(q) ||
      String(e.Phone_No || '').includes(q));
  }

  /**
   * Counter select + shift open aagirundha mattum billing (products) kaatum.
   * Counter popup-ah select pannaama Close pannaa products varaadhu.
   */
  get isCounterReady(): boolean {
    const till = this.activeTillCode || '';
    return !!(this.activeShift && this.activeShift.Shift_Id)
      && !!till && till !== 'C0000' && till !== 'DEFAULT'
      && !this.sessionConflictBlocked;
  }

  /** Header profile menu (click panna Logout varum) */
  isProfileMenuOpen: boolean = false;
  profileMenuTop: number = 64;
  profileMenuRight: number = 12;

  /** Profile button keela menu: screen position calculate panni fixed-aa kaatum (Modern / Classic rendu view-layum) */
  toggleProfileMenu(event: MouseEvent): void {
    event.stopPropagation();
    if (this.isProfileMenuOpen) {
      this.isProfileMenuOpen = false;
      this.detachProfileOutsideListener();
      this.safeDetectChanges();
      return;
    }
    const btn = event.currentTarget as HTMLElement | null;
    if (btn) {
      const r = btn.getBoundingClientRect();
      this.profileMenuTop = Math.round(r.bottom + 8);
      this.profileMenuRight = Math.max(8, Math.round(window.innerWidth - r.right));
    }
    this.isProfileMenuOpen = true;
    this.attachProfileOutsideListener();
    this.safeDetectChanges();
  }

  /** Veliya enga click pannaalum (vera button stopPropagation pannaalum) profile menu close aaganum -> capture phase listener */
  private profileOutsideHandler: ((e: Event) => void) | null = null;
  private attachProfileOutsideListener(): void {
    this.detachProfileOutsideListener();
    this.profileOutsideHandler = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (e.type !== 'keydown' && target && target.closest && target.closest('.pos-profile')) return; // profile button / menu ulla click
      this.closeProfileMenuOnOutsideClick();
    };
    setTimeout(() => {
      if (this.profileOutsideHandler) {
        document.addEventListener('pointerdown', this.profileOutsideHandler, true);
        document.addEventListener('keydown', this.profileOutsideHandler, true);
      }
    });
  }
  private detachProfileOutsideListener(): void {
    if (this.profileOutsideHandler) {
      document.removeEventListener('pointerdown', this.profileOutsideHandler, true);
      document.removeEventListener('keydown', this.profileOutsideHandler, true);
      this.profileOutsideHandler = null;
    }
  }

  @HostListener('document:click')
  closeProfileMenuOnOutsideClick(): void {
    if (this.isProfileMenuOpen) {
      this.isProfileMenuOpen = false;
      this.detachProfileOutsideListener();
      this.safeDetectChanges();
    }
  }

  /** All Orders (Billed): indha counter-la pottha bill-aa */
  private isBillOfActiveCounter(o: any): boolean {
    const till = (this.activeTillCode || '').trim();
    const tillName = (this.activeTillName || '').trim().toUpperCase();
    const billTill = String(o?.Bill_Till_Code || o?.Till_Code || '').trim();
    if (billTill) return billTill === till;
    const billCounterName = String(o?.Bill_Counter_Name || '').trim().toUpperCase();
    if (billCounterName) return !!tillName && billCounterName === tillName;
    return false;
  }

  /** Header "Cash Reg" = active shift code */
  get headerCashRegNo(): string {
    const s: any = this.activeShift;
    if (!s) return '';
    return s.Shift_Code || (s.Shift_No ? ('SHIFT-' + s.Shift_No) : (s.Shift_Id ? ('#' + s.Shift_Id) : ''));
  }

  /** Header "Cashier:" = login panna employee */
  get headerCashierName(): string {
    return this.currentCashierName || this.authService.userName || 'Cashier';
  }

  openSalesmanModal(): void {
    if (!this.activeTillCode || this.activeTillCode === 'C0000' || this.activeTillCode === 'DEFAULT') {
      this.showToast('Please select your cash counter first', TOAST_DURATION_WARNING, 'warning');
      this.openCounterModalFromPos();
      return;
    }
    this.isSalesmanModalOpen = true;
    this.salesmanSearch = '';
    this.salesmanLoading = true;
    const bCode = this.selectedBranchCode || localStorage.getItem('POS_Branch_Code') || DEFAULT_BRANCH_CODE;
    this.posCounterService.getSalesmen(bCode).subscribe({
      next: (res: any) => {
        this.salesmanLoading = false;
        this.salesmanList = Array.isArray(res?.data) ? res.data : [];
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.salesmanLoading = false;
        this.salesmanList = [];
        this.showToast(err?.error?.message || 'Could not load salesmen. Please run DB patch 11 and restart the API.', TOAST_DURATION_WARNING, 'error');
        this.safeDetectChanges();
      }
    });
    this.safeDetectChanges();
  }

  closeSalesmanModal(): void {
    this.isSalesmanModalOpen = false;
    this.safeDetectChanges();
  }

  selectSalesman(emp: any): void {
    if (this.salesmanSaving || !emp?.Employee_Code) return;
    const bCode = this.selectedBranchCode || localStorage.getItem('POS_Branch_Code') || DEFAULT_BRANCH_CODE;
    this.salesmanSaving = true;
    this.posCounterService.setSalesman(bCode, this.activeTillCode, emp.Employee_Code, this.authService.userName).subscribe({
      next: (res: any) => {
        this.salesmanSaving = false;
        if (res?.status === false) {
          this.showToast(res?.message || 'Could not set the salesman.', TOAST_DURATION_WARNING, 'error');
          return;
        }
        this.activeSalesmanCode = res?.data?.Salesman_Code || emp.Employee_Code;
        this.activeSalesmanName = res?.data?.Salesman_Name || emp.Employee_Name;
        this.isSalesmanModalOpen = false;
        this.showToast(`Salesman: ${this.activeSalesmanName}`, TOAST_DURATION_WARNING, 'success');
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.salesmanSaving = false;
        this.showToast(err?.error?.message || 'Could not set the salesman.', TOAST_DURATION_WARNING, 'error');
        this.safeDetectChanges();
      }
    });
  }

  constructor(
    private posService: PosService,
    private customerService: CustomerService,
    private kitchenService: KitchenService,
    private cookingNotesService: CookingNotesService,
    private cdr: ChangeDetectorRef,
    private sweetAlertSvc: SweetAlertService,
    private paymentQrService: PaymentQrService,
    private ngZone: NgZone,
    private printStudioService: PrintStudioService,
    private kotPrinterSettingService: KOTPrinterSettingService,
    private kdsDisplayService: KdsDisplayService,
    public branchSettingsService: BranchSettingsService,
    private printAgentService: PrintAgentService,
    private dualPrintEngineService: DualPrintEngineService,
    private receiptPrinterSettingService: ReceiptPrinterSettingService,
    private posSessionService: PosSessionService,
    private tenderService: TenderService,
    private hsnGstService: HsnGstService,
    public authService: AuthService,
    public tillShiftService: TillShiftService,
    public posQuickSettingsService: PosQuickSettingsService,
    public tableOpsService: TableOperationsService,
    private reportsService: ReportsService,
    private deliveryOrderService: DeliveryOrderService,
    private router: Router,
    private route: ActivatedRoute
  ) { }

  startShiftTimer(): void {
    const update = () => {
      const loginTimeStr = this.authService.loginTime;
      if (!loginTimeStr) {
        this.shiftDurationText = '';
        return;
      }
      const loginD = new Date(loginTimeStr);
      if (isNaN(loginD.getTime())) {
        this.shiftDurationText = '';
        return;
      }
      const diffMinutes = Math.max(0, Math.floor((Date.now() - loginD.getTime()) / 60000));
      const hours = Math.floor(diffMinutes / 60);
      const mins = diffMinutes % 60;
      this.shiftDurationText = `${hours}h ${mins}m`;
      this.safeDetectChanges();
    };
    update();
    if (this.shiftIntervalTimer) clearInterval(this.shiftIntervalTimer);
    this.shiftIntervalTimer = setInterval(update, 60000);
  }

  private heartbeatSub?: Subscription;

  startHeartbeatTimer(): void {
    if (this.heartbeatSub) {
      this.heartbeatSub.unsubscribe();
      this.heartbeatSub = undefined;
    }
    const sid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId;
    if (!sid || sid <= 0) return;

    // Ping every 10 seconds in background and enforce single active terminal per user
    this.heartbeatSub = timer(10000, 10000).subscribe(() => {
      const currentSid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId;
      if (currentSid && currentSid > 0 && !this.sessionConflictBlocked) {
        this.tillShiftService.sendHeartbeat(currentSid).subscribe({
          next: (res: any) => {
            const row = res?.data?.[0];
            const hbStatus = String(row?.Session_Status || '').toUpperCase();
            if (hbStatus === 'SESSION_TAKEN_OVER' || hbStatus === 'SHIFT_CLOSED' || res?.status === false) {
              this.sessionConflictBlocked = true;
              this.stopHeartbeatTimer();
              this.activeShift = null;
              this.loading = true;
              this.safeDetectChanges();

              const title = hbStatus === 'SHIFT_CLOSED' ? '🔒 Shift Already Closed' : '🔒 Session Active Elsewhere';
              const body = hbStatus === 'SHIFT_CLOSED'
                ? 'This shift was closed on another terminal or session. Billing is blocked.'
                : (row?.Message || res?.message || 'This user account is now active on another system/tab. Billing on this terminal is blocked.');

              // Logout pannaadhu: POS-laye irundhu billing block; "Open Shift" moolama thirumba start pannalaam
              this.loading = false;
              this.tillShiftService.storedShiftId = 0;
              this.activeTillCode = '';
              this.activeTillName = '';
              sessionStorage.removeItem('pos_session_token');
              localStorage.removeItem('active_shift_id');
              localStorage.removeItem('Till_Code');
              localStorage.removeItem('Till_Name');
              localStorage.removeItem('Shift_Code');
              this.safeDetectChanges();

              Swal.fire({
                icon: hbStatus === 'SHIFT_CLOSED' ? 'warning' : 'info',
                iconHtml: hbStatus === 'SHIFT_CLOSED'
                  ? '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
                  : '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
                title: title.replace('🔒 ', ''),
                html: `<div class="pos-swal-text">${body}</div><div class="pos-swal-hint">Open a shift to continue billing, or close this and do it later.</div>`,
                confirmButtonText: 'Open Shift',
                showCancelButton: true,
                cancelButtonText: 'Close',
                reverseButtons: true,
                customClass: { popup: 'pos-swal', confirmButton: 'pos-swal-btn pos-swal-btn--primary', cancelButton: 'pos-swal-btn pos-swal-btn--ghost', icon: 'pos-swal-icon' },
                buttonsStyling: false,
                allowOutsideClick: false,
                allowEscapeKey: true,
                backdrop: true
              }).then((r) => {
                this.sessionConflictBlocked = false;
                // Close panna: edhuvum open aagaadhu, products kaataadhu (counter select + shift open aana aprom thaan)
                if (r.isConfirmed) this.openCounterModalFromPos();
                this.safeDetectChanges();
              });
            }
          },
          error: () => { }
        });
      }
    });
  }

  stopHeartbeatTimer(): void {
    if (this.heartbeatSub) {
      this.heartbeatSub.unsubscribe();
      this.heartbeatSub = undefined;
    }
  }

  loadTodayCounterBillCount(): void {
    const bCode = this.selectedBranchCode || localStorage.getItem('POS_Branch_Code') || DEFAULT_BRANCH_CODE;
    const tCode = this.activeTillCode || localStorage.getItem('Till_Code') || '';
    const validTill = !!tCode && tCode !== 'C0000' && tCode !== 'DEFAULT';
    const shiftId = this.activeShift?.Shift_Id ? Number(this.activeShift.Shift_Id) : null;

    this.isLoadingTodayCounterBillCount = true;
    // Header info: adutha bill no + bill counts + counter salesman (ore call)
    this.posCounterService.getHeaderInfo(bCode, validTill ? tCode : '', shiftId).subscribe({
      next: (res: any) => {
        this.isLoadingTodayCounterBillCount = false;
        const d = res?.data || {};
        this.posCounterApiReady = res?.status === true;
        this.headerNextBillNo = d.Next_Bill_No || '';
        this.headerLastBillNo = d.Last_Bill_No || '';
        // Counter serial (patch 13): indha counter-la adutha bill ethanavathu; illana today count + 1
        this.headerCounterSerialFromDb = d.Next_Counter_Serial !== undefined && d.Next_Counter_Serial !== null;
        this.headerNextCounterSerial = this.headerCounterSerialFromDb
          ? (Number(d.Next_Counter_Serial) || 1)
          : ((validTill ? (Number(d.Counter_Bill_Count) || 0) : 0) + 1);
        this.headerBranchBillCount = Number(d.Branch_Bill_Count) || 0;
        this.headerShiftBillCount = Number(d.Shift_Bill_Count) || 0;
        this.todayCounterBillCount = validTill ? (Number(d.Counter_Bill_Count) || 0) : this.headerBranchBillCount;
        this.activeSalesmanCode = d.Salesman_Code || '';
        this.activeSalesmanName = d.Salesman_Name || '';
        // this.promptSalesmanIfMissing(validTill ? tCode : '');   // salesman picker OFF
        this.safeDetectChanges();
      },
      error: () => {
        // DB patch 11 / puthu API illana pazhaya count API
        this.posCounterApiReady = false;
        this.posService.getTodayCounterBillCount(bCode, tCode).subscribe({
          next: (res: any) => {
            this.isLoadingTodayCounterBillCount = false;
            if (res && res.status && res.billCount !== undefined) {
              this.todayCounterBillCount = Number(res.billCount) || 0;
            } else if (res && res.data && res.data.bill_count !== undefined) {
              this.todayCounterBillCount = Number(res.data.bill_count) || 0;
            }
            this.safeDetectChanges();
          },
          error: () => {
            this.isLoadingTodayCounterBillCount = false;
            this.safeDetectChanges();
          }
        });
      }
    });
  }

  /** Cake Park maari: counter + shift ready, salesman illana picker automatic-aa open (oru till-ku oru thadava) */
  private promptSalesmanIfMissing(tillCode: string): void {
    if (!this.posCounterApiReady || !tillCode || this.activeSalesmanCode) return;
    if (!this.activeShift || this.isOpenShiftModalOpen || this.isCounterSelectionModalOpen || this.isSalesmanModalOpen) return;
    if (this.salesmanPromptedForTill === tillCode) return;
    this.salesmanPromptedForTill = tillCode;
    this.openSalesmanModal();
  }


  private formatClassicLocalDate(date: Date): string {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /** Bill save aana udane Last Bill / Recent list-la mela serkkum */
  private pushClassicLastBill(billNo: string, amount: number, paymentMode: string): void {
    const amt = Number(amount) || 0;
    if (!billNo && !amt) return;
    const row = {
      Bill_No: billNo,
      Bill_Time: new Date().toISOString(),
      Table_Name: '',
      Grand_Total: amt,
      Payment_Mode: String(paymentMode || 'CASH').toUpperCase()
    };
    const rest = (this.classicRecentTransactions || []).filter((r: any) => !billNo || r.Bill_No !== billNo);
    this.classicRecentTransactions = [row, ...rest].slice(0, 5);
    this.safeDetectChanges();
    this.refreshClassicLastBillSoon();
  }

  private classicLastBillRefreshTimer: any = null;
  /** Server-la irundhu correct list (1 sec-la) */
  private refreshClassicLastBillSoon(): void {
    if (this.classicLastBillRefreshTimer) clearTimeout(this.classicLastBillRefreshTimer);
    this.classicLastBillRefreshTimer = setTimeout(() => this.loadClassicRecentTransactions(false), 900);
  }

  loadClassicRecentTransactions(showSpinner: boolean = false): void {
    if (this.posViewMode !== 'classic') return;
    const bCode = this.selectedBranchCode || localStorage.getItem('POS_Branch_Code') || DEFAULT_BRANCH_CODE;
    const today = this.formatClassicLocalDate(new Date());
    if (showSpinner) {
      this.classicRecentTxnLoading = true;
    }

    // Select aana counter-oda bills mattum (Last Bill = indha counter-oda kadaisi bill)
    const tCode = (this.activeTillCode || '').trim();
    const tillFilter = tCode && tCode !== 'C0000' && tCode !== 'DEFAULT' ? tCode : 'ALL';
    this.reportsService.getBillWise(bCode, today, today, tillFilter, 'ALL').subscribe({
      next: (res: any) => {
        // Response varradhukkulla counter maarirundhaa ignore
        if (tillFilter !== 'ALL' && (this.activeTillCode || '').trim() !== tillFilter) return;
        const rawList = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        const sorted = [...rawList].sort((a: any, b: any) => {
          const ta = new Date(this.getVal(a, 'Bill_Time') || this.getVal(a, 'Created_On') || 0).getTime() || 0;
          const tb = new Date(this.getVal(b, 'Bill_Time') || this.getVal(b, 'Created_On') || 0).getTime() || 0;
          return tb - ta;
        });
        this.classicRecentTransactions = sorted.slice(0, 5).map((bill: any) => ({
          Bill_No: String(this.getVal(bill, 'Bill_No') || ''),
          Bill_Time: this.getVal(bill, 'Bill_Time') || this.getVal(bill, 'Created_On') || null,
          Table_Name: String(this.getVal(bill, 'Table_Name') || this.getVal(bill, 'Order_Type') || ''),
          Grand_Total: Number(this.getVal(bill, 'Grand_Total')) || Number(this.getVal(bill, 'Net_Amount')) || 0,
          Payment_Mode: String(this.getVal(bill, 'Payment_Mode') || 'CASH')
        }));
        this.classicRecentTxnLoading = false;
        this.safeDetectChanges();
      },
      error: () => {
        this.classicRecentTxnLoading = false;
        this.safeDetectChanges();
      }
    });
  }

  loadActiveTillShift(): void {
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cashierCode = (this.authService.userCode || this.authService.userName || 'admin').trim();
    this.sessionConflictBlocked = false;

    // Clean any legacy Direct Counter bypass values from localStorage
    localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
    if (localStorage.getItem('Till_Code') === 'C0000' || localStorage.getItem('Till_Name') === 'Direct Counter') {
      localStorage.removeItem('Till_Code');
      localStorage.removeItem('Till_Name');
      localStorage.removeItem('Shift_Code');
    }

    // User kadaisiya select panna counter-a call-ku MUNNADIYE edukkanum:
    // checkActiveSession() server session counter-a Till_Code-la overwrite pannidum
    // (adhanaala POS-la MAIN COUNTER select panna Classic-la pazhaya COUNTER2 vandhuchu)
    const userLastTill = localStorage.getItem('POS_LAST_TILL_CODE') || localStorage.getItem('Till_Code') || '';
    const userLastTillName = localStorage.getItem('POS_LAST_TILL_NAME') || localStorage.getItem('Till_Name') || '';

    // 1. Check Active Session with Concurrent Login Guard & Auto-Resume
    this.tillShiftService.checkActiveSession(bCode, cashierCode).subscribe({
      next: (res: any) => {
        const s = res?.data?.[0];
        const status = s?.Session_Status || (res?.status ? 'AUTO_RESUME' : 'NO_ACTIVE_SHIFT');

        // Case A: Blocked — another terminal is actively using this account
        if (status === 'BLOCKED_CONCURRENT') {
          this.sessionConflictBlocked = true;
          this.activeShift = null;
          this.isCounterSelectionModalOpen = false;
          this.isOpenShiftModalOpen = false;
          this.stopHeartbeatTimer();

          // Freeze the POS screen so user cannot interact at all while popup is shown
          this.loading = true;
          this.safeDetectChanges();

          this.showConcurrentLoginBlockedPopup(bCode, cashierCode, s, res?.message);
          return;
        }

        // Case B: Auto-Resume ONLY if this user has a real counter shift (never C0000)

        // if (status === 'AUTO_RESUME' && s && s.Shift_Id > 0 && s.Till_Code && s.Till_Code !== 'C0000' && s.Till_Code !== 'DEFAULT') {

        // Shared counter: indha system-la munnadi select panna counter-ku mattum auto-resume, puthu system-na counter selection
        // POS / Classic rendukkum ore counter: Till_Code (shift close-la clear aagum) illana kadaisiya counter
        const lastTillOnThisSystem = userLastTill;
        if (status === 'AUTO_RESUME' && s && s.Shift_Id > 0 && s.Till_Code && s.Till_Code !== 'C0000' && s.Till_Code !== 'DEFAULT'
          && lastTillOnThisSystem === s.Till_Code) {

          this.activeShift = s;
          this.activeTillCode = s.Till_Code;
          const storedTillName = localStorage.getItem('Till_Name');
          const resolvedName = s.Counter_Name || s.Till_Name || (storedTillName && storedTillName !== this.activeTillCode ? storedTillName : '');
          this.activeTillName = resolvedName || 'Counter';
          this.resolveActiveTillNameFromCounters(bCode, this.activeTillCode);
          localStorage.setItem('Till_Code', this.activeTillCode);
          localStorage.setItem('Till_Name', this.activeTillName);
          this.rememberLastTill(this.activeTillCode, this.activeTillName);
          this.loadClassicRecentTransactions();   // Last Bill: indha counter-oda
          if (s.Shift_Code) localStorage.setItem('Shift_Code', s.Shift_Code);
          this.isOpenShiftModalOpen = false;
          this.isCounterSelectionModalOpen = false;
          this.startHeartbeatTimer();
          this.loadTodayCounterBillCount();
          this.safeDetectChanges();
          return;
        }

        // Case C1: Logout-ku munnadi indha system-la use panna counter irundhaa -> adhaiye lock panni
        // open shift irundhaa resume, illaina Open Shift popup (counter select thirumba kekkaathu)
        if (lastTillOnThisSystem && lastTillOnThisSystem !== 'C0000' && lastTillOnThisSystem !== 'DEFAULT') {
          const lastTillName = userLastTillName;
          this.onCounterModalSelected({ Counter_Code: lastTillOnThisSystem, Counter_Name: lastTillName } as any);
          return;
        }

        // Case C: No Active Shift for this user -> MUST select an available counter & open shift
        this.activeShift = null;
        this.activeTillCode = '';
        this.activeTillName = '';
        localStorage.removeItem('Till_Code');
        localStorage.removeItem('Till_Name');
        localStorage.removeItem('Shift_Code');
        this.isCounterSelectionModalOpen = true;
        this.isOpenShiftModalOpen = false;
        this.loadTodayCounterBillCount();
        this.safeDetectChanges();
      },
      error: () => {
        // On network/API check error, never bypass counter selection
        this.activeShift = null;
        this.activeTillCode = '';
        this.activeTillName = '';
        this.isCounterSelectionModalOpen = true;
        this.isOpenShiftModalOpen = false;
        this.loadTodayCounterBillCount();
        this.safeDetectChanges();
      }
    });
  }

  private escapeHtml(value: string): string {
    return (value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private formatConcurrentBlockedMessage(rawMessage: string, cashierCode: string, sessionRow: any, counters: any[] = []): string {
    let msg = (rawMessage || 'This user account is already active on another device/tab. Double login is prevented.').trim();
    const cleanCashierCode = (cashierCode || '').trim();
    const rowUserName = String(this.getVal(sessionRow, 'Employee_Name', '') || this.getVal(sessionRow, 'Cashier_Name', '')).trim();
    const candidateName = (rowUserName || this.currentCashierName || this.authService.userName || '').trim();
    const displayUserName = (candidateName && candidateName.toLowerCase() !== cleanCashierCode.toLowerCase())
      ? candidateName
      : (this.authService.userName && this.authService.userName.toLowerCase() !== cleanCashierCode.toLowerCase()
        ? this.authService.userName.trim()
        : 'Cashier');

    if (cleanCashierCode) {
      const escapedCode = cleanCashierCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      msg = msg.replace(new RegExp(`\\b${escapedCode}\\b`, 'gi'), displayUserName);
    }
    msg = msg.replace(/\b(?:EMP|USR)\d+\b/gi, displayUserName);

    const tillCode = String(this.getVal(sessionRow, 'Till_Code', '') || this.getVal(sessionRow, 'Counter_Code', '')).trim();
    const rowCounterName = String(this.getVal(sessionRow, 'Counter_Name', '') || this.getVal(sessionRow, 'Till_Name', '')).trim();
    let matchedCounterName = (rowCounterName && rowCounterName.toLowerCase() !== tillCode.toLowerCase()) ? rowCounterName : '';

    for (const c of counters || []) {
      const code = String(this.getVal(c, 'Counter_Code', '')).trim();
      const name = String(this.getVal(c, 'Counter_Name', '')).trim();
      if (!code || !name) continue;
      if (tillCode && code.toLowerCase() === tillCode.toLowerCase()) {
        matchedCounterName = name;
      }
      const escapedCounterCode = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      msg = msg.replace(new RegExp(`((?:Counter|Till)\\s*:\\s*)${escapedCounterCode}\\b`, 'gi'), `$1${name}`);
      msg = msg.replace(new RegExp(`(?:Counter|Till)\\s+${escapedCounterCode}\\b`, 'gi'), name);
      msg = msg.replace(new RegExp(`\\b${escapedCounterCode}\\b`, 'gi'), name);
    }

    if (tillCode) {
      const escapedTill = tillCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (matchedCounterName) {
        msg = msg.replace(new RegExp(`((?:Counter|Till)\\s*:\\s*)${escapedTill}\\b`, 'gi'), `$1${matchedCounterName}`);
        msg = msg.replace(new RegExp(`\\b${escapedTill}\\b`, 'gi'), matchedCounterName);
      } else {
        msg = msg.replace(new RegExp(`\\(\\s*(?:Counter|Till)\\s*:\\s*${escapedTill}\\s*\\)`, 'gi'), '');
        msg = msg.replace(new RegExp(`\\b${escapedTill}\\b`, 'gi'), 'active counter');
      }
    }

    msg = msg.replace(/\(\s*(?:Counter|Till)\s*:\s*C\d+\s*\)/gi, '');
    msg = msg.replace(/\bC\d{3,}\b/g, 'active counter');
    return msg.replace(/\s{2,}/g, ' ').replace(/\s+\./g, '.').trim();
  }

  private showConcurrentLoginBlockedPopup(branchCode: string, cashierCode: string, sessionRow: any, fallbackMessage: string): void {
    const rawMsg = String(this.getVal(sessionRow, 'Message', '') || fallbackMessage || 'This cashier account is already active on another device/tab.');
    const firePopup = (counters: any[] = []) => {
      const friendlyMsg = this.formatConcurrentBlockedMessage(rawMsg, cashierCode, sessionRow, counters);
      Swal.fire({
        icon: 'error',
        title: '🔒 Already Logged In',
        html: `
          <p style="font-size:15px;">${this.escapeHtml(friendlyMsg)}</p>
          <p style="margin-top:10px;color:#888;font-size:13px;">Close the other session or wait for it to expire, then try again.</p>
        `,
        confirmButtonText: 'Go to Login',
        confirmButtonColor: '#d33',
        showDenyButton: false,
        showCancelButton: false,
        showCloseButton: false,
        allowOutsideClick: false,
        allowEscapeKey: false,
        backdrop: true
      }).then(() => {
        // Clear this tab's session token and force logout → redirects to /login
        sessionStorage.removeItem('pos_session_token');
        localStorage.removeItem('active_shift_id');
        localStorage.removeItem('Till_Code');
        localStorage.removeItem('Till_Name');
        this.authService.logout().subscribe();
      });
    };

    const tillCode = String(this.getVal(sessionRow, 'Till_Code', '')).trim();
    const directCounterName = String(this.getVal(sessionRow, 'Counter_Name', '') || this.getVal(sessionRow, 'Till_Name', '')).trim();
    if (!tillCode || (directCounterName && directCounterName.toLowerCase() !== tillCode.toLowerCase())) {
      firePopup([]);
      return;
    }

    this.tillShiftService.getBranchCountersWithStatus(branchCode, cashierCode).subscribe({
      next: (cRes: any) => {
        const data = cRes?.data || (Array.isArray(cRes) ? cRes : []);
        firePopup(Array.isArray(data) ? data : []);
      },
      error: () => firePopup([])
    });
  }

  /**
   * Resolves human-readable counter name from M_Counter_Master so that internal codes (e.g. C00003)
   * are never displayed on the UI.
   */
  resolveActiveTillNameFromCounters(branchCode: string, tillCode: string): void {
    if (!tillCode || tillCode === 'DEFAULT') return;
    const cashier = (this.authService.userCode || this.authService.userName || 'admin').trim();
    this.tillShiftService.getBranchCountersWithStatus(branchCode, cashier).subscribe({
      next: (res: any) => {
        const data = res?.data || (Array.isArray(res) ? res : []);
        if (data && data.length > 0) {
          const match = data.find((c: any) => {
            const code = String(this.getVal(c, 'Counter_Code', '')).trim().toLowerCase();
            return code === tillCode.toLowerCase();
          });
          if (match) {
            const name = String(this.getVal(match, 'Counter_Name', '')).trim();
            if (name) {
              this.activeTillName = name;
              localStorage.setItem('Till_Name', name);
              this.safeDetectChanges();
            }
          }
        }
      },
      error: () => { }
    });
  }

  fetchAvailableShifts(tillCode: string, callback?: () => void): void {
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    this.isLoadingAvailableShifts = true;
    this.tillShiftService.getAvailableShifts(bCode, tillCode).subscribe({
      next: (res: any) => {
        this.isLoadingAvailableShifts = false;
        const data = res?.data || (Array.isArray(res) ? res : []);
        this.availableShifts = data;

        // Auto-select first available or active shift
        const activeOrAvail = this.availableShifts.find(
          s => s.Availability_Status === 'ACTIVE_NOW' || s.Availability_Status === 'AVAILABLE'
        );
        if (activeOrAvail) {
          this.selectedShiftCode = activeOrAvail.Shift_Code;
          this.selectedShiftName = activeOrAvail.Shift_Name;
        } else {
          this.selectedShiftCode = '';
          this.selectedShiftName = '';
        }
        if (callback) callback();
        this.safeDetectChanges();
      },
      error: () => {
        this.isLoadingAvailableShifts = false;
        this.availableShifts = [];
        if (callback) callback();
        this.safeDetectChanges();
      }
    });
  }

  onSelectShift(shift: AvailableShiftDto): void {
    if (shift.Availability_Status === 'COMPLETED') {
      return; // Disabled: Shift already closed today
    }
    this.selectedShiftCode = shift.Shift_Code;
    this.selectedShiftName = shift.Shift_Name;
    this.safeDetectChanges();
  }

  formatCounterLockMessage(rawMessage: string, currentCounter?: CounterCardItem): string {
    if (!rawMessage) return 'This counter is currently in use or you already have an active shift on another counter.';
    let msg = rawMessage;
    if (currentCounter?.Counter_Code && currentCounter?.Counter_Name) {
      const code = currentCounter.Counter_Code.trim();
      const name = currentCounter.Counter_Name.trim();
      msg = msg.replace(new RegExp(`(?:Counter|Till)[\\s:]*${code}\\b`, 'gi'), name);
      msg = msg.replace(new RegExp(`\\b${code}\\b`, 'gi'), name);
    }
    if (this.activeTillCode && this.activeTillName) {
      const code = this.activeTillCode.trim();
      const name = this.activeTillName.trim();
      msg = msg.replace(new RegExp(`(?:Counter|Till)[\\s:]*${code}\\b`, 'gi'), name);
      msg = msg.replace(new RegExp(`\\b${code}\\b`, 'gi'), name);
    }
    return msg;
  }

  onCounterModalSelected(counter: CounterCardItem): void {
    const code = counter.Counter_Code;
    const name = (counter.Counter_Name && counter.Counter_Name.trim() !== '') ? counter.Counter_Name.trim() : 'Counter';
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cashierCode = (this.authService.userCode || this.authService.userName || 'admin').trim();
    const cashierName = this.currentCashierName || cashierCode;

    // FIX: First lock the counter via API to prevent concurrent access
    this.tillShiftService.lockCounter({
      Branch_Code: bCode,
      Counter_Code: code,
      Cashier_Code: cashierCode,
      Cashier_Name: cashierName
    }).subscribe({
      next: (lockRes: any) => {
        // Check if counter is blocked (occupied by another cashier or cashier already on another counter)
        if (!lockRes?.status || lockRes?.data?.[0]?.Lock_Status === 'BLOCKED' || lockRes?.data?.[0]?.Lock_Status === 'LOCKED') {
          this.isCounterSelectionModalOpen = false;
          this.safeDetectChanges();
          const formattedMsg = this.formatCounterLockMessage(lockRes?.message, counter);
          Swal.fire({
            icon: 'warning',
            title: '⚠️ Counter Unavailable',
            text: formattedMsg || 'This counter is currently in use or you already have an active shift on another counter.',
            confirmButtonColor: '#e67e22',
            allowOutsideClick: false
          }).then(() => {
            this.isCounterSelectionModalOpen = true;
            this.safeDetectChanges();
          });
          return;
        }

        // Counter locked successfully — now set local state
        this.activeTillCode = code;
        this.activeTillName = name;
        localStorage.setItem('Till_Code', code);
        localStorage.setItem('Till_Name', name);
        this.rememberLastTill(code, name);
        this.loadClassicRecentTransactions();   // Last Bill: indha counter-oda
        this.tillShiftService.currentTillCode = code;
        this.cachedPrinterSettingMap.clear();
        this.isCounterSelectionModalOpen = false;
        this.loadTodayCounterBillCount();

        // Fetch today's available shifts for this counter & check active shift
        this.fetchAvailableShifts(code, () => {
          this.tillShiftService.getActiveShift(bCode, this.activeTillCode).subscribe({
            next: (res: any) => {
              if (res?.status && res?.data && res.data.length > 0) {
                this.activeShift = res.data[0];
                this.isOpenShiftModalOpen = false;
                this.startHeartbeatTimer();
                this.loadTodayCounterBillCount();   // shift id-oda counter bill count
              } else {
                this.activeShift = null;
                this.presentOpenShift();
              }
              this.safeDetectChanges();
            },
            error: () => {
              this.activeShift = null;
              this.presentOpenShift();
              this.safeDetectChanges();
            }
          });
        });
      },
      error: () => {
        // API unavailable - allow offline graceful fallback
        this.activeTillCode = code;
        this.activeTillName = name;
        localStorage.setItem('Till_Code', code);
        localStorage.setItem('Till_Name', name);
        this.tillShiftService.currentTillCode = code;
        this.isCounterSelectionModalOpen = false;
        this.fetchAvailableShifts(code, () => {
          this.tillShiftService.getActiveShift(bCode, code).subscribe({
            next: (res: any) => {
              if (res?.status && res?.data && res.data.length > 0) {
                this.activeShift = res.data[0];
                this.isOpenShiftModalOpen = false;
                this.startHeartbeatTimer();
                this.loadTodayCounterBillCount();   // shift id-oda counter bill count
              } else {
                this.activeShift = null;
                this.presentOpenShift();
              }
              this.safeDetectChanges();
            },
            error: () => {
              this.activeShift = null;
              this.presentOpenShift();
              this.safeDetectChanges();
            }
          });
        });
      }
    });
  }

  /** Kadaisiya counter (shift close aanaalum azhiyaadhu): POS & Classic rendukkum adhe counter */
  private rememberLastTill(code: string, name: string): void {
    if (!code || code === 'C0000' || code === 'DEFAULT') return;
    try {
      localStorage.setItem('POS_LAST_TILL_CODE', code);
      if (name && name !== code) localStorage.setItem('POS_LAST_TILL_NAME', name);
    } catch { }
  }

  openCounterModalFromPos(): void {
    this.isCounterSelectionModalOpen = true;
    this.safeDetectChanges();
  }

  ensureActiveShiftOrBlock(): boolean {
    if (this.sessionConflictBlocked) {
      this.showToast('Session is active on another system. Billing is blocked.', TOAST_DURATION_WARNING, 'error');
      return false;
    }

    if (!this.activeShift || !this.activeShift.Shift_Id || !this.activeTillCode || this.activeTillCode === 'C0000' || this.activeTillCode === 'DEFAULT') {
      this.isCounterSelectionModalOpen = true;
      this.isOpenShiftModalOpen = false;
      this.showToast('Please select your cash counter and open a shift first', TOAST_DURATION_WARNING, 'warning');
      this.safeDetectChanges();
      return false;
    }

    // Salesman picker OFF: bill login panna cashier name-la save aagum (DB patch 12 trigger)
    // if (this.posCounterApiReady && !this.activeSalesmanCode) {
    //   this.showToast('Please select the salesman for this counter', TOAST_DURATION_WARNING, 'warning');
    //   this.openSalesmanModal();
    //   return false;
    // }

    return true;
  }

  autoStartShiftWithZeroFloat(tillCode?: string): void {
    const code = tillCode || this.activeTillCode || localStorage.getItem('Till_Code');
    if (!code || code === 'DEFAULT' || code.trim() === '') {
      this.isCounterSelectionModalOpen = true;
      this.isOpenShiftModalOpen = false;
      this.safeDetectChanges();
      return;
    }
    this.fetchAvailableShifts(code, () => {
      this.presentOpenShift();
      this.safeDetectChanges();
    });
  }

  openStartShiftModal(): void {
    const code = this.activeTillCode || localStorage.getItem('Till_Code') || '';
    if (code) {
      this.fetchAvailableShifts(code, () => {
        this.presentOpenShift();
        this.safeDetectChanges();
      });
    } else {
      this.isCounterSelectionModalOpen = true;
      this.isOpenShiftModalOpen = false;
      this.safeDetectChanges();
    }
  }

  setOpeningFloat(amt: number): void {
    this.openingFloatAmount = (this.openingFloatAmount || 0) + amt;
    this.focusOpeningFloatInput();
  }

  /**
   * Counter select aanadhum shift illana:
   *  App Settings -> Open Register ON  : Open Shift popup (Opening Amount Entry setting-padi amount kekkum)
   *  App Settings -> Open Register OFF : popup illaama Rs.0-la shift auto-open, nera billing
   */
  private presentOpenShift(): void {
    const g = getCachedGeneralSetting();
    this.openingFloatAmount = 0;

    if (g.Enable_Open_Register === false) {
      this.isOpenShiftModalOpen = false;
      if (!this.selectedShiftCode && Array.isArray(this.availableShifts) && this.availableShifts.length > 0) {
        const avail = this.availableShifts.find((s: any) => s.Availability_Status !== 'COMPLETED') || this.availableShifts[0];
        this.selectedShiftCode = avail?.Shift_Code || '';
      }
      this.submitOpenShift();
      return;
    }

    this.isOpenShiftModalOpen = true;
    if (g.Ask_Opening_Amount !== false) {
      this.focusOpeningFloatInput();
    }
  }

  submitOpenShift(): void {
    if (this.openingFloatAmount < 0) {
      this.showToast('Opening balance cannot be negative', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if (!this.activeTillCode || this.activeTillCode === 'DEFAULT') {
      this.showToast('Please select a valid counter first', TOAST_DURATION_WARNING, 'warning');
      this.isOpenShiftModalOpen = false;
      this.isCounterSelectionModalOpen = true;
      this.safeDetectChanges();
      return;
    }
    const sCode = this.selectedShiftCode || 'AUTO';
    this.isShiftActionLoading = true;
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    this.tillShiftService.openShift({
      Branch_Code: bCode,
      Till_Code: this.activeTillCode,
      Cashier_Code: this.currentCashierCode || 'admin',
      Opening_Balance: this.openingFloatAmount || 0,
      Shift_Code: sCode,
      Created_By: this.currentCashierCode || 'admin'
    }).subscribe({
      next: (res: any) => {
        this.isShiftActionLoading = false;
        if (res?.status) {
          this.isOpenShiftModalOpen = false;
          this.showToast(res.message || 'Shift opened successfully', TOAST_DURATION_DEFAULT, 'success');
          this.loadActiveTillShift();
        } else {
          this.showToast(res.message || 'Unable to open shift', TOAST_DURATION_WARNING, 'warning');
        }
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.isShiftActionLoading = false;
        this.showToast('Failed to open shift: ' + (err.message || 'Server error'), TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  openCashTxnModal(type: 'CASH_IN' | 'CASH_OUT' | 'DROP' | 'FLOAT_ADD' = 'CASH_IN'): void {

    if (!this.activeShift || !this.activeShift.Shift_Id) {
      this.showToast('Please open an active shift first', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.cashTxnType = type;
    this.cashTxnAmount = 0;
    this.cashTxnReason = type === 'CASH_IN' ? 'Float Add' : (type === 'DROP' ? 'Bank Deposit' : 'Expense / Petty Cash');
    this.cashTxnRemarks = '';
    this.fetchShiftSummary(false);
    this.isCashDropModalOpen = true;
    this.safeDetectChanges();
  }

  submitCashTransaction(): void {
    if (!this.activeShift || !this.activeShift.Shift_Id) {
      this.showToast('No active shift found', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if (!this.cashTxnAmount || this.cashTxnAmount <= 0) {
      this.showToast('Please enter a valid amount greater than zero', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if ((this.cashTxnType === 'CASH_OUT' || this.cashTxnType === 'DROP') && this.shiftXReportData) {
      const available = Number(this.shiftXReportData.Expected_Cash ?? 0);
      if (this.cashTxnAmount > available + 0.005) {
        this.showToast(`Only ₹${available.toFixed(2)} cash available in drawer!`, TOAST_DURATION_WARNING, 'warning');
        return;
      }
    }
    this.isShiftActionLoading = true;
    this.tillShiftService.addCashTransaction({
      Shift_Id: this.activeShift.Shift_Id,
      Txn_Type: this.cashTxnType,
      Amount: this.cashTxnAmount,
      Reason: this.cashTxnReason || 'General',
      Remarks: this.cashTxnRemarks || '',
      Created_By: this.currentCashierCode || 'admin'
    }).subscribe({
      next: (res: any) => {
        this.isShiftActionLoading = false;
        this.isCashDropModalOpen = false;
        if (res?.status) {
          this.showToast(`₹${this.cashTxnAmount} recorded as ${this.cashTxnType}`, TOAST_DURATION_DEFAULT, 'success');
          this.fetchShiftSummary(false);
        } else {
          this.showToast(res.message || 'Failed to record transaction', TOAST_DURATION_WARNING, 'warning');
        }
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.isShiftActionLoading = false;
        this.showToast('Transaction error: ' + (err.message || 'Server error'), TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  get shiftStartTimeFormatted(): string {
    const t = this.activeShift?.Opening_Time || this.shiftXReportData?.Opening_Time;
    if (!t) return this.currentTime || 'Now';
    try {
      const d = new Date(t);
      return isNaN(d.getTime()) ? String(t) : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return String(t);
    }
  }

  get shiftClosingTimeFormatted(): string {
    try {
      return new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return this.currentTime || 'Now';
    }
  }

  get shiftDurationFormatted(): string {
    const t = this.activeShift?.Opening_Time || this.shiftXReportData?.Opening_Time;
    if (!t) return '0h 0m';
    try {
      const start = new Date(t).getTime();
      const now = new Date().getTime();
      const diffMs = Math.max(0, now - start);
      const hrs = Math.floor(diffMs / 3600000);
      const mins = Math.floor((diffMs % 3600000) / 60000);
      return `${hrs}h ${mins}m`;
    } catch {
      return '0h 0m';
    }
  }

  get dynamicShiftTenders(): { code: string; name: string; amount: number; count: number; icon: string }[] {
    const s = this.shiftXReportData || {};
    const result: { code: string; name: string; amount: number; count: number; icon: string }[] = [];

    const iconForMode = (uName: string): string => {
      if (uName.includes('CASH')) return '💵';
      if (uName.includes('UPI') || uName.includes('GPAY') || uName.includes('PHONEPE') || uName.includes('PAYTM')) return '📱';
      if (uName.includes('CARD') || uName.includes('DEBIT') || uName.includes('CREDIT')) return '💳';
      if (uName.includes('DUE') || uName.includes('CREDIT')) return '📒';
      return '🏷️';
    };

    const dynamicBreakdown = s.Tender_Breakdown || s.tender_Breakdown;
    if (Array.isArray(dynamicBreakdown) && dynamicBreakdown.length > 0) {
      dynamicBreakdown.forEach((tb: any) => {
        const name = String(tb.Tender_Name || tb.tender_Name || tb.Tender_Code || '').trim();
        const uName = name.toUpperCase();
        if (!name || uName === 'SPLIT') return;
        result.push({
          code: String(tb.Tender_Code || tb.tender_Code || uName),
          name,
          amount: Number(tb.Total_Amount ?? tb.total_Amount ?? 0) || 0,
          count: Number(tb.Bill_Count ?? tb.bill_Count ?? 0) || 0,
          icon: iconForMode(uName)
        });
      });
      return result;
    }

    if (this.activeTenders && this.activeTenders.length > 0) {
      this.activeTenders.forEach(t => {
        const uName = (t.name || '').trim().toUpperCase();
        if (uName === 'SPLIT' || uName.includes('SPLIT')) return;
        let amt = 0;
        if (uName === 'CASH' || uName.includes('CASH')) {
          amt = Number(s.Cash_Sales) || 0;
        } else if (uName.includes('UPI') || uName.includes('GPAY') || uName.includes('PHONEPE') || uName.includes('PAYTM')) {
          amt = Number(s.UPI_Sales) || 0;
        } else if (uName.includes('CARD') || uName.includes('DEBIT') || uName.includes('CREDIT')) {
          amt = Number(s.Card_Sales) || 0;
        } else {
          amt = 0;
        }
        result.push({
          code: t.code,
          name: t.name,
          amount: amt,
          count: 0,
          icon: iconForMode(uName)
        });
      });
    } else {
      result.push({ code: 'CASH', name: 'Cash', amount: Number(s.Cash_Sales) || 0, count: 0, icon: '💵' });
      result.push({ code: 'UPI', name: 'UPI / Digital', amount: Number(s.UPI_Sales) || 0, count: 0, icon: '📱' });
      result.push({ code: 'CARD', name: 'Credit / Debit Card', amount: Number(s.Card_Sales) || 0, count: 0, icon: '💳' });
    }
    return result;
  }

  // ── Dynamic Currency Denomination Methods (Phase 1) ──
  loadDenominations(currencyCode: string = 'INR'): void {
    this.isLoadingDenominations = true;
    this.tillShiftService.getDenominations(currencyCode).subscribe({
      next: (res: any) => {
        this.isLoadingDenominations = false;
        if (res?.status && Array.isArray(res.data) && res.data.length > 0) {
          this.activeDenominations = res.data;
        } else {
          // Dynamic fallback to standard Indian denominations if DB empty
          this.activeDenominations = [
            { Id: 1, Currency_Code: 'INR', Denomination_Value: 500, Denomination_Label: '₹500', Denomination_Type: 'NOTE', Display_Order: 1 },
            { Id: 2, Currency_Code: 'INR', Denomination_Value: 200, Denomination_Label: '₹200', Denomination_Type: 'NOTE', Display_Order: 2 },
            { Id: 3, Currency_Code: 'INR', Denomination_Value: 100, Denomination_Label: '₹100', Denomination_Type: 'NOTE', Display_Order: 3 },
            { Id: 4, Currency_Code: 'INR', Denomination_Value: 50, Denomination_Label: '₹50', Denomination_Type: 'NOTE', Display_Order: 4 },
            { Id: 5, Currency_Code: 'INR', Denomination_Value: 20, Denomination_Label: '₹20', Denomination_Type: 'NOTE', Display_Order: 5 },
            { Id: 6, Currency_Code: 'INR', Denomination_Value: 10, Denomination_Label: '₹10', Denomination_Type: 'NOTE', Display_Order: 6 },
            { Id: 7, Currency_Code: 'INR', Denomination_Value: 5, Denomination_Label: '₹5', Denomination_Type: 'COIN', Display_Order: 7 },
            { Id: 8, Currency_Code: 'INR', Denomination_Value: 2, Denomination_Label: '₹2', Denomination_Type: 'COIN', Display_Order: 8 },
            { Id: 9, Currency_Code: 'INR', Denomination_Value: 1, Denomination_Label: '₹1', Denomination_Type: 'COIN', Display_Order: 9 }
          ];
        }
        // Initialize counts if not set
        this.activeDenominations.forEach(d => {
          if (this.denominationCounts[d.Denomination_Value] === undefined) {
            this.denominationCounts[d.Denomination_Value] = 0;
          }
        });
        this.safeDetectChanges();
      },
      error: () => {
        this.isLoadingDenominations = false;
        this.activeDenominations = [
          { Id: 1, Currency_Code: 'INR', Denomination_Value: 500, Denomination_Label: '₹500', Denomination_Type: 'NOTE', Display_Order: 1 },
          { Id: 2, Currency_Code: 'INR', Denomination_Value: 200, Denomination_Label: '₹200', Denomination_Type: 'NOTE', Display_Order: 2 },
          { Id: 3, Currency_Code: 'INR', Denomination_Value: 100, Denomination_Label: '₹100', Denomination_Type: 'NOTE', Display_Order: 3 },
          { Id: 4, Currency_Code: 'INR', Denomination_Value: 50, Denomination_Label: '₹50', Denomination_Type: 'NOTE', Display_Order: 4 },
          { Id: 5, Currency_Code: 'INR', Denomination_Value: 20, Denomination_Label: '₹20', Denomination_Type: 'NOTE', Display_Order: 5 },
          { Id: 6, Currency_Code: 'INR', Denomination_Value: 10, Denomination_Label: '₹10', Denomination_Type: 'NOTE', Display_Order: 6 },
          { Id: 7, Currency_Code: 'INR', Denomination_Value: 5, Denomination_Label: '₹5', Denomination_Type: 'COIN', Display_Order: 7 },
          { Id: 8, Currency_Code: 'INR', Denomination_Value: 2, Denomination_Label: '₹2', Denomination_Type: 'COIN', Display_Order: 8 },
          { Id: 9, Currency_Code: 'INR', Denomination_Value: 1, Denomination_Label: '₹1', Denomination_Type: 'COIN', Display_Order: 9 }
        ];
        this.safeDetectChanges();
      }
    });
  }

  onDenominationCountChange(val: number, rawCount: any): void {
    const count = Math.max(0, parseInt(rawCount, 10) || 0);
    this.denominationCounts[val] = count;
    this.recalculateClosingPhysicalCash();
  }

  addDenominationCount(val: number, delta: number): void {
    const current = this.denominationCounts[val] || 0;
    this.denominationCounts[val] = Math.max(0, current + delta);
    this.recalculateClosingPhysicalCash();
  }

  recalculateClosingPhysicalCash(): void {
    let total = 0;
    if (Array.isArray(this.activeDenominations)) {
      this.activeDenominations.forEach(d => {
        const c = this.denominationCounts[d.Denomination_Value] || 0;
        total += c * d.Denomination_Value;
      });
    }
    this.closingPhysicalCash = total;
    this.safeDetectChanges();
  }

  resetDenominations(): void {
    this.denominationCounts = {};
    if (Array.isArray(this.activeDenominations)) {
      this.activeDenominations.forEach(d => {
        this.denominationCounts[d.Denomination_Value] = 0;
      });
    }
    this.closingPhysicalCash = 0;
    this.safeDetectChanges();
  }

  buildDenominationsJson(): string {
    const list: any[] = [];
    if (Array.isArray(this.activeDenominations)) {
      this.activeDenominations.forEach(d => {
        const count = this.denominationCounts[d.Denomination_Value] || 0;
        if (count > 0) {
          list.push({
            Denomination_Value: d.Denomination_Value,
            Note_Count: count,          // SP_TILL_CLOSE_SHIFT '$.Note_Count' padikkum (munnadi 'Count' mattum pochu -> table-la save aagala)
            Count: count,
            Total_Amount: count * d.Denomination_Value,
            Currency_Code: d.Currency_Code || 'INR',
            Denomination_Type: d.Denomination_Type || 'NOTE'
          });
        }
      });
    }
    return JSON.stringify(list);
  }

  // ═══════════════ CASH REGISTER (Cake Waves style close) ═══════════════
  isCashRegisterOpen = false;          // Stage 1: summary screen
  isCloseRegisterFormOpen = false;     // Stage 2: denomination + closing form
  isRegisterLoading = false;
  registerSummary: any = null;         // { header, salesByType, tenders, taxSummary, cashTransactions, products }
  registerComplementaryAmount: number = 0;
  registerRemarksTouched = false;
  registerSummaryError = '';

  get registerCashIn(): any[] { return (this.registerSummary?.cashTransactions || []).filter((t: any) => t.Direction === 'IN'); }
  get registerCashOut(): any[] { return (this.registerSummary?.cashTransactions || []).filter((t: any) => t.Direction !== 'IN'); }
  sumBy(list: any[], key: string): number { return (list || []).reduce((s: number, r: any) => s + (Number(r?.[key]) || 0), 0); }
  get registerExpectedCash(): number { return Number(this.shiftXReportData?.Expected_Cash) || 0; }
  get registerShortage(): number { return Math.max(0, parseFloat((this.registerExpectedCash - (Number(this.closingPhysicalCash) || 0)).toFixed(2))); }
  get registerExcess(): number { return Math.max(0, parseFloat(((Number(this.closingPhysicalCash) || 0) - this.registerExpectedCash).toFixed(2))); }

  /** Close Shift button: cart-la item irundhaa block. Illaina Cash Register summary screen. */
  openCashRegister(): void {
    if (!this.activeShift || !this.activeShift.Shift_Id) {
      this.showToast('No active shift found to close', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if (this.cart.length > 0) {
      Swal.fire({
        icon: 'warning',
        iconHtml: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
        title: 'Cart has items',
        html: `<div class="pos-swal-text">There ${this.cart.length === 1 ? 'is <b>1 item</b>' : 'are <b>' + this.cart.length + ' items</b>'} in the cart.</div>
               <div class="pos-swal-hint">Save the bill or clear the cart before closing the shift.</div>`,
        confirmButtonText: 'OK, go back',
        showCancelButton: false,
        showDenyButton: false,
        customClass: { popup: 'pos-swal', icon: 'pos-swal-icon', confirmButton: 'pos-swal-btn pos-swal-btn--primary' },
        buttonsStyling: false
      });
      return;
    }
    const sid = this.activeShift.Shift_Id;
    this.isCashRegisterOpen = true;
    this.isCloseRegisterFormOpen = false;
    this.isRegisterLoading = true;
    this.registerSummary = null;
    this.registerSummaryError = '';
    this.registerComplementaryAmount = 0;
    this.registerRemarksTouched = false;
    this.closingShiftRemarks = '';
    this.resetDenominations();
    this.loadDenominations();
    this.reloadRegisterData(sid, true);
    this.safeDetectChanges();
  }

  /** Register summary + X-report rendum load pannum (cash in/out save aana apram refresh-kum idhu dhaan) */
  private reloadRegisterData(sid: number, showLoader: boolean): void {
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    if (showLoader) this.isRegisterLoading = true;
    let summaryError = '';
    forkJoin({
      summary: this.posCounterService.getRegisterSummary(sid).pipe(catchError((err: any) => {
        summaryError = err?.status === 404
          ? 'Register summary API not found - rebuild & restart the API (PosCounter_Controller).'
          : (err?.error?.message || err?.message || 'Server error');
        return of(null);
      })),
      xr: this.tillShiftService.getCurrentShiftSummary(sid, bCode, this.activeTillCode).pipe(catchError(() => of(null)))
    }).subscribe(({ summary, xr }: any) => {
      this.isRegisterLoading = false;
      this.registerSummary = summary?.data || null;
      this.registerSummaryError = '';
      if (xr?.status && Array.isArray(xr.data) && xr.data.length > 0) this.shiftXReportData = xr.data[0];
      if (!this.registerSummary) {
        this.registerSummaryError = summaryError || 'No data returned';
        this.showToast('Register summary not loaded: ' + this.registerSummaryError, 7000, 'warning');
      }
      this.safeDetectChanges();
    });
  }

  // ─── Cash In / Cash Out (register screen-la irundhe) ───
  isRegisterCashTxnOpen = false;
  registerCashTxnType: 'CASH_IN' | 'CASH_OUT' = 'CASH_OUT';
  registerCashTxnAmount: number | null = null;
  registerCashTxnReason = '';
  registerCashTxnRemarks = '';
  registerCashTxnSaving = false;
  registerCashTxnTouched = false;
  readonly registerCashOutReasons = ['Expense', 'Petty Cash', 'Bank Deposit', 'Supplier Payment', 'Salary Advance', 'Other'];
  readonly registerCashInReasons = ['Float Add', 'Change Fund', 'Owner Cash', 'Other'];

  get registerCashTxnReasons(): string[] {
    return this.registerCashTxnType === 'CASH_IN' ? this.registerCashInReasons : this.registerCashOutReasons;
  }

  /** Drawer-la ippo irukkura cash (cash out-ku max) */
  get registerDrawerCash(): number { return this.registerExpectedCash; }

  openRegisterCashTxn(type: 'CASH_IN' | 'CASH_OUT'): void {
    if (!this.activeShift?.Shift_Id) {
      this.showToast('No active shift found', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.registerCashTxnType = type;
    this.registerCashTxnAmount = null;
    this.registerCashTxnReason = type === 'CASH_IN' ? 'Float Add' : 'Expense';
    this.registerCashTxnRemarks = '';
    this.registerCashTxnTouched = false;
    this.isRegisterCashTxnOpen = true;
    this.safeDetectChanges();
    setTimeout(() => (document.getElementById('crxTxnAmount') as HTMLInputElement | null)?.focus(), 60);
  }

  focusRegisterField(event: Event, id: string): void {
    event.preventDefault();
    (document.getElementById(id) as HTMLElement | null)?.focus();
  }

  closeRegisterCashTxn(): void {
    if (this.registerCashTxnSaving) return;
    this.isRegisterCashTxnOpen = false;
    this.safeDetectChanges();
  }

  saveRegisterCashTxn(): void {
    this.registerCashTxnTouched = true;
    const amount = Number(this.registerCashTxnAmount) || 0;
    const remarks = (this.registerCashTxnRemarks || '').trim();
    const isOut = this.registerCashTxnType === 'CASH_OUT';
    if (amount <= 0) { this.showToast('Enter an amount greater than zero', TOAST_DURATION_WARNING, 'warning'); return; }
    if (!remarks) { this.showToast('Enter remarks (what is this cash for?)', TOAST_DURATION_WARNING, 'warning'); return; }
    if (isOut && this.registerDrawerCash > 0 && amount > this.registerDrawerCash + 0.005) {
      this.showToast(`Only ₹${this.registerDrawerCash.toFixed(2)} cash is in the drawer`, TOAST_DURATION_WARNING, 'warning');
      return;
    }
    const sid = this.activeShift?.Shift_Id;
    if (!sid) return;
    this.registerCashTxnSaving = true;
    this.tillShiftService.addCashTransaction({
      Shift_Id: sid,
      Txn_Type: this.registerCashTxnType,
      Amount: amount,
      Reason: this.registerCashTxnReason || (isOut ? 'Expense' : 'Float Add'),
      Remarks: remarks,
      Created_By: (this.currentCashierName || this.currentCashierCode || 'admin').substring(0, 50)
    }).subscribe({
      next: (res: any) => {
        this.registerCashTxnSaving = false;
        if (res?.status) {
          this.isRegisterCashTxnOpen = false;
          this.showToast(`₹${amount.toFixed(2)} ${isOut ? 'cash out' : 'cash in'} saved`, TOAST_DURATION_DEFAULT, 'success');
          this.reloadRegisterData(sid, false);
          this.fetchShiftSummary(false);
        } else {
          this.showToast(res?.message || 'Could not save the cash entry', TOAST_DURATION_WARNING, 'warning');
        }
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.registerCashTxnSaving = false;
        this.showToast('Cash entry failed: ' + (err?.error?.message || err?.message || 'Server error'), TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  /** Denomination +/- stepper */
  stepDenomination(val: number, delta: number): void {
    const cur = Number(this.denominationCounts[val]) || 0;
    this.onDenominationCountChange(val, String(Math.max(0, cur + delta)));
  }

  /** Note colour chip (UI mattum) */
  denomChipClass(d: any): string {
    const v = Number(d?.Denomination_Value) || 0;
    if (String(d?.Denomination_Type || '').toUpperCase() === 'COIN' || v <= 2) return 'coin';
    return 'n' + v;
  }

  /** Tender icon key */
  tenderIconKey(name: string): string {
    const n = String(name || '').toUpperCase();
    if (n.includes('UPI') || n.includes('GPAY') || n.includes('PHONEPE')) return 'upi';
    if (n.includes('CARD')) return 'card';
    if (n.includes('DUE') || n.includes('CREDIT')) return 'due';
    return 'cash';
  }

  /** Close form-la kaatta tender list (registerSummary illana X-report) */
  get registerTenderRows(): Array<{ name: string; amount: number }> {
    const t = this.registerSummary?.tenders;
    if (Array.isArray(t) && t.length) return t.map((x: any) => ({ name: x.Tender_Name, amount: Number(x.Amount) || 0 }));
    return (this.dynamicShiftTenders || []).map((x: any) => ({ name: x.name, amount: Number(x.amount) || 0 }));
  }

  /** Opening cash (shift open panna podhu potta amount) */
  get registerOpeningCash(): number {
    return Number(this.shiftXReportData?.Opening_Balance ?? this.registerSummary?.header?.Opening_Amount ?? this.activeShift?.Opening_Balance ?? 0) || 0;
  }

  get registerDenomTotal(): number {
    return (this.activeDenominations || []).reduce((s: number, d: any) => s + (Number(this.denominationCounts[d.Denomination_Value]) || 0) * (Number(d.Denomination_Value) || 0), 0);
  }

  get registerTenderTotal(): number { return this.registerTenderRows.reduce((s, r) => s + r.amount, 0); }

  /** Denomination box-la Enter -> adutha box; kadaisi box-la Enter -> Closing Amount */
  onRegisterDenomEnter(event: Event, index: number): void {
    event.preventDefault();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.crx-denom input'));
    const next = inputs[index + 1] || document.getElementById('crfClosing') as HTMLInputElement | null;
    next?.focus();
    next?.select?.();
  }

  closeCashRegister(): void {
    this.isCashRegisterOpen = false;
    this.isCloseRegisterFormOpen = false;
    this.safeDetectChanges();
  }

  openCloseRegisterForm(): void {
    this.isCloseRegisterFormOpen = true;
    this.safeDetectChanges();
  }

  /** Save: remarks venum -> close shift (denominations, actual cash) -> extras save -> print -> done */
  saveCloseRegister(): void {
    // Remarks optional (mandatory illa)
    const sid = this.activeShift?.Shift_Id;
    const summarySnap = this.registerSummary;
    const extras = {
      Shift_Id: sid,
      Complementary_Amount: Number(this.registerComplementaryAmount) || 0,
      Shortage_Amount: this.registerShortage,
      Excess_Amount: this.registerExcess,
      Closed_By: this.currentCashierCode || this.authService.userName || 'admin'
    };
    const denomSnap = (this.activeDenominations || []).map((d: any) => ({
      value: Number(d.Denomination_Value) || 0,
      count: this.denominationCounts[d.Denomination_Value] || 0
    })).filter((d: any) => d.count > 0);
    const closingCash = Number(this.closingPhysicalCash) || 0;
    const expected = this.registerExpectedCash;
    const remarks = this.closingShiftRemarks;
    this.submitCloseShift(() => {
      this.posCounterService.saveCloseExtras(extras as any).pipe(catchError(() => of(null))).subscribe();
      this.isCashRegisterOpen = false;
      this.isCloseRegisterFormOpen = false;
      this.printCashRegisterReport(summarySnap, {
        closingCash, expected, shortage: extras.Shortage_Amount, excess: extras.Excess_Amount,
        complementary: extras.Complementary_Amount, remarks, denominations: denomSnap
      });
    });
  }

  /** Cash register close report - counter printer-ku (80mm). Printer illaina popup print. */

  printCashRegisterReport(summary: any, close: any): void {
    const html = buildCashRegisterReportHtml({
      ...(summary || {}),
      fallbackBranch: this.selectedBranchName,
      fallbackCounter: this.activeTillName,
      showOpening: this.showOpeningCashInShift || this.registerOpeningCash > 0,
      xr: this.shiftXReportData
    }, close);
    const branchCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const tillCode = summary?.header?.Till_Code || this.activeTillCode || localStorage.getItem('Till_Code') || '';
    this.resolvePrinterSetting(branchCode, tillCode).subscribe({
      next: (printer: any) => {
        if (printer && printer.isConfigured !== false) {
          this.dualPrintEngineService.printHtml(html, printer).subscribe({
            next: () => this.showToast('Cash register report printed.', 2500, 'success'),
            error: () => this.openHtmlPrintWindow(html)
          });
        } else {
          this.openHtmlPrintWindow(html);
        }
      },
      error: () => this.openHtmlPrintWindow(html)
    });
  }

  private openHtmlPrintWindow(html: string): void {
    const w = window.open('', '_blank', 'width=420,height=700');
    if (!w) {
      this.showToast('Printer not reachable and popup blocked. Configure the counter printer in Print Studio.', 5000, 'warning');
      return;
    }
    w.document.open();
    w.document.write(html + '<script>window.onload=function(){setTimeout(function(){window.print();},250);}<\/script>');
    w.document.close();
  }

  openCloseShiftModal(): void {
    if (!this.activeShift || !this.activeShift.Shift_Id) {
      this.showToast('No active shift found to close', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.isShiftActionLoading = true;
    const sid = this.activeShift.Shift_Id;
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;

    // Load dynamic denominations and reset counts
    this.resetDenominations();
    this.loadDenominations();

    this.tillShiftService.getCurrentShiftSummary(sid, bCode, this.activeTillCode).subscribe({
      next: (res: any) => {
        this.isShiftActionLoading = false;
        if (res?.status && res?.data && res.data.length > 0) {
          this.shiftXReportData = res.data[0];
          // Default physical cash to 0 so cashier performs denomination counting
          this.closingPhysicalCash = 0;
        }
        this.closingShiftRemarks = '';
        this.isCloseShiftModalOpen = true;
        this.safeDetectChanges();
      },
      error: () => {
        this.isShiftActionLoading = false;
        this.isCloseShiftModalOpen = true;
        this.safeDetectChanges();
      }
    });
  }

  closeCloseShiftModal(): void {
    this.isCloseShiftModalOpen = false;
    this.safeDetectChanges();
  }

  setClosingActualCash(amt: number): void {
    this.closingPhysicalCash = amt;
    this.safeDetectChanges();
  }

  addClosingActualCash(amt: number): void {
    this.closingPhysicalCash = (Number(this.closingPhysicalCash) || 0) + amt;
    this.safeDetectChanges();
  }

  get shiftCashVariance(): number {
    const expected = Number(this.shiftXReportData?.Expected_Cash) || 0;
    const actual = Number(this.closingPhysicalCash) || 0;
    return parseFloat((actual - expected).toFixed(2));
  }

  submitCloseShift(onClosed?: () => void): void {
    if (!this.activeShift || !this.activeShift.Shift_Id) {
      this.showToast('No active shift to close', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.isShiftActionLoading = true;
    const shiftIdToClose = this.activeShift.Shift_Id;
    const shiftNo = this.activeShift?.Shift_No || 1;
    const denomJson = this.buildDenominationsJson();

    this.tillShiftService.closeShift({
      Shift_Id: shiftIdToClose,
      Actual_Cash: Number(this.closingPhysicalCash) || 0,
      Closing_Remarks: this.closingShiftRemarks || '',
      Closed_By: this.authService.userName || 'admin',
      Denominations_Json: denomJson
    }).subscribe({
      next: (res: any) => {
        this.isShiftActionLoading = false;
        this.isCloseShiftModalOpen = false;
        this.isShiftSummaryModalOpen = false;
        if (res?.status) {
          const closedSummary = res.data?.[0] || {};
          this.showToast(`Shift #${shiftNo} closed successfully`, TOAST_DURATION_DEFAULT, 'success');
          // Cash Register screen-la irundhu close panna adhu thaan print pannum; pazhaya modal-ku Z-report
          if (onClosed) onClosed(); else this.printShiftReceipt('Z-REPORT', closedSummary);

          // Clear active shift and local session states
          // (Heartbeat stop - illana closed shift-ku heartbeat poi "SHIFT_CLOSED" -> logout aagidum)
          this.stopHeartbeatTimer();
          this.tillShiftService.storedShiftId = 0;
          this.activeShift = null;
          this.activeTillCode = '';
          this.activeTillName = '';
          localStorage.removeItem('active_shift_id');
          localStorage.removeItem('Till_Code');
          localStorage.removeItem('Till_Name');
          sessionStorage.removeItem('pos_session_token');
          // Close aana shift bills All Orders-la thirumba varakkoodaadhu
          this.localBilledOrders = [];
          this.openShiftIds = null;
          this.filterPlacedOrdersByTab();

          // Logout illa: POS-laye irukkum, billing block. Header "Open Shift" button / bill poda try panna counter select varum.
          this.showToast('Shift closed. Billing is disabled until you open a shift again.', TOAST_DURATION_DEFAULT, 'info');
        } else {
          this.showToast(res.message || 'Failed to close shift', TOAST_DURATION_WARNING, 'warning');
        }
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.isShiftActionLoading = false;
        this.showToast('Shift close error: ' + (err.message || 'Server error'), TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  printShiftReceipt(type: 'X-REPORT' | 'Z-REPORT', data?: any): void {
    const s = data || this.shiftXReportData || {};
    const reportParams: ShiftReportPrintParams = {
      reportType: type,
      branchCode: s.Branch_Code || this.selectedBranchCode || DEFAULT_BRANCH_CODE,
      branchName: this.authService.currentUser?.BranchName || 'SMART POS',
      tillCode: s.Till_Code || this.activeTillCode || 'DEFAULT',
      shiftNo: s.Shift_No || this.activeShift?.Shift_No || 1,
      cashierName: s.Cashier_Code || this.authService.userName || 'Staff',
      openingTime: s.Opening_Time ? new Date(s.Opening_Time).toLocaleString() : '-',
      closingTime: s.Closing_Time ? new Date(s.Closing_Time).toLocaleString() : undefined,
      readingTime: new Date().toLocaleString(),
      openingBalance: s.Opening_Balance || 0,
      cashSales: s.Cash_Sales || s.Total_Cash_Sales || 0,
      upiSales: s.UPI_Sales || s.Total_UPI_Sales || 0,
      cardSales: s.Card_Sales || s.Total_Card_Sales || 0,
      splitSales: s.Split_Sales || s.Total_Split_Sales || 0,
      otherSales: s.Other_Sales || s.Total_Other_Sales || 0,
      totalNetSales: s.Total_Net_Sales || 0,
      totalCashIn: s.Total_Cash_In || 0,
      totalCashOut: s.Total_Cash_Out || 0,
      expectedCash: s.Expected_Cash || 0,
      actualCash: s.Actual_Cash !== undefined ? s.Actual_Cash : this.closingPhysicalCash,
      varianceAmount: s.Variance_Amount !== undefined ? s.Variance_Amount : this.shiftCashVariance,
      billCount: s.Bill_Count || s.Total_Bill_Count || 0,
      cancelledCount: s.Cancelled_Count || s.Total_Cancelled_Count || 0,
      closingRemarks: s.Closing_Remarks || this.closingShiftRemarks,
      tenderBreakdown: Array.isArray(s.Tender_Breakdown || s.tender_Breakdown)
        ? (s.Tender_Breakdown || s.tender_Breakdown).map((tb: any) => ({
          Tender_Code: String(tb.Tender_Code ?? tb.tender_Code ?? ''),
          Tender_Name: String(tb.Tender_Name ?? tb.tender_Name ?? '').trim(),
          Total_Amount: Number(tb.Total_Amount ?? tb.total_Amount ?? 0) || 0
        }))
        : this.dynamicShiftTenders.map(t => ({
          Tender_Code: t.code,
          Tender_Name: t.name,
          Total_Amount: t.amount
        }))
    };

    const html = this.dualPrintEngineService.buildShiftReportHtml(reportParams);
    const w = window.open('', '_blank', 'width=380,height=600');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    }
  }

  openShiftSummaryModal(): void {
    this.isShiftSummaryModalOpen = true;
    this.fetchShiftSummary(true);

    // Live Auto-Refresh every 4 seconds while modal is open
    if (this.shiftSummaryPollTimer) clearInterval(this.shiftSummaryPollTimer);
    this.shiftSummaryPollTimer = setInterval(() => {
      if (this.isShiftSummaryModalOpen) {
        this.fetchShiftSummary(false);
      } else {
        clearInterval(this.shiftSummaryPollTimer);
        this.shiftSummaryPollTimer = null;
      }
    }, 4000);
  }

  refreshShiftSummary(): void {
    this.isShiftSummaryRefreshing = true;
    this.fetchShiftSummary(false);
  }

  fetchShiftSummary(showFullSpinner = false): void {
    if (showFullSpinner && !this.shiftStats) {
      this.isShiftSummaryLoading = true;
    }
    this.safeDetectChanges();

    // 1. Fetch from ShiftController X-Report
    const sid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId;
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    this.tillShiftService.getCurrentShiftSummary(sid, bCode, this.activeTillCode).subscribe({
      next: (res: any) => {
        if (res?.status && res?.data && res.data.length > 0) {
          this.shiftXReportData = res.data[0];
        }
      }
    });

    // 2. Fetch existing shift summary
    this.authService.getShiftSummary().subscribe({
      next: (res: any) => {
        this.isShiftSummaryLoading = false;
        this.isShiftSummaryRefreshing = false;
        if (res?.status && res?.shiftStats) {
          this.shiftStats = res.shiftStats;
          if (res.shiftStats.DurationText) {
            this.shiftDurationText = res.shiftStats.DurationText;
          }
        } else {
          this.shiftStats = {
            UserCode: this.authService.userCode,
            LoginTime: this.authService.loginTime,
            CurrentTime: new Date().toLocaleTimeString(),
            DurationMinutes: 0,
            DurationText: this.shiftDurationText || 'Just Started',
            TotalKots: 0,
            TotalItemsQty: 0,
            TotalKotAmount: 0,
            TotalBills: this.localBilledOrders.length,
            CashAmount: 0,
            UpiAmount: 0,
            SplitAmount: 0,
            CardAmount: 0,
            TotalBilledAmount: 0
          };
        }
        this.safeDetectChanges();
      },
      error: (err) => {
        this.isShiftSummaryLoading = false;
        this.isShiftSummaryRefreshing = false;
        console.error('[ShiftSummary] Error loading shift stats:', err);
        this.safeDetectChanges();
      }
    });
  }

  closeShiftSummaryModal(): void {
    this.isShiftSummaryModalOpen = false;
    if (this.shiftSummaryPollTimer) {
      clearInterval(this.shiftSummaryPollTimer);
      this.shiftSummaryPollTimer = null;
    }
    this.safeDetectChanges();
  }

  onPosLogout(): void {
    this.openSweetAlert({
      title: 'Logout?',
      text: `Logout ${this.authService.userName}? Your shift will stay open — use "Close Shift" to close it.`,
      icon: 'question',
      confirmText: 'Yes, Logout',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.authService.logout().subscribe({
          next: () => {
            window.location.href = '#/login';
          },
          error: () => {
            window.location.href = '#/login';
          }
        });
      }
    });
  }


  customerErrorMessage = '';

  safeDetectChanges() {
    this.ngZone.run(() => {
      if (!(this.cdr as any).destroyed) {
        this.cdr.markForCheck();
        try {
          this.cdr.detectChanges();
        } catch { }
        setTimeout(() => {
          if (!(this.cdr as any).destroyed) {
            this.cdr.markForCheck();
            try {
              this.cdr.detectChanges();
            } catch { }
          }
        }, 0);
      }
    });
  }

  loadBranchSettings() {
    if (!this.selectedBranchCode) return;

    // Bakery Mode: Default to Take Away (never Dine In)
    if (this.orderType === 'Dine In') {
      this.orderType = 'Take Away';
    }

    // Load Billing settings (for Service Charge, Delivery Charge, GST & Rounding)
    const scEnableVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Enable_Service_Charge', false);
    this.enableServiceChargeSetting = scEnableVal === true || scEnableVal === 'true';
    this.serviceChargeType = (this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Service_Charge_Type', 'PCT') as 'PCT' | 'FIXED') || 'PCT';
    this.serviceChargeValue = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Service_Charge_Value', this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Service_Charge_Pct', 0))) || 0;
    this.serviceChargePct = this.serviceChargeType === 'PCT' ? this.serviceChargeValue : 0;

    const dcEnableVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Enable_Delivery_Charge', false);
    this.enableDeliveryChargeSetting = dcEnableVal === true || dcEnableVal === 'true';
    this.deliveryChargeType = (this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Delivery_Charge_Type', 'FIXED') as 'PCT' | 'FIXED') || 'FIXED';
    this.deliveryChargeValue = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Delivery_Charge_Value', 0)) || 0;

    const mgrOvrVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Allow_Manager_Override_Charge', true);
    this.allowManagerOverrideCharge = mgrOvrVal === true || mgrOvrVal === 'true';

    const cshOvrVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Allow_Cashier_Override_Charge', false);
    this.allowCashierOverrideCharge = cshOvrVal === true || cshOvrVal === 'true';

    const wtrOvrVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Allow_Waiter_Override_Charge', false);
    this.allowWaiterOverrideCharge = wtrOvrVal === true || wtrOvrVal === 'true';

    const gstRegVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'GST_Registered', true);
    this.gstRegisteredSetting = gstRegVal === true || gstRegVal === 'true' || gstRegVal === 1 || gstRegVal === '1';

    const gstIncVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'GST_Inclusive', false);
    this.gstInclusiveSetting = gstIncVal === true || gstIncVal === 'true' || gstIncVal === 1 || gstIncVal === '1';

    this.defaultGstSlabSetting = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Default_GST_Slab', 5)) || 5;

    this.roundOffModeSetting = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Round_Off_Mode', 'NEAREST');
    this.minOrderValueSetting = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Min_Order_Value', '0')) || 0;
    this.maxDiscountPctSetting = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Max_Discount_Pct', '60')) || 60;
    this.autoDiscountAfterAmountSetting = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Auto_Discount_After_Amount', '0')) || 0;
    this.autoDiscountPctSetting = Number(this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'BILLING', 'Auto_Discount_Pct', '0')) || 0;

    // Load Grams Popup Setting (Dynamic toggle for Bakery Mode weight quantity modal)
    this.enableGramsPopupSetting = this.branchSettingsService.isGramsPopupEnabled(this.selectedBranchCode);

    // Load Billing Sound Setting (Success chime toggle from Control Panel)
    this.enablePaymentSoundAlert = this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode);

    // Load Payment settings (Token & Header Settings)
    const indTokenVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'PAYMENT', 'Individual_Token', 'false');
    this.individualTokenSetting = indTokenVal === true || indTokenVal === 'true';

    this.tokenIncludeBillSetting = false;

    this.directBillHeaderText = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'PAYMENT', 'DirectBill_Header_Text', '');
    this.enablePhysicalKOTPrinting = false;
    this.enableKDSSaving = false;

    // Load Display settings (for Cart Width)
    this.cartWidth = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'DISPLAY', 'Cart_Width', 'STANDARD');

    const shortcutsVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'DISPLAY', 'Enable_Keyboard_Shortcuts', 'true');
    this.enableKeyboardShortcuts = shortcutsVal === true || shortcutsVal === 'true';

    this.receiptPrintModeSetting = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'DISPLAY', 'Print_Mode_Receipt', 'DIRECT');
    const popupVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'DISPLAY', 'Amount_Received_Popup', 'true');
    this.enableAmountReceivedPopup = popupVal === true || popupVal === 'true';

    // Bakery Mode: Keep Table View disabled so POS opens directly on billing screen
    this.isTableViewActive = false;
    /*
    const isTablePermitted = this.authService.hasPermission('TABLE_VIEW') && this.branchSettingsService.isTableManagementEnabled(this.selectedBranchCode);
    if (!isTablePermitted || this.isTableViewLocked) {
      this.isTableViewActive = false;
    } else {
      const session = this.posSessionService.getSession();
      if (session && session.isTableViewActive !== undefined) {
        this.isTableViewActive = session.isTableViewActive;
      } else {
        const tableViewVal = this.branchSettingsService.getSettingValue(this.selectedBranchCode, 'DISPLAY', 'Enable_Table_View', 'false');
        this.isTableViewActive = tableViewVal === true || tableViewVal === 'true' || tableViewVal === '1';
      }
    }
    console.log('[Settings] Loaded Enable_Table_View -> isTableViewActive:', this.isTableViewActive);
    this.ensureValidTableViewDensity();
    */
  }

  ngOnInit() {
    // 0. Permission Guard Check (allows access if user has Modern OR Classic POS permission and setting is enabled)
    const isModernBranch = this.branchSettingsService.isModernPosEnabled(this.selectedBranchCode);
    const isClassicBranch = this.branchSettingsService.isClassicPosEnabled(this.selectedBranchCode);

    // Control Panel "Sidebar Menu Access" set pannirundhaa adhu; illana pazhaya POS permission
    const mPos = this.authService.menuAccess('MENU_POS');
    const mClassic = this.authService.menuAccess('MENU_CLASSIC_VIEW');
    const hasModern = isModernBranch && (mPos !== null ? mPos : (this.authService.isAdmin() || this.authService.hasPermission('POS_MODERN_VIEW') || this.authService.hasPermission('MODERN_POS')));
    const hasClassic = isClassicBranch && (mClassic !== null ? mClassic : (this.authService.isAdmin() || this.authService.hasPermission('POS_CLASSIC_VIEW') || this.authService.hasPermission('CLASSIC_POS')));

    if (!hasModern && !hasClassic) {
      this.router.navigateByUrl('/home');
      return;
    }

    // Set initial view mode strictly based on current URL route ONLY (never from localStorage)
    // Sidebar "POS" => /pos => always modern
    // Sidebar "Classic View" => /pos/classic => always classic
    try {
      const currentUrl = this.router.url || (typeof window !== 'undefined' ? window.location.pathname + window.location.hash : '');
      const isClassicUrl = currentUrl.includes('/pos/classic') || (this.route?.snapshot?.data?.['viewMode'] === 'classic');

      if (isClassicUrl) {
        this.posViewMode = 'classic';
      } else {
        this.posViewMode = 'modern';
      }

      // Branch-level override: if branch only supports one mode, force that mode
      if (!hasModern && hasClassic) {
        this.posViewMode = 'classic';
        if (!isClassicUrl) {
          this.router.navigateByUrl('/pos/classic', { replaceUrl: true });
        }
      } else if (hasModern && !hasClassic) {
        this.posViewMode = 'modern';
        if (isClassicUrl) {
          this.router.navigateByUrl('/pos', { replaceUrl: true });
        }
      }

      localStorage.setItem('smart_pos_view_mode', this.posViewMode);
    } catch (e) { }

    // Listen to router navigation events so clicking sidebar links ('Modern POS' vs 'Classic POS') switches view dynamically
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      const url = event.urlAfterRedirects || event.url || this.router.url;
      if (url.includes('/pos/classic')) {
        this.posViewMode = 'classic';
      } else if (url === '/pos' || url.startsWith('/pos?') || url.startsWith('/pos#')) {
        this.posViewMode = 'modern';
      }
      localStorage.setItem('smart_pos_view_mode', this.posViewMode);
      if (this.posViewMode === 'classic') {
        this.isTableViewActive = false;
        this.loadClassicRecentTransactions(true);
        setTimeout(() => this.focusFastSearch(), 80);
      }
      this.safeDetectChanges();
    });

    // Restore Table View lock state
    try {
      const lockedVal = localStorage.getItem('POS_TABLE_VIEW_LOCKED');
      this.isTableViewLocked = lockedVal === 'true';
    } catch (e) { }

    // FIX: Restore selectedBranchCode FIRST before calling loadActiveTillShift
    // so that checkActiveSession uses the correct branch code, not the default 'BR001'
    const branchData = localStorage.getItem('Login_Details');
    if (branchData) {
      try {
        const parsed = JSON.parse(branchData);
        this.selectedBranchCode = parsed.Branch_Code || '';
      } catch (e) {
        console.error('Error parsing Login_Details in POS', e);
      }
    }

    // App Settings cache refresh: Open Register options + ella branch Header/Footer (receipt print)
    this.appSettingsService.refreshGeneralCache(this.selectedBranchCode || this.authService.branchCode || '');
    this.appSettingsService.refreshAllBranchPrintCache(this.selectedBranchCode || this.authService.branchCode || '');

    // Restore session synchronously at the very beginning of ngOnInit
    this.restoreActivePosSession();
    this.startShiftTimer();
    this.loadActiveTillShift();

    // [DISABLED Split Item Billing]
    // // Sequential FIFO Print Queue for Split Bills (ensures back-to-back thermal jobs never collide or terminate stream)
    // this.subscriptions.add(
    //   this.splitPrintQueue$.pipe(
    //     concatMap(job => job().pipe(
    //       catchError((err) => {
    //         console.error('[SPLIT-PRINT-QUEUE] Job failed:', err);
    //         return of(null);
    //       })
    //     ))
    //   ).subscribe()
    // );

    this.initProductSearchStreams();

    if (this.authService.userRole && !this.authService.isAdmin()) {
      this.authService.loadRolePermissions(this.authService.userRole);
    }
    this.loadBranchSettings();
    this.loadSeatStatuses();
    this.refreshDeliveryPendingCount();
    if (this.selectedBranchCode) {
      this.printStudioService.getDefaultTemplate(this.selectedBranchCode, 'Sale bill').subscribe({
        next: (layout) => {
          if (layout && layout.items) {
            localStorage.setItem('Active_Receipt_Layout', JSON.stringify(layout));
            localStorage.setItem('Active_Receipt_Layout_' + this.selectedBranchCode, JSON.stringify(layout));
            console.log('[PRINT] Eagerly cached active print studio layout on startup.');
          }
        },
        error: () => { }
      });

      forkJoin({
        billing: this.branchSettingsService.getSettings(this.selectedBranchCode, 'BILLING'),
        payment: this.branchSettingsService.getSettings(this.selectedBranchCode, 'PAYMENT'),
        display: this.branchSettingsService.getSettings(this.selectedBranchCode, 'DISPLAY')
      }).subscribe({
        next: () => {
          this.loadBranchSettings();
          this.loadSeatStatuses();
          this.refreshDeliveryPendingCount();
          const isTablePermittedSess = this.authService.hasPermission('TABLE_VIEW') && this.branchSettingsService.isTableManagementEnabled(this.selectedBranchCode);
          if (!isTablePermittedSess || this.isTableViewLocked) {
            this.isTableViewActive = false;
          } else {
            const sess = this.posSessionService.getSession();
            if (sess && sess.isTableViewActive !== undefined) {
              this.isTableViewActive = sess.isTableViewActive;
            }
          }
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Error fetching settings on startup:', err);
        }
      });
    }

    this.updateClock();
    this.clockInterval = setInterval(() => this.updateClock(), 1000);
    this.loadAllData();
    if (this.posViewMode === 'classic') {
      this.loadClassicRecentTransactions(true);
    }
    if (this.classicRecentTxnTimer) {
      clearInterval(this.classicRecentTxnTimer);
    }
    this.classicRecentTxnTimer = setInterval(() => {
      if (this.posViewMode === 'classic') {
        this.loadClassicRecentTransactions(false);
      }
    }, 30000);
    // Real-time API sync for Classic POS Quick Settings & accurate initial focus
    this.posQuickSettingsService.refreshSettingsFromApi(this.selectedBranchCode).subscribe(() => {
      if (this.posViewMode === 'classic') {
        setTimeout(() => this.focusFastSearch(), 100);
      }
    });
    this.initSamplePlacedOrders();
    this.initSampleHeldOrders();
    // Sync isFullscreen with the actual browser fullscreen state
    // so the button label stays accurate even when user presses Esc.
    this._fullscreenChangeHandler = () => {
      const doc = document as any;
      this.isFullscreen = !!(
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      );
      this.safeDetectChanges();
    };
    this._fullscreenChangeHandler = () => {
      const doc = document as any;
      this.isFullscreen = !!(
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      );
      this.safeDetectChanges();
    };
    document.addEventListener('fullscreenchange', this._fullscreenChangeHandler);
    document.addEventListener('webkitfullscreenchange', this._fullscreenChangeHandler);
    document.addEventListener('mozfullscreenchange', this._fullscreenChangeHandler);
    document.addEventListener('MSFullscreenChange', this._fullscreenChangeHandler);

    this._beforeUnloadHandler = () => {
      const sid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId;
      if (sid && sid > 0) {
        this.tillShiftService.sendBeaconOffline(sid);
      }
    };
    window.addEventListener('beforeunload', this._beforeUnloadHandler);

    this.focusBarcodeSearch();
    this.initPOSSignalR();
  }

  private _beforeUnloadHandler?: any;

  ngAfterViewInit() {
    if (this.posViewMode === 'classic') {
      this.focusFastSearch();
    } else {
      this.focusBarcodeSearch();
    }
  }

  ngOnDestroy() {
    this.detachProfileOutsideListener();
    this.clearFastFocusTimeouts();
    this.clearBarcodeFocusTimeouts();
    clearInterval(this.clockInterval);
    if (this.classicRecentTxnTimer) {
      clearInterval(this.classicRecentTxnTimer);
      this.classicRecentTxnTimer = null;
    }
    this.stopKitchenTimer();
    this.stopHeartbeatTimer();
    const sid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId;
    if (sid && sid > 0) {
      this.tillShiftService.sendBeaconOffline(sid);
    }
    if (this._beforeUnloadHandler) {
      window.removeEventListener('beforeunload', this._beforeUnloadHandler);
    }
    this.subscriptions.unsubscribe();
    this.paymentQrService.stopStatusPolling();
    if (this.successToastTimer) {
      clearTimeout(this.successToastTimer);
    }
    this.clearAllToastTimers();
    // Remove fullscreen event listeners to prevent memory leaks
    if (this._fullscreenChangeHandler) {
      document.removeEventListener('fullscreenchange', this._fullscreenChangeHandler);
      document.removeEventListener('webkitfullscreenchange', this._fullscreenChangeHandler);
      document.removeEventListener('mozfullscreenchange', this._fullscreenChangeHandler);
      document.removeEventListener('MSFullscreenChange', this._fullscreenChangeHandler);
    }
    if (this.posHubConnection) {
      this.posHubConnection.stop()
        .catch((err: any) => console.error('Error stopping POS SignalR connection:', err));
    }
    if (this.shiftSummaryPollTimer) {
      clearInterval(this.shiftSummaryPollTimer);
      this.shiftSummaryPollTimer = null;
    }
    if (this.shiftIntervalTimer) {
      clearInterval(this.shiftIntervalTimer);
      this.shiftIntervalTimer = null;
    }
    if (this._sessionPersistTimer) {
      clearTimeout(this._sessionPersistTimer);
      this._sessionPersistTimer = null;
    }
    this.persistCurrentPosSession();
  }

  /**
   * Fires every second to update the live clock in the header.
   */
  private updateClock() {
    const now = new Date();
    this.currentDate = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    this.currentTime = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  private initPOSSignalR() {
    // Bakery Mode: KDS / Kitchen SignalR notifications & Delayed KOT toasts disabled
    return;
    /*
    try {
      this.posHubConnection = this.kdsDisplayService.createHubConnection();

      this.posHubConnection.on('KitchenItemCompleted', (kotNo: string, kitchenName: string) => {
        console.log(`KDS Notification: ${kitchenName} completed order ${kotNo}`);
        this.playSuccessSound(); // Play success chime when completed in KDS!
        this.showToast(`KOT ${kotNo} is READY at ${kitchenName}!`, 5000, 'success');

        // Remove from notifications array when completed
        this.notifications = this.notifications.filter(n => !(n.kotNo === kotNo));
        this.cdr.detectChanges();
      });

      this.posHubConnection.on('KOTDelayAlertReceived', (kotNo: string, kitchenCode: string, kitchenName: string, itemNames: string) => {
        console.log(`KDS Alert: KOT ${kotNo} is delayed in ${kitchenName}. Items: ${itemNames}`);

        // Add to notifications if not already present
        const exists = this.notifications.some(n => n.kotNo === kotNo);
        if (!exists) {
          this.notifications.unshift({
            kotNo,
            kitchenCode,
            kitchenName,
            productNames: itemNames,
            timeElapsed: 'Overtime',
            timestamp: new Date()
          });
          this.playWarningSound(); // Play alert warning sound
          this.showToast(`KOT ${kotNo} is delayed in ${kitchenName}!`, 5000, 'warning');
          this.cdr.detectChanges();
        }
      });

      this.posHubConnection.start()
        .then(() => {
          console.log('POS connected to Kitchen Hub');
          this.posHubConnection?.invoke('JoinPOSGroup')
            .catch((err: any) => console.error('Error joining POS group on SignalR Hub:', err));
        })
        .catch((err: any) => {
          console.error('POS SignalR connection error:', err);
        });
    } catch (e) {
      console.error('Failed to init POS SignalR connection:', e);
    }
    */
  }

  /**
   * Fetches all master data in parallel using forkJoin (9 APIs).
   * Runs once on ngOnInit. Sets products, categories, customers, tables,
   * employees, branches, kitchens, cookingNotes, and initial KOT list.
   *
   * STARTUP SEQUENCE:
   *  1. All 9 API calls fire simultaneously.
   *  2. On success: filters active-only records, sets selectedBranchCode to first branch.
   *  3. Rebuilds occupiedTableCodes and filters the order list panel.
   *  4. finalize() sets loading = false regardless of success/error.
   */
  private loadAllData() {
    this.loading = true;

    // Resolve logged in branch code
    let bCode = this.selectedBranchCode;
    if (!bCode) {
      try {
        const branchData = localStorage.getItem('Login_Details');
        if (branchData) bCode = JSON.parse(branchData).Branch_Code || '';
      } catch { }
    }

    // ── FAST LOAD ──
    // 1. Billing-ku venum (products, categories, branches, tenders, GST) mattum first -> screen udane ready.
    // 2. Customers / tables / employees / kitchens / notes / order list -> background-la.
    // 3. Munnadi load aana data (POS <-> Classic / Dashboard -> POS) memory cache-la irundhu udane kaatum, apram refresh.
    const cached = POS_MASTER_CACHE && POS_MASTER_CACHE.branch === (bCode || '') ? POS_MASTER_CACHE : null;
    if (cached) {
      this.applyCriticalPosData(cached.res, false);
      this.loading = false;
      this.cdr.detectChanges();
      this.focusBarcodeSearch();
    }

    const sub = forkJoin({
      products: this.posService.getAvailableProducts(bCode),
      categories: this.posService.getCategories(),
      branches: this.posService.getBranches(),
      tenders: this.tenderService.getTenders(),
      gstList: this.hsnGstService.getHsnGstList()  // Full HSN+GST list — includes ALL entries new/old
    }).pipe(finalize(() => {
      this.loading = false;
      this.cdr.detectChanges();
      if (!cached) this.focusBarcodeSearch();
    })).subscribe({
      next: (res: any) => {
        POS_MASTER_CACHE = { branch: bCode || '', res };
        this.applyCriticalPosData(res, !!cached);
        this.safeDetectChanges();
      },
      error: (err) => {
        console.error('Failed to load POS data', err);
      }
    });
    this.subscriptions.add(sub);

    // Background: billing-ai block pannaadhu
    const sub2 = forkJoin({
      customers: this.posService.getCustomers().pipe(catchError(() => of({ data: [] }))),
      tables: this.posService.getFloorTables().pipe(catchError(() => of({ data: [] }))),
      employees: this.posService.getEmployees().pipe(catchError(() => of({ data: [] }))),
      kotList: this.posService.getKOTList(bCode).pipe(catchError(() => of({ data: [] }))),
      kitchens: this.kitchenService.getKitchens().pipe(catchError(() => of({ data: [] }))),
      cookingNotes: this.cookingNotesService.getCookingNotes().pipe(catchError(() => of({ data: [] })))
    }).subscribe({
      next: (res: any) => {
        this.customers = (res.customers?.data || []).filter((c: any) => c.Is_Active === 'A');
        this.floorTables = (res.tables?.data || [])
          .filter((t: any) => t.Is_Active === 'A' && (!t.Branch_Code || t.Branch_Code === this.selectedBranchCode || t.Branch_Code === 'ALL'))
          .sort((a: any, b: any) => {
            const codeA = a.Table_Code || '';
            const codeB = b.Table_Code || '';
            return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
          });
        this.employees = (res.employees?.data || []).filter((e: any) => e.Is_Active === 'A');
        const kList = res.kitchens?.data || res.kitchens;
        this.kitchens = Array.isArray(kList) ? kList : [];
        const cnList = res.cookingNotes?.data || res.cookingNotes;
        if (Array.isArray(cnList)) {
          const seenNotes = new Set<string>();
          this.cookingNotes = [];
          for (const cn of cnList) {
            if (cn.Is_Active !== 'A') continue;
            const name = (cn.Cooking_Notes || '').trim();
            const upper = name.toUpperCase();
            if (!name || seenNotes.has(upper)) continue;
            seenNotes.add(upper);
            this.cookingNotes.push(cn);
          }
        } else {
          this.cookingNotes = [];
        }

        // Initialize occupied tables list and filter records
        this.rawKotRecords = res.kotList?.data || res.kotList || [];
        this.rebuildOccupiedTables();
        this.filterPlacedOrdersByTab();
        this.safeDetectChanges();
      },
      error: (err) => console.error('Failed to load POS background data', err)
    });
    this.subscriptions.add(sub2);
  }

  /** Products / categories / branches / tenders / GST apply (cache + fresh rendu-kum). silent = refresh mattum */
  private applyCriticalPosData(res: any, silent: boolean): void {
    this.gstMasterList = res.gstList?.data || res.gstList || [];
    this.products = (res.products?.data || []).filter((p: any) => p.Is_Active !== 'D').map((p: any) => {
      const gstRate = resolveItemGstRate(p, this.gstMasterList);
      // gstRate meanings:
      //  number > 0 : resolved from GST master ✅
      //  0          : non-taxable item ✅
      //  -1         : no GST_Code assigned in Product Master (yellow badge, uses defaultSlab)
      //  null       : GST_Code exists but NOT in gstMasterList (RED badge, blocks checkout)
      if (gstRate === null) {
        console.warn(
          `[GST HARD ERR] "${p.Product_Name}" (${p.Product_Code}) has GST_Code="${p.GST_Code || p.Gst_Code || '—'}" ` +
          `but it was NOT found in gstMasterList (${this.gstMasterList.length} entries). Fix HSN-GST Master.`
        );
      }
      return this.mapPosProductFields(p, gstRate);
    });
    // Prepend 'All Items' and 'Favorites' sentinels so they appear first and second in category chip list
    const favCount = this.products.filter((p: any) => p.Is_Favorite === 'Y').length;
    this.categories = [
      { Category_Code: CATEGORY_ALL, Category_Name: 'All Items', Product_Count: this.products.length },
      { Category_Code: CATEGORY_FAVORITE, Category_Name: 'Favorites', Product_Count: favCount },
      ...(res.categories?.data || []).filter((c: any) => c.Is_Active === 'A')
    ];
    this.updateCategoryProductCounts();
    // Branches â€” pick first active branch as default if unset or inactive
    this.branches = (res.branches?.data || []).filter((b: any) => b.Is_Active === 'A');
    // Admin thavira matha users avanga branch mattum thaan (vera branch-ku switch aagakoodaadhu)
    if (!this.authService.isAdmin()) {
      const ownBranch = String(this.authService.branchCode || this.selectedBranchCode || '').trim().toUpperCase();
      if (ownBranch) {
        this.branches = this.branches.filter((b: any) => String(b.Branch_Code || '').trim().toUpperCase() === ownBranch);
      }
    }
    const hasValidActiveBranch = !!this.selectedBranchCode &&
      this.branches.some((b: any) => b.Branch_Code === this.selectedBranchCode);
    if (this.branches.length > 0 && !hasValidActiveBranch) {
      this.selectedBranchCode = this.branches[0].Branch_Code;
      if (this.selectedBranchCode) {
        this.branchSettingsService.getSettings(this.selectedBranchCode, 'BILLING').subscribe({
          next: () => {
            this.loadBranchSettings();
            this.safeDetectChanges();
          },
          error: () => { }
        });
      }
    }
    try {
      const activeB = (this.branches || []).find((b: any) => b.Branch_Code === this.selectedBranchCode) || (this.branches || [])[0];
      if (activeB) localStorage.setItem('POS_ACTIVE_BRANCH', JSON.stringify(activeB));
    } catch { }
    if (this.posViewMode === 'classic') {
      this.loadClassicRecentTransactions(false);
    }

    // Tenders from Tender Master
    const tList = res.tenders?.data || res.tenders || [];
    this.populateActiveTenders(tList);


    // Restore in-flight active POS session (cart, payment mode, table, customer, etc.) - first time mattum
    if (!silent) this.restoreActivePosSession();

  }

  /**
   * Silently refreshes products and live stock balance in the background
   * without affecting UI state, customer, or table selection.
   */
  reloadProductsSilently(): void {
    let bCode = this.selectedBranchCode;
    if (!bCode) {
      try {
        const branchData = localStorage.getItem('Login_Details');
        if (branchData) bCode = JSON.parse(branchData).Branch_Code || '';
      } catch { }
    }
    this.posService.getAvailableProducts(bCode).subscribe({
      next: (res: any) => {
        if (!res || !res.data) return;
        const newProducts = (res.data || []).filter((p: any) => p.Is_Active !== 'D').map((p: any) => this.mapPosProductFields(p));

        // Update in-place to preserve references
        const stockMap = new Map<string, { currentStock: number, minAlert: number }>();
        newProducts.forEach((p: any) => {
          stockMap.set(p.Product_Code, {
            currentStock: Number(p.Current_Stock || 0),
            minAlert: Number(p.Min_Alert_Qty || 10)
          });
        });

        this.products.forEach((p: any) => {
          const s = stockMap.get(p.Product_Code);
          if (s) {
            p.Current_Stock = s.currentStock;
            p.Min_Alert_Qty = s.minAlert;
          }
        });

        this.safeDetectChanges();
      },
      error: (err) => console.warn('[POS] Silent stock reload warning:', err)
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
        { code: 'T00003', name: 'CARD', amount: 0, order: 3 },
        { code: 'T00006', name: 'DUE', amount: 0, order: 4 }
      ];
    }
  }

  private resolveBranchCodeForApi(): string {
    let bCode = this.selectedBranchCode;
    if (!bCode) {
      try {
        const branchData = localStorage.getItem('Login_Details');
        if (branchData) bCode = JSON.parse(branchData).Branch_Code || '';
      } catch { }
    }
    return bCode || '';
  }

  private mapPosProductFields(p: any, precomputedGstRate?: number | null): any {
    const gstRate = precomputedGstRate !== undefined ? precomputedGstRate : resolveItemGstRate(p, this.gstMasterList);
    return {
      ...p,
      Is_Taxable: (gstRate !== null && gstRate > 0) ? 'Y' : (p.Is_Taxable || 'Y'),
      GST_Percentage: gstRate,
      Gst_Name: (gstRate !== null && gstRate !== -1 && gstRate >= 0)
        ? String(gstRate) + '%'
        : (p.Gst_Name || p.GST_Name || '')
    };
  }

  private extractSearchTerm(rawQuery: string): { term: string; isPureNumber: boolean } {
    const rawQ = (rawQuery || '').trim();
    if (!rawQ) return { term: '', isPureNumber: false };

    // Handle multiplier syntax e.g. "7*4", "9*22", "TEA*2", "7*"
    const multiMatch = rawQ.match(/^([a-zA-Z0-9_\-]+)\s*[\*xX]\s*(\d*)$/);
    const searchPart = multiMatch ? multiMatch[1].trim() : rawQ;
    return {
      term: searchPart,
      isPureNumber: /^\d+$/.test(searchPart)
    };
  }

  private filterByCategoryOnly(list: any[], categoryCode: string): any[] {
    let items = (list || []).filter(p => p.Is_Active !== 'D');
    if (categoryCode === CATEGORY_FAVORITE) {
      items = items.filter(p => p.Is_Favorite === 'Y');
    } else if (categoryCode && categoryCode !== CATEGORY_ALL) {
      items = items.filter(p => p.Category_Code === categoryCode);
    }
    return items;
  }

  private findExactCodeOrBarcode(list: any[], lowerQuery: string): any {
    if (!lowerQuery || !Array.isArray(list) || list.length === 0) return null;
    return list.find((p: any) => {
      const b = String(p.Barcode || '').trim().toLowerCase();
      const sb = String(p.Secondary_Barcode || '').trim().toLowerCase();
      const sku = String(p.SKU_Code || '').trim().toLowerCase();
      const s = String(p.Short_Name || '').trim().toLowerCase();
      const c = String(p.Product_Code || '').trim().toLowerCase();
      return b === lowerQuery || sb === lowerQuery || sku === lowerQuery || s === lowerQuery || c === lowerQuery;
    }) || null;
  }

  private filterProductsUnifiedLocal(
    list: any[],
    rawTerm: string,
    searchMode: 'ALL' | 'NAME' | 'BARCODE' = 'ALL',
    categoryCode: string = CATEGORY_ALL
  ): any[] {
    const q = (rawTerm || '').trim().toLowerCase();
    const baseItems = this.filterByCategoryOnly(list, categoryCode);
    if (!q) return baseItems;

    if (searchMode === 'BARCODE') {
      const exactMatches = baseItems.filter((p: any) => {
        const b = String(p.Barcode || '').trim().toLowerCase();
        const sb = String(p.Secondary_Barcode || '').trim().toLowerCase();
        const s = String(p.Short_Name || '').trim().toLowerCase();
        const c = String(p.Product_Code || '').trim().toLowerCase();
        return b === q || sb === q || s === q || c === q;
      });
      if (exactMatches.length > 0) return exactMatches;

      return baseItems.filter((p: any) => {
        const b = String(p.Barcode || '').trim().toLowerCase();
        const sb = String(p.Secondary_Barcode || '').trim().toLowerCase();
        const s = String(p.Short_Name || '').trim().toLowerCase();
        const c = String(p.Product_Code || '').trim().toLowerCase();
        return b.includes(q) || sb.includes(q) || s.includes(q) || c.includes(q);
      });
    }

    const matched = baseItems.filter((p: any) => {
      const name = String(p.Product_Name || '').trim().toLowerCase();
      const shortName = String(p.Short_Name || '').trim().toLowerCase();
      if (searchMode === 'NAME') {
        return name.includes(q) || shortName.includes(q);
      }
      const b = String(p.Barcode || '').trim().toLowerCase();
      const sb = String(p.Secondary_Barcode || '').trim().toLowerCase();
      const c = String(p.Product_Code || '').trim().toLowerCase();
      return name.includes(q) || shortName.includes(q) || b.includes(q) || sb.includes(q) || c.includes(q);
    });

    const rankItem = (p: any): number => {
      const name = String(p.Product_Name || '').trim().toLowerCase();
      const shortName = String(p.Short_Name || '').trim().toLowerCase();
      const b = String(p.Barcode || '').trim().toLowerCase();
      const sb = String(p.Secondary_Barcode || '').trim().toLowerCase();
      const c = String(p.Product_Code || '').trim().toLowerCase();
      if (b === q || sb === q || c === q || shortName === q) return 0;
      if (name === q) return 1;
      if (name.startsWith(q)) return 2;
      if (b.startsWith(q) || shortName.startsWith(q) || c.startsWith(q)) return 3;
      return 4;
    };

    return matched.sort((a: any, b: any) => {
      const rDiff = rankItem(a) - rankItem(b);
      if (rDiff !== 0) return rDiff;
      return String(a.Product_Name || '').localeCompare(String(b.Product_Name || ''));
    });
  }

  private resetModernSearchState(): void {
    this.modernSearchResults = null;
    this.modernSearchSuggestions = [];
    this.modernSearchDropdownOpen = false;
    this.modernSelectedSuggestionIndex = 0;
    this.modernSuggestionNavigated = false;
    this.isModernSearching = false;
    this.modernSearchSubject.next({ query: '', branchCode: '', categoryCode: '' });
  }

  private scrollActiveModernSuggestionIntoView(): void {
    setTimeout(() => {
      const dropdown = document.querySelector('.modern-search-suggestions-dropdown') as HTMLElement;
      if (!dropdown) return;
      const activeRow = dropdown.querySelector('.search-dropdown-row.active-row') as HTMLElement;
      if (activeRow) {
        const rowTop = activeRow.offsetTop;
        const rowBottom = rowTop + activeRow.offsetHeight;
        const containerTop = dropdown.scrollTop;
        const containerBottom = containerTop + dropdown.clientHeight;
        if (rowTop < containerTop) {
          dropdown.scrollTop = rowTop;
        } else if (rowBottom > containerBottom) {
          dropdown.scrollTop = rowBottom - dropdown.clientHeight;
        }
      }
    }, 10);
  }

  onModernSearchFocus(): void {
    const { term } = this.extractSearchTerm(this.searchQuery || '');
    if (term && this.modernSearchSuggestions.length > 0) {
      this.modernSearchDropdownOpen = true;
    }
  }

  onModernSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      if (this.modernSearchSuggestions.length > 0) {
        event.preventDefault();
        if (!this.modernSearchDropdownOpen) {
          this.modernSearchDropdownOpen = true;
          this.modernSelectedSuggestionIndex = 0;
        } else {
          this.modernSelectedSuggestionIndex = (this.modernSelectedSuggestionIndex + 1) % this.modernSearchSuggestions.length;
        }
        this.modernSuggestionNavigated = true;
        this.scrollActiveModernSuggestionIntoView();
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      if (this.modernSearchSuggestions.length > 0) {
        event.preventDefault();
        this.modernSearchDropdownOpen = true;
        this.modernSelectedSuggestionIndex = (this.modernSelectedSuggestionIndex - 1 + this.modernSearchSuggestions.length) % this.modernSearchSuggestions.length;
        this.modernSuggestionNavigated = true;
        this.scrollActiveModernSuggestionIntoView();
      }
      return;
    }

    if (event.key === 'Escape') {
      this.modernSearchDropdownOpen = false;
      this.modernSuggestionNavigated = false;
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const highlighted = this.modernSearchDropdownOpen ? this.modernSearchSuggestions[this.modernSelectedSuggestionIndex] : null;
      if (highlighted) {
        const q = (this.searchQuery || '').trim();
        // Barcode / code exact match illa "7*4" maari qty format -> pazhaya submit logic
        const isQtyFormat = /[\*xX]\s*\d+\s*$/.test(q);
        const exact = !this.modernSuggestionNavigated && q
          ? this.findExactCodeOrBarcode(this.products, q.toLowerCase())
          : null;
        if (!isQtyFormat && !exact) {
          // Dropdown-la highlight aagi irukkura (first) item-a nera cart-ku
          this.selectModernSuggestion(highlighted);
          return;
        }
      }
      this.onSearchSubmit();
    }
  }

  selectModernSuggestion(product: any): void {
    if (!product || this.isCheckoutMode) return;
    const rawQ = (this.searchQuery || '').trim();
    let quantity = 1;
    const multiMatch = rawQ.match(/^([a-zA-Z0-9_\-]+)\s*[\*xX]\s*(\d+)$/);
    if (multiMatch) {
      const parsedQty = parseInt(multiMatch[2], 10);
      if (!isNaN(parsedQty) && parsedQty > 0) {
        quantity = parsedQty;
      }
    }

    const isProductAvailable = product.Is_Available !== 'N' && product.Is_Available !== '0' && product.Is_Available !== 'False' && product.Is_Available !== false;
    if (!isProductAvailable) {
      this.showToast(`${product.Product_Name} Not Available`, 2000, 'warning');
      this.searchQuery = '';
      this.resetModernSearchState();
      return;
    }

    this.addToCart(product, quantity);
    const qtySuffix = quantity > 1 ? ` (Qty: ${quantity})` : '';
    this.showToast(`Added: ${product.Product_Name}${qtySuffix}`, 1500, 'success');
    this.searchQuery = '';
    this.resetModernSearchState();
    this.safeDetectChanges();

    setTimeout(() => {
      const el = document.getElementById('posMenuSearch') || document.getElementById('posMobileMenuSearch');
      if (el) el.focus();
    }, 30);
  }

  private initProductSearchStreams(): void {
    // Modern POS unified search stream (contains Product_Name + Short_Name + Barcode + Product_Code)
    this.subscriptions.add(
      this.modernSearchSubject.pipe(
        debounce(req => (!req.query || req.force) ? timer(0) : timer(180)),
        distinctUntilChanged((a, b) => !b.force && a.query === b.query && a.branchCode === b.branchCode && a.categoryCode === b.categoryCode),
        switchMap(req => {
          if (!req.query) {
            return of(null);
          }
          return this.posService.searchProducts(req.query, req.branchCode, req.categoryCode, 'ALL', 0).pipe(
            map(res => {
              if (res && res.status && Array.isArray(res.data)) {
                return res.data
                  .filter((p: any) => p.Is_Active !== 'D')
                  .map((p: any) => this.mapPosProductFields(p));
              }
              return this.filterProductsUnifiedLocal(this.products, req.query, 'ALL', req.categoryCode);
            }),
            catchError(() => of(this.filterProductsUnifiedLocal(this.products, req.query, 'ALL', req.categoryCode)))
          );
        })
      ).subscribe(results => {
        const { term } = this.extractSearchTerm(this.searchQuery || '');
        if (!term) {
          this.modernSearchResults = null;
          this.modernSearchSuggestions = [];
          this.modernSearchDropdownOpen = false;
        } else {
          this.modernSearchResults = results;
          this.modernSearchSuggestions = (results || []).slice(0, 10);
          this.modernSelectedSuggestionIndex = 0;
          this.modernSuggestionNavigated = false;
          this.modernSearchDropdownOpen = this.modernSearchSuggestions.length > 0;
        }
        this.isModernSearching = false;
        this.safeDetectChanges();
      })
    );

    // Classic POS Fast Entry Item/Product Name search stream (Top 10 suggestions)
    this.subscriptions.add(
      this.fastSearchSubject.pipe(
        debounce(req => (!req.query || req.force) ? timer(0) : timer(180)),
        distinctUntilChanged((a, b) => !b.force && a.query === b.query && a.branchCode === b.branchCode),
        switchMap(req => {
          if (!req.query) {
            return of([] as any[]);
          }
          return this.posService.searchProducts(req.query, req.branchCode, '', 'NAME', 10).pipe(
            map(res => {
              if (res && res.status && Array.isArray(res.data)) {
                return res.data
                  .filter((p: any) => p.Is_Active !== 'D')
                  .map((p: any) => this.mapPosProductFields(p));
              }
              return this.filterProductsUnifiedLocal(this.products, req.query, 'NAME').slice(0, 10);
            }),
            catchError(() => of(this.filterProductsUnifiedLocal(this.products, req.query, 'NAME').slice(0, 10)))
          );
        })
      ).subscribe(results => {
        const currentQuery = (this.fastSearchQuery || '').trim();
        if (!currentQuery || this.fastSelectedItem) {
          this.isFastSearching = false;
          return;
        }
        this.fastSearchResults = (results || []).slice(0, 10);
        this.fastSelectedSearchIndex = 0;
        this.fastSearchDropdownOpen = this.fastSearchResults.length > 0;
        this.isFastSearching = false;
        this.safeDetectChanges();
      })
    );

    // Classic POS Fast Entry Barcode / Shortcode search stream (Top 10 suggestions)
    this.subscriptions.add(
      this.fastBarcodeSubject.pipe(
        debounce(req => (!req.query || req.force) ? timer(0) : timer(150)),
        distinctUntilChanged((a, b) => !b.force && a.query === b.query && a.branchCode === b.branchCode),
        switchMap(req => {
          if (!req.query) {
            return of([] as any[]);
          }
          return this.posService.searchProducts(req.query, req.branchCode, '', 'BARCODE', 10).pipe(
            map(res => {
              if (res && res.status && Array.isArray(res.data)) {
                return res.data
                  .filter((p: any) => p.Is_Active !== 'D')
                  .map((p: any) => this.mapPosProductFields(p));
              }
              return this.filterProductsUnifiedLocal(this.products, req.query, 'BARCODE').slice(0, 10);
            }),
            catchError(() => of(this.filterProductsUnifiedLocal(this.products, req.query, 'BARCODE').slice(0, 10)))
          );
        })
      ).subscribe(results => {
        const currentQuery = (this.fastBarcodeQuery || '').trim();
        if (!currentQuery || this.fastSelectedItem) {
          this.isFastBarcodeSearching = false;
          return;
        }
        this.fastBarcodeResults = (results || []).slice(0, 10);
        this.fastSelectedBarcodeIndex = 0;
        this.fastBarcodeDropdownOpen = this.fastBarcodeResults.length > 0;
        this.isFastBarcodeSearching = false;
        this.safeDetectChanges();
      })
    );

    // Customer Modal strict prefix search stream (Name & Mobile index-0 prefix ONLY)
    this.subscriptions.add(
      this.customerModalSearchSubject.pipe(
        debounce(req => (!req.query || req.force) ? timer(0) : timer(180)),
        distinctUntilChanged((a, b) => !b.force && a.query === b.query),
        switchMap(req => {
          if (!req.query) {
            return of(null);
          }
          return this.posService.searchCustomers(req.query, 50).pipe(
            map(res => {
              if (res && res.status && Array.isArray(res.data)) {
                return res.data.filter((c: any) => c.Is_Active === 'A');
              }
              return this.filterCustomersByPrefixLocal(this.customers, req.query);
            }),
            catchError(() => of(this.filterCustomersByPrefixLocal(this.customers, req.query)))
          );
        })
      ).subscribe(results => {
        const q = (this.customerSearchModalQuery || '').trim();
        this.modalCustomerSearchResults = q ? results : null;
        this.isModalCustomerSearching = false;
        this.safeDetectChanges();
      })
    );

    // Classic POS Right-Side Customer Quick Panel prefix search stream (Mobile & Name)
    this.subscriptions.add(
      this.classicPanelSearchSubject.pipe(
        debounce(req => (!req.query || req.force) ? timer(0) : timer(180)),
        distinctUntilChanged((a, b) => !b.force && a.field === b.field && a.query === b.query),
        switchMap(req => {
          if (!req.query) {
            return of({ field: req.field, rows: [] as any[] });
          }
          return this.posService.searchCustomers(req.query, 10).pipe(
            map(res => ({
              field: req.field,
              rows: (res && res.status && Array.isArray(res.data))
                ? res.data.filter((c: any) => c.Is_Active === 'A').slice(0, 10)
                : this.filterCustomersByPrefixLocal(this.customers, req.query).slice(0, 10)
            })),
            catchError(() => of({
              field: req.field,
              rows: this.filterCustomersByPrefixLocal(this.customers, req.query).slice(0, 10)
            }))
          );
        })
      ).subscribe(({ field, rows }) => {
        if (field === 'phone') {
          const activeQ = (this.classicPanelCustomerPhone || '').trim();
          this.classicPanelPhoneSuggestions = activeQ ? rows : [];
          this.classicPanelPhoneIndex = 0;
          this.classicPanelPhoneDropdownOpen = !!activeQ && this.classicPanelPhoneSuggestions.length > 0;
        } else {
          const activeQ = (this.classicPanelCustomerName || '').trim();
          this.classicPanelNameSuggestions = activeQ ? rows : [];
          this.classicPanelNameIndex = 0;
          this.classicPanelNameDropdownOpen = !!activeQ && this.classicPanelNameSuggestions.length > 0;
        }
        this.safeDetectChanges();
      })
    );
  }

  private filterCustomersByPrefixLocal(list: any[], rawQuery: string): any[] {
    const q = (rawQuery || '').trim().toLowerCase();
    if (!q) return list || [];
    return (list || []).filter((c: any) => {
      const name = String(c.Customer_Name || c.customer_name || '').trim().toLowerCase();
      const phone = String(c.Phone_No || c.phone_no || c.Mobile_No || c.mobile_no || c.Phone || c.Mobile || '').trim().toLowerCase();
      return name.startsWith(q) || phone.startsWith(q);
    });
  }

  // ── Filters / Search ─────────────────────────────────────────────────────────
  /**
   * Filters the product grid by selected category chip and unified search query
   * (contains match across Product_Name, Short_Name, Barcode, Secondary_Barcode, Product_Code).
   */
  get filteredProducts(): any[] {
    if (this.modernSearchResults !== null) {
      return this.filterByCategoryOnly(this.modernSearchResults, this.selectedCategory);
    }

    const { term } = this.extractSearchTerm(this.searchQuery || '');
    if (!term) {
      return this.filterByCategoryOnly(this.products, this.selectedCategory);
    }

    return this.filterProductsUnifiedLocal(this.products, term, 'ALL', this.selectedCategory);
  }

  productDisplayLimit = 80;

  get displayProducts(): any[] {
    const list = this.filteredProducts;
    if (!list || list.length <= this.productDisplayLimit) {
      return list;
    }
    return list.slice(0, this.productDisplayLimit);
  }

  onProductGridScroll(event: any): void {
    const target = event?.target;
    if (!target) return;
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 250) {
      if (this.productDisplayLimit < this.filteredProducts.length) {
        this.productDisplayLimit += 60;
        this.safeDetectChanges();
      }
    }
  }

  onSearchQueryChange(): void {
    this.productDisplayLimit = 80;
    const gridEl = document.querySelector('.product-grid');
    if (gridEl) gridEl.scrollTop = 0;

    const { term } = this.extractSearchTerm(this.searchQuery || '');
    if (!term) {
      this.resetModernSearchState();
      return;
    }

    // Immediate local contains/barcode preview while backend API call executes
    this.modernSearchResults = this.filterProductsUnifiedLocal(this.products, term, 'ALL', this.selectedCategory);
    this.modernSearchSuggestions = this.modernSearchResults.slice(0, 10);
    this.modernSelectedSuggestionIndex = 0;
    this.modernSuggestionNavigated = false;
    this.modernSearchDropdownOpen = this.modernSearchSuggestions.length > 0;
    this.isModernSearching = true;
    this.modernSearchSubject.next({
      query: term,
      branchCode: this.resolveBranchCodeForApi(),
      categoryCode: this.selectedCategory
    });
  }

  get filteredRecentOrders(): RecentOrder[] {
    if (this.recentOrderFilter === 'All Orders') return this.recentOrders;
    return this.recentOrders.filter(o => o.Order_Type === this.recentOrderFilter);
  }

  get customerSearchDisplayForAdd(): string {
    let raw = (this.customerSearch || '').trim();
    if (raw.toLowerCase().startsWith('customer name :')) {
      raw = raw.substring(15).trim();
    }
    return raw;
  }

  get filteredCustomers(): any[] {
    let q = (this.customerSearch || '').trim();
    if (q.toLowerCase().startsWith('customer name :')) {
      q = q.substring(15).trim();
    }
    if (!q) return this.customers.slice(0, 30);
    return this.filterCustomersByPrefixLocal(this.customers, q).slice(0, 30);
  }

  selectCategory(code: string) {
    this.selectedCategory = code;
    this.productDisplayLimit = 80;
    const gridEl = document.querySelector('.product-grid');
    if (gridEl) gridEl.scrollTop = 0;
    const { term } = this.extractSearchTerm(this.searchQuery || '');
    if (term) {
      this.onSearchQueryChange();
    }
  }

  onSearchSubmit() {
    const rawQ = (this.searchQuery || '').trim();
    if (!rawQ) return;

    let searchCode = rawQ;
    let quantity = 1;

    // Check Multiplier syntax: e.g. "7*4", "9*22", "101*3", "TEA*2", "7x4"
    const multiMatch = rawQ.match(/^([a-zA-Z0-9_\-]+)\s*[\*xX]\s*(\d+)$/);
    if (multiMatch) {
      searchCode = multiMatch[1].trim();
      const parsedQty = parseInt(multiMatch[2], 10);
      if (!isNaN(parsedQty) && parsedQty > 0) {
        quantity = parsedQty;
      }
    }

    const q = searchCode.toLowerCase();
    const isPureNumber = /^\d+$/.test(searchCode);

    const searchPool = (this.modernSearchResults && this.modernSearchResults.length > 0)
      ? [...this.modernSearchResults, ...this.products]
      : this.products;

    let foundProduct: any = null;

    if (isPureNumber) {
      // 1. Search by exact Barcode, Secondary_Barcode, SKU_Code, Product_Code, or Short_Name
      foundProduct = this.findExactCodeOrBarcode(searchPool, q);
    } else {
      // 2. Search by exact Barcode, Secondary_Barcode, SKU_Code, Short_Name, or Product_Code
      foundProduct = this.findExactCodeOrBarcode(searchPool, q);

      // 3. If not found by exact code, search by exact Product_Name or Short_Name
      if (!foundProduct) {
        foundProduct = searchPool.find(p =>
          (p.Product_Name && p.Product_Name.trim().toLowerCase() === q) ||
          (p.Short_Name && p.Short_Name.trim().toLowerCase() === q)
        );
      }

      // 4. If still not exact match and there is exactly 1 product matching in filtered list
      if (!foundProduct && this.filteredProducts.length === 1) {
        foundProduct = this.filteredProducts[0];
      }
    }

    const finalizeMatchedProduct = (product: any) => {
      const isProductAvailable = product.Is_Available !== 'N' && product.Is_Available !== '0' && product.Is_Available !== 'False' && product.Is_Available !== false;
      if (!isProductAvailable) {
        this.showToast(`${product.Product_Name} Not Available`, 2000, 'warning');
        this.searchQuery = '';
        this.resetModernSearchState();
        return;
      }
      this.addToCart(product, quantity);
      const qtySuffix = quantity > 1 ? ` (Qty: ${quantity})` : '';
      this.showToast(`Added: ${product.Product_Name}${qtySuffix}`, 1500, 'success');
      this.searchQuery = '';
      this.resetModernSearchState();
    };

    if (foundProduct) {
      finalizeMatchedProduct(foundProduct);
    } else {
      // Live backend lookup for barcodes/codes not present in startup cache
      this.posService.searchProducts(searchCode, this.resolveBranchCodeForApi(), '', isPureNumber ? 'BARCODE' : 'ALL', 10).subscribe({
        next: (res: any) => {
          const rows = (res && res.status && Array.isArray(res.data))
            ? res.data.filter((p: any) => p.Is_Active !== 'D').map((p: any) => this.mapPosProductFields(p))
            : [];
          const liveExact = this.findExactCodeOrBarcode(rows, q)
            || rows.find((p: any) => (p.Product_Name || '').trim().toLowerCase() === q)
            || (rows.length === 1 ? rows[0] : null);
          if (liveExact) {
            finalizeMatchedProduct(liveExact);
          } else if (isPureNumber) {
            this.showToast(`No product found for Barcode/Code "${searchCode}"`, 2000, 'warning');
            this.searchQuery = '';
            this.resetModernSearchState();
          } else if (this.filteredProducts.length === 0) {
            this.showToast(`Product "${searchCode}" not found`, 2000, 'warning');
          }
          this.safeDetectChanges();
        },
        error: () => {
          if (isPureNumber) {
            this.showToast(`No product found for Barcode/Code "${searchCode}"`, 2000, 'warning');
            this.searchQuery = '';
            this.resetModernSearchState();
          } else if (this.filteredProducts.length === 0) {
            this.showToast(`Product "${searchCode}" not found`, 2000, 'warning');
          }
        }
      });
    }

    // Retain focus on search input for subsequent scan / search
    setTimeout(() => {
      const el = document.getElementById('posMenuSearch') || document.getElementById('posBarcodeSearch');
      if (el) {
        el.focus();
      }
    }, 50);
  }

  onBarcodeSubmit() {
    this.onSearchSubmit();
  }

  updateCategoryProductCounts(): void {
    const map: { [catCode: string]: number } = {};
    let allCount = 0;
    let favCount = 0;
    for (let i = 0; i < this.products.length; i++) {
      const p = this.products[i];
      if (p.Is_Active !== 'D') {
        allCount++;
        if (p.Is_Favorite === 'Y') {
          favCount++;
        }
        if (p.Category_Code) {
          map[p.Category_Code] = (map[p.Category_Code] || 0) + 1;
        }
      }
    }
    map['ALL'] = allCount;
    map[CATEGORY_FAVORITE] = favCount;
    this.categoryProductCountMap = map;
  }

  getCategoryProductCount(catCode: string): number {
    return this.categoryProductCountMap[catCode] || 0;
  }

  updateCartQtyMap(): void {
    const map: { [productCode: string]: number } = {};
    for (let i = 0; i < this.cart.length; i++) {
      const item = this.cart[i];
      if (item && item.Product_Code) {
        map[item.Product_Code] = (map[item.Product_Code] || 0) + (Number(item.qty) || 0);
      }
    }
    this.cartQtyMap = map;
    this.invalidateCartGroupsCache();
    this.scheduleSessionPersist();
  }

  scheduleSessionPersist(delayMs: number = 300): void {
    if (this._sessionPersistTimer) {
      clearTimeout(this._sessionPersistTimer);
    }
    this._sessionPersistTimer = setTimeout(() => {
      this.persistCurrentPosSession();
    }, delayMs);
  }

  toggleFavorite(product: any, event: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
      try {
        (event.currentTarget as HTMLElement)?.blur();
        (event.target as HTMLElement)?.blur();
      } catch (e) { }
    }
    const newStatus = product.Is_Favorite === 'Y' ? 'N' : 'Y';
    product.Is_Favorite = newStatus;
    this.updateCategoryProductCounts();

    // Update Favorites category live count
    const favCat = this.categories.find((c: any) => c.Category_Code === CATEGORY_FAVORITE);
    if (favCat) {
      favCat.Product_Count = this.categoryProductCountMap[CATEGORY_FAVORITE] || 0;
    }
    this.safeDetectChanges();

    this.posService.toggleFavorite(product.Product_Code, newStatus).subscribe({
      next: (res: any) => {
        if (!res?.status) {
          product.Is_Favorite = newStatus === 'Y' ? 'N' : 'Y';
          this.updateCategoryProductCounts();
          if (favCat) {
            favCat.Product_Count = this.categoryProductCountMap[CATEGORY_FAVORITE] || 0;
          }
          this.safeDetectChanges();
          this.showToast('Failed to update favorite', 2000, 'warning');
        }
      },
      error: () => {
        product.Is_Favorite = newStatus === 'Y' ? 'N' : 'Y';
        this.updateCategoryProductCounts();
        if (favCat) {
          favCat.Product_Count = this.categoryProductCountMap[CATEGORY_FAVORITE] || 0;
        }
        this.safeDetectChanges();
        this.showToast('Server error while toggling favorite', 2000, 'warning');
      }
    });
  }

  getChannelSellingPrice(product: any): number {
    const oType = (this.orderType || '').toLowerCase().trim();
    let price = 0;
    if (oType.includes('take') || oType.includes('parcel')) {
      price = parseFloat(product.Takeaway_Price || product.takeaway_price);
    } else if (oType.includes('zomato')) {
      price = parseFloat(product.Zomato_Price || product.zomato_price);
    } else if (oType.includes('swiggy')) {
      price = parseFloat(product.Swiggy_Price || product.swiggy_price);
    }
    if (!price || isNaN(price) || price <= 0) {
      price = parseFloat(product.Selling_Price || product.selling_price) || 0;
    }
    return price;
  }

  private extractProductImageUrl(entity: any, allowProductFallback: boolean = false): string {
    if (!entity) return '';
    let img = entity.Image_Url || entity.image_Url || entity.imageUrl || entity.Image_URL || entity.image_url || entity.Image;
    if (!img && allowProductFallback && this.products) {
      const prod = this.products.find((p: any) => p.Product_Code === entity.Product_Code);
      if (prod && !prod._imgFailed) {
        img = prod.Image_Url || prod.image_Url || prod.imageUrl || prod.Image_URL || prod.image_url || prod.Image;
      }
    }
    return (typeof img === 'string') ? img.trim() : '';
  }

  private resolveImageSrc(entity: any, rawUrl: string): string {
    if (!rawUrl) return '';
    // Match Product Master behavior: load direct public URL first so images from any configured R2 public CDN load directly;
    // only switch to the backend /api/product/ViewImage proxy if direct load fails (marked via _useProxy in handleImageLoadError).
    if (entity?._useProxy && !rawUrl.includes('/api/product/ViewImage')) {
      return `${environment.apiBaseUrl}/api/product/ViewImage?url=${encodeURIComponent(rawUrl)}`;
    }
    return rawUrl;
  }

  private handleImageLoadError(event: any, entity: any, rawUrl: string): void {
    if (!entity) return;
    const target = event?.target as HTMLImageElement | null;
    if (
      target &&
      rawUrl &&
      !entity._useProxy &&
      rawUrl.toLowerCase().includes('r2.dev') &&
      !target.src.includes('/api/product/ViewImage')
    ) {
      entity._useProxy = true;
      target.src = `${environment.apiBaseUrl}/api/product/ViewImage?url=${encodeURIComponent(rawUrl)}`;
      return;
    }
    entity._imgFailed = true;
    this.safeDetectChanges();
  }

  hasProductImage(product: any): boolean {
    if (!product || product._imgFailed) return false;
    const isImageSettingEnabled = this.branchSettingsService.isShowProductImagesEnabled(this.selectedBranchCode);
    if (!isImageSettingEnabled) return false;
    return this.extractProductImageUrl(product).length > 4;
  }

  getProductImageUrl(product: any): string {
    const rawUrl = this.extractProductImageUrl(product);
    return this.resolveImageSrc(product, rawUrl);
  }

  onProductImgError(event: any, product: any): void {
    const rawUrl = this.extractProductImageUrl(product);
    this.handleImageLoadError(event, product, rawUrl);
  }

  hasCartItemImage(item: any): boolean {
    if (!item || item._imgFailed) return false;
    return this.extractProductImageUrl(item, true).length > 4;
  }

  getCartItemImageUrl(item: any): string {
    const rawUrl = this.extractProductImageUrl(item, true);
    return this.resolveImageSrc(item, rawUrl);
  }

  onCartItemImgError(event: any, item: any): void {
    const rawUrl = this.extractProductImageUrl(item, true);
    this.handleImageLoadError(event, item, rawUrl);
  }

  /**
   * Recalculates Selling_Price for all NEW (non-KOT-saved) cart items
   * based on the current orderType. Called whenever orderType changes.
   * NEVER touches isExisting items (already saved KOT lines).
   */
  // private recalculateCartPricesForOrderType(): void {
  //   if (!this.cart || this.cart.length === 0) return;
  //   this.cart.forEach(item => {
  //     if (item.isExisting) return; // locked - do not touch saved KOT lines
  //     if (item.Is_Open_Price === 'Y') return; // NEVER overwrite manual/open price with channel base rate!
  //     const product = (this.products || []).find((p: any) => p.Product_Code === item.Product_Code);
  //     if (product) {
  //       item.Selling_Price = this.getChannelSellingPrice(product);
  //     }
  //   });
  // }


  //   private recalculateCartPricesForOrderType(): void {
  //   if (!this.cart || this.cart.length === 0) return;
  //   this.cart.forEach(item => {
  //     if (item.isExisting) return;                    // saved KOT lines
  //     if (item.Is_Open_Price === 'Y') return;         // open price items
  //     if ((item as any).Price_Edited) return;         // 👈 manually rate-changed items — keep user's rate
  //     const product = (this.products || []).find((p: any) => p.Product_Code === item.Product_Code);
  //     if (product) {
  //       item.Selling_Price = this.getChannelSellingPrice(product);
  //     }
  //   });
  // }

  private recalculateCartPricesForOrderType(): void {
    if (!this.cart || this.cart.length === 0) return;
    this.cart.forEach(item => {
      if (item.isExisting) return;
      if (item.Is_Open_Price === 'Y') return;
      if ((item as any).Rate_Locked || (item as any).Price_Edited) return;  // 👈 user rate
      const product = (this.products || []).find((p: any) => p.Product_Code === item.Product_Code);
      if (product) {
        item.Selling_Price = this.getChannelSellingPrice(product);
      }
    });
  }


  // ── Open Price / Manual Price Modal ─────────────────────────────────────
  showManualPriceModal: boolean = false;
  manualPriceProduct: any = null;
  manualEnteredPrice: number | null = null;
  manualEnteredQty: number = 1;

  isOpenPriceItem(item: any): boolean {
    if (!item) return false;
    const flag = (item.Is_Open_Price || item.is_open_price || 'N').toString().trim().toUpperCase();
    return flag === 'Y';
  }

  openManualPriceModal(product: any, qty: number = 1): void {
    if (this.isCheckoutMode) {
      this.showToast('Cannot add items to cart during checkout', 1500, 'warning');
      return;
    }
    this.manualPriceProduct = product;
    this.manualEnteredPrice = null;
    this.manualEnteredQty = qty > 0 ? qty : 1;
    this.showManualPriceModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const inp = document.getElementById('manualPriceInput') as HTMLInputElement;
      if (inp) {
        inp.focus();
        inp.select();
      }
    }, 100);
  }

  onManualPriceEnter(event: Event): void {
    event.preventDefault();
    const qtyInp = document.getElementById('manualQtyInput') as HTMLInputElement;
    if (qtyInp) {
      qtyInp.focus();
      qtyInp.select();
    }
  }

  closeManualPriceModal(): void {
    this.showManualPriceModal = false;
    this.manualPriceProduct = null;
    this.manualEnteredPrice = null;
    this.manualEnteredQty = 1;
    this.safeDetectChanges();
  }

  confirmManualPrice(): void {
    if (!this.manualPriceProduct) return;
    const price = Number(this.manualEnteredPrice);
    if (isNaN(price) || price < 0) {
      this.showToast('Please enter a valid price', 1500, 'warning');
      return;
    }
    const qty = Number(this.manualEnteredQty) || 1;
    if (qty <= 0) {
      this.showToast('Quantity must be greater than 0', 1500, 'warning');
      return;
    }

    const prod = this.manualPriceProduct;
    this.closeManualPriceModal();
    this.addToCartWithCustomPrice(prod, qty, price);
  }

  addToCartWithCustomPrice(product: any, qty: number = 1, customPrice: number): void {
    if (this.isCheckoutMode) {
      this.showToast('Cannot add items to cart during checkout', 1500, 'warning');
      return;
    }

    // Match existing only if SAME product AND SAME price
    const existing = this.cart.find(c =>
      c.Product_Code === product.Product_Code &&
      !c.isExisting &&
      Number(c.Selling_Price) === Number(customPrice)
    );

    if (existing) {
      existing.qty = parseFloat((Number(existing.qty) + qty).toFixed(3));
    } else {
      const gstRate = resolveItemGstRate(product, this.gstMasterList || []);
      const isTaxable = (product.Is_Taxable || (product as any).is_taxable || 'Y').toString().toUpperCase() !== 'N' ? 'Y' : 'N';
      const isResolved = gstRate !== null && gstRate !== -1 && gstRate >= 0;
      const finalGst = isResolved ? gstRate : (gstRate === -1 ? (this.defaultGstSlabSetting || 5) : null);
      const finalGstName = isResolved ? `${gstRate}%` : (gstRate === -1 ? `${this.defaultGstSlabSetting || 5}%` : '!ERR');

      this.cart.push({
        Product_Code: product.Product_Code,
        Product_Name: product.Product_Name,
        Short_Name: product.Short_Name,
        Category_Name: product.Category_Name,
        Category_Code: product.Category_Code || '',
        Variant_Name: product.Variant_Name || '',
        Variant_Code: product.Variant_Code || '',
        Kitchen_Code: product.Kitchen_Code || (product as any).kitchen_Code || (product as any).kitchenCode || (this.products?.find((p: any) => p.Product_Code === product.Product_Code)?.Kitchen_Code) || '',
        UOM_Name: product.UOM_Name || '',
        UOM_Code: product.UOM_Code || (product as any).uom_Code || '',
        Decimal_Places: product.Decimal_Places !== undefined && product.Decimal_Places !== null ? Number(product.Decimal_Places) : undefined,
        Selling_Price: customPrice,
        MRP_Price: customPrice,
        Is_Taxable: isTaxable,
        Gst_Name: finalGstName,
        GST_Percentage: finalGst,
        GST_Code: product.GST_Code || (product as any).Gst_Code || '',
        HSN_Code: product.HSN_Code || (product as any).Hsn_Code || '',
        qty,
        note: '',
        showNoteInput: false,
        Sub_KOT_No: this.nextNewSubKotNo,
        Image_Url: product.Image_Url || (product as any).image_Url || (product as any).imageUrl || (product as any).Image || '',
        Is_Open_Price: 'Y'
      });
    }

    this.updateCartQtyMap();
    this.safeDetectChanges();
    this.scrollCartToBottom();
  }

  // ── KG / Grams Quantity Modal ──────────────────────────────────────────
  enableGramsPopupSetting: boolean = false;
  showKgWeightModal: boolean = false;
  isKgModalFromFastEntry: boolean = false;
  kgModalProduct: any = null;
  kgModalCartItem: CartItem | null = null;
  kgModalInitialQty: number = 0;

  isItemKgUom(item: any): boolean {
    return isItemKgUom(item);
  }

  isFastItemKg(): boolean {
    return isItemKgUom(this.fastSelectedItem);
  }

  isKgUom(item: any): boolean {
    if (!item) return false;
    if (!this.branchSettingsService.isGramsPopupEnabled(this.selectedBranchCode)) {
      return false;
    }
    return isItemKgUom(item);
  }

  openKgWeightModal(product: any, cartItem?: CartItem, isFastEntry: boolean = false): void {
    if (this.isCheckoutMode) {
      this.showToast('Cannot add items to cart during checkout', 1500, 'warning');
      return;
    }
    if (isFastEntry) {
      this.fastEntryKgPrompted = true;
    }
    this.isKgModalFromFastEntry = isFastEntry;
    this.kgModalProduct = product;
    this.kgModalCartItem = cartItem || null;

    if (isFastEntry && this.fastEntryQty > 0 && this.fastEntryQty !== 1) {
      this.kgModalInitialQty = Number(this.fastEntryQty) || 0;
    } else if (cartItem && cartItem.qty > 0) {
      this.kgModalInitialQty = Number(cartItem.qty) || 0;
    } else {
      this.kgModalInitialQty = 0;
    }
    this.showKgWeightModal = true;
    this.safeDetectChanges();
  }

  closeKgWeightModal(): void {
    const wasFromFastEntry = this.isKgModalFromFastEntry;
    this.showKgWeightModal = false;
    this.kgModalProduct = null;
    this.kgModalCartItem = null;
    this.kgModalInitialQty = 0;
    this.isKgModalFromFastEntry = false;
    this.safeDetectChanges();

    if (wasFromFastEntry) {
      this.suppressFastQtyModal = true;
      setTimeout(() => {
        this.suppressFastQtyModal = false;
      }, 400);

      setTimeout(() => {
        if (this.fastQtyInput) {
          this.fastQtyInput.nativeElement.focus();
          this.fastQtyInput.nativeElement.select();
        }
      }, 60);
    } else {
      this.focusBarcodeSearch();
    }
  }

  onKgModalInvalid(): void {
    this.showToast('Please enter a valid quantity / weight', 1500, 'warning');
  }

  onKgModalConfirmed(qty: number): void {
    if (!this.kgModalProduct || qty <= 0) {
      this.onKgModalInvalid();
      return;
    }

    if (this.isKgModalFromFastEntry) {
      this.fastEntryQty = this.formatClassicQty(qty) as any;
      this.showKgWeightModal = false;
      this.kgModalProduct = null;
      this.kgModalCartItem = null;
      this.kgModalInitialQty = 0;
      this.isKgModalFromFastEntry = false;
      this.safeDetectChanges();

      this.suppressFastQtyModal = true;
      setTimeout(() => {
        this.suppressFastQtyModal = false;
      }, 400);

      setTimeout(() => {
        if (this.fastQtyInput) {
          this.fastQtyInput.nativeElement.focus();
          this.fastQtyInput.nativeElement.select();
        }
      }, 80);
      return;
    }

    if (this.kgModalCartItem) {
      this.kgModalCartItem.qty = qty;
      this.updateCartQtyMap();
      this.safeDetectChanges();
      this.showToast(`Updated: ${this.kgModalProduct.Product_Name} (${qty} KG)`, 1500, 'success');
      this.closeKgWeightModal();
      return;
    }

    if (this.isOpenPriceItem(this.kgModalProduct)) {
      const openPriceProduct = this.kgModalProduct;
      this.closeKgWeightModal();
      this.openManualPriceModal(openPriceProduct, qty);
      return;
    }

    const price = this.getChannelSellingPrice(this.kgModalProduct);
    const calcAmt = parseFloat((qty * price).toFixed(2));
    this.addToCart(this.kgModalProduct, qty, true);
    this.showToast(`Added: ${this.kgModalProduct.Product_Name} (${qty} KG • ₹${calcAmt.toFixed(2)})`, 1500, 'success');
    this.closeKgWeightModal();
  }

  formatStockQty(stock: any, decimals?: any): string {
    const n = Number(stock || 0);
    if (n <= 0) return '0';
    const d = decimals !== undefined && decimals !== null ? Number(decimals) : 3;
    return parseFloat(n.toFixed(d)).toString();
  }

  // ── Cart Operations ────────────────────────────────────────────────────────
  // addToCart(product: any, qty = 1, skipKgCheck = false) {
  //   // Counter select + shift open aagaama (search / barcode moolama kooda) item add aagakoodaadhu
  //   if (!this.isCounterReady) {
  //     this.showToast('Please select your cash counter and open a shift first', TOAST_DURATION_WARNING, 'warning');
  //     this.openCounterModalFromPos();
  //     return;
  //   }
  //   if (this.isCheckoutMode) {
  //     this.showToast('Cannot add items to cart during checkout', 1500, 'warning');
  //     return;
  //   }
  //   // Real-time Out-of-Stock Prevention for Finished Stock Items (only when Low Stock Badge / Restriction is ON)
  //   if (this.isLowStockBadgeEnabled && product.Is_Stock_Item === 'Y' && (product.Current_Stock || 0) <= 0) {
  //     this.showToast(`"${product.Product_Name}" is Out of Stock!`, 2000, 'warning');
  //     return;
  //   }
  //   if (!skipKgCheck && this.isKgUom(product)) {
  //     this.openKgWeightModal(product);
  //     return;
  //   }
  //   if (this.isOpenPriceItem(product)) {
  //     this.openManualPriceModal(product, qty);
  //     return;
  //   }
  //   const existing = this.cart.find(c => c.Product_Code === product.Product_Code && !c.isExisting &&  !(c as any).Price_Edited );
  //   if (existing) {
  //     existing.qty = parseFloat((Number(existing.qty) + qty).toFixed(3));
  //   } else {
  //     // null = unresolvable GST — stored as null to trigger ERR badge in UI, NOT silently replaced by default
  //     const gstRate = resolveItemGstRate(product, this.gstMasterList);
  //     const isTaxable = (gstRate !== null && gstRate > 0) ? 'Y' : ((product.Is_Taxable || (product as any).is_taxable || 'Y').toString().toUpperCase() !== 'N' ? 'Y' : 'N');
  //     const isResolved = gstRate !== null && gstRate !== -1 && gstRate >= 0;
  //     const finalGst = isResolved ? gstRate : (gstRate === -1 ? (this.defaultGstSlabSetting || 5) : null);
  //     const finalGstName = isResolved ? `${gstRate}%` : (gstRate === -1 ? `${this.defaultGstSlabSetting || 5}%` : '!ERR');
  //     this.cart.push({
  //       Product_Code: product.Product_Code,
  //       Product_Name: product.Product_Name,
  //       Short_Name: product.Short_Name,
  //       Category_Name: product.Category_Name,
  //       Category_Code: product.Category_Code || '',   // KOT API field
  //       Variant_Name: product.Variant_Name || '',
  //       Variant_Code: product.Variant_Code || '',     // KOT API field
  //       Kitchen_Code: product.Kitchen_Code || (product as any).kitchen_Code || (product as any).kitchenCode || (this.products?.find((p: any) => p.Product_Code === product.Product_Code)?.Kitchen_Code) || '',
  //       UOM_Name: product.UOM_Name || '',
  //       UOM_Code: product.UOM_Code || (product as any).uom_Code || '',
  //       Decimal_Places: product.Decimal_Places !== undefined && product.Decimal_Places !== null ? Number(product.Decimal_Places) : undefined,
  //       Selling_Price: this.getChannelSellingPrice(product),
  //       MRP_Price: parseFloat(product.MRP_Price) || 0,
  //       Is_Taxable: isTaxable,
  //       Gst_Name: finalGstName,
  //       GST_Percentage: finalGst,  // null = unresolved — UI shows red badge
  //       GST_Code: product.GST_Code || (product as any).Gst_Code || '',
  //       HSN_Code: product.HSN_Code || (product as any).Hsn_Code || '',
  //       qty,
  //       note: '',
  //       showNoteInput: false,
  //       Sub_KOT_No: this.nextNewSubKotNo,
  //       Image_Url: product.Image_Url || (product as any).image_Url || (product as any).imageUrl || (product as any).Image || ''
  //     });
  //   }
  //   this.updateCartQtyMap();
  //   this.safeDetectChanges();
  //   this.scrollCartToBottom();
  // }

  addToCart(product: any, qty = 1, skipKgCheck = false) {
    // Counter select + shift open aagaama (search / barcode moolama kooda) item add aagakoodaadhu
    if (!this.isCounterReady) {
      this.showToast('Please select your cash counter and open a shift first', TOAST_DURATION_WARNING, 'warning');
      this.openCounterModalFromPos();
      return;
    }
    if (this.isCheckoutMode) {
      this.showToast('Cannot add items to cart during checkout', 1500, 'warning');
      return;
    }
    // Real-time Out-of-Stock Prevention for Finished Stock Items (only when Low Stock Badge / Restriction is ON)
    if (this.isLowStockBadgeEnabled && product.Is_Stock_Item === 'Y' && (product.Current_Stock || 0) <= 0) {
      this.showToast(`"${product.Product_Name}" is Out of Stock!`, 2000, 'warning');
      return;
    }
    if (!skipKgCheck && this.isKgUom(product)) {
      this.openKgWeightModal(product);
      return;
    }
    if (this.isOpenPriceItem(product)) {
      this.openManualPriceModal(product, qty);
      return;
    }

    // Rate maathina item-oda merge aagakoodaadhu (👈 Rate_Locked / Price_Edited check)
    const existing = this.cart.find(c =>
      c.Product_Code === product.Product_Code &&
      !c.isExisting &&
      !(c as any).Rate_Locked &&
      !(c as any).Price_Edited
    );

    if (existing) {
      existing.qty = parseFloat((Number(existing.qty) + qty).toFixed(3));
    } else {
      // null = unresolvable GST — stored as null to trigger ERR badge in UI, NOT silently replaced by default
      const gstRate = resolveItemGstRate(product, this.gstMasterList);
      const isTaxable = (gstRate !== null && gstRate > 0)
        ? 'Y'
        : ((product.Is_Taxable || (product as any).is_taxable || 'Y').toString().toUpperCase() !== 'N' ? 'Y' : 'N');
      const isResolved = gstRate !== null && gstRate !== -1 && gstRate >= 0;
      const finalGst = isResolved ? gstRate : (gstRate === -1 ? (this.defaultGstSlabSetting || 5) : null);
      const finalGstName = isResolved ? `${gstRate}%` : (gstRate === -1 ? `${this.defaultGstSlabSetting || 5}%` : '!ERR');

      this.cart.push({
        Product_Code: product.Product_Code,
        Product_Name: product.Product_Name,
        Short_Name: product.Short_Name,
        Category_Name: product.Category_Name,
        Category_Code: product.Category_Code || '',
        Variant_Name: product.Variant_Name || '',
        Variant_Code: product.Variant_Code || '',
        Kitchen_Code: product.Kitchen_Code || (product as any).kitchen_Code || (product as any).kitchenCode ||
          (this.products?.find((p: any) => p.Product_Code === product.Product_Code)?.Kitchen_Code) || '',
        UOM_Name: product.UOM_Name || '',
        UOM_Code: product.UOM_Code || (product as any).uom_Code || '',
        Decimal_Places: product.Decimal_Places !== undefined && product.Decimal_Places !== null
          ? Number(product.Decimal_Places) : undefined,
        Selling_Price: this.getChannelSellingPrice(product),
        MRP_Price: parseFloat(product.MRP_Price) || 0,
        Is_Taxable: isTaxable,
        Gst_Name: finalGstName,
        GST_Percentage: finalGst,  // null = unresolved — UI shows red badge
        GST_Code: product.GST_Code || (product as any).Gst_Code || '',
        HSN_Code: product.HSN_Code || (product as any).Hsn_Code || '',
        qty,
        note: '',
        showNoteInput: false,
        Sub_KOT_No: this.nextNewSubKotNo,
        Image_Url: product.Image_Url || (product as any).image_Url || (product as any).imageUrl || (product as any).Image || ''
      });
    }
    this.updateCartQtyMap();
    this.safeDetectChanges();
    this.scrollCartToBottom();
  }


  scrollCartToBottom() {
    const doScroll = () => {
      // 1. Classic View items table container (Scrolls down so latest entered item stays visible, top items scroll up)
      const classicTableEl = document.querySelector('.classic-table-body-container') as HTMLElement;
      if (classicTableEl) {
        classicTableEl.scrollTop = classicTableEl.scrollHeight;
        const lastRow = classicTableEl.querySelector('tr.classic-cart-row:last-child') as HTMLElement;
        if (lastRow) {
          lastRow.scrollIntoView({ block: 'end', behavior: 'smooth' });
        }
      }
      // 2. Modern View right cart list container
      const cartItemsEl = document.querySelector('.cart-items') as HTMLElement;
      if (cartItemsEl) {
        cartItemsEl.scrollTop = cartItemsEl.scrollHeight;
      }
      const modernCartBody = document.querySelector('.pos-right-cart-body') as HTMLElement;
      if (modernCartBody) {
        modernCartBody.scrollTop = modernCartBody.scrollHeight;
      }

      // 3. Mobile Modern View selected items table container (Scrolls down so latest entered item stays visible, top items scroll up)
      const mobileTableWrap = document.querySelector('.mobile-selected-items-table-wrap') as HTMLElement;
      if (mobileTableWrap) {
        mobileTableWrap.scrollTop = mobileTableWrap.scrollHeight;
      }
    };

    setTimeout(doScroll, 40);
    setTimeout(doScroll, 120);

    if (this.posViewMode === 'classic') {
      this.focusFastSearch();
    }
  }

  getCartQty(productCode: string): number {
    return this.cartQtyMap[productCode] || 0;
  }

  getOrderedItems() {
    return this.cart.filter(item => item.isExisting);
  }

  getReorderItems() {
    return this.cart.filter(item => !item.isExisting);
  }

  parseSubKotNo(item: any): number {
    return utilParseSubKotNo(item);
  }

  get nextNewSubKotNo(): number {
    if (this.currentKotId) {
      // Find matching placed order or raw KOT in memory
      const activeKot = (this.rawKotRecords || []).find((k: any) => k && (k.KOT_Id === this.currentKotId || String(k.KOT_Id) === String(this.currentKotId)));
      if (activeKot) {
        const items = activeKot.Items || activeKot.items || activeKot.details || activeKot.Details || [];
        if (items.length > 0) {
          const subKotNums = items.map((i: any) => this.parseSubKotNo(i));
          const maxExistingSubKot = Math.max(...subKotNums, 1);
          return maxExistingSubKot + 1;
        }
      }
      const placedOrd = (this.placedOrders || []).find((o: any) => o && (o.KOT_Id === this.currentKotId || String(o.KOT_Id) === String(this.currentKotId)));
      if (placedOrd && placedOrd.Items && placedOrd.Items.length > 0) {
        const subKotNums = placedOrd.Items.map((i: any) => this.parseSubKotNo(i));
        const maxExistingSubKot = Math.max(...subKotNums, 1);
        return maxExistingSubKot + 1;
      }
      if (this.selectedTableCode) {
        const tableKot = this.getActiveKotForTable(this.selectedTableCode);
        if (tableKot && tableKot.Items && tableKot.Items.length > 0) {
          const subKotNums = tableKot.Items.map((i: any) => this.parseSubKotNo(i));
          const maxExistingSubKot = Math.max(...subKotNums, 1);
          return maxExistingSubKot + 1;
        }
      }
      return 2;
    }
    return getNextNewSubKotNo(this.cart);
  }

  get cartSubKotNumbers(): number[] {
    return getCartSubKotNumbers(this.cart);
  }

  private _lastCartLength = -1;
  private _lastCartRef: any = null;
  private _lastKotId: any = null;
  private _cartGroupsCache: any[] = [];
  private _lastCartHash = '';

  invalidateCartGroupsCache(): void {
    this._lastCartRef = null;
    this._lastCartHash = '';
    this._lastKotId = null;
    this._cartGroupsCache = [];
  }

  get cartGroups(): { KOT_Id?: number, KOT_No?: string, Sub_KOT_No: number, items: CartItem[] }[] {
    const cartHash = this.cart.map(i => `${i.Product_Code}:${i.qty}:${i.Selling_Price}:${i.Sub_KOT_No}`).join('|');
    if (this.cart === this._lastCartRef && cartHash === this._lastCartHash && this.currentKotId === this._lastKotId) {
      return this._cartGroupsCache;
    }
    this._lastCartHash = cartHash;

    this._lastCartRef = this.cart;
    this._lastCartLength = this.cart.length;
    this._lastKotId = this.currentKotId;

    const groupsMap = new Map<string, { KOT_Id?: number, KOT_No?: string, Sub_KOT_No: number, items: CartItem[] }>();
    this.cart.forEach(item => {
      const kotId = item.KOT_Id || (this.currentKotId ? Number(this.currentKotId) : undefined);
      const kotNo = item.KOT_No || undefined;
      const subKot = item.Sub_KOT_No || 1;
      const key = `${kotId || ''}_${kotNo || ''}_${subKot}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          KOT_Id: kotId,
          KOT_No: kotNo,
          Sub_KOT_No: subKot,
          items: []
        });
      }
      groupsMap.get(key)!.items.push(item);
    });

    this._cartGroupsCache = Array.from(groupsMap.values()).sort((a, b) => {
      const aKot = a.KOT_Id || 0;
      const bKot = b.KOT_Id || 0;
      if (aKot !== bKot) return aKot - bKot;
      return a.Sub_KOT_No - b.Sub_KOT_No;
    });

    return this._cartGroupsCache;
  }

  getItemsBySubKot(subKotNo: number): CartItem[] {
    return this.cart.filter(item => this.parseSubKotNo(item) === subKotNo);
  }

  getCartItemGlobalIndex(item: CartItem): number {
    const idx = this.cart.indexOf(item);
    if (idx !== -1) return idx + 1;
    const findIdx = this.cart.findIndex(i =>
      i.Product_Code === item.Product_Code &&
      (i.Variant_Code || '') === (item.Variant_Code || '') &&
      (i.Sub_KOT_No || 1) === (item.Sub_KOT_No || 1)
    );
    return findIdx !== -1 ? findIdx + 1 : 1;
  }

  trackGroup(index: number, group: any): string {
    return `${group.KOT_Id || ''}_${group.KOT_No || ''}_${group.Sub_KOT_No}`;
  }

  trackCartItem(index: number, item: any): string {
    return item.Product_Code;
  }

  getOrderSubKotNumbers(order: PlacedOrder): number[] {
    return utilGetOrderSubKotNumbers(order.Items || []);
  }

  getOrderItemsBySubKot(order: PlacedOrder, subKot: number): any[] {
    return utilGetOrderItemsBySubKot(order.Items || [], subKot);
  }

  getOrderItemGlobalIndex(order: PlacedOrder, item: any): number {
    return (order.Items || []).indexOf(item) + 1;
  }

  /** Calculates active item subtotal for a Sub-KOT group in the Order List drawer. */
  getOrderSubKotTotal(order: PlacedOrder, subKot: number): number {
    const items = this.getOrderItemsBySubKot(order, subKot);
    return items
      .filter((i: any) => i.Status !== 'CANCELLED' && i.Is_Active !== 'D')
      .reduce((sum: number, i: any) => {
        const qty = Number(i.qty) || 0;
        const rate = Number(i.Selling_Price) || 0;
        const amt = Number(i.totalAmount) || (qty * rate);
        return sum + amt;
      }, 0);
  }

  /** Formats quantity without trailing .000 for whole numbers while keeping fractional KG precision. */
  formatOrderItemQty(qty: any): string {
    const n = Number(qty) || 0;
    return Number.isInteger(n) ? String(n) : parseFloat(n.toFixed(3)).toString();
  }

  onModernQtyKeydown(event: KeyboardEvent, item: CartItem): void {
    if (['e', 'E', '+', '-'].includes(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === '.' || event.key === 'Decimal') {
      if (!this.isItemKgUom(item)) {
        event.preventDefault();
        this.showToast('Decimal point allowed only for KG products', 1500, 'warning');
        return;
      }
      const val = (event.target as HTMLInputElement)?.value || '';
      if (val.includes('.')) {
        event.preventDefault();
      }
    }
  }

  increaseQty(item: CartItem) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel || item.isExisting) return;
    if (this.isItemKgUom(item)) {
      item.qty = parseFloat((Number(item.qty) + 0.100).toFixed(3));
    } else {
      item.qty = Math.floor(Number(item.qty) || 1) + 1;
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    if (!(this.cdr as any).destroyed) {
      this.cdr.markForCheck();
    }
  }

  decreaseQty(item: CartItem) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel || item.isExisting) return;
    const isKg = this.isItemKgUom(item);
    if (isKg) {
      if (item.qty > 0.100) {
        item.qty = parseFloat((Number(item.qty) - 0.100).toFixed(3));
      } else {
        return;
      }
    } else {
      if (item.qty > 1) {
        item.qty = Math.floor(Number(item.qty) || 2) - 1;
      } else {
        return;
      }
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    if (!(this.cdr as any).destroyed) {
      this.cdr.markForCheck();
    }
  }

  onQtyInputChange(item: CartItem, event?: any) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel || item.isExisting) return;
    let raw = event?.target ? String(event.target.value).trim() : String(item.qty ?? '').trim();
    if (raw === '' || raw === null || raw === undefined) {
      return;
    }
    const isKg = this.isItemKgUom(item);
    if (!isKg && raw.includes('.')) {
      raw = raw.split('.')[0] || '1';
      if (event?.target) event.target.value = raw;
    }
    const val = isKg ? parseFloat(raw) : parseInt(raw, 10);
    const minVal = isKg ? 0.001 : 1;
    if (isNaN(val) || val < minVal) {
      item.qty = minVal;
      if (event?.target) event.target.value = isKg ? this.formatClassicQty(minVal) : String(minVal);
    } else {
      item.qty = isKg ? parseFloat(val.toFixed(3)) : val;
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    if (!(this.cdr as any).destroyed) {
      this.cdr.markForCheck();
    }
  }

  onQtyInputBlur(item: CartItem, event?: any) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel || item.isExisting) return;
    let raw = event?.target ? String(event.target.value).trim() : String(item.qty ?? '').trim();
    const isKg = this.isItemKgUom(item);
    if (!isKg && raw.includes('.')) {
      raw = raw.split('.')[0] || '1';
    }
    const val = isKg ? parseFloat(raw) : parseInt(raw, 10);
    const minVal = isKg ? 0.001 : 1;
    if (isNaN(val) || val < minVal) {
      item.qty = minVal;
      if (event?.target) event.target.value = isKg ? this.formatClassicQty(minVal) : String(minVal);
    } else {
      item.qty = isKg ? parseFloat(val.toFixed(3)) : val;
      if (event?.target) event.target.value = isKg ? this.formatClassicQty(item.qty) : String(item.qty);
    }
    if (item.discPercent !== undefined && item.discPercent > 0) {
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      if (this.isManualDiscountApplied) {
        this.discountAmount = this.cart.reduce((sum, c) => sum + (c.discAmount || 0), 0);
      }
    }
    this.updateCartQtyMap();
    if (!(this.cdr as any).destroyed) {
      this.cdr.markForCheck();
    }
  }

  onQtyInputEnter(event: Event, item: CartItem) {
    // Stop the Enter key from bubbling to form submit or other keydown listeners
    event.preventDefault();
    event.stopPropagation();
    this.onQtyInputBlur(item, event);
  }

  onQtyInputFocus(event: Event) {
    const target = event.target as HTMLInputElement;
    if (target) {
      setTimeout(() => target.select(), 0);
    }
  }

  get placeOrderButtonText(): string {
    if (this.orderType === 'Delivery') {
      return this.deliveryFulfillmentMode === 'PICKUP'
        ? 'Save Pickup (Waiting)'
        : 'Save Delivery (Waiting)';
    }
    return 'Place Order';
  }

  /**
 * Cart-la rate 0 irukkura item irundha bill block pannum.
 * Item number = cart-la therira serial number (1, 2, 3...)
 * true = block pannitom (bill poga koodadhu)
 */
  private blockIfZeroRateItems(): boolean {
    const zeroItems = (this.cart || [])
      .map((item, idx) => ({ item, no: idx + 1 }))
      .filter(x => !(Number(x.item.Selling_Price) > 0));

    if (zeroItems.length === 0) return false;

    const nos = zeroItems.map(x => x.no).join(', ');
    const msg = zeroItems.length === 1
      ? `Item No ${nos} (${zeroItems[0].item.Product_Name}) rate is 0. Please enter the rate.`
      : `Items No ${nos} have rate 0. Please enter the rate.`;
    this.showToast(msg, 5000, 'warning');

    // Payment panel open-la irundha moodidu, rate edit pannalam
    if (this.showInCartPaymentPanel) {
      this.showInCartPaymentPanel = false;
      this.isInCartPanelClosing = false;
    }

    // Modern view: first 0-rate item-oda rate box-ku focus
    setTimeout(() => {
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.cart-item__rate-input'))
        .filter(el => el.getBoundingClientRect().width > 0);
      const target = inputs[zeroItems[0].no - 1];
      if (target) {
        target.focus();
        target.select();
      }
    }, 50);

    this.safeDetectChanges();
    return true;
  }

  onPayClick(): void {
    if (!this.ensureActiveShiftOrBlock()) return;
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart to pay', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }
    // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
    if (this.gstHasError) {
      const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
      this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
      return;
    }

    // ── ZERO RATE GUARD ─
    if (this.blockIfZeroRateItems()) return;

    // Dine In Guard: In Restaurant mode or Bakery with Tables enabled, Dine In orders must select a table first!
    if (this.isDineInWithTables && !this.selectedTableCode) {
      this.isAutoSavingKotAfterTableSelect = true;
      this.openSelectTablePanel();
      this.showToast('Please select a table first for Dine In', TOAST_DURATION_DEFAULT, 'info');
      return;
    }

    // In Dine In, customers must place order (KOT) on table first before billing!
    if (this.isDineInWithTables && !this.currentKotId) {
      this.showToast('Please place order (KOT) first. Dine In billing is done after dining.', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }

    this.isInCartPanelClosing = false;
    this.showInCartPaymentPanel = true;
    const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
    this._prevGrandTotalForPayment = currentGrandTotal;

    // Reset all dynamic tender amounts
    if (this.activeTenders && this.activeTenders.length > 0) {
      this.activeTenders.forEach(t => t.amount = 0);
      const defaultTender = this.activeTenders.find(t => t.name.toUpperCase() === 'CASH') || this.activeTenders[0];
      if (defaultTender) {
        defaultTender.amount = currentGrandTotal;
      }
    }

    this.payCard = 0;
    this.payCash = currentGrandTotal;
    this.payUpi = 0;
    this.payCredit = 0;
    this.paymentBalanceAmount = 0;
    this.syncLegacyPaymentVariables();
    this.safeDetectChanges();
    this.focusDefaultPaymentField();
  }

  private _prevGrandTotalForPayment = -1;

  ngDoCheck(): void {
    if (this.showInCartPaymentPanel) {
      const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
      if (this._prevGrandTotalForPayment !== currentGrandTotal) {
        this._prevGrandTotalForPayment = currentGrandTotal;
        this.syncInCartPaymentAmounts();
      }
    }
  }

  syncInCartPaymentAmounts(): void {
    if (!this.showInCartPaymentPanel) return;

    const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));

    if (this.activeTenders && this.activeTenders.length > 0) {
      const activeWithAmount = this.activeTenders.filter(t => (Number(t.amount) || 0) > 0);
      if (activeWithAmount.length <= 1) {
        const singleTender = activeWithAmount.length === 1
          ? activeWithAmount[0]
          : (this.activeTenders.find(t => t.name.toUpperCase() === 'CASH') || this.activeTenders[0]);
        this.activeTenders.forEach(t => {
          t.amount = (t === singleTender) ? currentGrandTotal : 0;
        });
        this.paymentBalanceAmount = 0;
      } else {
        const totalPaid = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
        this.paymentBalanceAmount = totalPaid > currentGrandTotal
          ? parseFloat((totalPaid - currentGrandTotal).toFixed(2))
          : 0;
      }
      this.syncLegacyPaymentVariables();
    } else {
      const card = Number(this.payCard) || 0;
      const cash = Number(this.payCash) || 0;
      const upi = Number(this.payUpi) || 0;
      const credit = Number(this.payCredit) || 0;

      const activeModes: ('card' | 'cash' | 'upi' | 'credit')[] = [];
      if (card > 0) activeModes.push('card');
      if (cash > 0) activeModes.push('cash');
      if (upi > 0) activeModes.push('upi');
      if (credit > 0) activeModes.push('credit');

      if (activeModes.length <= 1) {
        const singleMode = activeModes.length === 1 ? activeModes[0] : 'cash';
        this.payCard = singleMode === 'card' ? currentGrandTotal : 0;
        this.payCash = singleMode === 'cash' ? currentGrandTotal : 0;
        this.payUpi = singleMode === 'upi' ? currentGrandTotal : 0;
        this.payCredit = singleMode === 'credit' ? currentGrandTotal : 0;
        this.paymentBalanceAmount = 0;
      } else {
        const totalPaid = card + cash + upi + credit;
        this.paymentBalanceAmount = totalPaid > currentGrandTotal
          ? parseFloat((totalPaid - currentGrandTotal).toFixed(2))
          : 0;
      }
    }
    this.safeDetectChanges();
  }

  syncLegacyPaymentVariables(): void {
    if (!this.activeTenders) return;
    const cardT = this.activeTenders.find(t => t.name.toUpperCase() === 'CARD');
    const cashT = this.activeTenders.find(t => t.name.toUpperCase() === 'CASH');
    const upiT = this.activeTenders.find(t => t.name.toUpperCase() === 'UPI' || t.name.toUpperCase() === 'GPAY');
    const creditT = this.activeTenders.find(t => ['CREDIT', 'DUE', 'KHATA'].includes(t.name.toUpperCase()));

    this.payCard = cardT ? Number(cardT.amount) || 0 : 0;
    this.payCash = cashT ? Number(cashT.amount) || 0 : 0;
    this.payUpi = upiT ? Number(upiT.amount) || 0 : 0;
    this.payCredit = creditT ? Number(creditT.amount) || 0 : 0;
  }

  isWalkInOrNoCustomer(): boolean {
    if (!this.selectedCustomerCode || !this.selectedCustomerCode.trim()) return true;
    const name = (this.selectedCustomerName || '').trim().toLowerCase();
    return name === 'walk-in' || name === 'walk in' || name === 'walkin' || name === 'walk-in customer';
  }

  selectSingleTenderMode(selectedTender: any): void {
    const isDue = ['DUE', 'CREDIT', 'KHATA'].includes((selectedTender?.name || '').toUpperCase().trim());
    if (isDue && this.isWalkInOrNoCustomer()) {
      this._pendingDueTenderSelection = { tender: selectedTender };
      this.showToast('Credit / Due sale requires an identified customer. Please select a customer.', TOAST_DURATION_WARNING, 'warning');
      this.openCustomerSearchModal();
      return;
    }

    const fullAmount = parseFloat((this.grandTotal || 0).toFixed(2));
    const totalPaid = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const activeWithAmount = this.activeTenders.filter(t => (Number(t.amount) || 0) > 0);

    if (activeWithAmount.length > 1 && fullAmount > totalPaid) {
      const difference = parseFloat((fullAmount - totalPaid).toFixed(2));
      selectedTender.amount = parseFloat(((Number(selectedTender.amount) || 0) + difference).toFixed(2));
    } else {
      this.activeTenders.forEach(t => {
        t.amount = (t === selectedTender) ? fullAmount : 0;
      });
    }

    this.onDynamicPaymentAmountChange();
    this.safeDetectChanges();
  }

  selectSinglePaymentMode(mode: 'card' | 'cash' | 'upi' | 'credit'): void {
    const matched = this.activeTenders.find(t => t.name.toLowerCase() === mode.toLowerCase());
    if (matched) {
      this.selectSingleTenderMode(matched);
      return;
    }
    const fullAmount = parseFloat((this.grandTotal || 0).toFixed(2));
    this.payCard = mode === 'card' ? fullAmount : 0;
    this.payCash = mode === 'cash' ? fullAmount : 0;
    this.payUpi = mode === 'upi' ? fullAmount : 0;
    this.payCredit = mode === 'credit' ? fullAmount : 0;
    this.paymentBalanceAmount = 0;
    this.safeDetectChanges();
  }

  closeInCartPaymentPanel(): void {
    this._pendingDueTenderSelection = null;
    if (this.posViewMode === 'classic') {
      this.showInCartPaymentPanel = false;
      this.isInCartPanelClosing = false;
      if (this.isTakeAwayPayFirstFlow) {
        this.isTakeAwayPayFirstFlow = false;
        this.isCheckoutMode = false;
      }
      this.safeDetectChanges();
      setTimeout(() => this.focusFastSearch(), 50);
      return;
    }

    if (this.isInCartPanelClosing) return;
    this.isInCartPanelClosing = true;
    this.safeDetectChanges();

    setTimeout(() => {
      this.showInCartPaymentPanel = false;
      this.isInCartPanelClosing = false;
      if (this.isTakeAwayPayFirstFlow) {
        this.isTakeAwayPayFirstFlow = false;
        this.isCheckoutMode = false;
      }
      this.safeDetectChanges();
    }, 150);
  }

  private _lastAutoShiftTenderIndex: number | null = null;
  private _pendingDueTenderSelection: { tender: any; amount?: number } | null = null;

  onDynamicPaymentAmountChange(skipResetAutoShift = false): void {
    if (!skipResetAutoShift) {
      this._lastAutoShiftTenderIndex = null;
    }
    const dueTender = this.activeTenders?.find(t => ['DUE', 'CREDIT', 'KHATA'].includes((t.name || '').toUpperCase().trim()));
    if (dueTender && (Number(dueTender.amount) || 0) > 0 && this.isWalkInOrNoCustomer()) {
      const typedAmt = parseFloat((Number(dueTender.amount) || 0).toFixed(2));
      dueTender.amount = 0;
      this._pendingDueTenderSelection = { tender: dueTender, amount: typedAmt };
      this.showToast('Credit / Due sale requires an identified customer. Please select a customer.', TOAST_DURATION_WARNING, 'warning');
      this.openCustomerSearchModal();
      return;
    }
    const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
    const totalPaid = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    this.paymentBalanceAmount = totalPaid > currentGrandTotal
      ? parseFloat((totalPaid - currentGrandTotal).toFixed(2))
      : 0;
    this.syncLegacyPaymentVariables();
  }

  /**
   * Payment popup: CASH default-aa full amount. Vera tender (UPI / CARD / DUE ...) la amount type panna,
   * adhu CASH-la irundhu automatic-aa minus aagum. Eg: Bill 52, UPI 22 -> CASH 30.
   * CASH-la type panna (change kudukka extra) adhai maathaadhu - Balance Amount-la change varum.
   */
  onTenderAmountTyped(tender: any): void {
    const cashTender = this.activeTenders?.find(t => (t.name || '').toUpperCase().trim() === 'CASH');
    if (cashTender && tender && tender !== cashTender) {
      // Walk-in customer-ku DUE allowed illa -> adhu onDynamicPaymentAmountChange-la handle aagum, cash maathaadhe
      const blockedDue = this.isDueTender(tender) && (Number(tender.amount) || 0) > 0 && this.isWalkInOrNoCustomer();
      if (!blockedDue) {
        const total = parseFloat((this.grandTotal || 0).toFixed(2));
        const others = this.activeTenders.reduce((sum, t) => t === cashTender ? sum : sum + (Number(t.amount) || 0), 0);
        cashTender.amount = parseFloat(Math.max(0, total - others).toFixed(2));
      }
    }
    this.onDynamicPaymentAmountChange();
    this.safeDetectChanges();
  }

  onPaymentAmountChange(skipResetAutoShift = false): void {
    this.onDynamicPaymentAmountChange(skipResetAutoShift);
  }

  onPaymentFieldClick(event: MouseEvent | FocusEvent): void {
    const target = event.target as HTMLInputElement;
    if (target && typeof target.select === 'function') {
      target.select();
    }
  }

  onPaymentFieldFocus(event: FocusEvent): void {
    const target = event.target as HTMLInputElement;
    if (target && typeof target.select === 'function') {
      target.select();
    }
  }

  focusTenderInput(index: number): void {
    setTimeout(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>(`#inCartTenderInput_${index}, #modalTenderInput_${index}`);
      for (let i = 0; i < inputs.length; i++) {
        const el = inputs[i];
        if (el.offsetParent !== null) {
          el.focus();
          if (typeof el.select === 'function') {
            el.select();
          }
          break;
        }
      }
    }, 20);
  }

  focusDefaultPaymentField(retryCount = 4): void {
    const tryFocus = (attemptsLeft: number) => {
      setTimeout(() => {
        if (!this.activeTenders || this.activeTenders.length === 0) {
          if (attemptsLeft > 0) tryFocus(attemptsLeft - 1);
          return;
        }
        const cashIdx = this.activeTenders.findIndex(t => t.name.toUpperCase() === 'CASH');
        const targetIdx = cashIdx >= 0 ? cashIdx : 0;
        const inputs = document.querySelectorAll<HTMLInputElement>(`#inCartTenderInput_${targetIdx}, #modalTenderInput_${targetIdx}`);
        let focused = false;
        inputs.forEach(el => {
          if (!focused && el.offsetParent !== null) {
            el.focus();
            if (typeof el.select === 'function') {
              el.select();
            }
            focused = true;
          }
        });
        if (!focused && attemptsLeft > 0) {
          tryFocus(attemptsLeft - 1);
        }
      }, 50);
    };
    tryFocus(retryCount);
  }

  isDueTender(tender: any): boolean {
    if (!tender) return false;
    const name = String(tender.name || tender.Tender_Name || '').toUpperCase().trim();
    return ['DUE', 'CREDIT', 'KHATA'].includes(name);
  }

  focusDueTender(): void {
    const dueIndex = (this.activeTenders || []).findIndex(t => this.isDueTender(t));
    if (dueIndex >= 0) {
      const dueTender = this.activeTenders[dueIndex];
      if (this.isWalkInOrNoCustomer()) {
        this._pendingDueTenderSelection = { tender: dueTender };
        this.showToast('Credit / Due sale requires an identified customer. Please select a customer.', TOAST_DURATION_WARNING, 'warning');
        this.openCustomerSearchModal();
        return;
      }
      const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
      const otherCommitted = this.activeTenders.reduce((sum, t, idx) => idx === dueIndex ? sum : sum + (Number(t.amount) || 0), 0);
      if (currentGrandTotal > otherCommitted && (Number(dueTender.amount) || 0) <= 0) {
        dueTender.amount = parseFloat((currentGrandTotal - otherCommitted).toFixed(2));
        this.onDynamicPaymentAmountChange(true);
        this.safeDetectChanges();
      } else if ((Number(dueTender.amount) || 0) <= 0 && this.activeTenders.filter(t => (Number(t.amount) || 0) > 0).length <= 1) {
        this.selectSingleTenderMode(dueTender);
      }
      this.focusTenderInput(dueIndex);
    }
  }

  onPaymentFieldKeyDown(currentIndex: number, event: KeyboardEvent): void {
    // F4 / F5 / F6 Shortcuts inside Payment Inputs
    if (event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      this.executeInCartBill(false);
      return;
    }
    if (event.key === 'Enter') {
      const t = event.target as HTMLElement;
      const tag = (t?.tagName || '').toUpperCase();
      // input / button-la irundha avanga handler paarthukkum (double fire aagaadhu)
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON' && tag !== 'SELECT') {
        event.preventDefault(); event.stopPropagation();
        this.executeInCartBill(true);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeInCartPaymentPanel();
      return;
    }

    // Shortcut to jump to DUE: Alt+D or F8
    if ((event.altKey && (event.key === 'd' || event.key === 'D')) || event.key === 'F8') {
      event.preventDefault();
      event.stopPropagation();
      this.focusDueTender();
      return;
    }

    if (!this.activeTenders || this.activeTenders.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      // Skip DUE on ArrowDown navigation
      let nextIndex = (currentIndex + 1) % this.activeTenders.length;
      let count = 0;
      while (this.isDueTender(this.activeTenders[nextIndex]) && count < this.activeTenders.length) {
        nextIndex = (nextIndex + 1) % this.activeTenders.length;
        count++;
      }
      this.focusTenderInput(nextIndex);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      // Skip DUE on ArrowUp navigation
      let prevIndex = (currentIndex - 1 + this.activeTenders.length) % this.activeTenders.length;
      let count = 0;
      while (this.isDueTender(this.activeTenders[prevIndex]) && count < this.activeTenders.length) {
        prevIndex = (prevIndex - 1 + this.activeTenders.length) % this.activeTenders.length;
        count++;
      }
      this.focusTenderInput(prevIndex);
    }
  }

  onDynamicPaymentFieldEnter(currentIndex: number, event: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!this.activeTenders || this.activeTenders.length === 0) return;

    const currentTender = this.activeTenders[currentIndex];
    const isCurrentDue = this.isDueTender(currentTender);

    // If user is inside the DUE input (focused manually by mouse / shortcut) and presses Enter -> Save & Print!
    if (isCurrentDue) {
      this.executeInCartBill(true);
      return;
    }

    // Find the next non-DUE tender
    let nextIndex = -1;
    for (let i = currentIndex + 1; i < this.activeTenders.length; i++) {
      if (!this.isDueTender(this.activeTenders[i])) {
        nextIndex = i;
        break;
      }
    }

    const currentGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
    const totalCommitted = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    // If there is no next non-DUE tender (e.g. current is CARD, and remaining is DUE)
    // OR if total payment already covers the billed amount: trigger Save & Print!
    if (nextIndex === -1 || totalCommitted >= currentGrandTotal) {
      this.executeInCartBill(true);
      return;
    }

    const nextTender = this.activeTenders[nextIndex];

    if (this._lastAutoShiftTenderIndex === currentIndex) {
      currentTender.amount = 0;
    }

    const newTotalCommitted = this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    if (currentGrandTotal > newTotalCommitted) {
      const remainingShortfall = parseFloat((currentGrandTotal - newTotalCommitted).toFixed(2));
      nextTender.amount = parseFloat(((Number(nextTender.amount) || 0) + remainingShortfall).toFixed(2));
      this._lastAutoShiftTenderIndex = nextIndex;
    } else {
      this._lastAutoShiftTenderIndex = null;
    }

    this.onDynamicPaymentAmountChange(true);
    this.safeDetectChanges();

    this.focusTenderInput(nextIndex);
  }

  onPaymentFieldEnter(currentMode: 'card' | 'cash' | 'upi' | 'credit', event: Event): void {
    const idx = this.activeTenders.findIndex(t => t.name.toLowerCase() === currentMode.toLowerCase());
    if (idx >= 0) {
      this.onDynamicPaymentFieldEnter(idx, event);
    }
  }

  executeInCartBill(isPrintReceipt: boolean): void {
    if (this.isSavingSplitBill || this.isSavingMergeBill || this.savingOrder) {
      return;
    }
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart to bill', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }
    
    if (this.blockIfZeroRateItems()) return;

    if (!this.validateClassicCustomerPanelBeforeTransaction()) {
      return;
    }

    const dueTender = this.activeTenders?.find(t => ['DUE', 'CREDIT', 'KHATA'].includes((t.name || '').toUpperCase().trim()));
    const dueAmount = dueTender ? (Number(dueTender.amount) || 0) : (Number(this.payCredit) || 0);
    if (dueAmount > 0 && this.isWalkInOrNoCustomer()) {
      this.showToast('Credit / Due sale requires an identified customer. Please select a customer.', TOAST_DURATION_WARNING, 'warning');
      this.openCustomerSearchModal();
      return;
    }

    const totalPaid = this.activeTenders && this.activeTenders.length > 0
      ? this.activeTenders.reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
      : (Number(this.payCard) || 0) + (Number(this.payCash) || 0) + (Number(this.payUpi) || 0) + (Number(this.payCredit) || 0);

    if (totalPaid < (this.grandTotal - 0.5)) {
      this.showToast(`Entered amount (₹${totalPaid.toFixed(2)}) is less than billed amount (₹${this.grandTotal.toFixed(2)})`, TOAST_DURATION_DEFAULT, 'warning');
      return;
    }

    // Determine active modes with amount
    let activeModes: { mode: string; amount: number }[] = [];
    if (this.activeTenders && this.activeTenders.length > 0) {
      activeModes = this.activeTenders
        .filter(t => (Number(t.amount) || 0) > 0)
        .map(t => ({ mode: t.name.toUpperCase(), amount: Number(t.amount) || 0 }));
    } else {
      if (this.payCard > 0) activeModes.push({ mode: 'CARD', amount: this.payCard });
      if (this.payCash > 0) activeModes.push({ mode: 'CASH', amount: this.payCash });
      if (this.payUpi > 0) activeModes.push({ mode: 'UPI', amount: this.payUpi });
      if (this.payCredit > 0) activeModes.push({ mode: 'CREDIT', amount: this.payCredit });
    }

    let resolvedMode = 'CASH';
    if (activeModes.length === 1) {
      resolvedMode = activeModes[0].mode;
    } else if (activeModes.length > 1) {
      resolvedMode = 'SPLIT';
    }

    // Synchronize split properties
    this.syncLegacyPaymentVariables();
    const swiggyT = this.activeTenders?.find(t => t.name.toUpperCase() === 'SWIGGY');
    const zomatoT = this.activeTenders?.find(t => t.name.toUpperCase() === 'ZOMATO' || t.name.toUpperCase() === 'ZOMOTO');
    if (swiggyT) this.paySplitSwiggy = Number(swiggyT.amount) || 0;
    if (zomatoT) this.paySplitZomato = Number(zomatoT.amount) || 0;
    this.paySplitCash = this.payCash;
    this.paySplitGpay = this.payUpi;
    this.paySplitCard = this.payCard;
    this.paySplitCredit = this.payCredit;

    this.isPrintReceiptAfterSave = isPrintReceipt;

    this.verifyCheckoutStatus(() => {
      this.showInCartPaymentPanel = false;
      this.processPaymentCompletion(resolvedMode);
    });
  }

  /**
   * Report-ku sariyaana amount: customer extra kudutha (change / balance) adhu CASH-la irundhu kazhichu save.
   * Eg: Bill 52 -> UPI 22 + CASH 50 -> change 20 -> save CASH 30, UPI 22 (total = bill amount).
   */
  private getNetTenderAmounts(grandTotal?: number): { name: string; amount: number }[] {
    const total = parseFloat(((grandTotal !== undefined ? grandTotal : this.grandTotal) || 0).toFixed(2));
    const list = (this.activeTenders || [])
      .filter(t => (Number(t.amount) || 0) > 0)
      .map(t => ({ name: (t.name || '').toUpperCase().trim(), amount: Number(t.amount) || 0 }));
    let excess = parseFloat((list.reduce((sum, t) => sum + t.amount, 0) - total).toFixed(2));
    if (excess > 0) {
      const cash = list.find(t => t.name === 'CASH');
      if (cash) {
        const cut = Math.min(cash.amount, excess);
        cash.amount = parseFloat((cash.amount - cut).toFixed(2));
        excess = parseFloat((excess - cut).toFixed(2));
      }
    }
    return list.filter(t => t.amount > 0);
  }

  /**
   * Dynamically constructs the Payment_Reference string for Split payments.
   * Pulls from all active tender modes (Tender Master) and includes ONLY tenders with amount > 0.
   * Example: "CASH:100|AMAZON PAY:27|SWIGGY:50"
   */
  buildSplitPaymentReference(): string {
    if (this.activeTenders && this.activeTenders.length > 0) {
      // Change (balance) CASH-la irundhu kazhichu
      const activeWithAmount = this.getNetTenderAmounts()
        .map(t => `${t.name}:${t.amount}`);

      if (activeWithAmount.length > 0) {
        return activeWithAmount.join('|');
      }
    }

    // Fallback to legacy fields if activeTenders array is not populated
    const legacy: string[] = [];
    if ((Number(this.paySplitCash) || 0) > 0) legacy.push(`CASH:${Number(this.paySplitCash)}`);
    if ((Number(this.paySplitGpay) || 0) > 0) legacy.push(`UPI:${Number(this.paySplitGpay)}`);
    if ((Number(this.paySplitCard) || 0) > 0) legacy.push(`CARD:${Number(this.paySplitCard)}`);
    if ((Number(this.paySplitCredit) || 0) > 0) legacy.push(`CREDIT:${Number(this.paySplitCredit)}`);
    if ((Number(this.paySplitSwiggy) || 0) > 0) legacy.push(`SWIGGY:${Number(this.paySplitSwiggy)}`);
    if ((Number(this.paySplitZomato) || 0) > 0) legacy.push(`ZOMATO:${Number(this.paySplitZomato)}`);
    if ((Number(this.paySplitNetBanking) || 0) > 0) legacy.push(`NETBANKING:${Number(this.paySplitNetBanking)}`);

    return legacy.join('|');
  }

  /**
   * Constructs the standard Tenders array for SaveBill / SaveDirectBill payload.
   */
  buildTendersPayload(paymentMode: string, grandTotal?: number): { Payment_Mode: string; Amount: number; Reference_No?: string }[] {
    const totalToUse = grandTotal !== undefined ? grandTotal : (this.grandTotal || 0);
    if (paymentMode?.toUpperCase() === 'SPLIT') {
      if (this.activeTenders && this.activeTenders.length > 0) {
        // Change (balance) CASH-la irundhu kazhichu save -> reports / shift close cash sariyaa varum
        const active = this.getNetTenderAmounts(totalToUse)
          .map(t => ({
            Payment_Mode: t.name,
            Amount: t.amount,
            Reference_No: ''
          }));
        if (active.length > 0) return active;
      }
      // Legacy split fallback
      const legacy: { Payment_Mode: string; Amount: number; Reference_No?: string }[] = [];
      if ((Number(this.paySplitCash) || 0) > 0) legacy.push({ Payment_Mode: 'CASH', Amount: Number(this.paySplitCash) });
      if ((Number(this.paySplitGpay) || 0) > 0) legacy.push({ Payment_Mode: 'UPI', Amount: Number(this.paySplitGpay) });
      if ((Number(this.paySplitCard) || 0) > 0) legacy.push({ Payment_Mode: 'CARD', Amount: Number(this.paySplitCard) });
      if ((Number(this.paySplitCredit) || 0) > 0) legacy.push({ Payment_Mode: 'CREDIT', Amount: Number(this.paySplitCredit) });
      if ((Number(this.paySplitSwiggy) || 0) > 0) legacy.push({ Payment_Mode: 'SWIGGY', Amount: Number(this.paySplitSwiggy) });
      if ((Number(this.paySplitZomato) || 0) > 0) legacy.push({ Payment_Mode: 'ZOMATO', Amount: Number(this.paySplitZomato) });
      if ((Number(this.paySplitNetBanking) || 0) > 0) legacy.push({ Payment_Mode: 'NETBANKING', Amount: Number(this.paySplitNetBanking) });
      if (legacy.length > 0) return legacy;
    }

    // Single mode
    return [
      {
        Payment_Mode: (paymentMode || 'CASH').toUpperCase().trim(),
        Amount: parseFloat(totalToUse.toFixed(2)),
        Reference_No: ''
      }
    ];
  }

  removeFromCart(item: CartItem) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel) return;
    this.cart = this.cart.filter(c => c !== item);
    this.safeDetectChanges();
    this.updateCartQtyMap();
    this.checkCartReset();
  }

  cancelIndividualKOTItem(item: CartItem): void {
    if (!item || !item.isExisting) {
      this.removeFromCart(item);
      return;
    }
    const kotId = this.currentKotId || item.KOT_Id;
    const detailId = (item as any).KOT_Detail_Id || (item as any).kot_detail_id || (item as any).Id;
    if (!kotId || !detailId) {
      this.removeFromCart(item);
      return;
    }
    this.openSweetAlert({
      title: 'Void Item from KOT?',
      text: `Are you sure you want to void "${item.Product_Name}" from this KOT?`,
      icon: 'warning',
      confirmText: 'Yes, Void Item',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.posService.cancelKOTItem(kotId, detailId, this.currentCashierName || 'Cashier').subscribe({
          next: () => {
            this.showToast(`Item "${item.Product_Name}" voided successfully.`, TOAST_DURATION_DEFAULT, 'success');
            this.cart = this.cart.filter(c => c !== item);
            this.updateCartQtyMap();
            this.checkCartReset();
            this.safeDetectChanges();
          },
          error: (err: any) => {
            this.showToast(err?.error?.message || `Failed to void item "${item.Product_Name}".`, TOAST_DURATION_WARNING, 'warning');
          }
        });
      }
    });
  }

  checkCartReset() {
    this.updateCartQtyMap();
    if (this.cart.length === 0) {
      if (!this.currentKotId) {
        this.selectedCustomerCode = '';
        this.selectedCustomerName = '';
        this.customerSearch = '';
        this.selectedTableCode = '';
        this.selectedTableName = '';
        this.selectedWaiterCode = '';
        this.selectedWaiterName = '';
      }
      this.isCheckoutMode = false;
      this.showPaymentOptions = false;
      this.showInCartPaymentPanel = false;
      this.isKotPrintFlowActive = false;
      this.discountAmount = 0;
      this.kotGuestCount = null;
      this.safeDetectChanges();
    }
  }

  toggleNoteInput(item: CartItem) {
    item.showNoteInput = !item.showNoteInput;
  }

  increaseProductQtyInGrid(product: any, event: Event) {
    event.stopPropagation();
    if (this.isOpenPriceItem(product)) {
      this.openManualPriceModal(product, 1);
      return;
    }
    const existing = this.cart.find(c => c.Product_Code === product.Product_Code);
    if (existing) {
      existing.qty++;
    } else {
      this.addToCart(product);
    }
  }

  decreaseProductQtyInGrid(product: any, event: Event) {
    event.stopPropagation();
    const existing = this.cart.find(c => c.Product_Code === product.Product_Code);
    if (!existing) return;
    if (existing.qty > 1) {
      existing.qty--;
    } else {
      this.removeFromCart(existing);
    }
  }

  // â”€â”€ Totals & Discount State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  showDetailedSummary = false;
  discountAmount = 0;
  showDiscountModal = false;
  modalDiscountPercent = 0;
  modalDiscountAmount = 0;

  toggleSummary() {
    this.showDetailedSummary = !this.showDetailedSummary;
  }

  get effectiveDiscountAmount(): number {
    const itemDiscountsSum = this.cart.reduce((sum, item) => sum + (Number(item.discAmount) || 0), 0);

    if (this.isManualDiscountApplied) {
      this._lastAutoAppliedPercent = 0; // Reset tracking if manually overridden
      return Math.max(this.discountAmount, itemDiscountsSum);
    }

    if (itemDiscountsSum > 0) {
      return itemDiscountsSum;
    }

    // Automatically apply discount based on threshold and percent settings
    const limitAmt = this.autoDiscountAfterAmountSetting || 0;
    const autoPct = this.autoDiscountPctSetting || 0;
    if (limitAmt > 0 && autoPct > 0 && this.subTotal >= limitAmt) {
      if (this._lastAutoAppliedPercent !== autoPct) {
        this._lastAutoAppliedPercent = autoPct;
        this.showToast(`Discount ${autoPct}% Applied`, TOAST_DURATION_DEFAULT, 'info');
      }
      return Math.round(((this.subTotal * autoPct) / 100) * 100) / 100;
    }

    if (this._lastAutoAppliedPercent !== 0) {
      this._lastAutoAppliedPercent = 0; // Reset tracking if no longer eligible
    }
    return 0;
  }

  openDiscountModal() {
    if (this.cart.length === 0) return;

    // Two-way sync: compute discPercent if discAmount exists, or discAmount if discPercent exists
    this.cart.forEach(item => {
      const itemSub = item.Selling_Price * item.qty;
      if (itemSub > 0) {
        if ((item.discAmount || 0) > 0 && (!item.discPercent || item.discPercent === 0)) {
          item.discPercent = Math.round(((item.discAmount! / itemSub) * 100) * 100) / 100;
        } else if ((item.discPercent || 0) > 0 && (!item.discAmount || item.discAmount === 0)) {
          item.discAmount = Math.round(((itemSub * item.discPercent!) / 100) * 100) / 100;
        }
      }
    });

    const totalItemDisc = this.cart.reduce((sum, item) => sum + (Number(item.discAmount) || 0), 0);
    this.modalDiscountAmount = totalItemDisc > 0 ? totalItemDisc : this.effectiveDiscountAmount;
    this.modalDiscountPercent = this.subTotal > 0 ? Math.round(((this.modalDiscountAmount / this.subTotal) * 100) * 100) / 100 : 0;
    this.showDiscountModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const el = document.getElementById('posDiscountPercentInput') as HTMLInputElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 150);
  }

  closeDiscountModal() {
    this.showDiscountModal = false;
    this.safeDetectChanges();
  }

  onModalDiscPercentChange() {
    const pct = parseFloat(this.modalDiscountPercent as any) || 0;
    this.modalDiscountAmount = Math.round(((this.subTotal * pct) / 100) * 100) / 100;

    // Distribute this percentage to all cart items!
    this.cart.forEach(item => {
      item.discPercent = pct;
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * pct) / 100) * 100) / 100;
    });

    this.safeDetectChanges();
  }

  onModalDiscAmountChange() {
    const amt = parseFloat(this.modalDiscountAmount as any) || 0;
    const pct = this.subTotal > 0 ? Math.round(((amt / this.subTotal) * 100) * 100) / 100 : 0;
    this.modalDiscountPercent = pct;

    // Distribute this percentage to all cart items!
    this.cart.forEach(item => {
      item.discPercent = pct;
      const itemSub = item.Selling_Price * item.qty;
      item.discAmount = Math.round(((itemSub * pct) / 100) * 100) / 100;
    });

    this.safeDetectChanges();
  }

  onItemDiscPercentChange(item: CartItem) {
    let val = parseFloat(item.discPercent as any) || 0;
    if (val < 0) val = 0;

    const maxPct = this.maxDiscountPctSetting || 60;
    if (val > maxPct) {
      this.showToast(`Maximum discount allowed is ${maxPct}%`, TOAST_DURATION_WARNING, 'warning');
      val = maxPct;
    }
    item.discPercent = val;

    // Convert percentage to accurate rupees amount for this item
    const itemSub = item.Selling_Price * item.qty;
    item.discAmount = Math.round(((itemSub * val) / 100) * 100) / 100;

    let totalDisc = 0;
    this.cart.forEach(c => {
      totalDisc += (c.discAmount || 0);
    });

    this.modalDiscountAmount = Math.round(totalDisc * 100) / 100;
    this.modalDiscountPercent = this.subTotal > 0 ? Math.round(((totalDisc / this.subTotal) * 100) * 100) / 100 : 0;
    this.safeDetectChanges();
  }

  applyDiscount() {
    const maxPct = this.maxDiscountPctSetting || 60;
    const currentPct = this.subTotal > 0 ? (this.modalDiscountAmount / this.subTotal) * 100 : 0;
    if (currentPct > maxPct) {
      this.showToast(`Maximum discount allowed is ${maxPct}%`, TOAST_DURATION_WARNING, 'warning');
      this.openSweetAlert({
        title: 'Discount Limit Exceeded',
        text: `The discount you entered (${currentPct.toFixed(1)}%) exceeds the maximum allowed discount of ${maxPct}%.`,
        icon: 'warning',
        confirmText: 'Ok',
        onConfirm: () => { }
      });
      return;
    }

    // Ensure all items have matching discAmount and discPercent
    this.cart.forEach(item => {
      const itemSub = item.Selling_Price * item.qty;
      if (item.discPercent && item.discPercent > 0) {
        item.discAmount = Math.round(((itemSub * item.discPercent) / 100) * 100) / 100;
      } else if (item.discAmount && item.discAmount > 0) {
        item.discPercent = itemSub > 0 ? Math.round(((item.discAmount / itemSub) * 100) * 100) / 100 : 0;
      } else {
        item.discAmount = 0;
        item.discPercent = 0;
      }
    });

    this.isManualDiscountApplied = true;
    const totalItemDisc = this.cart.reduce((sum, item) => sum + (Number(item.discAmount) || 0), 0);
    this.discountAmount = totalItemDisc > 0 ? totalItemDisc : (parseFloat(this.modalDiscountAmount as any) || 0);
    this.closeDiscountModal();
    this.safeDetectChanges();
  }

  /**
   * Returns a shallow-cloned cart where active bill-level / auto-discount is proportionally
   * applied per item whenever individual items do not already carry explicit item discounts.
   * Ensures GST & Taxable calculations always reflect Section 15(3) post-discount taxable value.
   */
  private getEffectiveDiscountCart(): CartItem[] {
    if (!this.cart || this.cart.length === 0) return [];
    const itemDiscountsSum = this.cart.reduce((sum, item) => sum + (Number(item.discAmount) || 0), 0);
    if (itemDiscountsSum > 0) return this.cart;

    const sub = this.subTotal;
    if (sub <= 0) return this.cart;

    let pct = 0;
    let targetTotalDisc = 0;

    if (this.isManualDiscountApplied && this.discountAmount > 0) {
      targetTotalDisc = parseFloat(this.discountAmount.toFixed(2));
      pct = parseFloat(((targetTotalDisc / sub) * 100).toFixed(2));
    } else if (!this.isManualDiscountApplied) {
      const limitAmt = this.autoDiscountAfterAmountSetting || 0;
      const autoPct = this.autoDiscountPctSetting || 0;
      if (limitAmt > 0 && autoPct > 0 && sub >= limitAmt) {
        pct = autoPct;
        targetTotalDisc = Math.round(((sub * autoPct) / 100) * 100) / 100;
      }
    }

    if (targetTotalDisc <= 0) return this.cart;

    const mapped = this.cart.map(item => {
      const itemSub = (Number(item.Selling_Price) || 0) * (Number(item.qty) || 0);
      const itemDisc = Math.round(((itemSub * targetTotalDisc) / sub) * 100) / 100;
      return { ...item, discPercent: pct, discAmount: itemDisc };
    });

    const sumMapped = mapped.reduce((s, x) => s + (x.discAmount || 0), 0);
    const diff = parseFloat((targetTotalDisc - sumMapped).toFixed(2));
    if (diff !== 0 && mapped.length > 0) {
      mapped[mapped.length - 1].discAmount = parseFloat(((mapped[mapped.length - 1].discAmount || 0) + diff).toFixed(2));
    }
    return mapped;
  }

  get subTotal(): number {
    return calcSubTotal(this.cart);
  }

  get gstAmount(): number {
    const raw = calcGstAmount(this.getEffectiveDiscountCart(), this.defaultGstSlabSetting, this.gstInclusiveSetting, this.gstRegisteredSetting, this.gstMasterList);
    return parseFloat((raw || 0).toFixed(2));
  }

  get taxableAmount(): number {
    const raw = calcTaxableAmount(this.getEffectiveDiscountCart(), this.defaultGstSlabSetting, this.gstInclusiveSetting, this.gstRegisteredSetting, this.gstMasterList);
    return parseFloat((raw || 0).toFixed(2));
  }

  get cgstAmount(): number {
    return parseFloat((this.gstAmount / 2).toFixed(2));
  }

  get sgstAmount(): number {
    return parseFloat((this.gstAmount - this.cgstAmount).toFixed(2));
  }

  /** True when any taxable cart item has an unresolvable GST rate — blocks all checkout paths */
  get gstHasError(): boolean {
    return hasGstError(this.cart, this.gstMasterList);
  }

  /** List of product names whose GST could not be resolved */
  get gstErrorItems(): CartItem[] {
    return getGstErrorItems(this.cart, this.gstMasterList);
  }

  getItemGstRate(item: any): number {
    if (!item) return 0;
    const rate = resolveItemGstRate(item, this.gstMasterList);
    if (rate !== null && rate > 0) return rate;
    if (item.Is_Taxable === 'N' || (item as any).is_taxable === 'N') return 0;
    return rate !== null ? rate : 0;  // 0 for display only; actual block is via gstHasError
  }

  get isSingleGstRate(): boolean {
    if (!this.cart || this.cart.length === 0) return true;
    const taxableItems = this.cart.filter(i => i.Is_Taxable !== 'N');
    if (taxableItems.length <= 1) return true;
    const firstRate = this.getItemGstRate(taxableItems[0]);
    return taxableItems.every(i => this.getItemGstRate(i) === firstRate);
  }

  get gstPercentage(): number {
    if (this.cart && this.cart.length > 0) {
      const taxableItem = this.cart.find(i => i.Is_Taxable !== 'N');
      if (taxableItem) {
        return this.getItemGstRate(taxableItem);
      }
    }
    return this.defaultGstSlabSetting || 5;
  }

  get isDineInOrder(): boolean {
    const ot = (this.orderType || '').toLowerCase();
    return ot.includes('dine');
  }

  get isTakeAwayOrDeliveryOrder(): boolean {
    const ot = (this.orderType || '').toLowerCase();
    return ot.includes('take') || ot.includes('deliver');
  }

  get canOverrideCharges(): boolean {
    if (this.authService.isAdmin()) return true;
    const role = (this.authService.userRole || '').toUpperCase();
    if (role.includes('MANAGER') && this.allowManagerOverrideCharge) return true;
    if (role.includes('CASHIER') && this.allowCashierOverrideCharge) return true;
    if (role.includes('WAITER') && this.allowWaiterOverrideCharge) return true;
    return false;
  }

  get serviceChargeAmount(): number {
    if (this.isServiceChargeOverridden) {
      return Math.max(0, this.overriddenServiceCharge);
    }
    if (!this.isDineInOrder || !this.enableServiceChargeSetting) return 0;
    if (this.serviceChargeType === 'FIXED') {
      return Number(this.serviceChargeValue) || 0;
    } else {
      return Math.round(((this.subTotal * (Number(this.serviceChargeValue) || 0)) / 100) * 100) / 100;
    }
  }

  get deliveryChargeAmount(): number {
    if (this.isDeliveryChargeOverridden) {
      return Math.max(0, this.overriddenDeliveryCharge);
    }
    if (!this.isTakeAwayOrDeliveryOrder || !this.enableDeliveryChargeSetting) return 0;
    if (this.deliveryChargeType === 'FIXED') {
      return Number(this.deliveryChargeValue) || 0;
    } else {
      return Math.round(((this.subTotal * (Number(this.deliveryChargeValue) || 0)) / 100) * 100) / 100;
    }
  }

  get rawTotal(): number {
    const totalExtra = this.serviceChargeAmount + this.deliveryChargeAmount + this.addChargeAmount;
    return calcRawTotal(this.subTotal, this.gstAmount, this.effectiveDiscountAmount, totalExtra, this.gstInclusiveSetting);
  }

  openChargeOverrideModal(type: 'SERVICE' | 'DELIVERY') {
    if (!this.canOverrideCharges) return;
    this.overrideModalType = type;
    if (type === 'SERVICE') {
      this.overrideModalUnit = 'FIXED';
      this.overrideModalValue = this.isServiceChargeOverridden ? this.overriddenServiceCharge : this.serviceChargeAmount;
      this.overrideModalNote = this.serviceChargeNote || '';
    } else {
      this.overrideModalUnit = 'FIXED';
      this.overrideModalValue = this.isDeliveryChargeOverridden ? this.overriddenDeliveryCharge : this.deliveryChargeAmount;
      this.overrideModalNote = this.deliveryChargeNote || '';
    }
    this.showChargeOverrideModal = true;
    this.safeDetectChanges();
  }

  saveChargeOverride() {
    let finalVal = Number(this.overrideModalValue) || 0;
    if (this.overrideModalUnit === 'PCT') {
      finalVal = Math.round(((this.subTotal * finalVal) / 100) * 100) / 100;
    }
    if (finalVal < 0) finalVal = 0;

    if (this.overrideModalType === 'SERVICE') {
      this.isServiceChargeOverridden = true;
      this.overriddenServiceCharge = finalVal;
      this.serviceChargeNote = (this.overrideModalNote || '').trim();
    } else {
      this.isDeliveryChargeOverridden = true;
      this.overriddenDeliveryCharge = finalVal;
      this.deliveryChargeNote = (this.overrideModalNote || '').trim();
    }
    this.showChargeOverrideModal = false;
    this.safeDetectChanges();
  }

  resetChargeOverride() {
    if (this.overrideModalType === 'SERVICE') {
      this.isServiceChargeOverridden = false;
      this.overriddenServiceCharge = 0;
      this.serviceChargeNote = '';
    } else {
      this.isDeliveryChargeOverridden = false;
      this.overriddenDeliveryCharge = 0;
      this.deliveryChargeNote = '';
    }
    this.showChargeOverrideModal = false;
    this.safeDetectChanges();
  }

  closeChargeOverrideModal() {
    this.showChargeOverrideModal = false;
    this.safeDetectChanges();
  }

  openAddChargeModal() {
    this.modalAddChargeAmount = this.addChargeAmount || 0;
    this.modalAddChargeNote = this.addChargeNote || '';
    this.showAddChargeModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const el = document.getElementById('posAddChargeAmountInput') as HTMLInputElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 150);
  }

  applyAddCharge() {
    const amt = parseFloat(this.modalAddChargeAmount as any) || 0;
    this.addChargeAmount = amt > 0 ? amt : 0;
    this.addChargeNote = (this.modalAddChargeNote || '').trim();
    this.showAddChargeModal = false;
    this.safeDetectChanges();
  }

  resetAddCharge() {
    this.addChargeAmount = 0;
    this.addChargeNote = '';
    this.modalAddChargeAmount = 0;
    this.modalAddChargeNote = '';
    this.showAddChargeModal = false;
    this.safeDetectChanges();
  }

  closeAddChargeModal() {
    this.showAddChargeModal = false;
    this.safeDetectChanges();
  }

  get netTotal(): number {
    return calcNetTotal(this.rawTotal, this.roundOffModeSetting);
  }

  get roundOff(): number {
    return calcRoundOff(this.netTotal, this.rawTotal, this.roundOffModeSetting);
  }

  get grandTotal(): number {
    return this.netTotal;
  }

  get receiptServiceCharge(): number {
    return this.serviceChargeAmount;
  }

  get receiptGrandTotal(): number {
    return calcReceiptGrandTotal(this.subTotal, this.gstAmount, this.receiptServiceCharge, this.effectiveDiscountAmount);
  }

  get receiptCashPaid(): number {
    return calcReceiptCashPaid(this.receiptGrandTotal);
  }

  get receiptChangeDue(): number {
    return calcReceiptChangeDue(this.receiptCashPaid, this.receiptGrandTotal);
  }

  get totalItems(): number {
    return calcTotalItems(this.cart);
  }

  get totalCartCount(): number {
    return this.cart.length;
  }

  get totalCartQty(): number {
    return this.cart.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  }

  get isKotDisabled(): boolean {
    return this.cart.length === 0;
  }

  onKotClick() {
    this.openOrderListPanel();
  }



  // TODO: Implement actual backend/state logic for these quick action buttons
  onRecentBillsClick() { console.log('Recent Bills clicked'); }
  onComplementaryBillClick() { console.log('Complementary Bill clicked'); }
  // â”€â”€ KOT Save & Action Methods â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  savingKot = false;

  /**
   * Maps UI order type display values to API enum format.
   * UI: 'Dine In' | 'Take Away' | 'Delivery'
   * API: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'
   */
  private toKotOrderType(type: string): string {
    const map: Record<string, string> = {
      'Dine In': 'DINE_IN',
      'Take Away': 'TAKEAWAY',
      'Delivery': 'DELIVERY'
    };
    return map[type] || type;
  }

  private fromKotOrderType(type: any): 'Dine In' | 'Take Away' | 'Delivery' {
    if (!type) return 'Dine In';
    const map: Record<string, 'Dine In' | 'Take Away' | 'Delivery'> = {
      'DINE_IN': 'Dine In',
      'TAKEAWAY': 'Take Away',
      'TAKE_AWAY': 'Take Away',
      'DELIVERY': 'Delivery',
      'DIRECT_BILL': 'Take Away',
      'DIRECTBILL': 'Take Away',
      'DIRECT BILL': 'Take Away',
      'DINE IN': 'Dine In',
      'TAKE AWAY': 'Take Away',
      'Dine In': 'Dine In',
      'Take Away': 'Take Away',
      'Delivery': 'Delivery',
      'Direct Bill': 'Take Away'
    };
    const strType = String(type).trim();
    const upper = strType.toUpperCase();
    return map[upper] || map[strType] || 'Dine In';
  }

  /**
   * Safely extracts the real database KOT_No / Bill_No / sequence from API responses.
   * Handles raw objects, JSON strings, doubly-encoded strings, numeric IDs, and casing variations.
   * Strict invariant: NEVER returns random timestamp strings (KOT-\d{7,} or 8+ digit numbers).
   */
  private resolveKotNoFromResponse(res: any, fallbackKotNo?: string): string {
    let parsed: any = res;
    let unwrapDepth = 0;
    while (typeof parsed === 'string' && unwrapDepth < 4) {
      try {
        const next = JSON.parse(parsed);
        if (next && (typeof next === 'object' || typeof next === 'string')) {
          parsed = next;
          unwrapDepth++;
        } else {
          break;
        }
      } catch (_) {
        break;
      }
    }

    const checkCandidate = (val: any): string => {
      if (val === undefined || val === null) return '';
      const s = String(val).trim();
      if (!s) return '';
      if (/^KOT-\d{7,}$/i.test(s) || /^\d{8,}$/.test(s)) return '';
      return s;
    };

    const checkKeys = (obj: any): string => {
      if (!obj || typeof obj !== 'object') return '';
      const candidateKeys = [
        'kot_no', 'KOT_No', 'kotNo', 'Kot_No', 'KOT_NO'
      ];
      for (const k of candidateKeys) {
        if (obj[k] !== undefined && obj[k] !== null) {
          const clean = checkCandidate(obj[k]);
          if (clean) return clean;
        }
      }
      return '';
    };

    if (parsed) {
      const direct = checkKeys(parsed);
      if (direct) return direct;

      if (parsed.data) {
        if (Array.isArray(parsed.data) && parsed.data.length > 0) {
          const arrVal = checkKeys(parsed.data[0]);
          if (arrVal) return arrVal;
        } else if (typeof parsed.data === 'object') {
          const objVal = checkKeys(parsed.data);
          if (objVal) return objVal;
        }
      }
    }

    const kotId = parsed?.kot_id || parsed?.KOT_Id || parsed?.data?.KOT_Id || (Array.isArray(parsed?.data) ? parsed?.data?.[0]?.KOT_Id : null) || this.currentKotId;
    if (kotId && Array.isArray(this.rawKotRecords)) {
      const dbMatch = this.rawKotRecords.find((k: any) => Number(k.KOT_Id) === Number(kotId) || Number(k.id) === Number(kotId));
      if (dbMatch && dbMatch.KOT_No) {
        const clean = checkCandidate(dbMatch.KOT_No);
        if (clean) return clean;
      }
    }

    if (fallbackKotNo) {
      const clean = checkCandidate(fallbackKotNo);
      if (clean) return clean;
    }

    return '';
  }

  /**
   * Dynamically extracts the numeric token sequence (e.g. 51 from KOT_B00001_20261127_000051 or Vi/51/26-27).
   */
  private extractTokenNumberFromSource(source: any): number {
    if (!source) return 0;
    const strVal = this.resolveKotNoFromResponse(source);
    if (strVal) {
      const formatted = formatKotToken(strVal);
      const num = parseInt(formatted, 10);
      if (!isNaN(num) && num > 0) return num;
    }
    return 0;
  }

  /**
   * Builds the KOT payload matching /api/kot/SaveKOT schema and POSTs it.
   * Captures the returned KOT_Id into currentKotId for subsequent API calls.
   */
  saveKOT(onComplete?: () => void) {
    if (this.cart.length === 0) return;
    const custSnapshot = this.captureClassicPanelCustomerSnapshot();

    // Generate a KOT number (timestamp-based; backend may override)
    const kotNo = KOT_NO_PREFIX + Date.now().toString().slice(-8);

    // Resolve Mobile_No from selected customer
    const customerPhone = this.selectedCustomerCode
      ? (this.customers.find(c => c.Customer_Code === this.selectedCustomerCode)?.Phone_No || this.kotCustomerMobile || '')
      : this.kotCustomerMobile || '';

    // Use buildKotPayload() helper â€” replaces the duplicate payload also in saveKOTForKotPrintFlow()
    const kotPayload = this.buildKotPayload(kotNo, customerPhone);

    this.savingKot = true;
    this.safeDetectChanges();

    this.posService.saveKOT(kotPayload).subscribe({
      next: (res: any) => {
        let parsed: any = res;
        if (typeof res === 'string') {
          try { parsed = JSON.parse(res); } catch (_) { }
        }
        if (parsed?.status === false) {
          this.savingKot = false;
          console.error('KOT save rejected by server:', parsed);
          this.showToast(parsed?.message || 'Failed to save KOT', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }
        this.savingKot = false;
        // Capture the KOT_Id returned by the API
        this.currentKotId = parsed?.kot_id || parsed?.data?.KOT_Id || parsed?.KOT_Id || null;
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        console.log('KOT saved. KOT_Id:', this.currentKotId, 'Response:', parsed);

        // Update Floor_Seat_Status batch for the selected seats (Disjoint Sub-Bill Grouping & Merged Tables)
        this.syncSelectedSeatsStatus(this.currentKotId);
        const saveMsg = this.isBakery
          ? (this.selectedTableName ? `Order placed on Table ${this.selectedTableName} successfully!` : 'Order placed successfully!')
          : 'KOT saved successfully!';
        this.showToast(saveMsg, TOAST_DURATION_DEFAULT, 'info');

        // Store sent items for KDS Testing Modal
        this.kdsSentItems = this.cart.map(item => {
          const kt = Array.isArray(this.kitchens) ? this.kitchens.find((k: any) => k.Kitchen_Code === item.Kitchen_Code) : null;
          return {
            Product_Name: item.Product_Name,
            Variant_Name: item.Variant_Name,
            Kitchen_Code: item.Kitchen_Code || DEFAULT_KITCHEN_CODE,
            Kitchen_Name: kt ? kt.Kitchen_Name : (item.Kitchen_Code || 'General Kitchen'),
            Note: item.note || ''
          };
        });
        this.showKdsTestModal = false;

        // Reload KOT records so the tables and list panels are up to date!
        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;

        // Trigger kitchen prints!
        const savedKotNo = this.resolveKotNoFromResponse(parsed, kotNo);
        const itemsToPrint = this.cart.filter(item => !item.isExisting).map(i => ({ ...i }));
        this.printKitchenKOTReceipts(savedKotNo, false, itemsToPrint);

        // Clear cart and KOT session on successful initial save
        this.newOrder();
        if (onComplete) onComplete();
      },
      error: (err: any) => {
        this.savingKot = false;
        console.error('KOT save failed:', err);
        this.showToast('KOT save failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
        if (onComplete) onComplete();
      }
    });
  }

  // â”€â”€ KOT Details Modal Actions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  get filteredKotCustomers(): any[] {
    const q = (this.kotCustomerSearch || '').trim();
    if (!q) return [];
    return this.filterCustomersByPrefixLocal(this.customers, q);
  }

  selectKotCustomer(customer: any) {
    this.selectedKotCustomerCode = customer.Customer_Code;
    this.selectedKotCustomerName = customer.Customer_Name;
    this.kotCustomerMobile = customer.Phone_No;
    this.kotCustomerSearch = customer.Customer_Name;
    this.showKotCustomerDropdown = false;
    this.safeDetectChanges();
  }

  clearKotCustomer() {
    this.selectedKotCustomerCode = '';
    this.selectedKotCustomerName = '';
    this.kotCustomerMobile = '';
    this.kotCustomerSearch = '';
    this.showKotCustomerDropdown = false;
    this.safeDetectChanges();
  }

  /**
   * Validates guest count and optionally auto-creates a new customer, then saves the KOT.
   *
   * FLOW:
   *  1. Validates kotGuestCount > 0.
   *  2. For Dine In: checks table seat capacity vs other active KOTs on same table.
   *  3. If name + phone provided and customer doesn't exist â†’ auto-creates via API.
   *  4. If customer exists (by phone) â†’ reuses their profile.
   *  5. Calls proceedAfterDetails() â†’ opens table panel (if no table yet) OR calls saveKOT().
   */
  submitKotDetails() {
    if (!this.kotGuestCount || this.kotGuestCount <= 0) {
      this.showToast('Guest count is required', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }

    // Validate Guest Count against Table Capacity
    if (this.orderType === ORDER_TYPE_DINE_IN && this.selectedTableCode) {
      const table = this.floorTables.find(t => t.Table_Code === this.selectedTableCode);
      if (table) {
        const capacity = parseInt(table.Chair, 10) || 4;
        // Sum guest count of other active KOTs on this table (excluding our current session if editing)
        let occupiedByOthers = 0;
        this.rawKotRecords.forEach((k: any) => {
          if (k.Table_Code === table.Table_Code &&
            k.Is_Active === KOT_STATUS_ACTIVE &&
            k.KOT_Id !== this.currentKotId &&
            k.Order_Status !== ORDER_STATUS.CHECKOUT &&
            k.Order_Status !== ORDER_STATUS.BILLED &&
            k.Order_Status !== ORDER_STATUS.COMPLETED &&
            k.Order_Status !== ORDER_STATUS.CANCELLED &&
            k.Order_Status !== ORDER_STATUS.CANCEL) {
            occupiedByOthers += parseInt(k.Guest_Count || k.GuestCount, 10) || 0;
          }
        });

        const availableSeats = Math.max(0, capacity - occupiedByOthers);
        if (this.kotGuestCount > availableSeats) {
          this.openSweetAlert({
            title: 'Validation Error',
            text: availableSeats > 0
              ? `Only ${availableSeats} seat${availableSeats !== 1 ? 's' : ''} available`
              : 'No seats available',
            icon: 'warning',
            confirmText: 'Okay',
            cancelText: '',
            onConfirm: () => { }
          });
          return;
        }
      }
    }

    const name = this.kotCustomerSearch.trim();
    const phone = this.kotCustomerMobile.trim();

    const proceedAfterDetails = () => {
      console.log('proceedAfterDetails called. selectedTableCode:', this.selectedTableCode);
      this.showKotDetailsModal = false;
      this.savingKot = false;
      this.safeDetectChanges();
      if (!this.selectedTableCode) {
        console.log('proceedAfterDetails: Opening table selection panel');
        this.openSelectTablePanel();
        this.showToast('Please select a table to complete order', TOAST_DURATION_DEFAULT, 'info');
      } else {
        console.log('proceedAfterDetails: table already selected, calling saveKOT()');
        this.saveKOT();
      }
    };

    // Check if customer with same phone number already exists
    let existingCust: any = null;
    if (phone) {
      existingCust = this.customers.find(c => c.Phone_No === phone);
    }

    if (name && phone && !this.selectedKotCustomerCode && !existingCust) {
      // Create new customer only if phone doesn't exist
      const now = new Date().toISOString();
      const payload = {
        Customer_Name: name.toUpperCase(),
        Phone_No: phone,
        Is_Active: KOT_STATUS_ACTIVE,
        Created_By: API_CREATED_BY,
        Created_On: now,
        Updated_By: API_CREATED_BY,
        Updated_On: now
      };

      this.savingKot = true;
      this.showKotDetailsModal = false;
      this.safeDetectChanges();

      this.customerService.createCustomer(payload).subscribe({
        next: (res: any) => {
          const createdCode = res?.data?.Customer_Code || res?.Customer_Code || ('CUST_' + Date.now());
          const newCust = {
            Customer_Code: createdCode,
            Customer_Name: payload.Customer_Name,
            Phone_No: payload.Phone_No,
            Is_Active: 'A'
          };
          this.customers.unshift(newCust);
          this.selectedCustomerCode = createdCode;
          this.selectedCustomerName = payload.Customer_Name;
          this.customerSearch = payload.Customer_Name;
          proceedAfterDetails();
        },
        error: (err: any) => {
          console.error('Customer auto-create error:', err);
          this.selectedCustomerCode = '';
          this.selectedCustomerName = name;
          proceedAfterDetails();
        }
      });
    } else {
      // Reuse existing customer (from dropdown selection or matching phone number) or bind temp name
      if (this.selectedKotCustomerCode) {
        this.selectedCustomerCode = this.selectedKotCustomerCode;
        this.selectedCustomerName = this.selectedKotCustomerName;
        this.customerSearch = this.selectedKotCustomerName;
      } else if (existingCust) {
        console.log('Customer with same phone number already exists. Re-using profile:', existingCust.Customer_Code);
        this.selectedCustomerCode = existingCust.Customer_Code;
        this.selectedCustomerName = existingCust.Customer_Name;
        this.customerSearch = existingCust.Customer_Name;
      } else if (name) {
        this.selectedCustomerCode = '';
        this.selectedCustomerName = name;
        this.customerSearch = name;
      } else {
        this.selectedCustomerCode = '';
        this.selectedCustomerName = '';
        this.customerSearch = '';
      }
      proceedAfterDetails();
    }
  }

  /**
   * "Save KOT" button click handler.
   *
   * FLOW:
   *  A. Dine In, no table yet â†’ open KOT details modal (guest count, customer).
   *     Sets isAutoSavingKotAfterTableSelect = true so table click auto-saves.
   *  B. Dine In, table selected, no existing KOT â†’ open KOT details modal.
   *  C. Existing KOT (currentKotId set) â†’ call ReorderKOT to add new items.
   *  D. Take Away / Delivery â†’ save directly without table.
   */
  onSaveKotClick() {
    if (!this.ensureActiveShiftOrBlock()) return;
    if (this.cart.length === 0) return;
    if (!this.validateClassicCustomerPanelBeforeTransaction()) return;
    // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
    if (this.gstHasError) {
      const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
      this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
      return;
    }
    console.log('onSaveKotClick: selectedTableCode is', this.selectedTableCode, 'currentKotId is', this.currentKotId);

    if (this.selectedSeats && this.selectedSeats.length > 0) {
      this.kotGuestCount = this.selectedSeats.length;
    } else if (!this.kotGuestCount || this.kotGuestCount <= 0) {
      this.kotGuestCount = 1;
    }

    if (this.isDineInWithTables && !this.selectedTableCode) {
      console.log('onSaveKotClick: Dine In with no table -> opening table selection panel');
      this.isAutoSavingKotAfterTableSelect = true; // Auto-save once table is clicked
      this.openSelectTablePanel();
      this.showToast('Please select a table to complete order', TOAST_DURATION_DEFAULT, 'info');
      return;
    }

    if (this.currentKotId) {
      // Existing KOT — add more items via ReorderKOT directly
      this.reorderKOTItems();
    } else {
      if (this.orderType === ORDER_TYPE_DINE_IN) {
        this.isAutoSavingKotAfterTableSelect = false;
        this.saveKOT();
      } else if (this.orderType === 'Delivery') {
        this.saveDeliveryWaitingOrder();
      } else if (this.orderType === 'Take Away') {
        // Switch to takeaway payment mode
        this.isTakeAwayPayFirstFlow = true;
        this.isCheckoutMode = false;
        this.isPrintReceiptAfterSave = true;
        this.showPaymentOptions = false;
        this.onPayClick();
        this.safeDetectChanges();
      } else {
        this.saveKOT();
      }
    }
  }

  openKotDetailsModal(): void {
    this.kotGuestCount = null;
    this.clearKotCustomer();
    this.showKotDetailsModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const el = document.getElementById('kotGuestCountInput');
      if (el) {
        el.focus();
      }
    }, 150);
  }

  onGuestCountEnter(event: any): void {
    if (event) event.preventDefault();
    const el = document.getElementById('kotCustomerNameInput');
    if (el) {
      el.focus();
    }
  }

  onCustomerNameEnter(event: any): void {
    if (event) event.preventDefault();
    this.showKotCustomerDropdown = false;
    const el = document.getElementById('kotCustomerPhoneInput');
    if (el) {
      el.focus();
    }
  }

  onCustomerPhoneEnter(event: any): void {
    if (event) event.preventDefault();
    if (this.kotGuestCount && this.kotGuestCount > 0) {
      this.submitKotDetails();
    }
  }

  /**
   * Builds ReorderKOT payload exactly matching Swagger schema and calls API.
   * ReorderKOT adds NEW items to an EXISTING KOT (same table/session).
   * Schema: { KOT_Id, KOT_No, Updated_By, Items: [{ ...same as SaveKOT items... }] }
   */
  private reorderKOTItems(onComplete?: () => void) {
    // Only send items that are NOT already saved (isExisting !== true)
    const newItems = this.cart.filter(item => !item.isExisting);
    if (newItems.length === 0) {
      this.showToast('No new items to add to KOT', 1500, 'warning');
      return;
    }

    const custSnapshot = this.captureClassicPanelCustomerSnapshot();

    this.savingKot = true;
    this.safeDetectChanges();

    const reorderPayload = {
      KOT_Id: this.currentKotId,
      KOT_No: '',           // backend resolves by KOT_Id
      Updated_By: API_CREATED_BY,
      Chair_Names: this.getFormattedChairNames(),
      Sub_Bill_Group: this.selectedSubBillGroup || 'A',
      Items: newItems.map(item => ({
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Category_Code: item.Category_Code || '',
        Variant_Code: item.Variant_Code || '',
        Variant_Name: item.Variant_Name || '',
        Kitchen_Code: item.Kitchen_Code || '',
        Cooking_Code: '',            // extra field from ReorderKOT schema
        Cooking_Notes: item.note || '',
        Qty: item.qty,
        Rate: item.Selling_Price,
        Amount: parseFloat((item.Selling_Price * item.qty).toFixed(2)),
        Sub_Bill_Group: (item as any).Sub_Bill_Group || this.selectedSubBillGroup || 'A'
      }))
    };

    this.posService.reorderKOT(reorderPayload).subscribe({
      next: (res: any) => {
        let parsed: any = res;
        if (typeof res === 'string') {
          try { parsed = JSON.parse(res); } catch (_) { }
        }
        if (parsed?.status === false) {
          this.savingKot = false;
          console.error('KOT save rejected by server:', parsed);
          this.showToast(parsed?.message || 'Failed to save KOT', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }
        this.savingKot = false;
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        this.safeDetectChanges();
        console.log('ReorderKOT success:', parsed);
        const reorderMsg = this.isBakery
          ? (this.selectedTableName ? `Items added to Table ${this.selectedTableName} successfully!` : 'Items added successfully!')
          : 'Items added to existing KOT!';
        this.showToast(reorderMsg, TOAST_DURATION_DEFAULT, 'info');

        // Trigger kitchen prints!
        const savedKotNo = this.resolveKotNoFromResponse(parsed)
          || (this.currentKotId ? this.rawKotRecords.find((k: any) => Number(k.KOT_Id) === Number(this.currentKotId))?.KOT_No : '') || '';
        const itemsToPrint = this.cart.filter(item => !item.isExisting).map(i => ({ ...i }));
        this.printKitchenKOTReceipts(savedKotNo, true, itemsToPrint);

        // Clear cart and KOT session on successful reorder save
        this.newOrder();
        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.safeDetectChanges();
        if (onComplete) onComplete();
      },
      error: (err: any) => {
        this.savingKot = false;
        console.error('ReorderKOT failed:', err);
        this.showToast('Reorder KOT failed – check console', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
        if (onComplete) onComplete();
      }
    });
  }

  saveKOTForKotPrintFlow(onSuccess?: () => void) {
    if (this.cart.length === 0) return;

    const kotNo = KOT_NO_PREFIX + Date.now().toString().slice(-8);

    const custSnapshot = this.captureClassicPanelCustomerSnapshot();
    const customerPhone = this.selectedCustomerCode
      ? (this.customers.find(c => c.Customer_Code === this.selectedCustomerCode)?.Phone_No || this.kotCustomerMobile || '')
      : this.kotCustomerMobile || '';

    // Use buildKotPayload() helper â€” same payload structure, DRY
    const kotPayload = this.buildKotPayload(kotNo, customerPhone);

    this.savingKot = true;
    this.safeDetectChanges();

    this.posService.saveKOT(kotPayload).subscribe({
      next: (res: any) => {
        let parsed: any = res;
        if (typeof res === 'string') {
          try { parsed = JSON.parse(res); } catch (_) { }
        }
        if (parsed?.status === false) {
          this.savingKot = false;
          console.error('KOT save rejected by server:', parsed);
          this.showToast(parsed?.message || 'Failed to save KOT', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }
        this.savingKot = false;
        this.currentKotId = parsed?.kot_id || parsed?.data?.KOT_Id || parsed?.KOT_Id || null;
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        console.log('KOT saved in flow. KOT_Id:', this.currentKotId);

        // Update Floor_Seat_Status batch for the selected seats (Disjoint Sub-Bill Grouping & Merged Tables)
        this.syncSelectedSeatsStatus(this.currentKotId);

        // Trigger kitchen prints!
        const savedKotNo = this.resolveKotNoFromResponse(parsed, kotNo);
        const itemsToPrint = this.cart.filter(item => !item.isExisting).map(i => ({ ...i }));
        this.printKitchenKOTReceipts(savedKotNo, false, itemsToPrint);

        // Enrich items in cart as existing (read-only lock)
        this.cart.forEach(item => item.isExisting = true);

        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.safeDetectChanges();

        if (onSuccess && this.currentKotId) {
          // Transition KOT to CHECKOUT status so payment doesn't fail!
          this.posService.checkoutKOT(this.currentKotId).subscribe({
            next: (checkoutRes: any) => {
              console.log('KOT in flow silently transitioned to CHECKOUT status:', checkoutRes);
              onSuccess();
            },
            error: (err: any) => {
              console.error('Silent KOT checkout status update failed in flow:', err);
              this.showToast('Billing preparation failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
              this.safeDetectChanges();
            }
          });
        } else {
          if (onSuccess) onSuccess();
        }
      },
      error: (err: any) => {
        this.savingKot = false;
        console.error('KOT save failed in flow:', err);
        this.showToast('KOT save failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  // onKotPrintClick() {
  //   if (this.cart.length === 0) {
  //     this.showToast('Please add items to cart first', 2000, 'warning');
  //     return;
  //   }
  //   if (this.currentKotId) {
  //     this.showToast('Takeaway button is not available for reorders or reopened orders', 2000, 'warning');
  //     return;
  //   }
  //   // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
  //   if (this.gstHasError) {
  //     const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
  //     this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
  //     return;
  //   }

  //   // Automatically set order type to Take Away
  //   this.orderType = 'Take Away';
  //   // Recalculate cart prices for Takeaway channel
  //   this.recalculateCartPricesForOrderType();

  //   // Switch directly to Checkout / In-Cart Payment Mode with items enabled!
  //   this.isTakeAwayPayFirstFlow = true;
  //   this.isCheckoutMode = false;
  //   this.isPrintReceiptAfterSave = true;
  //   this.showPaymentOptions = false;
  //   this.onPayClick();
  // }


  // onKotPrintClick() {
  //   if (this.cart.length === 0) {
  //     this.showToast('Please add items to cart first', 2000, 'warning');
  //     return;
  //   }
  //   if (this.currentKotId) {
  //     this.showToast('Takeaway button is not available for reorders or reopened orders', 2000, 'warning');
  //     return;
  //   }
  //   // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
  //   if (this.gstHasError) {
  //     const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
  //     this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
  //     return;
  //   }

  //   // Order type maaritha mattum price recalc (rate edit pannina item-a touch panna koodaadhu)
  //   if (this.orderType !== 'Take Away') {
  //     this.orderType = 'Take Away';
  //     this.recalculateCartPricesForOrderType();
  //   }

  //   // Switch directly to Checkout / In-Cart Payment Mode with items enabled!
  //   this.isTakeAwayPayFirstFlow = true;
  //   this.isCheckoutMode = false;
  //   this.isPrintReceiptAfterSave = true;
  //   this.showPaymentOptions = false;
  //   this.onPayClick();
  // }

  onKotPrintClick() {
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart first', 2000, 'warning');
      return;
    }
    if (this.currentKotId) {
      this.showToast('Takeaway button is not available for reorders or reopened orders', 2000, 'warning');
      return;
    }
    // ── GST ERROR GUARD ─
    if (this.gstHasError) {
      const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
      this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
      return;
    }
    // ── ZERO RATE GUARD ─
    if (this.blockIfZeroRateItems()) return;

    if (this.orderType !== 'Take Away') {
      this.orderType = 'Take Away';
      this.recalculateCartPricesForOrderType();
    }

    this.isTakeAwayPayFirstFlow = true;
    this.isCheckoutMode = false;
    this.isPrintReceiptAfterSave = true;
    this.showPaymentOptions = false;
    this.onPayClick();
  }

  /** X / Close: popup mattum moodum. Shift open aagaadhu, products kaataadhu (header Counter click panni thirumba start pannalaam) */
  closeStartShiftModal(): void {
    this.isOpenShiftModalOpen = false;
    this.safeDetectChanges();
  }

  /** Open Shift popup-la "Change counter" -> counter picker */
  changeCounterFromOpenShift(): void {
    this.isOpenShiftModalOpen = false;
    this.isCounterSelectionModalOpen = true;
    this.safeDetectChanges();
  }

  // onDirectBillClick() {
  //   if (!this.ensureActiveShiftOrBlock()) return;
  //   if (this.cart.length === 0) return;
  //   // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
  //   if (this.gstHasError) {
  //     const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
  //     this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
  //     return;
  //   }

  //   // Automatically set order type to Take Away (as KOT is not needed for dine-in tables)
  //   this.orderType = 'Take Away';
  //   // Recalculate cart prices for Takeaway channel
  //   this.recalculateCartPricesForOrderType();

  //   // Mark that we are doing a Direct Bill (no kitchen printing)
  //   this.isDirectBillFlow = true;
  //   this.autoPrintForDirectBill = true;
  //   this.isPrintReceiptAfterSave = true;

  //   // Instant direct billing (Zero UI lag, immediate receipt + token printing via DualPrintEngine)
  //   this.processDirectBillInstantFlow('Cash');
  // }


  // onDirectBillClick() {
  //   if (!this.ensureActiveShiftOrBlock()) return;
  //   if (this.cart.length === 0) return;
  //   // ── GST ERROR GUARD — Permanent block if any taxable item has unresolvable GST ─
  //   if (this.gstHasError) {
  //     const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
  //     this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
  //     return;
  //   }

  //   // Order type maaritha mattum price recalc
  //   if (this.orderType !== 'Take Away') {
  //     this.orderType = 'Take Away';
  //     this.recalculateCartPricesForOrderType();
  //   }

  //   // Mark that we are doing a Direct Bill (no kitchen printing)
  //   this.isDirectBillFlow = true;
  //   this.autoPrintForDirectBill = true;
  //   this.isPrintReceiptAfterSave = true;

  //   // Instant direct billing (Zero UI lag, immediate receipt + token printing via DualPrintEngine)
  //   this.processDirectBillInstantFlow('Cash');
  // }

  onDirectBillClick() {
    if (!this.ensureActiveShiftOrBlock()) return;
    if (this.cart.length === 0) return;
    // ── GST ERROR GUARD ─
    if (this.gstHasError) {
      const errNames = this.gstErrorItems.map(i => i.Product_Name).join(', ');
      this.showToast(`⚠️ GST not found for: ${errNames}. Fix GST Master and reload.`, 5000, 'warning');
      return;
    }
    // ── ZERO RATE GUARD ─
    if (this.blockIfZeroRateItems()) return;

    if (this.orderType !== 'Take Away') {
      this.orderType = 'Take Away';
      this.recalculateCartPricesForOrderType();
    }

    this.isDirectBillFlow = true;
    this.autoPrintForDirectBill = true;
    this.isPrintReceiptAfterSave = true;

    this.processDirectBillInstantFlow('Cash');
  }


  saveKOTSilentlyForDirectBill(onSuccess?: () => void) {
    if (this.cart.length === 0) return;

    const kotNo = KOT_NO_PREFIX + Date.now().toString().slice(-8);

    const customerPhone = this.selectedCustomerCode
      ? (this.customers.find(c => c.Customer_Code === this.selectedCustomerCode)?.Phone_No || '')
      : this.kotCustomerMobile || '';

    // Use buildKotPayload() helper — same payload structure
    const custSnapshot = this.captureClassicPanelCustomerSnapshot();
    const kotPayload = this.buildKotPayload(kotNo, customerPhone);

    this.savingKot = true;
    this.safeDetectChanges();

    this.posService.saveKOT(kotPayload).subscribe({
      next: (res: any) => {
        this.savingKot = false;
        const kotId = res?.kot_id || res?.data?.KOT_Id || res?.KOT_Id || null;
        this.currentKotId = kotId;
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        console.log('KOT saved silently for Direct Bill. KOT_Id:', this.currentKotId);

        // Enrich items in cart as existing (read-only lock)
        this.cart.forEach(item => item.isExisting = true);

        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.safeDetectChanges();

        if (kotId) {
          // Transition KOT to CHECKOUT status first so SP_SAVE_BILL_FROM_KOT doesn't fail!
          this.posService.checkoutKOT(kotId).subscribe({
            next: (checkoutRes: any) => {
              console.log('KOT silently transitioned to CHECKOUT status:', checkoutRes);
              if (onSuccess) onSuccess();
            },
            error: (err: any) => {
              console.error('Silent KOT checkout status update failed:', err);
              this.showToast('Billing preparation failed – check console', TOAST_DURATION_WARNING, 'warning');
              this.safeDetectChanges();
            }
          });
        } else {
          if (onSuccess) onSuccess();
        }
      },
      error: (err: any) => {
        this.savingKot = false;
        console.error('Silent KOT save failed:', err);
        this.showToast('Billing initialization failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  saveKOTForTakeAwayPayFirst(onSuccess?: () => void) {
    if (this.cart.length === 0) return;

    const kotNo = KOT_NO_PREFIX + Date.now().toString().slice(-8);

    const customerPhone = this.selectedCustomerCode
      ? (this.customers.find(c => c.Customer_Code === this.selectedCustomerCode)?.Phone_No || '')
      : this.kotCustomerMobile || '';

    const custSnapshot = this.captureClassicPanelCustomerSnapshot();
    const kotPayload = this.buildKotPayload(kotNo, customerPhone);

    this.savingKot = true;
    this.safeDetectChanges();

    this.posService.saveKOT(kotPayload).subscribe({
      next: (res: any) => {
        this.savingKot = false;
        let parsed = res;
        if (typeof res === 'string') {
          try { parsed = JSON.parse(res); } catch { }
        }
        const kotId = parsed?.kot_id || parsed?.data?.KOT_Id || parsed?.KOT_Id || null;
        this.currentKotId = kotId;
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        this.takeAwaySavedKotNo = this.resolveKotNoFromResponse(parsed, kotNo);
        console.log('KOT saved for Takeaway Pay-First. KOT_Id:', this.currentKotId, 'KOT_No:', this.takeAwaySavedKotNo);

        // Enrich items in cart as existing (read-only lock)
        this.cart.forEach(item => item.isExisting = true);

        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.safeDetectChanges();

        if (kotId) {
          // Transition KOT to CHECKOUT status first so SP_SAVE_BILL_FROM_KOT doesn't fail!
          this.posService.checkoutKOT(kotId).subscribe({
            next: (checkoutRes: any) => {
              console.log('KOT transitioned to CHECKOUT status for Pay-First:', checkoutRes);
              if (onSuccess) onSuccess();
            },
            error: (err: any) => {
              console.error('KOT checkout status update failed for Pay-First:', err);
              this.showToast('Billing preparation failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
              this.safeDetectChanges();
            }
          });
        } else {
          if (onSuccess) onSuccess();
        }
      },
      error: (err: any) => {
        this.savingKot = false;
        console.error('KOT save failed for Pay-First:', err);
        this.showToast('Billing initialization failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  // â”€â”€ KOT Checkout (Pay Bill) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  checkoutKOT(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) {
      console.warn('No KOT_Id on order â€” cannot checkout');
      this.showToast('No KOT ID found for this order', 1500, 'warning');
      return;
    }
    this.posService.checkoutKOT(kotId).subscribe({
      next: (res: any) => {
        console.log('KOT checked out:', res);
        order.Status = 'CHECKOUT';
        this.showToast('KOT checked out for billing', 1500, 'info');
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('CheckoutKOT failed:', err);
        this.showToast('Checkout failed â€“ check console', 2000, 'warning');
      }
    });
  }


  // â”€â”€ KOT Complete (Kitchen done) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  completeKOT(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) {
      this.showToast('No KOT ID found for this order', 1500, 'warning');
      return;
    }
    this.posService.completeKOT(kotId).subscribe({
      next: (res: any) => {
        console.log('KOT completed:', res);
        order.Status = 'COMPLETED';
        this.showToast('KOT marked as completed', 1500, 'info');
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('CompleteKOT failed:', err);
        this.showToast('Complete failed â€“ check console', 2000, 'warning');
      }
    });
  }

  // â”€â”€ KOT Cancel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  cancelKOT(order: any) {
    if (!order) return;
    const kotId = order.KOT_Id || (order as any).kot_id || (order as any).id;
    if (!kotId) {
      if (order.Order_No) {
        this.placedOrders = this.placedOrders.filter(o => o.Order_No !== order.Order_No);
      }
      this.safeDetectChanges();
      return;
    }
    this.openSweetAlert({
      title: 'Cancel Bill?',
      text: 'This entire bill / KOT will be cancelled and cannot be undone.',
      icon: 'danger',
      confirmText: 'Yes, Cancel Bill',
      cancelText: 'Go Back',
      onConfirm: () => {
        this.posService.cancelKOT(kotId).subscribe({
          next: (res: any) => {
            console.log('Bill/KOT cancelled successfully:', res);
            // Trigger physical Cancel Bill print for the kitchen
            this.printKitchenCancelKOTReceipts(order);

            this.placedOrders = this.placedOrders.filter(o => o.Order_No !== order.Order_No && (o as any).KOT_Id !== kotId);
            this.showToast('Bill cancelled successfully', TOAST_DURATION_DEFAULT, 'info');
            if (this.currentKotId === kotId) {
              this.newOrder();
            }
            const cancelBranch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
            this.tableOpsService.freeSeats({
              Branch_Code: cancelBranch,
              Table_Code: order.Table_Code || this.selectedTableCode || '',
              KOT_Id: Number(kotId)
            }).subscribe({
              next: () => this.loadSeatStatuses(),
              error: (e) => console.error('Error freeing seats on KOT cancel:', e)
            });
            this.loadKOTList(); // Sync lists and tables
            this.reloadKotList();
            this.refreshDeliveryPendingCount();
            this.deliveryQueueRefreshTick++;
            this.safeDetectChanges();
          },
          error: (err: any) => {
            console.error('CancelKOT failed:', err);
            this.showToast('Cancel failed – check console', TOAST_DURATION_WARNING, 'warning');
          }
        });
      }
    });
  }

  // â”€â”€ KOT Item Status Update â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  updateKOTItemStatus(order: PlacedOrder, item: PlacedOrderItem, newStatus: string) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) {
      (item as any).Status = newStatus; // local update only
      this.safeDetectChanges();
      return;
    }
    this.posService.updateItemStatus({
      KOT_Id: kotId,
      Product_Code: item.Product_Code,
      Status: newStatus
    }).subscribe({
      next: (res: any) => {
        console.log('Item status updated:', res);
        (item as any).Status = newStatus;
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('UpdateItemStatus failed:', err);
        this.showToast('Status update failed', 1500, 'warning');
      }
    });
  }

  /**
   * Loads the KOT list from the API and rebuilds occupied tables + order list panel.
   * Called on init and after any action that changes KOT status
   * (save, cancel, reopen, checkout, complete).
   */
  loadKOTList() {
    this.loadingKotList = true;
    this.safeDetectChanges();
    this.posService.getKOTList(this.selectedBranchCode || undefined).subscribe({
      next: (res: any) => {
        this.loadingKotList = false;
        this.rawKotRecords = res?.data || res || [];
        this.rebuildOccupiedTables();
        this.filterPlacedOrdersByTab();
        this.loadSeatStatuses();
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.loadingKotList = false;
        console.error('KOTList load failed:', err);
        this.safeDetectChanges();
      }
    });
  }

  /**
   * Rebuilds occupiedTableCodes from rawKotRecords.
   * A table is occupied if it has an active KOT that is NOT checked out/billed/cancelled.
   */
  rebuildOccupiedTables() {
    this.occupiedTableCodes.clear();
    this.rawKotRecords.forEach((k: any) => {
      const statusUpper = (k.Order_Status || '').toUpperCase();
      if (k.Table_Code && k.Is_Active === 'A' &&
        statusUpper !== 'BILLED' &&
        statusUpper !== 'COMPLETED' &&
        statusUpper !== 'MERGED' &&
        statusUpper !== 'CANCELLED' &&
        statusUpper !== 'CANCEL') {
        this.occupiedTableCodes.add(k.Table_Code);
      }
    });
  }

  setListTab(tab: 'KOT' | 'CHECKOUT' | 'BILLED') {
    this.selectedListTab = tab;
    this.filterPlacedOrdersByTab();
    this.safeDetectChanges();
  }

  /**
   * Filters filterPlacedOrdersByTab by the currently selected tab (KOT / CHECKOUT / BILLED).
   * Also applies the active orderType filter so each tab only shows orders of the current type.
   *
   * KOT tab   â†’ Active, not checked out, not cancelled.
   * CHECKOUT  â†’ Orders with Order_Status === 'CHECKOUT'.
   * BILLED    â†’ Completed/billed orders. Merges backend records with localBilledOrders cache.
   */
  /** Admin All Orders: indha branch-la open-aa irukkura shift id-kal (GetLockStatus). null = innum load aagala */
  openShiftIds: Set<number> | null = null;
  private openShiftIdsLoadedAt = 0;
  private openShiftIdsLoading = false;

  private refreshOpenShiftIds(force = false): void {
    if (!this.authService.isAdmin() || this.openShiftIdsLoading) return;
    if (!force && this.openShiftIds && Date.now() - this.openShiftIdsLoadedAt < 20000) return;
    const bCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    this.openShiftIdsLoading = true;
    this.tillShiftService.getBranchCountersWithStatus(bCode, '').subscribe({
      next: (res: any) => {
        this.openShiftIdsLoading = false;
        const rows = Array.isArray(res?.data) ? res.data : [];
        const ids = new Set<number>();
        rows.forEach((r: any) => { const id = Number(r?.Shift_Id) || 0; if (id > 0) ids.add(id); });
        const cur = Number(this.activeShift?.Shift_Id) || 0;
        if (cur > 0) ids.add(cur);
        const changed = !this.openShiftIds || this.openShiftIds.size !== ids.size || [...ids].some(i => !this.openShiftIds!.has(i));
        this.openShiftIds = ids;
        this.openShiftIdsLoadedAt = Date.now();
        if (changed && this.selectedListTab === 'BILLED') {
          this.filterPlacedOrdersByTab();
          this.safeDetectChanges();
        }
      },
      error: () => { this.openShiftIdsLoading = false; }
    });
  }

  filterPlacedOrdersByTab() {
    let filteredList = this.rawKotRecords;

    if (this.selectedListTab === 'KOT') {
      // Use isActiveKot() helper â€” replaces the 5-line status filter duplicate
      filteredList = this.rawKotRecords.filter(k => this.isActiveKot(k));
    } else if (this.selectedListTab === 'CHECKOUT') {
      filteredList = this.rawKotRecords.filter(k =>
        k.Order_Status === ORDER_STATUS.CHECKOUT
      );
    } else if (this.selectedListTab === 'BILLED') {
      filteredList = this.rawKotRecords.filter(k =>
        k.Order_Status === ORDER_STATUS.BILLED ||
        k.Order_Status === ORDER_STATUS.COMPLETED ||
        k.Is_Active === KOT_STATUS_DONE ||
        // cancel aana bill-um list-la "CANCELLED" badge-oda theriyanum
        (k.Bill_Id && String(k.Bill_Status || k.Order_Status || '').toUpperCase() === 'CANCELLED')
      );

      // Filter by active orderType tab dynamically ('Recent' tab = ella type-um)
      const isRecentTab = (this.orderListTypeFilter as string) === 'Recent';
      filteredList = filteredList.filter(k => isRecentTab || this.fromKotOrderType(k.Order_Type) === this.orderListTypeFilter);

      const backendBilled = filteredList.map((k: any) => {
        const waiter = k.Waiter_Name || k.Created_By || 'admin';
        const formattedTime = k.KOT_Date || k.Created_On || '';
        return {
          KOT_Id: k.KOT_Id,
          Order_No: k.KOT_No || ('KOT-' + k.KOT_Id),
          // Order list-la kaatura number: branch bill serial (App Settings format) + counter serial
          Display_No: k.Bill_No || '',
          Bill_Id: k.Bill_Id || null,
          Bill_Shift_Id: k.Bill_Shift_Id || null,
          Branch_Code: k.Branch_Code || '',
          Bill_Status: k.Bill_Status || '',
          Bill_Date: k.Bill_Date || k.KOT_Date || k.Created_On || '',
          Bill_Till_Code: k.Bill_Till_Code || '',
          Bill_Counter_Name: k.Bill_Counter_Name || '',
          Counter_Info: k.Bill_Counter_Name
            ? `${k.Bill_Counter_Name}${k.Bill_Counter_Serial_No ? ' #' + k.Bill_Counter_Serial_No : ''}`
            : '',
          Customer_Code: k.Customer_Code || '',
          Customer_Name: k.Customer_Name || 'Walk-In',
          Order_Type: ((k.Direct_Bill === 'Y' || String(k.Order_Type || '').toUpperCase() === 'DIRECT_BILL' || k.Remarks === 'Direct Bill') ? 'Direct Bill' : this.fromKotOrderType(k.Order_Type)) as 'Dine In' | 'Take Away' | 'Delivery' | 'Direct Bill',
          Table_Code: k.Table_Code || '',
          Table_Name: k.Table_Name || '',
          Floor_Name: k.Floor_Name || '',
          Employee_Info: `admin / ${waiter}`,
          Time: formattedTime,
          // Prefer Net_Amount (discount-applied, from Bill_Main join) if SP returns it,
          // otherwise fall back to Total_Amount (KOT subtotal)
          Amount: parseFloat(k.Net_Amount || k.Total_Amount) || 0,
          Status: k.Order_Status || 'ORDERED',
          Guest_Count: parseInt(k.Guest_Count || k.GuestCount, 10) || 0,
          Items: (k.Items || []).map((i: any) => ({
            Product_Code: i.Product_Code,
            Product_Name: i.Product_Name,
            Variant_Name: i.Variant_Name || '',
            Kitchen_Code: i.Kitchen_Code || '',
            Status: i.Status || 'ORDERED',
            qty: i.Qty || i.qty || 0,
            Selling_Price: parseFloat(i.Rate || i.Selling_Price) || 0,
            totalAmount: parseFloat(i.Amount || i.totalAmount) || 0,
            Sub_KOT_No: i.Sub_KOT_No !== undefined ? i.Sub_KOT_No : (i.sub_kot_no !== undefined ? i.sub_kot_no : (i.Sub_Kot_No !== undefined ? i.Sub_Kot_No : undefined))
          })),
          isExpanded: false
        };
      });

      // Filter local billed cache records by current order type
      // Server list-la already irukkura bill-ah local cache-la irundhu thirumba kaata vendaam
      const backendNos = new Set(backendBilled.map((b: any) => String(b.Display_No || '')).filter(x => !!x));
      const localFiltered = this.localBilledOrders.filter(o =>
        (isRecentTab || o.Order_Type === this.orderListTypeFilter) && !backendNos.has(String(o.Order_No || '')));

      let combined = [...backendBilled];
      localFiltered.forEach(l => {
        if (!combined.some(c => c.Order_No === l.Order_No)) {
          combined.unshift(l as any);
        }
      });

      // Indha branch bills mattum (KOT list ella branch-um anuppum)
      const branchKey = String(this.selectedBranchCode || '').trim().toUpperCase();
      if (branchKey) {
        combined = combined.filter((o: any) => !o.Branch_Code || String(o.Branch_Code).trim().toUpperCase() === branchKey);
      }

      // OPEN shift bills mattum. Shift close aana, andha shift bills adutha shift-la varaadhu.
      //  Cashier / matravanga -> avanga current shift bills mattum (shift illana list kaali)
      //  Admin -> indha branch-la ippo open-aa irukkura ella counter shift bills
      const curShiftId = Number(this.activeShift?.Shift_Id) || 0;
      if (this.authService.isAdmin()) {
        this.refreshOpenShiftIds();
        const open = this.openShiftIds;
        if (open) {
          combined = combined.filter((o: any) => {
            const sid = Number(o.Bill_Shift_Id) || 0;
            return sid > 0 ? open.has(sid) : (curShiftId > 0 && sid === 0 && this.localBilledOrders.includes(o));
          });
        } else {
          // Open shift list innum load aagala: current shift bills mattum (illana indha naal bills)
          const todayKey = new Date().toDateString();
          combined = combined.filter((o: any) => {
            const sid = Number(o.Bill_Shift_Id) || 0;
            if (curShiftId > 0) return sid === curShiftId;
            const d = o.Bill_Date ? new Date(o.Bill_Date) : null;
            return !!d && !isNaN(d.getTime()) && d.toDateString() === todayKey;
          });
        }
      } else {
        combined = curShiftId > 0
          ? combined.filter((o: any) => Number(o.Bill_Shift_Id) === curShiftId)
          : [];
      }
      // Admin -> ella counter bills-um; matravanga -> avanga counter-la aana bills mattum
      const activeTill = (this.activeTillCode || '').trim();
      if (!this.authService.isAdmin() && activeTill && activeTill !== 'DEFAULT' && activeTill !== 'C0000') {
        combined = combined.filter(o => this.isBillOfActiveCounter(o));
      }
      this.placedOrders = combined;
      return;
    }

    // Filter KOT and CHECKOUT by active orderType tab dynamically
    filteredList = filteredList.filter(k => this.fromKotOrderType(k.Order_Type) === this.orderListTypeFilter);

    // Map raw KOT items to PlacedOrder shape
    this.placedOrders = filteredList.map((k: any) => {
      // Format employee info
      const waiter = k.Waiter_Name || k.Created_By || 'admin';
      const formattedTime = k.Created_On || k.created_on || k.CreatedOn || k.createdOn ||
        k.KOT_Time || k.kot_time || k.KotTime ||
        k.Created_Date || k.created_date ||
        k.Time || k.time ||
        k.KOT_Date || k.kot_date || k.KotDate || '';

      return {
        KOT_Id: k.KOT_Id,
        Order_No: k.KOT_No || ('KOT-' + k.KOT_Id),
        Customer_Code: k.Customer_Code || '',
        Customer_Name: k.Customer_Name || 'Walk-In',
        Order_Type: ((k.Direct_Bill === 'Y' || String(k.Order_Type || '').toUpperCase() === 'DIRECT_BILL' || k.Remarks === 'Direct Bill') ? 'Direct Bill' : this.fromKotOrderType(k.Order_Type)) as 'Dine In' | 'Take Away' | 'Delivery' | 'Direct Bill',
        Table_Code: k.Table_Code || '',
        Table_Name: k.Table_Name || '',
        Floor_Name: k.Floor_Name || '',
        Employee_Info: `admin / ${waiter}`,
        Time: formattedTime,
        Amount: parseFloat(k.Total_Amount) || 0,
        Status: k.Order_Status || 'ORDERED',
        Guest_Count: parseInt(k.Guest_Count || k.GuestCount, 10) || 0,
        Items: (k.Items || []).map((i: any) => ({
          Product_Code: i.Product_Code,
          Product_Name: i.Product_Name,
          Variant_Name: i.Variant_Name || '',
          Kitchen_Code: i.Kitchen_Code || '',
          Status: i.Status || 'ORDERED',
          qty: i.Qty || 0,
          Selling_Price: i.Rate || 0,
          totalAmount: i.Amount || 0,
          Sub_KOT_No: i.Sub_KOT_No !== undefined ? i.Sub_KOT_No : (i.sub_kot_no !== undefined ? i.sub_kot_no : (i.Sub_Kot_No !== undefined ? i.Sub_Kot_No : undefined))
        })),
        isExpanded: false
      } as any;
    });
  }

  reopenKOT(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) {
      this.showToast('No KOT ID found to reopen', 1500, 'warning');
      return;
    }

    this.openSweetAlert({
      title: 'Confirm Re-Open',
      text: 'Do you want to re-open this checked-out KOT?',
      icon: 'question',
      confirmText: 'Yes, Re-open',
      cancelText: 'No',
      onConfirm: () => {
        this.posService.reopenKOT(kotId).subscribe({
          next: (res: any) => {
            console.log('KOT Reopened successfully:', res);
            this.showToast('KOT reopened successfully!', TOAST_DURATION_DEFAULT, 'info');

            // Re-load the items of this KOT into the cart panel
            this.loadKOTItemsToCart(order);

            this.loadKOTList(); // Reload lists & release/re-occupy tables
          },
          error: (err: any) => {
            console.error('ReopenKOT failed:', err);
            this.showToast('Reopen KOT failed â€“ check console', TOAST_DURATION_WARNING, 'warning');
          }
        });
      }
    });
  }

  loadKOTItemsToCart(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) return;

    const populateCart = (items: any[]) => {
      this.currentKotId = kotId;
      this.orderType = (order.Order_Type === 'Direct Bill' ? 'Take Away' : (order.Order_Type || 'Dine In')) as 'Dine In' | 'Take Away' | 'Delivery';

      if (order.Table_Code) {
        this.selectedTableCode = order.Table_Code;
        const tb = this.floorTables.find(t => t.Table_Code === order.Table_Code);
        this.selectedTableName = tb ? `${tb.Floor_Name} - ${tb.Table_Name}` : '';
      }

      if (order.Customer_Code) {
        this.selectedCustomerCode = order.Customer_Code;
        this.selectedCustomerName = order.Customer_Name;
        this.customerSearch = order.Customer_Name;
      }

      this.cart = this.mapKotItemsToCart(items);

      this.closeSidePanel();
      this.safeDetectChanges();
    };

    if (!order.Items || order.Items.length === 0) {
      this.posService.getKOTById(kotId).subscribe({
        next: (res: any) => {
          const dataObj = res?.data || res;
          const details = this.dropEditReplaced(dataObj?.details || dataObj?.Details);
          if (details) {
            const mappedItems = details.map((i: any) => ({
              Product_Code: i.Product_Code,
              Product_Name: i.Product_Name,
              Variant_Name: i.Variant_Name || '',
              Kitchen_Code: i.Kitchen_Code || '',
              Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
              Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
              Is_Active: (i.Is_Active || 'A').toUpperCase(),
              qty: parseFloat(i.Qty) || 0,
              Selling_Price: parseFloat(i.Rate) || 0,
              Sub_KOT_No: this.parseSubKotNo(i),
              KOT_Id: i.KOT_Id || kotId,
              KOT_No: i.KOT_No || order.Order_No
            }));
            order.Items = mappedItems;
            populateCart(mappedItems);
          }
        },
        error: (err) => {
          console.error('Failed to load KOT details on reopen:', err);
        }
      });
    } else {
      populateCart(order.Items);
    }
  }
  onSalesClick() { console.log('Sales clicked'); }
  onCashSalesClick() { console.log('Cash Sales clicked'); }
  onGoCashierClick() { console.log('Go Cashier clicked'); }

  // â”€â”€ Order Type â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /**
   * Switches the active order type (Dine In / Take Away / Delivery).
   *
   * FLOW:
   *  1. Switching AWAY from Dine In â†’ backs up table/KOT state so it can be restored.
   *  2. Switching TO Dine In â†’ restores the backed-up table/KOT state.
   *  3. Switching TO Take Away â†’ fetches active takeaway KOTs and auto-resumes if found.
   *  4. Filters the order list panel to show only orders of the new type.
   */
  setOrderType(type: 'Dine In' | 'Take Away' | 'Delivery') {
    const resolvedType: 'Take Away' | 'Delivery' = type === 'Delivery' ? 'Delivery' : 'Take Away';

    this.orderType = resolvedType;

    // ── Recalculate new-item prices for the new channel ───────────────────────
    this.recalculateCartPricesForOrderType();

    this.selectedTableCode = '';
    this.selectedTableName = '';
    this.currentKotId = null;

    // When switching to Take Away with cart items, immediately open Payment Mode panel
    if (resolvedType === 'Take Away' && this.cart.length > 0) {
      this.isTakeAwayPayFirstFlow = true;
      this.isCheckoutMode = false;
      this.isPrintReceiptAfterSave = true;
      this.showPaymentOptions = false;
      this.onPayClick();
    }

    // Refresh Order List drawer contents instantly!
    this.filterPlacedOrdersByTab();
    this.safeDetectChanges();
  }

  setOrderListTypeFilter(type: 'Dine In' | 'Take Away' | 'Delivery' | 'Recent') {
    this.orderListTypeFilter = type;
    if (type === 'Take Away' || type === 'Recent') {
      this.selectedListTab = 'BILLED';
    } else if (type === 'Delivery') {
      this.deliveryQueueRefreshTick++;
    }
    this.filterPlacedOrdersByTab();
    this.safeDetectChanges();
  }

  // â”€â”€ Waiter â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  onWaiterChange() {
    const emp = this.employees.find(e => e.Employee_Code === this.selectedWaiterCode);
    this.selectedWaiterName = emp?.Employee_Name || '';
  }

  // â”€â”€ Customer â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private syncClassicPanelFromCustomer(customer: any): void {
    if (!customer) return;
    const phone = String(customer.Phone_No || customer.phone_no || customer.Mobile_No || '').trim();
    this.classicPanelCustomerCode = customer.Customer_Code || customer.customer_code || '';
    this.classicPanelOriginalPhone = phone;
    this.classicPanelCustomerName = customer.Customer_Name || customer.customer_name || '';
    this.classicPanelCustomerPhone = phone;
    this.classicPanelCustomerAddress = customer.Address || customer.Billing_Address || customer.address || '';
    this.classicPanelDirty = false;
    this.classicPanelPhoneSubmitError = false;
    this.classicPanelPhoneEnterError = false;
    this.classicPanelPhoneNavigated = false;
    this.classicPanelNameNavigated = false;
    this.classicPanelPhoneDropdownOpen = false;
    this.classicPanelNameDropdownOpen = false;
  }

  private resetClassicPanelFields(): void {
    this.classicPanelCustomerCode = '';
    this.classicPanelOriginalPhone = '';
    this.classicPanelCustomerName = '';
    this.classicPanelCustomerPhone = '';
    this.classicPanelCustomerAddress = '';
    this.classicPanelDirty = false;
    this.classicPanelPhoneSubmitError = false;
    this.classicPanelPhoneEnterError = false;
    this.classicPanelPhoneNavigated = false;
    this.classicPanelNameNavigated = false;
    this.classicPanelPhoneSuggestions = [];
    this.classicPanelNameSuggestions = [];
    this.classicPanelPhoneDropdownOpen = false;
    this.classicPanelNameDropdownOpen = false;
    this.classicPanelPhoneIndex = 0;
    this.classicPanelNameIndex = 0;
  }

  get classicPanelPhoneDigitsCount(): number {
    return String(this.classicPanelCustomerPhone || '').replace(/\D/g, '').length;
  }

  get isClassicPanelPhoneInvalid(): boolean {
    const len = this.classicPanelPhoneDigitsCount;
    if (this.classicPanelPhoneEnterError && len < 10) return true;
    if (!this.classicPanelPhoneSubmitError) return false;
    if (len > 0 && len < 10) return true;
    const hasOtherCustomerData = !!(
      (this.classicPanelCustomerName || '').trim() ||
      (this.classicPanelCustomerAddress || '').trim()
    );
    return len === 0 && hasOtherCustomerData;
  }

  onClassicPanelPhoneInput(event?: Event): void {
    this.classicPanelDirty = true;
    this.classicPanelPhoneNavigated = false;
    this.classicPanelPhoneSubmitError = false;
    this.classicPanelPhoneEnterError = false;

    const inputEl = event?.target as HTMLInputElement | undefined;
    const raw = inputEl ? inputEl.value : String(this.classicPanelCustomerPhone || '');
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 10);
    if (inputEl && inputEl.value !== digitsOnly) {
      inputEl.value = digitsOnly;
    }
    this.classicPanelCustomerPhone = digitsOnly;

    const q = digitsOnly;
    if (this.classicPanelCustomerCode && q !== this.classicPanelOriginalPhone) {
      this.classicPanelCustomerCode = '';
      this.classicPanelOriginalPhone = '';
    }
    this.classicPanelNameDropdownOpen = false;
    if (!q) {
      this.classicPanelPhoneSuggestions = [];
      this.classicPanelPhoneDropdownOpen = false;
      this.classicPanelSearchSubject.next({ field: 'phone', query: '' });
      return;
    }
    this.classicPanelPhoneSuggestions = this.filterCustomersByPrefixLocal(this.customers, q).slice(0, 10);
    this.classicPanelPhoneIndex = 0;
    this.classicPanelPhoneDropdownOpen = this.classicPanelPhoneSuggestions.length > 0;
    this.classicPanelSearchSubject.next({ field: 'phone', query: q });
  }

  onClassicPanelNameInput(): void {
    this.classicPanelDirty = true;
    this.classicPanelNameNavigated = false;
    const q = (this.classicPanelCustomerName || '').trim();
    this.classicPanelPhoneDropdownOpen = false;
    if (!q) {
      this.classicPanelNameSuggestions = [];
      this.classicPanelNameDropdownOpen = false;
      this.classicPanelSearchSubject.next({ field: 'name', query: '' });
      return;
    }
    this.classicPanelNameSuggestions = this.filterCustomersByPrefixLocal(this.customers, q).slice(0, 10);
    this.classicPanelNameIndex = 0;
    this.classicPanelNameDropdownOpen = this.classicPanelNameSuggestions.length > 0;
    this.classicPanelSearchSubject.next({ field: 'name', query: q });
  }

  onClassicPanelAddressInput(): void {
    this.classicPanelDirty = true;
  }

  onClassicPanelAddressKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      // Allow native textarea newline insertion without triggering POS shortcut handlers
      event.stopPropagation();
    } else if (event.key === 'Escape') {
      this.classicCustAddressInput?.nativeElement?.blur();
    }
  }

  onClassicPanelInputKeydown(field: 'phone' | 'name', event: KeyboardEvent): void {
    const isPhone = field === 'phone';
    const isOpen = isPhone ? this.classicPanelPhoneDropdownOpen : this.classicPanelNameDropdownOpen;
    const rows = isPhone ? this.classicPanelPhoneSuggestions : this.classicPanelNameSuggestions;
    const isNavigated = isPhone ? this.classicPanelPhoneNavigated : this.classicPanelNameNavigated;

    if (isOpen && rows.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (isPhone) {
          this.classicPanelPhoneIndex = (this.classicPanelPhoneIndex + 1) % rows.length;
          this.classicPanelPhoneNavigated = true;
        } else {
          this.classicPanelNameIndex = (this.classicPanelNameIndex + 1) % rows.length;
          this.classicPanelNameNavigated = true;
        }
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (isPhone) {
          this.classicPanelPhoneIndex = (this.classicPanelPhoneIndex - 1 + rows.length) % rows.length;
          this.classicPanelPhoneNavigated = true;
        } else {
          this.classicPanelNameIndex = (this.classicPanelNameIndex - 1 + rows.length) % rows.length;
          this.classicPanelNameNavigated = true;
        }
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (isPhone) {
          const len = this.classicPanelPhoneDigitsCount;
          if (!isNavigated && len < 10) {
            this.classicPanelPhoneEnterError = true;
            this.classicCustPhoneInput?.nativeElement?.focus();
            return;
          }
          const picked = rows[this.classicPanelPhoneIndex] || rows[0];
          if (picked && String(picked.Phone_No || '').replace(/\D/g, '').length === 10) {
            this.selectClassicPanelCustomer(picked, 'phone');
            return;
          }
          this.classicPanelPhoneDropdownOpen = false;
          if (len === 10) {
            this.classicPanelPhoneEnterError = false;
            this.classicCustNameInput?.nativeElement?.focus();
          } else {
            this.classicPanelPhoneEnterError = true;
            this.classicCustPhoneInput?.nativeElement?.focus();
          }
          return;
        }
        const picked = rows[this.classicPanelNameIndex] || rows[0];
        if (picked) {
          this.selectClassicPanelCustomer(picked, 'name');
          return;
        }
        this.classicPanelNameDropdownOpen = false;
        this.classicCustAddressInput?.nativeElement?.focus();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.classicPanelPhoneDropdownOpen = false;
        this.classicPanelNameDropdownOpen = false;
        return;
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (isPhone) {
        const len = this.classicPanelPhoneDigitsCount;
        if (len !== 10) {
          this.classicPanelPhoneEnterError = true;
          this.classicCustPhoneInput?.nativeElement?.focus();
          return;
        }
        this.classicPanelPhoneEnterError = false;
        this.classicCustNameInput?.nativeElement?.focus();
      } else {
        this.classicCustAddressInput?.nativeElement?.focus();
      }
    }
  }

  selectClassicPanelCustomer(customer: any, moveNextAfterPick: boolean | 'phone' | 'name' = false): void {
    if (!customer) return;
    this.syncClassicPanelFromCustomer(customer);
    this.selectCustomer(customer);
    this.showToast(`Selected: ${customer.Customer_Name || customer.Phone_No}`, 1200, 'success');
    if (moveNextAfterPick) {
      setTimeout(() => {
        if (moveNextAfterPick === 'phone') {
          this.classicCustNameInput?.nativeElement?.focus();
        } else if (moveNextAfterPick === 'name') {
          this.classicCustAddressInput?.nativeElement?.focus();
        } else if ((this.classicPanelCustomerPhone || '').trim()) {
          this.classicCustNameInput?.nativeElement?.focus();
        } else {
          this.classicCustPhoneInput?.nativeElement?.focus();
        }
      }, 20);
    }
  }

  clearClassicCustomerPanel(): void {
    this.resetClassicPanelFields();
    this.deliveryCustomerPhone = '';
    this.deliveryCustomerName = '';
    this.deliveryCustomerAddress = '';
    this.deliveryFulfillmentMode = 'DELIVERY';
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.clearCustomer();
  }

  isCompactClassicViewport(): boolean {
    return typeof window !== 'undefined' && (window.innerWidth <= 1366 || window.innerHeight <= 768);
  }

  toggleClassicRightDrawer(): void {
    this.isClassicRightDrawerOpen = !this.isClassicRightDrawerOpen;
    if (this.isClassicRightDrawerOpen && this.classicRecentTransactions.length === 0) {
      this.loadClassicRecentTransactions(true);
    }
    this.safeDetectChanges();
  }

  closeClassicRightDrawer(): void {
    if (this.isClassicRightDrawerOpen) {
      this.isClassicRightDrawerOpen = false;
      this.safeDetectChanges();
    }
  }

  private validateClassicCustomerPanelBeforeTransaction(): boolean {
    if (this.posViewMode !== 'classic') return true;
    const phone = (this.classicPanelCustomerPhone || '').trim();
    const phoneDigits = phone.replace(/\D/g, '');
    const name = (this.classicPanelCustomerName || '').trim();
    const address = (this.classicPanelCustomerAddress || '').trim();

    if (this.classicPanelDirty && (name || address) && !phoneDigits) {
      this.classicPanelPhoneSubmitError = true;
      if (this.isCompactClassicViewport()) {
        this.isClassicRightDrawerOpen = true;
      }
      this.showToast('Mobile Number is required (10 digits).', 2200, 'warning');
      setTimeout(() => this.classicCustPhoneInput?.nativeElement?.focus(), 40);
      return false;
    }

    if (phone && phoneDigits.length < 10) {
      this.classicPanelPhoneSubmitError = true;
      if (this.isCompactClassicViewport()) {
        this.isClassicRightDrawerOpen = true;
      }
      this.showToast('Mobile number must be 10 digits.', 2200, 'warning');
      setTimeout(() => this.classicCustPhoneInput?.nativeElement?.focus(), 40);
      return false;
    }

    if (phone) {
      this.kotCustomerMobile = phone;
      if (!this.selectedCustomerName) {
        this.selectedCustomerName = name || phone;
        this.customerSearch = 'Customer Name : ' + this.selectedCustomerName;
      }
      if (!this.selectedCustomerCode) {
        const matched = this.customers.find((c: any) => String(c.Phone_No || '').trim() === phone);
        if (matched?.Customer_Code) {
          this.selectedCustomerCode = matched.Customer_Code;
        }
      }
    }
    return true;
  }

  private captureClassicPanelCustomerSnapshot(): {
    Customer_Code: string;
    Customer_Name: string;
    Phone_No: string;
    Address: string;
  } | null {
    if (this.posViewMode !== 'classic') return null;
    const phone = (this.classicPanelCustomerPhone || '').trim();
    const name = (this.classicPanelCustomerName || '').trim();
    const address = (this.classicPanelCustomerAddress || '').trim();
    if (!phone || phone.replace(/\D/g, '').length !== 10) return null;

    const shouldSync = this.classicPanelDirty || !this.classicPanelCustomerCode;
    if (!shouldSync) return null;

    return {
      Customer_Code: this.classicPanelCustomerCode || '',
      Customer_Name: name,
      Phone_No: phone,
      Address: address
    };
  }

  private syncClassicCustomerSnapshotToMaster(snapshot: {
    Customer_Code: string;
    Customer_Name: string;
    Phone_No: string;
    Address: string;
  } | null): void {
    if (!snapshot || !snapshot.Phone_No) return;

    this.posService.quickSaveOrUpdateCustomer({
      Customer_Code: snapshot.Customer_Code,
      Customer_Name: snapshot.Customer_Name,
      Phone_No: snapshot.Phone_No,
      Address: snapshot.Address,
      Updated_By: this.currentCashierCode || API_CREATED_BY
    }).subscribe({
      next: (res: any) => {
        if (!res || !res.status) return;
        const saved = Array.isArray(res.data) && res.data.length > 0
          ? res.data[0]
          : {
            Customer_Code: res.customer_code || snapshot.Customer_Code,
            Customer_Name: snapshot.Customer_Name ? snapshot.Customer_Name.toUpperCase() : snapshot.Phone_No,
            Phone_No: snapshot.Phone_No,
            Address: snapshot.Address,
            Billing_Address: snapshot.Address,
            Is_Active: 'A'
          };

        if (saved?.Customer_Code) {
          const idx = this.customers.findIndex((c: any) => c.Customer_Code === saved.Customer_Code);
          if (idx >= 0) {
            this.customers[idx] = { ...this.customers[idx], ...saved };
          } else {
            this.customers.unshift(saved);
          }

          if ((this.classicPanelCustomerPhone || '').trim() === snapshot.Phone_No) {
            this.syncClassicPanelFromCustomer(saved);
            this.selectedCustomerCode = saved.Customer_Code;
            this.selectedCustomerName = saved.Customer_Name || '';
            this.customerSearch = 'Customer Name : ' + this.selectedCustomerName;
          }
        }
        this.classicPanelDirty = false;
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('[Classic Customer Auto-Sync] QuickSaveOrUpdateCustomer error:', err);
      }
    });
  }

  selectCustomer(customer: any) {
    this.selectedCustomerCode = customer.Customer_Code || customer.customer_code || '';
    this.selectedCustomerName = customer.Customer_Name || customer.customer_name || '';
    this.customerSearch = 'Customer Name : ' + this.selectedCustomerName;
    this.showCustomerDropdown = false;
    this.customerErrorMessage = '';
    this.syncClassicPanelFromCustomer(customer);
    this.applyPendingDueAfterCustomerSelect();
    this.safeDetectChanges();
  }

  private applyPendingDueAfterCustomerSelect(): void {
    const pending = this._pendingDueTenderSelection;
    if (!pending || this.isWalkInOrNoCustomer()) return;
    this._pendingDueTenderSelection = null;

    const targetTender = (this.activeTenders || []).find(
      t => t === pending.tender || this.isDueTender(t)
    );
    if (!targetTender) return;

    const fullAmount = parseFloat((this.grandTotal || 0).toFixed(2));
    if (pending.amount !== undefined && pending.amount > 0) {
      const requestedDue = pending.amount;
      const totalOthers = this.activeTenders.reduce(
        (sum, t) => (t === targetTender ? sum : sum + (Number(t.amount) || 0)),
        0
      );
      if (totalOthers + requestedDue > fullAmount) {
        const cashTender = this.activeTenders.find(t => (t.name || '').toUpperCase().trim() === 'CASH');
        if (cashTender && cashTender !== targetTender && (Number(cashTender.amount) || 0) > 0) {
          const excess = parseFloat((totalOthers + requestedDue - fullAmount).toFixed(2));
          cashTender.amount = Math.max(0, parseFloat(((Number(cashTender.amount) || 0) - excess).toFixed(2)));
        }
      }
      targetTender.amount = requestedDue;
      this.onDynamicPaymentAmountChange();
      this.safeDetectChanges();
    } else {
      this.selectSingleTenderMode(targetTender);
    }

    const dueIndex = (this.activeTenders || []).findIndex(t => t === targetTender);
    if (dueIndex >= 0 && this.showInCartPaymentPanel) {
      this.focusTenderInput(dueIndex);
    }
  }

  clearCustomer(event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    this._pendingDueTenderSelection = null;
    this.selectedCustomerCode = '';
    this.selectedCustomerName = '';
    this.customerSearch = '';
    this.customerErrorMessage = '';
    this.showCustomerDropdown = false;
    this.resetClassicPanelFields();
    this.deliveryCustomerPhone = '';
    this.deliveryCustomerName = '';
    this.deliveryCustomerAddress = '';
    this.deliveryFulfillmentMode = 'DELIVERY';
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.safeDetectChanges();
  }

  toggleCustomerDropdown(event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    this.showCustomerDropdown = !this.showCustomerDropdown;
    this.safeDetectChanges();
  }

  onCustomerSearchFocus() {
    this.showCustomerDropdown = true;
    setTimeout(() => {
      const el = document.getElementById('posCustomerInput') as HTMLInputElement;
      if (el) {
        el.select();
      }
    }, 50);
    this.safeDetectChanges();
  }

  onCustomerSearchInput() {
    this.showCustomerDropdown = true;
    let raw = (this.customerSearch || '').trim();
    if (raw.toLowerCase().startsWith('customer name :')) {
      raw = raw.substring(15).trim();
    }
    if (!raw) {
      this.selectedCustomerCode = '';
      this.selectedCustomerName = '';
    } else {
      this.customerErrorMessage = '';
    }
    this.safeDetectChanges();
  }

  // â”€â”€ Table â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  onTableChange() {
    const table = this.floorTables.find(t => t.Table_Code === this.selectedTableCode);
    this.selectedTableName = table ? `${table.Floor_Name} - ${table.Table_Name}` : '';
  }

  get distinctFloors(): string[] {
    const floors = new Set<string>();
    this.floorTables.forEach(t => {
      if (t.Floor_Name) floors.add(t.Floor_Name);
    });
    return Array.from(floors);
  }

  tableSearchText: string = '';
  tableViewMode: 'grid' | 'list' = 'grid';

  // ── Advanced Table Operations (Transfer, Merge, Split) ──
  isTransferModalOpen: boolean = false;
  transferSourceTable: any = null;
  transferTargetTableCode: string = '';
  transferReason: string = 'Fan / AC shift';
  isTransferringTable: boolean = false;

  isMergeModalOpen: boolean = false;
  mergeLeadTable: any = null;
  selectedChildTableCodes: string[] = [];
  isMergingTables: boolean = false;

  // ── Split Billing (Seat-First Draft Cache + Sequential Queue Settlement) [DISABLED] ──
  showSplitMergeButtons: boolean = false; // Commented out Split Bill & Merge Bill per user request
  // @ViewChildren('splitQtyInput') splitQtyInputs?: QueryList<ElementRef<HTMLInputElement>>;
  isSplitBillModalOpen: boolean = false;
  // splitKotMain: any = null;
  // splitKotItems: SplitSourceItem[] = [];
  // splitSeatBuckets: SplitSeatBucket[] = [];
  // activeSplitBucketId: string = '';
  // splitExtraBucketCounter: number = 0;
  // splitSelectedChair: string = '';
  // splitPaymentMode: string = 'CASH';
  // splitRemarks: string = '';
  isSavingSplitBill: boolean = false;
  // isLoadingSplitDetails: boolean = false;

  // Active Sequential Billing Queue State (in Billing View)
  splitQueueState: SplitPersistedQueueState | null = null;
  isPrintFromSplitQueue: boolean = false;
  // private splitPrintQueue$ = new Subject<() => Observable<any>>();

  // ── Merge Billing (Cross-Table / Multi-KOT Bill Consolidation) [DISABLED] ──
  // @ViewChild('mergeSearchInput') mergeSearchInput?: ElementRef<HTMLInputElement>;
  isMergeBillModalOpen: boolean = false;
  // mergeLeadKot: MergeableKotSummary | null = null;
  // mergeableKotsList: MergeableKotSummary[] = [];
  // selectedMergeKotIds: number[] = [];
  // mergeSearchQuery: string = '';
  isSavingMergeBill: boolean = false;
  // isLoadingMergeKots: boolean = false;
  // isLoadingMergePreview: boolean = false;
  mergeBillState: MergeBillActiveState | null = null;
  isPrintFromMergeBill: boolean = false;

  // ── Partial Quantity & Batch Item Cancellation Modal ──
  @ViewChildren('cancelQtyInput') cancelQtyInputs?: QueryList<ElementRef<HTMLInputElement>>;
  isCancelItemsModalOpen: boolean = false;
  isLoadingCancelItems: boolean = false;
  isSubmittingCancelItems: boolean = false;
  cancelTargetKotId: number = 0;
  cancelKotMain: any = null;
  cancelReturnTable: any = null;
  cancelSourceItems: CancelSourceItem[] = [];
  cancelSubKotGroups: CancelSubKotGroup[] = [];
  cancelSelectedReason: string = '';
  cancelCustomNote: string = '';
  cancelReasonMissingError: boolean = false;
  readonly cancelReasonPresets = CANCEL_REASON_PRESETS;

  tableSeatStatusMap: { [tableCode: string]: { [seatNo: number]: any } } = {};
  selectedSubBillGroup: string = 'A';
  selectedSeats: number[] = [];

  // Seating & Party Selection Modal State (Disjoint-Set Sub-Bill Partitioning)
  isSeatSelectModalOpen: boolean = false;
  seatModalTable: any = null;
  seatModalClickedSeat: SeatItem | null = null;
  seatModalAvailableSeats: number[] = [];
  seatModalSelectedSeats: number[] = [];
  seatModalExistingGroups: { group: string; seats: number[]; count: number; originTable?: string }[] = [];

  // Shift Party Chair Modal State (Intra/Inter Table Chair Re-assignment - Option B)
  showShiftPartyModal: boolean = false;
  shiftPartyOrder: any = null;
  shiftPartySourceTable: any = null;
  shiftPartyTargetTableCode: string = '';
  shiftPartyMovingSeats: number[] = []; // Granular source seats being moved
  shiftPartyTargetSeats: number[] = [];
  shiftPartyReason: string = 'Customer chair change';
  isShiftPartySubmitting: boolean = false;
  lastClickedOccupiedSeatNumber: number | null = null;

  openShiftPartyChairModal(order: any, table: any): void {
    if (!order || !table) return;
    this.shiftPartyOrder = order;
    this.shiftPartySourceTable = table;
    this.shiftPartyTargetTableCode = table.Table_Code || '';
    this.shiftPartyTargetSeats = [];
    const sourceSeats = this.getShiftPartySourceChairNumbers();
    // Contextual Pre-selection: If user clicked a specific occupied seat on canvas, pre-select THAT chair!
    if (this.lastClickedOccupiedSeatNumber && sourceSeats.includes(this.lastClickedOccupiedSeatNumber)) {
      this.shiftPartyMovingSeats = [this.lastClickedOccupiedSeatNumber];
    } else {
      this.shiftPartyMovingSeats = sourceSeats.length > 0 ? [sourceSeats[0]] : [];
    }
    this.shiftPartyReason = 'Customer chair change';
    this.isShiftPartySubmitting = false;
    this.showShiftPartyModal = true;
    this.closeTableDetailsModal();
    this.safeDetectChanges();
  }

  toggleShiftPartyMovingSeat(seatNum: number): void {
    // Strictly 1 source chair at a time (Option 1)
    this.shiftPartyMovingSeats = [seatNum];
    this.shiftPartyTargetSeats = []; // Clear target seat so user explicitly chooses destination
    this.safeDetectChanges();
  }

  toggleSelectAllSourceSeats(): void {
    const all = this.getShiftPartySourceChairNumbers();
    if (all.length > 0) {
      this.shiftPartyMovingSeats = [all[0]];
      this.shiftPartyTargetSeats = [];
    }
    this.safeDetectChanges();
  }

  isAllSourceSeatsSelected(): boolean {
    const all = this.getShiftPartySourceChairNumbers();
    return all.length > 0 && this.shiftPartyMovingSeats.length === 1 && this.shiftPartyMovingSeats[0] === all[0];
  }

  getRemainingUnmovedSeatsCount(): number {
    const all = this.getShiftPartySourceChairNumbers();
    return all.filter(s => !this.shiftPartyMovingSeats.includes(s)).length;
  }

  getRemainingUnmovedSeatsLabels(): string {
    const all = this.getShiftPartySourceChairNumbers();
    return all.filter(s => !this.shiftPartyMovingSeats.includes(s)).map(s => 'S' + s).join(', ');
  }

  closeShiftPartyModal(reopenTableDetails: boolean = true): void {
    const prevTable = this.shiftPartySourceTable;
    this.showShiftPartyModal = false;
    this.shiftPartyOrder = null;
    this.shiftPartySourceTable = null;
    this.shiftPartyTargetTableCode = '';
    this.shiftPartyMovingSeats = [];
    this.shiftPartyTargetSeats = [];
    this.shiftPartyReason = 'Customer chair change';
    this.isShiftPartySubmitting = false;
    this.safeDetectChanges();
    if (reopenTableDetails && prevTable) {
      this.openTableDetails(null, prevTable);
    }
  }

  onShiftPartyTargetTableChange(tableCode: string): void {
    this.shiftPartyTargetTableCode = tableCode;
    this.shiftPartyTargetSeats = [];
    this.safeDetectChanges();
  }

  getShiftPartySourceChairNumbers(): number[] {
    if (!this.shiftPartyOrder) return [];
    const sourceTableCode = (this.shiftPartySourceTable?.Table_Code || '').toString().trim();
    const kotId = Number(this.shiftPartyOrder.KOT_Id);

    // 1. Contextual Isolation: If we know the source table, only fetch seats residing on THAT table!
    if (sourceTableCode && this.tableSeatStatusMap && this.tableSeatStatusMap[sourceTableCode]) {
      const tableSeats = this.tableSeatStatusMap[sourceTableCode];
      const seatsOnThisTable: number[] = [];
      Object.keys(tableSeats).forEach(sNumStr => {
        const sNum = parseInt(sNumStr, 10);
        const info = tableSeats[sNum];
        if (info && info.status && info.status !== 'EMPTY') {
          const infoKotId = Number(info.kotNo || info.kotId || info.activeKotId || info.Active_KOT_Id);
          if (infoKotId === kotId) {
            seatsOnThisTable.push(sNum);
          }
        }
      });
      return seatsOnThisTable.sort((a, b) => a - b);
    }

    // 2. Fallback: Parse from Chair_Names (handling table prefixes like 'A2:S3')
    const chairsStr = (this.shiftPartyOrder.Chair_Names || '').toString().trim();
    if (!chairsStr) return [];
    return chairsStr.split(',')
      .map((s: string) => {
        const trimmed = s.trim();
        const seatPart = trimmed.includes(':') ? trimmed.split(':')[1] : trimmed;
        return parseInt(seatPart.replace(/^S/i, ''), 10);
      })
      .filter((n: number) => !isNaN(n) && n > 0);
  }

  getShiftPartyTargetTableSeats(): { seatNumber: number; isOccupied: boolean; label: string; currentParty: string }[] {
    if (!this.shiftPartyTargetTableCode) return [];
    const targetTable = (this.floorTables || []).find((t: any) => t.Table_Code === this.shiftPartyTargetTableCode)
      || (this.filteredFloorTables || []).find((t: any) => t.Table_Code === this.shiftPartyTargetTableCode);
    const totalChairs = parseInt(targetTable?.Chair, 10) || 4;
    const currentMap = this.tableSeatStatusMap[this.shiftPartyTargetTableCode] || {};
    const isSameTable = this.shiftPartySourceTable?.Table_Code === this.shiftPartyTargetTableCode;
    const currentKotId = this.shiftPartyOrder?.KOT_Id;

    const list: { seatNumber: number; isOccupied: boolean; label: string; currentParty: string }[] = [];
    for (let s = 1; s <= totalChairs; s++) {
      const info = currentMap[s];
      let isOcc = false;
      let partyLabel = '';
      if (info && info.status && info.status !== 'EMPTY') {
        const infoKotId = info.kotId || info.activeKotId || info.Active_KOT_Id;
        isOcc = true;
        if (currentKotId && Number(infoKotId) === Number(currentKotId)) {
          partyLabel = `Current (Party ${info.group || 'A'})`;
        } else {
          partyLabel = `Party ${info.group || 'A'}`;
        }
      }
      list.push({
        seatNumber: s,
        isOccupied: isOcc,
        label: `S${s}`,
        currentParty: partyLabel
      });
    }
    return list;
  }

  toggleShiftPartyTargetSeat(seatNum: number, isOccupied: boolean): void {
    if (isOccupied) return;
    if (this.shiftPartyTargetSeats.includes(seatNum)) {
      this.shiftPartyTargetSeats = [];
    } else {
      // Strictly 1 target chair at a time (Option 1)
      this.shiftPartyTargetSeats = [seatNum];
    }
    this.safeDetectChanges();
  }

  confirmShiftPartyChairs(): void {
    if (this.shiftPartyMovingSeats.length !== 1) {
      this.showToast('Please select exactly 1 source chair to move', 4000, 'warning');
      return;
    }
    if (this.shiftPartyTargetSeats.length !== 1) {
      this.showToast('Please select exactly 1 destination chair', 4000, 'warning');
      return;
    }
    if (!this.shiftPartyOrder || !this.shiftPartySourceTable || !this.shiftPartyTargetTableCode) {
      return;
    }

    const movingSeatNum = this.shiftPartyMovingSeats[0];
    const targetSeatNum = this.shiftPartyTargetSeats[0];
    const fromTable = this.shiftPartySourceTable.Table_Code;
    const toTable = this.shiftPartyTargetTableCode;

    if (fromTable === toTable && movingSeatNum === targetSeatNum) {
      this.showToast(`Seat S${movingSeatNum} is already selected as the source chair. Choose a different seat.`, 4000, 'warning');
      return;
    }

    this.isShiftPartySubmitting = true;
    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const kotId = Number(this.shiftPartyOrder.KOT_Id);
    const subBillGroup = this.shiftPartyOrder.Sub_Bill_Group || 'A';
    const fromSeats = [movingSeatNum];
    const toSeats = [targetSeatNum];

    this.tableOpsService.transferPartySeats({
      Branch_Code: branch,
      From_Table_Code: fromTable,
      To_Table_Code: toTable,
      KOT_Id: kotId,
      Sub_Bill_Group: subBillGroup,
      From_Seat_Numbers: fromSeats,
      To_Seat_Numbers: toSeats,
      Shifted_By: this.currentCashierCode || 'Cashier',
      Reason: this.shiftPartyReason || 'Customer chair change'
    }).subscribe({
      next: (res: any) => {
        this.isShiftPartySubmitting = false;
        if (res && res.status) {
          const toTableObj = (this.floorTables || []).find((t: any) => t.Table_Code === toTable);
          const toTableName = toTableObj?.Table_Name || toTable;
          this.showToast(res.message || `Chair S${movingSeatNum} moved to Table ${toTableName}:S${targetSeatNum}!`, 4000, 'success');

          // Keep modal OPEN as requested by user!
          if (this.shiftPartyOrder && res.chair_names) {
            this.shiftPartyOrder.Chair_Names = res.chair_names;
          }

          // Reload seat statuses & tables in background, then update modal source/target seats
          this.loadSeatStatuses(() => {
            this.reloadKotList();
            this.refreshDeliveryPendingCount();
            this.deliveryQueueRefreshTick++;
            this.rebuildOccupiedTables();

            // Clear target seat selection
            this.shiftPartyTargetSeats = [];

            // Check remaining source chairs on this source table
            const remainingSourceSeats = this.getShiftPartySourceChairNumbers();
            if (remainingSourceSeats.length > 0) {
              // Pre-select the next remaining source chair so cashier can immediately pick target seat!
              this.shiftPartyMovingSeats = [remainingSourceSeats[0]];
            } else {
              // All chairs on this source table have been moved!
              this.shiftPartyMovingSeats = [];
              this.showToast(`All chairs have been moved from Table ${this.shiftPartySourceTable?.Table_Name || fromTable}! Click ✕ to close.`, 5000, 'success');
            }
            this.safeDetectChanges();
          });
        } else {
          this.showToast(res?.message || 'Failed to shift chair', 4000, 'warning');
        }
      },
      error: (err: any) => {
        this.isShiftPartySubmitting = false;
        console.error('Error in transferPartySeats:', err);
        this.showToast(err?.error?.message || err?.message || 'Failed to shift chair. Check console.', 4000, 'warning');
      }
    });
  }

  openTransferModal(table: any): void {
    if (!table) return;
    this.transferSourceTable = table;
    this.transferTargetTableCode = '';
    this.transferReason = 'Fan / AC shift';
    this.isTransferModalOpen = true;
    this.safeDetectChanges();
  }

  closeTransferModal(): void {
    this.isTransferModalOpen = false;
    this.transferSourceTable = null;
    this.transferTargetTableCode = '';
    this.safeDetectChanges();
  }

  submitTransferTable(): void {
    if (!this.transferSourceTable || !this.transferTargetTableCode) {
      this.showToast('Please select a destination table.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.isTransferringTable = true;
    this.tableOpsService.transferTable({
      Branch_Code: this.selectedBranchCode || DEFAULT_BRANCH_CODE,
      From_Table_Code: this.transferSourceTable.Table_Code,
      To_Table_Code: this.transferTargetTableCode,
      Shifted_By: this.authService.currentUser?.UserName || 'Cashier',
      Reason: this.transferReason
    }).subscribe({
      next: (res: any) => {
        this.isTransferringTable = false;
        if (res && res.status) {
          this.showToast(res.message || 'Table transferred successfully!', TOAST_DURATION_DEFAULT, 'success');
          this.closeTransferModal();
          this.loadAllData();
        } else {
          this.showToast(res?.message || 'Could not transfer table.', TOAST_DURATION_WARNING, 'warning');
        }
      },
      error: (err: any) => {
        this.isTransferringTable = false;
        this.showToast(err?.message || 'Error transferring table.', TOAST_DURATION_WARNING, 'warning');
      }
    });
  }

  openMergeModal(table: any): void {
    if (!table) return;
    this.mergeLeadTable = table;
    this.selectedChildTableCodes = [];
    this.isMergeModalOpen = true;
    this.safeDetectChanges();
  }

  closeMergeModal(): void {
    this.isMergeModalOpen = false;
    this.mergeLeadTable = null;
    this.selectedChildTableCodes = [];
    this.safeDetectChanges();
  }

  toggleChildTableSelection(tableCode: string): void {
    const idx = this.selectedChildTableCodes.indexOf(tableCode);
    if (idx >= 0) {
      this.selectedChildTableCodes.splice(idx, 1);
    } else {
      this.selectedChildTableCodes.push(tableCode);
    }
  }

  submitMergeTables(): void {
    if (!this.mergeLeadTable || this.selectedChildTableCodes.length === 0) {
      this.showToast('Select at least one table to merge with lead table.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    this.isMergingTables = true;
    this.tableOpsService.mergeTables({
      Branch_Code: this.selectedBranchCode || DEFAULT_BRANCH_CODE,
      Lead_Table_Code: this.mergeLeadTable.Table_Code,
      Child_Table_Codes: this.selectedChildTableCodes
    }).subscribe({
      next: (res: any) => {
        this.isMergingTables = false;
        if (res && res.status) {
          this.showToast(res.message || 'Tables merged successfully!', TOAST_DURATION_DEFAULT, 'success');
          this.closeMergeModal();
          this.loadAllData();
        } else {
          this.showToast(res?.message || 'Could not merge tables.', TOAST_DURATION_WARNING, 'warning');
        }
      },
      error: (err: any) => {
        this.isMergingTables = false;
        this.showToast(err?.message || 'Error merging tables.', TOAST_DURATION_WARNING, 'warning');
      }
    });
  }

  // ═════════════════════════════════════════════════════════════════════
  // SPLIT ITEM BILLING & MERGE TABLE BILLING [DISABLED per user request]
  // ═════════════════════════════════════════════════════════════════════

  get isSplitQueueActive(): boolean {
    return false;
  }

  get activeSplitCheck(): SplitCheckQueueItem | null {
    return null;
  }

  get isMergeBillActive(): boolean {
    return false;
  }

  // Shared numeric input auto-select helper (used by Cancel Items modal qty input)
  selectSplitInputText(event: FocusEvent): void {
    const el = event?.target as HTMLInputElement | null;
    if (el && typeof el.select === 'function') {
      setTimeout(() => el.select(), 0);
    }
  }

  /* [DISABLED Split Item Billing Functionality]
  get activeSplitCheckDisplayNumber(): number {
    if (!this.splitQueueState) return 1;
    return (this.splitQueueState.completedChecksCount || 0) + 1;
  }

  private getSplitQueueStorageKey(kotId: number): string {
    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    return `SmartPOS_SplitQueue_${branch}_${kotId}`;
  }

  private persistSplitQueueState(): void {
    if (typeof localStorage === 'undefined') return;
    if (!this.splitQueueState) return;
    try {
      const key = this.getSplitQueueStorageKey(this.splitQueueState.kotId);
      localStorage.setItem(key, JSON.stringify(this.splitQueueState));
      localStorage.setItem('SmartPOS_LastActiveSplitKot', String(this.splitQueueState.kotId));
    } catch {}
  }

  private clearPersistedSplitQueue(kotId?: number): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const id = kotId || this.splitQueueState?.kotId;
      if (id) localStorage.removeItem(this.getSplitQueueStorageKey(id));
      localStorage.removeItem('SmartPOS_LastActiveSplitKot');
    } catch {}
  }

  private generateSplitIdempotencyKey(kotId: number, checkIdx: number): string {
    return `SPL-${kotId}-${checkIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  openSplitBillModal(kotId?: number): void {
    const targetKotId = kotId || this.currentKotId;
    if (!targetKotId) {
      this.showToast('Please select or open an active table order first.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    // If an unfinished split queue already exists in cache for this KOT, offer instant resume!
    if (typeof localStorage !== 'undefined') {
      try {
        const rawSaved = localStorage.getItem(this.getSplitQueueStorageKey(Number(targetKotId)));
        if (rawSaved) {
          const parsed: SplitPersistedQueueState = JSON.parse(rawSaved);
          if (parsed && Array.isArray(parsed.checks) && parsed.checks.length > 0) {
            this.openSweetAlert({
              title: 'Resume Pending Split Queue?',
              text: `${parsed.checks.length} pending split bill(s) found for Table ${parsed.tableName || parsed.tableCode}. Resume from ${parsed.checks[0].label} or start fresh split?`,
              icon: 'question',
              confirmText: `Resume (${parsed.checks[0].label})`,
              cancelText: 'Start Fresh Split',
              onConfirm: () => {
                this.splitQueueState = parsed;
                this.loadSplitCheckIntoBillingCart(parsed.checks[0]);
              },
              onCancel: () => {
                this.clearPersistedSplitQueue(Number(targetKotId));
                this.loadSplitModalWorkspace(Number(targetKotId));
              }
            });
            return;
          }
        }
      } catch {}
    }

    this.loadSplitModalWorkspace(Number(targetKotId));
  }

  private loadSplitModalWorkspace(targetKotId: number): void {
    this.clearBarcodeFocusTimeouts();
    this.clearFastFocusTimeouts();
    this.isLoadingSplitDetails = true;
    this.isSplitBillModalOpen = true;
    this.splitKotMain = null;
    this.splitKotItems = [];
    this.splitSeatBuckets = [];
    this.activeSplitBucketId = '';
    this.splitExtraBucketCounter = 0;
    this.splitSelectedChair = '';
    this.splitPaymentMode = 'CASH';
    this.splitRemarks = '';
    this.safeDetectChanges();

    this.posService.getSplitKOTDetails(targetKotId).subscribe({
      next: (res: any) => {
        this.isLoadingSplitDetails = false;
        if (res && res.status && res.data) {
          this.splitKotMain = res.data.main || {};
          const rawItems = res.data.items || [];
          this.splitKotItems = rawItems
            .filter((i: any) => (Number(i.Remaining_Qty) || 0) > 0)
            .map((item: any) => ({
              KOT_Detail_Id: Number(item.KOT_Detail_Id),
              KOT_Id: Number(item.KOT_Id || targetKotId),
              Product_Code: item.Product_Code,
              Product_Name: item.Product_Name,
              Category_Code: item.Category_Code || '',
              Variant_Code: item.Variant_Code || '',
              Variant_Name: item.Variant_Name || '',
              Kitchen_Code: item.Kitchen_Code || '',
              Ordered_Qty: Number(item.Ordered_Qty) || 0,
              Billed_Qty: Number(item.Billed_Qty) || 0,
              Remaining_Qty: Number(item.Remaining_Qty) || 0,
              Rate: Number(item.Rate) || 0,
              Remaining_Amount: Number(item.Remaining_Amount) || 0,
              Cooking_Notes: item.Cooking_Notes || ''
            }));

          if (this.splitKotItems.length === 0) {
            this.showToast('No remaining unbilled items on this order.', TOAST_DURATION_WARNING, 'warning');
            this.closeSplitBillModal();
            return;
          }

          // Resolve occupied seats cleanly (API Floor_Seat_Status first, then Chair_Names fallback)
          const seatLabels: string[] = [];
          const apiSeats = res.data.seats || [];
          if (Array.isArray(apiSeats) && apiSeats.length > 0) {
            apiSeats.forEach((s: any) => {
              const lbl = (s.Seat_Label || (s.Seat_Number ? `S${s.Seat_Number}` : '')).toString().trim();
              if (lbl && !seatLabels.includes(lbl)) seatLabels.push(lbl);
            });
          }
          if (seatLabels.length === 0 && this.splitKotMain?.Chair_Names) {
            String(this.splitKotMain.Chair_Names).split(',').forEach((tok: string) => {
              const clean = tok.trim();
              if (clean && !seatLabels.includes(clean)) seatLabels.push(clean);
            });
          }

          if (seatLabels.length >= 2) {
            this.splitSeatBuckets = seatLabels.map((lbl, idx) => ({
              id: lbl,
              label: lbl,
              seatLabels: [lbl],
              isActiveSplit: idx === 0,
              allocations: {}
            }));
          } else {
            // Single seat or no seats tracked: provide Split 1 & Split 2 draft buckets
            const baseSeat = seatLabels.length === 1 ? [seatLabels[0]] : [];
            this.splitExtraBucketCounter = 2;
            this.splitSeatBuckets = [
              { id: 'SPLIT_1', label: seatLabels[0] ? `${seatLabels[0]} (Part 1)` : 'Split 1', seatLabels: baseSeat, isActiveSplit: true, allocations: {} },
              { id: 'SPLIT_2', label: seatLabels[0] ? `${seatLabels[0]} (Part 2)` : 'Split 2', seatLabels: [], isActiveSplit: false, allocations: {} }
            ];
          }

          this.activeSplitBucketId = this.splitSeatBuckets[0]?.id || '';
          this.safeDetectChanges();
          this.focusFirstSplitQtyInput();
        } else {
          this.showToast(res?.message || 'Could not load KOT items.', TOAST_DURATION_WARNING, 'warning');
          this.closeSplitBillModal();
        }
      },
      error: (err: any) => {
        this.isLoadingSplitDetails = false;
        this.showToast(err?.message || 'Error fetching split KOT details.', TOAST_DURATION_WARNING, 'warning');
        this.closeSplitBillModal();
      }
    });
  }

  closeSplitBillModal(): void {
    this.isSplitBillModalOpen = false;
    this.splitKotMain = null;
    this.splitKotItems = [];
    this.splitSeatBuckets = [];
    this.activeSplitBucketId = '';
    this.splitSelectedChair = '';
    this.safeDetectChanges();
  }

  selectSplitBucket(bucketId: string): void {
    this.activeSplitBucketId = bucketId;
    const b = this.splitSeatBuckets.find(x => x.id === bucketId);
    if (b) b.isActiveSplit = true;
    this.safeDetectChanges();
    this.focusFirstSplitQtyInput();
  }

  addExtraSplitBucket(): void {
    this.splitExtraBucketCounter++;
    const newId = `SPLIT_EXTRA_${this.splitExtraBucketCounter}_${Date.now().toString().slice(-3)}`;
    const newLabel = `Split ${this.splitSeatBuckets.length + 1}`;
    this.splitSeatBuckets.push({
      id: newId,
      label: newLabel,
      seatLabels: [],
      isActiveSplit: true,
      allocations: {}
    });
    this.activeSplitBucketId = newId;
    this.safeDetectChanges();
    this.focusFirstSplitQtyInput();
  }

  focusFirstSplitQtyInput(delayMs: number = 50): void {
    const attemptFocus = (forceSelectFirst: boolean) => {
      if (!this.isSplitBillModalOpen || this.isLoadingSplitDetails) return;
      const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      if (!forceSelectFirst && activeEl && activeEl.closest('.split-clean-dialog')) {
        return;
      }
      const firstInput = this.splitQtyInputs?.first?.nativeElement;
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
        firstInput.scrollIntoView({ block: 'nearest' });
      }
    };

    setTimeout(() => attemptFocus(true), delayMs);
    // Safety retry after any side panel closing animation if focus slipped outside the modal
    setTimeout(() => attemptFocus(false), Math.max(delayMs, PANEL_CLOSE_ANIMATION_MS + 40));
  }

  selectSplitInputText(event: FocusEvent): void {
    const el = event?.target as HTMLInputElement | null;
    if (el && typeof el.select === 'function') {
      setTimeout(() => el.select(), 0);
    }
  }

  onSplitQtyKeydown(event: KeyboardEvent, item: SplitSourceItem, inputEl: HTMLInputElement): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();

    const parsedVal = parseFloat(inputEl?.value ?? '');
    this.setBucketItemExactQty(item, isNaN(parsedVal) ? 0 : parsedVal);

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey) {
      if (!this.isLoadingSplitDetails && this.splitPreviewChecks.length > 0) {
        this.proceedToBillingFromSplit();
      }
      return;
    }

    if (event.shiftKey) {
      this.saveDraftBucketAndNextSeat();
      return;
    }

    setTimeout(() => {
      const inputs = (this.splitQtyInputs?.toArray() || []).map(ref => ref.nativeElement);
      if (inputs.length === 0) return;
      const curIdx = inputs.indexOf(inputEl);
      const nextIdx = (curIdx >= 0 && curIdx + 1 < inputs.length) ? (curIdx + 1) : 0;
      const targetEl = inputs[nextIdx];
      if (targetEl) {
        targetEl.focus();
        targetEl.select();
        targetEl.scrollIntoView({ block: 'nearest' });
      }
    }, 0);
  }

  onSplitModalKeydown(event: KeyboardEvent): void {
    if (this.showSweetAlert) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeSplitBillModal();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.isLoadingSplitDetails && this.splitPreviewChecks.length > 0) {
        this.proceedToBillingFromSplit();
      }
      return;
    }

    if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.saveDraftBucketAndNextSeat();
    }
  }

  get activeSplitBucket(): SplitSeatBucket | null {
    return this.splitSeatBuckets.find(b => b.id === this.activeSplitBucketId) || null;
  }

  getAllocatedQtyElsewhere(kotDetailId: number, excludeBucketId: string): number {
    let sum = 0;
    for (const b of this.splitSeatBuckets) {
      if (b.id !== excludeBucketId) {
        sum += Number(b.allocations[kotDetailId]) || 0;
      }
    }
    return Math.round(sum * 1000) / 1000;
  }

  getAvailableQtyForActiveBucket(item: SplitSourceItem): number {
    if (!item || !this.activeSplitBucketId) return 0;
    const elsewhere = this.getAllocatedQtyElsewhere(item.KOT_Detail_Id, this.activeSplitBucketId);
    return Math.max(0, Math.round((item.Remaining_Qty - elsewhere) * 1000) / 1000);
  }

  getUnassignedPoolQty(item: SplitSourceItem): number {
    let sumAll = 0;
    for (const b of this.splitSeatBuckets) {
      sumAll += Number(b.allocations[item.KOT_Detail_Id]) || 0;
    }
    return Math.max(0, Math.round((item.Remaining_Qty - sumAll) * 1000) / 1000);
  }

  getActiveBucketQty(item: SplitSourceItem): number {
    const b = this.activeSplitBucket;
    if (!b || !item) return 0;
    return Number(b.allocations[item.KOT_Detail_Id]) || 0;
  }

  getActiveBucketLineAmount(item: SplitSourceItem): number {
    const qty = this.getActiveBucketQty(item);
    return parseFloat((qty * (Number(item.Rate) || 0)).toFixed(2));
  }

  setBucketItemExactQty(item: SplitSourceItem, rawQty: number): void {
    const b = this.activeSplitBucket;
    if (!b || !item) return;
    const maxAvail = this.getAvailableQtyForActiveBucket(item);
    let nextQty = isNaN(rawQty) ? 0 : Math.round(rawQty * 1000) / 1000;
    if (nextQty < 0) nextQty = 0;
    if (nextQty > maxAvail) nextQty = maxAvail;
    if (nextQty === 0) {
      delete b.allocations[item.KOT_Detail_Id];
    } else {
      b.allocations[item.KOT_Detail_Id] = nextQty;
      b.isActiveSplit = true;
    }
    this.safeDetectChanges();
  }

  updateSplitItemQty(item: SplitSourceItem, delta: number): void {
    const current = this.getActiveBucketQty(item);
    this.setBucketItemExactQty(item, current + delta);
  }

  setSplitItemQty(item: SplitSourceItem, event: any): void {
    const val = parseFloat(event?.target?.value);
    this.setBucketItemExactQty(item, isNaN(val) ? 0 : val);
  }

  toggleHalfQtyForActiveBucket(item: SplitSourceItem): void {
    const current = this.getActiveBucketQty(item);
    const maxAvail = this.getAvailableQtyForActiveBucket(item);
    if (current > 0) {
      this.setBucketItemExactQty(item, Math.min(maxAvail, Math.round((current + 0.5) * 1000) / 1000));
    } else {
      this.setBucketItemExactQty(item, Math.min(maxAvail, 0.5));
    }
  }

  clearActiveSplitBucket(): void {
    const b = this.activeSplitBucket;
    if (!b) return;
    b.allocations = {};
    this.safeDetectChanges();
  }

  saveDraftBucketAndNextSeat(): void {
    const currentBucket = this.activeSplitBucket;
    if (currentBucket) {
      currentBucket.isActiveSplit = true;
    }
    // Find next untouched seat (bucket with 0 allocated items) so cashier steps cleanly S1 -> S2 -> ...
    const nextSeat = this.splitSeatBuckets.find(b =>
      b.id !== this.activeSplitBucketId && this.getBucketSummary(b).totalQty === 0
    );
    if (nextSeat) {
      this.activeSplitBucketId = nextSeat.id;
      this.showToast(`Draft saved for ${currentBucket?.label}. Select items for ${nextSeat.label}, or click "Next: Billing" below.`, 2500, 'info');
    } else {
      this.showToast(`Draft cached for ${currentBucket?.label}. Click "Next: Go to Billing" to settle sequentially.`, 2500, 'success');
    }
    this.safeDetectChanges();
    this.focusFirstSplitQtyInput();
  }

  getBucketSummary(bucket: SplitSeatBucket): { itemCount: number; totalQty: number; subTotal: number } {
    let itemCount = 0;
    let totalQty = 0;
    let subTotal = 0;
    for (const item of this.splitKotItems) {
      const q = Number(bucket.allocations[item.KOT_Detail_Id]) || 0;
      if (q > 0) {
        itemCount++;
        totalQty = Math.round((totalQty + q) * 1000) / 1000;
        subTotal += parseFloat((q * item.Rate).toFixed(2));
      }
    }
    return { itemCount, totalQty, subTotal: parseFloat(subTotal.toFixed(2)) };
  }

  get remainingUnallocatedSummary(): { itemCount: number; totalQty: number; subTotal: number; seatLabels: string[]; label: string } {
    let itemCount = 0;
    let totalQty = 0;
    let subTotal = 0;
    for (const item of this.splitKotItems) {
      const rem = this.getUnassignedPoolQty(item);
      if (rem > 0) {
        itemCount++;
        totalQty = Math.round((totalQty + rem) * 1000) / 1000;
        subTotal += parseFloat((rem * item.Rate).toFixed(2));
      }
    }
    const untouchedSeats: string[] = [];
    for (const b of this.splitSeatBuckets) {
      if (this.getBucketSummary(b).totalQty === 0 && b.seatLabels.length > 0) {
        b.seatLabels.forEach(s => {
          if (!untouchedSeats.includes(s)) untouchedSeats.push(s);
        });
      }
    }
    return {
      itemCount,
      totalQty,
      subTotal: parseFloat(subTotal.toFixed(2)),
      seatLabels: untouchedSeats,
      label: untouchedSeats.length > 0 ? untouchedSeats.join(', ') : 'Remaining'
    };
  }

  get splitPreviewChecks(): SplitCheckQueueItem[] {
    const kotId = Number(this.splitKotMain?.KOT_Id || this.currentKotId || 0);
    const checks: SplitCheckQueueItem[] = [];
    const untouchedSeats: string[] = [];

    // 1. Add each seat/group bucket that has > 0 allocated items
    for (const b of this.splitSeatBuckets) {
      const itemsForBucket: SplitCheckLineItem[] = [];
      for (const item of this.splitKotItems) {
        const q = Number(b.allocations[item.KOT_Detail_Id]) || 0;
        if (q > 0) {
          itemsForBucket.push({
            KOT_Detail_Id: item.KOT_Detail_Id,
            Product_Code: item.Product_Code,
            Product_Name: item.Product_Name,
            Category_Code: item.Category_Code,
            Variant_Code: item.Variant_Code,
            Variant_Name: item.Variant_Name,
            Kitchen_Code: item.Kitchen_Code,
            Qty: q,
            Rate: item.Rate,
            Amount: parseFloat((q * item.Rate).toFixed(2))
          });
        }
      }
      if (itemsForBucket.length > 0) {
        checks.push({
          checkIndex: checks.length + 1,
          label: b.label,
          seatLabels: [...b.seatLabels],
          guestCount: Math.max(1, b.seatLabels.length),
          idempotencyKey: `DRAFT-${kotId}-${checks.length + 1}`,
          isRemainderBucket: false,
          items: itemsForBucket
        });
      } else if (b.seatLabels.length > 0) {
        b.seatLabels.forEach(s => {
          if (!untouchedSeats.includes(s)) untouchedSeats.push(s);
        });
      }
    }

    // 2. Gather ALL unallocated remainder items (Zero-Sum Partition Guarantee)
    const remainingItems: SplitCheckLineItem[] = [];
    for (const item of this.splitKotItems) {
      const rem = this.getUnassignedPoolQty(item);
      if (rem > 0) {
        remainingItems.push({
          KOT_Detail_Id: item.KOT_Detail_Id,
          Product_Code: item.Product_Code,
          Product_Name: item.Product_Name,
          Category_Code: item.Category_Code,
          Variant_Code: item.Variant_Code,
          Variant_Name: item.Variant_Name,
          Kitchen_Code: item.Kitchen_Code,
          Qty: rem,
          Rate: item.Rate,
          Amount: parseFloat((rem * item.Rate).toFixed(2))
        });
      }
    }

    if (remainingItems.length > 0) {
      const remLabel = untouchedSeats.length > 0 ? untouchedSeats.join(', ') : (checks.length > 0 ? 'Remaining' : 'Full Order');
      checks.push({
        checkIndex: checks.length + 1,
        label: remLabel,
        seatLabels: [...untouchedSeats],
        guestCount: Math.max(1, untouchedSeats.length),
        idempotencyKey: `DRAFT-${kotId}-${checks.length + 1}`,
        isRemainderBucket: true,
        items: remainingItems
      });
    } else if (untouchedSeats.length > 0 && checks.length > 0) {
      // Every item was manually assigned to e.g. S1 & S2, leaving S3 & S4 with 0 items:
      // Attach S3, S4 seat release to the last check so all table seats clear cleanly!
      const last = checks[checks.length - 1];
      last.seatLabels = [...last.seatLabels, ...untouchedSeats];
      last.guestCount = Math.max(1, last.seatLabels.length);
    }

    return checks;
  }

  getCheckSubTotal(check: SplitCheckQueueItem): number {
    return parseFloat((check?.items || []).reduce((s, i) => s + (Number(i.Amount) || 0), 0).toFixed(2));
  }

  proceedToBillingFromSplit(): void {
    const rawChecks = this.splitPreviewChecks;
    if (!rawChecks || rawChecks.length === 0) {
      this.showToast('No items available to bill.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const kotMain = this.splitKotMain || {};
    const kotId = Number(kotMain.KOT_Id || this.currentKotId);
    const checks = rawChecks.map((chk, idx) => ({
      ...chk,
      idempotencyKey: this.generateSplitIdempotencyKey(kotId, idx + 1)
    }));
    const tableCode = (kotMain.Table_Code || this.selectedTableCode || '').toString();
    const matchedTbl = (this.floorTables || []).find((t: any) => t.Table_Code === tableCode);
    const tableName = (kotMain.Table_Name || matchedTbl?.Table_Name || tableCode || 'Table').toString();

    this.splitQueueState = {
      kotId,
      kotNo: kotMain.KOT_No || String(kotId),
      tableCode,
      tableName,
      subBillGroup: kotMain.Sub_Bill_Group || this.selectedSubBillGroup || 'A',
      customerCode: kotMain.Customer_Code || this.selectedCustomerCode || '',
      customerName: kotMain.Customer_Name || this.selectedCustomerName || 'Walk-In',
      customerPhone: kotMain.Mobile_No || this.selectedCustomerPhone || '',
      orderType: kotMain.Order_Type || 'Dine In',
      totalChecksInitial: checks.length,
      completedChecksCount: 0,
      checks
    };

    this.persistSplitQueueState();
    this.closeSplitBillModal();
    this.loadSplitCheckIntoBillingCart(checks[0]);
  }

  loadSplitCheckIntoBillingCart(check: SplitCheckQueueItem): void {
    if (!this.splitQueueState || !check) return;

    this.currentKotId = this.splitQueueState.kotId;
    this.orderType = ORDER_TYPE_DINE_IN;
    this.isDirectBillFlow = false;
    this.isTakeAwayPayFirstFlow = false;
    this.isCheckoutMode = true;
    this.isPrintReceiptAfterSave = true;

    this.selectedTableCode = this.splitQueueState.tableCode;
    this.selectedSubBillGroup = this.splitQueueState.subBillGroup || 'A';
    const baseTbl = (this.floorTables || []).find((t: any) => t.Table_Code === this.splitQueueState!.tableCode);
    const tblDisplay = baseTbl ? `${baseTbl.Floor_Name ? baseTbl.Floor_Name + ' - ' : ''}${baseTbl.Table_Name}` : this.splitQueueState.tableName;
    this.selectedTableName = `${tblDisplay} · Split [${check.label}]`;
    this.kotGuestCount = check.guestCount || 1;
    this.selectedSeats = (check.seatLabels || [])
      .map(s => parseInt(s.includes(':') ? s.split(':')[1].replace(/\D/g, '') : s.replace(/\D/g, ''), 10))
      .filter(n => !isNaN(n) && n > 0);

    this.selectedCustomerCode = this.splitQueueState.customerCode || '';
    this.selectedCustomerName = this.splitQueueState.customerName || 'Walk-In';
    this.kotCustomerMobile = this.splitQueueState.customerPhone || '';
    this.customerSearch = this.selectedCustomerName && this.selectedCustomerName !== 'Walk-In'
      ? `Customer Name : ${this.selectedCustomerName}`
      : '';

    // Reset per-sub-bill discounts/charges so each split bill calculates cleanly
    this.discountAmount = 0;
    this.discountNote = '';
    this.addChargeAmount = 0;
    this.addChargeNote = '';
    this.isServiceChargeOverridden = false;
    this.overriddenServiceCharge = 0;
    this.isDeliveryChargeOverridden = false;
    this.overriddenDeliveryCharge = 0;

    // Map items via standard mapKotItemsToCart so REAL product GST / HSN / Inclusive rules apply!
    const rawForCart = check.items.map(i => ({
      KOT_Detail_Id: i.KOT_Detail_Id,
      Product_Code: i.Product_Code,
      Product_Name: i.Product_Name,
      Category_Code: i.Category_Code || '',
      Variant_Code: i.Variant_Code || '',
      Variant_Name: i.Variant_Name || '',
      Kitchen_Code: i.Kitchen_Code || '',
      qty: Number(i.Qty),
      Selling_Price: Number(i.Rate),
      KOT_Id: this.splitQueueState!.kotId,
      KOT_No: this.splitQueueState!.kotNo,
      Sub_KOT_No: 1
    }));

    this.cart = this.mapKotItemsToCart(rawForCart, true);
    this.updateCartQtyMap();
    this.invalidateCartGroupsCache();

    this.closeSidePanel();
    this.isTableViewActive = false;
    this.showPaymentOptions = false;
    this.showInCartPaymentPanel = false;

    // Open standard Billing In-Cart Payment Panel pre-loaded with this check's real grandTotal
    this.onPayClick();
    this.safeDetectChanges();
  }

  saveCurrentSplitCheckPayment(paymentMode: string): void {
    const qState = this.splitQueueState;
    const currentCheck = this.activeSplitCheck;
    if (!qState || !currentCheck) return;
    if (this.isSavingSplitBill) return;

    // Capture immutable print & calculation snapshot synchronously BEFORE advancing queue (Rule 4.1)
    const cachedCartForPrint = this.cart.map((i: any) => ({ ...i }));
    const cachedSubTotal = parseFloat((this.subTotal || 0).toFixed(2));
    const cachedGstAmount = parseFloat((this.gstAmount || 0).toFixed(2));
    const cachedServiceCharge = parseFloat((this.serviceChargeAmount || 0).toFixed(2));
    const cachedDeliveryCharge = parseFloat((this.deliveryChargeAmount || 0).toFixed(2));
    const cachedAddCharge = parseFloat((this.addChargeAmount || 0).toFixed(2));
    const cachedDiscountAmount = parseFloat((this.effectiveDiscountAmount || 0).toFixed(2));
    const cachedRoundOff = parseFloat((this.roundOff || 0).toFixed(2));
    const cachedGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
    const cachedBranchCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cachedCustomerName = this.selectedCustomerName || qState.customerName || 'Walk-In';
    const cachedCustomerPhone = this.selectedCustomerPhone || this.kotCustomerMobile || qState.customerPhone || '';
    const cachedWaiterName = this.selectedWaiterName || this.currentCashierName || 'admin';
    const cachedPrintReceipt = this.isPrintReceiptAfterSave;
    const chairNamesCsv = currentCheck.seatLabels.join(',');

    const splitItemsPayload = this.cart.map((i: any) => {
      const rate = Number(i.Selling_Price) || 0;
      const qty = Number(i.qty) || 0;
      const amt = parseFloat((rate * qty).toFixed(2));
      const gstPct = this.getItemGstRate(i);
      let itemTax = 0;
      if (gstPct > 0) {
        itemTax = this.gstInclusiveSetting
          ? parseFloat((amt - (amt / (1 + (gstPct / 100)))).toFixed(2))
          : parseFloat((amt * (gstPct / 100)).toFixed(2));
      }
      return {
        KOT_Detail_Id: i.KOT_Detail_Id || null,
        Product_Code: i.Product_Code,
        Product_Name: i.Product_Name,
        Variant_Code: i.Variant_Code || null,
        Variant_Name: i.Variant_Name || null,
        Category_Code: i.Category_Code || null,
        Kitchen_Code: i.Kitchen_Code || null,
        Qty: qty,
        Rate: rate,
        Amount: amt,
        Tax_Percentage: gstPct,
        Tax_Amount: itemTax
      };
    });

    const payload = {
      Parent_KOT_Id: qState.kotId,
      Split_Items: splitItemsPayload,
      Discount_Percentage: cachedSubTotal > 0 ? parseFloat(((cachedDiscountAmount / cachedSubTotal) * 100).toFixed(2)) : 0,
      Discount_Amount: cachedDiscountAmount,
      Discount_Note: this.discountNote || null,
      Add_Charge: cachedAddCharge,
      Add_Charge_Note: this.addChargeNote || null,
      Service_Charge: cachedServiceCharge,
      Service_Charge_Note: this.serviceChargeNote || null,
      Delivery_Charge: cachedDeliveryCharge,
      Delivery_Charge_Note: this.deliveryChargeNote || null,
      Tax_Amount: cachedGstAmount,
      Round_Off: cachedRoundOff,
      Paid_Amount: cachedGrandTotal,
      Payment_Mode: paymentMode,
      Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT') ? this.buildSplitPaymentReference() : '',
      Tenders: this.buildTendersPayload(paymentMode, cachedGrandTotal),
      Remarks: `Split Bill (${currentCheck.label}) - Table ${qState.tableName}`,
      Chair_Names: chairNamesCsv || null,
      Guest_Count: currentCheck.guestCount || 1,
      Idempotency_Key: currentCheck.idempotencyKey,
      Till_Code: this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || 'C00001',
      Shift_Id: this.activeShift?.Shift_Id || this.tillShiftService?.storedShiftId || null,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || null,
      Created_By: this.currentCashierCode || 'admin'
    };

    this.isSavingSplitBill = true;
    this.posService.saveSplitSubBill(payload).subscribe({
      next: (res: any) => {
        if (!res || res.status === false) {
          this.isSavingSplitBill = false;
          this.showInCartPaymentPanel = true;
          this.showToast(res?.message || 'Could not process split bill.', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }

        const row = (Array.isArray(res.data) ? res.data[0] : res.data) || {};
        const billNo = row.Bill_No || row.bill_no || '';
        const billId = row.Bill_Id || row.bill_id || null;
        const backendNetAmt = parseFloat(row.Net_Amount || row.net_amount);
        const finalGrandTotal = !isNaN(backendNetAmt) ? backendNetAmt : cachedGrandTotal;

        // Sound & counter updates
        if (this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode)) {
          this.playSuccessSound(true);
        }
        this.todayCounterBillCount++;
        this.refreshClassicLastBillSoon();
        this.loadTodayCounterBillCount();

        // Build receipt print snapshot for THIS split bill from Branch_Master
        const branchProfile = this.buildBranchProfile(cachedBranchCode);

        const printSnapshot = {
          branchCode: cachedBranchCode,
          kotId: qState.kotId,
          billId: billId,
          billNo: billNo,
          orderNo: billNo,
          Bill_No: billNo,
          kotNo: formatKotLast6Digits(qState.kotNo),
          cart: cachedCartForPrint,
          subTotal: cachedSubTotal,
          gstAmount: cachedGstAmount,
          receiptServiceCharge: cachedServiceCharge,
          grandTotal: finalGrandTotal,
          receiptGrandTotal: finalGrandTotal,
          discountAmount: cachedDiscountAmount,
          orderType: 'Dine In',
          tableName: `${qState.tableName} (${currentCheck.label})`,
          customerName: cachedCustomerName,
          customer: cachedCustomerName,
          customerPhone: cachedCustomerPhone,
          waiterName: cachedWaiterName,
          cashierName: this.currentCashierName || 'admin',
          branchProfile,
          tillCode: resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Code') || this.activeTillCode),
          tillName: resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Code') || this.activeTillCode),
          paymentMode: paymentMode,
          tokenNumber: this.currentTokenNumber,
          dateStr: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        };

        // Dequeue current split check immediately
        qState.checks.shift();
        qState.completedChecksCount = (qState.completedChecksCount || 0) + 1;
        if (qState.checks.length > 0) {
          this.persistSplitQueueState();
        } else {
          this.clearPersistedSplitQueue(qState.kotId);
        }

        // Refresh floor tables & seat statuses in background
        this.loadSeatStatuses();
        this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
        this.reloadProductsSilently();

        // Dispatch Receipt Print + Advance Queue cleanly
        this.showInCartPaymentPanel = false;
        if (cachedPrintReceipt) {
          if (this.receiptPrintModeSetting === 'DIRECT') {
            this.enqueueSplitReceiptPrint(printSnapshot);
            this.advanceSplitBillingQueue(billNo, currentCheck.label);
          } else {
            this.isSavingSplitBill = false;
            this.currentPrintData = { ...printSnapshot };
            this.previewOrderId = qState.kotId;
            this.lastOrderId = billNo;
            this.isPrintFromSplitQueue = true;
            this.openPrintReceiptModal();
          }
        } else {
          this.advanceSplitBillingQueue(billNo, currentCheck.label);
        }
      },
      error: (err: any) => {
        this.isSavingSplitBill = false;
        this.showInCartPaymentPanel = true;
        console.error('SaveSplitSubBill failed:', err);
        this.showToast(err?.error?.message || err?.message || 'Error processing split bill.', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  private enqueueSplitReceiptPrint(printSnapshot: any): void {
    this.splitPrintQueue$.next(() => new Observable<void>(observer => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(safetyTimer);
        observer.next();
        observer.complete();
      };
      const safetyTimer = setTimeout(finish, 8000);
      try {
        this.triggerDirectReceiptPrintFromCache({
          ...printSnapshot,
          onPrintDone: finish
        });
      } catch (err) {
        console.error('[SPLIT-PRINT] Failed to dispatch split receipt print:', err);
        finish();
      }
    }));
  }

  advanceSplitBillingQueue(lastBillNo?: string, lastLabel?: string): void {
    const qState = this.splitQueueState;
    if (!qState || qState.checks.length === 0) {
      this.isSavingSplitBill = false;
      const totalDone = qState?.totalChecksInitial || 1;
      const tblName = qState?.tableName || '';
      this.splitQueueState = null;
      this.clearPersistedSplitQueue(qState?.kotId);
      this.newOrder();
      this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
      this.loadSeatStatuses();
      this.showToast(`🎉 All ${totalDone} split bills completed for Table ${tblName}!`, 4500, 'success');
      return;
    }

    const nextCheck = qState.checks[0];
    const nextIdx = (qState.completedChecksCount || 0) + 1;

    // If next check is the final remainder check AND more time may have elapsed (waiter might have added items),
    // sync live unbilled items from backend so no newly added waiter KOT items get missed!
    if (nextCheck.isRemainderBucket && qState.checks.length === 1) {
      this.posService.getSplitKOTDetails(qState.kotId).subscribe({
        next: (res: any) => {
          if (res && res.status && res.data && Array.isArray(res.data.items)) {
            const liveRem = res.data.items
              .filter((i: any) => (Number(i.Remaining_Qty) || 0) > 0)
              .map((i: any) => ({
                KOT_Detail_Id: Number(i.KOT_Detail_Id),
                Product_Code: i.Product_Code,
                Product_Name: i.Product_Name,
                Category_Code: i.Category_Code || '',
                Variant_Code: i.Variant_Code || '',
                Variant_Name: i.Variant_Name || '',
                Kitchen_Code: i.Kitchen_Code || '',
                Qty: Number(i.Remaining_Qty),
                Rate: Number(i.Rate),
                Amount: parseFloat((Number(i.Remaining_Qty) * Number(i.Rate)).toFixed(2))
              }));
            if (liveRem.length > 0) {
              nextCheck.items = liveRem;
              this.persistSplitQueueState();
            }
          }
          this.isSavingSplitBill = false;
          this.loadSplitCheckIntoBillingCart(nextCheck);
          this.showToast(`✅ Bill #${lastBillNo || ''} (${lastLabel || ''}) settled! Now billing ${nextIdx}/${qState.totalChecksInitial}: ${nextCheck.label}`, 3500, 'success');
        },
        error: () => {
          this.isSavingSplitBill = false;
          this.loadSplitCheckIntoBillingCart(nextCheck);
          this.showToast(`✅ Bill #${lastBillNo || ''} (${lastLabel || ''}) settled! Now billing ${nextIdx}/${qState.totalChecksInitial}: ${nextCheck.label}`, 3500, 'success');
        }
      });
    } else {
      this.isSavingSplitBill = false;
      this.loadSplitCheckIntoBillingCart(nextCheck);
      this.showToast(`✅ Bill #${lastBillNo || ''} (${lastLabel || ''}) settled! Now billing ${nextIdx}/${qState.totalChecksInitial}: ${nextCheck.label}`, 3500, 'success');
    }
  }

  exitSplitBillingQueue(): void {
    const qState = this.splitQueueState;
    if (!qState) return;
    const completed = qState.completedChecksCount || 0;
    const msg = completed > 0
      ? `${completed} split bill(s) already settled. Remaining items stay active on Table ${qState.tableName} (PARTIAL_BILLED). Exit split queue?`
      : `Cancel split billing draft for Table ${qState.tableName}? No bills were saved yet.`;

    this.openSweetAlert({
      title: 'Exit Split Billing Queue?',
      text: msg,
      icon: 'warning',
      confirmText: 'Yes, Exit Split Queue',
      cancelText: 'Continue Billing',
      onConfirm: () => {
        this.clearPersistedSplitQueue(qState.kotId);
        this.splitQueueState = null;
        this.newOrder();
        this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
        this.loadSeatStatuses();
      }
    });
  }

  reloadActiveKotAfterSplit(kotId: number): void {
    if (!kotId) return;
    this.posService.getSplitKOTDetails(kotId).subscribe({
      next: (res: any) => {
        if (res && res.status && res.data) {
          const remItems = (res.data.items || []).filter((i: any) => (Number(i.Remaining_Qty) || 0) > 0);
          const mapped = remItems.map((i: any) => ({
            KOT_Detail_Id: i.KOT_Detail_Id,
            Product_Code: i.Product_Code,
            Product_Name: i.Product_Name,
            Category_Code: i.Category_Code,
            Variant_Code: i.Variant_Code,
            Variant_Name: i.Variant_Name,
            Kitchen_Code: i.Kitchen_Code,
            qty: Number(i.Remaining_Qty),
            Selling_Price: Number(i.Rate)
          }));
          this.cart = this.mapKotItemsToCart(mapped, true);
          this.updateCartQtyMap();
          this.invalidateCartGroupsCache();
          this.safeDetectChanges();
        }
      }
    });
  }
  */

  // ═════════════════════════════════════════════════════════════════════
  // MERGE TABLE BILLING (Cross-Table / Multi-KOT -> Billing Screen Flow) [DISABLED]
  // ═════════════════════════════════════════════════════════════════════

  /* [DISABLED Merge Table Billing Functionality]
  get isMergeBillActive(): boolean {
    return !!(
      this.mergeBillState &&
      this.mergeBillState.leadKotId > 0 &&
      Array.isArray(this.mergeBillState.childKotIds) &&
      this.mergeBillState.childKotIds.length > 0
    );
  }

  get filteredMergeableKots(): MergeableKotSummary[] {
    const q = (this.mergeSearchQuery || '').trim().toLowerCase();
    const list = this.mergeableKotsList || [];
    if (!q) return list;
    return list.filter(k =>
      (k.Table_Name || '').toLowerCase().includes(q) ||
      (k.Table_Code || '').toLowerCase().includes(q) ||
      (k.Floor_Name || '').toLowerCase().includes(q) ||
      (k.KOT_No || '').toLowerCase().includes(q) ||
      (k.Sub_Bill_Group || '').toLowerCase().includes(q) ||
      `party ${(k.Sub_Bill_Group || 'a').toLowerCase()}`.includes(q) ||
      (k.Chair_Names || '').toLowerCase().includes(q) ||
      (k.Customer_Name || '').toLowerCase().includes(q)
    );
  }

  private resolveFriendlyTableName(tableCode: any, backendTableName?: any): string {
    const code = (tableCode || '').toString().trim();
    const rawName = (backendTableName || '').toString().trim();
    if (rawName && rawName !== code) return rawName;
    if (code && Array.isArray(this.floorTables)) {
      const match = this.floorTables.find((t: any) => (t.Table_Code || '').toString().trim() === code);
      if (match?.Table_Name) return String(match.Table_Name).trim();
    }
    return rawName || code || 'Table';
  }

  formatMergePartyLabel(tableName: string, partyGroup?: string): string {
    const tbl = (tableName || 'Table').trim();
    const grp = (partyGroup || 'A').trim().toUpperCase();
    return `${tbl} (Party ${grp})`;
  }

  formatMultiKotDisplay(kotNos: string[]): string {
    if (!Array.isArray(kotNos) || kotNos.length === 0) return '';
    const formatted = kotNos.map(n => formatKotLast6Digits(n)).filter(Boolean);
    if (formatted.length <= 3) return formatted.join(', ');
    return `${formatted.slice(0, 2).join(', ')} (+${formatted.length - 2} KOTs)`;
  }

  openMergeBillModal(leadKotId?: number): void {
    const targetKotId = Number(leadKotId || this.currentKotId || this.mergeBillState?.leadKotId || 0);
    if (!targetKotId) {
      this.showToast('Please select or open an active lead table order first.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    if (this.isSplitQueueActive) {
      this.showToast('Please finish or exit the active Split Billing queue first.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const preselectedIds = (this.mergeBillState && this.mergeBillState.leadKotId === targetKotId)
      ? [...this.mergeBillState.childKotIds]
      : [];

    this.clearBarcodeFocusTimeouts();
    this.clearFastFocusTimeouts();
    this.isLoadingMergeKots = true;
    this.isLoadingMergePreview = false;
    this.isMergeBillModalOpen = true;
    this.mergeLeadKot = null;
    this.mergeableKotsList = [];
    this.selectedMergeKotIds = preselectedIds;
    this.mergeSearchQuery = '';
    this.safeDetectChanges();

    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    forkJoin({
      leadRes: this.posService.getSplitKOTDetails(targetKotId).pipe(catchError(() => of(null))),
      mergeableRes: this.posService.getActiveMergeableKots(branch, targetKotId)
    }).subscribe({
      next: ({ leadRes, mergeableRes }: { leadRes: any; mergeableRes: any }) => {
        this.isLoadingMergeKots = false;
        if (mergeableRes && mergeableRes.status) {
          this.mergeableKotsList = (mergeableRes.data || []).map((k: any) => ({
            ...k,
            KOT_Id: Number(k.KOT_Id),
            Table_Name: this.resolveFriendlyTableName(k.Table_Code, k.Table_Name),
            Item_Count: Number(k.Item_Count) || 0,
            Total_Amount: Number(k.Total_Amount) || 0
          }));
          // Prune preselected IDs that are no longer active/mergeable
          const validIds = new Set(this.mergeableKotsList.map(k => k.KOT_Id));
          this.selectedMergeKotIds = this.selectedMergeKotIds.filter(id => validIds.has(id));
        } else {
          this.showToast(mergeableRes?.message || 'Could not load active mergeable orders.', TOAST_DURATION_WARNING, 'warning');
        }

        const leadMain = leadRes?.data?.main;
        const leadItems: any[] = leadRes?.data?.items || [];
        if (leadMain) {
          const remQty = leadItems.reduce((sum, it) => sum + (Number(it.Remaining_Qty) || 0), 0);
          const remAmt = leadItems.reduce((sum, it) => sum + (Number(it.Remaining_Amount) || ((Number(it.Remaining_Qty) || 0) * (Number(it.Rate) || 0))), 0);
          const leadTCode = leadMain.Table_Code || this.selectedTableCode || '';
          this.mergeLeadKot = {
            KOT_Id: Number(leadMain.KOT_Id || targetKotId),
            KOT_No: leadMain.KOT_No || String(targetKotId),
            Table_Code: leadTCode,
            Table_Name: this.resolveFriendlyTableName(leadTCode, leadMain.Table_Name || this.selectedTableName),
            Chair_Names: leadMain.Chair_Names || '',
            Sub_Bill_Group: leadMain.Sub_Bill_Group || 'A',
            Customer_Code: leadMain.Customer_Code || '',
            Customer_Name: leadMain.Customer_Name || '',
            Mobile_No: leadMain.Mobile_No || '',
            Guest_Count: Number(leadMain.Guest_Count) || 1,
            Item_Count: remQty > 0 ? remQty : (Number(leadMain.Total_Remaining_Qty) || 0),
            Total_Amount: parseFloat(remAmt.toFixed(2))
          };
        } else {
          const fallbackLead = (this.rawKotRecords || []).find((k: any) => Number(k.KOT_Id) === targetKotId);
          const leadTCode = fallbackLead?.Table_Code || this.selectedTableCode || '';
          this.mergeLeadKot = {
            KOT_Id: targetKotId,
            KOT_No: fallbackLead?.KOT_No || String(targetKotId),
            Table_Code: leadTCode,
            Table_Name: this.resolveFriendlyTableName(leadTCode, fallbackLead?.Table_Name || this.selectedTableName),
            Sub_Bill_Group: fallbackLead?.Sub_Bill_Group || this.selectedSubBillGroup || 'A',
            Guest_Count: Number(fallbackLead?.Guest_Count) || this.kotGuestCount || 1,
            Item_Count: Number(fallbackLead?.Item_Count) || this.totalCartQty || this.cart.length,
            Total_Amount: Number(fallbackLead?.Total_Amount) || Number(this.subTotal) || Number(this.grandTotal) || 0
          };
        }
        this.safeDetectChanges();
        const attemptMergeFocus = (forceFocus: boolean) => {
          if (!this.isMergeBillModalOpen || this.isLoadingMergeKots) return;
          const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
          if (!forceFocus && activeEl && activeEl.closest('.merge-clean-dialog')) return;
          this.mergeSearchInput?.nativeElement?.focus();
        };
        setTimeout(() => attemptMergeFocus(true), 60);
        setTimeout(() => attemptMergeFocus(false), PANEL_CLOSE_ANIMATION_MS + 40);
      },
      error: (err: any) => {
        this.isLoadingMergeKots = false;
        this.showToast(err?.message || 'Error loading active mergeable orders.', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  closeMergeBillModal(): void {
    this.isMergeBillModalOpen = false;
    this.isLoadingMergePreview = false;
    this.mergeLeadKot = null;
    this.mergeableKotsList = [];
    this.selectedMergeKotIds = [];
    this.mergeSearchQuery = '';
    this.safeDetectChanges();
  }

  clearMergeSelection(): void {
    this.selectedMergeKotIds = [];
    this.safeDetectChanges();
  }

  toggleMergeKotSelection(kotId: number): void {
    const idNum = Number(kotId);
    const idx = this.selectedMergeKotIds.indexOf(idNum);
    if (idx >= 0) {
      this.selectedMergeKotIds.splice(idx, 1);
    } else {
      this.selectedMergeKotIds.push(idNum);
    }
    this.safeDetectChanges();
  }

  get selectedMergeChildKots(): MergeableKotSummary[] {
    return (this.mergeableKotsList || []).filter(k => this.selectedMergeKotIds.includes(Number(k.KOT_Id)));
  }

  get selectedChildMergeTotal(): number {
    return parseFloat(this.selectedMergeChildKots.reduce((sum, k) => sum + (Number(k.Total_Amount) || 0), 0).toFixed(2));
  }

  get selectedChildMergeItemCount(): number {
    return parseFloat(this.selectedMergeChildKots.reduce((sum, k) => sum + (Number(k.Item_Count) || 0), 0).toFixed(3));
  }

  get leadKotTotal(): number {
    return parseFloat((Number(this.mergeLeadKot?.Total_Amount) || 0).toFixed(2));
  }

  get leadKotItemCount(): number {
    return parseFloat((Number(this.mergeLeadKot?.Item_Count) || 0).toFixed(3));
  }

  get mergedTotalItemCount(): number {
    return parseFloat((this.leadKotItemCount + this.selectedChildMergeItemCount).toFixed(3));
  }

  get mergedTotalTableCount(): number {
    return (this.mergeLeadKot ? 1 : 0) + this.selectedMergeChildKots.length;
  }

  get consolidatedBillTotal(): number {
    return parseFloat((this.leadKotTotal + this.selectedChildMergeTotal).toFixed(2));
  }

  // Step 2: Loads ALL remaining unbilled items from Lead + selected Child KOTs into
  // the standard POS Billing Cart & opens the In-Cart Payment Panel (full GST, discounts,
  // service charge, tenders, and direct receipt printing). Zero DB mutation until payment!
  proceedMergeToBilling(): void {
    if (!this.mergeLeadKot?.KOT_Id) {
      this.showToast('Lead table order not found.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if (this.selectedMergeKotIds.length === 0) {
      this.showToast('Select at least one additional table to merge.', TOAST_DURATION_WARNING, 'warning');
      return;
    }
    if (this.leadKotItemCount <= 0) {
      this.showToast('Lead table has no unbilled items remaining to merge.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const leadId = Number(this.mergeLeadKot.KOT_Id);
    const childIds = [...this.selectedMergeKotIds];
    const allIds = [leadId, ...childIds];

    this.isLoadingMergePreview = true;
    this.safeDetectChanges();

    this.posService.getMergePreviewDetails(branch, allIds).subscribe({
      next: (res: any) => {
        this.isLoadingMergePreview = false;
        if (!res || !res.status || !res.data) {
          this.showToast(res?.message || 'Unable to load merged order items.', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }

        const mains: any[] = res.data.mains || [];
        const items: any[] = res.data.items || [];

        const returnedKotIds = new Set(mains.map(m => Number(m.KOT_Id)));
        const missingSelected = allIds.filter(id => !returnedKotIds.has(id));
        if (missingSelected.length > 0 || items.length === 0) {
          this.showToast('One or more selected tables were already settled or updated. Refreshing list...', TOAST_DURATION_WARNING, 'warning');
          this.openMergeBillModal(leadId);
          return;
        }

        const leadMain = mains.find(m => Number(m.KOT_Id) === leadId) || this.mergeLeadKot;
        const childMains = mains.filter(m => Number(m.KOT_Id) !== leadId);

        const leadTableName = this.resolveFriendlyTableName(leadMain.Table_Code, leadMain.Table_Name);
        const leadPartyGroup = (leadMain.Sub_Bill_Group || 'A').toString().trim().toUpperCase();
        const leadPartyLabel = this.formatMergePartyLabel(leadTableName, leadPartyGroup);

        const childTableNames: string[] = [];
        const childPartyLabels: string[] = [];
        childMains.forEach(m => {
          const tName = this.resolveFriendlyTableName(m.Table_Code, m.Table_Name);
          const pGrp = (m.Sub_Bill_Group || 'A').toString().trim().toUpperCase();
          if (tName && !childTableNames.includes(tName)) {
            childTableNames.push(tName);
          }
          childPartyLabels.push(this.formatMergePartyLabel(tName || 'Order', pGrp));
        });

        const combinedLabel = [leadPartyLabel, ...childPartyLabels].join(' + ');
        const compactTableHeader = childPartyLabels.length <= 2
          ? `Merged: ${combinedLabel}`
          : `Merged: ${leadPartyLabel} + ${childPartyLabels.length} parties`;
        const totalGuests = mains.reduce((s, m) => s + (Number(m.Guest_Count) || 1), 0) || 1;

        this.mergeBillState = {
          leadKotId: leadId,
          leadKotNo: leadMain.KOT_No || String(leadId),
          leadTableCode: (leadMain.Table_Code || this.selectedTableCode || '').toString(),
          leadTableName,
          leadPartyGroup,
          childKotIds: childMains.map(m => Number(m.KOT_Id)),
          childTableNames,
          childPartyLabels,
          combinedTableLabel: combinedLabel,
          allKotNos: mains.map(m => m.KOT_No || String(m.KOT_Id)),
          totalTablesCount: mains.length,
          totalGuestCount: totalGuests,
          customerCode: leadMain.Customer_Code || this.selectedCustomerCode || '',
          customerName: leadMain.Customer_Name || this.selectedCustomerName || 'Walk-In',
          customerPhone: leadMain.Mobile_No || this.kotCustomerMobile || '',
          idempotencyKey: `MRG-${leadId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        };

        // Ensure Split Queue does not overlap
        this.splitQueueState = null;
        this.isPrintFromSplitQueue = false;

        // Populate POS Billing Context cleanly
        this.currentKotId = leadId;
        this.orderType = ORDER_TYPE_DINE_IN;
        this.isDirectBillFlow = false;
        this.isTakeAwayPayFirstFlow = false;
        this.isCheckoutMode = true;
        this.isPrintReceiptAfterSave = true;

        this.selectedTableCode = this.mergeBillState.leadTableCode;
        this.selectedTableName = compactTableHeader;
        this.selectedSubBillGroup = leadPartyGroup;
        this.kotGuestCount = totalGuests;
        this.selectedSeats = [];

        this.selectedCustomerCode = this.mergeBillState.customerCode;
        this.selectedCustomerName = this.mergeBillState.customerName;
        this.kotCustomerMobile = this.mergeBillState.customerPhone;
        this.customerSearch = this.selectedCustomerName && this.selectedCustomerName !== 'Walk-In'
          ? `Customer Name : ${this.selectedCustomerName}`
          : '';

        // Reset manual overrides/discounts so billing calculates cleanly on combined subtotal
        this.discountAmount = 0;
        this.discountNote = '';
        this.addChargeAmount = 0;
        this.addChargeNote = '';
        this.isServiceChargeOverridden = false;
        this.overriddenServiceCharge = 0;
        this.isDeliveryChargeOverridden = false;
        this.overriddenDeliveryCharge = 0;

        // Place Lead KOT items first, then Child KOTs
        const sortedItems = [...items].sort((a, b) => {
          const aLead = Number(a.KOT_Id) === leadId ? 0 : 1;
          const bLead = Number(b.KOT_Id) === leadId ? 0 : 1;
          if (aLead !== bLead) return aLead - bLead;
          return (Number(a.KOT_Id) - Number(b.KOT_Id)) || (Number(a.KOT_Detail_Id) - Number(b.KOT_Detail_Id));
        });

        const rawForCart = sortedItems.map(i => ({
          KOT_Detail_Id: Number(i.KOT_Detail_Id),
          Product_Code: i.Product_Code,
          Product_Name: i.Product_Name,
          Category_Code: i.Category_Code || '',
          Variant_Code: i.Variant_Code || '',
          Variant_Name: i.Variant_Name || '',
          Kitchen_Code: i.Kitchen_Code || '',
          qty: Number(i.Remaining_Qty),
          Selling_Price: Number(i.Rate),
          KOT_Id: Number(i.KOT_Id),
          KOT_No: i.KOT_No,
          Sub_KOT_No: Number(i.Sub_KOT_No) || 1
        }));

        this.cart = this.mapKotItemsToCart(rawForCart, true);
        // Attach lightweight origin table label on each item for clear cart visibility
        this.cart.forEach((ci: any, idx: number) => {
          const src = sortedItems[idx];
          if (src) {
            ci.Source_Table_Name = src.Table_Name || src.Table_Code || '';
          }
        });

        this.updateCartQtyMap();
        this.invalidateCartGroupsCache();
        this.closeMergeBillModal();
        this.closeSidePanel();
        this.isTableViewActive = false;
        this.showPaymentOptions = false;
        this.showInCartPaymentPanel = false;

        this.onPayClick();
        this.safeDetectChanges();
        this.showToast(`Loaded ${mains.length} tables (${combinedLabel}) into Billing Screen.`, 3000, 'info');
      },
      error: (err: any) => {
        this.isLoadingMergePreview = false;
        this.showToast(err?.error?.message || err?.message || 'Error loading merged table items.', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  editMergeTablesSelection(): void {
    if (!this.mergeBillState) return;
    this.openMergeBillModal(this.mergeBillState.leadKotId);
  }

  exitMergeBillingMode(): void {
    if (!this.mergeBillState) return;
    this.openSweetAlert({
      title: 'Cancel Merge Billing?',
      text: 'This will clear the merged draft cart. Individual table KOTs remain untouched.',
      icon: 'question',
      confirmText: 'Yes, Exit Merge',
      cancelText: 'Stay in Billing',
      onConfirm: () => {
        this.mergeBillState = null;
        this.isPrintFromMergeBill = false;
        this.newOrder();
        this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
        this.showToast('Exited merge billing draft.', TOAST_DURATION_DEFAULT, 'info');
      }
    });
  }

  saveMergedBillPayment(paymentMode: string): void {
    const mState = this.mergeBillState;
    if (!mState || !this.isMergeBillActive) return;
    if (this.isSavingMergeBill) return;

    // Capture ALL snapshots synchronously before resetting state (Rule 4.1)
    const cachedCartForPrint = this.cart.map((i: any) => ({ ...i }));
    const cachedSubTotal = parseFloat((this.subTotal || 0).toFixed(2));
    const cachedGstAmount = parseFloat((this.gstAmount || 0).toFixed(2));
    const cachedServiceCharge = parseFloat((this.serviceChargeAmount || 0).toFixed(2));
    const cachedDeliveryCharge = parseFloat((this.deliveryChargeAmount || 0).toFixed(2));
    const cachedAddCharge = parseFloat((this.addChargeAmount || 0).toFixed(2));
    const cachedDiscountAmount = parseFloat((this.effectiveDiscountAmount || 0).toFixed(2));
    const cachedRoundOff = parseFloat((this.roundOff || 0).toFixed(2));
    const cachedGrandTotal = parseFloat((this.grandTotal || 0).toFixed(2));
    const cachedBranchCode = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cachedCustomerName = this.selectedCustomerName || mState.customerName || 'Walk-In';
    const cachedCustomerPhone = this.selectedCustomerPhone || this.kotCustomerMobile || mState.customerPhone || '';
    const cachedWaiterName = this.selectedWaiterName || this.currentCashierName || 'admin';
    const cachedPrintReceipt = this.isPrintReceiptAfterSave;

    const mergeItemsTaxPayload = this.cart
      .filter((i: any) => Number(i.KOT_Detail_Id) > 0)
      .map((i: any) => {
        const rate = Number(i.Selling_Price) || 0;
        const qty = Number(i.qty) || 0;
        const amt = parseFloat((rate * qty).toFixed(2));
        const gstPct = this.getItemGstRate(i);
        let itemTax = 0;
        if (gstPct > 0) {
          itemTax = this.gstInclusiveSetting
            ? parseFloat((amt - (amt / (1 + (gstPct / 100)))).toFixed(2))
            : parseFloat((amt * (gstPct / 100)).toFixed(2));
        }
        return {
          KOT_Detail_Id: Number(i.KOT_Detail_Id),
          Tax_Percentage: gstPct,
          Tax_Amount: itemTax
        };
      });

    const payload = {
      Branch_Code: cachedBranchCode,
      Lead_KOT_Id: mState.leadKotId,
      Child_KOT_Ids: mState.childKotIds,
      Discount_Percentage: cachedSubTotal > 0 ? parseFloat(((cachedDiscountAmount / cachedSubTotal) * 100).toFixed(2)) : 0,
      Discount_Amount: cachedDiscountAmount,
      Discount_Note: this.discountNote || null,
      Add_Charge: cachedAddCharge,
      Add_Charge_Note: this.addChargeNote || null,
      Service_Charge: cachedServiceCharge,
      Service_Charge_Note: this.serviceChargeNote || null,
      Delivery_Charge: cachedDeliveryCharge,
      Delivery_Charge_Note: this.deliveryChargeNote || null,
      Tax_Amount: cachedGstAmount,
      Round_Off: cachedRoundOff,
      Paid_Amount: cachedGrandTotal,
      Payment_Mode: paymentMode,
      Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT') ? this.buildSplitPaymentReference() : '',
      Tenders: this.buildTendersPayload(paymentMode, cachedGrandTotal),
      Remarks: `Merged Bill (${mState.combinedTableLabel})`,
      Idempotency_Key: mState.idempotencyKey,
      Till_Code: this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || 'DEFAULT',
      Shift_Id: this.activeShift?.Shift_Id || this.tillShiftService?.storedShiftId || null,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || null,
      Created_By: this.currentCashierCode || 'admin',
      Merge_Items: mergeItemsTaxPayload
    };

    this.isSavingMergeBill = true;
    this.posService.consolidateKots(payload).subscribe({
      next: (res: any) => {
        this.isSavingMergeBill = false;
        if (!res || res.status === false) {
          this.showToast(res?.message || 'Could not consolidate KOTs.', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }

        const row = (Array.isArray(res.data) ? res.data[0] : res.data) || {};
        const billNo = row.Bill_No || row.bill_no || '';
        const billId = row.Bill_Id || row.bill_id || null;
        const backendNetAmt = parseFloat(row.Net_Amount || row.net_amount);
        const finalGrandTotal = !isNaN(backendNetAmt) ? backendNetAmt : cachedGrandTotal;

        if (this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode)) {
          this.playSuccessSound(true);
        }
        this.todayCounterBillCount++;
        this.refreshClassicLastBillSoon();
        this.loadTodayCounterBillCount();

        const branchProfile = this.buildBranchProfile(cachedBranchCode);

        const printSnapshot = {
          branchCode: cachedBranchCode,
          kotId: mState.leadKotId,
          billId: billId,
          billNo: billNo,
          orderNo: billNo,
          Bill_No: billNo,
          isMergedBill: true,
          allKotNos: mState.allKotNos,
          kotNo: this.formatMultiKotDisplay(mState.allKotNos) || formatKotLast6Digits(mState.leadKotNo),
          cart: cachedCartForPrint,
          subTotal: cachedSubTotal,
          gstAmount: cachedGstAmount,
          receiptServiceCharge: cachedServiceCharge,
          grandTotal: finalGrandTotal,
          receiptGrandTotal: finalGrandTotal,
          discountAmount: cachedDiscountAmount,
          orderType: 'Dine In',
          tableName: mState.combinedTableLabel,
          customerName: cachedCustomerName,
          customer: cachedCustomerName,
          customerPhone: cachedCustomerPhone,
          waiterName: cachedWaiterName,
          cashierName: this.currentCashierName || 'admin',
          branchProfile,
          tillCode: resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Code') || this.activeTillCode),
          tillName: resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Code') || this.activeTillCode),
          paymentMode: paymentMode,
          tokenNumber: this.currentTokenNumber,
          dateStr: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        };

        this.mergeBillState = null;
        this.loadSeatStatuses();
        this.reloadFloorTables();
        this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
        this.reloadProductsSilently();
        this.showToast(`✅ Consolidated Bill #${billNo} (${mState.combinedTableLabel}) settled!`, 4000, 'success');

        if (cachedPrintReceipt) {
          if (this.receiptPrintModeSetting === 'DIRECT') {
            this.triggerDirectReceiptPrintFromCache(printSnapshot);
            this.newOrder();
            this.safeDetectChanges();
          } else {
            this.currentPrintData = { ...printSnapshot };
            this.previewOrderId = mState.leadKotId;
            this.lastOrderId = billNo;
            this.isPrintFromMergeBill = true;
            this.openPrintReceiptModal();
          }
        } else {
          this.newOrder();
          this.safeDetectChanges();
        }
      },
      error: (err: any) => {
        this.isSavingMergeBill = false;
        this.showToast(err?.error?.message || err?.message || 'Error consolidating KOTs.', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }
  */

  unmergeTable(table: any): void {
    if (!table) return;
    this.openSweetAlert({
      title: 'Unmerge Table?',
      text: `Are you sure you want to unmerge table ${table.Table_Name}? This will restore the grouped tables to independent tables.`,
      icon: 'question',
      confirmText: 'Unmerge',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.tableOpsService.unmergeTable({
          Branch_Code: this.selectedBranchCode || DEFAULT_BRANCH_CODE,
          Table_Code: table.Table_Code
        }).subscribe({
          next: (res: any) => {
            if (res && res.status) {
              this.showToast('Table unmerged successfully.', TOAST_DURATION_DEFAULT, 'success');
              this.loadAllData();
            } else {
              this.showToast(res?.message || 'Could not unmerge table.', TOAST_DURATION_WARNING, 'warning');
            }
          }
        });
      }
    });
  }

  loadSeatStatuses(callback?: () => void): void {
    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    this.tableOpsService.getAllSeatStatuses(branch).subscribe({
      next: (res: any) => {
        if (res && res.status && Array.isArray(res.data)) {
          const map: { [tableCode: string]: { [seatNo: number]: any } } = {};
          res.data.forEach((row: any) => {
            const tCode = row.Table_Code || row.table_code;
            const sNo = parseInt(row.Seat_Number || row.seat_number, 10);
            const status = row.Seat_Status || row.seat_status;
            const group = row.Sub_Bill_Group || row.sub_bill_group;
            const kotId = row.Active_KOT_Id || row.active_kot_id;
            if (tCode && sNo) {
              if (!map[tCode]) map[tCode] = {};

              // Check if seat belongs to an active KOT whose anchor table is different (cross-table link)
              let originTableName: string | undefined = undefined;
              if (kotId) {
                const kot = (this.rawKotRecords || []).find((k: any) => Number(k.KOT_Id || k.kot_id) === Number(kotId));
                if (kot) {
                  const kotTableCode = (kot.Table_Code || kot.table_code || '').toString().trim();
                  if (kotTableCode && kotTableCode !== tCode.toString().trim()) {
                    const originTb = (this.floorTables || []).find((t: any) => (t.Table_Code || '').toString().trim() === kotTableCode);
                    originTableName = originTb?.Table_Name || kotTableCode;
                  }
                }
              }

              map[tCode][sNo] = {
                status: status || 'EMPTY',
                group: group || undefined,
                kotNo: kotId || undefined,
                originTable: originTableName
              };
            }
          });
          this.tableSeatStatusMap = map;
          this.safeDetectChanges();
        }
        if (callback) callback();
      },
      error: (err) => {
        console.error('Failed to load seat statuses:', err);
        if (callback) callback();
      }
    });
  }

  reloadFloorTables(callback?: () => void): void {
    this.posService.getFloorTables().subscribe({
      next: (res: any) => {
        this.floorTables = (res?.data || [])
          .filter((t: any) => t.Is_Active === 'A' && (!t.Branch_Code || t.Branch_Code === this.selectedBranchCode || t.Branch_Code === 'ALL'))
          .sort((a: any, b: any) => {
            const codeA = a.Table_Code || '';
            const codeB = b.Table_Code || '';
            return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
          });
        this.rebuildOccupiedTables();
        this.safeDetectChanges();
        if (callback) callback();
      },
      error: (e: any) => console.error('Failed to reload floor tables:', e)
    });
  }

  isTableMergedActive(table: any): boolean {
    if (!table) return false;
    const v = table.Is_Virtual_Merged;
    if (v === null || v === undefined) return false;
    const str = String(v).trim().toLowerCase();
    return str === 'true' || str === '1';
  }

  getMergedChildTables(table: any): any[] {
    if (!table?.Table_Code) return [];
    return (this.floorTables || []).filter((t: any) => {
      return this.isTableMergedActive(t) && t.Merged_Parent_Code === table.Table_Code;
    });
  }

  getTableTotalCapacity(table: any): number {
    if (!table) return 4;
    let total = parseInt(table.Chair as any, 10) || 4;
    const children = this.getMergedChildTables(table);
    for (const child of children) {
      total += (parseInt(child.Chair as any, 10) || 4);
    }
    return total;
  }

  getSeatDisplayInfo(table: any, seatNo: number): { label: string; tableName: string; localSeatNo: number; tableCode: string } {
    if (!table) return { label: `S${seatNo}`, tableName: '', localSeatNo: seatNo, tableCode: '' };
    const leadChairs = parseInt(table.Chair, 10) || 4;
    const children = this.getMergedChildTables(table);
    const isMerged = children.length > 0;

    if (seatNo <= leadChairs) {
      return {
        label: isMerged ? `${table.Table_Name}:S${seatNo}` : `S${seatNo}`,
        tableName: table.Table_Name,
        localSeatNo: seatNo,
        tableCode: table.Table_Code
      };
    }

    let remaining = seatNo - leadChairs;
    for (const child of children) {
      const childChairs = parseInt(child.Chair, 10) || 4;
      if (remaining <= childChairs) {
        return {
          label: `${child.Table_Name}:S${remaining}`,
          tableName: child.Table_Name,
          localSeatNo: remaining,
          tableCode: child.Table_Code
        };
      }
      remaining -= childChairs;
    }

    return { label: `S${seatNo}`, tableName: table.Table_Name, localSeatNo: seatNo, tableCode: table.Table_Code };
  }

  getTableAllSeatsArray(table: any): number[] {
    const total = this.getTableTotalCapacity(table);
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  seatNumberToLabel(s: number, table?: any): string {
    const targetTable = table || this.seatModalTable;
    if (targetTable) {
      return this.getSeatDisplayInfo(targetTable, s).label;
    }
    return 'S' + s;
  }

  onSeatSelected(event: { table: any; seat: SeatItem }): void {
    if (!event?.table || !event?.seat) return;
    const table = event.table;
    const seat = event.seat;

    // REDIRECTION CHECK: If chair clicked on a merged child table, redirect to lead table!
    if (this.isTableMergedActive(table) && table.Merged_Parent_Code) {
      const leadTable = (this.floorTables || []).find((t: any) => t.Table_Code === table.Merged_Parent_Code);
      if (leadTable && this.isTableMergedActive(leadTable)) {
        this.showToast(`Table ${table.Table_Name} is merged into Table ${leadTable.Table_Name}. Redirecting to Lead Table...`, TOAST_DURATION_DEFAULT, 'info');
        this.onTableCardClick(leadTable);
        return;
      }
    }

    const tableCode = table.Table_Code;
    const currentMap = this.tableSeatStatusMap[tableCode] || {};
    const seatInfo = currentMap[seat.seatNumber];
    const isOccupied = seatInfo && seatInfo.status && seatInfo.status !== 'EMPTY';

    if (isOccupied) {
      this.lastClickedOccupiedSeatNumber = seat.seatNumber;
      const partyGroup = (seatInfo.group || 'A').toUpperCase();
      const kotTarget = seatInfo.kotNo || seatInfo.kotId;
      // Directly open Table Details Modal focused on this party's KOT and occupied seats!
      this.onTableViewDetailsClick(null, table, kotTarget, partyGroup);
      return;
    }

    // Seat is EMPTY! Open Seating & Party Selection Modal with this seat pre-selected
    this.openSeatPartyModal(table, seat);
  }

  openSeatPartyModal(table: any, clickedSeat?: SeatItem): void {
    if (!table) return;

    // Redirection if table is child table
    if (this.isTableMergedActive(table) && table.Merged_Parent_Code) {
      const lead = (this.floorTables || []).find((t: any) => t.Table_Code === table.Merged_Parent_Code);
      if (lead && this.isTableMergedActive(lead)) {
        this.openSeatPartyModal(lead, clickedSeat);
        return;
      }
    }

    this.seatModalTable = table;
    this.seatModalClickedSeat = clickedSeat || null;
    const totalChairs = this.getTableTotalCapacity(table);

    const availableSeats: number[] = [];
    const existingGroupMap: { [group: string]: number[] } = {};
    const existingGroupOriginMap: { [group: string]: string } = {};

    for (let s = 1; s <= totalChairs; s++) {
      const seatInfo = this.getSeatDisplayInfo(table, s);
      const currentMap = this.tableSeatStatusMap[seatInfo.tableCode] || {};
      const info = currentMap[seatInfo.localSeatNo];

      if (info && info.status && info.status !== 'EMPTY') {
        const grp = (info.group || 'A').toUpperCase();
        if (!existingGroupMap[grp]) existingGroupMap[grp] = [];
        existingGroupMap[grp].push(s);
        if (info.originTable) {
          existingGroupOriginMap[grp] = info.originTable;
        }
      } else {
        availableSeats.push(s);
      }
    }

    this.seatModalAvailableSeats = availableSeats;
    this.seatModalExistingGroups = Object.keys(existingGroupMap).map(g => ({
      group: g,
      seats: existingGroupMap[g],
      count: existingGroupMap[g].length,
      originTable: existingGroupOriginMap[g] || undefined
    }));

    // Find the next available group letter (A, B, C...)
    const usedGroups = Object.keys(existingGroupMap);
    let nextLetter = 'A';
    for (let c = 65; c <= 90; c++) {
      const l = String.fromCharCode(c);
      if (!usedGroups.includes(l)) {
        nextLetter = l;
        break;
      }
    }
    this.selectedSubBillGroup = nextLetter;

    // By default, select the clicked seat, or all available seats if clicked from table
    if (clickedSeat && availableSeats.includes(clickedSeat.seatNumber)) {
      this.seatModalSelectedSeats = [clickedSeat.seatNumber];
    } else {
      this.seatModalSelectedSeats = availableSeats.length > 0 ? [availableSeats[0]] : [];
    }

    this.isSeatSelectModalOpen = true;
    this.safeDetectChanges();
  }

  toggleSeatInModal(seatNo: number): void {
    const idx = this.seatModalSelectedSeats.indexOf(seatNo);
    if (idx > -1) {
      if (this.seatModalSelectedSeats.length > 1) {
        this.seatModalSelectedSeats.splice(idx, 1);
      }
    } else {
      this.seatModalSelectedSeats.push(seatNo);
      this.seatModalSelectedSeats.sort((a, b) => a - b);
    }
    this.safeDetectChanges();
  }

  selectSingleSeatOnlyInModal(): void {
    if (this.seatModalClickedSeat && this.seatModalAvailableSeats.includes(this.seatModalClickedSeat.seatNumber)) {
      this.seatModalSelectedSeats = [this.seatModalClickedSeat.seatNumber];
    } else if (this.seatModalAvailableSeats.length > 0) {
      this.seatModalSelectedSeats = [this.seatModalAvailableSeats[0]];
    }
    this.safeDetectChanges();
  }

  selectAllAvailableSeatsInModal(): void {
    this.seatModalSelectedSeats = [...this.seatModalAvailableSeats];
    this.safeDetectChanges();
  }

  confirmSeatPartyOrder(): void {
    if (!this.seatModalTable || this.seatModalSelectedSeats.length === 0) {
      this.showToast('Please select at least one seat.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const table = this.seatModalTable;
    this.selectedTableCode = table.Table_Code;

    const childTables = this.getMergedChildTables(table);
    let seatNames = '';
    if (childTables.length > 0) {
      seatNames = this.seatModalSelectedSeats.map(s => this.getSeatDisplayInfo(table, s).label).join(', ');
      const combinedTableNames = [table.Table_Name, ...childTables.map((c: any) => c.Table_Name)].join(' + ');
      this.selectedTableName = `${table.Floor_Name} - ${combinedTableNames} (Party ${this.selectedSubBillGroup}: ${seatNames})`;
    } else {
      seatNames = this.seatModalSelectedSeats.map(s => `S${s}`).join(', ');
      this.selectedTableName = `${table.Floor_Name} - ${table.Table_Name} (Party ${this.selectedSubBillGroup}: ${seatNames})`;
    }

    this.selectedSeats = [...this.seatModalSelectedSeats];
    this.kotGuestCount = this.seatModalSelectedSeats.length;
    this.orderType = 'Dine In';
    this.currentKotId = null;
    this.panelMode = null;
    this.isTableViewActive = false;
    this.isSeatSelectModalOpen = false;

    this.showToast(`Selected Table ${table.Table_Name} - Party ${this.selectedSubBillGroup} (${seatNames})`, 2000, 'info');
    this.safeDetectChanges();
  }

  getFormattedChairNames(): string | undefined {
    if (!this.selectedSeats || this.selectedSeats.length === 0) return undefined;
    const table = (this.floorTables || []).find((t: any) => t.Table_Code === this.selectedTableCode);
    return this.selectedSeats.map(s => this.getSeatDisplayInfo(table, s).label).join(',');
  }

  syncSelectedSeatsStatus(kotId: any): void {
    if (!this.selectedTableCode || !this.selectedSeats || this.selectedSeats.length === 0) return;
    const branch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const table = (this.floorTables || []).find((t: any) => t.Table_Code === this.selectedTableCode);
    const childTables = this.getMergedChildTables(table);

    if (childTables.length > 0) {
      const tableSeatGroups: { [tCode: string]: number[] } = {};
      for (const s of this.selectedSeats) {
        const sInfo = this.getSeatDisplayInfo(table, s);
        if (!tableSeatGroups[sInfo.tableCode]) tableSeatGroups[sInfo.tableCode] = [];
        tableSeatGroups[sInfo.tableCode].push(sInfo.localSeatNo);
      }
      for (const tCode of Object.keys(tableSeatGroups)) {
        this.tableOpsService.updateSeatsBatch({
          Branch_Code: branch,
          Table_Code: tCode,
          Seat_Numbers: tableSeatGroups[tCode],
          Seat_Status: 'SERVED',
          Sub_Bill_Group: this.selectedSubBillGroup || 'A',
          Active_KOT_Id: kotId ? String(kotId) : ''
        }).subscribe({
          next: () => this.loadSeatStatuses(),
          error: (e) => console.error('Error updating seat batch status for table ' + tCode, e)
        });
      }
    } else {
      this.tableOpsService.updateSeatsBatch({
        Branch_Code: branch,
        Table_Code: this.selectedTableCode,
        Seat_Numbers: this.selectedSeats,
        Seat_Status: 'SERVED',
        Sub_Bill_Group: this.selectedSubBillGroup || 'A',
        Active_KOT_Id: kotId ? String(kotId) : ''
      }).subscribe({
        next: () => this.loadSeatStatuses(),
        error: (e) => console.error('Error updating seat batch status:', e)
      });
    }
  }

  closeSeatPartyModal(): void {
    this.isSeatSelectModalOpen = false;
    this.seatModalTable = null;
    this.seatModalClickedSeat = null;
    this.safeDetectChanges();
  }

  get filteredFloorTables(): any[] {
    let tables = this.floorTables;
    if (this.selectedFloorFilter !== FLOOR_ALL) {
      tables = tables.filter(t => t.Floor_Name === this.selectedFloorFilter);
    }
    if (this.tableSearchText && this.tableSearchText.trim()) {
      const q = this.tableSearchText.trim().toLowerCase();
      tables = tables.filter(t =>
        (t.Table_Name || '').toLowerCase().includes(q) ||
        (t.Table_Code || '').toLowerCase().includes(q) ||
        (t.Floor_Name || '').toLowerCase().includes(q)
      );
    }
    return tables;
  }

  getTableOccupiedSeats(tableCode: string): number {
    let count = 0;
    this.rawKotRecords.forEach((k: any) => {
      if (k && k.Table_Code === tableCode && k.Is_Active === 'A') {
        const statusUpper = (k.Order_Status || '').toUpperCase();
        // Include CHECKOUT seats in count â€” customers are still physically seated
        if (statusUpper !== 'BILLED' &&
          statusUpper !== 'COMPLETED' &&
          statusUpper !== 'CANCELLED' &&
          statusUpper !== 'CANCEL') {
          count += parseInt(k.Guest_Count || k.GuestCount, 10) || 0;
        }
      }
    });
    return count;
  }

  getTableAvailableSeats(table: any): number {
    if (!table) return 0;
    const status = this.getTableStatus(table);
    if (status === 'Checkout') return 0;
    const capacity = parseInt(table.Chair, 10) || 4;
    const occupied = this.getTableOccupiedSeats(table.Table_Code);
    return Math.max(0, capacity - occupied);
  }

  isTableDisabledForGuestCount(table: any): boolean {
    if (!table) return false;
    // In visual layout, tables and seats must remain interactive so stewards can click empty seats for new parties
    return false;
  }

  getTableStatus(table: any): 'Available' | 'Occupied' | 'Partially Occupied' | 'Needs Cleaning' | 'Checkout' {
    const tableCode = table.Table_Code;
    const capacity = parseInt(table.Chair, 10) || 4;

    // Find KOTs for this table that are active (excluding billed, completed, cancelled)
    const activeKots = this.rawKotRecords.filter((k: any) => {
      if (!k || k.Table_Code !== tableCode || k.Is_Active !== 'A') return false;
      const statusUpper = (k.Order_Status || '').toUpperCase();
      return statusUpper !== 'BILLED' &&
        statusUpper !== 'COMPLETED' &&
        statusUpper !== 'CANCELLED' &&
        statusUpper !== 'CANCEL';
    });

    if (activeKots.length === 0) {
      return 'Available';
    }

    // Separate KOTs into in-dining and checked-out
    const diningKots = activeKots.filter((k: any) => {
      const statusUpper = (k.Order_Status || '').toUpperCase();
      return statusUpper !== 'CHECKOUT';
    });
    const checkoutKots = activeKots.filter((k: any) => {
      const statusUpper = (k.Order_Status || '').toUpperCase();
      return statusUpper === 'CHECKOUT';
    });

    if (diningKots.length === 0 && checkoutKots.length > 0) {
      // All remaining active KOTs are in CHECKOUT â€” awaiting billing
      // Show seat count for CHECKOUT KOTs so UI shows correctly
      return 'Checkout';
    }

    // Compute occupied seats from dining (non-checkout) KOTs only
    let occupiedSeats = 0;
    diningKots.forEach((k: any) => {
      occupiedSeats += parseInt(k.Guest_Count || k.GuestCount, 10) || 0;
    });

    if (occupiedSeats >= capacity) {
      return 'Occupied';
    } else {
      return 'Partially Occupied';
    }
  }

  getTableImagePath(table: any): string {
    // Available seater images: 2, 4, 6, 8, 10, 12
    const availableSeats = [2, 4, 6, 8, 10, 12];
    const chairCount = parseInt(table.Chair, 10) || 4;

    // Find the closest available seater image
    const closest = availableSeats.reduce((prev, curr) =>
      Math.abs(curr - chairCount) < Math.abs(prev - chairCount) ? curr : prev
    );

    return `assets/images/tables/seat-${closest}.png`;
  }

  onTableImageError(event: any) {
    // Fallback to default if the seater image fails to load
    if (event.target.src && !event.target.src.includes('default.png')) {
      event.target.src = 'assets/images/tables/default.png';
    }
  }

  private clearPanelClosingTimeout(): void {
    if (this.closePanelTimeout) {
      clearTimeout(this.closePanelTimeout);
      this.closePanelTimeout = null;
    }
  }

  toggleTableView(): void {
    const isTablePermitted = this.authService.hasPermission('TABLE_VIEW') && this.branchSettingsService.isTableManagementEnabled(this.selectedBranchCode);
    if (!isTablePermitted) {
      this.isTableViewActive = false;
      return;
    }
    this.isTableViewActive = !this.isTableViewActive;
    if (this.isTableViewActive) {
      this.orderType = 'Dine In';
      this.recalculateCartPricesForOrderType();
    }
    if (this.selectedBranchCode) {
      this.branchSettingsService.updateSingleSetting(
        this.selectedBranchCode,
        'DISPLAY',
        'Enable_Table_View',
        String(this.isTableViewActive)
      ).subscribe();
    }
  }

  onTableViewDineInClick(): void {
    this.orderType = 'Dine In';
    this.isTableViewActive = true;
    this.loadSeatStatuses();
    this.recalculateCartPricesForOrderType();
    this.safeDetectChanges();
  }

  isTableModelEnabled(model: TableViewDensity): boolean {
    return this.branchSettingsService.isTableModelAllowed(model as any, this.selectedBranchCode);
  }

  ensureValidTableViewDensity(): void {
    const allowed = this.branchSettingsService.getAllowedTableModels(this.selectedBranchCode);
    if (allowed && allowed.length > 0 && !allowed.includes(this.tableViewDensity as any)) {
      this.tableViewDensity = allowed[0] as TableViewDensity;
      try {
        localStorage.setItem('POS_TABLE_VIEW_DENSITY', this.tableViewDensity);
      } catch (e) { }
    }
  }

  setTableViewDensity(density: TableViewDensity): void {
    if (!this.isTableModelEnabled(density)) {
      this.ensureValidTableViewDensity();
      this.safeDetectChanges();
      return;
    }
    this.tableViewDensity = density;
    try {
      localStorage.setItem('POS_TABLE_VIEW_DENSITY', density);
    } catch (e) { }
    this.safeDetectChanges();
  }

  onTableViewTakeAwayClick(): void {
    this.isTableViewActive = false;
    this.setOrderType('Take Away');
    this.safeDetectChanges();
  }

  onDeliveryModalFieldEnter(field: 'phone' | 'name', event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (field === 'phone') {
      const digitsLen = String(this.deliveryCustomerPhone || '').replace(/\D/g, '').length;
      if (digitsLen !== 10) {
        this.showToast('Please enter a valid 10-digit mobile number.', 1800, 'warning');
        setTimeout(() => {
          const phoneEl = document.getElementById('dlvModalPhoneInput') as HTMLInputElement | null;
          if (phoneEl) phoneEl.focus();
        }, 10);
        return;
      }
    }
    const targetId = field === 'phone' ? 'dlvModalNameInput' : 'dlvModalAddrInput';
    setTimeout(() => {
      const el = document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el) el.focus();
    }, 10);
  }

  onDeliveryTabClick(): void {
    this.isTableViewActive = false;
    this.setOrderType('Delivery');
    if (this.posViewMode === 'classic') {
      // On compact viewports (<= 1366x768), open right drawer if phone isn't filled yet
      if (this.isCompactClassicViewport() && !(this.classicPanelCustomerPhone || '').trim()) {
        this.isClassicRightDrawerOpen = true;
        this.safeDetectChanges();
      }
      // Classic view has inline/drawer Customer Details card — focus directly on Mobile No
      setTimeout(() => {
        const phoneEl = this.classicCustPhoneInput?.nativeElement || document.getElementById('classicCustPhoneInput');
        if (phoneEl) {
          phoneEl.focus();
          if (typeof (phoneEl as HTMLInputElement).select === 'function') {
            (phoneEl as HTMLInputElement).select();
          }
        }
      }, 60);
    } else {
      this.openDeliveryCustomerModal();
    }
  }

  onTableViewDeliveryClick(): void {
    this.onDeliveryTabClick();
  }

  openDeliveryCustomerModal(): void {
    // Prefill from any selected customer if delivery fields are empty
    if (!this.deliveryCustomerName && this.selectedCustomerName) {
      this.deliveryCustomerName = this.selectedCustomerName;
    }
    if (!this.deliveryCustomerPhone && this.selectedCustomerCode) {
      const matched = (this.customers || []).find((c: any) => c.Customer_Code === this.selectedCustomerCode);
      if (matched) {
        this.deliveryCustomerPhone = String(matched.Phone_No || '').trim();
        this.deliveryCustomerAddress = String(matched.Delivery_Address || matched.Address || '').trim();
      }
    }
    this.updateDeliveryPhoneSuggestions();
    this.showDeliveryCustomerModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const el = document.getElementById('dlvModalPhoneInput') as HTMLInputElement;
      if (el) el.focus();
    }, 80);
  }

  closeDeliveryCustomerModal(): void {
    this.showDeliveryCustomerModal = false;
    this.deliveryCustomerPhoneSuggestions = [];
    this.deliveryPhoneDropdownIndex = -1;
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.safeDetectChanges();
  }

  onDeliveryModalPhoneKeydown(event: KeyboardEvent): void {
    const len = this.deliveryCustomerPhoneSuggestions.length;
    if (len > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.deliveryPhoneDropdownIndex = (this.deliveryPhoneDropdownIndex + 1) % len;
        this.safeDetectChanges();
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.deliveryPhoneDropdownIndex = (this.deliveryPhoneDropdownIndex - 1 + len) % len;
        this.safeDetectChanges();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.deliveryCustomerPhoneSuggestions = [];
        this.deliveryPhoneDropdownIndex = -1;
        this.safeDetectChanges();
        return;
      }
      if (event.key === 'Enter' && this.deliveryPhoneDropdownIndex >= 0 && this.deliveryCustomerPhoneSuggestions[this.deliveryPhoneDropdownIndex]) {
        event.preventDefault();
        event.stopPropagation();
        this.selectDeliveryModalCustomer(this.deliveryCustomerPhoneSuggestions[this.deliveryPhoneDropdownIndex]);
        this.onDeliveryModalFieldEnter('phone', event);
        return;
      }
    }
    if (event.key === 'Enter') {
      this.onDeliveryModalFieldEnter('phone', event);
    }
  }

  hideDeliveryPhoneSuggestions(): void {
    setTimeout(() => {
      this.deliveryCustomerPhoneSuggestions = [];
      this.deliveryPhoneDropdownIndex = -1;
      this.safeDetectChanges();
    }, 150);
  }

  onDeliveryModalPhoneInput(): void {
    this.deliveryCustomerPhone = String(this.deliveryCustomerPhone || '').replace(/\D/g, '').slice(0, 10);
    this.updateDeliveryPhoneSuggestions();

    if (this.deliveryCustomerPhone.length === 10) {
      const exact = (this.customers || []).find(
        (c: any) => String(c.Phone_No || '').trim() === this.deliveryCustomerPhone
      );
      if (exact) {
        this.selectDeliveryModalCustomer(exact);
      }
    }
  }

  private updateDeliveryPhoneSuggestions(): void {
    const q = (this.deliveryCustomerPhone || '').trim();
    if (!q) {
      this.deliveryCustomerPhoneSuggestions = [];
      this.deliveryPhoneDropdownIndex = -1;
      return;
    }
    this.deliveryCustomerPhoneSuggestions = (this.customers || [])
      .filter((c: any) => String(c.Phone_No || '').includes(q))
      .slice(0, 6);
    this.deliveryPhoneDropdownIndex = this.deliveryCustomerPhoneSuggestions.length > 0 ? 0 : -1;
  }

  selectDeliveryModalCustomer(cust: any): void {
    if (!cust) return;
    this.selectedCustomerCode = cust.Customer_Code || '';
    this.selectedCustomerName = cust.Customer_Name || '';
    this.customerSearch = this.selectedCustomerName ? ('Customer Name : ' + this.selectedCustomerName) : '';
    this.deliveryCustomerPhone = String(cust.Phone_No || '').replace(/\D/g, '').slice(0, 10);
    this.deliveryCustomerName = cust.Customer_Name || '';
    this.deliveryCustomerAddress = cust.Delivery_Address || cust.Address || cust.Billing_Address || '';
    this.deliveryCustomerPhoneSuggestions = [];
    this.deliveryPhoneDropdownIndex = -1;
    this.syncClassicPanelFromCustomer(cust);
    this.safeDetectChanges();
  }

  confirmDeliveryCustomerModal(): void {
    const phoneDigits = String(this.deliveryCustomerPhone || '').replace(/\D/g, '');
    const name = (this.deliveryCustomerName || '').trim();
    const addr = (this.deliveryCustomerAddress || '').trim();

    if (phoneDigits.length !== 10) {
      this.showToast('Please enter a valid 10-digit Mobile Number', 2000, 'warning');
      return;
    }
    if (!name) {
      this.showToast('Please enter Customer Name', 2000, 'warning');
      return;
    }

    this.selectedCustomerName = name.toUpperCase();
    this.customerSearch = 'Customer Name : ' + this.selectedCustomerName;
    this.classicPanelCustomerName = this.selectedCustomerName;
    this.classicPanelCustomerPhone = phoneDigits;
    this.classicPanelCustomerAddress = addr;
    this.classicPanelCustomerCode = this.selectedCustomerCode || '';
    this.kotCustomerMobile = phoneDigits;

    const shouldAutoSave = this.autoSaveDeliveryAfterCustomerModal && this.cart.length > 0;
    this.showDeliveryCustomerModal = false;
    this.deliveryCustomerPhoneSuggestions = [];
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.safeDetectChanges();

    if (shouldAutoSave) {
      this.saveDeliveryWaitingOrder();
    } else {
      setTimeout(() => this.focusBarcodeSearch(), 80);
    }
  }

  openDeliveryQueuePanel(): void {
    this.clearPanelClosingTimeout();
    this.isClosingPanel = false;
    this.panelMode = 'delivery';
    this.deliveryQueueRefreshTick++;
    this.safeDetectChanges();
  }

  refreshDeliveryPendingCount(): void {
    if (!this.selectedBranchCode) return;
    this.deliveryOrderService.getOrders(this.selectedBranchCode, 'ALL').pipe(
      catchError(() => of({ status: false, data: [] }))
    ).subscribe((res: any) => {
      const rows = Array.isArray(res?.data) ? res.data : [];
      this.deliveryPendingCount = rows.filter((r: any) => {
        const st = String(r.Order_Status || r.order_Status || '').toUpperCase();
        return st === 'WAITING' || st === 'KOT' || st === 'DISPATCHED';
      }).length;
      this.safeDetectChanges();
    });
  }

  saveDeliveryWaitingOrder(): void {
    if (!this.ensureActiveShiftOrBlock()) return;
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart first', 1800, 'warning');
      return;
    }

    const isClassic = this.posViewMode === 'classic';
    const phoneRaw = isClassic
      ? (this.classicPanelCustomerPhone || '').trim()
      : (this.deliveryCustomerPhone || this.kotCustomerMobile || '').trim();
    const phoneDigits = phoneRaw.replace(/\D/g, '');
    const custName = (isClassic
      ? (this.classicPanelCustomerName || '')
      : (this.deliveryCustomerName || this.selectedCustomerName || '')).trim();
    const custAddress = (isClassic
      ? (this.classicPanelCustomerAddress || '')
      : (this.deliveryCustomerAddress || '')).trim();
    const custCode = isClassic
      ? (this.classicPanelCustomerCode || this.selectedCustomerCode || '')
      : (this.selectedCustomerCode || '');

    if (phoneDigits.length !== 10 || !custName) {
      if (isClassic) {
        this.classicPanelPhoneSubmitError = phoneDigits.length !== 10;
        this.showToast('Customer Name and 10-digit Mobile No are required for Delivery.', 2400, 'warning');
        setTimeout(() => {
          const el = this.classicCustPhoneInput?.nativeElement || document.getElementById('classicCustPhoneInput');
          if (el) el.focus();
        }, 40);
      } else {
        this.autoSaveDeliveryAfterCustomerModal = true;
        this.openDeliveryCustomerModal();
        this.showToast('Enter Customer Name & Mobile Number for Delivery.', 2200, 'info');
      }
      return;
    }

    const cachedCart = this.cart.map(c => ({ ...c }));
    const cachedBranch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cachedDeliveryCharge = Number(this.deliveryChargeAmount || 0);
    const cachedTax = Number(this.gstAmount || 0);
    const cachedNet = Number(this.grandTotal || 0);

    this.savingKot = true;
    this.safeDetectChanges();

    this.deliveryOrderService.saveWaitingOrder({
      Branch_Code: cachedBranch,
      Fulfillment_Mode: this.deliveryFulfillmentMode || 'DELIVERY',
      Customer_Code: custCode || undefined,
      Customer_Name: custName,
      Mobile_No: phoneDigits,
      Delivery_Address: custAddress || undefined,
      Remarks: '',
      Delivery_Charge: cachedDeliveryCharge,
      Tax_Amount: cachedTax,
      Net_Amount: cachedNet,
      Till_Code: this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || undefined,
      Shift_Id: this.activeShift?.Shift_Id || undefined,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined,
      Created_By: this.currentCashierCode || API_CREATED_BY || 'admin',
      Items: cachedCart.map(item => ({
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Category_Code: item.Category_Code || '',
        Variant_Code: item.Variant_Code || '',
        Variant_Name: item.Variant_Name || '',
        Kitchen_Code: item.Kitchen_Code || '',
        Cooking_Notes: item.note || '',
        Qty: Number(item.qty || 0),
        Rate: Number(item.Selling_Price || 0),
        Amount: parseFloat(((Number(item.Selling_Price || 0)) * Number(item.qty || 0)).toFixed(2))
      }))
    }).pipe(
      finalize(() => {
        this.savingKot = false;
        this.safeDetectChanges();
      })
    ).subscribe({
      next: (res: any) => {
        if (!res || res.status === false) {
          this.showToast(res?.message || 'Unable to save waiting order.', 2500, 'warning');
          return;
        }
        const dlvNo = res?.data?.delivery_no || '';
        this.newOrder();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.showToast(`✅ Saved in Waiting Queue (${dlvNo})`, 2500, 'success');
      },
      error: (err: any) => {
        this.showToast(err?.error?.message || 'Server error saving delivery waiting order.', 2500, 'warning');
      }
    });
  }

  onDeliveryOrderSentToKot(event: { kotNo: string; kotId: number; items: DeliveryOrderItem[]; order: DeliveryOrderSummary }): void {
    const itemsForKot = (event.items || []).map(it => ({
      Product_Code: it.Product_Code,
      Product_Name: it.Product_Name,
      Variant_Name: it.Variant_Name || '',
      Kitchen_Code: it.Kitchen_Code || '',
      qty: Number(it.Qty || 0),
      Selling_Price: Number(it.Rate || 0),
      note: it.Cooking_Notes || ''
    }));
    const prevOrderType = this.orderType;
    this.orderType = 'Delivery';
    this.printKitchenKOTReceipts(event.kotNo, false, itemsForKot);
    this.orderType = prevOrderType;
    this.refreshDeliveryPendingCount();
    this.reloadKotList();
  }

  onDeliveryReceiptOrder(dlv: DeliveryOrderSummary): void {
    if (!dlv?.KOT_Id && !dlv?.Bill_Id) {
      this.showToast('Receipt is only available after the order is settled.', 2000, 'warning');
      return;
    }
    this.openReceiptForOrder({
      KOT_Id: dlv.KOT_Id || dlv.Bill_Id,
      Order_No: dlv.Bill_No || dlv.KOT_No || dlv.Delivery_No
    } as any);
  }

  onSettleDeliveryOrder(dlv: DeliveryOrderSummary): void {
    if (!dlv?.Delivery_Id) {
      this.showToast('Invalid delivery order.', 2000, 'warning');
      return;
    }
    this.isClassicRightDrawerOpen = false;

    this.deliveryOrderService.getOrderById(Number(dlv.Delivery_Id)).subscribe({
      next: (res: any) => {
        const dataObj = res?.data || res;
        const details = dataObj?.items || dataObj?.Items || [];
        if (!Array.isArray(details) || details.length === 0) {
          this.showToast('No items found for this delivery order.', 2000, 'warning');
          return;
        }

        const mappedItems: CartItem[] = details.map((i: any) => {
          const prod = (this.products || []).find((p: any) => p.Product_Code === i.Product_Code);
          const rate = parseFloat(i.Rate) || Number(prod?.Selling_Price || 0);
          const qty = parseFloat(i.Qty) || 0;
          return {
            ...(prod || {}),
            Product_Code: i.Product_Code,
            Product_Name: i.Product_Name || prod?.Product_Name || '',
            Category_Code: i.Category_Code || prod?.Category_Code || '',
            Variant_Code: i.Variant_Code || prod?.Variant_Code || '',
            Variant_Name: i.Variant_Name || prod?.Variant_Name || '',
            Kitchen_Code: i.Kitchen_Code || prod?.Kitchen_Code || '',
            GST_Code: prod?.GST_Code || '',
            GST_Percentage: prod?.GST_Percentage ?? null,
            Is_Taxable: prod?.Is_Taxable ?? 'N',
            Tax_Inclusive: prod?.Tax_Inclusive ?? 'N',
            qty,
            Selling_Price: rate,
            note: i.Cooking_Notes || '',
            isExisting: false
          } as CartItem;
        });

        this.activeDeliveryOrderId = Number(dlv.Delivery_Id);
        this.currentKotId = dlv.KOT_Id ? Number(dlv.KOT_Id) : null;
        this.isCheckoutMode = false;
        this.isDirectBillFlow = false;
        this.isTakeAwayPayFirstFlow = false;
        this.isPrintReceiptAfterSave = true;
        this.orderType = 'Delivery';
        if (Number(dlv.Delivery_Charge || 0) > 0) {
          this.isDeliveryChargeOverridden = true;
          this.overriddenDeliveryCharge = Number(dlv.Delivery_Charge);
        }
        this.selectedTableCode = '';
        this.selectedTableName = '';
        this.kotGuestCount = 0;

        this.selectedCustomerCode = dlv.Customer_Code || '';
        this.selectedCustomerName = dlv.Customer_Name || '';
        this.customerSearch = this.selectedCustomerName ? ('Customer Name : ' + this.selectedCustomerName) : '';
        this.deliveryCustomerPhone = dlv.Mobile_No || '';
        this.deliveryCustomerName = dlv.Customer_Name || '';
        this.deliveryCustomerAddress = dlv.Delivery_Address || '';
        this.syncClassicPanelFromCustomer({
          Customer_Code: dlv.Customer_Code || '',
          Customer_Name: dlv.Customer_Name || '',
          Phone_No: dlv.Mobile_No || '',
          Address: dlv.Delivery_Address || ''
        });

        this.cart = mappedItems;
        this.updateCartQtyMap();
        this.invalidateCartGroupsCache();
        this.closeSidePanel();
        this.isTableViewActive = false;
        this.onPayClick();
        this.safeDetectChanges();
      },
      error: () => {
        this.showToast('Unable to load delivery order details for settlement.', 2200, 'warning');
      }
    });
  }

  toggleTableViewLock(event: MouseEvent): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    this.isTableViewLocked = !this.isTableViewLocked;
    try {
      localStorage.setItem('POS_TABLE_VIEW_LOCKED', String(this.isTableViewLocked));
    } catch (e) { }
    this.showToast(
      this.isTableViewLocked
        ? '🔒 Table View locked (Stay on Billing screen after order)'
        : '🔓 Table View unlocked (Auto-switch to Table View after order)',
      TOAST_DURATION_DEFAULT,
      'info'
    );
    this.safeDetectChanges();
  }

  openSelectTablePanel(): void {
    if (this.isCheckoutMode || this.showInCartPaymentPanel) {
      this.showToast('Table selection is locked during checkout / payment mode', 2000, 'warning');
      return;
    }
    this.closeSidePanel();
    this.isTableViewActive = true;
    this.orderType = 'Dine In';
    this.safeDetectChanges();
  }


  closeSelectTablePanel(): void {
    this.closeSidePanel();
  }

  openOrderListPanel(): void {
    this.clearPanelClosingTimeout();
    this.isClosingPanel = false;
    this.panelMode = 'orders';
    // All Orders open panna eppovume Take Away tab first (Delivery illa)
    // this.orderListTypeFilter = this.orderType === 'Delivery' ? 'Delivery' : 'Take Away';
    this.orderListTypeFilter = 'Take Away';
    if (this.orderListTypeFilter === 'Take Away') {
      this.selectedListTab = 'BILLED';
    } else if (this.orderListTypeFilter === 'Delivery') {
      this.deliveryQueueRefreshTick++;
    }
    this.safeDetectChanges();
    // Load real KOT data from backend
    this.loadKOTList();
  }

  closeOrderListPanel(): void {
    this.closeSidePanel();
  }

  openHoldListPanel(): void {
    this.clearPanelClosingTimeout();
    this.isClosingPanel = false;
    this.panelMode = 'hold';
    this.safeDetectChanges();
  }

  closeHoldListPanel(): void {
    this.closeSidePanel();
  }

  openPreOrderPanel(): void {
    this.clearPanelClosingTimeout();
    this.isClosingPanel = false;
    this.panelMode = 'preorder';
    this.safeDetectChanges();
  }

  openExpensePanel(): void {
    this.clearPanelClosingTimeout();
    this.isClosingPanel = false;
    this.panelMode = 'expense';
    this.safeDetectChanges();
  }

  onExpenseDrawerSaved(_event: any): void {
    const sid = this.activeShift?.Shift_Id || this.tillShiftService.storedShiftId || undefined;
    if (sid || this.selectedBranchCode) {
      this.tillShiftService.getCurrentShiftSummary(sid, this.selectedBranchCode, this.activeTillCode).pipe(
        catchError(() => of(null))
      ).subscribe((res: any) => {
        const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
        if (row && this.activeShift) {
          this.activeShift = { ...this.activeShift, ...row };
        }
        this.safeDetectChanges();
      });
    }
  }

  closePreOrderPanel(): void {
    this.closeSidePanel();
  }

  onPreOrderSettled(event: any): void {
    this.closeSidePanel();
    this.loadTodayCounterBillCount();
  }

  /**
   * Animates the side panel closed. Sets isClosingPanel = true for CSS exit
   * animation, then clears panelMode after PANEL_CLOSE_ANIMATION_MS.
   */
  closeSidePanel(): void {
    if (this.panelMode === null) return;

    this.clearPanelClosingTimeout();
    this.isClosingPanel = true;
    this.safeDetectChanges();

    this.closePanelTimeout = setTimeout(() => {
      this.panelMode = null;
      this.isClosingPanel = false;
      this.closePanelTimeout = null;
      this.safeDetectChanges();
      if (!this.isAnyModalOpen()) {
        this.focusBarcodeSearch();
      }
    }, PANEL_CLOSE_ANIMATION_MS);
  }

  toastType: 'info' | 'warning' | 'success' | 'error' = 'info';
  private toastTimeout?: any;

  trackByToastId(_index: number, toast: { id: number }): number {
    return toast.id;
  }

  /**
   * Shows a non-blocking, independently stacked toast notification.
   * Each toast has its own lifecycle & timers so concurrent/multiple toasts never hide or affect one another.
   * @param message  Text to display
   * @param duration Milliseconds before auto-dismiss (use TOAST_DURATION_* constants)
   * @param type     'info' (slate), 'warning' (amber), 'error' (red), or 'success' (green)
   * @param onComplete Optional callback fired after toast disappears
   */
  showToast(
    message: string,
    duration = TOAST_DURATION_BRIEF,
    type: 'info' | 'warning' | 'success' | 'error' = 'info',
    onComplete?: () => void
  ) {
    if (!message) return;

    const minDuration = (type === 'warning' || type === 'error') ? 4500 : 1200;
    const effectiveDuration = Math.max(Number(duration) || 0, minDuration);

    const toastId = ++this.toastIdSequence;
    const toastItem = {
      id: toastId,
      message: String(message),
      type: type,
      isClosing: false
    };

    this.ngZone.run(() => {
      this.activeToasts = [...this.activeToasts, toastItem];
      this.safeDetectChanges();
    });

    const closeTimer = setTimeout(() => {
      this.startClosingToast(toastId);
    }, effectiveDuration);

    this.toastTimers.set(toastId, { closeTimer, removeTimer: null, onComplete });
  }

  private startClosingToast(toastId: number): void {
    const entry = this.toastTimers.get(toastId);
    if (entry?.closeTimer) {
      clearTimeout(entry.closeTimer);
      entry.closeTimer = null;
    }

    const exists = this.activeToasts.some(t => t.id === toastId);
    if (!exists) {
      this.toastTimers.delete(toastId);
      return;
    }

    this.ngZone.run(() => {
      this.activeToasts = this.activeToasts.map(t =>
        t.id === toastId ? { ...t, isClosing: true } : t
      );
      this.safeDetectChanges();
    });

    if (entry?.removeTimer) {
      clearTimeout(entry.removeTimer);
    }

    const removeTimer = setTimeout(() => {
      this.finalizeRemoveToast(toastId);
    }, 300);

    if (entry) {
      entry.removeTimer = removeTimer;
    } else {
      this.toastTimers.set(toastId, { closeTimer: null, removeTimer });
    }
  }

  private finalizeRemoveToast(toastId: number): void {
    const entry = this.toastTimers.get(toastId);
    if (entry?.closeTimer) clearTimeout(entry.closeTimer);
    if (entry?.removeTimer) clearTimeout(entry.removeTimer);
    const onComplete = entry?.onComplete;
    this.toastTimers.delete(toastId);

    this.ngZone.run(() => {
      this.activeToasts = this.activeToasts.filter(t => t.id !== toastId);
      this.safeDetectChanges();
      if (onComplete) {
        onComplete();
      }
    });
  }

  dismissToast(toastId: number): void {
    this.startClosingToast(toastId);
  }

  private clearAllToastTimers(): void {
    this.toastTimers.forEach(entry => {
      if (entry.closeTimer) clearTimeout(entry.closeTimer);
      if (entry.removeTimer) clearTimeout(entry.removeTimer);
    });
    this.toastTimers.clear();
  }

  onHoldClick() {
    if (this.cart.length === 0) return;

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    const formattedTimestamp = `${yyyy}-${mm}-${dd} ${timeStr}`;

    const heldItem: HeldOrder = {
      id: HOLD_ID_PREFIX + Date.now(),
      timestamp: formattedTimestamp,
      customerCode: this.selectedCustomerCode || undefined,
      customerName: this.selectedCustomerName || undefined,
      orderType: this.orderType,
      tableCode: this.selectedTableCode || undefined,
      tableName: this.selectedTableName || undefined,
      waiterCode: this.selectedWaiterCode || undefined,
      waiterName: this.selectedWaiterName || undefined,
      status: 'SELLING_PRICE',
      items: JSON.parse(JSON.stringify(this.cart)),
      totalProducts: this.cart.reduce((sum, item) => sum + item.qty, 0),
      totalAmount: this.grandTotal,
      isExpanded: false
    };

    // TODO: Persist held order to backend API when endpoint is available
    this.heldOrders.unshift(heldItem);
    localStorage.setItem(this.getHeldOrdersStorageKey(), JSON.stringify(this.heldOrders));

    // Clear active cart
    this.cart = [];
    this.invalidateCartGroupsCache();
    this.selectedCustomerCode = '';
    this.selectedCustomerName = '';
    this.customerSearch = '';
    this.resetClassicPanelFields();
    this.deliveryCustomerPhone = '';
    this.deliveryCustomerName = '';
    this.deliveryCustomerAddress = '';
    this.deliveryFulfillmentMode = 'DELIVERY';
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.selectedTableCode = '';
    this.selectedTableName = '';
    this.selectedSubBillGroup = 'A';
    this.selectedSeats = [];
    this.kotGuestCount = null;
    this.customerErrorMessage = '';

    this.showToast('Order held successfully', TOAST_DURATION_DEFAULT, 'info');
    this.safeDetectChanges();
  }

  onUnholdClick() {
    this.openHoldListPanel();
  }

  onWaitlistClick() {
    this.showToast('Waitlist feature is coming soon!', 1500, 'info');
  }

  onEditTableClick() {
    if (this.orderType === 'Dine In') {
      this.openSelectTablePanel();
    } else {
      this.showToast('Table selection is only available for Dine In', 1500, 'warning');
    }
  }

  unholdOrder(heldOrder: HeldOrder) {
    if (this.cart.length > 0) {
      this.openSweetAlert({
        title: 'Replace Cart Items?',
        text: 'Current cart items will be replaced with this held order.',
        icon: 'question',
        confirmText: 'Yes, Load Cart',
        cancelText: 'Cancel',
        onConfirm: () => {
          this.processUnholdOrder(heldOrder);
        }
      });
    } else {
      this.processUnholdOrder(heldOrder);
    }
  }

  private processUnholdOrder(heldOrder: HeldOrder) {
    // Restore saved items to active cart
    this.cart = JSON.parse(JSON.stringify(heldOrder.items));
    this.invalidateCartGroupsCache();
    if (heldOrder.customerCode || heldOrder.customerName) {
      this.selectedCustomerCode = heldOrder.customerCode || '';
      this.selectedCustomerName = heldOrder.customerName || '';
      this.customerSearch = heldOrder.customerName || '';
    }
    if (heldOrder.tableCode || heldOrder.tableName) {
      this.selectedTableCode = heldOrder.tableCode || '';
      this.selectedTableName = heldOrder.tableName || '';
      this.orderType = heldOrder.orderType || 'Dine In';
    }

    // Remove from heldOrders
    this.heldOrders = this.heldOrders.filter(h => h.id !== heldOrder.id);
    localStorage.setItem(this.getHeldOrdersStorageKey(), JSON.stringify(this.heldOrders));
    this.closeSidePanel();
    this.isTableViewActive = false;
    this.showToast('Order unheld and loaded into cart', TOAST_DURATION_DEFAULT, 'info');
    this.safeDetectChanges();
  }

  discardHeldOrder(heldOrder: HeldOrder, event: Event) {
    event.stopPropagation();
    this.openSweetAlert({
      title: 'Discard Held Order?',
      text: 'Are you sure you want to discard this held order? This action cannot be undone.',
      icon: 'danger',
      confirmText: 'Yes, Discard',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.heldOrders = this.heldOrders.filter(h => h.id !== heldOrder.id);
        localStorage.setItem(this.getHeldOrdersStorageKey(), JSON.stringify(this.heldOrders));
        this.showToast('Held order discarded', TOAST_DURATION_DEFAULT, 'info');
        this.safeDetectChanges();
      }
    });
  }

  toggleHeldOrderDetails(heldOrder: HeldOrder) {
    heldOrder.isExpanded = !heldOrder.isExpanded;
    this.safeDetectChanges();
  }

  get filteredHeldOrders(): HeldOrder[] {
    if (!this.holdSearchQuery.trim()) {
      return this.heldOrders;
    }
    const q = this.holdSearchQuery.toLowerCase();
    return this.heldOrders.filter(h =>
      h.timestamp.toLowerCase().includes(q) ||
      h.status.toLowerCase().includes(q) ||
      (h.customerName && h.customerName.toLowerCase().includes(q)) ||
      h.items.some(i => i.Product_Name.toLowerCase().includes(q))
    );
  }

  getHeldOrdersStorageKey(): string {
    const b = this.selectedBranchCode || 'DEFAULT';
    return `POS_HELD_ORDERS_${b}`;
  }

  initSampleHeldOrders() {
    const key = this.getHeldOrdersStorageKey();
    const stored = localStorage.getItem(key) || localStorage.getItem('POS_HELD_ORDERS');
    if (stored) {
      try {
        this.heldOrders = JSON.parse(stored);
      } catch (e) {
        this.heldOrders = [];
      }
    } else {
      this.heldOrders = [];
    }
  }

  /** KOT details list-la irundhu bill edit-la replace aana rows-a edukkum */
  dropEditReplaced(list: any): any {
    return Array.isArray(list) ? list.filter((i: any) => !this.isReplacedByBillEdit(i)) : list;
  }

  /** Bill edit-la replace aana KOT row: Is_Active 'D' aana item cancel illa */
  isReplacedByBillEdit(i: any): boolean {
    const active = String(i?.Is_Active || 'A').toUpperCase();
    const st = String(i?.Item_Status || i?.Status || '').toUpperCase();
    return active === 'D' && st !== 'CANCELLED' && st !== 'CANCEL';
  }

  toggleOrderDetails(order: PlacedOrder) {
    if (!order.isExpanded && (!order.Items || order.Items.length === 0)) {
      const kotId = (order as any).KOT_Id;
      if (kotId) {
        this.posService.getKOTById(kotId).subscribe({
          next: (res: any) => {
            const dataObj = res?.data || res;
            if (dataObj?.main) {
              (order as any).Chair_Names = (order as any).Chair_Names || dataObj.main.Chair_Names || '';
              (order as any).Sub_Bill_Group = (order as any).Sub_Bill_Group || dataObj.main.Sub_Bill_Group || 'A';
              (order as any).Guest_Count = (order as any).Guest_Count || dataObj.main.Guest_Count || 1;
            }
            const rawDetails = dataObj?.details || dataObj?.Details;
            // Bill update panna podhu replace aana pazhaya rows (Is_Active 'D', item cancel illa) kaatta vendaam -
            // illana "CANCELLED" + pudhu rows rendum theriyum. Unmaiyaa cancel aana item mattum kaattum.
            const details = Array.isArray(rawDetails)
              ? rawDetails.filter((i: any) => !this.isReplacedByBillEdit(i))
              : rawDetails;
            if (details) {
              order.Items = details.map((i: any) => ({
                Product_Code: i.Product_Code,
                Product_Name: i.Product_Name,
                Variant_Name: i.Variant_Name || '',
                Kitchen_Code: i.Kitchen_Code || '',
                Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Is_Active: (i.Is_Active || 'A').toUpperCase(),
                qty: parseFloat(i.Qty) || 0,
                Selling_Price: parseFloat(i.Rate) || 0,
                totalAmount: parseFloat(i.Amount) || 0,
                Sub_KOT_No: this.parseSubKotNo(i)
              }));
            }
            order.isExpanded = true;
            this.safeDetectChanges();
          },
          error: (err) => {
            console.error('Failed to load KOT details:', err);
            order.isExpanded = true;
            this.safeDetectChanges();
          }
        });
      } else {
        order.isExpanded = true;
        this.safeDetectChanges();
      }
    } else {
      order.isExpanded = !order.isExpanded;
      this.safeDetectChanges();
    }
  }

  reOrder(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) return;

    const populateCart = (items: any[]) => {
      // Resume the KOT session so bottom button becomes "Save KOT" / "Reorder KOT"
      this.currentKotId = kotId;
      this.cart = []; // Empty cart so user can add fresh reorder items from menu
      this.orderType = (order.Order_Type === 'Direct Bill' ? 'Take Away' : (order.Order_Type || 'Dine In')) as 'Dine In' | 'Take Away' | 'Delivery';

      // Dynamically calculate the next Sub KOT number from existing items of this KOT
      const existingSubKotNums = (items || []).map((i: any) => this.parseSubKotNo(i));
      const maxSubKot = existingSubKotNums.length > 0 ? Math.max(...existingSubKotNums, 1) : 1;
      this.reorderNextSubKotNo = maxSubKot + 1;

      // Update cached activeKot in memory so nextNewSubKotNo getter is in sync
      const activeKot = (this.rawKotRecords || []).find((k: any) => k && (k.KOT_Id === kotId || String(k.KOT_Id) === String(kotId)));
      if (activeKot) {
        activeKot.Items = items;
      }

      // Restore Party Group & Occupied Seats for this KOT
      this.selectedSubBillGroup = (order as any).Sub_Bill_Group || 'A';
      const chairNamesStr = (order as any).Chair_Names || '';
      if (chairNamesStr) {
        this.selectedSeats = chairNamesStr.split(',')
          .map((s: string) => parseInt(s.replace(/\D/g, ''), 10))
          .filter((n: number) => !isNaN(n) && n > 0);
      } else {
        this.selectedSeats = [];
      }
      this.kotGuestCount = (order as any).Guest_Count || (this.selectedSeats.length > 0 ? this.selectedSeats.length : 1);

      if (order.Table_Code) {
        this.selectedTableCode = order.Table_Code;
        const tb = this.floorTables.find(t => t.Table_Code === order.Table_Code);
        const partyLabel = (order as any).Sub_Bill_Group ? ` (Party ${(order as any).Sub_Bill_Group}${chairNamesStr ? ': ' + chairNamesStr : ''})` : '';
        this.selectedTableName = tb ? `${tb.Floor_Name} - ${tb.Table_Name}${partyLabel}` : `${order.Table_Name || ''}${partyLabel}`;
      } else {
        this.selectedTableCode = '';
        this.selectedTableName = '';
      }

      if (order.Customer_Code) {
        this.selectedCustomerCode = order.Customer_Code;
        this.selectedCustomerName = order.Customer_Name;
        this.customerSearch = order.Customer_Name;
      } else {
        this.selectedCustomerCode = '';
        this.selectedCustomerName = '';
        this.customerSearch = '';
      }

      this.closeSidePanel();
      this.isTableViewActive = false;
      this.safeDetectChanges();
    };

    // Always fetch latest items from getKOTById API to ensure accurate sub-KOT calculation
    this.posService.getKOTById(kotId).subscribe({
      next: (res: any) => {
        const dataObj = res?.data || res;
        if (dataObj?.main) {
          (order as any).Chair_Names = (order as any).Chair_Names || dataObj.main.Chair_Names || '';
          (order as any).Sub_Bill_Group = (order as any).Sub_Bill_Group || dataObj.main.Sub_Bill_Group || 'A';
          (order as any).Guest_Count = (order as any).Guest_Count || dataObj.main.Guest_Count || 1;
        }
        const details = this.dropEditReplaced(dataObj?.details || dataObj?.Details || dataObj?.Items);
        if (details && Array.isArray(details)) {
          const mappedItems = details.map((i: any) => {
            const qty = parseFloat(i.Qty) || 0;
            const rate = parseFloat(i.Rate) || 0;
            return {
              Product_Code: i.Product_Code,
              Product_Name: i.Product_Name,
              Variant_Name: i.Variant_Name || '',
              Kitchen_Code: i.Kitchen_Code || '',
              Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
              Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
              Is_Active: (i.Is_Active || 'A').toUpperCase(),
              qty,
              Selling_Price: rate,
              totalAmount: parseFloat(i.Amount) || (qty * rate),
              Sub_KOT_No: this.parseSubKotNo(i),
              KOT_Id: i.KOT_Id || kotId,
              KOT_No: i.KOT_No || order.Order_No
            };
          });
          order.Items = mappedItems;
          populateCart(mappedItems);
        } else {
          populateCart(order.Items || []);
        }
      },
      error: (err) => {
        console.error('Failed to load KOT details for reorder:', err);
        populateCart(order.Items || []);
      }
    });
  }

  /**
   * Initiates the billing / checkout flow for a placed KOT.
   *
   * FLOW:
   *  1. Sets isCheckoutMode = true â€” hides add-item UI, shows payment buttons.
   *  2. Prefills customer, table, order-type from the order card.
   *  3. Loads all KOT items into cart (locked, isExisting = true).
   *  4. If the order has no Items â†’ lazy loads via getKOTById API first.
   */
  payBill(order: PlacedOrder, loadToCart: boolean = true) {
    const kotId = (order as any).KOT_Id;
    if (!kotId) return;

    this.posService.checkoutKOT(kotId).subscribe({
      next: (checkoutRes: any) => {
        console.log('KOT checkout status updated on backend:', checkoutRes);

        // Update status locally
        order.Status = 'CHECKOUT';
        const rawRecord = this.rawKotRecords.find(k => k.KOT_Id === kotId);
        if (rawRecord) {
          rawRecord.Order_Status = 'CHECKOUT';
        }

        // Refresh the list tab view
        this.filterPlacedOrdersByTab();

        this.showToast('KOT checked out successfully', 1500, 'info');

        // Only populate cart and open checkout screen if loadToCart is true
        if (!loadToCart) {
          this.safeDetectChanges();
          return;
        }

        const populateCartAndCheckout = (items: any[]) => {
          this.currentKotId = kotId;
          this.isCheckoutMode = true; // Enter checkout mode
          this.isPrintReceiptAfterSave = true; // Default to true on checkout click

          // Restore Party Group & Occupied Seats for this KOT
          this.selectedSubBillGroup = (order as any).Sub_Bill_Group || 'A';
          const chairNamesStr = (order as any).Chair_Names || '';
          if (chairNamesStr) {
            this.selectedSeats = chairNamesStr.split(',')
              .map((s: string) => parseInt(s.replace(/\D/g, ''), 10))
              .filter((n: number) => !isNaN(n) && n > 0);
          } else {
            this.selectedSeats = [];
          }
          this.kotGuestCount = (order as any).Guest_Count || (this.selectedSeats.length > 0 ? this.selectedSeats.length : 1);

          // Prefill customer info if available on order card
          this.selectedCustomerCode = order.Customer_Code || '';
          this.selectedCustomerName = order.Customer_Name || 'Walk-In';
          this.customerSearch = this.selectedCustomerName ? ('Customer Name : ' + this.selectedCustomerName) : '';

          // Prefill table and order type details to prevent checkout validation warnings
          if (order.Table_Code) {
            this.selectedTableCode = order.Table_Code;
            const tb = this.floorTables.find(t => t.Table_Code === order.Table_Code);
            const partyLabel = (order as any).Sub_Bill_Group ? ` (Party ${(order as any).Sub_Bill_Group}${chairNamesStr ? ': ' + chairNamesStr : ''})` : '';
            this.selectedTableName = tb ? `${tb.Floor_Name} - ${tb.Table_Name}${partyLabel}` : `${order.Table_Name || order.Table_Code}${partyLabel}`;
          }
          if (order.Order_Type) {
            this.orderType = (order.Order_Type === 'Direct Bill' ? 'Take Away' : order.Order_Type) as 'Dine In' | 'Take Away' | 'Delivery';
          }

          // Populate cart with all KOT items (locked read-only)
          this.cart = this.mapKotItemsToCart(items);

          this.closeSidePanel();
          this.isTableViewActive = false;

          // Directly activate In-Cart Payment mode!
          this.onPayClick();

          this.safeDetectChanges();
        };

        // Always load latest items from KOTById API to ensure KOT_Id, KOT_No, and Sub_KOT_No are fully set
        this.posService.getKOTById(kotId).subscribe({
          next: (res: any) => {
            const dataObj = res?.data || res;
            if (dataObj?.main) {
              (order as any).Chair_Names = (order as any).Chair_Names || dataObj.main.Chair_Names || '';
              (order as any).Sub_Bill_Group = (order as any).Sub_Bill_Group || dataObj.main.Sub_Bill_Group || 'A';
              (order as any).Guest_Count = (order as any).Guest_Count || dataObj.main.Guest_Count || 1;
            }
            const details = this.dropEditReplaced(dataObj?.details || dataObj?.Details);
            if (details) {
              const mappedItems = details.map((i: any) => ({
                Product_Code: i.Product_Code,
                Product_Name: i.Product_Name,
                Variant_Name: i.Variant_Name || '',
                Kitchen_Code: i.Kitchen_Code || '',
                Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Is_Active: (i.Is_Active || 'A').toUpperCase(),
                qty: parseFloat(i.Qty) || 0,
                Selling_Price: parseFloat(i.Rate) || 0,
                Sub_KOT_No: this.parseSubKotNo(i),
                KOT_Id: i.KOT_Id,
                KOT_No: i.KOT_No
              }));
              order.Items = mappedItems;
              populateCartAndCheckout(mappedItems);
            } else {
              // Fallback to order.Items if details is empty
              populateCartAndCheckout(order.Items || []);
            }
          },
          error: (err) => {
            console.error('Failed to load KOT details for pay bill:', err);
            populateCartAndCheckout(order.Items || []);
          }
        });
      },
      error: (err) => {
        console.error('CheckoutKOT API call failed during payBill:', err);
        this.showToast('Checkout status update failed', 2000, 'warning');
      }
    });
  }

  // â”€â”€ Checkout & Payment Submissions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /**
   * Calls CheckoutKOT API then CompleteKOT API in sequence.
   *
   * FLOW:
   *  1. CheckoutKOT(currentKotId, isActiveStatus) â€” marks KOT as billed in backend.
   *  2. CompleteKOT(currentKotId) â€” transitions status to COMPLETED.
   *  3. finalizeCheckoutActions() â€” shows toast, calls placeOrder(), switches to BILLED tab.
   *
   * @param isActiveStatus  Is_Active flag sent to CheckoutKOT API ('D' = Done).
   */
  saveBillForPayment(paymentMode: string) {
    if (!this.ensureActiveShiftOrBlock()) return;
    /* [DISABLED Split Bill & Merge Bill]
    if (this.isSplitQueueActive && this.activeSplitCheck) {
      this.saveCurrentSplitCheckPayment(paymentMode);
      return;
    }
    if (this.isMergeBillActive) {
      this.saveMergedBillPayment(paymentMode);
      return;
    }
    */
    const isDirectBill = !this.currentKotId || (this.orderType !== 'Dine In' && this.orderType !== 'Delivery');
    const custSnapshot = this.captureClassicPanelCustomerSnapshot();

    if (isDirectBill) {
      const orderTypeVal = this.orderType === 'Take Away' ? 'TAKE_AWAY' : (this.orderType === 'Delivery' ? 'DELIVERY' : 'DIRECT_BILL');
      const directPayload = {
        Branch_Code: this.selectedBranchCode || 'B00001',
        Order_Type: orderTypeVal,
        Table_Code: this.selectedTableCode || null,
        Chair_Names: this.getFormattedChairNames() || null,
        Sub_Bill_Group: this.selectedSubBillGroup || 'A',
        Customer_Code: this.selectedCustomerCode || null,
        Customer_Name: this.selectedCustomerName || null,
        Mobile_No: this.kotCustomerMobile || this.selectedCustomerPhone || null,
        Sub_Total: parseFloat((this.subTotal || 0).toFixed(2)),
        Discount_Percentage: this.subTotal > 0 ? parseFloat(((this.effectiveDiscountAmount / this.subTotal) * 100).toFixed(2)) : 0,
        Discount_Amount: parseFloat((this.effectiveDiscountAmount || 0).toFixed(2)),
        Discount_Note: this.discountNote || null,
        Service_Charge: parseFloat((this.serviceChargeAmount || 0).toFixed(2)),
        Service_Charge_Note: this.serviceChargeNote || null,
        Delivery_Charge: parseFloat((this.deliveryChargeAmount || 0).toFixed(2)),
        Delivery_Charge_Note: this.deliveryChargeNote || null,
        Add_Charge: parseFloat((this.addChargeAmount || 0).toFixed(2)),
        Add_Charge_Note: this.addChargeNote || null,
        Tax_Amount: parseFloat((this.gstAmount || 0).toFixed(2)),
        CGST_Amount: parseFloat((this.cgstAmount || 0).toFixed(2)),
        SGST_Amount: parseFloat((this.sgstAmount || 0).toFixed(2)),
        Round_Off: parseFloat((this.roundOff || 0).toFixed(2)),
        Net_Amount: parseFloat((this.grandTotal || 0).toFixed(2)),
        Paid_Amount: parseFloat((this.grandTotal || 0).toFixed(2)),
        Payment_Mode: paymentMode,
        Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT')
          ? this.buildSplitPaymentReference()
          : '',
        Tenders: this.buildTendersPayload(paymentMode),
        Remarks: '',
        Created_By: this.currentCashierCode || 'admin',
        Till_Code: this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || undefined,
        Shift_Id: this.activeShift?.Shift_Id || undefined,
        Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined,
        Items: this.getEffectiveDiscountCart().map(i => {
          const itemRate = Number(i.Selling_Price) || 0;
          const itemQty = Number(i.qty) || 0;
          const itemGross = parseFloat((itemRate * itemQty).toFixed(2));
          const itemDisc = Number(i.discAmount) || 0;
          const itemNet = Math.max(0, itemGross - itemDisc);
          const gstPct = this.getItemGstRate(i);
          let itemTax = 0;
          if (gstPct > 0) {
            itemTax = this.gstInclusiveSetting
              ? parseFloat((itemNet - (itemNet / (1 + (gstPct / 100)))).toFixed(2))
              : parseFloat((itemNet * (gstPct / 100)).toFixed(2));
          }
          const itemFinalNet = this.gstInclusiveSetting ? itemNet : parseFloat((itemNet + itemTax).toFixed(2));
          const cgstPct = parseFloat((gstPct / 2).toFixed(2));
          const sgstPct = parseFloat((gstPct / 2).toFixed(2));
          const cgstAmt = parseFloat((itemTax / 2).toFixed(2));
          const sgstAmt = parseFloat((itemTax - cgstAmt).toFixed(2));

          return {
            Product_Code: i.Product_Code,
            Product_Name: i.Product_Name,
            Category_Code: i.Category_Code || '',
            Variant_Code: i.Variant_Code || '',
            Variant_Name: i.Variant_Name || '',
            Kitchen_Code: i.Kitchen_Code || '',
            Qty: i.qty,
            Rate: i.Selling_Price,
            Amount: itemGross,
            Discount_Percentage: i.discPercent || 0,
            Discount_Amount: itemDisc,
            Tax_Percentage: gstPct,
            Tax_Amount: itemTax,
            CGST_Percentage: cgstPct,
            CGST_Amount: cgstAmt,
            SGST_Percentage: sgstPct,
            SGST_Amount: sgstAmt,
            Net_Amount: itemFinalNet
          };
        })
      };

      const cachedDeliveryOrderId = this.activeDeliveryOrderId;
      this.saveDirectOrUpdate(directPayload, this.pendingBillEdit).subscribe({
        next: (res: any) => {
          if (!res || res.status === false) {
            console.error('SaveDirectBill API returned failure:', res);
            this.showToast(res?.message || 'Unable to save direct bill. Please try again.', TOAST_DURATION_WARNING, 'warning');
            this.safeDetectChanges();
            return;
          }
          console.log('Direct Bill saved successfully via SaveDirectBill API:', res);
          const backendRow = (Array.isArray(res?.data) ? res?.data?.[0] : res?.data) || {};
          const billId = backendRow.Bill_Id || backendRow.bill_id || null;
          // ✅ FIX: Prefer formatted Bill_No string (e.g. "Bo/15/26-27") over raw numeric Bill_Id
          const realBillNo = backendRow.Bill_No || backendRow.bill_no || billId || backendRow.Order_No || backendRow.order_no || '';
          this.currentKotId = backendRow.KOT_Id || this.currentKotId;
          // ✅ FIX: Set previewOrderId before handleBillSaveSuccess so receipt-template can API-fetch correct bill
          this.previewOrderId = backendRow.KOT_Id ? Number(backendRow.KOT_Id) : (this.currentKotId ? Number(this.currentKotId) : null);
          const kotNo = backendRow.KOT_No || backendRow.kot_no || this.resolveKotNoFromResponse(res) || (this.currentKotId ? ('#' + this.currentKotId) : '');

          if (cachedDeliveryOrderId && cachedDeliveryOrderId > 0) {
            this.deliveryOrderService.markBilled({
              Delivery_Id: cachedDeliveryOrderId,
              Bill_Id: billId ? Number(billId) : null,
              Bill_No: realBillNo ? String(realBillNo) : null,
              KOT_Id: backendRow.KOT_Id ? Number(backendRow.KOT_Id) : null,
              KOT_No: kotNo ? String(kotNo) : null,
              Updated_By: this.currentCashierCode || 'admin'
            }).pipe(catchError(() => of(null))).subscribe(() => {
              this.refreshDeliveryPendingCount();
              this.deliveryQueueRefreshTick++;
            });
          }

          this.syncClassicCustomerSnapshotToMaster(custSnapshot);
          this.handleBillSaveSuccess(res, paymentMode, backendRow);
        },
        error: (err: any) => {
          console.error('SaveDirectBill API failed:', err);
          this.showToast('Failed to save direct bill – check console', TOAST_DURATION_WARNING, 'warning');
        }
      });
      return;
    }

    if (!this.currentKotId) {
      this.showToast('No active KOT ID found to complete payment', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }

    const payload = {
      KOT_Id: this.currentKotId,
      Discount_Percentage: this.subTotal > 0 ? parseFloat(((this.effectiveDiscountAmount / this.subTotal) * 100).toFixed(2)) : 0,
      Discount_Amount: parseFloat((this.effectiveDiscountAmount || 0).toFixed(2)),
      Discount_Note: this.discountNote || null,
      Service_Charge: parseFloat((this.serviceChargeAmount || 0).toFixed(2)),
      Service_Charge_Note: this.serviceChargeNote || null,
      Delivery_Charge: parseFloat((this.deliveryChargeAmount || 0).toFixed(2)),
      Delivery_Charge_Note: this.deliveryChargeNote || null,
      Add_Charge: parseFloat((this.addChargeAmount || 0).toFixed(2)),
      Add_Charge_Note: this.addChargeNote || null,
      Tax_Amount: parseFloat((this.gstAmount || 0).toFixed(2)),
      CGST_Amount: parseFloat((this.cgstAmount || 0).toFixed(2)),
      SGST_Amount: parseFloat((this.sgstAmount || 0).toFixed(2)),
      Round_Off: parseFloat((this.roundOff || 0).toFixed(2)),
      Paid_Amount: parseFloat((this.grandTotal || 0).toFixed(2)),
      Payment_Mode: paymentMode,
      Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT')
        ? this.buildSplitPaymentReference()
        : '',
      Tenders: this.buildTendersPayload(paymentMode),
      Remarks: '',
      Created_By: this.currentCashierCode || 'admin',
      Till_Code: this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || undefined,
      Shift_Id: this.activeShift?.Shift_Id || undefined,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined
    };

    this.posService.saveBill(payload).subscribe({
      next: (res: any) => {
        if (!res || res.status === false) {
          console.error('SaveBill API returned failure:', res);
          this.showToast(res?.message || 'Unable to save bill. Please try again.', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }
        console.log('Bill saved successfully via SaveBill API:', res);
        const backendRow = (Array.isArray(res?.data) ? res?.data?.[0] : res?.data) || {};
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        this.handleBillSaveSuccess(res, paymentMode, backendRow);
      },
      error: (err: any) => {
        console.error('SaveBill failed:', err);
        this.showToast('Failed to save bill – check console', TOAST_DURATION_WARNING, 'warning');
      }
    });
  }

  private handleBillSaveSuccess(res: any, paymentMode: string, backendRow: any) {
    {
      const billEditSnap = this.pendingBillEdit;
      this.pendingBillEdit = null;
      this.finalizeBillEdit(billEditSnap, backendRow?.Bill_No || backendRow?.bill_no || '');
    }
    // Capture state synchronously before clearing (Rule 4.1)
    const cachedCartForPrint = this.getEffectiveDiscountCart().map((i: any) => ({ ...i }));
    const billId = backendRow?.Bill_Id || backendRow?.bill_id || null;
    // ✅ FIX: Prefer formatted Bill_No string (e.g. "Bo/15/26-27") over raw numeric Bill_Id for display
    const realBillNo = backendRow?.Bill_No || backendRow?.bill_no || billId || backendRow?.Order_No || backendRow?.order_no || '';
    const cachedTableCode = this.selectedTableCode;
    const cachedSubBillGroup = this.selectedSubBillGroup;
    const cachedBranch = this.selectedBranchCode || DEFAULT_BRANCH_CODE;
    const cachedKotId = (backendRow?.KOT_Id ? Number(backendRow.KOT_Id) : null) || (this.currentKotId ? Number(this.currentKotId) : undefined);

    // Disjoint-Set Party Grouping: Free occupied seats for this party upon successful bill settlement
    if (cachedTableCode || cachedKotId) {
      this.tableOpsService.freeSeats({
        Branch_Code: cachedBranch,
        Table_Code: cachedTableCode || '',
        Sub_Bill_Group: cachedSubBillGroup || undefined,
        KOT_Id: cachedKotId || undefined
      }).subscribe({
        next: () => {
          this.loadSeatStatuses();
          this.reloadFloorTables();
        },
        error: (e) => {
          console.error('Error freeing party seats on bill save:', e);
          this.reloadFloorTables();
        }
      });
    } else {
      this.reloadFloorTables();
    }

    // Dynamically read exact backend Net_Amount from saved row response
    const backendNetAmt = parseFloat(backendRow.Net_Amount || backendRow.NetAmt || backendRow.net_amount || backendRow.netamt);
    const cachedGrandTotalForPrint = !isNaN(backendNetAmt) ? backendNetAmt : this.receiptGrandTotal;
    // Last Bill: bill save aanadhum udane update (server reload-ku wait panna vendaam)
    this.pushClassicLastBill(String(realBillNo || ''), cachedGrandTotalForPrint, paymentMode);

    // If it was Takeaway Flow, trigger kitchen printing now that payment is complete!
    if ((this.isTakeAwayPayFirstFlow || (this.orderType || '').toUpperCase().includes('TAKE')) && !this.isDirectBillFlow) {
      const kotForPrint = this.resolveKotNoFromResponse(res, this.takeAwaySavedKotNo)
        || backendRow?.KOT_No || backendRow?.kot_no || this.takeAwaySavedKotNo || (this.currentKotId ? ('#' + this.currentKotId) : '');
      // Bill receipt mudhalla print aaganum (KOT print-ku wait panna kudaadhu).
      // Bakery mode-la kitchen KOT print venaam -> skip (POS screen bill print slow-a irundhadhu idhanaala)
      if (!this.branchSettingsService.isBakeryMode(this.selectedBranchCode || undefined)) {
        const kotCart = cachedCartForPrint;
        setTimeout(() => this.printKitchenKOTReceipts(kotForPrint, false, kotCart), 700);
      }
      this.isTakeAwayPayFirstFlow = false;
      this.takeAwaySavedKotNo = '';
    }

    // Update local KOT state immediately to transition table to Available
    const activeKot = this.rawKotRecords.find((k: any) => k.KOT_Id === this.currentKotId);
    if (activeKot) {
      activeKot.Order_Status = 'BILLED';
      activeKot.Is_Active = 'D';
    }
    this.rebuildOccupiedTables();
    this.reloadKotList();
    this.refreshDeliveryPendingCount();
    this.deliveryQueueRefreshTick++;
    this.reloadProductsSilently(); // Instantly update stock badges without page reload
    this.todayCounterBillCount++;
    this.refreshClassicLastBillSoon();
    this.loadTodayCounterBillCount();

    // Play success chime sound if payment sound alert is enabled
    if (this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode)) {
      this.playSuccessSound(true);
    }

    // Speak the amount out loud in Tamil if voice alert is enabled
    if (this.enablePaymentVoiceAlert) {
      this.paymentQrService.speakAmount(this.grandTotal);
    }

    // Show Payment Success toast popup
    this.successToastAmount = this.grandTotal;
    this.successPaymentMode = paymentMode;
    this.showPaymentSuccessToast = this.enableAmountReceivedPopup;
    this.safeDetectChanges();

    if (this.successToastTimer) {
      clearTimeout(this.successToastTimer);
    }

    if (this.isDirectBillFlow) {
      // ── OPTIMIZED DIRECT BILL PATH — Zero DOM dependency, < 500ms receipt print ──
      // Rule 4.1: Capture ALL state synchronously BEFORE placeOrder() clears cart/variables.
      const cachedBranchCode = this.selectedBranchCode;
      const cachedKotId = this.currentKotId;
      const cachedCart = this.getEffectiveDiscountCart().map((i: any) => ({ ...i }));
      const cachedSubTotal = this.subTotal;
      const cachedGstAmount = this.gstAmount;
      const cachedReceiptServiceCharge = this.receiptServiceCharge;
      const cachedGrandTotal = this.grandTotal;
      const cachedDiscountAmount = this.effectiveDiscountAmount;
      const cachedOrderType = this.orderType;
      const cachedTableName = this.selectedTableName;
      const cachedCustomerName = this.selectedCustomerName;
      const cachedCustomerPhone = this.selectedCustomerPhone;
      const cachedWaiterName = this.selectedWaiterName;

      // Build branch profile from already-loaded branches array (zero extra API calls needed)
      const cachedBranchProfile = this.buildBranchProfile(cachedBranchCode);
      const directBillId = backendRow?.Bill_Id || backendRow?.bill_id || null;
      const directKotId = (backendRow?.KOT_Id ? Number(backendRow.KOT_Id) : null) || (cachedKotId ? Number(cachedKotId) : null);
      // ✅ User requirement: In Direct Bill, Dine In, and Takeaway, ALWAYS use Bill_No
      const realBillNo = backendRow?.Bill_No || backendRow?.bill_no || directBillId || backendRow?.Order_No || backendRow?.order_no || '';
      const rawKotNo = backendRow?.KOT_No || backendRow?.kot_no || this.resolveKotNoFromResponse(res, this.takeAwaySavedKotNo) || (directKotId ? ('#' + directKotId) : '');
      const realKotNo = formatKotLast6Digits(rawKotNo);
      const cachedTillName = resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Name') || this.activeTillCode);
      // Bundle all cached data into a single immutable snapshot for the print method
      const cachedPrintData = {
        branchCode: cachedBranchCode,
        kotId: directKotId,
        billId: directBillId,
        billNo: realBillNo,
        orderNo: realBillNo,
        kotNo: realKotNo,
        cart: cachedCart,
        subTotal: cachedSubTotal,
        gstAmount: cachedGstAmount,
        receiptServiceCharge: cachedReceiptServiceCharge,
        grandTotal: cachedGrandTotal,
        receiptGrandTotal: cachedGrandTotal,
        discountAmount: cachedDiscountAmount,
        orderType: cachedOrderType,
        tableName: cachedTableName,
        customerName: cachedCustomerName,
        customer: cachedCustomerName,
        customerPhone: cachedCustomerPhone,
        cashierName: this.currentCashierName || 'Admin',
        waiterName: cachedWaiterName || this.currentCashierName || 'Admin',
        cashGivenAmount: this.cashGivenAmount,
        branchProfile: cachedBranchProfile,
        tillCodeActual: this.activeTillCode || (typeof localStorage !== 'undefined' ? (localStorage.getItem('Till_Code') || '') : '') || 'C00001',
        tillCode: cachedTillName,
        tillName: cachedTillName,
        paymentMode: paymentMode,
        dateStr: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      };

      this.currentPrintData = { ...cachedPrintData };
      this.previewOrderId = directKotId;
      this.lastOrderId = realBillNo;

      // Rule 4.1 & 6.6: Place order locally to register it
      this.isReceiptFromUpiSuccess = true;
      this.placeOrder(false, realBillNo || undefined);

      // Reset checkout UI states and clear cart immediately so UI feels instant
      this.isCheckoutMode = false;
      this.showPaymentOptions = false;
      this.selectedListTab = 'BILLED';
      this.isDirectBillFlow = false;
      this.newOrder(); // Clears cart and resets variables safely
      this.safeDetectChanges();

      // Trigger print jobs immediately in parallel using cached cart snapshots
      if (this.individualTokenSetting) {
        const directToken = this.extractTokenNumberFromSource(backendRow) || this.extractTokenNumberFromSource(res);
        if (directToken > 0) {
          this.currentTokenNumber = directToken;
          this.triggerTokenPrint(() => {
            this.currentPrintData = { ...cachedPrintData, tokenNumber: this.currentTokenNumber };
            if (this.receiptPrintModeSetting === 'DIRECT') {
              this.triggerDirectReceiptPrintFromCache(this.currentPrintData);
            } else {
              this.skipTokenFetch = true;
              this.openPrintReceiptModal();
            }
          }, cachedCart, cachedGrandTotal);
        } else {
          this.posService.getNextDirectBillToken(cachedBranchCode, cachedKotId || backendRow?.KOT_Id || undefined).subscribe({
            next: (tokenRes) => {
              this.currentTokenNumber = tokenRes?.token_no || tokenRes?.NextTokenNumber || 1;
              this.triggerTokenPrint(() => {
                this.currentPrintData = { ...cachedPrintData, tokenNumber: this.currentTokenNumber };
                if (this.receiptPrintModeSetting === 'DIRECT') {
                  this.triggerDirectReceiptPrintFromCache(this.currentPrintData);
                } else {
                  this.skipTokenFetch = true;
                  this.openPrintReceiptModal();
                }
              }, cachedCart, cachedGrandTotal);
            },
            error: (err) => {
              console.error('[Token] Direct Bill token fetch failed, printing with token=1:', err);
              this.currentTokenNumber = 1;
              this.triggerTokenPrint(() => {
                this.currentPrintData = { ...cachedPrintData, tokenNumber: this.currentTokenNumber };
                if (this.receiptPrintModeSetting === 'DIRECT') {
                  this.triggerDirectReceiptPrintFromCache(this.currentPrintData);
                } else {
                  this.skipTokenFetch = true;
                  this.openPrintReceiptModal();
                }
              }, cachedCart, cachedGrandTotal);
            }
          });
        }
      } else if (this.isPrintReceiptAfterSave) {
        this.currentPrintData = { ...cachedPrintData, tokenNumber: this.currentTokenNumber };
        if (this.receiptPrintModeSetting === 'DIRECT') {
          this.triggerDirectReceiptPrintFromCache(this.currentPrintData);
        } else {
          this.openPrintReceiptModal();
        }
      }

      // Show Success Toast immediately
      this.showPaymentSuccessToast = this.enableAmountReceivedPopup;
      this.safeDetectChanges();

      if (this.successToastTimer) {
        clearTimeout(this.successToastTimer);
      }
      this.successToastTimer = setTimeout(() => {
        this.showPaymentSuccessToast = false;
        this.safeDetectChanges();
      }, 1200);

    } else {
      // Show Success Toast
      this.showPaymentSuccessToast = this.enableAmountReceivedPopup;
      this.safeDetectChanges();

      // Instant checkout transition (50ms)
      const delay = 50;
      this.successToastTimer = setTimeout(() => {
        this.ngZone.run(() => {
          this.showPaymentSuccessToast = false;
          const wasDirectBill = this.isDirectBillFlow;
          const cachedBranchCode = this.selectedBranchCode;
          // ✅ FIX: Use outer cachedKotId (captured from backendRow.KOT_Id at line above)
          // rather than re-reading this.currentKotId which placeOrder() may reset.
          const innerCachedKotId = cachedKotId || (backendRow?.KOT_Id ? Number(backendRow.KOT_Id) : null) || this.currentKotId;

          this.isReceiptFromUpiSuccess = true;
          this.placeOrder(false, realBillNo || undefined);

          this.isCheckoutMode = false;
          this.isDirectBillFlow = false;
          this.showPaymentOptions = false;

          if (this.isKotPrintFlowActive) {
            this.kdsSentItems = this.cart.map(item => {
              const kt = Array.isArray(this.kitchens) ? this.kitchens.find(k => k.Kitchen_Code === item.Kitchen_Code) : null;
              return {
                Product_Name: item.Product_Name,
                Variant_Name: item.Variant_Name,
                Kitchen_Code: item.Kitchen_Code || 'General Kitchen',
                Kitchen_Name: kt ? kt.Kitchen_Name : (item.Kitchen_Code || 'General Kitchen'),
              };
            });
            this.showKdsTestModal = false;
          } else {
            this.selectedListTab = 'BILLED';

            if (this.isPrintReceiptAfterSave) {
              const cachedBranchProfile = this.buildBranchProfile(cachedBranchCode);

              const nonDirectBillId = backendRow?.Bill_Id || backendRow?.bill_id || null;
              // ✅ FIX: Use innerCachedKotId (guaranteed from backendRow.KOT_Id) for kotNo and previewOrderId
              const rawKotNoNonDirect = backendRow?.KOT_No || backendRow?.kot_no || this.resolveKotNoFromResponse(res) || (innerCachedKotId ? ('#' + innerCachedKotId) : '');
              const realKotNoNonDirect = formatKotLast6Digits(rawKotNoNonDirect);
              // ✅ FIX: Use formatted Bill_No string for orderNo/billNo display
              const nonDirectBillNo = backendRow?.Bill_No || backendRow?.bill_no || realBillNo || '';
              const cachedTillNameNonDirect = resolveCounterDisplayName(this.activeTillName || localStorage.getItem('Till_Name') || this.activeTillCode);
              const printDataToUse = {
                branchCode: cachedBranchCode,
                kotId: innerCachedKotId || backendRow?.KOT_Id || null,
                billId: nonDirectBillId,
                billNo: nonDirectBillNo,
                orderNo: nonDirectBillNo,
                Bill_No: nonDirectBillNo,
                kotNo: realKotNoNonDirect,
                cart: cachedCartForPrint,
                subTotal: this.subTotal,
                gstAmount: this.gstAmount,
                receiptServiceCharge: this.receiptServiceCharge,
                grandTotal: cachedGrandTotalForPrint,
                receiptGrandTotal: cachedGrandTotalForPrint,
                discountAmount: this.effectiveDiscountAmount,
                orderType: this.orderType,
                tableName: this.selectedTableName || this.selectedTableCode || 'Walk-In',
                customerName: this.selectedCustomerName || 'Walk-In',
                customer: this.selectedCustomerName || 'Walk-In',
                customerPhone: this.selectedCustomerPhone || this.kotCustomerMobile || '',
                waiterName: this.selectedWaiterName || this.currentCashierName || 'admin',
                cashierName: this.currentCashierName || 'admin',
                branchProfile: cachedBranchProfile,
                tillCode: cachedTillNameNonDirect,
                tillName: cachedTillNameNonDirect,
                paymentMode: paymentMode,
                tokenNumber: this.currentTokenNumber,
                dateStr: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
              };
              this.currentPrintData = { ...printDataToUse };
              // ✅ FIX: Ensure previewOrderId uses innerCachedKotId (from backendRow.KOT_Id) so loadPrintData() can API-fetch correct bill
              this.previewOrderId = innerCachedKotId || (backendRow?.KOT_Id ? Number(backendRow.KOT_Id) : null);
              this.lastOrderId = nonDirectBillNo || realBillNo;

              if (this.receiptPrintModeSetting === 'DIRECT') {
                this.triggerDirectReceiptPrintFromCache(printDataToUse);
                this.newOrder();
                this.safeDetectChanges();
              } else {
                // Preview mode: receipt preview (currentPrintData snapshot) kaatum, cart udane empty aagum
                this.openPrintReceiptModal();
                this.isReceiptFromUpiSuccess = false;
                this.newOrder();
                this.safeDetectChanges();
              }
            } else if (wasDirectBill && this.individualTokenSetting) {
              const directToken = this.extractTokenNumberFromSource(backendRow) || this.extractTokenNumberFromSource(res);
              if (directToken > 0) {
                this.currentTokenNumber = directToken;
                this.triggerTokenPrint(() => {
                  this.newOrder();
                }, cachedCartForPrint, cachedGrandTotalForPrint);
              } else {
                this.posService.getNextDirectBillToken(cachedBranchCode, innerCachedKotId || backendRow?.KOT_Id || undefined).subscribe({
                  next: (tokenRes) => {
                    this.currentTokenNumber = tokenRes?.token_no || tokenRes?.NextTokenNumber || 1;
                    this.triggerTokenPrint(() => {
                      this.newOrder();
                    }, cachedCartForPrint, cachedGrandTotalForPrint);
                  },
                  error: (err) => {
                    console.error('[Token] Failed to fetch token number, defaulting to 1:', err);
                    this.currentTokenNumber = 1;
                    this.triggerTokenPrint(() => {
                      this.newOrder();
                    }, cachedCartForPrint, cachedGrandTotalForPrint);
                  }
                });
              }
            } else {
              this.newOrder();
            }
          }
          this.safeDetectChanges();
        });
      }, delay);
    }
  }

  processDirectBillInstantFlow(paymentMode: string) {
    if (this.cart.length === 0) return;
    // Bill edit (All Orders -> Edit) nadandhaa: puthu bill save aanadhum pazhaya bill cancel aagum
    const billEditSnap = this.pendingBillEdit;
    this.pendingBillEdit = null;

    // ✅ FIX: Sound and voice removed from Direct Bill flow entirely — lag source eliminated
    // (Sound/voice still works in other places like QR payment completion)

    // 1. Capture ALL state synchronously BEFORE placeOrder() or newOrder() clears them
    const cachedBranchCode = this.selectedBranchCode;
    const cachedCart = this.getEffectiveDiscountCart().map((i: any) => ({ ...i }));
    const cachedSubTotal = this.subTotal;
    const cachedGstAmount = this.gstAmount;
    const cachedReceiptServiceCharge = this.receiptServiceCharge;
    const cachedGrandTotal = this.grandTotal;
    const cachedDiscountAmount = this.effectiveDiscountAmount;
    const cachedDiscountNote = this.discountNote;
    const cachedAddChargeAmount = this.addChargeAmount;
    const cachedAddChargeNote = this.addChargeNote;
    const cachedServiceChargeAmount = this.serviceChargeAmount;
    const cachedServiceChargeNote = this.serviceChargeNote;
    const cachedDeliveryChargeAmount = this.deliveryChargeAmount;
    const cachedDeliveryChargeNote = this.deliveryChargeNote;
    const cachedRoundOff = this.roundOff;
    const cachedOrderType = this.orderType;
    const cachedTableName = this.selectedTableName;
    const cachedCustomerCode = this.selectedCustomerCode;
    const cachedCustomerName = this.selectedCustomerName;
    const cachedCustomerPhone = this.selectedCustomerPhone;
    const cachedWaiterName = this.selectedWaiterName;
    const existingKotId = this.currentKotId;
    const cachedTillCode = this.activeTillCode || localStorage.getItem('Till_Code') || this.activeShift?.Till_Code || undefined;
    const cachedShiftId = this.activeShift?.Shift_Id || undefined;

    // Build branch profile from already-loaded branches array
    const cachedBranchProfile = this.buildBranchProfile(cachedBranchCode);

    const cachedPrintData: any = {
      branchCode: cachedBranchCode,
      kotId: existingKotId || null,
      cart: cachedCart,
      subTotal: cachedSubTotal,
      gstAmount: cachedGstAmount,
      receiptServiceCharge: cachedReceiptServiceCharge,
      grandTotal: cachedGrandTotal,
      discountAmount: cachedDiscountAmount,
      orderType: cachedOrderType,
      tableName: cachedTableName,
      customerName: cachedCustomerName,
      customerPhone: cachedCustomerPhone,
      cashierName: this.currentCashierName || 'Admin',
      waiterName: cachedWaiterName || this.currentCashierName || 'Admin',
      cashGivenAmount: this.cashGivenAmount,
      branchProfile: cachedBranchProfile
    };

    // Prepare billing background payloads before clearing state
    const kotNo = KOT_NO_PREFIX + Date.now().toString().slice(-8);
    const custSnapshot = this.captureClassicPanelCustomerSnapshot();
    const customerPhone = this.selectedCustomerCode
      ? (this.customers.find(c => c.Customer_Code === this.selectedCustomerCode)?.Phone_No || '')
      : this.kotCustomerMobile || '';

    const kotPayload = this.buildKotPayload(kotNo, customerPhone);

    const discountPct = this.subTotal > 0 ? parseFloat(((this.effectiveDiscountAmount / this.subTotal) * 100).toFixed(2)) : 0;
    const discountAmt = parseFloat((this.effectiveDiscountAmount || 0).toFixed(2));
    const taxAmt = parseFloat((this.gstAmount || 0).toFixed(2));
    const roundOffAmt = parseFloat((this.roundOff || 0).toFixed(2));
    const paidAmt = parseFloat((this.grandTotal || 0).toFixed(2));

    const billPayload = {
      KOT_Id: 0, // will be updated
      Discount_Percentage: discountPct,
      Discount_Amount: discountAmt,
      Discount_Note: cachedDiscountNote || null,
      Service_Charge: parseFloat((cachedServiceChargeAmount || 0).toFixed(2)),
      Service_Charge_Note: cachedServiceChargeNote || null,
      Delivery_Charge: parseFloat((cachedDeliveryChargeAmount || 0).toFixed(2)),
      Delivery_Charge_Note: cachedDeliveryChargeNote || null,
      Add_Charge: parseFloat((cachedAddChargeAmount || 0).toFixed(2)),
      Add_Charge_Note: cachedAddChargeNote || null,
      Tax_Amount: taxAmt,
      CGST_Amount: parseFloat(((taxAmt || 0) / 2).toFixed(2)),
      SGST_Amount: parseFloat(((taxAmt || 0) - parseFloat(((taxAmt || 0) / 2).toFixed(2))).toFixed(2)),
      Round_Off: roundOffAmt,
      Paid_Amount: paidAmt,
      Payment_Mode: paymentMode,
      Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT')
        ? this.buildSplitPaymentReference()
        : '',
      Tenders: this.buildTendersPayload(paymentMode, paidAmt),
      Remarks: '',
      Created_By: this.currentCashierCode || 'admin',
      Till_Code: cachedTillCode,
      Shift_Id: cachedShiftId,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined
    };

    // 2. Place order locally to register it
    this.isReceiptFromUpiSuccess = true;
    this.placeOrder(false);
    const orderNo = this.lastOrderId; // Capture the order No from placeOrder

    // 3. Clear checkout UI states and clear cart immediately so UI resets in < 30ms
    this.isCheckoutMode = false;
    this.showPaymentOptions = false;
    this.selectedListTab = 'BILLED';
    this.isDirectBillFlow = false;
    this.newOrder(); // Clears cart and resets variables safely
    this.safeDetectChanges();

    // Show Success Toast immediately
    this.successToastAmount = cachedGrandTotal;
    this.successPaymentMode = paymentMode;
    this.showPaymentSuccessToast = this.enableAmountReceivedPopup;
    this.safeDetectChanges();

    if (this.successToastTimer) {
      clearTimeout(this.successToastTimer);
    }
    this.successToastTimer = setTimeout(() => {
      this.showPaymentSuccessToast = false;
      this.safeDetectChanges();
    }, 1200);

    // 4. Asynchronously execute the API requests pipeline in the background and trigger printing
    const triggerPrinting = (finalKotId: number) => {
      const printDataToUse = { ...cachedPrintData, kotId: finalKotId, tokenNumber: this.currentTokenNumber };
      // ✅ FIX: Direct Bill always uses DIRECT path (DualEngine cached) — avoids modal lag
      // receiptPrintModeSetting 'DIRECT' or any other mode: direct bill = direct print always
      this.triggerDirectReceiptPrintFromCache(printDataToUse);
    };

    const handlePrintFlowAfterSave = (finalKotId: number, finalGrandTotal?: number) => {
      const grandTotalToUse = finalGrandTotal !== undefined ? finalGrandTotal : cachedGrandTotal;
      if (this.individualTokenSetting) {
        const directToken = this.extractTokenNumberFromSource(cachedPrintData?.billNo) || (finalKotId > 0 ? finalKotId : 0);
        if (directToken > 0) {
          this.currentTokenNumber = directToken;
          this.triggerTokenPrint(() => {
            triggerPrinting(finalKotId);
          }, cachedCart, grandTotalToUse);
        } else {
          this.posService.getNextDirectBillToken(cachedBranchCode, finalKotId || undefined).subscribe({
            next: (tokenRes) => {
              this.currentTokenNumber = tokenRes?.token_no || tokenRes?.NextTokenNumber || 1;
              this.triggerTokenPrint(() => {
                triggerPrinting(finalKotId);
              }, cachedCart, grandTotalToUse);
            },
            error: (err) => {
              console.error('[Token] Direct Bill token fetch failed, printing with token=1:', err);
              this.currentTokenNumber = 1;
              this.triggerTokenPrint(() => {
                triggerPrinting(finalKotId);
              }, cachedCart, grandTotalToUse);
            }
          });
        }
      } else if (this.isPrintReceiptAfterSave) {
        triggerPrinting(finalKotId);
      }
    };

    const orderTypeVal = cachedOrderType === 'Take Away' ? 'TAKE_AWAY' : (cachedOrderType === 'Delivery' ? 'DELIVERY' : 'DIRECT_BILL');
    const directPayload = {
      Branch_Code: cachedBranchCode || 'B00001',
      Order_Type: orderTypeVal,
      Customer_Code: cachedCustomerCode || null,
      Customer_Name: cachedCustomerName || null,
      Mobile_No: customerPhone || cachedCustomerPhone || null,
      Sub_Total: parseFloat((cachedSubTotal || 0).toFixed(2)),
      Discount_Percentage: cachedSubTotal > 0 ? parseFloat(((cachedDiscountAmount / cachedSubTotal) * 100).toFixed(2)) : 0,
      Discount_Amount: parseFloat((cachedDiscountAmount || 0).toFixed(2)),
      Discount_Note: cachedDiscountNote || null,
      Service_Charge: parseFloat((cachedServiceChargeAmount || 0).toFixed(2)),
      Service_Charge_Note: cachedServiceChargeNote || null,
      Delivery_Charge: parseFloat((cachedDeliveryChargeAmount || 0).toFixed(2)),
      Delivery_Charge_Note: cachedDeliveryChargeNote || null,
      Add_Charge: parseFloat((cachedAddChargeAmount || 0).toFixed(2)),
      Add_Charge_Note: cachedAddChargeNote || null,
      Tax_Amount: parseFloat((cachedGstAmount || 0).toFixed(2)),
      CGST_Amount: parseFloat(((cachedGstAmount || 0) / 2).toFixed(2)),
      SGST_Amount: parseFloat(((cachedGstAmount || 0) - parseFloat(((cachedGstAmount || 0) / 2).toFixed(2))).toFixed(2)),
      Round_Off: parseFloat((cachedRoundOff || 0).toFixed(2)),
      Net_Amount: parseFloat((cachedGrandTotal || 0).toFixed(2)),
      Paid_Amount: parseFloat((cachedGrandTotal || 0).toFixed(2)),
      Payment_Mode: paymentMode,
      Payment_Reference: (paymentMode?.toUpperCase() === 'SPLIT')
        ? this.buildSplitPaymentReference()
        : '',
      Tenders: this.buildTendersPayload(paymentMode, cachedGrandTotal),
      Remarks: '',
      Created_By: this.currentCashierCode || 'admin',
      Till_Code: cachedTillCode,
      Shift_Id: cachedShiftId,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined,
      Items: cachedCart.map(i => {
        const itemRate = Number(i.Selling_Price) || 0;
        const itemQty = Number(i.qty) || 0;
        const itemGross = parseFloat((itemRate * itemQty).toFixed(2));
        const itemDisc = Number(i.discAmount) || 0;
        const itemNet = Math.max(0, itemGross - itemDisc);
        const gstPct = this.getItemGstRate(i);
        let itemTax = 0;
        if (gstPct > 0) {
          itemTax = this.gstInclusiveSetting
            ? parseFloat((itemNet - (itemNet / (1 + (gstPct / 100)))).toFixed(2))
            : parseFloat((itemNet * (gstPct / 100)).toFixed(2));
        }
        const itemFinalNet = this.gstInclusiveSetting ? itemNet : parseFloat((itemNet + itemTax).toFixed(2));
        const cgstPct = parseFloat((gstPct / 2).toFixed(2));
        const sgstPct = parseFloat((gstPct / 2).toFixed(2));
        const cgstAmt = parseFloat((itemTax / 2).toFixed(2));
        const sgstAmt = parseFloat((itemTax - cgstAmt).toFixed(2));

        return {
          Product_Code: i.Product_Code,
          Product_Name: i.Product_Name,
          Category_Code: i.Category_Code || '',
          Variant_Code: i.Variant_Code || '',
          Variant_Name: i.Variant_Name || '',
          Kitchen_Code: i.Kitchen_Code || '',
          Qty: i.qty,
          Rate: i.Selling_Price,
          Amount: itemGross,
          Discount_Percentage: i.discPercent || 0,
          Discount_Amount: itemDisc,
          Tax_Percentage: gstPct,
          Tax_Amount: itemTax,
          CGST_Percentage: cgstPct,
          CGST_Amount: cgstAmt,
          SGST_Percentage: sgstPct,
          SGST_Amount: sgstAmt,
          Net_Amount: itemFinalNet
        };
      })
    };

    this.saveDirectOrUpdate(directPayload, billEditSnap).subscribe({
      next: (res: any) => {
        if (!res || res.status === false) {
          console.error('[Background] SaveDirectBill returned failure:', res);
          if (billEditSnap) this.pendingBillEdit = billEditSnap;
          this.showToast(res?.message || 'Unable to save direct bill. Please try again.', 5000, 'warning');
          this.safeDetectChanges();
          return;
        }
        console.log('[Background] SaveDirectBill completed successfully:', res);
        this.syncClassicCustomerSnapshotToMaster(custSnapshot);
        const backendRow = res?.data?.[0] || res?.data || {};
        const kotId = Number(backendRow.KOT_Id) || 0;
        // ✅ User requirement: In Direct Bill, Dine In, and Takeaway, ALWAYS use Bill_No
        const realBillNo = backendRow.Bill_No || backendRow.bill_no || backendRow.Bill_Id || backendRow.bill_id || backendRow.Order_No || backendRow.order_no || '';
        const realKotNo = formatKotLast6Digits(this.resolveKotNoFromResponse(res) || backendRow.KOT_No || backendRow.kot_no || (kotId ? ('#' + kotId) : ''));
        const backendNetAmt = parseFloat(backendRow.Net_Amount || backendRow.NetAmt || backendRow.net_amount);
        const finalGrandTotal = !isNaN(backendNetAmt) ? backendNetAmt : cachedGrandTotal;
        const resolvedTillBg = resolveCounterDisplayName(this.activeTillName || cachedTillCode);

        cachedPrintData.billNo = realBillNo;
        cachedPrintData.orderNo = realBillNo;
        cachedPrintData.kotNo = realKotNo;
        cachedPrintData.kotId = kotId;
        cachedPrintData.tillCodeActual = cachedTillCode || this.activeTillCode || 'C00001';
        cachedPrintData.tillCode = resolvedTillBg;
        cachedPrintData.tillName = resolvedTillBg;
        this.currentPrintData = { ...cachedPrintData };
        this.previewOrderId = kotId;
        this.lastOrderId = realBillNo;

        // Print receipt and token with the EXACT real Bill_No from the database
        handlePrintFlowAfterSave(kotId, finalGrandTotal);
        this.finalizeBillEdit(billEditSnap, realBillNo);

        if (orderNo) {
          const localOrder = this.placedOrders.find(o => o.Order_No === orderNo);
          if (localOrder) localOrder.KOT_Id = kotId;
          const billedOrder = this.localBilledOrders.find(o => o.Order_No === orderNo);
          if (billedOrder) billedOrder.KOT_Id = kotId;
        }

        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.rebuildOccupiedTables();
        this.reloadProductsSilently(); // Instantly update stock badges on screen without page reload
        this.todayCounterBillCount++;
        this.refreshClassicLastBillSoon();
        this.loadTodayCounterBillCount();
      },
      error: (err: any) => {
        console.error('[Background] SaveDirectBill failed in background:', err);
        if (billEditSnap) this.pendingBillEdit = billEditSnap;
        this.showToast('Billing failed in background: check server console.', TOAST_DURATION_WARNING, 'warning');
        handlePrintFlowAfterSave(existingKotId || 0, cachedGrandTotal);
      }
    });
  }

  processPaymentCompletion(paymentMode: string) {
    if (!this.validateClassicCustomerPanelBeforeTransaction()) {
      return;
    }
    if (this.isDirectBillFlow) {
      this.processDirectBillInstantFlow(paymentMode);
      return;
    }

    if (!this.currentKotId && this.orderType === 'Dine In') {
      this.showToast('No active KOT ID found to complete payment', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }

    this.saveBillForPayment(paymentMode);
  }

  selectPaymentAndComplete(method: string) {
    this.processPaymentCompletion(method);
  }

  generateAndShowPaymentQR() {
    if (!this.currentKotId) {
      if (this.orderType !== 'Dine In') {
        // Automatically save KOT first to get KOT_Id needed for QR payment registration/polling
        if (this.isDirectBillFlow) {
          this.saveKOTSilentlyForDirectBill(() => {
            this.generateAndShowPaymentQR();
          });
        } else if (this.isTakeAwayPayFirstFlow) {
          this.saveKOTForTakeAwayPayFirst(() => {
            this.generateAndShowPaymentQR();
          });
        } else {
          this.saveKOTForKotPrintFlow(() => {
            this.generateAndShowPaymentQR();
          });
        }
        return;
      } else {
        this.showToast('No active KOT ID found for payment', TOAST_DURATION_WARNING, 'warning');
        return;
      }
    }

    const orderId = this.currentKotId;
    const amount = this.grandTotal;
    const table = this.selectedTableCode || 'TakeAway';

    this.qrPaymentAmount = amount;

    this.paymentQrService.registerPendingPayment(orderId, amount).then(() => {
      return this.paymentQrService.generateRealUpiQr(amount, orderId, table);
    }).then(dataUrl => {
      this.paymentQrCodeDataUrl = dataUrl;
      this.showQrPaymentModal = true;
      this.safeDetectChanges();

      this.paymentQrService.startStatusPolling(orderId, () => {
        // SUCCESS Callback
        this.showQrPaymentModal = false;

        // Process payment completion via UPI
        this.processPaymentCompletion('UPI');
      });
    }).catch(err => {
      console.error('Failed to handle payment registration or QR code generation:', err);
      this.showToast('Could not initiate QR payment', TOAST_DURATION_WARNING, 'warning');
    });
  }

  cancelQrPayment() {
    this.paymentQrService.stopStatusPolling();
    this.showQrPaymentModal = false;
    this.safeDetectChanges();
  }

  playSuccessSound(isPayment: boolean = false) {
    if (!this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode)) {
      return;
    }
    const isEnabled = isPayment ? this.enablePaymentSoundAlert : this.enablePosSoundAlert;
    if (!isEnabled) return;

    const audio = new Audio('assets/sounds/success.mp3');
    audio.play().catch(err => {
      console.log('No custom success.mp3 in assets/sounds/, playing synthesized chime...');
      this.playSynthesizedSuccessSound();
    });
  }

  playSynthesizedSuccessSound() {
    if (!this.branchSettingsService.isBillingSoundEnabled(this.selectedBranchCode)) {
      return;
    }
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.45, start); // Louder chime volume (from 0.12 to 0.45)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(start);
        osc.stop(start + duration);
      };

      // Play double chime: E5 (659.25Hz) and A5 (880Hz)
      playTone(659.25, audioCtx.currentTime, 0.25);
      playTone(880.00, audioCtx.currentTime + 0.12, 0.35);
    } catch (err) {
      console.warn('Web Audio API success sound blocked or unsupported:', err);
    }
  }

  playWarningSound() {
    if (!this.enablePosSoundAlert) return;

    const audio = new Audio('assets/sounds/stock_low.mp3');
    audio.play().catch(err => {
      console.log('No custom stock_low.mp3 in assets/sounds/, playing synthesized warning...');
      this.playSynthesizedWarningSound();
    });
  }

  playSynthesizedWarningSound() {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'triangle'; // triangle is warmer and louder than sine
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.4, start); // Louder warning chime volume
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(start);
        osc.stop(start + duration);
      };

      // Double beep warning chime: G4 (392Hz)
      playTone(392.00, audioCtx.currentTime, 0.3);
      playTone(392.00, audioCtx.currentTime + 0.45, 0.3);
    } catch (err) {
      console.warn('Web Audio API warning sound blocked or unsupported:', err);
    }
  }

  onCashPaymentSelect() {
    if (this.enableAmountReceivedPopup) {
      this.openCashSales();
    } else {
      this.processPaymentCompletion('Cash');
    }
  }

  // Cash modal operations
  openCashSales() {
    if (!this.ensureActiveShiftOrBlock()) return;
    this.cashGivenAmount = this.grandTotal;
    this.showCashSalesModal = true;
    this.safeDetectChanges();
    setTimeout(() => {
      const el = document.getElementById('posCashGivenInput') as HTMLInputElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 150);
  }

  submitCashSales() {
    this.showCashSalesModal = false;
    this.openSweetAlert({
      title: 'Payment Confirm',
      text: `Confirm Cash payment of \u20B9${this.grandTotal}?`,
      icon: 'question',
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.ngZone.run(() => {
          this.processPaymentCompletion('Cash');
        });
      }
    });
  }

  // Split payments modal operations
  openSalesPayment() {
    if (!this.ensureActiveShiftOrBlock()) return;
    this.paySplitCash = this.grandTotal;
    this.paySplitCredit = 0;
    this.paySplitCard = 0;
    this.paySplitGpay = 0;
    this.paySplitSwiggy = 0;
    this.paySplitZomato = 0;
    this.paySplitNetBanking = 0;

    if (this.selectedCustomerName) {
      this.paymentSearchCustomer = this.selectedCustomerName;
    } else {
      if (this.orderType === 'Dine In') {
        this.paymentSearchCustomer = this.selectedTableName ? ('Table: ' + this.selectedTableName) : 'Dine In';
      } else {
        this.paymentSearchCustomer = this.orderType;
      }
    }

    this.selectedPaymentCustomerCode = this.selectedCustomerCode || '';
    this.showSalesPaymentModal = true;
    this.safeDetectChanges();

    // Auto-focus Cash input on open
    setTimeout(() => {
      const cashEl = document.getElementById('splitCashInput');
      if (cashEl) {
        cashEl.focus();
        (cashEl as HTMLInputElement).select();
      }
    }, 150);
  }

  onSplitCashEnter() {
    const cashVal = Number(this.paySplitCash) || 0;
    if (cashVal >= this.grandTotal) {
      this.paySplitGpay = 0;
      this.paySplitCard = 0;
      this.submitSalesPayment();
      return;
    }
    const remainder = Math.max(0, this.grandTotal - cashVal);
    this.paySplitGpay = remainder;
    this.paySplitCard = 0;
    this.safeDetectChanges();

    // Focus UPI input
    setTimeout(() => {
      const upiEl = document.getElementById('splitUpiInput');
      if (upiEl) {
        upiEl.focus();
        (upiEl as HTMLInputElement).select();
      }
    }, 50);
  }

  onSplitCardEnter() {
    this.onSplitCashEnter();
  }

  onSplitUpiEnter() {
    if (this.paymentSplitTotal >= this.grandTotal) {
      this.submitSalesPayment();
    }
  }

  goBackFromPayment() {
    this.newOrder();
  }

  closeTableDetailsModal() {
    this.showTableDetailsModal = false;
    this.isTableDetailsOpen = false;
    this.safeDetectChanges();
  }

  switchDetailPartyOrder(order: any): void {
    if (!order) return;
    this.activeDetailOrder = order;
    this.safeDetectChanges();
  }

  openTableDetails(event?: Event | null, table?: any, targetKotId?: any, targetGroup?: string) {
    if (event) {
      event.stopPropagation();
    }
    this.detailsTable = table;
    this.detailsTableActiveOrders = [];
    this.activeDetailOrder = null;
    this.showTableDetailsModal = true;
    this.isTableDetailsOpen = true;
    this.isTableDetailsLoading = true;
    this.safeDetectChanges();

    // Use rawKotRecords (already in memory from KOTList load) to find
    // all active (including CHECKOUT) KOTs for this table (including cross-table seats)
    const targetTableCode = (table.Table_Code || '').toString().trim();
    // Support merged tables: resolve cluster table codes (Lead + child tables)
    const clusterTableCodes = [targetTableCode];
    if (table.Merged_Parent_Code) {
      clusterTableCodes.push(String(table.Merged_Parent_Code).trim());
    }
    const childTables = this.getMergedChildTables(table);
    for (const c of childTables) {
      const cCode = (c.Table_Code || '').toString().trim();
      if (cCode && !clusterTableCodes.includes(cCode)) {
        clusterTableCodes.push(cCode);
      }
    }

    const seatsOnThisTable = this.tableSeatStatusMap[targetTableCode] || {};
    const kotIdsOnThisTable: number[] = [];
    Object.keys(seatsOnThisTable).forEach((sKey) => {
      const sInfo = seatsOnThisTable[Number(sKey)];
      const kId = Number(sInfo?.kotNo || sInfo?.kotId || sInfo?.activeKotId);
      if (kId && !kotIdsOnThisTable.includes(kId)) {
        kotIdsOnThisTable.push(kId);
      }
    });

    const tableKots = (this.rawKotRecords || []).filter((k: any) => {
      if (!k) return false;
      const kTableCode = (k.Table_Code || k.table_code || '').toString().trim();
      const statusUpper = (k.Order_Status || '').toUpperCase();
      const kKotId = Number(k.KOT_Id || k.kot_id);
      const isLinkedToTable = clusterTableCodes.includes(kTableCode) ||
        kotIdsOnThisTable.includes(kKotId) ||
        (targetKotId && kKotId === Number(targetKotId));

      return isLinkedToTable &&
        k.Is_Active === 'A' &&
        statusUpper !== 'BILLED' &&
        statusUpper !== 'COMPLETED' &&
        statusUpper !== 'CANCELLED' &&
        statusUpper !== 'CANCEL';
    });

    if (tableKots.length === 0) {
      // No active KOTs in memory — show empty state immediately
      this.detailsTableActiveOrders = [];
      this.activeDetailOrder = null;
      this.isTableDetailsLoading = false;
      this.safeDetectChanges();
      return;
    }

    // For each KOT, call getKOTById to fetch full item list (with Sub_KOT_No)
    let pending = tableKots.length;
    const results: any[] = [];

    tableKots.forEach((k: any) => {
      const kotId = parseInt(k.KOT_Id, 10);
      this.posService.getKOTById(kotId).subscribe({
        next: (detailRes: any) => {
          try {
            const dataObj = detailRes?.data || detailRes;
            const details: any[] = dataObj?.details || dataObj?.Details || dataObj?.Items || [];

            const mappedItems = details.map((i: any) => ({
              KOT_Detail_Id: parseInt(i.KOT_Detail_Id || i.kot_detail_id, 10) || 0,
              Product_Code: i.Product_Code,
              Product_Name: i.Product_Name,
              Variant_Name: i.Variant_Name || '',
              Kitchen_Code: i.Kitchen_Code || '',
              Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
              Is_Active: (i.Is_Active || 'A').toUpperCase(),
              qty: parseFloat(i.Qty || i.qty) || 0,
              Selling_Price: parseFloat(i.Rate || i.Selling_Price) || 0,
              totalAmount: parseFloat(i.Amount || i.totalAmount) || 0,
              Sub_KOT_No: this.parseSubKotNo(i),
              selected: false
            }));

            const activeMappedItems = mappedItems.filter((i: any) => i.Status !== 'CANCELLED' && i.Is_Active !== 'D');
            const calculatedActiveTotal = activeMappedItems.reduce((sum: number, it: any) => sum + (it.totalAmount || (it.qty * it.Selling_Price)), 0);
            const displayAmount = (mappedItems.length > 0) ? calculatedActiveTotal : (parseFloat(dataObj?.main?.Total_Amount || dataObj?.Total_Amount || k.Total_Amount) || 0);

            // Dynamic Party Group & Occupied Seats Resolution (from M_KOT_Main or Floor_Seat_Status map)
            let resolvedGroup = (k.Sub_Bill_Group || dataObj?.main?.Sub_Bill_Group || '').toString().trim().toUpperCase();
            let resolvedChairs = (k.Chair_Names || dataObj?.main?.Chair_Names || '').toString().trim();

            const seatMap = this.tableSeatStatusMap[targetTableCode] || {};
            const assignedSeats: number[] = [];
            let seatGroup = '';

            Object.keys(seatMap).forEach(sNumStr => {
              const sNum = parseInt(sNumStr, 10);
              const info = seatMap[sNum];
              if (info && (String(info.kotNo) === String(kotId) || String(info.kotId) === String(kotId))) {
                assignedSeats.push(sNum);
                if (!seatGroup && info.group) seatGroup = info.group.toUpperCase();
              }
            });

            if (!resolvedGroup && seatGroup) resolvedGroup = seatGroup;
            if (!resolvedChairs && assignedSeats.length > 0) {
              resolvedChairs = assignedSeats.sort((a, b) => a - b).map(s => 'S' + s).join(',');
            }
            if (!resolvedGroup) {
              resolvedGroup = 'A';
            }
            const resolvedGuestCount = (assignedSeats.length > 0)
              ? assignedSeats.length
              : (parseInt(k.Guest_Count || k.GuestCount, 10) || 1);

            results.push({
              KOT_Id: kotId,
              Order_No: dataObj?.main?.KOT_No || dataObj?.KOT_No || k.KOT_No || ('KOT-' + kotId),
              KOT_No: dataObj?.main?.KOT_No || dataObj?.KOT_No || k.KOT_No || ('KOT-' + kotId),
              Customer_Code: k.Customer_Code || dataObj?.main?.Customer_Code || dataObj?.Customer_Code || '',
              Customer_Name: k.Customer_Name || dataObj?.main?.Customer_Name || dataObj?.Customer_Name || 'Walk-In',
              Mobile_No: k.Mobile_No || dataObj?.main?.Mobile_No || dataObj?.Mobile_No || '',
              Order_Type: (k.Direct_Bill === 'Y' || dataObj?.main?.Direct_Bill === 'Y' || dataObj?.Direct_Bill === 'Y' || k.Remarks === 'Direct Bill' || dataObj?.main?.Remarks === 'Direct Bill' || dataObj?.Remarks === 'Direct Bill') ? 'Direct Bill' : this.fromKotOrderType(k.Order_Type || dataObj?.main?.Order_Type || dataObj?.Order_Type),
              Table_Code: k.Table_Code || '',
              Table_Name: k.Table_Name || '',
              Floor_Name: k.Floor_Name || '',
              Time: k.KOT_Date || k.Created_On || dataObj?.main?.KOT_Date || dataObj?.KOT_Date || '',
              Amount: displayAmount,
              Status: k.Order_Status || dataObj?.main?.Order_Status || dataObj?.Order_Status || 'ORDERED',
              Guest_Count: resolvedGuestCount,
              Chair_Names: resolvedChairs,
              Sub_Bill_Group: resolvedGroup,
              Items: mappedItems,
              isExpanded: false
            });
          } catch (e) {
            console.error('Error processing KOT details for ID ' + kotId, e);
          } finally {
            pending--;
            if (pending === 0) {
              this.detailsTableActiveOrders = results.sort((a, b) => a.KOT_Id - b.KOT_Id);
              if (targetKotId) {
                this.activeDetailOrder = this.detailsTableActiveOrders.find(o => String(o.KOT_Id) === String(targetKotId) || String(o.KOT_No) === String(targetKotId)) || this.detailsTableActiveOrders[0];
              } else if (targetGroup) {
                this.activeDetailOrder = this.detailsTableActiveOrders.find(o => (o.Sub_Bill_Group || '').toUpperCase() === targetGroup.toUpperCase()) || this.detailsTableActiveOrders[0];
              } else {
                this.activeDetailOrder = this.detailsTableActiveOrders[0];
              }
              this.isTableDetailsLoading = false;
              this.safeDetectChanges();
            }
          }
        },
        error: (err) => {
          console.error('Error fetching KOT by ID ' + kotId, err);
          try {
            const rawItems = (k.Items || []);
            const activeRawItems = rawItems.filter((i: any) => (i.Item_Status || i.Status || '').toUpperCase() !== 'CANCELLED' && (i.Is_Active || 'A').toUpperCase() !== 'D');
            const calculatedFallbackTotal = activeRawItems.reduce((sum: number, it: any) => sum + (parseFloat(it.Amount || it.totalAmount) || (parseFloat(it.Qty || it.qty || 0) * parseFloat(it.Rate || it.Selling_Price || 0))), 0);
            const fallbackAmount = (rawItems.length > 0) ? calculatedFallbackTotal : (parseFloat(k.Total_Amount) || 0);

            // Dynamic Party Group & Occupied Seats Resolution (from M_KOT_Main or Floor_Seat_Status map)
            let fallbackGroup = (k.Sub_Bill_Group || '').toString().trim().toUpperCase();
            let fallbackChairs = (k.Chair_Names || '').toString().trim();

            const fallbackSeatMap = this.tableSeatStatusMap[targetTableCode] || {};
            const fallbackAssignedSeats: number[] = [];
            let fallbackSeatGroup = '';

            Object.keys(fallbackSeatMap).forEach(sNumStr => {
              const sNum = parseInt(sNumStr, 10);
              const info = fallbackSeatMap[sNum];
              if (info && (String(info.kotNo) === String(kotId) || String(info.kotId) === String(kotId))) {
                fallbackAssignedSeats.push(sNum);
                if (!fallbackSeatGroup && info.group) fallbackSeatGroup = info.group.toUpperCase();
              }
            });

            if (!fallbackGroup && fallbackSeatGroup) fallbackGroup = fallbackSeatGroup;
            if (!fallbackChairs && fallbackAssignedSeats.length > 0) {
              fallbackChairs = fallbackAssignedSeats.sort((a, b) => a - b).map(s => 'S' + s).join(',');
            }
            if (!fallbackGroup) {
              fallbackGroup = 'A';
            }
            const fallbackGuestCount = (fallbackAssignedSeats.length > 0)
              ? fallbackAssignedSeats.length
              : (parseInt(k.Guest_Count || k.GuestCount, 10) || 1);

            // On error, push fallback card from rawKotRecords data
            results.push({
              KOT_Id: kotId,
              Order_No: k.KOT_No || ('KOT-' + kotId),
              KOT_No: k.KOT_No || ('KOT-' + kotId),
              Customer_Code: k.Customer_Code || '',
              Customer_Name: k.Customer_Name || 'Walk-In',
              Mobile_No: k.Mobile_No || '',
              Order_Type: (k.Direct_Bill === 'Y' || String(k.Order_Type || '').toUpperCase() === 'DIRECT_BILL' || k.Remarks === 'Direct Bill') ? 'Direct Bill' : this.fromKotOrderType(k.Order_Type),
              Table_Code: k.Table_Code || '',
              Table_Name: k.Table_Name || '',
              Floor_Name: k.Floor_Name || '',
              Time: k.KOT_Date || k.Created_On || '',
              Amount: fallbackAmount,
              Status: k.Order_Status || 'ORDERED',
              Guest_Count: fallbackGuestCount,
              Chair_Names: fallbackChairs,
              Sub_Bill_Group: fallbackGroup,
              Items: rawItems.map((i: any) => ({
                Product_Code: i.Product_Code,
                Product_Name: i.Product_Name,
                Variant_Name: i.Variant_Name || '',
                Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                Is_Active: (i.Is_Active || 'A').toUpperCase(),
                qty: parseFloat(i.Qty || i.qty) || 0,
                Selling_Price: parseFloat(i.Rate || i.Selling_Price) || 0,
                totalAmount: parseFloat(i.Amount || i.totalAmount) || 0,
                Sub_KOT_No: this.parseSubKotNo(i)
              })),
              isExpanded: false
            });
          } catch (e) {
            console.error('Error processing fallback KOT for ID ' + kotId, e);
          } finally {
            pending--;
            if (pending === 0) {
              this.detailsTableActiveOrders = results.sort((a, b) => a.KOT_Id - b.KOT_Id);
              if (targetKotId) {
                this.activeDetailOrder = this.detailsTableActiveOrders.find(o => String(o.KOT_Id) === String(targetKotId) || String(o.KOT_No) === String(targetKotId)) || this.detailsTableActiveOrders[0];
              } else if (targetGroup) {
                this.activeDetailOrder = this.detailsTableActiveOrders.find(o => (o.Sub_Bill_Group || '').toUpperCase() === targetGroup.toUpperCase()) || this.detailsTableActiveOrders[0];
              } else {
                this.activeDetailOrder = this.detailsTableActiveOrders[0];
              }
              this.isTableDetailsLoading = false;
              this.safeDetectChanges();
            }
          }
        }
      });
    });
  };

  /* [DISABLED Merge Bill]
  onMergeBillClick() {
    this.openSweetAlert({
      title: 'Merge Bill',
      text: 'Merge Bill functionality is currently under development.',
      icon: 'question',
      confirmText: 'OK',
      cancelText: 'Cancel',
      onConfirm: () => { }
    });
  }
  */

  get filteredPaymentCustomers(): any[] {
    const q = (this.paymentSearchCustomer || '').trim();
    if (!q) return [];
    return this.filterCustomersByPrefixLocal(this.customers, q);
  }

  selectPaymentCustomer(customer: any) {
    this.selectedPaymentCustomerCode = customer.Customer_Code;
    this.selectedPaymentCustomerName = customer.Customer_Name;
    this.paymentSearchCustomer = customer.Customer_Name;

    // Sync with main panel customer
    this.selectedCustomerCode = customer.Customer_Code;
    this.selectedCustomerName = customer.Customer_Name;
    this.customerSearch = customer.Customer_Name;

    this.showPaymentCustomerDropdown = false;
    this.safeDetectChanges();
  }

  /**
   * Submits the split payment and confirms checkout.
   * Validates total split amount >= grandTotal before proceeding.
   */
  submitSalesPayment() {
    if (this.paymentSplitTotal < this.grandTotal) {
      this.showToast('Entered amount is less than grand total', TOAST_DURATION_DEFAULT, 'warning');
      return;
    }
    this.showSalesPaymentModal = false;
    this.processPaymentCompletion('Split');
  }

  cancelBill(order: PlacedOrder) {
    // Cancel KOT via API (with confirmation)
    this.cancelKOT(order);
  }

  deleteOrder(order: PlacedOrder) {
    this.placedOrders = this.placedOrders.filter(o => o.Order_No !== order.Order_No);
    this.safeDetectChanges();
  }

  deleteOrderItem(order: PlacedOrder, index: number) {
    order.Items.splice(index, 1);
    order.Amount = order.Items.reduce((sum, item) => sum + (item.Selling_Price * item.qty), 0);
    this.safeDetectChanges();
  }

  initSamplePlacedOrders() {
    this.placedOrders = [];
  }

  clearTable() {
    this.selectedTableCode = '';
    this.selectedTableName = '';
    this.selectedSubBillGroup = 'A';
    this.selectedSeats = [];
    this.kotGuestCount = null;
    this.currentKotId = null;  // reset KOT session when table is cleared
    this.cdr.detectChanges();
  }



  closeTableDetails() {
    this.isTableDetailsOpen = false;
    this.safeDetectChanges();
  }

  /** Toggle item-list expansion for a specific KOT card in the table details panel */
  toggleDetailOrderItems(order: any) {
    order.isExpanded = !order.isExpanded;
    this.safeDetectChanges();
  }

  /** Get sorted, deduplicated sub-KOT numbers from a detail order's item list */
  getDetailOrderSubKotNumbers(order: any): number[] {
    return utilGetOrderSubKotNumbers(order.Items || []);
  }

  /** Get items of a detail order filtered by a specific sub-KOT number */
  getDetailOrderItemsBySubKot(order: any, subKot: number): any[] {
    return (order.Items || []).filter((i: any) => this.parseSubKotNo(i) === subKot);
  }

  /** Calculate subtotal for a specific Sub-KOT group */
  getSubKotTotal(order: any, subKot: number): number {
    const items = this.getDetailOrderItemsBySubKot(order, subKot);
    return items
      .filter((i: any) => i.Status !== 'CANCELLED' && i.Is_Active !== 'D')
      .reduce((sum: number, i: any) => sum + (i.totalAmount || (i.qty * i.Selling_Price) || 0), 0);
  }

  /** Format chair list nicely (e.g. S2,S3,S4,S5,S6,S7,S8 -> S2–S8) */
  formatCompactChairs(chairNames?: string): string {
    if (!chairNames) return '';
    const parts = chairNames.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length <= 2) return parts.join(', ');
    const parsed = parts.map(p => {
      const m = p.match(/^([A-Za-z]+)(\d+)$/);
      return m ? { prefix: m[1], num: parseInt(m[2], 10) } : null;
    });
    if (parsed.every(p => p !== null && p.prefix === parsed[0]?.prefix)) {
      const nums = (parsed as { prefix: string; num: number }[]).map(p => p.num);
      const isConsecutive = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      if (isConsecutive) {
        return `${parts[0]}–${parts[parts.length - 1]}`;
      }
    }
    return parts.join(', ');
  }

  /** Checks if all active items in an order are selected */
  isAllItemsSelected(ord: any): boolean {
    if (!ord || !ord.Items || ord.Items.length === 0) return false;
    const activeItems = ord.Items.filter((i: any) => i.Status !== 'CANCELLED' && i.Is_Active !== 'D');
    if (activeItems.length === 0) return false;
    return activeItems.every((i: any) => i.selected);
  }

  /** Toggles select-all checkbox for active items in an order */
  toggleSelectAllItems(ord: any, event: any) {
    if (!ord || !ord.Items) return;
    const checked = !!event.target.checked;
    ord.Items.forEach((i: any) => {
      if (i.Status !== 'CANCELLED' && i.Is_Active !== 'D') {
        i.selected = checked;
      }
    });
  }

  /** Returns count of selected active items in an order */
  getSelectedItemsCount(ord: any): number {
    if (!ord || !ord.Items) return 0;
    return ord.Items.filter((i: any) => i.selected && i.Status !== 'CANCELLED' && i.Is_Active !== 'D').length;
  }

  /** Opens the Partial-Quantity & Batch Item Cancellation modal for an active KOT */
  openCancelItemsModal(orderOrKotId: any): void {
    const targetKotId = Number(
      typeof orderOrKotId === 'object'
        ? (orderOrKotId?.KOT_Id || orderOrKotId?.kot_id || orderOrKotId?.id)
        : (orderOrKotId || this.currentKotId)
    );
    if (!targetKotId) {
      this.showToast('Please select an active order first.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    if (this.showTableDetailsModal && this.detailsTable) {
      this.cancelReturnTable = this.detailsTable;
      this.closeTableDetailsModal();
    } else {
      this.cancelReturnTable = null;
    }

    this.clearBarcodeFocusTimeouts();
    this.clearFastFocusTimeouts();
    this.isCancelItemsModalOpen = true;
    this.isLoadingCancelItems = true;
    this.isSubmittingCancelItems = false;
    this.cancelTargetKotId = targetKotId;
    this.cancelKotMain = typeof orderOrKotId === 'object' ? orderOrKotId : null;
    this.cancelSourceItems = [];
    this.cancelSubKotGroups = [];
    this.cancelSelectedReason = '';
    this.cancelCustomNote = '';
    this.cancelReasonMissingError = false;
    this.safeDetectChanges();

    this.posService.getSplitKOTDetails(targetKotId).subscribe({
      next: (res: any) => {
        this.isLoadingCancelItems = false;
        if (res && res.status && res.data) {
          this.cancelKotMain = res.data.main || this.cancelKotMain || {};
          const rawItems = res.data.items || [];
          const mapped: CancelSourceItem[] = rawItems
            .filter((i: any) => (Number(i.Remaining_Qty) || 0) > 0)
            .map((item: any) => ({
              KOT_Detail_Id: Number(item.KOT_Detail_Id),
              KOT_Id: Number(item.KOT_Id || targetKotId),
              Product_Code: item.Product_Code || '',
              Product_Name: item.Product_Name || '',
              Variant_Name: item.Variant_Name || '',
              Kitchen_Code: item.Kitchen_Code || '',
              Sub_KOT_No: String(item.Sub_KOT_No || '1'),
              Sub_KOT_Sequence: Number(item.Sub_KOT_Sequence) || 1,
              Ordered_Qty: Number(item.Ordered_Qty) || 0,
              Billed_Qty: Number(item.Billed_Qty) || 0,
              Remaining_Qty: Number(item.Remaining_Qty) || 0,
              Rate: Number(item.Rate) || 0,
              Cooking_Notes: item.Cooking_Notes || '',
              Cancel_Qty: 0
            }));

          if (mapped.length === 0) {
            this.showToast('No remaining unbilled items available to cancel.', TOAST_DURATION_WARNING, 'warning');
            this.closeCancelItemsModal();
            return;
          }

          this.cancelSourceItems = mapped;
          this.rebuildCancelSubKotGroups();
          this.safeDetectChanges();
          this.focusFirstCancelQtyInput();
        } else {
          this.showToast(res?.message || 'Could not load order items for cancellation.', TOAST_DURATION_WARNING, 'warning');
          this.closeCancelItemsModal();
        }
      },
      error: (err: any) => {
        this.isLoadingCancelItems = false;
        this.showToast(err?.message || 'Error loading order items.', TOAST_DURATION_WARNING, 'warning');
        this.closeCancelItemsModal();
      }
    });
  }

  private rebuildCancelSubKotGroups(): void {
    const groupMap = new Map<number, CancelSubKotGroup>();
    this.cancelSourceItems.forEach((item) => {
      const parsedNum = this.parseSubKotNo(item);
      const seq = Number(item.Sub_KOT_Sequence) || parsedNum || 1;
      if (!groupMap.has(seq)) {
        groupMap.set(seq, {
          subKotSeq: seq,
          subKotNo: String(parsedNum || seq),
          isOriginal: groupMap.size === 0 && seq === 1,
          items: []
        });
      }
      groupMap.get(seq)!.items.push(item);
    });
    const groups = Array.from(groupMap.values()).sort((a, b) => a.subKotSeq - b.subKotSeq);
    if (groups.length > 0) {
      groups[0].isOriginal = true;
    }
    this.cancelSubKotGroups = groups;
  }

  closeCancelItemsModal(skipReopenDetails: boolean = false): void {
    const tableToReopen = !skipReopenDetails ? this.cancelReturnTable : null;
    this.isCancelItemsModalOpen = false;
    this.isLoadingCancelItems = false;
    this.isSubmittingCancelItems = false;
    this.cancelTargetKotId = 0;
    this.cancelKotMain = null;
    this.cancelReturnTable = null;
    this.cancelSourceItems = [];
    this.cancelSubKotGroups = [];
    this.cancelSelectedReason = '';
    this.cancelCustomNote = '';
    this.cancelReasonMissingError = false;
    this.safeDetectChanges();
    if (tableToReopen) {
      this.openTableDetails(null, tableToReopen);
    }
  }

  focusFirstCancelQtyInput(delayMs: number = 50): void {
    const attemptFocus = (forceSelectFirst: boolean) => {
      if (!this.isCancelItemsModalOpen || this.isLoadingCancelItems) return;
      const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      if (!forceSelectFirst && activeEl && activeEl.closest('.cancel-items-dialog')) {
        return;
      }
      const firstInput = this.cancelQtyInputs?.first?.nativeElement;
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
        firstInput.scrollIntoView({ block: 'nearest' });
      }
    };

    setTimeout(() => attemptFocus(true), delayMs);
    setTimeout(() => attemptFocus(false), Math.max(delayMs, PANEL_CLOSE_ANIMATION_MS + 40));
  }

  selectCancelReason(reason: string): void {
    this.cancelSelectedReason = this.cancelSelectedReason === reason ? '' : reason;
    if (this.cancelSelectedReason || this.cancelCustomNote.trim()) {
      this.cancelReasonMissingError = false;
    }
  }

  onCancelCustomNoteChange(): void {
    if (this.cancelSelectedReason || this.cancelCustomNote.trim()) {
      this.cancelReasonMissingError = false;
    }
  }

  updateCancelItemQty(item: CancelSourceItem, delta: number): void {
    const nextVal = Math.round(((Number(item.Cancel_Qty) || 0) + delta) * 1000) / 1000;
    this.setCancelItemExactQty(item, nextVal);
  }

  setCancelItemExactQty(item: CancelSourceItem, rawVal: number): void {
    const maxAllowed = Math.max(0, Number(item.Remaining_Qty) || 0);
    let clamped = isNaN(rawVal) ? 0 : Math.max(0, Math.min(maxAllowed, rawVal));
    clamped = Math.round(clamped * 1000) / 1000;
    item.Cancel_Qty = clamped;
    this.safeDetectChanges();
  }

  onCancelQtyInputChange(item: CancelSourceItem, event: any): void {
    const val = parseFloat(event?.target?.value ?? '0');
    this.setCancelItemExactQty(item, isNaN(val) ? 0 : val);
    if (event?.target && Number(event.target.value) !== item.Cancel_Qty) {
      event.target.value = String(item.Cancel_Qty);
    }
  }

  setCancelItemAll(item: CancelSourceItem): void {
    item.Cancel_Qty = Math.round((Number(item.Remaining_Qty) || 0) * 1000) / 1000;
    this.safeDetectChanges();
  }

  clearAllCancelQuantities(): void {
    this.cancelSourceItems.forEach((it) => { it.Cancel_Qty = 0; });
    this.safeDetectChanges();
    this.focusFirstCancelQtyInput(20);
  }

  onCancelQtyKeydown(event: KeyboardEvent, item: CancelSourceItem, inputEl: HTMLInputElement): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();

    const parsedVal = parseFloat(inputEl?.value ?? '');
    this.setCancelItemExactQty(item, isNaN(parsedVal) ? 0 : parsedVal);

    if (event.shiftKey) {
      this.submitBatchCancelItems();
      return;
    }

    setTimeout(() => {
      const inputs = (this.cancelQtyInputs?.toArray() || []).map(ref => ref.nativeElement);
      if (inputs.length === 0) return;
      const curIdx = inputs.indexOf(inputEl);
      const nextIdx = (curIdx >= 0 && curIdx + 1 < inputs.length) ? (curIdx + 1) : 0;
      const targetEl = inputs[nextIdx];
      if (targetEl) {
        targetEl.focus();
        targetEl.select();
        targetEl.scrollIntoView({ block: 'nearest' });
      }
    }, 0);
  }

  onCancelModalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeCancelItemsModal();
      return;
    }
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.submitBatchCancelItems();
    }
  }

  get cancelTotalSelectedCount(): number {
    return this.cancelSourceItems.filter(i => (Number(i.Cancel_Qty) || 0) > 0).length;
  }

  get cancelTotalSelectedQty(): number {
    const sum = this.cancelSourceItems.reduce((s, i) => s + (Number(i.Cancel_Qty) || 0), 0);
    return Math.round(sum * 1000) / 1000;
  }

  get cancelTotalDeductionAmt(): number {
    const sum = this.cancelSourceItems.reduce((s, i) => s + ((Number(i.Cancel_Qty) || 0) * (Number(i.Rate) || 0)), 0);
    return Math.round(sum * 100) / 100;
  }

  get cancelCurrentUnbilledAmt(): number {
    const sum = this.cancelSourceItems.reduce((s, i) => s + ((Number(i.Remaining_Qty) || 0) * (Number(i.Rate) || 0)), 0);
    return Math.round(sum * 100) / 100;
  }

  get cancelEstimatedRemainingAmt(): number {
    return Math.max(0, Math.round((this.cancelCurrentUnbilledAmt - this.cancelTotalDeductionAmt) * 100) / 100);
  }

  get cancelHasAnyBilledQty(): boolean {
    return this.cancelSourceItems.some(i => (Number(i.Billed_Qty) || 0) > 0);
  }

  cancelEntireOrderFromModal(): void {
    if (this.isSubmittingCancelItems || this.cancelSourceItems.length === 0) return;

    const resolvedReason = this.resolveCancelReasonString();
    if (!resolvedReason) {
      this.cancelReasonMissingError = true;
      this.showToast('Please select a quick Cancel Reason first (e.g. Guest Changed Mind).', TOAST_DURATION_WARNING, 'warning');
      this.safeDetectChanges();
      return;
    }

    const totalAmt = this.cancelCurrentUnbilledAmt;
    const isPartialSplit = this.cancelHasAnyBilledQty;
    this.openSweetAlert({
      title: isPartialSplit ? 'Cancel All Remaining Items?' : 'Cancel Entire Order?',
      text: isPartialSplit
        ? `This will cancel all remaining unbilled items (₹${totalAmt.toFixed(2)}) and close the balance for "${resolvedReason}". Previously split-billed items remain safe.`
        : `This will cancel all items (₹${totalAmt.toFixed(2)}) on this KOT for "${resolvedReason}" and free the table/seats.`,
      icon: 'danger',
      confirmText: isPartialSplit ? 'Yes, Cancel Remaining' : 'Yes, Cancel Entire Order',
      cancelText: 'Go Back',
      onConfirm: () => {
        this.cancelSourceItems.forEach((it) => {
          it.Cancel_Qty = Math.round((Number(it.Remaining_Qty) || 0) * 1000) / 1000;
        });
        this.safeDetectChanges();
        this.executeBatchCancelApi();
      }
    });
  }

  private resolveCancelReasonString(): string {
    const preset = (this.cancelSelectedReason || '').trim();
    const note = (this.cancelCustomNote || '').trim();
    if (preset && note) return `${preset} - ${note}`;
    return preset || note;
  }

  submitBatchCancelItems(): void {
    if (this.isSubmittingCancelItems) return;

    const itemsToCancel = this.cancelSourceItems.filter(i => (Number(i.Cancel_Qty) || 0) > 0);
    if (itemsToCancel.length === 0) {
      this.showToast('Enter cancel quantity for at least one item.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const reasonText = this.resolveCancelReasonString();
    if (!reasonText) {
      this.cancelReasonMissingError = true;
      this.showToast('Please tap a Cancel Reason chip or enter a note.', TOAST_DURATION_WARNING, 'warning');
      this.safeDetectChanges();
      return;
    }

    this.executeBatchCancelApi();
  }

  private executeBatchCancelApi(): void {
    const kotId = Number(this.cancelTargetKotId);
    const reasonText = this.resolveCancelReasonString();
    const itemsPayload = this.cancelSourceItems
      .filter(i => (Number(i.Cancel_Qty) || 0) > 0)
      .map(i => ({
        KOT_Detail_Id: Number(i.KOT_Detail_Id),
        Cancel_Qty: Math.round((Number(i.Cancel_Qty) || 0) * 1000) / 1000
      }));

    if (!kotId || itemsPayload.length === 0) return;

    // Synchronously capture order context before modal state is closed/reset
    const capturedKotMain = {
      ...(this.cancelKotMain || {}),
      KOT_Id: kotId,
      KOT_No: this.cancelKotMain?.KOT_No || this.activeDetailOrder?.KOT_No || String(kotId),
      Order_No: this.cancelKotMain?.KOT_No || this.activeDetailOrder?.Order_No || String(kotId),
      Order_Type: this.cancelKotMain?.Order_Type || this.activeDetailOrder?.Order_Type || 'Dine In',
      Table_Code: this.cancelKotMain?.Table_Code || this.detailsTable?.Table_Code || '',
      Table_Name: this.cancelKotMain?.Table_Name || this.detailsTable?.Table_Name || '',
      Floor_Name: this.cancelKotMain?.Floor_Name || this.detailsTable?.Floor_Name || ''
    };
    const capturedTable = this.cancelReturnTable || this.detailsTable;
    const capturedUpdatedBy = this.currentCashierName || 'admin';

    this.isSubmittingCancelItems = true;
    this.safeDetectChanges();

    this.posService.cancelKOTItemsBatch({
      KOT_Id: kotId,
      Cancel_Reason: reasonText,
      Updated_By: capturedUpdatedBy,
      Items: itemsPayload
    }).subscribe({
      next: (res: any) => {
        this.isSubmittingCancelItems = false;
        if (!res || !res.status) {
          this.showToast(res?.message || 'Unable to cancel selected items.', TOAST_DURATION_WARNING, 'warning');
          this.safeDetectChanges();
          return;
        }

        const data = res.data || {};
        const apiCancelledLines: any[] = Array.isArray(data.cancelled_items) ? data.cancelled_items : [];
        const itemsForPrint = apiCancelledLines.length > 0
          ? apiCancelledLines.map((cl: any) => ({
            KOT_Detail_Id: Number(cl.KOT_Detail_Id),
            Product_Code: cl.Product_Code,
            Product_Name: cl.Product_Name,
            Variant_Name: cl.Variant_Name || '',
            Kitchen_Code: cl.Kitchen_Code || '',
            Sub_KOT_No: cl.Sub_KOT_No || '1',
            Ordered_Before_Qty: Number(cl.Ordered_Before_Qty) || 0,
            Cancelled_Qty: Number(cl.Cancelled_Qty) || 0,
            Remaining_After_Qty: Number(cl.Remaining_After_Qty) || 0,
            qty: Number(cl.Cancelled_Qty) || 0,
            note: cl.Cooking_Notes || ''
          }))
          : this.cancelSourceItems
            .filter(i => (Number(i.Cancel_Qty) || 0) > 0)
            .map(i => ({
              ...i,
              Ordered_Before_Qty: i.Remaining_Qty,
              Cancelled_Qty: i.Cancel_Qty,
              Remaining_After_Qty: Math.max(0, Math.round((i.Remaining_Qty - i.Cancel_Qty) * 1000) / 1000),
              qty: i.Cancel_Qty
            }));

        const orderFullyClosed = Boolean(data.order_fully_closed);
        this.showToast(
          orderFullyClosed
            ? (data.message || 'Order cancelled & closed.')
            : `Cancelled ${data.total_cancelled_qty || itemsForPrint.length} qty cleanly.`,
          TOAST_DURATION_DEFAULT,
          'info'
        );

        // Print 1 consolidated Cancel Slip per Kitchen with exact Ordered -> Remaining breakdown
        this.printKitchenItemCancelReceipts(capturedKotMain, itemsForPrint, reasonText);

        this.closeCancelItemsModal(true);

        if (orderFullyClosed) {
          if (this.currentKotId === kotId) {
            this.newOrder();
          }
          if (this.showTableDetailsModal) {
            this.closeTableDetailsModal();
          }
          this.loadSeatStatuses();
        } else if (capturedTable) {
          this.openTableDetails(null, capturedTable);
        }

        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
        this.loadKOTList();
        this.safeDetectChanges();
      },
      error: (err: any) => {
        this.isSubmittingCancelItems = false;
        console.error('Batch cancel items failed:', err);
        this.showToast(err?.error?.message || err?.message || 'Failed to cancel items. Please try again.', TOAST_DURATION_WARNING, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  /** Cancels selected items or full KOT if all active items are selected */
  cancelSelectedKOTItems(ord: any) {
    if (!ord || !ord.Items) return;
    const selectedItems = ord.Items.filter((i: any) => i.selected && i.Status !== 'CANCELLED' && i.Is_Active !== 'D');
    const activeItems = ord.Items.filter((i: any) => i.Status !== 'CANCELLED' && i.Is_Active !== 'D');

    // If no items are selected or all items are selected, trigger full KOT cancellation
    if (selectedItems.length === 0 || selectedItems.length === activeItems.length) {
      this.closeTableDetailsModal();
      this.cancelKOT(ord);
      return;
    }

    const cancelRequests = selectedItems.map((item: any) =>
      this.posService.cancelKOTItem(ord.KOT_Id, item.KOT_Detail_Id, 'admin')
    );

    this.isTableDetailsLoading = true;
    forkJoin(cancelRequests).subscribe({
      next: () => {
        this.showToast(`Selected item(s) cancelled successfully!`, TOAST_DURATION_DEFAULT, 'info');

        // Trigger Kitchen Item Cancel Slip Print for selected cancelled items!
        this.printKitchenItemCancelReceipts(ord, selectedItems);

        // Reload details modal to reflect updated totals and strikethrough cancelled items
        this.openTableDetails(null, this.detailsTable);
        // Reload main table records so table card running amount updates dynamically
        this.reloadKotList();
        this.refreshDeliveryPendingCount();
        this.deliveryQueueRefreshTick++;
      },
      error: (err: any) => {
        console.error('Error cancelling KOT items:', err);
        this.showToast('Failed to cancel selected item(s). Please try again.', TOAST_DURATION_WARNING, 'warning');
        this.isTableDetailsLoading = false;
        this.safeDetectChanges();
      }
    });
  }

  /**
   * Handles a table card click in the table selection panel.
   *
   * FLOW:
   *  1. Capacity check: rejects if table can't fit kotGuestCount.
   *  2. Available seats > 0:
   *     a. If table has occupied seats â†’ calls getActiveKOTByTable API.
   *        - Active KOT found â†’ SweetAlert: "Resume" or "New Order on this table".
   *        - No active KOT â†’ select fresh table.
   *     b. If table is fully empty â†’ select fresh table directly.
   *  3. selectFreshTable():
   *     - Sets selectedTableCode / selectedTableName.
   *     - If isAutoSavingKotAfterTableSelect â†’ shows confirm dialog then calls saveKOT().
   *  4. Fully occupied table (available === 0) â†’ shows toast and returns.
  /**
   * Safe Table Card Click handler:
   * Only allows selecting/opening available tables.
   * Occupied, partially occupied, or checkout tables cannot be selected as fresh tables.
   */
  onTableCardClick(table: any) {
    if (!table) return;

    // REDIRECTION CHECK: If child table is clicked, redirect to lead table!
    if (this.isTableMergedActive(table) && table.Merged_Parent_Code) {
      const lead = (this.floorTables || []).find((t: any) => t.Table_Code === table.Merged_Parent_Code);
      if (lead && this.isTableMergedActive(lead)) {
        this.showToast(`Table ${table.Table_Name} is merged into Table ${lead.Table_Name}. Opening Lead Table...`, TOAST_DURATION_DEFAULT, 'info');
        this.onTableCardClick(lead);
        return;
      }
    }

    const totalChairs = this.getTableTotalCapacity(table);
    const availableSeats: number[] = [];
    const activeParties: { [grp: string]: number[] } = {};

    for (let s = 1; s <= totalChairs; s++) {
      const seatInfo = this.getSeatDisplayInfo(table, s);
      const currentMap = this.tableSeatStatusMap[seatInfo.tableCode] || {};
      const info = currentMap[seatInfo.localSeatNo];
      if (info && info.status && info.status !== 'EMPTY') {
        const grp = (info.group || 'A').toUpperCase();
        if (!activeParties[grp]) activeParties[grp] = [];
        activeParties[grp].push(s);
      } else {
        availableSeats.push(s);
      }
    }

    const partyKeys = Object.keys(activeParties);

    if (partyKeys.length === 0) {
      // Table is completely vacant! Open seating & party selection modal
      this.openSeatPartyModal(table);
      return;
    }

    if (availableSeats.length > 0) {
      // Table is partially occupied: offer to start new party on remaining seats or manage active order
      const partyPills = partyKeys.map(p => `<span class="pos-sweet-alert__party-pill">Party ${p} · ${activeParties[p].map(s => 'S' + s).join(', ')}</span>`).join(' ');
      this.openSweetAlert({
        title: `Table ${table.Table_Name} · ${availableSeats.length} Seats Free`,
        text: `Table has active ${partyPills}.<br><span class="pos-sweet-alert__subtext">What would you like to do?</span>`,
        icon: 'question',
        confirmText: `+ New Party (${availableSeats.length} Seats)`,
        cancelText: `Manage Existing Order`,
        onConfirm: () => {
          this.openSeatPartyModal(table);
        },
        onCancel: () => {
          this.onTableViewDetailsClick(null, table);
        }
      });
      return;
    }

    // Fully occupied table
    this.onTableViewDetailsClick(null, table);
  }

  selectTable(table: any) {
    if (this.isCheckoutMode || this.showInCartPaymentPanel) {
      this.showToast('Table cannot be changed during checkout / payment mode', 2000, 'warning');
      return;
    }
    console.log('selectTable clicked. Table:', table.Table_Code, 'Capacity:', table.Chair);

    // Call CheckTableAvailability API to get real-time table status from backend
    this.posService.checkTableAvailability(this.selectedBranchCode || DEFAULT_BRANCH_CODE, table.Table_Code).subscribe({
      next: (res: any) => {
        const availData = res?.data || res || null;
        if (!availData) {
          this.showToast('Could not fetch table availability details', 1500, 'warning');
          return;
        }

        const remainingSeats = availData.chair - availData.guest_count;
        console.log(`Table: ${table.Table_Code}, Chair Capacity: ${availData.chair}, Occupied: ${availData.guest_count}, Remaining: ${remainingSeats}`);

        // Validate capacity against the current guest count
        if (this.kotGuestCount && this.kotGuestCount > 0 && remainingSeats < this.kotGuestCount) {
          this.showToast(`Table capacity is insufficient for ${this.kotGuestCount} guests (Only ${remainingSeats} seats available)`, 2000, 'warning');
          return;
        }

        const selectFreshTable = () => {
          this.selectedTableCode = table.Table_Code;
          this.selectedTableName = `${table.Floor_Name} - ${table.Table_Name}`;
          this.orderType = 'Dine In';
          this.currentKotId = null;
          this.panelMode = null;
          this.isTableViewActive = false;
          console.log('selectFreshTable. isAutoSavingKotAfterTableSelect:', this.isAutoSavingKotAfterTableSelect);
          if (this.isAutoSavingKotAfterTableSelect) {
            this.openSweetAlert({
              title: 'Confirm Order',
              text: `<div style="text-align: center; font-size: 14px; line-height: 1.6; color: #1F2937;">` +
                `  Are you sure you want to place this order on <strong>${this.selectedTableName}</strong>?` +
                `  <div style="margin: 14px auto 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px 18px; background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 8px; font-size: 13px; color: #4B5563; width: 220px; box-shadow: inset 0 1px 2px rgba(0,0,0,0.02);">` +
                `    <div style="display: flex; justify-content: space-between; width: 100%; gap: 16px;">` +
                `      <span style="font-weight: 500; color: #6B7280;">Customer:</span>` +
                `      <strong style="color: #111827; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; max-width: 120px;">${this.selectedCustomerName || 'Walk-In'}</strong>` +
                `    </div>` +
                `    <div style="display: flex; justify-content: space-between; width: 100%; gap: 16px; border-top: 1px solid #F3F4F6; padding-top: 6px; margin-top: 2px;">` +
                `      <span style="font-weight: 500; color: #6B7280;">Guest Count:</span>` +
                `      <strong style="color: #111827;">${this.kotGuestCount || 0}</strong>` +
                `    </div>` +
                `  </div>` +
                `</div>`,
              icon: 'question',
              confirmText: 'Confirm',
              cancelText: 'Cancel',
              onConfirm: () => {
                this.isAutoSavingKotAfterTableSelect = false;
                console.log('selectFreshTable Confirmed: calling saveKOT()');
                this.saveKOT();
              },
              onCancel: () => {
                this.isAutoSavingKotAfterTableSelect = false;
                this.safeDetectChanges();
              },
              onDismiss: () => {
                this.isAutoSavingKotAfterTableSelect = false;
              }
            });
          } else {
            this.safeDetectChanges();
          }
        };

        if (availData.is_occupied && availData.kot_id) {
          // Table has an active order, ask to resume or start a new order on the remaining seats
          this.openSweetAlert({
            title: 'Table Occupied',
            text: 'This table has an active order. Do you want to resume it or start a new order on this table?',
            icon: 'info',
            confirmText: 'Resume Order',
            cancelText: 'New Order',
            onConfirm: () => {
              this.selectedTableCode = table.Table_Code;
              this.selectedTableName = `${table.Floor_Name} - ${table.Table_Name}`;
              this.orderType = 'Dine In';
              this.isTableViewActive = false;
              this.currentKotId = availData.kot_id;

              // Fetch details of the active KOT using getKOTById to populate cart
              this.posService.getKOTById(availData.kot_id).subscribe({
                next: (kotRes: any) => {
                  const activeKot = kotRes?.data || kotRes || null;
                  if (activeKot) {
                    if (activeKot.Customer_Code) {
                      this.selectedCustomerCode = activeKot.Customer_Code;
                      this.selectedCustomerName = activeKot.Customer_Name || activeKot.Customer_Code;
                      this.customerSearch = activeKot.Customer_Name || activeKot.Customer_Code;
                    } else {
                      this.selectedCustomerCode = '';
                      this.selectedCustomerName = '';
                      this.customerSearch = '';
                    }

                    this.panelMode = null;

                    const details = activeKot.details || activeKot.Details;
                    if (details) {
                      const mappedItems = details.map((i: any) => ({
                        Product_Code: i.Product_Code,
                        Product_Name: i.Product_Name,
                        Variant_Name: i.Variant_Name || '',
                        Kitchen_Code: i.Kitchen_Code || '',
                        Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                        Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
                        Is_Active: (i.Is_Active || 'A').toUpperCase(),
                        qty: parseFloat(i.Qty) || 0,
                        Selling_Price: parseFloat(i.Rate) || 0,
                        Sub_KOT_No: this.parseSubKotNo(i)
                      }));

                      this.cart = this.mapKotItemsToCart(mappedItems);
                    }
                    this.showToast(`Resumed KOT #${activeKot.KOT_Id}`, TOAST_DURATION_DEFAULT, 'info');
                    this.safeDetectChanges();
                  } else {
                    this.showToast('Could not load active KOT details', 1500, 'warning');
                  }
                },
                error: (err: any) => {
                  console.error('getKOTById failed:', err);
                  this.showToast('Failed to load active KOT details', 1500, 'warning');
                }
              });
            },
            onCancel: () => {
              // Start a new order on the remaining seats of this table
              selectFreshTable();
              this.showToast('Starting new order on table', TOAST_DURATION_DEFAULT, 'info');
            }
          });
        } else {
          // Table has no active orders
          selectFreshTable();
        }
      },
      error: (err: any) => {
        console.error('CheckTableAvailability API failed:', err);
        this.showToast('Failed to check table availability', 1500, 'warning');
      }
    });
  }

  getActiveKotForTable(tableCode: string): any {
    if (!tableCode || !this.rawKotRecords || this.rawKotRecords.length === 0) return null;
    const active = this.rawKotRecords.find((k: any) => {
      const kTableCode = (k.Table_Code || k.table_code || '').toString().trim();
      const statusUpper = (k.Order_Status || '').toUpperCase();
      return kTableCode === tableCode.toString().trim() &&
        k.Is_Active === 'A' &&
        statusUpper !== 'BILLED' &&
        statusUpper !== 'COMPLETED' &&
        statusUpper !== 'MERGED' &&
        statusUpper !== 'CANCELLED' &&
        statusUpper !== 'CANCEL';
    });
    if (!active) return null;

    let totalAmt = parseFloat(active.Total_Amount || active.total_amount || active.Amount || 0) || 0;
    if (active.Items && active.Items.length > 0) {
      const activeItems = active.Items.filter((item: any) => {
        const s = (item.Item_Status || item.Status || item.status || '').toString().trim().toUpperCase();
        const a = (item.Is_Active || item.is_active || 'A').toString().trim().toUpperCase();
        return s !== 'CANCELLED' && s !== 'CANCEL' && a !== 'D';
      });
      const calculatedAmt = activeItems.reduce((sum: number, item: any) => {
        const itemAmt = parseFloat(item.totalAmount ?? item.Amount ?? ((parseFloat(item.qty || item.Qty) || 0) * (parseFloat(item.Selling_Price || item.Rate) || 0))) || 0;
        return sum + itemAmt;
      }, 0);
      if (calculatedAmt > 0 || activeItems.length === 0) {
        totalAmt = calculatedAmt;
      }
    }

    return {
      KOT_Id: active.KOT_Id || active.kot_id,
      Order_No: active.KOT_No || active.kot_no || ('KOT-' + (active.KOT_Id || active.kot_id)),
      Customer_Code: active.Customer_Code || '',
      Customer_Name: active.Customer_Name || 'Walk-In',
      Order_Type: this.fromKotOrderType(active.Order_Type),
      Table_Code: active.Table_Code || tableCode,
      Table_Name: active.Table_Name || '',
      Floor_Name: active.Floor_Name || '',
      Time: active.Created_On || active.created_on || active.CreatedOn || active.createdOn ||
        active.KOT_Time || active.kot_time || active.KotTime ||
        active.Created_Date || active.created_date ||
        active.Time || active.time ||
        active.KOT_Date || active.kot_date || active.KotDate || '',
      Amount: totalAmt,
      Status: (active.Order_Status || 'ORDERED').toUpperCase(),
      Items: active.Items || active.items || [],
      raw: active
    };
  }

  onTableBillClick(event: MouseEvent, table: any): void {
    if (event) event.stopPropagation();
    const activeKot = this.getActiveKotForTable(table?.Table_Code);
    if (!activeKot) return;

    const kotId = activeKot.KOT_Id;
    if (!kotId) return;

    this.posService.getKOTById(kotId).subscribe({
      next: (res: any) => {
        const dataObj = res?.data || res;
        const details = dataObj?.details || dataObj?.Details || [];
        const mappedItems = details.map((i: any) => ({
          Product_Code: i.Product_Code,
          Product_Name: i.Product_Name,
          Variant_Name: i.Variant_Name || '',
          Kitchen_Code: i.Kitchen_Code || '',
          Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
          Item_Status: (i.Item_Status || i.Status || 'ORDERED').toUpperCase(),
          Is_Active: (i.Is_Active || 'A').toUpperCase(),
          qty: parseFloat(i.Qty) || 0,
          Selling_Price: parseFloat(i.Rate) || 0,
          Sub_KOT_No: this.parseSubKotNo(i),
          KOT_Id: i.KOT_Id || kotId,
          KOT_No: i.KOT_No || activeKot.Order_No
        }));

        this.currentKotId = kotId;
        this.selectedTableCode = activeKot.Table_Code;
        const tb = this.floorTables.find(t => t.Table_Code === activeKot.Table_Code);
        this.selectedTableName = tb ? `${tb.Floor_Name} - ${tb.Table_Name}` : (activeKot.Table_Name || activeKot.Table_Code);
        this.selectedCustomerCode = activeKot.Customer_Code;
        this.selectedCustomerName = activeKot.Customer_Name;
        this.orderType = (activeKot.Order_Type === 'Direct Bill' ? 'Take Away' : (activeKot.Order_Type || 'Dine In')) as 'Dine In' | 'Take Away' | 'Delivery';

        this.cart = this.mapKotItemsToCart(mappedItems);
        this.isPrintReceiptAfterSave = true;
        this.safeDetectChanges();

        // 1. Silently transition KOT to CHECKOUT status first (required by SP_SAVE_BILL_FROM_KOT)
        this.posService.checkoutKOT(kotId).subscribe({
          next: () => {
            // 2. Direct 1-Click Instant Bill & Print
            this.processPaymentCompletion('Cash');
          },
          error: (chkErr) => {
            console.error('Silent checkoutKOT failed before SaveBill:', chkErr);
            this.processPaymentCompletion('Cash');
          }
        });
      },
      error: (err) => {
        console.error('Failed to load KOT for Direct Bill & Print:', err);
        this.payBill(activeKot, true);
      }
    });
  }

  onTableViewDetailsClick(event?: MouseEvent | null, table?: any, targetKotId?: any, targetGroup?: string): void {
    if (event) event.stopPropagation();
    this.openTableDetails(event, table, targetKotId, targetGroup);
  }

  onTableCancelBillClick(event?: MouseEvent | null, table?: any): void {
    if (event) event.stopPropagation();
    let activeKot = this.activeDetailOrder || this.getActiveKotForTable(table?.Table_Code);
    if (!activeKot && this.detailsTableActiveOrders && this.detailsTableActiveOrders.length > 0) {
      activeKot = this.detailsTableActiveOrders[0];
    }
    if (!activeKot && (table as any)?.KOT_Id) {
      activeKot = table;
    }
    if (activeKot) {
      this.closeTableDetailsModal();
      this.cancelKOT(activeKot);
    } else {
      this.showToast('No active KOT found to cancel', 2000, 'warning');
    }
  }

  onTableReorderClick(event: MouseEvent, table: any, targetOrder?: any): void {
    if (event) event.stopPropagation();
    let activeKot = targetOrder || this.activeDetailOrder;
    if (!activeKot) {
      // Check if table has multiple active KOTs
      const tableCode = table?.Table_Code;
      const tableKots = (this.rawKotRecords || []).filter((k: any) => {
        if (!k) return false;
        const kTableCode = (k.Table_Code || k.table_code || '').toString().trim();
        const statusUpper = (k.Order_Status || '').toUpperCase();
        return kTableCode === (tableCode || '').toString().trim() &&
          k.Is_Active === 'A' &&
          statusUpper !== 'BILLED' &&
          statusUpper !== 'COMPLETED' &&
          statusUpper !== 'CANCELLED' &&
          statusUpper !== 'CANCEL';
      });
      if (tableKots.length > 1) {
        // More than 1 party active on this table - open details so user chooses which party
        this.openTableDetails(null, table);
        return;
      }
      activeKot = this.getActiveKotForTable(tableCode);
    }
    if (activeKot) {
      this.reOrder(activeKot);
      this.isTableViewActive = false;
      this.closeTableDetailsModal();
    }
  }

  onTableCheckoutClick(event: MouseEvent, table: any, targetOrder?: any): void {
    if (event) event.stopPropagation();
    let activeKot = targetOrder || this.activeDetailOrder;
    if (!activeKot) {
      // Check if table has multiple active KOTs
      const tableCode = table?.Table_Code;
      const tableKots = (this.rawKotRecords || []).filter((k: any) => {
        if (!k) return false;
        const kTableCode = (k.Table_Code || k.table_code || '').toString().trim();
        const statusUpper = (k.Order_Status || '').toUpperCase();
        return kTableCode === (tableCode || '').toString().trim() &&
          k.Is_Active === 'A' &&
          statusUpper !== 'BILLED' &&
          statusUpper !== 'COMPLETED' &&
          statusUpper !== 'CANCELLED' &&
          statusUpper !== 'CANCEL';
      });
      if (tableKots.length > 1) {
        // More than 1 party active on this table - open details so user chooses which party
        this.openTableDetails(null, table);
        return;
      }
      activeKot = this.getActiveKotForTable(tableCode);
    }
    if (activeKot) {
      this.isTableViewActive = false;
      this.closeTableDetailsModal();
      this.payBill(activeKot, true);
    }
  }

  onTableReopenClick(event: MouseEvent, table: any): void {
    if (event) event.stopPropagation();
    const activeKot = this.getActiveKotForTable(table?.Table_Code);
    if (activeKot) {
      this.reopenKOT(activeKot);
    }
  }

  // ── Product Detail Modal ────
  openProductDetail(product: any, event: Event) {
    event.stopPropagation();
    this.selectedProduct = product;
    this.selectedProductQty = 1;
    this.showProductDetailModal = true;
  }

  closeProductDetail() {
    this.showProductDetailModal = false;
    this.selectedProduct = null;
  }

  addSelectedProductToCart() {
    if (this.selectedProduct) {
      this.addToCart(this.selectedProduct, this.selectedProductQty);
      this.closeProductDetail();
    }
  }

  customerSearchModalQuery: string = '';
  isAddingNewCustomerInModal: boolean = false;
  highlightedCustomerIndex: number = 0;

  get customerDisplayValue(): string {
    if (this.selectedCustomerName) {
      const phone = this.selectedCustomerPhone;
      return phone ? `${this.selectedCustomerName} (${phone})` : this.selectedCustomerName;
    }
    return '';
  }

  get modalFilteredCustomers(): any[] {
    const q = (this.customerSearchModalQuery || '').trim();
    if (!q) return this.customers.slice(0, 50);
    if (this.modalCustomerSearchResults !== null) {
      return this.modalCustomerSearchResults.slice(0, 50);
    }
    return this.filterCustomersByPrefixLocal(this.customers, q).slice(0, 50);
  }

  // ── Customer Select & Add Modal ───────────────────────────────────────────────────
  openCustomerSearchModal(prefillValue?: string) {
    this.customerSearchModalQuery = (prefillValue !== undefined ? prefillValue : '').trim();
    this.isAddingNewCustomerInModal = false;
    this.newCustomer = { Customer_Name: '', Phone_No: '' };
    this.showCustomerDropdown = false;
    this.showAddCustomerModal = true;
    this.highlightedCustomerIndex = 0;
    if (this.customerSearchModalQuery) {
      this.onCustomerModalSearchInput();
    } else {
      this.modalCustomerSearchResults = null;
      this.isModalCustomerSearching = false;
      this.customerModalSearchSubject.next({ query: '' });
    }
    this.safeDetectChanges();
    setTimeout(() => {
      const inputEl = document.getElementById('posCustomerModalSearchInput') as HTMLInputElement;
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      }
    }, 100);
  }

  showEnterpriseCustomerModal: boolean = false;
  enterpriseCustomerEditMode: boolean = false;
  enterpriseCustomerInitialData: any = null;

  openEnterpriseCustomerFromClassicPanel(): void {
    const name = (this.classicPanelCustomerName || '').trim();
    const phone = (this.classicPanelCustomerPhone || '').trim();
    const address = (this.classicPanelCustomerAddress || '').trim();

    if (this.classicPanelCustomerCode) {
      const existing = (this.customers || []).find(
        c => (c.Customer_Code || '').toUpperCase() === this.classicPanelCustomerCode.toUpperCase()
      );
      this.enterpriseCustomerEditMode = true;
      this.enterpriseCustomerInitialData = {
        ...(existing || { Customer_Code: this.classicPanelCustomerCode }),
        Customer_Name: name || existing?.Customer_Name || '',
        Phone_No: phone || existing?.Phone_No || '',
        Address: address || existing?.Address || existing?.Billing_Address || '',
        Billing_Address: address || existing?.Billing_Address || existing?.Address || ''
      };
    } else {
      this.enterpriseCustomerEditMode = false;
      this.enterpriseCustomerInitialData = {
        Customer_Name: name,
        Phone_No: phone,
        Address: address,
        Billing_Address: address
      };
    }

    this.showEnterpriseCustomerModal = true;
    this.safeDetectChanges();
  }

  switchToAddNewCustomer() {
    const raw = (this.customerSearchModalQuery || '').trim();
    const isPureDigits = /^\d+$/.test(raw);
    this.enterpriseCustomerEditMode = false;
    this.enterpriseCustomerInitialData = {
      Customer_Name: isPureDigits ? '' : raw,
      Phone_No: isPureDigits ? raw : ''
    };
    this.closeAddCustomerModal(true);
    this.showEnterpriseCustomerModal = true;
    this.safeDetectChanges();
  }

  onEnterpriseCustomerSaved(savedCustomer: any) {
    if (savedCustomer) {
      const idx = this.customers.findIndex(c => c.Customer_Code === savedCustomer.Customer_Code);
      if (idx >= 0) {
        this.customers[idx] = savedCustomer;
      } else {
        this.customers.unshift(savedCustomer);
      }
      this.selectCustomer(savedCustomer);
      this.showToast(`Selected Customer: ${savedCustomer.Customer_Name}`, 2000, 'success');
    }
    this.showEnterpriseCustomerModal = false;
    this.enterpriseCustomerEditMode = false;
    this.safeDetectChanges();
  }

  closeEnterpriseCustomerModal() {
    this._pendingDueTenderSelection = null;
    this.showEnterpriseCustomerModal = false;
    this.enterpriseCustomerEditMode = false;
    this.safeDetectChanges();
  }

  selectCustomerFromModal(customer: any) {
    this.selectCustomer(customer);
    this.closeAddCustomerModal();
    this.showToast(`Selected Customer: ${customer.Customer_Name}`, 1500, 'success');
  }

  onCustomerModalSearchInput() {
    this.highlightedCustomerIndex = 0;
    const q = (this.customerSearchModalQuery || '').trim();
    if (!q) {
      this.modalCustomerSearchResults = null;
      this.isModalCustomerSearching = false;
      this.customerModalSearchSubject.next({ query: '' });
      this.safeDetectChanges();
      return;
    }

    // Immediate strict-prefix preview while backend SearchCustomers runs
    this.modalCustomerSearchResults = this.filterCustomersByPrefixLocal(this.customers, q);
    this.isModalCustomerSearching = true;
    this.customerModalSearchSubject.next({ query: q });
    this.safeDetectChanges();
  }

  onCustomerModalKeyDown(event: KeyboardEvent): void {
    const items = this.modalFilteredCustomers;
    if (!items || items.length === 0) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeAddCustomerModal();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.highlightedCustomerIndex = (this.highlightedCustomerIndex + 1) % items.length;
      this.scrollHighlightedCustomer();
      this.safeDetectChanges();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlightedCustomerIndex = (this.highlightedCustomerIndex - 1 + items.length) % items.length;
      this.scrollHighlightedCustomer();
      this.safeDetectChanges();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (items[this.highlightedCustomerIndex]) {
        this.selectCustomerFromModal(items[this.highlightedCustomerIndex]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeAddCustomerModal();
    }
  }

  private scrollHighlightedCustomer(): void {
    setTimeout(() => {
      const container = document.querySelector('.customer-modal-list') as HTMLElement;
      const active = container?.querySelector('.customer-modal-item.highlighted') as HTMLElement;
      if (container && active) {
        const cTop = container.scrollTop;
        const cHeight = container.clientHeight;
        const aTop = active.offsetTop - container.offsetTop;
        const aHeight = active.offsetHeight;
        if (aTop < cTop) {
          container.scrollTop = aTop;
        } else if (aTop + aHeight > cTop + cHeight) {
          container.scrollTop = aTop + aHeight - cHeight;
        }
      }
    }, 0);
  }

  openAddCustomerModal(prefillValue?: string) {
    this.openCustomerSearchModal(prefillValue);
  }

  closeAddCustomerModal(preservePendingDue: boolean = false) {
    if (!preservePendingDue) {
      this._pendingDueTenderSelection = null;
    }
    this.showAddCustomerModal = false;
    this.isAddingNewCustomerInModal = false;
    this.customerSearchModalQuery = '';
    this.modalCustomerSearchResults = null;
    this.isModalCustomerSearching = false;
    this.customerModalSearchSubject.next({ query: '' });
    this.highlightedCustomerIndex = 0;
    this.safeDetectChanges();
  }

  /**
   * Saves a new customer via the CustomerService API.
   * If API fails, falls back to a local temp customer so the order can still proceed.
   * On success: adds to customers list and auto-selects the new customer in the panel.
   */
  saveNewCustomer() {
    const name = this.newCustomer.Customer_Name.trim();
    const phone = this.newCustomer.Phone_No.trim();
    if (!name || !phone) {
      this.showToast('Both Customer Name and Mobile Number are required.', 2000, 'warning');
      return;
    }

    // Mobile Number Validation (exactly 10 digits)
    if (phone.length !== 10) {
      this.showToast('Mobile number must contain exactly 10 digits.', 2000, 'warning');
      return;
    }

    // Duplicate Phone check in loaded list
    const phoneExists = this.customers.some(
      c => c.Phone_No && c.Phone_No.trim() === phone
    );
    if (phoneExists) {
      this.showToast('Phone number already exists in master.', 2000, 'warning');
      return;
    }

    this.savingCustomer = true;
    const now = new Date().toISOString();
    const payload = {
      Customer_Id: '',
      Customer_Code: '',
      Customer_Name: name.toUpperCase(),
      Phone_No: phone,
      Is_Active: 'A',
      Created_By: 'admin',
      Created_On: now,
      Updated_By: 'admin',
      Updated_On: now
    };

    this.customerService.createCustomer(payload).pipe(
      finalize(() => {
        this.savingCustomer = false;
        this.safeDetectChanges();
      })
    ).subscribe({
      next: (res: any) => {
        const createdCode = res?.data?.Customer_Code || res?.Customer_Code || ('CUST_' + Date.now());
        const createdCust = {
          Customer_Code: createdCode,
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Is_Active: 'A'
        };
        this.customers.unshift(createdCust);
        this.selectCustomer(createdCust);
        this.closeAddCustomerModal();
        this.showToast('Customer created & selected successfully.', 2000, 'success');
        this.safeDetectChanges();
      },
      error: (err: any) => {
        console.error('Create Customer Error:', err);
        // Fallback to local offline creation
        const tempCust = {
          Customer_Code: 'CUST_' + Date.now(),
          Customer_Name: payload.Customer_Name,
          Phone_No: payload.Phone_No,
          Is_Active: 'A'
        };
        this.customers.unshift(tempCust);
        this.selectCustomer(tempCust);
        this.closeAddCustomerModal();
        this.showToast('Saved offline (Backend offline)', 2000, 'warning');
        this.safeDetectChanges();
      }
    });
  }

  /**
   * Places the final order (records it to backend + local state).
   *
   * FLOW:
   *  1. Validates cart is not empty and table is selected (Dine In).
   *  2. Builds Order payload + PlacedOrder record + RecentOrder entry.
   *  3. Saves locally first (instant UI feedback) â€” shows success modal OR calls newOrder().
   *  4. Fires posService.placeOrder() in background (silent fail OK â€” KOT already saved).
   *
   * @param showSuccessModal  true = show token modal, false = silently reset (used after checkout)
   */
  placeOrder(showSuccessModal: boolean = true, overrideOrderNo?: string) {
    if (this.cart.length === 0) return;

    if (this.orderType === ORDER_TYPE_DINE_IN && !this.selectedTableCode && !this.selectedTableName) {
      this.showToast('Choose a table', TOAST_DURATION_DEFAULT, 'warning');
      this.openSelectTablePanel();
      return;
    }

    if (this.savingOrder) return;

    this.savingOrder = true;
    this.safeDetectChanges();
    this.tokenCounter++;

    // If in checkout/bill mode or override given, use actual real Bill_No/KOT_No
    // For fresh KOT orders (not checkout), keep a temporary ORD- prefix.
    let orderId: string;
    if (overrideOrderNo) {
      orderId = overrideOrderNo;
    } else if (this.isCheckoutMode && this.currentKotId) {
      const activeKot = this.rawKotRecords.find((k: any) => +k.KOT_Id === +this.currentKotId!);
      orderId = activeKot?.KOT_No || ('KOT-' + this.currentKotId);
    } else if (this.currentKotId) {
      const activeKot = this.rawKotRecords.find((k: any) => +k.KOT_Id === +this.currentKotId!);
      orderId = activeKot?.KOT_No || ('KOT-' + this.currentKotId);
    } else {
      orderId = 'ORD-' + String(Math.floor(100000 + Math.random() * 900000));
    }
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    const newOrder: RecentOrder = {
      Order_No: orderId,
      Customer_Name: this.selectedCustomerName || 'Walk-In Customer',
      Order_Type: this.orderType,
      Table_Name: this.selectedTableName || (this.orderType === 'Dine In' ? 'Main Floor' : undefined),
      Time: timeStr,
      Amount: this.grandTotal,
      Token_No: this.tokenCounter
    };

    const payload = {
      Order_No: orderId,
      Order_Type: this.orderType,
      Customer_Code: this.selectedCustomerCode || null,
      Customer_Name: this.selectedCustomerName || 'Walk-In Customer',
      Waiter_Code: this.selectedWaiterCode || null,
      Waiter_Name: this.selectedWaiterName || null,
      Table_Code: this.selectedTableCode || null,
      Table_Name: this.selectedTableName || null,
      Sub_Total: this.subTotal.toFixed(2),
      GST_Amount: this.gstAmount.toFixed(2),
      Grand_Total: this.grandTotal.toFixed(2),
      Token_No: this.tokenCounter,
      Created_By: this.currentCashierCode || 'admin',
      Created_On: now.toISOString(),
      Items: this.cart.map(item => ({
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Variant_Name: item.Variant_Name,
        Qty: item.qty,
        Rate: item.Selling_Price,
        Amount: (item.Selling_Price * item.qty).toFixed(2),
        Note: item.note
      }))
    };

    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const formattedTime = `${dd}/${mm}/${yyyy} ${now.toLocaleTimeString('en-IN', { hour12: false })}`;

    const placedRecord: PlacedOrder = {
      KOT_Id: this.currentKotId ? Number(this.currentKotId) : undefined,
      Order_No: orderId,
      Customer_Code: this.selectedCustomerCode || undefined,
      Customer_Name: this.selectedCustomerName || 'Walk-In Customer',
      Order_Type: this.orderType,
      Table_Code: this.selectedTableCode || undefined,
      Table_Name: this.selectedTableName || undefined,
      Employee_Info: this.selectedWaiterName ? `E011 / ${this.selectedWaiterName}` : 'E011 / Emp2',
      Time: formattedTime,
      Amount: this.grandTotal,
      Status: this.isCheckoutMode ? ORDER_STATUS.BILLED : ORDER_STATUS.ORDERED,
      Guest_Count: this.kotGuestCount || undefined,
      Items: this.cart.map(item => ({
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Variant_Name: item.Variant_Name,
        qty: item.qty,
        Selling_Price: item.Selling_Price,
        totalAmount: item.Selling_Price * item.qty
      })),
      isExpanded: false
    };

    // Save order record locally immediately
    this.savingOrder = false;
    this.lastOrderToken = this.individualTokenSetting
      ? (this.currentTokenNumber || this.tokenCounter)
      : this.tokenCounter;
    this.lastOrderId = orderId;
    this.recentOrders.unshift(newOrder);
    this.placedOrders.unshift(placedRecord);
    if (this.isCheckoutMode) {
      // All Orders counter filter-ku: indha bill endha counter-la
      (placedRecord as any).Till_Code = this.activeTillCode || '';
      (placedRecord as any).Bill_Shift_Id = this.activeShift?.Shift_Id || null;
      (placedRecord as any).Bill_Date = new Date().toISOString();
      this.localBilledOrders.unshift(placedRecord);
    }
    if (showSuccessModal) {
      this.showOrderSuccessModal = true;
    } else {
      if (!this.isReceiptFromUpiSuccess) {
        this.newOrder();
      }
    }


    // Try API in background


    this.safeDetectChanges();
  }

  closeOrderSuccess() {
    this.showOrderSuccessModal = false;
    this.newOrder();
  }

  closeKdsTestModal() {
    this.showKdsTestModal = false;
    this.kdsSentItems = [];
    if (this.isKotPrintFlowActive) {
      this.isKotPrintFlowActive = false;
      if (this.receiptPrintModeSetting === 'DIRECT') {
        this.triggerNativePrint(false);
      } else {
        this.openPrintReceiptModal();
      }
    }
    this.safeDetectChanges();
  }

  openInlineNotePopup(item: any, event: Event) {
    event.stopPropagation();
    this.activeNoteItem = item;
    this.tempNoteValue = item.note || '';
    this.onTempNoteInput();
    this.safeDetectChanges();
    setTimeout(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>('.inline-note-popup__input');
      inputs.forEach(input => {
        if (input.offsetParent !== null) {
          input.focus();
          input.select();
        }
      });
    }, 60);
  }

  closeInlineNotePopup() {
    this.activeNoteItem = null;
    this.tempNoteValue = '';
    this.safeDetectChanges();
  }

  onTempNoteInput() {
    const q = this.tempNoteValue.trim().toLowerCase();
    if (!q) {
      this.filteredCookingNotes = this.cookingNotes;
    } else {
      this.filteredCookingNotes = this.cookingNotes.filter(cn =>
        cn.Cooking_Notes?.toLowerCase().includes(q)
      );
    }
  }

  selectInlineNote(item: any, noteText: string) {
    item.note = noteText;
    this.closeInlineNotePopup();
  }

  showAddNoteOption(val: string): boolean {
    const q = val.trim().toLowerCase();
    if (!q) return false;
    return !this.cookingNotes.some(cn => cn.Cooking_Notes?.toLowerCase().trim() === q);
  }

  /**
   * Saves a new cooking note to the master list via API.
   * On success: adds to local cookingNotes array and updates the inline note suggestions.
   * Falls back gracefully on error â€” shows toast warning.
   */
  addNewCookingNote(noteText: string) {
    const cleanText = noteText.trim();
    if (!cleanText) return;
    const now = new Date().toISOString();
    const payload = {
      Cooking_Code: 'CN_' + Date.now(),
      Cooking_Notes: cleanText.toUpperCase(),
      Is_Active: 'A',
      Created_By: API_CREATED_BY,
      Created_On: now,
      Updated_By: API_CREATED_BY,
      Updated_On: now
    };
    this.cookingNotesService.createCookingNotes(payload).subscribe({
      next: (res: any) => {
        const newNote = {
          Cooking_Code: payload.Cooking_Code,
          Cooking_Notes: payload.Cooking_Notes,
          Is_Active: 'A'
        };
        this.cookingNotes.unshift(newNote);
        this.tempNoteValue = payload.Cooking_Notes;
        this.onTempNoteInput();
      },
      error: (err: any) => {
        console.error('Failed to create cooking note:', err);
        this.showToast('Failed to save note to master', TOAST_DURATION_DEFAULT, 'warning');
      }
    });
  }

  closePrintReceiptModal() {
    this.showPrintReceiptModal = false;
    this.receiptQrCodeDataUrl = '';
    /* [DISABLED Split Bill & Merge Bill]
    if (this.isPrintFromSplitQueue) {
      this.isPrintFromSplitQueue = false;
      const prevBill = this.lastOrderId;
      this.advanceSplitBillingQueue(prevBill);
      this.safeDetectChanges();
      return;
    }
    if (this.isPrintFromMergeBill) {
      this.isPrintFromMergeBill = false;
      this.newOrder();
      this.safeDetectChanges();
      return;
    }
    */
    if (this.isReceiptFromUpiSuccess) {
      this.isReceiptFromUpiSuccess = false;
      this.newOrder();
    }
    this.safeDetectChanges();
  }

  generateReceiptQR() {
    this.receiptQrCodeDataUrl = '';
    this.loadingReceiptQr = true;
    this.safeDetectChanges();

    const payload = {
      CompanyName: 'Bros1Tech_POS',
      Address: '43 Velachery, Chennai',
      BranchCode: this.selectedBranchCode || 'B00004',
      CustomerName: this.selectedCustomerName || 'Walk-In Customer',
      TableName: this.selectedTableName || 'TakeAway',
      Items: this.cart.map(item => ({
        Name: item.Product_Name,
        Qty: item.qty,
        Price: item.Selling_Price
      })),
      SubTotal: this.subTotal,
      GstAmount: this.gstAmount,
      GrandTotal: this.grandTotal
    };

    this.paymentQrService.generateReceiptQr(payload).then(res => {
      this.receiptQrCodeDataUrl = res.qrDataUrl;
      this.loadingReceiptQr = false;
      this.safeDetectChanges();
    }).catch(err => {
      console.error('Error generating receipt QR:', err);
      this.loadingReceiptQr = false;
      this.safeDetectChanges();
    });
  }

  saveInlineNote(item: any) {
    item.note = this.tempNoteValue.trim();
    this.closeInlineNotePopup();
  }

  isNearBottom(item: any): boolean {
    if (this.cart.length < 3) return false;
    const idx = this.cart.indexOf(item);
    return idx >= this.cart.length - 2;
  }

  /**
   * Called when user clicks "New Order" button and a cart is already active.
   * Shows a confirmation dialog before clearing the cart (to prevent accidental data loss).
   */
  /** Classic "Clear" button: confirm kettu cart-a clear pannum */
  confirmClearCart(): void {
    if (!this.cart.length) {
      // Cart kaali, aana bill edit mode-la irundhaa: edit-a mattum niruthum
      if (this.pendingBillEdit) { this.cancelBillEditMode(); return; }
      this.showToast('Cart is already empty', TOAST_DURATION_DEFAULT, 'info');
      return;
    }
    const n = this.cart.length;
    this.openSweetAlert({
      title: 'Clear the cart?',
      text: this.pendingBillEdit
        ? `All ${n} item${n === 1 ? '' : 's'} will be removed and editing of bill ${this.pendingBillEdit.billNo} will stop (the bill stays as it is). Continue?`
        : `All ${n} item${n === 1 ? '' : 's'} in the cart will be removed. Do you want to continue?`,
      icon: 'warning',
      confirmText: 'Yes, Clear',
      cancelText: 'No, Keep',
      onConfirm: () => {
        const wasEditing = !!this.pendingBillEdit;
        this.pendingBillEdit = null;   // "Editing bill ..." banner-um pogum
        this.newOrder();
        this.showToast(wasEditing ? 'Cart cleared. Bill edit stopped - the original bill is unchanged.' : 'Cart cleared',
          TOAST_DURATION_DEFAULT, 'info');
        this.safeDetectChanges();
      }
    });
  }

  confirmNewOrder() {
    this.openSweetAlert({
      title: 'Start New Order?',
      text: 'The existing window will be cleared. Do you want to proceed?',
      icon: 'warning',
      confirmText: 'Yes, Clear & Start',
      cancelText: 'Cancel',
      onConfirm: () => {
        this.newOrder();
        this.showToast('New order started', TOAST_DURATION_DEFAULT, 'info');
      }
    });
  }

  /**
   * Resets the entire POS session to a clean "new order" state.
   * Clears cart, customer, table, waiter, discount, KOT session, and checkout mode.
   * Also clears the Dine In backup so a fresh table can be selected.
   */
  newOrder() {
    /* [DISABLED Split Bill & Merge Bill]
    if (this.splitQueueState?.kotId) {
      this.clearPersistedSplitQueue(this.splitQueueState.kotId);
    }
    */
    this.splitQueueState = null;
    this.isSavingSplitBill = false;
    this.isPrintFromSplitQueue = false;
    this.mergeBillState = null;
    this.isPrintFromMergeBill = false;
    this.isClassicRightDrawerOpen = false;
    this.cart = [];
    this.updateCartQtyMap();
    this.invalidateCartGroupsCache();
    this.selectedCustomerCode = '';
    this.selectedCustomerName = '';
    this.customerSearch = '';
    this.resetClassicPanelFields();
    this.activeDeliveryOrderId = null;
    this.deliveryCustomerPhone = '';
    this.deliveryCustomerName = '';
    this.deliveryCustomerAddress = '';
    this.deliveryFulfillmentMode = 'DELIVERY';
    this.autoSaveDeliveryAfterCustomerModal = false;
    this.selectedTableCode = '';
    this.selectedTableName = '';
    this.selectedSubBillGroup = 'A';
    this.selectedSeats = [];
    this.kotGuestCount = null;
    // Bakery Mode: Always reset to Take Away
    this.orderType = 'Take Away';
    this.discountAmount = 0;
    this.discountNote = '';
    this.addChargeAmount = 0;
    this.addChargeNote = '';
    this.modalAddChargeAmount = 0;
    this.modalAddChargeNote = '';
    this.isServiceChargeOverridden = false;
    this.overriddenServiceCharge = 0;
    this.serviceChargeNote = '';
    this.isDeliveryChargeOverridden = false;
    this.overriddenDeliveryCharge = 0;
    this.deliveryChargeNote = '';
    this.showDetailedSummary = false;
    this.isMobileCheckoutOpen = false;
    this.currentKotId = null;
    this.reorderNextSubKotNo = null;
    this.isCheckoutMode = false;
    this.isKotPrintFlowActive = false;
    this.isDirectBillFlow = false;
    this.isTakeAwayPayFirstFlow = false;
    this.takeAwaySavedKotNo = '';
    this.isPrintReceiptAfterSave = true;
    this.showPaymentOptions = false;
    this.showInCartPaymentPanel = false;

    // Clear Dine In backups
    this.dineInTableCodeBackup = '';
    this.dineInTableNameBackup = '';
    this.dineInKotIdBackup = null;

    // Reset auto-applied discount tracking
    this._lastAutoAppliedPercent = 0;

    // Automatically return to Table View after order/reorder/bill completion ONLY if table management & table view are active, switch permission is ON, and NOT locked
    // Bakery Mode: Always stay on Billing Screen after completing order
    this.isTableViewActive = false;
    /*
    const isTablePermitted = this.authService.hasPermission('TABLE_VIEW') && this.branchSettingsService.isTableManagementEnabled(this.selectedBranchCode);
    const shouldSwitchToTable = this.authService.hasPermission('SWITCH_TABLE_VIEW_AFTER_ORDER');
    this.isTableViewActive = isTablePermitted && shouldSwitchToTable && !this.isTableViewLocked;
    */

    // Clear persisted session so fresh order starts cleanly
    this.posSessionService.clearSession();

    this.cdr.detectChanges();
    this.focusBarcodeSearch();
  }

  /**
   * Silent background refresh: reloads the full KOT list from API
   * and rebuilds occupied tables + order panel. Used after KOT save
   * (called from saveKOT success callback) to keep the table grid in sync.
   * Does NOT set loadingKotList = true (non-blocking).
   */
  reloadKotList() {
    this.posService.getKOTList(this.selectedBranchCode || undefined).subscribe({
      next: (res: any) => {
        const list = res?.data || res || [];
        this.rawKotRecords = Array.isArray(list) ? list : [];
        this.rebuildOccupiedTables();
        this.filterPlacedOrdersByTab();
        this.loadSeatStatuses();
        this.safeDetectChanges();
      },
      error: (err) => console.error('Failed to reload KOT list', err)
    });
  }

  get printDateTime(): string {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${dd}/${mm}/${yyyy} - ${timeStr}`;
  }

  get receiptOrderNo(): string {
    return this.lastOrderId || ('#' + String(this.tokenCounter));
  }

  get receiptTokenNo(): number {
    return this.lastOrderToken || this.tokenCounter;
  }

  get receiptOrderTypeFormatted(): string {
    if (this.orderType === 'Dine In' && this.selectedTableName) {
      return `Dine In (${this.selectedTableName})`;
    }
    return this.orderType;
  }

  get invoiceNo(): string {
    return '#INV' + (this.lastOrderId ? this.lastOrderId.replace('#', '') : String(this.tokenCounter));
  }

  private showPrinterNotReachedToast(type: 'Bill printer' | 'Kitchen Printer', printerNameOrIp?: string, detail?: string) {
    const target = (printerNameOrIp && String(printerNameOrIp).trim()) ? ` [${String(printerNameOrIp).trim()}]` : '';
    const msg = `Not reached [${type}]${target} check setting or connection`;
    // Correct reason (printer name Windows-la illai / PRINT_ERROR / offline) popup-la kaatum - toast mattum pothaadhu
    if (detail && String(detail).trim()) {
      if (Swal.isVisible()) {
        this.showToast(String(detail), 9000, 'warning');
      } else {
        Swal.fire({
          icon: 'warning',
          title: 'Bill not printed',
          html: `<div class="pos-swal-text">${String(detail).replace(/</g, '&lt;')}</div><div class="pos-swal-hint">The bill is saved. Fix the printer and use Receipt in All Orders to print again.</div>`,
          confirmButtonText: 'OK',
          customClass: { popup: 'pos-swal', confirmButton: 'pos-swal-btn pos-swal-btn--primary' },
          buttonsStyling: false
        });
      }
      return;
    }
    this.showToast(msg, 6000, 'warning');
  }

  get selectedCustomerPhone(): string {
    if (!this.selectedCustomerCode) return '';
    const cust = this.customers.find(c => c.Customer_Code === this.selectedCustomerCode);
    return cust?.Phone_No || '';
  }

  // ═══════════════ All Orders: Edit (update) / Cancel bill ═══════════════
  /** Edit-la irukkura bill: puthu bill save aanadhum idhu cancel aagum (reason-oda) */
  pendingBillEdit: { billId: number; billNo: string; oldAmount?: number } | null = null;

  /** Bill-ah cart-ku load pannum. Product add / qty maathi save pannaa puthu bill varum, pazhaya bill auto cancel. */
  editBilledOrder(order: any): void {
    const billId = Number(order?.Bill_Id) || 0;
    const kotId = Number(order?.KOT_Id) || 0;
    const billNo = order?.Display_No || order?.Order_No || '';
    if (!billId || !kotId) {
      this.showToast('This bill cannot be edited (bill not synced yet). Refresh and try again.', 3000, 'warning');
      return;
    }
    if (!this.isCounterReady) {
      this.showToast('Select a counter and open the shift first.', 3000, 'warning');
      return;
    }
    const proceed = () => {
      this.posService.getKOTById(kotId).subscribe({
        next: (res: any) => {
          const details = this.dropEditReplaced(res?.data?.details || []);
          // KOT ref ellaam neekkurom: ore group-aa varum, puthu item eppovume keezha (bottom) serum
          const items = this.mapKotItemsToCart(details, false)
            .filter((i: any) => String(i.Status || i.Item_Status || '').toUpperCase() !== 'CANCELLED')
            .map((i: any) => ({ ...i, KOT_Id: undefined, KOT_No: undefined, KOT_Detail_Id: undefined, Sub_KOT_No: 1, isExisting: false }));
          if (items.length === 0) {
            this.showToast('No items found for this bill.', 3000, 'warning');
            return;
          }
          this.newOrder();
          this.cart = items;
          this.updateCartQtyMap();
          this.invalidateCartGroupsCache();
          const main = res?.data?.main || {};
          this.selectedCustomerCode = main.Customer_Code || '';
          this.selectedCustomerName = main.Customer_Name || order.Customer_Name || '';
          this.pendingBillEdit = { billId, billNo, oldAmount: Number(order?.Amount) || 0 };
          this.closeOrderListPanel();
          this.showToast(`Editing ${billNo} — add / change items and save. The same bill number will be updated.`, 4500, 'info');
          this.safeDetectChanges();
        },
        error: () => this.showToast('Unable to load bill items.', 3000, 'warning')
      });
    };
    if (this.cart.length > 0 && !this.pendingBillEdit) {
      Swal.fire({
        icon: 'question',
        title: 'Replace current cart?',
        text: 'The items in the cart will be removed and the bill will be loaded for editing.',
        showCancelButton: true,
        confirmButtonText: 'Yes, load bill',
        cancelButtonText: 'Keep cart',
        confirmButtonColor: '#2563eb',
        reverseButtons: true
      }).then(r => { if (r.isConfirmed) proceed(); });
      return;
    }
    proceed();
  }

  /** Edit mode-ah vittu veliya varum (pazhaya bill appadiye irukkum) */
  cancelBillEditMode(): void {
    if (!this.pendingBillEdit) return;
    this.pendingBillEdit = null;
    this.newOrder();
    this.showToast('Edit cancelled. The original bill is unchanged.', 2500, 'info');
    this.safeDetectChanges();
  }

  /** Bill update mudinjadhum message (pazhaya bill cancel aagaadhu - adhe bill number update aagum) */
  private finalizeBillEdit(snap: { billId: number; billNo: string } | null, newBillNo: string): void {
    if (!snap) return;
    this.showToast(`Bill ${snap.billNo} updated.`, 3000, 'success');
    this.reloadKotList();
    this.loadTodayCounterBillCount();
  }

  /** Edit mode-la irundhaa: puthu bill illa, adhe bill update (usp_PosBill_Update). Illaina normal direct bill save. */
  private saveDirectOrUpdate(payload: any, editSnap: { billId: number; billNo: string } | null): Observable<any> {
    if (!editSnap) return this.posService.saveDirectBill(payload);
    return this.posCounterService.updateBill({
      ...payload,
      Bill_Id: editSnap.billId,
      Edit_Reason: 'Updated from POS'
    }).pipe(catchError((err: any) => of({
      status: false,
      message: err?.status === 404
        ? 'Bill update API not found - run DB patch 15 and rebuild / restart the API.'
        : ('Bill update failed: ' + (err?.error?.message || err?.message || 'server error'))
    })));
  }

  /** All Orders -> Cancel: reason kettu bill cancel (delete illa, stock / accounts reverse) */
  /** Bill cancel aagirundhaa true (Bill_Main.Bill_Status / KOT Order_Status) */
  isOrderBillCancelled(order: any): boolean {
    return String(order?.Bill_Status || '').toUpperCase() === 'CANCELLED'
      || (!!order?.Bill_Id && String(order?.Status || '').toUpperCase() === 'CANCELLED');
  }

  cancelBilledOrder(order: any): void {
    const billId = Number(order?.Bill_Id) || 0;
    const billNo = order?.Display_No || order?.Order_No || '';
    if (!billId) {
      this.showToast('This bill cannot be cancelled (bill not synced yet). Refresh and try again.', 3000, 'warning');
      return;
    }
    Swal.fire({
      icon: 'warning',
      iconColor: '#dc2626',
      title: `Cancel bill ${billNo}?`,
      html: `<div style="font-size:14px;color:#475569">Amount <b>₹${Number(order?.Amount || 0).toFixed(2)}</b> will be removed from sales.<br>Stock will be added back. This cannot be undone.</div>`,
      input: 'text',
      inputLabel: 'Reason for cancelling',
      inputPlaceholder: 'Eg: Wrong item billed, customer returned',
      inputValidator: (v: string) => (!v || !v.trim()) ? 'Please enter a reason' : null,
      showCancelButton: true,
      confirmButtonText: 'Cancel Bill',
      cancelButtonText: 'Keep Bill',
      confirmButtonColor: '#dc2626',
      reverseButtons: true,
      showLoaderOnConfirm: true,
      preConfirm: (reason: string) => new Promise(resolve => {
        this.posCounterService.cancelBill(billId, reason.trim(), this.currentCashierCode || this.authService.userName || 'admin')
          .subscribe({
            next: (r: any) => resolve(r),
            error: (err: any) => {
              Swal.showValidationMessage(err?.error?.message || 'Unable to cancel the bill.');
              resolve(false);
            }
          });
      }),
      allowOutsideClick: () => !Swal.isLoading()
    }).then(result => {
      if (!result.isConfirmed || !result.value) return;
      // list-la irundhu edukkaama CANCELLED nu mark pannum (reload-la server status varum)
      order.Bill_Status = 'CANCELLED';
      order.Status = 'CANCELLED';
      this.localBilledOrders.forEach((o: any) => { if (o.Order_No === billNo || o.Display_No === billNo) { o.Bill_Status = 'CANCELLED'; o.Status = 'CANCELLED'; } });
      this.showToast(`Bill ${billNo} cancelled.`, 2500, 'success');
      this.reloadKotList();
      this.loadTodayCounterBillCount();
      this.safeDetectChanges();
    });
  }

  openReceiptForOrder(order: PlacedOrder) {
    this.isReprintFlow = true;
    this.currentPrintData = null;
    this.safeDetectChanges();

    const kotId = (order as any).KOT_Id || (order as any).Order_No;
    if (!kotId) {
      this.showToast('No KOT ID found for this order.', TOAST_DURATION_WARNING, 'warning');
      return;
    }

    const branchCode = this.selectedBranchCode || 'B00001';
    const tillCode = (typeof localStorage !== 'undefined' ? localStorage.getItem('Till_Code') : '') || this.activeTillCode || 'C00001';

    // Call KOT, Bill, Template, and Printer in parallel to ensure 100% database accuracy
    forkJoin({
      kot: this.posService.getKOTById(kotId).pipe(catchError(() => of({ status: false, data: null }))),
      bill: this.posService.getBillByKotId(kotId).pipe(catchError(() => of({ status: false, data: [] }))),
      template: this.resolveReceiptTemplateSetting(branchCode, tillCode),
      printer: this.resolvePrinterSetting(branchCode, tillCode)
    }).subscribe({
      next: ({ kot, bill, template, printer }) => {
        if (!printer || printer.isConfigured === false) {
          const errMsg = printer?.errorMsg || `Printer not configured for counter "${this.activeTillName || tillCode}". Please configure in Print Studio.`;
          this.showToast(errMsg, 5000, 'warning');
          Swal.fire({
            icon: 'warning',
            title: 'Printer Not Configured',
            text: errMsg,
            confirmButtonColor: '#2563eb'
          });
          return;
        }

        if (!bill || bill.status !== true || !bill.data || bill.data.length === 0) {
          this.showToast('Bill data binding failed: API returned error or empty data.', TOAST_DURATION_WARNING, 'warning');
          return;
        }

        const billData = bill.data[0];
        const orderData = kot?.data;
        const main = orderData?.main || {};
        const details = orderData?.details || [];

        const status = (billData.Bill_Status || '').toUpperCase();
        if (status !== 'BILLED') {
          this.cart = this.mapKotItemsToCart(details);
          this.currentKotId = kotId;
        }

        this.previewOrderId = kotId;
        this.selectedCustomerName = billData.Customer_Name || main.Customer_Name || 'Walk-In';
        this.selectedTableName = main.Table_Name || main.Table_Code || 'TakeAway';

        const branchProfile = this.buildBranchProfile(branchCode, template);

        const subTotal = parseFloat(this.getVal(billData, 'Sub_Total', 0)) || 0;
        const gstAmount = parseFloat(this.getVal(billData, 'Tax_Amount', 0)) || 0;
        const discount = parseFloat(this.getVal(billData, 'Discount_Amount', 0)) || 0;
        const grandTotal = parseFloat(this.getVal(billData, 'Net_Amount', 0)) || 0;
        const paidAmount = parseFloat(this.getVal(billData, 'Paid_Amount', grandTotal)) || grandTotal;
        const balanceAmount = parseFloat(this.getVal(billData, 'Balance_Amount', 0)) || 0;

        let cartItems: any[] = [];
        if (details && details.length > 0) {
          cartItems = this.mapKotItemsToCart(details);
        } else if (order.Items && order.Items.length > 0) {
          cartItems = this.mapKotItemsToCart(order.Items);
        }

        // If the entire bill has 0 tax, ensure all items are explicitly marked non-taxable (0%)
        if (gstAmount === 0 && cartItems.length > 0) {
          cartItems.forEach((item: any) => {
            item.Is_Taxable = 'N';
            item.Gst_Name = '0%';
            item.GST_Percentage = 0;
          });
        }

        const billNo = this.getVal(billData, 'Bill_No', null) || this.getVal(billData, 'Bill_Id', '') || String(kotId);
        // POS-la bill pottappo varra maadhiriye: cashier peyar (code illa), andha bill-oda counter, ore date format
        const cashierNameVal = this.getVal(billData, 'Cashier_Name', null) || this.getVal(main, 'Cashier_Name', null)
          || this.getVal(billData, 'Created_By', null) || this.getVal(main, 'Created_By', null) || this.currentCashierName || 'Admin';
        const billCounterName = this.getVal(billData, 'Counter_Name', null) || (order as any).Bill_Counter_Name || '';
        const billTillCode = this.getVal(billData, 'Till_Code', null) || (order as any).Bill_Till_Code || tillCode;
        const rawBillDate = this.getVal(billData, 'Created_On', null) || this.getVal(billData, 'Bill_Date', null);
        const billDateObj = rawBillDate ? new Date(rawBillDate) : null;
        const reprintDateStr = billDateObj && !isNaN(billDateObj.getTime())
          ? billDateObj.toLocaleDateString('en-GB') + ' ' + billDateObj.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
          : String(rawBillDate || '');
        const waiterNameVal = this.selectedWaiterName || this.getVal(billData, 'Waiter_Name', null) || this.getVal(main, 'Waiter_Name', '') || cashierNameVal;

        const printParams: PrintReceiptParams = {
          orderNo: billNo,
          kotNo: formatKotLast6Digits(this.getVal(billData, 'KOT_No', null) || this.getVal(main, 'KOT_No', '') || String(kotId)),
          tableName: main.Table_Name || main.Table_Code || this.selectedTableName || '',
          cashierName: cashierNameVal,
          waiterName: waiterNameVal,
          cart: cartItems.length > 0 ? cartItems : (order.Items || []),
          subTotal: subTotal,
          gstAmount: gstAmount,
          receiptServiceCharge: 0,
          receiptGrandTotal: grandTotal,
          receiptCashPaid: paidAmount,
          receiptChangeDue: balanceAmount,
          orderType: this.getVal(billData, 'Order_Type', null) || this.getVal(main, 'Order_Type', 'Takeaway'),
          customer: this.getVal(billData, 'Customer_Name', null) || this.getVal(main, 'Customer_Name', ''),
          customerPhone: this.getVal(billData, 'Mobile_No', null) || this.getVal(main, 'Mobile_No', ''),
          discountAmount: discount,
          tokenNumber: parseFloat(this.getVal(billData, 'Token_No', null) || this.getVal(main, 'Token_No', 0)) || 0,
          tillCode: resolveCounterDisplayName(billCounterName || this.activeTillName || billTillCode),
          tillName: resolveCounterDisplayName(billCounterName || this.activeTillName || billTillCode),
          paymentMode: this.getVal(billData, 'Payment_Mode', 'CASH'),
          dateStr: reprintDateStr,
          branchProfile: branchProfile,
          tillCodeActual: tillCode || 'C00001',
          // Original bill maadhiriye print (DUPLICATE mark illa)
          isReprint: false
        };

        this.currentPrintData = printParams;
        this.safeDetectChanges();

        const activeLayout = (template as any)?.layoutConfig;
        const receiptHtml = this.safeBuildReceipt(printParams, () => buildReceiptHtml(printParams, template, activeLayout));
        console.log('[REPRINT] Dispatching reprint via DualPrintEngine to printer:', printer?.Printer_Name);
        const mergedPrinterSetting = {
          ...printer,
          layoutConfig: activeLayout,
          Paper_Width: activeLayout?.paperSize || printer?.Paper_Width || '80mm',
          Inking_Threshold: 176
        };
        this.dualPrintEngineService.printReceipt(printParams, mergedPrinterSetting, activeLayout, receiptHtml).subscribe({
          next: (res: any) => {
            console.log('[REPRINT] ✅ Reprint agent completed successfully:', res);
            this.showToast('Reprint sent to printer successfully', 2000, 'success');
          },
          error: (err: any) => {
            console.error('[REPRINT] ❌ Print agent error:', err);
            const target = mergedPrinterSetting?.Printer_Interface === 'Ethernet'
              ? (mergedPrinterSetting?.IP_Address || '')
              : (mergedPrinterSetting?.Printer_Name || mergedPrinterSetting?.Printer_Device || '');
            this.showPrinterNotReachedToast('Bill printer', target, err?.message);
          }
        });
      },
      error: (err: any) => {
        console.error('[PRINT] Failed to fetch order details:', err);
        this.showToast('Failed to fetch order details for printing.', TOAST_DURATION_WARNING, 'warning');
      }
    });
  }

  openInvoiceForOrder(order: PlacedOrder) {
    const kotId = (order as any).KOT_Id || (order as any).Order_No;
    const populateAndShow = (items: any[], apiStatus?: string) => {
      const status = (apiStatus || (order as any).Status || (order as any).Order_Status || '').toUpperCase();
      if (status !== 'BILLED') {
        this.cart = this.mapKotItemsToCart(items);
        this.currentKotId = (order as any).KOT_Id || null;
      }
      this.previewOrderId = (order as any).KOT_Id || null;
      this.selectedCustomerName = order.Customer_Name || 'Walk-In';
      this.selectedTableName = order.Table_Name || order.Table_Code || 'TakeAway';
      this.showInvoiceModal = true;
      this.safeDetectChanges();
    };

    if (!order.Items || order.Items.length === 0) {
      if (kotId) {
        this.posService.getKOTById(kotId).subscribe({
          next: (res: any) => {
            const dataObj = res?.data || res;
            const details = dataObj?.details || dataObj?.Details || [];
            order.Items = details;
            const apiStatus = dataObj?.main?.Order_Status || dataObj?.main?.Status;
            populateAndShow(details, apiStatus);
          },
          error: (err) => {
            console.error('Failed to load KOT details for invoice:', err);
            populateAndShow(order.Items || []);
          }
        });
      } else {
        populateAndShow(order.Items || []);
      }
    } else {
      populateAndShow(order.Items);
    }
  }

  openPrintReceiptModal() {
    if (this.cart.length === 0 && this.placedOrders.length === 0 && !this.currentPrintData) {
      this.showToast('Please add items to cart to print receipt');
      return;
    }
    this.isReprintFlow = false;
    this.previewOrderId = this.previewOrderId || this.currentKotId;
    this.showPrintReceiptModal = true;
    this.generateReceiptQR();
    this.safeDetectChanges();

    if (this.skipTokenFetch) {
      this.skipTokenFetch = false;
      return;
    }

    // Fetch token number first if settings are active, even for manual reprint/print preview!
    if (this.individualTokenSetting) {
      const kotIdToFetch = this.previewOrderId || this.currentKotId;
      this.posService.getNextDirectBillToken(this.selectedBranchCode, kotIdToFetch || undefined).subscribe({
        next: (res: any) => {
          if (res && res.status) {
            this.currentTokenNumber = res.token_no;
            this.lastOrderToken = res.token_no;
          } else {
            this.currentTokenNumber = 1;
          }
          this.safeDetectChanges();
          if (this.autoPrintForDirectBill) {
            this.autoPrintForDirectBill = false;
            setTimeout(() => {
              this.printTokenAndReceiptFlow(true);
            }, 600);
          }
        },
        error: () => {
          this.currentTokenNumber = 1;
          this.safeDetectChanges();
          if (this.autoPrintForDirectBill) {
            this.autoPrintForDirectBill = false;
            setTimeout(() => {
              this.printTokenAndReceiptFlow(true);
            }, 600);
          }
        }
      });
    } else {
      if (this.autoPrintForDirectBill) {
        this.autoPrintForDirectBill = false;
        setTimeout(() => {
          this.printTokenAndReceiptFlow(true);
        }, 600);
      }
    }
  }



  printTokenAndReceiptFlow(autoClose: boolean = false) {
    this.triggerNativePrint(false, (success: boolean) => {
      if (success && autoClose) {
        this.closePrintReceiptModal();
      }
    });
  }

  wrapReceiptHtml(innerHtml: string): string {
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt Preview</title>
  <style>
    @page { size: 80mm auto !important; margin: 0 !important; }
    * { box-sizing: border-box; color: #000 !important; text-shadow: none !important; -webkit-print-color-adjust: exact !important; }
 
    body, html {
      background: #fff;
      margin: 0 !important;
      padding: 0 !important;
      width: 576px;
      font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace;
    }
 
    .receipt-paper-sim {
      width: 576px !important;
      max-width: 576px !important;
      margin: 0 !important;
      padding: 6mm 5mm !important;
      background: #fff !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      box-sizing: border-box !important;
    }
    .receipt-paper-sim * {
      font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace !important;
      color: #000 !important;
    }
 
    p { margin: 0 !important; padding: 0 !important; }
    /* Reset browser default heading margins — prevents extra vertical gap when large font-sizes are used */
    h1, h2, h3, h4, h5, h6 { margin: 0 !important; padding: 0 !important; }
    .receipt-brand-name { text-align: center !important; font-weight: bold !important; line-height: 1.1 !important; margin: 2px 0 !important; }
 
    /* Generic table reset only — no font-size / column-width / vertical-align
       rules here, those all live inline in the Angular component now. */
    table { width: 100%; border-collapse: collapse; }
 
    .text-end, .text-right { text-align: right !important; }
    .text-center { text-align: center !important; }
    .text-start, .text-left { text-align: left !important; }
    .d-flex { display: flex !important; }
    .justify-content-between { justify-content: space-between !important; }
    .justify-content-center { justify-content: center !important; }
    .align-items-center { align-items: center !important; }
    .fw-bold { font-weight: bold !important; }
    .w-100 { width: 100% !important; }
  </style>
</head>
<body>
  ${innerHtml}
</body>
</html>`;
  }

  /**
   * Resolves reliable printer setting for the CURRENT counter ONLY.
   * STRICT ISOLATION: Never falls back to C00001 or another counter!
   * If this counter has no printer configured, returns { isConfigured: false }.
   */
  private resolvePrinterSetting(branchCode: string, tillCode?: string): Observable<any> {
    let targetTill = tillCode || this.activeTillCode || (typeof localStorage !== 'undefined' ? localStorage.getItem('Till_Code') : '') || '';
    const bCode = branchCode || this.selectedBranchCode || 'B00001';

    // Normalize targetTill: if empty, 'DEFAULT', or a display name (e.g. 'VEG COUNTER'), resolve to actual till code
    if (!targetTill || targetTill === 'DEFAULT' || !/^C\d+$/i.test(targetTill)) {
      if (this.activeTillCode && /^C\d+$/i.test(this.activeTillCode)) {
        targetTill = this.activeTillCode;
      } else if (typeof localStorage !== 'undefined' && localStorage.getItem('Till_Code') && /^C\d+$/i.test(localStorage.getItem('Till_Code')!)) {
        targetTill = localStorage.getItem('Till_Code')!;
      } else {
        targetTill = 'C00001';
      }
    }
    const counterLabel = this.activeTillName ? `${this.activeTillName} (${targetTill})` : (targetTill || 'Current Counter');

    if (!targetTill) {
      return of({
        isConfigured: false,
        counterCode: '',
        counterName: counterLabel,
        errorMsg: 'No counter selected. Please select a counter in POS.'
      });
    }

    const savedPrinterTs = (typeof localStorage !== 'undefined') ? localStorage.getItem('Receipt_Printer_Config_TS') : null;
    const cachedPrinterTs = (this as any)._lastPrinterConfigTs;
    if (savedPrinterTs && savedPrinterTs !== cachedPrinterTs) {
      this.cachedPrinterSettingMap.clear();
      (this as any)._lastPrinterConfigTs = savedPrinterTs;
    }

    const cacheKey = `${bCode}_${targetTill}`;
    if (this.cachedPrinterSettingMap.has(cacheKey)) {
      return of(this.cachedPrinterSettingMap.get(cacheKey));
    }

    return this.receiptPrinterSettingService.getAllPrintReceipt(bCode, targetTill).pipe(
      catchError(() => of({ status: false, data: null })),
      map((res: any) => {
        const rawSetting = res?.data?.[0] || res?.data || null;
        if (!rawSetting) {
          // STRICT COUNTER ISOLATION: Do NOT fallback to C00001 or another counter!
          console.warn(`[PRINT] Counter ${targetTill} has no printer setting configured in database.`);
          return {
            isConfigured: false,
            counterCode: targetTill,
            counterName: counterLabel,
            errorMsg: `Printer is not configured for counter "${counterLabel}" in branch ${bCode}. Open Print Studio -> Printers & Paper, select branch ${bCode} and this counter, then save.`
          };
        }

        const iface = this.getVal(rawSetting, 'Printer_Interface', 'Printer Driver');
        let ifaceDetailStr = this.getVal(rawSetting, 'Interface_Detail', '');
        let pName = this.getVal(rawSetting, 'Printer_Name', '');
        let ipAddress = this.getVal(rawSetting, 'IP_Address', '');
        let portNumber = this.getVal(rawSetting, 'Port_Number', this.getVal(rawSetting, 'Port', 9100));
        let status = this.getVal(rawSetting, 'Status', 'A');

        try {
          if (ifaceDetailStr) {
            const p = typeof ifaceDetailStr === 'string' ? JSON.parse(ifaceDetailStr) : ifaceDetailStr;
            if (p.Printer_Driver && !pName) pName = p.Printer_Driver;
            if (p.IP_Address && !ipAddress) ipAddress = p.IP_Address;
            if (p.Port_Number) portNumber = p.Port_Number;
            if (p.Status) status = p.Status;
          }
        } catch { }

        if (status === 'D' || status === 'Inactive' || status === '0') {
          return {
            isConfigured: false,
            counterCode: targetTill,
            counterName: counterLabel,
            errorMsg: `Printer for counter "${counterLabel}" is deactivated in Print Studio.`
          };
        }

        const hasValidTarget = (iface === 'Printer Driver' && !!pName && pName.trim() !== '') ||
          (iface === 'Ethernet' && !!ipAddress && ipAddress.trim() !== '') ||
          (iface === 'Bluetooth' && (!!this.getVal(rawSetting, 'Bluetooth_Name') || !!this.getVal(rawSetting, 'Bluetooth_Address')));

        if (!hasValidTarget) {
          return {
            isConfigured: false,
            counterCode: targetTill,
            counterName: counterLabel,
            errorMsg: `Printer is not configured for counter "${counterLabel}" in branch ${bCode}. In Print Studio select branch ${bCode} and this counter, choose the printer driver or IP, then save.`
          };
        }

        if (iface === 'Printer Driver') {
          if (pName && (!ifaceDetailStr || ifaceDetailStr === '{}' || !ifaceDetailStr.includes(pName))) {
            ifaceDetailStr = JSON.stringify({ Printer_Driver: pName });
          }
        } else if (iface === 'Ethernet') {
          if (ipAddress && (!ifaceDetailStr || !ifaceDetailStr.includes(ipAddress))) {
            ifaceDetailStr = JSON.stringify({ IP_Address: ipAddress, Port_Number: Number(portNumber) || 9100 });
          }
        }

        const rawStartFeed = this.getVal(rawSetting, 'Start_Feed_Length', '0');
        const startFeed = (rawStartFeed !== undefined && rawStartFeed !== null && String(rawStartFeed).trim() !== '')
          ? String(rawStartFeed).trim() : '0';

        const rawEndFeed = this.getVal(rawSetting, 'End_Feed_Length', '2');
        const endFeed = (rawEndFeed !== undefined && rawEndFeed !== null && String(rawEndFeed).trim() !== '')
          ? String(rawEndFeed).trim() : '2';

        const resolved = {
          ...rawSetting,
          isConfigured: true,
          Printer_Name: pName,
          Printer_Width: this.getVal(rawSetting, 'Printer_Width', '80mm'),
          Printer_Interface: iface,
          Interface_Detail: ifaceDetailStr,
          IP_Address: ipAddress,
          Port_Number: Number(portNumber) || 9100,
          Start_Feed_Length: startFeed,
          End_Feed_Length: endFeed,
          Print_As_Image: this.getVal(rawSetting, 'Print_As_Image', '1'),
          Image_Print_Command: this.getVal(rawSetting, 'Image_Print_Command', 'BitImageMode-GS;v;0')
        };
        this.cachedPrinterSettingMap.set(cacheKey, resolved);
        return resolved;
      })
    );
  }

  /** Shared Branch Master -> PrintReceiptParams.branchProfile mapper */
  private buildBranchProfile(branchCode?: string, template?: ReceiptTemplate | null): any {
    const code = (branchCode || this.selectedBranchCode || 'B00001').trim();
    const activeBranch = (this.branches || []).find((b: any) => b.Branch_Code === code)
      || (this.branches || [])[0]
      || {};
    try {
      if (activeBranch?.Branch_Code && typeof localStorage !== 'undefined') {
        localStorage.setItem('POS_ACTIVE_BRANCH', JSON.stringify(activeBranch));
      }
    } catch { }

    const _bv = (obj: any, ...keys: string[]): string => {
      for (const k of keys) {
        if (obj && obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
          return String(obj[k]).trim();
        }
        if (obj) {
          const lo = k.toLowerCase();
          for (const ok of Object.keys(obj)) {
            if (ok.toLowerCase() === lo && obj[ok] !== undefined && obj[ok] !== null && String(obj[ok]).trim() !== '') {
              return String(obj[ok]).trim();
            }
          }
        }
      }
      return '';
    };

    const storedLogo = (typeof localStorage !== 'undefined')
      ? (localStorage.getItem('Receipt_Logo_DataURL') || localStorage.getItem('Branch_Receipt_Logo_' + code) || localStorage.getItem('Receipt_Logo') || localStorage.getItem('Branch_Receipt_Logo_B00001') || '')
      : '';
    const finalLogo = template?.Logo_Image || _bv(activeBranch, 'Logo_Image', 'Logo_Url') || storedLogo || '';

    return {
      branchData: activeBranch,
      restaurantName: _bv(activeBranch, 'Branch_Name', 'Restaurant_Name', 'Company_Name'),
      addressLine1: _bv(activeBranch, 'Address', 'Address_Line1'),
      addressLine2: _bv(activeBranch, 'Address_Line2'),
      city: _bv(activeBranch, 'City'),
      pinCode: _bv(activeBranch, 'Pin_Code'),
      countryName: _bv(activeBranch, 'Country_Name'),
      stateName: _bv(activeBranch, 'State_Name'),
      stateCode: _bv(activeBranch, 'State_Code'),
      phone: _bv(activeBranch, 'Phone_No', 'Phone'),
      mobile: _bv(activeBranch, 'Mobile_No', 'Mobile'),
      email: _bv(activeBranch, 'Email'),
      website: _bv(activeBranch, 'Website'),
      gstin: _bv(activeBranch, 'GST_UIN', 'GSTIN', 'Gst_No'),
      serviceTaxNo: _bv(activeBranch, 'Service_Tax_No'),
      panNo: _bv(activeBranch, 'PAN_No'),
      cinNo: _bv(activeBranch, 'CIN_No'),
      fssai: _bv(activeBranch, 'FSSAI_No', 'FSSAI_Number'),
      logoUrl: finalLogo,
      headerText: _bv(activeBranch, 'Header') || template?.Print_Header_Text || this.directBillHeaderText || '',
      footerText: _bv(activeBranch, 'Footer') || template?.Print_Footer_Text || this.directBillFooterText || ''
    };
  }

  /**
   * Resolves receipt template model dynamically with logo and fields configured.
   * ✅ FIX: Cache is invalidated when Print Studio saves a new layout (via timestamp check).
   */
  private resolveReceiptTemplateSetting(branchCode: string, tillCode?: string): Observable<ReceiptTemplate> {
    const bCode = branchCode || this.selectedBranchCode || 'B00001';

    // Invalidate in-memory cache if localStorage has a newer layout (saved from Print Studio)
    const savedTs = (typeof localStorage !== 'undefined') ? localStorage.getItem('Active_Receipt_Layout_TS') : null;
    const cachedTs = (this as any)._lastReceiptLayoutTs;
    if (savedTs && savedTs !== cachedTs) {
      this.cachedReceiptTemplateMap.delete(bCode);
      (this as any)._lastReceiptLayoutTs = savedTs;
    }

    if (this.cachedReceiptTemplateMap.has(bCode)) {
      return of(this.cachedReceiptTemplateMap.get(bCode)!);
    }

    const getStoredLayout = (): any => {
      if (this.activePrintStudioLayout && this.activePrintStudioLayout.items) {
        return this.activePrintStudioLayout;
      }
      if (typeof localStorage !== 'undefined') {
        const local = localStorage.getItem('Active_Receipt_Layout_' + bCode) || localStorage.getItem('Active_Receipt_Layout');
        if (local) {
          try { return JSON.parse(local); } catch { }
        }
      }
      return null;
    };

    const buildTpl = (activeLayout: any): ReceiptTemplate => {
      if (!activeLayout || !activeLayout.items) {
        activeLayout = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
      }
      const dataUrlLogo = (typeof localStorage !== 'undefined') ? localStorage.getItem('Receipt_Logo_DataURL') : '';
      if (dataUrlLogo) {
        if (!activeLayout.logo) activeLayout.logo = { enabled: true, logoUrl: dataUrlLogo };
        activeLayout.logo.dataUrl = dataUrlLogo;
      }
      const storedLogo = (typeof localStorage !== 'undefined')
        ? (localStorage.getItem('Receipt_Logo') || localStorage.getItem('Branch_Receipt_Logo_' + bCode) || '')
        : '';
      const finalLogo = activeLayout.logo?.dataUrl || activeLayout.logo?.logoUrl || storedLogo;

      const t = new ReceiptTemplate();
      t.Logo_Image = finalLogo;
      t.Logo_Align = activeLayout.logo?.alignment === 'left' ? 'L' : activeLayout.logo?.alignment === 'right' ? 'R' : 'C';
      t.Print_Logo = activeLayout.logo?.enabled ? 1 : 0;
      t.Print_Header_Text = activeLayout.header?.tagline || '';
      t.Print_Footer_Text = activeLayout.footer?.thankYouMessage || '';
      (t as any).layoutConfig = activeLayout;
      return t;
    };

    const cached = getStoredLayout();
    if (cached) {
      const tpl = buildTpl(cached);
      this.cachedReceiptTemplateMap.set(bCode, tpl);
      return of(tpl);
    }

    return this.printStudioService.getDefaultTemplate(bCode, 'Sale bill').pipe(
      map(layout => {
        const tpl = buildTpl(layout);
        this.cachedReceiptTemplateMap.set(bCode, tpl);
        return tpl;
      }),
      catchError(() => {
        const tpl = buildTpl(DEFAULT_RECEIPT_LAYOUT);
        this.cachedReceiptTemplateMap.set(bCode, tpl);
        return of(tpl);
      })
    );
  }

  /**
   * FAST DIRECT RECEIPT PRINT — Zero DOM dependency, zero race condition, < 500ms.
   *
   * 1. Uses pre-cached cart/order data passed via `data` param (Rule 4.1 compliance).
   * 2. Fetches ONLY printer config + receipt display settings in PARALLEL (forkJoin).
   * 3. Calls buildReceiptHtml() directly with logo & template options applied.
   * 4. Dispatches the generated HTML straight to local Print Agent.
   */
  triggerDirectReceiptPrintFromCache(data: {
    branchCode: string;
    kotId: number | null;
    kotNo?: string;
    billNo?: string;
    cart: any[];
    subTotal: number;
    gstAmount: number;
    receiptServiceCharge: number;
    grandTotal: number;
    discountAmount: number;
    orderType: string;
    tableName: string;
    customerName: string;
    customerPhone: string;
    cashierName?: string;
    waiterName: string;
    branchProfile: any;
    tokenNumber?: number;
    paymentMode?: string;
    tillCode?: string;
    tillName?: string;
    dateStr?: string;
    onPrintDone?: () => void;
  }) {
    console.log('[DIRECT-PRINT] triggerDirectReceiptPrintFromCache for kotId:', data.kotId, 'token:', data.tokenNumber);

    const branchCode = data.branchCode || this.selectedBranchCode || 'B00001';
    const tillCode = this.activeTillCode || (typeof localStorage !== 'undefined' ? localStorage.getItem('Till_Code') : '') || '';

    // Ensure latest Print Studio counter/printer width updates apply without requiring page reload
    this.cachedPrinterSettingMap.clear();

    forkJoin({
      template: this.resolveReceiptTemplateSetting(branchCode, tillCode),
      printer: this.resolvePrinterSetting(branchCode, tillCode)
    }).subscribe({
      next: ({ template, printer }) => {
        if (!printer || printer.isConfigured === false) {
          const errMsg = printer?.errorMsg || `Printer not configured for counter "${this.activeTillName || tillCode}". Please configure in Print Studio.`;
          this.showToast(errMsg, 5000, 'warning');
          Swal.fire({
            icon: 'warning',
            title: 'Printer Not Configured',
            text: errMsg,
            confirmButtonColor: '#2563eb'
          });
          if (data.onPrintDone) data.onPrintDone();
          return;
        }

        const subTotal = parseFloat(String(data.subTotal || 0));
        const gstAmount = parseFloat(String(data.gstAmount || 0));
        const discount = parseFloat(String(data.discountAmount || 0));
        const grandTotal = parseFloat(String(data.grandTotal || 0));
        const paidAmount = grandTotal;
        const balanceAmount = 0;
        const rawBillNo = data.billNo || (data as any).Bill_No || (data as any).Order_No || (data as any).Bill_Id || String(data.kotId || Date.now().toString().slice(-6));
        const billNo = String(rawBillNo).replace(/^#\s*/, '');
        const cashierNameVal = data.cashierName || this.currentCashierName || 'Admin';
        const waiterNameVal = data.waiterName || this.selectedWaiterName || cashierNameVal;

        const branchProfile = this.buildBranchProfile(branchCode, template);

        const resolvedTillDisplay = data.tillName || data.tillCode || resolveCounterDisplayName(this.activeTillName || tillCode);
        const printParams: PrintReceiptParams = {
          orderNo: billNo,
          kotNo: data.kotNo || String(data.kotId || ''),
          tableName: data.tableName || '',
          cashierName: cashierNameVal,
          waiterName: waiterNameVal,
          cart: data.cart,
          subTotal: subTotal,
          gstAmount: gstAmount,
          receiptServiceCharge: data.receiptServiceCharge || 0,
          receiptGrandTotal: grandTotal,
          receiptCashPaid: paidAmount,
          receiptChangeDue: balanceAmount,
          orderType: data.orderType || 'Takeaway',
          customer: data.customerName || '',
          customerPhone: data.customerPhone || '',
          discountAmount: discount,
          tokenNumber: data.tokenNumber || 0,
          tillCode: resolvedTillDisplay,
          tillName: resolvedTillDisplay,
          tillCodeActual: tillCode,
          paymentMode: data.paymentMode || 'CASH',
          dateStr: data.dateStr,
          branchProfile: branchProfile
        };

        const activeLayout = (template as any)?.layoutConfig;
        const receiptHtml = this.safeBuildReceipt(printParams, () => buildReceiptHtml(printParams, template, activeLayout));
        console.log('[DIRECT-PRINT] Dispatching receipt via DualPrintEngine to printer:', printer?.Printer_Name);
        const mergedPrinterSetting = {
          ...printer,
          layoutConfig: activeLayout,
          Paper_Width: activeLayout?.paperSize || printer?.Paper_Width || '80mm',
          Inking_Threshold: 176
        };
        this.dualPrintEngineService.printReceipt(printParams, mergedPrinterSetting, activeLayout, receiptHtml).subscribe({
          next: (res: any) => {
            console.log('[DIRECT-PRINT] ✅ Print agent completed:', res);
            if (data.onPrintDone) data.onPrintDone();
          },
          error: (err: any) => {
            console.error('[DIRECT-PRINT] ❌ Print agent error:', err);
            const target = mergedPrinterSetting?.Printer_Interface === 'Ethernet'
              ? (mergedPrinterSetting?.IP_Address || '')
              : (mergedPrinterSetting?.Printer_Name || mergedPrinterSetting?.Printer_Device || '');
            this.showPrinterNotReachedToast('Bill printer', target, err?.message);
            if (data.onPrintDone) data.onPrintDone();
          }
        });
      },
      error: (err: any) => {
        console.error('[DIRECT-PRINT] Failed to resolve print data:', err);
        this.showToast('Failed to prepare receipt for printing.', TOAST_DURATION_WARNING, 'warning');
        if (data.onPrintDone) data.onPrintDone();
      }
    });
  }

  /**
   * Print data-va safe-aa maathum: string amount -> number, dateStr illaina ippo date, cart item price / qty number.
   * (Classic cart / All Orders reprint-la string value vandhaa `.toFixed` crash aagi print silent-aa nikkum - adhu fix)
   */
  private sanitizePrintParams(p: any): void {
    if (!p) return;
    const num = (v: any) => { const n = parseFloat(String(v ?? 0)); return isNaN(n) ? 0 : n; };
    ['subTotal', 'gstAmount', 'receiptServiceCharge', 'receiptGrandTotal', 'grandTotal', 'receiptCashPaid',
      'receiptChangeDue', 'discountAmount', 'deliveryCharge', 'additionalCharge', 'roundOff', 'advancePaid', 'balanceDue']
      .forEach(k => { if (k in p) p[k] = num(p[k]); });
    if (!p.dateStr) {
      const d = new Date();
      p.dateStr = d.toLocaleDateString('en-GB') + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }
    p.orderNo = String(p.orderNo ?? p.billNo ?? '');
    if (Array.isArray(p.cart)) {
      p.cart = p.cart.map((i: any) => ({
        ...i,
        Product_Name: i.Product_Name || i.Item_Name || i.name || '',
        Selling_Price: num(i.Selling_Price ?? i.Rate ?? i.price),
        qty: num(i.qty ?? i.Qty ?? i.Quantity ?? 1),
        MRP_Price: i.MRP_Price !== undefined && i.MRP_Price !== null ? num(i.MRP_Price) : undefined,
        discountAmount: num(i.discountAmount)
      }));
    }
  }

  /** Receipt HTML build: sanitize + error vandhaa screen-la kaatum (silent-aa nikkaadhu) */
  private safeBuildReceipt(params: any, builder: () => string): string {
    this.sanitizePrintParams(params);
    try {
      return builder();
    } catch (e: any) {
      console.error('[PRINT] Receipt build failed:', e, params);
      Swal.fire({
        icon: 'error',
        title: 'Bill print failed',
        text: 'The bill was saved, but the receipt could not be prepared: ' + (e?.message || e) + '. Reprint it from All Orders.',
        confirmButtonColor: '#2563eb'
      });
      throw e;
    }
  }

  triggerTokenPrint(callback?: () => void, cachedCart?: any[], cachedGrandTotal?: number) {
    const today = new Date();
    const dateStr = today.toLocaleDateString('en-GB'); // dd/mm/yyyy
    const timeStr = today.toLocaleTimeString('en-US', { hour12: false }); // hh:mm:ss

    const cartToUse = cachedCart || this.cart;
    const grandTotalToUse = cachedGrandTotal !== undefined ? cachedGrandTotal : this.receiptGrandTotal;

    const tokenParams: TokenPrintParams = {
      tokenNo: this.currentTokenNumber,
      dateStr: dateStr,
      timeStr: timeStr,
      items: cartToUse,
      grandTotal: grandTotalToUse,
      headerText: this.directBillHeaderText || '',
      footerText: this.directBillFooterText || ''
    };

    const tillCode = (typeof localStorage !== 'undefined') ? (localStorage.getItem('Till_Code') || 'C00001') : 'C00001';
    this.resolvePrinterSetting(this.selectedBranchCode || '', tillCode).subscribe({
      next: (printerSetting: any) => {
        if (!printerSetting || printerSetting.isConfigured === false) {
          this.showPrinterNotReachedToast('Bill printer', printerSetting?.counterName || tillCode);
          if (callback) callback();
          return;
        }
        try {
          this.dualPrintEngineService.printToken(tokenParams, printerSetting).subscribe({
            next: (printRes: any) => {
              console.log('[PRINT] Token print dispatched via DualPrintEngine:', printRes);
              if (callback) callback();
            },
            error: (err: any) => {
              console.error('[PRINT] Token print agent error:', err);
              const target = printerSetting?.Printer_Interface === 'Ethernet'
                ? (printerSetting?.IP_Address || '')
                : (printerSetting?.Printer_Name || printerSetting?.Printer_Device || '');
              this.showPrinterNotReachedToast('Bill printer', target, err?.message);
              if (callback) callback();
            }
          });
        } catch (syncErr: any) {
          console.error('[PRINT] Token print synchronous failure:', syncErr);
          const target = printerSetting?.Printer_Interface === 'Ethernet'
            ? (printerSetting?.IP_Address || '')
            : (printerSetting?.Printer_Name || printerSetting?.Printer_Device || '');
          this.showPrinterNotReachedToast('Bill printer', target);
          if (callback) callback();
        }
      },
      error: (err) => {
        console.error('Silent token printing failed to fetch settings:', err);
        this.showPrinterNotReachedToast('Bill printer', 'Settings fetch failed');
        if (callback) callback();
      }
    });
  }
  openInvoiceModal() {
    if (this.cart.length === 0 && this.placedOrders.length === 0) {
      this.showToast('Please add items to cart to view invoice');
      return;
    }
    this.showInvoiceModal = true;
    this.safeDetectChanges();
  }

  closeInvoiceModal() {
    this.showInvoiceModal = false;
    this.safeDetectChanges();
  }

  downloadInvoicePdf() {
    // TODO: Integrate client-side PDF export (e.g. html2pdf / pdfmake / jspdf) when library dependency is installed
    console.log('Downloading PDF for invoice:', this.invoiceNo);
  }

  triggerNativePrint(isInvoice: boolean = false, callback?: (success: boolean) => void) {
    let tillCode = (this.currentPrintData?.tillCodeActual) ||
      this.activeTillCode ||
      ((typeof localStorage !== 'undefined') ? localStorage.getItem('Till_Code') : '') ||
      'C00001';

    if (!tillCode || tillCode === 'DEFAULT' || !/^C\d+$/i.test(tillCode)) {
      if (this.activeTillCode && /^C\d+$/i.test(this.activeTillCode)) {
        tillCode = this.activeTillCode;
      } else if (typeof localStorage !== 'undefined' && localStorage.getItem('Till_Code') && /^C\d+$/i.test(localStorage.getItem('Till_Code')!)) {
        tillCode = localStorage.getItem('Till_Code')!;
      } else {
        tillCode = 'C00001';
      }
    }
    const finalBranchCode = this.selectedBranchCode || 'B00001';

    // ✅ Clear printer cache before each manual print so updated printer settings are immediately loaded
    this.cachedPrinterSettingMap.clear();

    // ── 1. If print data already present, build clean HTML directly (Zero DOM dependency) ──
    if (this.currentPrintData) {
      console.log('[PRINT] Using currentPrintData for direct receipt print with tillCode:', tillCode);
      const printDataSnapshot = { ...this.currentPrintData };
      forkJoin({
        template: this.resolveReceiptTemplateSetting(finalBranchCode, tillCode),
        printer: this.resolvePrinterSetting(finalBranchCode, tillCode)
      }).subscribe({
        next: ({ template, printer }) => {
          if (!printer || printer.isConfigured === false) {
            const errMsg = printer?.errorMsg || `Printer not configured for counter "${this.activeTillName || tillCode}". Please configure in Print Studio.`;
            this.showToast(errMsg, 5000, 'warning');
            if (callback) callback(false);
            return;
          }

          const activeLayout = (template as any)?.layoutConfig;
          const receiptHtml = this.safeBuildReceipt(printDataSnapshot, () => isInvoice ? buildInvoiceHtml(printDataSnapshot as any, template) : buildReceiptHtml(printDataSnapshot, template, activeLayout));
          console.log('[PRINT] Dispatching receipt via DualPrintEngine to printer:', printer?.Printer_Name || printer?.IP_Address);
          const mergedPrinterSetting = {
            ...printer,
            layoutConfig: activeLayout,
            Paper_Width: activeLayout?.paperSize || printer?.Paper_Width || '80mm',
            Inking_Threshold: 176
          };
          this.dualPrintEngineService.printReceipt(printDataSnapshot, mergedPrinterSetting, activeLayout, receiptHtml).subscribe({
            next: (printRes: any) => {
              console.log('[PRINT] ✅ DualPrintEngine print succeeded:', printRes);
              this.showToast('Receipt sent to printer successfully', 3000, 'success');
              if (callback) callback(true);
            },
            error: (err: any) => {
              console.error('[PRINT] ❌ DualPrintEngine print failed:', err);
              const target = mergedPrinterSetting?.Printer_Interface === 'Ethernet'
                ? (mergedPrinterSetting?.IP_Address || '')
                : (mergedPrinterSetting?.Printer_Name || mergedPrinterSetting?.Printer_Device || '');
              this.showPrinterNotReachedToast('Bill printer', target, err?.message);
              if (callback) callback(false);
            }
          });
        },
        error: (err: any) => {
          console.error('[PRINT] Failed to resolve settings for direct print:', err);
          const errMsg = err?.message || 'Failed to connect to printer configuration service';
          this.showToast('Printer Configuration Error: ' + errMsg, 6000, 'warning');
          if (callback) callback(false);
        }
      });
      return;
    }

    console.log('[PRINT] currentPrintData not found. Executing API-based fallback path with tillCode:', tillCode);
    const kotId = this.previewOrderId || this.currentKotId;
    if (!kotId) {
      this.showToast('No order selected for printing', TOAST_DURATION_WARNING, 'warning');
      if (callback) callback(false);
      return;
    }

    // Fetch only required data in parallel: KOT details + bill + receipt template + printer settings
    forkJoin({
      kot: this.posService.getKOTById(kotId),
      bill: this.posService.getBillByKotId(kotId),
      template: this.resolveReceiptTemplateSetting(finalBranchCode, tillCode),
      printer: this.resolvePrinterSetting(finalBranchCode, tillCode)
    }).subscribe({
      next: (res: any) => {
        if (!res.printer || res.printer.isConfigured === false) {
          const errMsg = res.printer?.errorMsg || `Printer not configured for counter "${this.activeTillName || tillCode}". Please configure in Print Studio.`;
          this.showToast(errMsg, 5000, 'warning');
          if (callback) callback(false);
          return;
        }

        // ── 1. Parse order data ──────────────────────────────────────────────
        const orderData = res.kot?.data;

        // Strict API Validation: If bill API returned false or data is empty/null, fail and block print
        if (!res.bill || res.bill.status !== true || !res.bill.data || res.bill.data.length === 0) {
          this.showToast('Bill data binding failed: API returned error or empty data.', TOAST_DURATION_WARNING, 'warning');
          if (callback) callback(false);
          return;
        }

        const billData = res.bill.data[0];

        if (!orderData || !orderData.main) {
          this.showToast('Could not load order data for printing', TOAST_DURATION_WARNING, 'warning');
          if (callback) callback(false);
          return;
        }

        const main = orderData.main;
        const details = orderData.details || [];

        const subTotal = parseFloat(billData.Sub_Total) || 0;
        const gstAmount = parseFloat(billData.Tax_Amount) || 0;
        const discount = parseFloat(billData.Discount_Amount) || 0;
        const grandTotal = parseFloat(billData.Net_Amount) || 0;
        const paidAmount = parseFloat(billData.Paid_Amount) || 0;
        const balanceAmount = parseFloat(billData.Balance_Amount) || 0;
        const orderNo = billData.Bill_No || billData.Bill_Id;

        let cartItems: any[] = [];
        if (details && details.length > 0) {
          cartItems = this.mapKotItemsToCart(details);
        }
        if (gstAmount === 0 && cartItems.length > 0) {
          cartItems.forEach((ci: any) => {
            ci.Is_Taxable = 'N';
            ci.Gst_Name = '0%';
            ci.GST_Percentage = 0;
          });
        }

        // ── 2. Build branch profile details (zero extra API calls needed) ────────────────────
        const receiptSettings: ReceiptTemplate = res.template || new ReceiptTemplate();
        const branchProfile = this.buildBranchProfile(finalBranchCode, receiptSettings);

        // ── 4. Build receipt HTML ───────────────────────────────────────────
        const cashierNameVal = billData.Created_By || main.Created_By || this.currentCashierName || 'Admin';
        const waiterNameVal = main.Waiter_Name || this.selectedWaiterName || cashierNameVal;

        const printParams: PrintReceiptParams = {
          orderNo: orderNo,
          kotNo: formatKotLast6Digits(billData.KOT_No || main.KOT_No || ''),
          tableName: main.Table_Name || this.selectedTableName || '',
          cashierName: cashierNameVal,
          waiterName: waiterNameVal,
          customer: billData.Customer_Name || main.Customer_Name || '',
          customerPhone: billData.Mobile_No || main.Mobile_No || '',
          orderType: billData.Order_Type || main.Order_Type || '',
          cart: cartItems,
          subTotal: subTotal,
          gstAmount: gstAmount,
          receiptServiceCharge: 0,
          receiptGrandTotal: grandTotal,
          receiptCashPaid: paidAmount,
          receiptChangeDue: balanceAmount,
          discountAmount: discount,
          tokenNumber: this.currentTokenNumber || 0,
          tillCode: resolveCounterDisplayName(this.activeTillName || billData.Till_Code || tillCode),
          tillName: resolveCounterDisplayName(this.activeTillName || 'VEG COUNTER'),
          tillCodeActual: tillCode,
          paymentMode: billData.Payment_Mode || 'CASH',
          branchProfile: branchProfile
        };
        this.currentPrintData = printParams;

        const activeLayout = (receiptSettings as any)?.layoutConfig;
        const receiptHtml = this.safeBuildReceipt(printParams, () => isInvoice ? buildInvoiceHtml(printParams as any, receiptSettings) : buildReceiptHtml(printParams, receiptSettings, activeLayout));

        // ── 5. Get printer settings and send to local print agent ────────────────────────────
        const printerSetting = res.printer || {};
        const mergedPrinterSetting = {
          ...printerSetting,
          layoutConfig: activeLayout,
          Paper_Width: activeLayout?.paperSize || printerSetting?.Paper_Width || '80mm',
          Inking_Threshold: 176
        };

        // ── Route through DualPrintEngine (Native ESC/POS or Raster) ──
        console.log('[REPRINT] Dispatching receipt via DualPrintEngine to printer:', printerSetting?.Printer_Name || printerSetting?.Printer_Device || mergedPrinterSetting?.IP_Address);
        this.dualPrintEngineService.printReceipt(printParams, mergedPrinterSetting, activeLayout, receiptHtml).subscribe({
          next: (printRes: any) => {
            console.log('[REPRINT] ✅ DualPrintEngine reprint succeeded:', printRes);
            this.showToast('Receipt sent to printer successfully', 3000, 'success');
            if (callback) callback(true);
          },
          error: (err: any) => {
            console.error('[REPRINT] ❌ DualPrintEngine reprint failed:', err);
            const target = mergedPrinterSetting?.Printer_Interface === 'Ethernet'
              ? (mergedPrinterSetting?.IP_Address || '')
              : (mergedPrinterSetting?.Printer_Name || mergedPrinterSetting?.Printer_Device || '');
            this.showPrinterNotReachedToast('Bill printer', target, err?.message);
            if (callback) callback(false);
          }
        });

      },
      error: (err: any) => {
        console.error('[POS] Failed to load order data for printing:', err);
        const errMsg = err?.message || 'Failed to load receipt data from server';
        this.showToast('Failed to load receipt: ' + errMsg, 6000, 'warning');
        if (callback) callback(false);
      }
    });
  }
  printOrder(onlyToken: boolean = false) {
    if (this.receiptPrintModeSetting === 'DIRECT') {
      this.triggerNativePrint(false);
    } else {
      this.openPrintReceiptModal();
    }
  }

  printKitchenKOTReceipts(kotNo: string, isReorder: boolean, itemsOverride?: any[]) {
    if (this.isBakery || this.isDirectBillFlow) {
      console.log('printKitchenKOTReceipts: Bypassed kitchen printing for Bakery or Direct Bill mode.');
      return;
    }
    const rawItems = itemsOverride && itemsOverride.length > 0
      ? itemsOverride
      : (this.isTakeAwayPayFirstFlow ? this.cart : this.cart.filter(item => !item.isExisting));
    const newItems = rawItems.map((i: any) => ({ ...i }));
    if (newItems.length === 0) return;

    // Capture table name and branch code synchronously before POS session transitions
    const tableName = this.selectedTableName || this.selectedTableCode || 'Walk-In';
    const branchCodeForPrint = this.selectedBranchCode || DEFAULT_BRANCH_CODE || 'B00001';
    const isDineInOrder = (this.orderType || '').toUpperCase().includes('DINE');
    const tableDisplay = isDineInOrder
      ? (this.selectedTableName || this.selectedTableCode || 'Dine In')
      : 'Takeaway';

    // Invariant: Never allow temporary timestamp pseudo-numbers (e.g. KOT-80352328) to print as random tokens
    if ((!kotNo || /^KOT-\d{7,}$/i.test(kotNo) || /^\d{8,}$/.test(kotNo)) && this.currentKotId) {
      const matchedKot = this.rawKotRecords.find((k: any) => Number(k.KOT_Id) === Number(this.currentKotId));
      if (matchedKot && matchedKot.KOT_No && !/^KOT-\d{7,}$/i.test(matchedKot.KOT_No)) {
        kotNo = matchedKot.KOT_No;
      }
    }

    // Toggle switch: If disabled, skip hardware/physical KOT printer output
    if (!this.enablePhysicalKOTPrinting) {
      console.log(`[POS] Physical KOT printing is bypassed (enablePhysicalKOTPrinting = false).`);
      return;
    }

    this.kotPrinterSettingService.getAllKOTPrintList(branchCodeForPrint).subscribe({
      next: (res: any) => {
        const settingsList = res?.data || [];
        if (settingsList.length === 0) {
          console.warn(`[KOT Routing] No KOT printer settings configured for branch ${branchCodeForPrint}.`);
          this.showPrinterNotReachedToast('Kitchen Printer', 'Settings not found');
          return;
        }

        // Case-insensitive key value resolver helper
        const getVal = (obj: any, key: string, defaultValue: any = ''): any => {
          if (!obj) return defaultValue;
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const lowerKey = key.toLowerCase();
          for (const k of Object.keys(obj)) {
            if (k.toLowerCase() === lowerKey && obj[k] !== undefined && obj[k] !== null) return obj[k];
          }
          return defaultValue;
        };

        const groupedItems = new Map<string, any[]>();
        const unconfiguredItems: string[] = [];

        newItems.forEach(item => {
          let kCode = (item.Kitchen_Code || (item as any).kitchen_Code || (item as any).kitchenCode || '').trim();
          if (!kCode) {
            const prod = this.products?.find((p: any) => p.Product_Code === item.Product_Code);
            kCode = (prod?.Kitchen_Code || (prod as any)?.kitchen_Code || (prod as any)?.kitchenCode || '').trim();
          }

          // Strict Requirement: Never fallback to default/common kitchen! Alert user for unconfigured items
          if (!kCode) {
            const prodName = item.Product_Name || 'Product';
            console.warn(`[KOT Routing] Item "${prodName}" (${item.Product_Code}) is not configured with Kitchen in Product Master. Skipping print.`);
            unconfiguredItems.push(prodName);
            return;
          }

          if (!groupedItems.has(kCode)) {
            groupedItems.set(kCode, []);
          }
          groupedItems.get(kCode)!.push(item);
        });

        if (unconfiguredItems.length > 0) {
          if (unconfiguredItems.length === 1) {
            this.showToast(`"${unconfiguredItems[0]}" not configured with Kitchen`, 4500, 'warning');
          } else {
            this.showToast(`${unconfiguredItems.length} items (${unconfiguredItems.join(', ')}) not configured with Kitchen`, 5000, 'warning');
          }
        }

        groupedItems.forEach((items, kitchenCode) => {
          const kt = Array.isArray(this.kitchens) ? this.kitchens.find((k: any) => {
            const kc = getVal(k, 'Kitchen_Code', '');
            return kc && kc.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          }) : null;
          let kitchenName = kt ? getVal(kt, 'Kitchen_Name', '') : '';

          // 1. Primary match: Kitchen_Code (e.g. K00001, K00002)
          let printerSetting = settingsList.find((s: any) => {
            const skCode = getVal(s, 'Kitchen_Code', '');
            return skCode && skCode.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          });
          // 2. Secondary fallback match: Kitchen_Name
          if (!printerSetting && kitchenName) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenName.trim().toLowerCase();
            });
          }
          // 3. Fallback match by kitchenCode against Kitchen_Name
          if (!printerSetting) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
            });
          }

          if (printerSetting && !kitchenName) {
            kitchenName = getVal(printerSetting, 'Kitchen_Name', '') || kitchenCode;
          }
          if (!kitchenName) {
            kitchenName = kitchenCode || 'Kitchen';
          }

          if (!printerSetting) {
            console.warn(`No printer settings found for kitchen: ${kitchenName} (${kitchenCode}). Strictly skipping ticket.`);
            this.showPrinterNotReachedToast('Kitchen Printer', kitchenName);
            return;
          }

          // Parse Interface_Detail
          const rawDetail = getVal(printerSetting, 'Interface_Detail', '');
          let ifaceDetailObj: any = {};
          if (rawDetail) {
            try {
              ifaceDetailObj = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail;
            } catch { }
          }

          // Check if kitchen station is Deactive (D)
          const statusVal = (getVal(printerSetting, 'Status', '') || ifaceDetailObj?.Status || 'A').toUpperCase();
          if (statusVal === 'D' || statusVal === 'INACTIVE' || statusVal === '0') {
            console.log(`[POS] Kitchen "${kitchenName}" (${kitchenCode}) is Deactive in settings. Skipping KOT.`);
            return;
          }

          // Strict Hardware Validation (case-insensitive & blocks invalid/unsupported settings)
          const ifaceType = getVal(printerSetting, 'Printer_Interface') || getVal(printerSetting, 'Connection_Type') || 'Printer Driver';
          const ifaceNormalized = String(ifaceType).trim().toLowerCase();
          const ip = String(getVal(printerSetting, 'IP_Address', '') || ifaceDetailObj?.IP_Address || '').trim();
          const port = Number(getVal(printerSetting, 'Port_Number', '') || getVal(printerSetting, 'Port', '') || ifaceDetailObj?.Port_Number) || 9100;
          const driver = String(getVal(printerSetting, 'Printer_Name', '') || getVal(printerSetting, 'Printer_Device', '') || ifaceDetailObj?.Printer_Driver || '').trim();
          const invalidDriverPlaceholders = new Set(['none', 'null', 'undefined', 'select printer', 'select', '--select--']);

          if (ifaceNormalized === 'ethernet' || ifaceNormalized === 'lan' || ifaceNormalized === 'network') {
            if (!ip || !/^[a-zA-Z0-9._-]+$/.test(ip) || port <= 0 || port > 65535) {
              console.error(`KOT print aborted: Invalid/No IP or port configured for kitchen "${kitchenName}".`);
              this.showPrinterNotReachedToast('Kitchen Printer', `${kitchenName}${ip ? ` (${ip}:${port})` : ''}`);
              return;
            }
          } else if (ifaceNormalized === 'printer driver' || ifaceNormalized === 'driver' || ifaceNormalized === 'usb') {
            if (!driver || invalidDriverPlaceholders.has(driver.toLowerCase())) {
              console.error(`KOT print aborted: No valid Printer Driver configured for kitchen "${kitchenName}".`);
              this.showPrinterNotReachedToast('Kitchen Printer', kitchenName);
              return;
            }
          } else {
            console.error(`KOT print aborted: Unsupported printer interface "${ifaceType}" for kitchen "${kitchenName}".`);
            this.showPrinterNotReachedToast('Kitchen Printer', `${kitchenName} (${ifaceType})`);
            return;
          }

          // Strict Buzzer Resolution: Interface_Detail holds active UI toggle state (0 = Off, 1 = On)
          let resolvedBuzzer = 0;
          if (ifaceDetailObj && ifaceDetailObj.Buzzer_Enabled !== undefined && ifaceDetailObj.Buzzer_Enabled !== null) {
            const b = ifaceDetailObj.Buzzer_Enabled;
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          } else {
            const b = getVal(printerSetting, 'Buzzer_Enabled');
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          }

          const normalizedPrinterConfig = {
            ...printerSetting,
            Printer_Interface: ifaceType,
            Printer_Name: driver,
            Printer_Device: driver,
            IP_Address: ip,
            Port_Number: port,
            Paper_Width: getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width || '80mm',
            Printer_Width: (getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width) === '58mm' ? '384' : '576',
            Buzzer_Enabled: resolvedBuzzer,
            buzzer_Enabled: resolvedBuzzer === 1,
            Auto_Cut: ifaceDetailObj?.Auto_Cut !== undefined ? ifaceDetailObj.Auto_Cut : (getVal(printerSetting, 'Auto_Cut') !== false ? 1 : 0),
            Interface_Detail: typeof rawDetail === 'string' ? rawDetail : JSON.stringify(ifaceDetailObj),
            Kitchen_Name: kitchenName,
            Kitchen_Code: kitchenCode
          };

          const subKotNo = items[0]?.Sub_KOT_No || 1;
          const displayKotNo = formatKotToken(kotNo);
          const kotHeader = isReorder
            ? (subKotNo > 1 ? `RE-ORDER - ${subKotNo - 1}` : 'RE-ORDER')
            : 'KOT ORDER';

          let itemsHtml = '';
          items.forEach(it => {
            itemsHtml += `
              <tr style="border-bottom: 3px dashed #000;">
                <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
                  ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
                  ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
                </td>
                <td style="text-align: center; padding: 6px 0; font-size: 24px; font-weight: bold; vertical-align: top;">${it.qty}</td>
              </tr>
              <tr style="border-bottom: 3px dashed #000;"></tr>
            `;
          });

          const kotHtml = `
            <!DOCTYPE html>
            <html>
              <head>
                <title>KOT Print</title>
                <style>
                  @page { size: 80mm auto; margin: 0; }
                  * { box-sizing: border-box !important; }
                  body { 
                    font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
                    font-size: 24px; 
                    color: #000; 
                    width: 576px; 
                    margin: 0 auto; 
                    padding: 4mm 0; 
                    font-weight: bold; 
                  }
                  .text-center { text-align: center !important; }
                  .text-right { text-align: right !important; }
                  .border-top { border-top: 3px dashed #000 !important; }
                  .border-bottom { border-bottom: 3px dashed #000 !important; }
                  table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
                  th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
                  td { padding: 6px 0; font-size: 24px; vertical-align: top; }
                </style>
              </head>
              <body>
                <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
                  <div class="text-center">
                    <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">${kotHeader}</div>
                    <div style="font-size: 28px; font-weight: normal; margin-bottom: 10px;">Sent to: ${kitchenName}</div>
                  </div>
                  <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
                    <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
                    <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableDisplay}</span></div>
                    <div>Date: <span style="font-size: 28px; font-weight: bold;">${new Date().toLocaleString('en-IN')}</span></div>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th style="text-align: left; width: 80%;">Item</th>
                        <th style="text-align: center; width: 20%;">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${itemsHtml}
                    </tbody>
                  </table>
                  <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #000; letter-spacing: 1px;">
                    *** ORDERED ITEMS ***
                  </div>
                </div>
              </body>
            </html>
          `;

          // Build KOTPrintParams for DualPrintEngine
          const kotParams = {
            kotNo: String(kotNo || ''),
            subKotNo: subKotNo,
            isReorder: isReorder,
            tableName: tableDisplay,
            tableDisplay: tableDisplay,
            orderType: this.orderType || 'DINE_IN',
            customerName: this.selectedCustomerName || 'Walk-In',
            kitchenName: kitchenName,
            kitchenCode: kitchenCode,
            dateStr: new Date().toLocaleString('en-IN'),
            items: items.map((it: any) => ({
              Product_Name: it.Product_Name,
              Variant_Name: it.Variant_Name || '',
              qty: it.qty || 1,
              note: it.note || '',
              Kitchen_Code: it.Kitchen_Code
            }))
          };

          const kotPrinterTarget = (String(normalizedPrinterConfig.Printer_Interface || '').trim().toLowerCase() === 'ethernet')
            ? (normalizedPrinterConfig.IP_Address || ip || kitchenName)
            : (normalizedPrinterConfig.Printer_Name || normalizedPrinterConfig.Printer_Device || driver || kitchenName);

          try {
            this.dualPrintEngineService.printKOT(kotParams, normalizedPrinterConfig, kotHtml).subscribe({
              next: (res: any) => {
                console.log(`KOT print command dispatched successfully for ${kitchenName}`);
                const successMsg = res?.message || `KOT print command dispatched successfully for ${kitchenName}`;
                this.showToast(successMsg, 3000, 'success');
              },
              error: (err: any) => {
                console.error(`KOT print failed for ${kitchenName}:`, err);
                this.showPrinterNotReachedToast('Kitchen Printer', kotPrinterTarget);
              }
            });
          } catch (syncErr: any) {
            console.error(`KOT print synchronous failure for ${kitchenName}:`, syncErr);
            this.showPrinterNotReachedToast('Kitchen Printer', kotPrinterTarget);
          }
        });
      },
      error: (err: any) => {
        console.error("Failed to load KOT printer settings for routing:", err);
        this.showPrinterNotReachedToast('Kitchen Printer', 'Settings fetch failed');
      }
    });
  }

  printKitchenCancelKOTReceipts(order: any) {
    if (!order) return;
    const kotId = order.KOT_Id || order.kot_id || order.id;
    let itemsToPrint = order.Items || order.items || (order.raw && (order.raw.Items || order.raw.items)) || [];

    if (itemsToPrint.length > 0) {
      this.dispatchKitchenCancelKOTPrint(order, itemsToPrint);
    } else if (kotId) {
      this.posService.getKOTById(kotId).subscribe({
        next: (res: any) => {
          const dataObj = res?.data || res;
          const details = dataObj?.details || dataObj?.Details || [];
          const mappedItems = details.map((i: any) => ({
            Product_Code: i.Product_Code,
            Product_Name: i.Product_Name,
            Variant_Name: i.Variant_Name || '',
            Kitchen_Code: i.Kitchen_Code || '',
            qty: parseFloat(i.Qty || i.qty) || 0,
            Selling_Price: parseFloat(i.Rate || i.Selling_Price) || 0,
            note: i.Note || i.note || ''
          }));
          this.dispatchKitchenCancelKOTPrint(order, mappedItems);
        },
        error: (err: any) => {
          console.error('[PRINT] Failed to fetch items for Cancel Bill print:', err);
        }
      });
    }
  }

  private dispatchKitchenCancelKOTPrint(order: any, itemsToPrint: any[]) {
    if (!itemsToPrint || itemsToPrint.length === 0) return;

    const branchCodeForPrint = this.selectedBranchCode;
    const kotNo = order.Order_No || order.KOT_No || ('KOT-' + (order.KOT_Id || ''));
    const isDineInOrder = (order.Order_Type || this.orderType || '').toUpperCase().includes('DINE');
    let tableDisplay = 'Takeaway';
    if (isDineInOrder) {
      const rawTableCode = order.Table_Code || this.selectedTableCode;
      const rawTableName = order.Table_Name || this.selectedTableName || rawTableCode;
      let floorName = (order as any)?.Floor_Name || '';

      if (!floorName && rawTableCode) {
        const tb = this.floorTables?.find((t: any) => t.Table_Code === rawTableCode || t.Table_Name === rawTableName);
        if (tb && tb.Floor_Name) {
          floorName = tb.Floor_Name;
        }
      }

      if (rawTableName && rawTableName.includes(' - ')) {
        tableDisplay = rawTableName;
      } else if (floorName && rawTableName) {
        tableDisplay = `${floorName} - ${rawTableName}`;
      } else {
        tableDisplay = rawTableName || 'Dine In';
      }
    }

    // Toggle switch: If disabled, skip hardware/physical KOT printer output
    if (!this.enablePhysicalKOTPrinting) {
      console.log(`KDS: Cancel physical KOT printing is bypassed (enablePhysicalKOTPrinting = false).`);
      return;
    }

    this.kotPrinterSettingService.getAllKOTPrintList(branchCodeForPrint).subscribe({
      next: (res: any) => {
        const settingsList = res?.data || [];
        if (settingsList.length === 0) return;

        // Case-insensitive key value resolver helper
        const getVal = (obj: any, key: string, defaultValue: any = ''): any => {
          if (!obj) return defaultValue;
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const lowerKey = key.toLowerCase();
          for (const k of Object.keys(obj)) {
            if (k.toLowerCase() === lowerKey && obj[k] !== undefined && obj[k] !== null) return obj[k];
          }
          return defaultValue;
        };

        const groupedItems = new Map<string, any[]>();
        itemsToPrint.forEach(item => {
          let kCode = (item.Kitchen_Code || (item as any).kitchen_Code || (item as any).kitchenCode || '').trim();
          if (!kCode) {
            const prod = this.products?.find((p: any) => p.Product_Code === item.Product_Code);
            kCode = (prod?.Kitchen_Code || (prod as any)?.kitchen_Code || (prod as any)?.kitchenCode || '').trim();
          }
          if (!kCode) {
            console.warn(`[Cancel KOT] Item "${item.Product_Name}" has no Kitchen configured. Skipping cancel ticket.`);
            return;
          }
          if (!groupedItems.has(kCode)) {
            groupedItems.set(kCode, []);
          }
          groupedItems.get(kCode)!.push(item);
        });

        groupedItems.forEach((items, kitchenCode) => {
          const kt = Array.isArray(this.kitchens) ? this.kitchens.find((k: any) => {
            const kc = getVal(k, 'Kitchen_Code', '');
            return kc && kc.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          }) : null;
          let kitchenName = kt ? getVal(kt, 'Kitchen_Name', '') : '';

          // 1. Primary match: Kitchen_Code
          let printerSetting = settingsList.find((s: any) => {
            const skCode = getVal(s, 'Kitchen_Code', '');
            return skCode && skCode.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          });
          // 2. Secondary match: Kitchen_Name
          if (!printerSetting && kitchenName) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenName.trim().toLowerCase();
            });
          }
          // 3. Fallback match: kitchenCode as Kitchen_Name
          if (!printerSetting) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
            });
          }

          if (printerSetting && !kitchenName) {
            kitchenName = getVal(printerSetting, 'Kitchen_Name', '') || kitchenCode;
          }
          if (!kitchenName) {
            kitchenName = kitchenCode || 'Kitchen';
          }

          if (!printerSetting) {
            console.warn(`No printer settings found for kitchen: ${kitchenName}. Strictly skipping cancel print.`);
            this.showToast(`No printer configured for "${kitchenName}". Skipping cancel ticket.`, 5000, 'warning');
            return;
          }

          // Strict Hardware Validation (Zero Fallback)
          const ifaceType = getVal(printerSetting, 'Printer_Interface', 'Printer Driver');
          let ifaceDetailObj: any = {};
          const rawDetail = getVal(printerSetting, 'Interface_Detail', '');
          if (rawDetail) {
            try {
              ifaceDetailObj = typeof rawDetail === 'string'
                ? JSON.parse(rawDetail)
                : rawDetail;
            } catch { }
          }

          const ip = getVal(printerSetting, 'IP_Address', '') || ifaceDetailObj?.IP_Address || '';
          const port = Number(getVal(printerSetting, 'Port_Number', '') || getVal(printerSetting, 'Port', '') || ifaceDetailObj?.Port_Number) || 9100;
          const driver = getVal(printerSetting, 'Printer_Name', '') || getVal(printerSetting, 'Printer_Device', '') || ifaceDetailObj?.Printer_Driver || '';

          if (ifaceType === 'Ethernet') {
            if (!ip) {
              console.error(`Cancel KOT print aborted: No IP configured for kitchen "${kitchenName}".`);
              this.showToast(`Cancel KOT aborted: No IP Address configured for "${kitchenName}".`, 5000, 'warning');
              return;
            }
          } else if (ifaceType === 'Printer Driver') {
            if (!driver) {
              console.error(`Cancel KOT print aborted: No Printer Driver configured for kitchen "${kitchenName}".`);
              this.showToast(`Cancel KOT aborted: No Printer Driver configured for "${kitchenName}".`, 5000, 'warning');
              return;
            }
          }

          const displayKotNo = formatKotToken(kotNo);
          let itemsHtml = '';
          items.forEach(it => {
            itemsHtml += `
              <tr style="border-bottom: 3px dashed #000;">
                <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
                  ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
                  ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
                </td>
                <td style="text-align: center; padding: 6px 0; font-size: 24px; font-weight: bold; vertical-align: top;">${it.qty}</td>
              </tr>
            `;
          });

          const kotHtml = `
            <!DOCTYPE html>
            <html>
              <head>
                <title>Cancel Bill Print</title>
                <style>
                  @page { size: 80mm auto; margin: 0; }
                  * { box-sizing: border-box !important; }
                  body { 
                    font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
                    font-size: 24px; 
                    color: #000; 
                    width: 576px; 
                    margin: 0 auto; 
                    padding: 4mm 0; 
                    font-weight: bold; 
                  }
                  .text-center { text-align: center !important; }
                  .text-right { text-align: right !important; }
                  .border-top { border-top: 3px dashed #000 !important; }
                  .border-bottom { border-bottom: 3px dashed #000 !important; }
                  table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
                  th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
                  td { padding: 6px 0; font-size: 24px; vertical-align: top; }
                </style>
              </head>
              <body>
                <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
                  <div class="text-center" style="color: #d32f2f;">
                    <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">CANCEL BILL</div>
                    <div style="font-size: 26px; font-weight: bold; margin-bottom: 10px;">Sent to: ${kitchenName}</div>
                  </div>
                  <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
                    <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
                    <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableDisplay}</span></div>
                    <div>Date: <span style="font-size: 28px; font-weight: bold;">${new Date().toLocaleString('en-IN')}</span></div>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th style="text-align: left; width: 80%;">Cancelled Item</th>
                        <th style="text-align: center; width: 20%;">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${itemsHtml}
                    </tbody>
                  </table>
                  <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #d32f2f; letter-spacing: 1px;">
                    *** TOTAL BILL CANCELLED ***
                  </div>
                </div>
              </body>
            </html>
          `;

          let resolvedBuzzer = 0;
          if (ifaceDetailObj && ifaceDetailObj.Buzzer_Enabled !== undefined && ifaceDetailObj.Buzzer_Enabled !== null) {
            const b = ifaceDetailObj.Buzzer_Enabled;
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          } else {
            const b = getVal(printerSetting, 'Buzzer_Enabled');
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          }

          const cancelKotPrinterCfg = {
            ...printerSetting,
            Printer_Interface: ifaceType,
            Printer_Name: driver,
            Printer_Device: driver,
            IP_Address: ip,
            Port_Number: port,
            Paper_Width: getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width || '80mm',
            Printer_Width: (getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width) === '58mm' ? '384' : '576',
            Buzzer_Enabled: resolvedBuzzer,
            buzzer_Enabled: resolvedBuzzer === 1,
            Auto_Cut: ifaceDetailObj?.Auto_Cut !== undefined ? ifaceDetailObj.Auto_Cut : (getVal(printerSetting, 'Auto_Cut') !== false ? 1 : 0),
            Interface_Detail: typeof rawDetail === 'string' ? rawDetail : JSON.stringify(ifaceDetailObj),
            Kitchen_Name: kitchenName,
            Kitchen_Code: kitchenCode,
            Inking_Threshold: 176,
            Feed_Lines_Before_Cut: 2
          };
          const kotPrintItems = items.map((it: any) => ({
            Product_Name: it.Product_Name || it.product_name || 'Item',
            Variant_Name: it.Variant_Name || it.variant_name || '',
            qty: it.qty || it.Qty || 1,
            note: it.note || it.Cooking_Notes || ''
          }));
          this.dualPrintEngineService.printKOT(
            { kotNo: displayKotNo, tableName: tableDisplay, kitchenName: kitchenName, items: kotPrintItems, orderType: 'CANCEL_BILL', isReorder: false } as any,
            cancelKotPrinterCfg,
            kotHtml
          ).subscribe({
            next: (printRes: any) => {
              console.log(`[PRINT] Cancel Bill successfully sent via DualEngine for kitchen: ${kitchenName}`, printRes);
            },
            error: (err: any) => {
              console.error(`[PRINT] Cancel Bill DualEngine failed for kitchen: ${kitchenName}:`, err);
              const target = cancelKotPrinterCfg.Printer_Interface === 'Ethernet'
                ? (cancelKotPrinterCfg.IP_Address || ip || '')
                : (cancelKotPrinterCfg.Printer_Name || cancelKotPrinterCfg.Printer_Device || driver || '');
              this.showPrinterNotReachedToast('Kitchen Printer', target);
            }
          });
        });
      },
      error: (err: any) => {
        console.error('Failed to get KOT printer list for cancel KOT print:', err);
        this.showPrinterNotReachedToast('Kitchen Printer', 'Settings fetch failed');
      }
    });
  }

  printKitchenItemCancelReceipts(order: any, cancelledItems: any[], cancelReason?: string) {
    if (!cancelledItems || cancelledItems.length === 0) return;

    const branchCodeForPrint = this.selectedBranchCode;
    const kotNo = order?.Order_No || order?.KOT_No;
    const isDineInOrder = (order?.Order_Type || this.orderType || '').toUpperCase().includes('DINE');
    let tableDisplay = 'Takeaway';
    if (isDineInOrder) {
      const rawTableCode = order?.Table_Code || this.detailsTable?.Table_Code || this.selectedTableCode;
      const rawTableName = order?.Table_Name || this.detailsTable?.Table_Name || this.selectedTableName || rawTableCode;
      let floorName = order?.Floor_Name || this.detailsTable?.Floor_Name || '';

      if (!floorName && rawTableCode) {
        const tb = this.floorTables?.find((t: any) => t.Table_Code === rawTableCode || t.Table_Name === rawTableName);
        if (tb && tb.Floor_Name) {
          floorName = tb.Floor_Name;
        }
      }

      if (rawTableName && rawTableName.includes(' - ')) {
        tableDisplay = rawTableName;
      } else if (floorName && rawTableName) {
        tableDisplay = `${floorName} - ${rawTableName}`;
      } else {
        tableDisplay = rawTableName || 'Dine In';
      }
    }

    // Toggle switch: If disabled, skip hardware/physical KOT printer output
    if (!this.enablePhysicalKOTPrinting) {
      console.log(`KDS: Cancel item physical KOT printing is bypassed (enablePhysicalKOTPrinting = false).`);
      return;
    }

    this.kotPrinterSettingService.getAllKOTPrintList(branchCodeForPrint).subscribe({
      next: (res: any) => {
        const settingsList = res?.data || [];
        if (settingsList.length === 0) return;

        // Case-insensitive key value resolver helper
        const getVal = (obj: any, key: string, defaultValue: any = ''): any => {
          if (!obj) return defaultValue;
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const lowerKey = key.toLowerCase();
          for (const k of Object.keys(obj)) {
            if (k.toLowerCase() === lowerKey && obj[k] !== undefined && obj[k] !== null) return obj[k];
          }
          return defaultValue;
        };

        const groupedItems = new Map<string, any[]>();
        cancelledItems.forEach(item => {
          let kCode = (item.Kitchen_Code || (item as any).kitchen_Code || (item as any).kitchenCode || '').trim();
          if (!kCode) {
            const prod = this.products?.find((p: any) => p.Product_Code === item.Product_Code);
            kCode = (prod?.Kitchen_Code || (prod as any)?.kitchen_Code || (prod as any)?.kitchenCode || '').trim();
          }
          if (!kCode) {
            console.warn(`[Cancel Item] Item "${item.Product_Name}" has no Kitchen configured. Skipping cancel ticket.`);
            return;
          }
          if (!groupedItems.has(kCode)) {
            groupedItems.set(kCode, []);
          }
          groupedItems.get(kCode)!.push(item);
        });

        groupedItems.forEach((items, kitchenCode) => {
          const kt = Array.isArray(this.kitchens) ? this.kitchens.find((k: any) => {
            const kc = getVal(k, 'Kitchen_Code', '');
            return kc && kc.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          }) : null;
          let kitchenName = kt ? getVal(kt, 'Kitchen_Name', '') : '';

          // 1. Primary match: Kitchen_Code
          let printerSetting = settingsList.find((s: any) => {
            const skCode = getVal(s, 'Kitchen_Code', '');
            return skCode && skCode.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
          });
          // 2. Secondary match: Kitchen_Name
          if (!printerSetting && kitchenName) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenName.trim().toLowerCase();
            });
          }
          // 3. Fallback match: kitchenCode as Kitchen_Name
          if (!printerSetting) {
            printerSetting = settingsList.find((s: any) => {
              const skName = getVal(s, 'Kitchen_Name', '');
              return skName && skName.trim().toLowerCase() === kitchenCode.trim().toLowerCase();
            });
          }

          if (printerSetting && !kitchenName) {
            kitchenName = getVal(printerSetting, 'Kitchen_Name', '') || kitchenCode;
          }
          if (!kitchenName) {
            kitchenName = kitchenCode || 'Kitchen';
          }

          if (!printerSetting) {
            console.warn(`No printer settings found for kitchen: ${kitchenName}. Strictly skipping cancel print.`);
            this.showToast(`No printer configured for "${kitchenName}". Skipping cancel ticket.`, 5000, 'warning');
            return;
          }

          // Strict Hardware Validation (Zero Fallback)
          const ifaceType = getVal(printerSetting, 'Printer_Interface', 'Printer Driver');
          let ifaceDetailObj: any = {};
          const rawDetail = getVal(printerSetting, 'Interface_Detail', '');
          if (rawDetail) {
            try {
              ifaceDetailObj = typeof rawDetail === 'string'
                ? JSON.parse(rawDetail)
                : rawDetail;
            } catch { }
          }

          const ip = getVal(printerSetting, 'IP_Address', '') || ifaceDetailObj?.IP_Address || '';
          const port = Number(getVal(printerSetting, 'Port_Number', '') || getVal(printerSetting, 'Port', '') || ifaceDetailObj?.Port_Number) || 9100;
          const driver = getVal(printerSetting, 'Printer_Name', '') || getVal(printerSetting, 'Printer_Device', '') || ifaceDetailObj?.Printer_Driver || '';

          if (ifaceType === 'Ethernet') {
            if (!ip) {
              console.error(`Cancel KOT print aborted: No IP configured for kitchen "${kitchenName}".`);
              this.showToast(`Cancel KOT aborted: No IP Address configured for "${kitchenName}".`, 5000, 'warning');
              return;
            }
          } else if (ifaceType === 'Printer Driver') {
            if (!driver) {
              console.error(`Cancel KOT print aborted: No Printer Driver configured for kitchen "${kitchenName}".`);
              this.showToast(`Cancel KOT aborted: No Printer Driver configured for "${kitchenName}".`, 5000, 'warning');
              return;
            }
          }

          const displayKotNo = formatKotToken(kotNo);
          let itemsHtml = '';
          items.forEach(it => {
            const cancelQty = it.Cancelled_Qty ?? it.cancelQty ?? it.qty;
            const hasPartialMath = (it.Ordered_Before_Qty !== undefined && it.Remaining_After_Qty !== undefined);
            const subKotBadge = it.Sub_KOT_No ? `<span style="font-size: 16px; color: #555;">[Sub #${it.Sub_KOT_No}]</span> ` : '';
            const mathHtml = hasPartialMath
              ? `<div style="font-size: 17px; font-weight: bold; color: #222; margin-top: 2px;">${subKotBadge}Ordered: ${it.Ordered_Before_Qty} &rarr; Left: ${it.Remaining_After_Qty}</div>`
              : '';
            itemsHtml += `
              <tr style="border-bottom: 3px dashed #000;">
                <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
                  ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
                  ${mathHtml}
                  ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
                </td>
                <td style="text-align: center; padding: 6px 0; font-size: 26px; font-weight: 900; vertical-align: top;">-${cancelQty}</td>
              </tr>
            `;
          });

          const reasonLineHtml = cancelReason
            ? `<div>Reason: <span style="font-size: 22px; font-weight: bold; color: #b91c1c;">${cancelReason}</span></div>`
            : '';

          const kotHtml = `
            <!DOCTYPE html>
            <html>
              <head>
                <title>Cancel Item Print</title>
                <style>
                  @page { size: 80mm auto; margin: 0; }
                  * { box-sizing: border-box !important; }
                  body { 
                    font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
                    font-size: 24px; 
                    color: #000; 
                    width: 576px; 
                    margin: 0 auto; 
                    padding: 4mm 0; 
                    font-weight: bold; 
                  }
                  .text-center { text-align: center !important; }
                  .text-right { text-align: right !important; }
                  .border-top { border-top: 3px dashed #000 !important; }
                  .border-bottom { border-bottom: 3px dashed #000 !important; }
                  table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
                  th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
                  td { padding: 6px 0; font-size: 24px; vertical-align: top; }
                </style>
              </head>
              <body>
                <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
                  <div class="text-center" style="color: #d32f2f;">
                    <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">CANCEL ITEM</div>
                    <div style="font-size: 26px; font-weight: bold; margin-bottom: 10px;">Sent to: ${kitchenName}</div>
                  </div>
                  <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
                    <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
                    <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableDisplay}</span></div>
                    ${reasonLineHtml}
                    <div>Date: <span style="font-size: 28px; font-weight: bold;">${new Date().toLocaleString('en-IN')}</span></div>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th style="text-align: left; width: 80%;">Cancelled Item</th>
                        <th style="text-align: center; width: 20%;">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${itemsHtml}
                    </tbody>
                  </table>
                  <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #d32f2f; letter-spacing: 1px;">
                    *** ITEM(S) CANCELLED ***
                  </div>
                </div>
              </body>
            </html>
          `;

          let resolvedBuzzer = 0;
          if (ifaceDetailObj && ifaceDetailObj.Buzzer_Enabled !== undefined && ifaceDetailObj.Buzzer_Enabled !== null) {
            const b = ifaceDetailObj.Buzzer_Enabled;
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          } else {
            const b = getVal(printerSetting, 'Buzzer_Enabled');
            resolvedBuzzer = (b === 1 || b === '1' || b === true || b === 'true') ? 1 : 0;
          }

          const itemCancelPrinterCfg = {
            ...printerSetting,
            Printer_Interface: ifaceType,
            Printer_Name: driver,
            Printer_Device: driver,
            IP_Address: ip,
            Port_Number: port,
            Paper_Width: getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width || '80mm',
            Printer_Width: (getVal(printerSetting, 'Paper_Width') || ifaceDetailObj?.Paper_Width) === '58mm' ? '384' : '576',
            Buzzer_Enabled: resolvedBuzzer,
            buzzer_Enabled: resolvedBuzzer === 1,
            Auto_Cut: ifaceDetailObj?.Auto_Cut !== undefined ? ifaceDetailObj.Auto_Cut : (getVal(printerSetting, 'Auto_Cut') !== false ? 1 : 0),
            Interface_Detail: typeof rawDetail === 'string' ? rawDetail : JSON.stringify(ifaceDetailObj),
            Kitchen_Name: kitchenName,
            Kitchen_Code: kitchenCode,
            Inking_Threshold: 176,
            Feed_Lines_Before_Cut: 2
          };
          const kotPrintItems = items.map((it: any) => ({
            Product_Name: it.Product_Name || it.product_name || 'Item',
            Variant_Name: it.Variant_Name || it.variant_name || '',
            qty: it.qty || it.Qty || 1,
            note: it.note || it.Cooking_Notes || ''
          }));
          this.dualPrintEngineService.printKOT(
            { kotNo: displayKotNo, tableName: tableDisplay, kitchenName: kitchenName, items: kotPrintItems, orderType: 'CANCEL_ITEM', isReorder: false } as any,
            itemCancelPrinterCfg,
            kotHtml
          ).subscribe({
            next: (printRes: any) => {
              console.log(`[PRINT] Item Cancel successfully sent via DualEngine for kitchen: ${kitchenName}`, printRes);
            },
            error: (printErr: any) => {
              console.error(`[PRINT] Item Cancel DualEngine failed for kitchen ${kitchenName}:`, printErr);
              const target = itemCancelPrinterCfg.Printer_Interface === 'Ethernet'
                ? (itemCancelPrinterCfg.IP_Address || ip || '')
                : (itemCancelPrinterCfg.Printer_Name || itemCancelPrinterCfg.Printer_Device || driver || '');
              this.showPrinterNotReachedToast('Kitchen Printer', target);
            }
          });
        });
      },
      error: (err: any) => {
        console.error("Failed to load KOT printer settings for item cancel routing:", err);
        this.showPrinterNotReachedToast('Kitchen Printer', 'Settings fetch failed');
      }
    });
  }


  // â”€â”€ Click-outside handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event) {
    const target = event.target as HTMLElement;
    if (!target.closest('.customer-search-wrapper')) {
      this.showCustomerDropdown = false;
    }
    if (!target.closest('.category-header__search-wrap') && !target.closest('.mobile-search-input-wrap')) {
      this.modernSearchDropdownOpen = false;
    }
    if (!target.closest('.classic-entry-field--search')) {
      this.fastSearchDropdownOpen = false;
    }
    if (!target.closest('.classic-entry-field--barcode')) {
      this.fastBarcodeDropdownOpen = false;
    }
    if (!target.closest('.classic-cust-field--phone')) {
      this.classicPanelPhoneDropdownOpen = false;
    }
    if (!target.closest('.classic-cust-field--name')) {
      this.classicPanelNameDropdownOpen = false;
    }
    // Auto-close inline note popup when clicking outside!
    if (this.activeNoteItem) {
      if (!target.closest('.cart-item__add-note-btn') && !target.closest('.cart-item__note-badge') && !target.closest('.inline-note-popup')) {
        this.closeInlineNotePopup();
      }
    }
  }

  /** Quick Settings "Shortcut key to focus barcode" (F10 / Insert / Alt+B ...) */
  private handleFocusBarcodeShortcut(event: KeyboardEvent): boolean {
    // Classic -> Barcode box; POS (modern) -> mela irukkura search box
    const combo = this.posQuickSettingsService.focusBarcodeKey();
    if (!combo || combo === 'NONE') return false;
    const key = String(event.key || '').toUpperCase();
    let match = false;
    if (combo.startsWith('ALT+')) {
      match = event.altKey && !event.ctrlKey && key === combo.slice(4);
    } else if (combo.startsWith('CTRL+')) {
      match = (event.ctrlKey || event.metaKey) && !event.altKey && key === combo.slice(5);
    } else if (combo === 'TAB') {
      // Tab: endha field-um select / focus aagaama irukkumbodhu mattum barcode-ku pogum
      const ae = document.activeElement as HTMLElement | null;
      const nothingFocused = !ae || ae === document.body || ae === document.documentElement
        || !ae.matches('input, textarea, select, button, a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])');
      match = key === 'TAB' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && nothingFocused;
    } else {
      match = !event.ctrlKey && !event.altKey && !event.metaKey && key === combo;
    }
    if (!match) return false;
    if (this.isAnyModalOpen() || this.showInCartPaymentPanel || this.showPaymentOptions || this.panelMode) return false;
    const el = this.posViewMode === 'classic'
      ? (this.fastBarcodeInput?.nativeElement || (document.getElementById('fastBarcodeInput') as HTMLInputElement | null))
      : (document.getElementById('posMenuSearch') as HTMLInputElement | null);
    if (!el) return false;
    event.preventDefault();
    event.stopPropagation();
    if (this.posViewMode === 'classic') {
      this.clearFastFocusTimeouts();
      this.fastSearchDropdownOpen = false;
    }
    el.focus();
    try { el.select(); } catch { }
    return true;
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardShortcuts(event: KeyboardEvent) {
    if (this.showManualPriceModal) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeManualPriceModal();
      }
      return;
    }
    // Priority: Shared KG / Grams Weight Modal handles its own window:keydown
    if (this.showKgWeightModal) {
      return;
    }

    // Classic: Quick Settings-la set panna key -> Barcode box focus
    if (this.handleFocusBarcodeShortcut(event)) {
      return;
    }

    // 0. High-Priority In-Cart Payment Shortcuts (Works whenever payment panel is open)
    if (this.showInCartPaymentPanel) {
      if (event.key === 'F4') {
        event.preventDefault();
        event.stopPropagation();
        this.executeInCartBill(false);
        return;
      }
      if (event.key === 'F5' || event.key === 'F6') {
        event.preventDefault();
        event.stopPropagation();
        this.executeInCartBill(true);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeInCartPaymentPanel();
        return;
      }
      if ((event.altKey && (event.key === 'd' || event.key === 'D')) || event.key === 'F8') {
        event.preventDefault();
        event.stopPropagation();
        this.focusDueTender();
        return;
      }
    }

    if (this.isCancelItemsModalOpen && !this.showSweetAlert) {
      this.onCancelModalKeydown(event);
      return;
    }

    /* [DISABLED Split Bill & Merge Bill]
    if (this.isSplitBillModalOpen && !this.showSweetAlert) {
      this.onSplitModalKeydown(event);
      return;
    }

    if (this.isMergeBillModalOpen && !this.showSweetAlert) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeMergeBillModal();
      }
      return;
    }
    */

    if (this.showShiftPartyModal) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeShiftPartyModal();
      }
      return;
    }

    if (this.panelMode === 'expense') {
      if (event.key === 'Escape') {
        const activeEl = document.activeElement as HTMLElement | null;
        if (!activeEl?.closest('.custom-searchable-dropdown')) {
          event.preventDefault();
          event.stopPropagation();
          this.closeSidePanel();
        }
      }
      return;
    }

    // Priority: Table Details Popup Shortcuts (F1-F4, Ctrl+Enter Reorder, Shift+Enter Checkout, Esc Close)
    if (
      this.showTableDetailsModal &&
      !this.showSweetAlert &&
      !this.isCancelItemsModalOpen &&
      !this.isSplitBillModalOpen &&
      !this.isMergeBillModalOpen &&
      !this.isTransferModalOpen &&
      !this.isMergeModalOpen &&
      !this.showAddCustomerModal &&
      !this.showDiscountModal &&
      !this.showSalesPaymentModal &&
      !this.showProductDetailModal
    ) {
      this.handleTableDetailsModalKeydown(event);
      return;
    }

    if (!this.enableKeyboardShortcuts) {
      return;
    }
    if (['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'Escape', 'ArrowUp', 'ArrowDown', 'Up', 'Down'].includes(event.key)) {
      // Prevent browser default behaviors for non-arrows
      if (!['ArrowUp', 'ArrowDown', 'Up', 'Down'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }

      switch (event.key) {
        case 'F1':
          event.preventDefault();
          event.stopPropagation();
          if (
            this.cart.length > 0 &&
            !this.savingKot &&
            !this.isCheckoutMode &&
            !this.currentKotId &&
            this.orderType === 'Delivery'
          ) {
            this.onSaveKotClick();
          }
          break;
        case 'F2':
          event.preventDefault();
          event.stopPropagation();
          if (
            this.cart.length > 0 &&
            !this.savingKot &&
            !this.isCheckoutMode &&
            !this.currentKotId &&
            this.orderType === 'Take Away'
          ) {
            this.onKotPrintClick();
          }
          break;
        case 'F3':
          event.preventDefault();
          event.stopPropagation();
          if (
            this.cart.length > 0 &&
            !this.isCheckoutMode &&
            !this.currentKotId &&
            this.orderType === 'Take Away'
          ) {
            this.onDirectBillClick();
          }
          break;
        case 'F4':
          event.preventDefault();
          event.stopPropagation();
          if (this.showInCartPaymentPanel) {
            this.executeInCartBill(false);
          } else if (!this.isCheckoutMode) {
            this.openOrderListPanel();
          }
          break;
        case 'F5':
          event.preventDefault();
          event.stopPropagation();
          if (this.showInCartPaymentPanel) {
            this.executeInCartBill(true);
          } else if (this.cart.length > 0) {
            this.onPayClick();
          }
          break;
        case 'F6':
          event.preventDefault();
          event.stopPropagation();
          if (this.cart.length > 0) {
            this.onQuickBillPrintClick();
          }
          break;
        case 'F7':
          event.preventDefault();
          event.stopPropagation();
          if (this.showPaymentOptions) {
            this.selectPaymentAndComplete('UPI');
          }
          break;
        case 'F8':
          event.preventDefault();
          event.stopPropagation();
          if (this.showPaymentOptions) {
            this.onCashPaymentSelect();
          }
          break;
        case 'F9':
          event.preventDefault();
          event.stopPropagation();
          if (this.showPaymentOptions) {
            this.openSalesPayment();
          }
          break;
        case 'ArrowUp':
        case 'Up':
        case 'ArrowDown':
        case 'Down': {
          const activeEl = document.activeElement as HTMLElement;
          const isQtyInput = activeEl && activeEl.classList.contains('qty-input-field');
          const isOtherInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.hasAttribute('contenteditable')) && !isQtyInput;

          if (isOtherInput) {
            // Let normal arrow key navigation work in search inputs
            return;
          }

          event.preventDefault();
          event.stopPropagation();

          const allInputs = Array.from(document.querySelectorAll('.qty-input-field')) as HTMLInputElement[];
          const inputs = allInputs.filter(input => !input.disabled && input.getBoundingClientRect().width > 0);
          if (inputs.length === 0) break;

          if (!isQtyInput) {
            inputs[0].focus();
            inputs[0].select();
          } else {
            const currentIndex = inputs.indexOf(activeEl as HTMLInputElement);
            if (currentIndex !== -1) {
              if (['ArrowDown', 'Down'].includes(event.key)) {
                const nextIndex = Math.min(currentIndex + 1, inputs.length - 1);
                inputs[nextIndex].focus();
                inputs[nextIndex].select();
              } else if (['ArrowUp', 'Up'].includes(event.key)) {
                const prevIndex = Math.max(currentIndex - 1, 0);
                inputs[prevIndex].focus();
                inputs[prevIndex].select();
              }
            }
          }
          break;
        }
        case 'Escape':
          event.preventDefault();
          event.stopPropagation();
          const focusedEl = document.activeElement as HTMLElement;
          const isInputFocused = focusedEl && (
            focusedEl.tagName === 'INPUT' ||
            focusedEl.tagName === 'TEXTAREA' ||
            focusedEl.hasAttribute('contenteditable')
          );

          if (isInputFocused) {
            focusedEl.blur();
          } else {
            if (this.isClassicRightDrawerOpen) {
              this.closeClassicRightDrawer();
            } else if (this.panelMode !== null) {
              this.closeSidePanel();
            } else if (this.showAddCustomerModal) {
              this.showAddCustomerModal = false;
              this.safeDetectChanges();
            } else if (this.showDiscountModal) {
              this.showDiscountModal = false;
              this.safeDetectChanges();
            } else if (this.showSalesPaymentModal) {
              this.showSalesPaymentModal = false;
              this.safeDetectChanges();
            } else if (this.showProductDetailModal) {
              this.closeProductDetail();
            } else if (this.showTableDetailsModal || this.isTableDetailsOpen) {
              this.closeTableDetailsModal();
            } else if (this.isCheckoutMode || this.showPaymentOptions) {
              this.goBackFromPayment();
            }
          }
          break;
      }
    }
  }

  /** Handles keyboard shortcuts while the Table Order Details popup is active. */
  private handleTableDetailsModalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeTableDetailsModal();
      return;
    }

    const noMod = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
    if (noMod && ['F1', 'F2', 'F3', 'F4'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (this.isTableDetailsLoading || this.detailsTableActiveOrders.length === 0) {
      return;
    }

    const ord = this.activeDetailOrder || this.detailsTableActiveOrders[0];
    if (!ord) return;

    // Shift + Enter -> Checkout (or Pay Bill when already in CHECKOUT status)
    if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.onTableCheckoutClick(event as any, this.detailsTable, ord);
      this.closeTableDetailsModal();
      return;
    }

    // Ctrl + Enter -> Re-order (active KOT orders)
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === 'Enter') {
      if (ord.Status !== 'CHECKOUT') {
        event.preventDefault();
        event.stopPropagation();
        this.onTableReorderClick(event as any, this.detailsTable, ord);
        this.closeTableDetailsModal();
      }
      return;
    }

    if (!noMod || ord.Status === 'CHECKOUT') return;

    switch (event.key) {
      case 'F1':
        this.openCancelItemsModal(ord);
        break;
      /* [DISABLED Split Bill (F2) & Merge Bill (F3)]
      case 'F2':
        if (this.showSplitMergeButtons) {
          this.openSplitBillModal(ord.KOT_Id);
          this.closeTableDetailsModal();
        }
        break;
      case 'F3':
        if (this.showSplitMergeButtons) {
          this.openMergeBillModal(ord.KOT_Id);
          this.closeTableDetailsModal();
        }
        break;
      */
      case 'F4':
        this.openShiftPartyChairModal(ord, this.detailsTable);
        break;
    }
  }

  // â”€â”€ Utility â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  formatCurrency(value: number): string {
    return utilFormatCurrency(value);
  }

  trackByCode(_: number, item: any) {
    return item.Product_Code || item.Category_Code;
  }


  trackByCartCode(_: number, item: CartItem) {
    return item.Product_Code;
  }

  // â”€â”€ Floor/Table Grouping â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  getUniqueFloors(): string[] {
    const floors = this.floorTables.map(t => t.Floor_Name);
    return [...new Set(floors)];
  }

  getTablesByFloor(floorName: string): any[] {
    return this.floorTables.filter(t => t.Floor_Name === floorName);
  }

  // â”€â”€ Cart builder helper â€” used in 4 places (reOrder, payBill x2, selectTable resume) â”€â”€â”€â”€â”€â”€â”€â”€
  /**
   * Maps raw KOT API items into fully-enriched CartItem objects.
   * Looks up the product master for extra fields (Category, Kitchen, UOM, Tax, MRP).
   * @param items       Raw items from KOT API or placed-order cache
   * @param isExisting  true = items already saved to KOT (read-only lock in cart)
   */
  private mapKotItemsToCart(items: any[], isExisting = true): CartItem[] {
    if (!Array.isArray(items)) return [];
    // Strict Cancellation Filter: Exclude cancelled or inactive items from active cart
    const activeItems = items.filter(item => {
      const statusUpper = (item.Item_Status || item.Status || item.status || '').toString().trim().toUpperCase();
      const isActiveUpper = (item.Is_Active || item.is_active || 'A').toString().trim().toUpperCase();
      return statusUpper !== 'CANCELLED' && statusUpper !== 'CANCEL' && isActiveUpper !== 'D';
    });

    return activeItems.map(item => {
      const prod = this.products.find((p: any) => p.Product_Code === item.Product_Code);
      const priceVal = parseFloat(item.Selling_Price ?? item.Rate ?? item.Price ?? prod?.Selling_Price ?? 0) || 0;
      const qtyVal = parseFloat(item.qty ?? item.Qty ?? item.Quantity ?? 1) || 1;

      const mergedObj = {
        ...prod,
        ...item,
        GST_Code: item.GST_Code || (item as any).Gst_Code || prod?.GST_Code || (prod as any)?.Gst_Code || '',
        HSN_Code: item.HSN_Code || (item as any).Hsn_Code || prod?.HSN_Code || (prod as any)?.Hsn_Code || '',
        Is_Taxable: (prod?.Is_Taxable || (prod as any)?.is_taxable || item.Is_Taxable || (item as any)?.is_taxable || 'Y').toString().toUpperCase() !== 'N' ? 'Y' : 'N'
      };

      // null = unresolvable GST — UI will show red ERR badge; checkout blocked via gstHasError
      const gstRate = resolveItemGstRate(mergedObj, this.gstMasterList);
      const isResolved = gstRate !== null && gstRate !== -1 && gstRate >= 0;
      const finalGst = isResolved ? gstRate : (gstRate === -1 ? (this.defaultGstSlabSetting || 5) : null);
      const finalGstName = isResolved ? `${gstRate}%` : (gstRate === -1 ? `${this.defaultGstSlabSetting || 5}%` : '!ERR');
      const gstCode = mergedObj.GST_Code;
      const hsnCode = mergedObj.HSN_Code;

      return {
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Short_Name: prod?.Short_Name || item.Product_Name,
        Category_Name: prod?.Category_Name || '',
        Category_Code: prod?.Category_Code || '',
        Variant_Name: item.Variant_Name || '',
        Variant_Code: item.Variant_Code || prod?.Variant_Code || '',
        Kitchen_Code: prod?.Kitchen_Code || (prod as any)?.kitchen_Code || (prod as any)?.kitchenCode || item.Kitchen_Code || '',
        UOM_Name: prod?.UOM_Name || '',
        Selling_Price: priceVal,
        MRP_Price: prod?.MRP_Price || priceVal,
        Is_Taxable: (gstRate !== null && gstRate > 0) ? 'Y' : (mergedObj.Is_Taxable || 'Y'),
        Gst_Name: finalGstName,
        GST_Percentage: finalGst,  // null means unresolved
        GST_Code: gstCode,
        HSN_Code: hsnCode,
        qty: qtyVal,
        note: item.note || item.Note || '',
        showNoteInput: false,
        isExisting,
        Sub_KOT_No: this.parseSubKotNo(item),
        KOT_Detail_Id: item.KOT_Detail_Id || null,
        KOT_Id: item.KOT_Id,
        KOT_No: item.KOT_No
      } as CartItem;
    });
  }

  // â”€â”€ KOT Status Helper â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /**
   * Returns true if a KOT record is considered "active" â€” not checked out, billed,
   * completed, or cancelled. Used in 5 places previously (now centralized here).
   *
   * DRY fix: Previously this 5-line status filter was copy-pasted in:
   *   loadActiveKOTDetails(), computeKitchenActiveOrders(), filterPlacedOrdersByTab(),
   *   rebuildOccupiedTables(), submitKotDetails() capacity check
   *
   * All 5 now call this helper â€” fix once, correct everywhere.
   */
  private isActiveKot(k: any): boolean {
    const statusUpper = (k?.Order_Status || '').toString().trim().toUpperCase();
    return !!k &&
      k.Is_Active === KOT_STATUS_ACTIVE &&
      statusUpper !== ORDER_STATUS.CHECKOUT &&
      statusUpper !== ORDER_STATUS.BILLED &&
      statusUpper !== ORDER_STATUS.COMPLETED &&
      statusUpper !== 'MERGED' &&
      statusUpper !== ORDER_STATUS.CANCELLED &&
      statusUpper !== ORDER_STATUS.CANCEL;
  }

  // â”€â”€ KOT Payload Builder â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  /**
   * Builds the standard KOT save payload for /api/kot/SaveKOT.
   * Previously duplicated identically in saveKOT() AND saveKOTForKotPrintFlow().
   *
   * DRY fix: Both methods now call this single builder. Payload structure is
   * UNCHANGED â€” only the duplication is removed. API contract preserved.
   *
   * @param kotNo         Generated KOT number (timestamp-based)
   * @param customerPhone Resolved customer phone from customer lookup
   */
  private buildKotPayload(kotNo: string, customerPhone: string): object {
    const chairNamesStr = this.getFormattedChairNames();
    const subBillGroupStr = this.selectedSubBillGroup || 'A';
    const resolvedGuestCount = (this.selectedSeats && this.selectedSeats.length > 0)
      ? this.selectedSeats.length
      : (this.kotGuestCount && this.kotGuestCount > 0 ? this.kotGuestCount : 1);

    return {
      KOT_Id: 0,
      KOT_No: kotNo,
      Branch_Code: this.selectedBranchCode || DEFAULT_BRANCH_CODE,
      Table_Code: this.selectedTableCode || '',
      Guest_Count: resolvedGuestCount,
      Chair_Names: chairNamesStr,
      Sub_Bill_Group: subBillGroupStr,
      Customer_Code: this.selectedCustomerCode || '',
      Customer_Name: this.selectedCustomerName || '',
      Mobile_No: customerPhone,
      Order_Type: this.toKotOrderType(this.orderType),
      Remarks: this.cart.map(i => i.note).filter(n => n).join('; '),
      Direct_Bill: this.isDirectBillFlow ? 'Y' : 'N',
      Created_By: this.currentCashierCode || 'admin',
      Till_Code: this.activeTillCode || 'DEFAULT',
      Shift_Id: this.activeShift?.Shift_Id || undefined,
      Shift_Code: this.activeShift?.Shift_Code || this.tillShiftService.currentShiftCode || undefined,
      Items: this.cart.map(item => ({
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        Category_Code: item.Category_Code || '',
        Variant_Code: item.Variant_Code || '',
        Variant_Name: item.Variant_Name || '',
        Kitchen_Code: item.Kitchen_Code || '',
        Cooking_Notes: item.note || '',
        Qty: item.qty,
        Rate: item.Selling_Price,
        Amount: parseFloat((item.Selling_Price * item.qty).toFixed(2)),
        Sub_Bill_Group: (item as any).Sub_Bill_Group || subBillGroupStr
      }))
    };
  }

  // Expose parseFloat to template
  readonly parseFloat = parseFloat;

  focusBarcodeSearch() {
    if (this.posViewMode === 'classic') {
      this.focusFastSearch();
      return;
    }
    this.clearBarcodeFocusTimeouts();
    if (this.isAnyModalOpen()) {
      return;
    }
    [50, 150, 300, 600, 1000].forEach(delay => {
      const tid = setTimeout(() => {
        if (!this.loading && !this.panelMode && !this.showInCartPaymentPanel && !this.showPaymentOptions && !this.isAnyModalOpen()) {
          const el = (document.getElementById('posMenuSearch') || document.getElementById('posBarcodeSearch')) as HTMLInputElement;
          if (el && document.activeElement !== el) {
            el.focus();
          }
        }
      }, delay);
      this.barcodeFocusTimeoutIds.push(tid);
    });
  }

  persistCurrentPosSession(): void {
    if (!this.isSessionRestored) return;
    if (this.cart.length > 0 || this.currentKotId || this.showInCartPaymentPanel || this.selectedTableCode || this.isTableViewActive) {
      this.posSessionService.saveSession({
        cart: this.cart,
        orderType: this.orderType,
        selectedTableCode: this.selectedTableCode,
        selectedTableName: this.selectedTableName,
        selectedCustomerCode: this.selectedCustomerCode,
        selectedCustomerName: this.selectedCustomerName,
        customerSearch: this.customerSearch,
        selectedWaiterCode: this.selectedWaiterCode,
        selectedWaiterName: this.selectedWaiterName,
        isCheckoutMode: this.isCheckoutMode,
        showInCartPaymentPanel: this.showInCartPaymentPanel,
        payCash: this.payCash,
        payCard: this.payCard,
        payUpi: this.payUpi,
        payCredit: this.payCredit,
        paymentBalanceAmount: this.paymentBalanceAmount,
        currentKotId: this.currentKotId,
        discountAmount: this.discountAmount,
        isTableViewActive: this.isTableViewActive,
        kotGuestCount: this.kotGuestCount,
        reorderNextSubKotNo: this.reorderNextSubKotNo,
        isPrintReceiptAfterSave: this.isPrintReceiptAfterSave
      });
    }
  }

  restoreActivePosSession(): void {
    const session = this.posSessionService.getSession();
    if (session) {
      console.log('[PosComponent] Restoring active POS session from PosSessionService:', session);
      if (Array.isArray(session.cart) && session.cart.length > 0) {
        this.cart = [...session.cart];
      }
      this.updateCartQtyMap();
      if (session.orderType === 'Delivery') {
        this.orderType = 'Delivery';
      } else {
        this.orderType = 'Take Away';
      }
      if (session.selectedTableCode !== undefined) this.selectedTableCode = session.selectedTableCode;
      if (session.selectedTableName !== undefined) this.selectedTableName = session.selectedTableName;
      if (session.selectedCustomerCode !== undefined) this.selectedCustomerCode = session.selectedCustomerCode;
      if (session.selectedCustomerName !== undefined) this.selectedCustomerName = session.selectedCustomerName;
      if (session.customerSearch !== undefined) this.customerSearch = session.customerSearch;
      if (session.selectedWaiterCode !== undefined) this.selectedWaiterCode = session.selectedWaiterCode;
      if (session.selectedWaiterName !== undefined) this.selectedWaiterName = session.selectedWaiterName;
      if (session.isCheckoutMode !== undefined) this.isCheckoutMode = session.isCheckoutMode;
      if (session.showInCartPaymentPanel !== undefined) this.showInCartPaymentPanel = session.showInCartPaymentPanel;
      if (session.payCash !== undefined) this.payCash = session.payCash;
      if (session.payCard !== undefined) this.payCard = session.payCard;
      if (session.payUpi !== undefined) this.payUpi = session.payUpi;
      if (session.payCredit !== undefined) this.payCredit = session.payCredit;
      if (session.paymentBalanceAmount !== undefined) this.paymentBalanceAmount = session.paymentBalanceAmount;
      if (session.currentKotId !== undefined) this.currentKotId = session.currentKotId;
      if (session.discountAmount !== undefined) this.discountAmount = session.discountAmount;
      if (session.kotGuestCount !== undefined) this.kotGuestCount = session.kotGuestCount;
      if (session.reorderNextSubKotNo !== undefined) this.reorderNextSubKotNo = session.reorderNextSubKotNo;
      if (session.isPrintReceiptAfterSave !== undefined) this.isPrintReceiptAfterSave = session.isPrintReceiptAfterSave;

      // If user had active items in cart, in payment panel, or Table View is locked, keep them on Billing Cart screen!
      // Bakery Mode: Keep Table View disabled on restore
      this.isTableViewActive = false;
      this.safeDetectChanges();
    }
    this.isSessionRestored = true;
  }

  verifyCheckoutStatus(onSuccess: () => void) {
    if (this.orderType !== 'Dine In') {
      onSuccess();
      return;
    }

    if (!this.currentKotId) {
      this.showToast('Please checkout', 2000, 'warning');
      return;
    }

    if (this.isSplitQueueActive || this.isMergeBillActive) {
      onSuccess();
      return;
    }

    this.posService.getKOTById(this.currentKotId).subscribe({
      next: (res: any) => {
        const dataObj = res?.data || res;
        const mainObj = dataObj?.main || dataObj;
        const orderStatus = (mainObj?.Order_Status || mainObj?.order_status || mainObj?.Status || '').toString().trim().toUpperCase();
        if (orderStatus === 'CHECKOUT' || orderStatus === 'PARTIAL_BILLED') {
          onSuccess();
        } else {
          this.showToast('Please checkout', 2000, 'warning');
        }
      },
      error: (err) => {
        console.error('Failed to verify checkout status:', err);
        const localKot = this.rawKotRecords.find((k: any) => k.KOT_Id === this.currentKotId);
        const localStatus = (localKot?.Order_Status || localKot?.Status || '').toString().trim().toUpperCase();
        if (localStatus === 'CHECKOUT' || localStatus === 'PARTIAL_BILLED') {
          onSuccess();
        } else {
          this.showToast('Please checkout', 2000, 'warning');
        }
      }
    });
  }

  onQuickBillClick() {
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart to bill', 2000, 'warning');
      return;
    }
    /* [DISABLED Split Bill]
    if (this.isSplitQueueActive && this.activeSplitCheck) {
      this.isPrintReceiptAfterSave = false;
      this.isCheckoutMode = true;
      this.showPaymentOptions = false;
      this.onPayClick();
      return;
    }
    */
    this.verifyCheckoutStatus(() => {
      this.isPrintReceiptAfterSave = false;
      this.isCheckoutMode = true;
      this.showPaymentOptions = true;
      this.safeDetectChanges();
    });
  }

  onQuickBillPrintClick() {
    if (this.cart.length === 0) {
      this.showToast('Please add items to cart to print bill', 2000, 'warning');
      return;
    }
    /* [DISABLED Split Bill]
    if (this.isSplitQueueActive && this.activeSplitCheck) {
      this.isPrintReceiptAfterSave = true;
      this.isCheckoutMode = true;
      this.showPaymentOptions = false;
      this.onPayClick();
      return;
    }
    */
    this.verifyCheckoutStatus(() => {
      this.isPrintReceiptAfterSave = true;
      this.isCheckoutMode = true;
      this.showPaymentOptions = true;
      this.safeDetectChanges();
    });
  }

  private getVal(data: any, pascalKey: string, defaultValue: any = ''): any {
    if (!data) return defaultValue;
    const camelKey = pascalKey.charAt(0).toLowerCase() + pascalKey.slice(1);
    if (data[camelKey] !== undefined && data[camelKey] !== null) return data[camelKey];
    if (data[pascalKey] !== undefined && data[pascalKey] !== null) return data[pascalKey];

    // case-insensitive/lowercase scan
    const lo = pascalKey.toLowerCase();
    for (const k of Object.keys(data)) {
      if (k.toLowerCase() === lo && data[k] !== undefined && data[k] !== null) {
        return data[k];
      }
    }
    return defaultValue;
  }
}
