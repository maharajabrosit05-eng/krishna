import { BRANCH_HEADER_FIELD_DEFS, BusinessTemplateCard, ItemColumnItem, ReceiptLayoutConfig, ThermalStylePreset } from './print-studio.model';

export const BUSINESS_TEMPLATES: BusinessTemplateCard[] = [
  {
    id: 'restaurant',
    title: 'Restaurant Bill',
    subtitle: 'Dine-in bill with GST rows, table info & steward',
    badge: 'F&B',
    defaultStyle: 'Classic'
  }
];

export const STYLE_PRESETS_INFO: { id: ThermalStylePreset; name: string; desc: string; divider: string }[] = [
  { id: 'Classic', name: 'Classic', desc: 'Balanced default — bold header, ruled divider', divider: '-' },
  { id: 'Compact', name: 'Compact', desc: 'Tightest — saves paper on busy counters', divider: '-' },
  { id: 'Elegant', name: 'Elegant', desc: 'Roomy & airy with wavy ~ dividers', divider: '~' },
  { id: 'Lined Table', name: 'Lined Table', desc: 'A rule between every item — table style', divider: '=' },
  { id: 'Minimalist', name: 'Minimalist', desc: 'Whitespace instead of lines — modern & clean', divider: ' ' },
  { id: 'Star Border', name: 'Star Border', desc: 'Decorative *** borders — stylish boutique look', divider: '*' },
  { id: 'Double Header', name: 'Double Header', desc: 'Big store name, top band roomy & bold', divider: '=' },
  { id: 'Bordered', name: 'Bordered', desc: 'Framed top + ruled item rows', divider: '-' },
  { id: 'Detailed (B2B)', name: 'Detailed (B2B)', desc: 'Roomy, full tax & HSN friendly columns', divider: '=' },
  { id: 'Logo Hero', name: 'Logo Hero', desc: 'Logo-first, compact text below', divider: '-' },
  { id: 'Dotted', name: 'Dotted', desc: 'Soft ··· dividers with a top band', divider: '.' },
  { id: 'Flourish', name: 'Flourish', desc: 'Airy ~ dividers + ruled item rows', divider: '~' },
  { id: 'Dense Grid', name: 'Dense Grid', desc: 'Tight table look — every row ruled', divider: '-' },
  { id: 'Celebration', name: 'Celebration', desc: 'Festive *** bands, roomy spacing', divider: '*' },
  { id: 'Underline', name: 'Underline', desc: 'Clean ___ rules — modern minimal', divider: '_' }
];

export const THERMAL_FONT_FAMILIES = [
  // 1. Billman Standard & Native Printer Hardware Fonts (Default & Recommended)
  { id: 'printer', name: 'Printer Native (ROM Font A - 48 Col)', category: 'Native Hardware', cssFamily: "'ui-monospace', 'Consolas', 'Courier New', monospace" },
  { id: 'native-font-b', name: 'Printer Native (ROM Font B - 64 Col)', category: 'Native Hardware', cssFamily: "'Share Tech Mono', 'Consolas', monospace" },
  
  // 2. Billman Authentic Monospace & Dot Matrix
  { id: 'dot-gothic', name: 'DotGothic16 (16-Bit Pixel POS)', category: 'Specialty', cssFamily: "'DotGothic16', monospace" },
  { id: 'vt323', name: 'VT323 (Retro Dot Matrix 9-Pin)', category: 'Specialty', cssFamily: "'VT323', monospace" },
  { id: 'special-elite', name: 'Special Elite (Typewriter Vintage)', category: 'Specialty', cssFamily: "'Special Elite', 'Courier New', Courier, monospace" },
  { id: 'courier-prime', name: 'Courier Prime (High-Contrast Print)', category: 'Monospace', cssFamily: "'Courier Prime', 'Courier New', Courier, monospace" },
  { id: 'jetbrains-mono', name: 'JetBrains Mono (Developer Crisp)', category: 'Monospace', cssFamily: "'JetBrains Mono', 'Consolas', monospace" },
  { id: 'roboto-mono', name: 'Roboto Mono (Google Clean)', category: 'Monospace', cssFamily: "'Roboto Mono', monospace" },
  { id: 'ibm-plex-mono', name: 'IBM Plex Mono (Industrial Sharp)', category: 'Monospace', cssFamily: "'IBM Plex Mono', monospace" },
  { id: 'source-code-pro', name: 'Source Code Pro (Adobe Clear)', category: 'Monospace', cssFamily: "'Source Code Pro', monospace" },
  { id: 'fira-mono', name: 'Fira Mono (Mozilla Crisp)', category: 'Monospace', cssFamily: "'Fira Mono', monospace" },
  { id: 'space-mono', name: 'Space Mono (Modern Geometric)', category: 'Monospace', cssFamily: "'Space Mono', monospace" },
  { id: 'inconsolata', name: 'Inconsolata (Book Print Elegance)', category: 'Monospace', cssFamily: "'Inconsolata', monospace" },
  { id: 'ubuntu-mono', name: 'Ubuntu Mono (Smooth Rounded)', category: 'Monospace', cssFamily: "'Ubuntu Mono', monospace" },
  { id: 'cousine', name: 'Cousine (Metric-Perfect Thermal)', category: 'Monospace', cssFamily: "'Cousine', 'Liberation Mono', monospace" },
  { id: 'anonymous-pro', name: 'Anonymous Pro (Fixed Narrow Head)', category: 'Monospace', cssFamily: "'Anonymous Pro', monospace" },
  { id: 'pt-mono', name: 'PT Mono (European Retail Standard)', category: 'Monospace', cssFamily: "'PT Mono', monospace" },
  { id: 'share-tech-mono', name: 'Share Tech Mono (Digital POS Terminal)', category: 'Monospace', cssFamily: "'Share Tech Mono', monospace" },
  { id: 'red-hat-mono', name: 'Red Hat Mono (Clean Enterprise)', category: 'Monospace', cssFamily: "'Red Hat Mono', monospace" },
  { id: 'azeret-mono', name: 'Azeret Mono (Bold High-Contrast)', category: 'Monospace', cssFamily: "'Azeret Mono', monospace" },
  { id: 'b612-mono', name: 'B612 Mono (Avionics High-Legibility)', category: 'Monospace', cssFamily: "'B612 Mono', monospace" },
  { id: 'cutive-mono', name: 'Cutive Mono (Classic Antique)', category: 'Monospace', cssFamily: "'Cutive Mono', monospace" }
];

export const DEFAULT_RECEIPT_LAYOUT: ReceiptLayoutConfig = {
  templateName: 'Standard Thermal Bill',
  paperSize: '80mm-48',
  stylePreset: 'Classic',
  businessTemplate: 'restaurant',
  header: {
    phoneLabel: 'Ph',
    storeNameWrap: false
  },
  branchHeaderFields: BRANCH_HEADER_FIELD_DEFS.map((def, idx) => ({
    id: def.id,
    enabled: def.defaultEnabled,
    order: idx
  })),
  metaFields: [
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
  ],
  logo: {
    enabled: true,
    logoUrl: '',
    widthPercent: 30,
    heightPercent: 110,
    alignment: 'center',
    detailsBesideLogo: false,
    nudgeMm: 0,
    spaceAbove: 0,
    spaceBelow: 0
  },
  items: {
    rowSize: 'normal',
    longItemNames: 'shorten',
    boldHeaders: true,
    showUnitWithQty: true,
    spaceBetweenItems: 'compact',
    rateFont: 'default',
    mrpFont: 'default',
    discountFont: 'default',
    taxFont: 'default',
    amountFont: 'default',
    columns: [
      { id: 'sno', name: 'S.No', label: 'S.No', enabled: true, isFixed: true, fixedPosition: 'first', order: 0 },
      { id: 'item', name: 'Item', label: 'Item', enabled: true, isFixed: true, order: 1 },
      { id: 'qty', name: 'Qty', label: 'Qty', enabled: true, isFixed: true, order: 2 },
      { id: 'mrp', name: 'MRP', label: 'MRP', enabled: true, order: 3 },
      { id: 'rate', name: 'Rate', label: 'Rate', enabled: true, order: 4 },
      { id: 'hsn', name: 'HSN', label: 'HSN', enabled: false, order: 5 },
      { id: 'unit', name: 'Unit', label: 'Unit (separate from Qty)', enabled: false, order: 6 },
      { id: 'discount', name: 'Discount', label: 'Discount', enabled: false, order: 7 },
      { id: 'tax', name: 'Tax', label: 'Tax', enabled: false, order: 8 },
      { id: 'amount', name: 'Amount', label: 'Amount', enabled: true, isFixed: true, fixedPosition: 'last', order: 9 }
    ]
  },
  totals: {
    showTotalItems: true,
    showTotalQty: true,
    showItemDiscount: true,
    showRoundOff: true,
    showSavingsBadge: true,
    showAmountInWords: true,
    showTaxBreakdown: true,  // ✅ FIX: Added — controls CGST/SGST breakdown display
    showPaymentBreakdown: true,
    showOldBalance: true,
    showTotalDue: true
  },
  footer: {
    showUpiQr: false,
    upiId: 'merchant@upi',
    upiPayeeName: 'SmartPOS Store',
    // ✅ FIX: Separate show/hide toggles — text presence alone no longer forces display
    showThankYou: true,
    thankYouMessage: 'Thank you for your purchase!',
    showTerms: true,
    termsAndConditions: 'Goods once sold cannot be returned without receipt.',
    showCustomFooter: true,
    customFooterText: 'Software by www.smartpos.in',
    showPoweredBy: true,
    poweredByText: 'Powered by SmartPOS'
  },
  typography: {
    fontSize: 'normal',
    fontSizePx: 11,
    fontWeight: 'normal',
    fontWeightNum: 400,
    fontStyle: 'standard',
    fontFamily: 'printer',
    narrowImagePrints: false
  }
};

/**
 * Ensures S.No (`sno`) is always the first column (enabled by default for existing templates)
 * while preserving movable column order and keeping Item/Qty fixed ahead of movable columns and Amount last.
 */
export function normalizeItemColumns(columns?: ItemColumnItem[]): ItemColumnItem[] {
  const defaults = DEFAULT_RECEIPT_LAYOUT.items.columns.map(c => ({ ...c }));
  if (!columns || columns.length === 0) return defaults;

  const sorted = [...columns].map(c => ({ ...c })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const byId = new Map<string, ItemColumnItem>();
  for (const col of sorted) {
    if (col?.id) byId.set(col.id, col);
  }

  const snoCol: ItemColumnItem = byId.has('sno')
    ? { ...byId.get('sno')!, name: 'S.No', label: byId.get('sno')!.label || 'S.No', isFixed: true, fixedPosition: 'first', order: 0 }
    : { id: 'sno', name: 'S.No', label: 'S.No', enabled: true, isFixed: true, fixedPosition: 'first', order: 0 };

  const itemRaw = byId.get('item') || defaults.find(c => c.id === 'item')!;
  const itemCol: ItemColumnItem = { ...itemRaw, enabled: true, isFixed: true, fixedPosition: undefined, order: 1 };

  const qtyRaw = byId.get('qty') || defaults.find(c => c.id === 'qty')!;
  const qtyCol: ItemColumnItem = { ...qtyRaw, enabled: true, isFixed: true, fixedPosition: undefined, order: 2 };

  const amountRaw = byId.get('amount') || defaults.find(c => c.id === 'amount')!;
  const amountCol: ItemColumnItem = { ...amountRaw, enabled: true, isFixed: true, fixedPosition: 'last', order: 99 };

  const middle = sorted.filter(c => c.id !== 'sno' && c.id !== 'item' && c.id !== 'qty' && c.id !== 'amount');
  for (const def of defaults) {
    if (def.id !== 'sno' && def.id !== 'item' && def.id !== 'qty' && def.id !== 'amount' && !byId.has(def.id)) {
      middle.push({ ...def });
    }
  }

  const merged = [snoCol, itemCol, qtyCol, ...middle, amountCol];
  merged.forEach((c, idx) => { c.order = idx; });
  return merged;
}
