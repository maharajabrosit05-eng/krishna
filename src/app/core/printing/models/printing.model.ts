import { CartItem } from '../../../views/pos/models/cart-item.model';
import { ReceiptTemplate } from '../../../views/settings/receipt-template/models/receipt-template.model';

export interface PrintInvoiceParams {
  orderNo: string;
  dateStr: string;
  orderType: string;
  customer: string;
  customerPhone: string;
  tableName: string;
  cashierName?: string;
  cart: CartItem[];
  subTotal: number;
  gstAmount: number;
  discountAmount: number;
  grandTotal: number;
  /** Area/Floor name for enterprise table layouts (e.g. Main Area, Terrace) */
  areaName?: string;
  /** Specific seat number if billed per seat */
  seatNo?: string;
}

export type ReceiptSlipKind =
  | 'SALE'
  | 'REPRINT'
  | 'PRE_ORDER_ADVANCE'
  | 'PRE_BILL'
  | 'TEST_PRINT'
  | 'HARDWARE_TEST'
  | 'SAMPLE';

export interface PrintReceiptParams {
  orderNo: string;
  tableName: string;
  waiterName: string;
  cashierName?: string;
  cart: CartItem[];
  subTotal: number;
  gstAmount: number;
  receiptServiceCharge: number;
  receiptGrandTotal: number;
  receiptCashPaid: number;
  receiptChangeDue: number;
  orderType?: string;
  customer?: string;
  customerPhone?: string;
  kotNo?: string;
  /** Unified request selector (SALE, REPRINT, PRE_ORDER_ADVANCE, PRE_BILL, TEST_PRINT, HARDWARE_TEST, SAMPLE) */
  slipKind?: ReceiptSlipKind;
  /** Optional bold centered heading below Store Header (e.g. 'PRE-ORDER ADVANCE RECEIPT', 'DELIVERY PRE-BILL') */
  documentTitle?: string;
  /** Optional subtitle / badge below heading (e.g. 'PAYMENT PENDING', 'TEST PRINT') */
  documentSubtitle?: string;
  /** Hide Cash/Payment Tendered/Change block (e.g. Pre-Bill before settlement) */
  hidePayment?: boolean;
  /** Branch code for layout / settings resolution */
  branchCode?: string;
  /** Pre-Order / Delivery slip metadata */
  preOrderNo?: string;
  bookingDate?: string;
  deliveryDue?: string;
  deliveryAddress?: string;
  driverName?: string;
  driverPhone?: string;
  remarks?: string;
  deliveryCharge?: number;
  additionalCharge?: number;
  advancePaid?: number;
  balanceDue?: number;
  roundOffAmount?: number;
  savings?: number;
  amountInWords?: string;
  totalLabel?: string;
  customFooterLines?: string[];
  /** Custom test print message / hardware diagnostic ruler flags */
  testMessage?: string;
  hardwareRuler?: boolean;
  /** Hardware cut/feed overrides for native ESC/POS */
  autoCut?: boolean;
  feedLinesBeforeCut?: number;
  endCommand?: string;
  /** Real discount amount to show on receipt (passed from cached cart state). */
  discountAmount?: number;
  /** Token number to print at top of receipt (Direct Bill flow). */
  tokenNumber?: number;
  /** Till Code of the active counter. */
  tillCode?: string;
  /** Actual Till Code (e.g. C00001) for printer settings resolution. */
  tillCodeActual?: string;
  /** Friendly Name of the active counter / till (e.g. MAIN COUNTER, Counter 1). */
  tillName?: string;
  /** Active payment method (e.g. CASH, UPI). */
  paymentMode?: string;
  /** Explicit date string (e.g. from saved bill) */
  dateStr?: string;
  /** Flag to indicate reprint from Order List */
  isReprint?: boolean;
  /** Area/Floor name for enterprise table layouts (e.g. Main Area, Terrace) */
  areaName?: string;
  /** Specific seat number if billed per seat */
  seatNo?: string;
  /** Real branch/restaurant profile data — replaces hardcoded placeholders. */
  branchProfile?: {
    restaurantName?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    phone?: string;
    mobile?: string;
    gstin?: string;
    fssai?: string;
    logoUrl?: string;
    headerText?: string;
    footerText?: string;
  };
}

export interface ShiftReportPrintParams {
  reportType: 'X-REPORT' | 'Z-REPORT';
  branchCode: string;
  branchName?: string;
  tillCode: string;
  shiftNo: number;
  cashierName: string;
  openingTime: string;
  closingTime?: string;
  readingTime: string;
  openingBalance: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  splitSales: number;
  otherSales: number;
  totalNetSales: number;
  totalCashIn: number;
  totalCashOut: number;
  expectedCash: number;
  actualCash?: number;
  varianceAmount?: number;
  billCount: number;
  cancelledCount: number;
  closingRemarks?: string;
  tenderBreakdown?: {
    Tender_Code?: string;
    Tender_Name: string;
    Total_Amount: number;
  }[];
}

export interface KOTItem {
  Product_Name: string;
  Variant_Name?: string;
  qty: number;
  note?: string;
  Kitchen_Code?: string;
}

export interface KOTPrintParams {
  kotNo: string;
  subKotNo?: number;
  isReorder: boolean;
  tableName: string;
  tableDisplay?: string;
  areaName?: string;
  seatNo?: string;
  orderType: string;
  customerName?: string;
  kitchenName: string;
  kitchenCode?: string;
  dateStr?: string;
  isTestPrint?: boolean;
  testDeviceDesc?: string;
  items: KOTItem[];
}

export interface CancelKOTPrintParams {
  kotNo: string;
  tableName: string;
  tableDisplay?: string;
  areaName?: string;
  seatNo?: string;
  orderType: string;
  customerName?: string;
  kitchenName: string;
  kitchenCode?: string;
  cancelledBy?: string;
  cancelReason?: string;
  dateStr?: string;
  items: KOTItem[];
}

export interface TokenPrintParams {
  tokenNo: number | string;
  orderNo?: string;
  tableName?: string;
  dateStr: string;
  timeStr: string;
  grandTotal?: number;
  headerText?: string;
  footerText?: string;
  isTestPrint?: boolean;
  items: Array<{
    Product_Name: string;
    Variant_Name?: string;
    qty: number;
  }>;
}

export interface PrinterDeviceSetting {
  Printer_Name?: string;
  Printer_Type?: string;
  Paper_Width?: string | number;
  IP_Address?: string;
  Port?: number;
  Is_Active?: string;
  [key: string]: any;
}

