export interface ItemColumnItem {
  id: string;
  name: string;
  label: string;
  enabled: boolean;
  isFixed?: boolean;
  fixedPosition?: 'first' | 'last';
  order: number;
}

export interface BillMetaFieldItem {
  id: string;
  label: string;
  enabled: boolean;
  slot: 'left' | 'right';
  order: number;
  isFixed?: boolean;
  sampleValue?: string;
  prefix?: string;
}

export const DEFAULT_META_FIELDS: BillMetaFieldItem[] = [
  { id: 'billNo', label: 'Bill No', enabled: true, slot: 'left', order: 0, isFixed: true, prefix: 'Bill No :', sampleValue: 'SAMPLE-001' },
  { id: 'dateTime', label: 'Date & Time', enabled: true, slot: 'right', order: 1, prefix: 'Date:', sampleValue: '04/11/2026' },
  { id: 'cashier', label: 'Cashier Name', enabled: true, slot: 'left', order: 2, prefix: 'Cashier:', sampleValue: 'Admin' },
  { id: 'counter', label: 'Counter / Till', enabled: true, slot: 'right', order: 3, prefix: 'Counter:', sampleValue: 'Counter 1' },
  { id: 'customer', label: 'Customer Name & Ph', enabled: true, slot: 'left', order: 4, prefix: 'Customer:', sampleValue: 'Sample Kumar (9876543210)' },
  { id: 'orderType', label: 'Order Type', enabled: true, slot: 'right', order: 5, prefix: 'Type:', sampleValue: 'Dine-In' },
  { id: 'table', label: 'Table Number', enabled: false, slot: 'left', order: 6, prefix: 'Table:', sampleValue: 'T-04' },
  { id: 'kot', label: 'KOT Number', enabled: false, slot: 'right', order: 7, prefix: 'KOT No:', sampleValue: '#12' },
  // { id: 'captain', label: 'Captain / Waiter', enabled: false, slot: 'left', order: 8, prefix: 'Captain:', sampleValue: 'Ravi' },
  { id: 'token', label: 'Token Number', enabled: false, slot: 'right', order: 8, prefix: 'Token:', sampleValue: '#42' }
  // { id: 'outstanding', label: 'Customer Outstanding', enabled: false, slot: 'left', order: 9, prefix: 'Old Bal:', sampleValue: 'Rs. 250.00' }
];

export type PaperSize = '80mm-42' | '80mm-48' | '80mm' | '58mm' | '112mm';
export type SlipType = 'Bill' | 'KOT' | 'Token' | 'Challan' | 'Payment';
export type PreviewMode = 'Normal' | 'Reprint';
export type DocumentType = 'Sale bill' | 'Quotation' | 'Estimate' | 'Sale Order' | 'Sales Return' | 'Delivery Challan';

export type ThermalStylePreset =
  | 'Classic'
  | 'Compact'
  | 'Elegant'
  | 'Lined Table'
  | 'Minimalist'
  | 'Star Border'
  | 'Double Header'
  | 'Bordered'
  | 'Detailed (B2B)'
  | 'Logo Hero'
  | 'Dotted'
  | 'Flourish'
  | 'Dense Grid'
  | 'Celebration'
  | 'Underline';

export type BusinessTemplateId =
  | 'supermarket'
  | 'general_store'
  | 'restaurant'
  | 'textile'
  | 'regional_cash';

export interface BusinessTemplateCard {
  id: BusinessTemplateId;
  title: string;
  subtitle: string;
  badge?: string;
  defaultStyle: ThermalStylePreset;
}

export interface LogoConfig {
  enabled: boolean;
  logoUrl: string;
  dataUrl?: string;         // Base64 Data URL for 100% CORS-free preview & thermal rasterization
  widthPercent: number;     // 20 to 100%
  heightPercent: number;    // 20 to 200%
  alignment: 'left' | 'center' | 'right';
  detailsBesideLogo: boolean;
  nudgeMm: number;          // -10 to +15 mm
  spaceAbove: number;       // 0 to 10 lines
  spaceBelow: number;       // 0 to 10 lines
}

export interface StoreHeaderConfig {
  phoneLabel: 'Tel' | 'Ph' | 'Phone' | 'Mob' | 'WhatsApp';
  storeNameWrap?: boolean;
  storeName?: string;
  tagline?: string;
  address?: string;
  phoneNumbers?: string;
  gstin?: string;
  fssaiNumber?: string;
  taxLabel?: string;
}

export interface ItemTableConfig {
  rowSize: 'small' | 'normal' | 'large' | 'extralarge';
  longItemNames: 'shorten' | 'wrap' | 'wrap_below';
  boldHeaders: boolean;
  showUnitWithQty: boolean;
  spaceBetweenItems: 'compact' | 'small' | 'medium' | 'large';
  rateFont: 'default' | 'normal' | 'bold' | 'big' | 'big_bold';
  mrpFont: 'default' | 'normal' | 'bold' | 'big' | 'big_bold';
  discountFont: 'default' | 'normal' | 'bold' | 'big' | 'big_bold';
  taxFont: 'default' | 'normal' | 'bold' | 'big' | 'big_bold';
  amountFont: 'default' | 'normal' | 'bold' | 'big' | 'big_bold';
  columns: ItemColumnItem[];
  /** Item line-la Qty-ku ".00" venumaa (OFF: 2, ON: 2.00). Default OFF */
  qtyDecimals?: boolean;
  /** Item line-la Rate-ku ".00" venumaa (OFF: 40, ON: 40.00). Default ON */
  rateDecimals?: boolean;
  /** Item line-la Amount-ku ".00" venumaa (OFF: 80, ON: 80.00). Default ON */
  amountDecimals?: boolean;
}

export interface TotalsConfig {
  showTotalItems: boolean;
  showTotalQty: boolean;
  showItemDiscount: boolean;
  showRoundOff: boolean;
  showSavingsBadge: boolean;
  showAmountInWords: boolean;
  // ✅ FIX: Added tax breakdown toggle — controls CGST/SGST display
  showTaxBreakdown?: boolean;
  showPaymentBreakdown: boolean;
  showOldBalance: boolean;
  showTotalDue: boolean;
}

export interface FooterConfig {
  showUpiQr: boolean;
  upiId: string;
  upiPayeeName: string;
  // ✅ FIX: Separate show/hide toggles — optional so old saved layouts degrade gracefully
  showThankYou?: boolean;
  thankYouMessage: string;
  showTerms?: boolean;
  termsAndConditions: string;
  showCustomFooter?: boolean;
  customFooterText: string;
  showPoweredBy: boolean;
  poweredByText: string;
}

export interface ReceiptFontFamilyOption {
  id: string;
  name: string;
  category: string;
  cssFamily: string;
}

export interface ThermalTypographyConfig {
  fontSize: 'normal' | 'large' | 'extralarge' | 'huge';
  fontSizePx?: number;
  fontWeight: 'light' | 'normal' | 'medium' | 'bold' | 'heavy';
  fontWeightNum?: number;
  fontStyle: 'standard' | 'small_wide' | 'big_print' | 'typewriter';
  fontFamily: string;
  narrowImagePrints: boolean;
}

export type BranchHeaderFieldId =
  | 'branchName'
  | 'phoneNo'
  | 'mobileNo'
  | 'email'
  | 'website'
  | 'address'
  | 'docTypeLabel'
  | 'pinCode'
  | 'countryName'
  | 'stateName'
  | 'stateCode'
  | 'city'
  | 'gstUin'
  | 'serviceTaxNo'
  | 'panNo'
  | 'cinNo'
  | 'fssaiNo'
  | 'header'
  | 'footer';

export type BranchHeaderFieldSection = 'basic' | 'address' | 'tax' | 'headerFooter';

export interface BranchHeaderFieldDef {
  id: BranchHeaderFieldId;
  label: string;
  apiKey: string;
  section: BranchHeaderFieldSection;
  sectionLabel: string;
  prefix: string;
  defaultEnabled: 0 | 1;
  isFooter?: boolean;
}

/** Stored inside Receipt_Templates Layout_Json: 1/0 toggle + order + template-only override value + per-field fontSize/wrap */
export interface BranchHeaderFieldFlag {
  id: BranchHeaderFieldId;
  enabled: 0 | 1;
  order: number;
  value?: string;
  fontSize?: number;
  wrap?: boolean;
}

export const BRANCH_HEADER_FIELD_DEFS: BranchHeaderFieldDef[] = [
  // Basic Details
  { id: 'branchName',   label: 'Branch Name',     apiKey: 'Branch_Name',    section: 'basic',        sectionLabel: 'Basic Details',              prefix: '',             defaultEnabled: 1 },
  { id: 'phoneNo',      label: 'Phone Number',    apiKey: 'Phone_No',       section: 'basic',        sectionLabel: 'Basic Details',              prefix: 'Ph:',          defaultEnabled: 1 },
  { id: 'mobileNo',     label: 'Mobile Number',   apiKey: 'Mobile_No',      section: 'basic',        sectionLabel: 'Basic Details',              prefix: 'Mob:',         defaultEnabled: 1 },
  { id: 'email',        label: 'Email Address',   apiKey: 'Email',          section: 'basic',        sectionLabel: 'Basic Details',              prefix: 'Email:',       defaultEnabled: 1 },
  { id: 'website',      label: 'Website',         apiKey: 'Website',        section: 'basic',        sectionLabel: 'Basic Details',              prefix: '',             defaultEnabled: 1 },
  // Address Details
  { id: 'address',      label: 'Address',         apiKey: 'Address',        section: 'address',      sectionLabel: 'Address Details',            prefix: '',             defaultEnabled: 1 },
  { id: 'city',         label: 'City',            apiKey: 'City',           section: 'address',      sectionLabel: 'Address Details',            prefix: '',             defaultEnabled: 1 },
  { id: 'pinCode',      label: 'Pin Code',        apiKey: 'Pin_Code',       section: 'address',      sectionLabel: 'Address Details',            prefix: 'Pin:',         defaultEnabled: 1 },
  { id: 'stateName',    label: 'State Name',      apiKey: 'State_Name',     section: 'address',      sectionLabel: 'Address Details',            prefix: '',             defaultEnabled: 1 },
  { id: 'stateCode',    label: 'State Code',      apiKey: 'State_Code',     section: 'address',      sectionLabel: 'Address Details',            prefix: 'State Code:',  defaultEnabled: 1 },
  { id: 'countryName',  label: 'Country Name',    apiKey: 'Country_Name',   section: 'address',      sectionLabel: 'Address Details',            prefix: '',             defaultEnabled: 1 },
  // Tax / Registration Details
  { id: 'gstUin',       label: 'GST UIN',         apiKey: 'GST_UIN',        section: 'tax',          sectionLabel: 'Tax / Registration Details', prefix: 'GSTIN:',       defaultEnabled: 1 },
  { id: 'serviceTaxNo', label: 'Service Tax No',  apiKey: 'Service_Tax_No', section: 'tax',          sectionLabel: 'Tax / Registration Details', prefix: 'Service Tax:', defaultEnabled: 1 },
  { id: 'panNo',        label: 'PAN No',          apiKey: 'PAN_No',         section: 'tax',          sectionLabel: 'Tax / Registration Details', prefix: 'PAN:',         defaultEnabled: 1 },
  { id: 'cinNo',        label: 'CIN No',          apiKey: 'CIN_No',         section: 'tax',          sectionLabel: 'Tax / Registration Details', prefix: 'CIN:',         defaultEnabled: 1 },
  { id: 'fssaiNo',      label: 'FSSAI No',        apiKey: 'FSSAI_No',       section: 'tax',          sectionLabel: 'Tax / Registration Details', prefix: 'FSSAI:',       defaultEnabled: 0 },
  // Receipt Header / Footer
  { id: 'header',       label: 'Header',          apiKey: 'Header',         section: 'headerFooter', sectionLabel: 'Receipt Header / Footer',    prefix: '',             defaultEnabled: 1 },
  { id: 'docTypeLabel', label: 'Type',            apiKey: 'Document_Type_Label', section: 'headerFooter', sectionLabel: 'Header Title',          prefix: '',             defaultEnabled: 1 },
  { id: 'footer',       label: 'Footer',          apiKey: 'Footer',         section: 'headerFooter', sectionLabel: 'Receipt Header / Footer',    prefix: '',             defaultEnabled: 1, isFooter: true }
];

export interface ReceiptLayoutConfig {
  templateId?: number | string;
  templateName: string;
  branchCode?: string;
  paperSize: PaperSize;
  stylePreset: ThermalStylePreset;
  businessTemplate: BusinessTemplateId;
  header: StoreHeaderConfig;
  branchHeaderFields?: BranchHeaderFieldFlag[];
  metaFields?: BillMetaFieldItem[];
  logo: LogoConfig;
  items: ItemTableConfig;
  totals: TotalsConfig;
  footer: FooterConfig;
  typography?: ThermalTypographyConfig;
}

export interface KOTStationRouting {
  kitchenCode: string;
  kitchenName: string;
  connectionType: 'Ethernet' | 'Printer Driver' | 'Bluetooth';
  ipAddress: string;
  port: number;
  driverName: string;
  bluetoothName: string;
  bluetoothAddress: string;
  paperWidth: PaperSize;
  buzzerEnabled: boolean;
  autoCut: boolean;
  status: string;

  // Advanced Commands & Hardware Fine-Tuning
  startFeedLength?: string | number;
  endFeedLength?: string | number;
  startCommand?: string;
  endCommand?: string;
  printAsImage?: boolean;
  imagePrintCommand?: string;
  cashDrawerCommand?: string;
  testPrintText?: string;
  noOfPrint?: number;

  // UI Drawer State
  isExpanded?: boolean;
}

export interface ReceiptCounterRouting {
  counterCode: string;
  counterName: string;
  connectionType: 'Ethernet' | 'Printer Driver' | 'Bluetooth';
  ipAddress: string;
  port: number;
  driverName: string;
  bluetoothName: string;
  bluetoothAddress: string;
  paperWidth: PaperSize;
  autoCut: boolean;
  status: string;

  // Advanced Commands & Hardware Fine-Tuning
  startFeedLength?: string | number;
  endFeedLength?: string | number;
  startCommand?: string;
  endCommand?: string;
  printAsImage?: boolean;
  imagePrintCommand?: string;
  cashDrawerCommand?: string;
  testPrintText?: string;
  noOfPrint?: number;

  // UI Drawer State
  isExpanded?: boolean;
}

