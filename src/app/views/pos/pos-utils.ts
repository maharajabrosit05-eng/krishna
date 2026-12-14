

import { CartItem } from './models/cart-item.model';

// ── PaymentSplits interface ───────────────────────────────────────────────────
export interface PaymentSplits {
  cash: number;
  credit: number;
  card: number;
  gpay: number;
  swiggy: number;
  zomato: number;
  netBanking: number;
}


// GROUP 1 — Cart Math


/**
 * Sum of (Selling_Price × qty) for every item in the cart.
 * No tax, no discount applied.
 */
export function calcSubTotal(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.Selling_Price * item.qty, 0);
}

// ═══════════════════════════════════════════════════════════════════════════════
// PERMANENT GST RESOLUTION SYSTEM
// ═══════════════════════════════════════════════════════════════════════════════
//
// DESIGN CONTRACT (read before touching this code):
//
//  resolveItemGstRate() returns:
//    - number  → rate successfully resolved from DB master data (USE for calc)
//    - null    → GST rate NOT found → HARD ERROR — do NOT calculate tax silently
//
//  calcGstAmount() behaviour when an item has null GST:
//    - Skips that item's tax (adds 0) so the UI total is visibly wrong
//    - Cart will show a red "GST ERR" badge on that item
//    - All checkout buttons are blocked until the error is fixed
//
//  WHY this design?
//    Silent fallback (defaultSlab = 5%) caused undetectable wrong billing.
//    "Wrong tax that looks right" is far more dangerous than a visible error.
//
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Internal: case-insensitive property reader — tries each key name, then
 * retries with a lowercase key comparison across all object keys.
 */
function _getProp(obj: any, ...keys: string[]): any {
  if (!obj) return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') return obj[k];
    const lk = k.toLowerCase();
    for (const objKey of Object.keys(obj)) {
      if (
        objKey.toLowerCase() === lk &&
        obj[objKey] !== undefined &&
        obj[objKey] !== null &&
        String(obj[objKey]).trim() !== ''
      ) {
        return obj[objKey];
      }
    }
  }
  return undefined;
}

/**
 * Internal: parse a numeric GST rate from various formats:
 *   number  5, 12, 18
 *   string  "5", "12%", "GST 18%", "18.5%"
 * Returns NaN if unparseable.
 */
function _parseRate(val: any): number {
  if (val === undefined || val === null || val === '') return NaN;
  const asNum = Number(val);
  if (!isNaN(asNum)) return asNum;                          // already numeric
  const m = String(val).match(/\d+(\.\d+)?/);              // extract first number from "7%" etc.
  return m ? parseFloat(m[0]) : NaN;
}

/**
 * PERMANENT GST RESOLVER — v3
 *
 * Returns:
 *   number  > 0  → Resolved correctly from product or master data
 *   0            → Non-taxable item (Is_Taxable = 'N') — no GST
 *  -1            → Product has NO GST_Code assigned in DB → use defaultSlab (show yellow badge)
 *   null         → Product HAS a GST_Code but it's NOT in gstMasterList → HARD ERROR (show red badge)
 *
 * Resolution order:
 *  0. Is_Taxable = 'N' → return 0 immediately
 *  1. GST_Percentage already on item (number) — fastest path
 *  2. Gst_Name / GST_Name on the item — parse "7%" → 7
 *  3. gstMasterList lookup by GST_Code → GST_Name → parse
 *  4. gstMasterList lookup by HSN_Code → GST_Name → parse
 *  5. GST_Code exists but NOT found → null (hard error)
 *  6. GST_Code is empty (never assigned) → -1 (use defaultSlab)
 */
export function resolveItemGstRate(
  item: any,
  gstMasterList: any[] = []
): number | null {
  if (!item) return null;

  // ── PATH 1: numeric GST_Percentage already on the item ────────────────────
  const directNum = _getProp(item, 'GST_Percentage', 'Tax_Percentage', 'Tax_Rate', 'tax_percentage', 'gst_percentage');
  if (directNum !== undefined && directNum !== null && directNum !== '') {
    const p = _parseRate(directNum);
    // -1 = previously set as 'use default' sentinel — propagate it
    if (p === -1) return -1;
    if (!isNaN(p) && p >= 0) return p;  // 0% or positive GST is valid
  }

  // ── PATH 2: Gst_Name / GST_Name string on the item ("5%", "8%", "12%") ───
  const nameVal = _getProp(item, 'Gst_Name', 'GST_Name');
  if (nameVal !== undefined && nameVal !== null && nameVal !== '') {
    const p = _parseRate(nameVal);
    if (!isNaN(p) && p > 0) return p;
  }

  // ── PATH 3 & 4: lookup in gstMasterList ───────────────────────────────────
  const itemGstCode = String(_getProp(item, 'GST_Code', 'Gst_Code', 'gst_code') || '').trim();
  const itemHsnCode = String(_getProp(item, 'HSN_Code', 'Hsn_Code', 'hsn_code') || '').trim();

  if (Array.isArray(gstMasterList) && gstMasterList.length > 0 && (itemGstCode || itemHsnCode)) {
    const master = gstMasterList.find((g: any) => {
      const gCode = String(_getProp(g, 'GST_Code', 'Gst_Code', 'gst_code') || '').trim();
      const hCode = String(_getProp(g, 'Hsn_Code', 'HSN_Code', 'hsn_code') || '').trim();
      if (itemGstCode && gCode && itemGstCode.toLowerCase() === gCode.toLowerCase()) return true;
      if (itemHsnCode && hCode && itemHsnCode.toLowerCase() === hCode.toLowerCase()) return true;
      return false;
    });

    if (master) {
      const masterName = String(_getProp(master, 'GST_Name', 'Gst_Name', 'gst_name') || '').trim();
      const p1 = _parseRate(masterName);
      if (!isNaN(p1) && p1 >= 0) return p1;  // 0% or positive is valid

      const masterNum = _getProp(master, 'GST_Percentage', 'Tax_Percentage', 'Rate');
      const p2 = _parseRate(masterNum);
      if (!isNaN(p2) && p2 >= 0) return p2;
    }

    // ── PATH 5: GST_Code WAS provided but not found in master → HARD ERROR ──
    if (itemGstCode || itemHsnCode) {
      console.warn(
        `[GST HARD ERROR] Product "${item.Product_Name}" has GST_Code="${itemGstCode}" ` +
        `but it is NOT in gstMasterList (${gstMasterList.length} entries). Fix HSN-GST Master.`
      );
      return null;
    }
  }

  // ── PATH 6: Non-taxable items with no GST assigned → return 0 ─────────────
  const taxable = String(_getProp(item, 'Is_Taxable', 'is_taxable') || 'Y').trim().toUpperCase();
  if (taxable === 'N' || taxable === 'NO' || taxable === '0' || taxable === 'FALSE') return 0;

  // ── PATH 7: No GST_Code assigned in Product Master at all ─────────────────
  // Return -1 = "use app defaultSlab" — visible badge, uses default slab if registered.
  return -1;
}


/**
 * Returns list of cart items that have a HARD GST error (null).
 * -1 (no GST assigned, using default) does NOT count as an error here.
 */
export function getGstErrorItems(
  cart: CartItem[],
  gstMasterList: any[] = []
): CartItem[] {
  return cart.filter(item => {
    const rate = resolveItemGstRate(item, gstMasterList);
    return rate === null;
  });
}

/**
 * Returns true if ANY taxable cart item has a HARD GST error (null).
 * Use this to gate checkout buttons.
 */
export function hasGstError(
  cart: CartItem[],
  gstMasterList: any[] = []
): boolean {
  return getGstErrorItems(cart, gstMasterList).length > 0;
}

/**
 * Total GST amount for all cart items.
 * Each product with a GST rate (e.g., 5%, 8%, 12%, 18%) calculates accurately.
 */
export function calcGstAmount(
  cart: CartItem[],
  defaultSlab: number = 5,
  isInclusive: boolean = false,
  isGstRegistered: boolean = true,
  gstMasterList: any[] = []
): number {
  if (!cart || cart.length === 0) return 0;
  return cart.reduce((sum, item) => {
    let rate = resolveItemGstRate(item, gstMasterList);
    if (rate === null || rate === 0) return sum;   // 0% or hard error contributes 0 GST
    if (rate === -1) {
      if (!isGstRegistered) return sum;
      rate = defaultSlab;
    }
    const disc = Number(item.discAmount) || 0;
    const itemTotal = Math.max(0, ((Number(item.Selling_Price) || 0) * (Number(item.qty) || 0)) - disc);
    if (isInclusive) {
      const base = itemTotal / (1 + (rate / 100));
      return sum + (itemTotal - base);
    } else {
      return sum + (itemTotal * (rate / 100));
    }
  }, 0);
}

/**
 * Total pre-tax value for only taxable items.
 */
export function calcTaxableAmount(
  cart: CartItem[],
  defaultSlab: number = 5,
  isInclusive: boolean = false,
  isGstRegistered: boolean = true,
  gstMasterList: any[] = []
): number {
  if (!cart || cart.length === 0) return 0;
  return cart.reduce((sum, item) => {
    let rate = resolveItemGstRate(item, gstMasterList);
    if (rate === null || rate === 0) return sum;
    if (rate === -1) {
      if (!isGstRegistered) return sum;
      rate = defaultSlab;
    }
    const disc = Number(item.discAmount) || 0;
    const itemTotal = Math.max(0, ((Number(item.Selling_Price) || 0) * (Number(item.qty) || 0)) - disc);
    if (isInclusive) {
      return sum + (itemTotal / (1 + (rate / 100)));
    } else {
      return sum + itemTotal;
    }
  }, 0);
}

/**
 * Total number of quantity units across all cart items.
 */
export function calcTotalItems(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.qty, 0);
}


// GROUP 2 — Total Computations


/**
 * Raw total before rounding: subTotal + (isInclusive ? 0 : gstAmount) + serviceChargeAmount - discountAmount.
 * Minimum 0.
 */
export function calcRawTotal(
  subTotal: number,
  gstAmount: number,
  discountAmount: number,
  serviceChargeAmount: number = 0,
  isInclusive: boolean = false
): number {
  const base = isInclusive ? subTotal : (subTotal + gstAmount);
  return Math.max(0, base + serviceChargeAmount - discountAmount);
}

/**
 * Net total: rawTotal rounded based on selected Round Off Mode.
 */
export function calcNetTotal(rawTotal: number, roundOffMode: string = 'NEAREST'): number {
  if (roundOffMode === 'UP') {
    return Math.ceil(rawTotal);
  } else if (roundOffMode === 'DOWN') {
    return Math.floor(rawTotal);
  } else if (roundOffMode === 'NONE') {
    return Math.round(rawTotal * 100) / 100; // Keep decimal value to 2 decimal places
  }
  return Math.round(rawTotal); // Default is NEAREST
}

/**
 * Round-off difference (netTotal - rawTotal).
 */
export function calcRoundOff(netTotal: number, rawTotal: number, roundOffMode: string = 'NEAREST'): number {
  if (roundOffMode === 'NONE') return 0;
  return parseFloat((netTotal - rawTotal).toFixed(2));
}


// GROUP 3 — Receipt Math


/**
 * Service charge = dynamic % of subTotal (used in thermal receipt print).
 * Defaults to 10% if not specified.
 */
export function calcServiceCharge(subTotal: number, ratePercent: number = 10): number {
  return subTotal * (ratePercent / 100);
}

/**
 * Receipt grand total: subTotal + gstAmount + serviceCharge - discountAmount.
 */
export function calcReceiptGrandTotal(
  subTotal: number,
  gstAmount: number,
  serviceCharge: number,
  discountAmount: number
): number {
  return subTotal + gstAmount + serviceCharge - discountAmount;
}

/**
 * Cash paid: rounds up receiptGrandTotal to the next multiple of 50.
 */
export function calcReceiptCashPaid(receiptGrandTotal: number): number {
  if (receiptGrandTotal <= 0) return 0;
  const nextFifty = Math.ceil(receiptGrandTotal / 50) * 50;
  return nextFifty === receiptGrandTotal ? receiptGrandTotal : nextFifty;
}

/**
 * Change due = cashPaid - receiptGrandTotal (minimum 0).
 */
export function calcReceiptChangeDue(cashPaid: number, receiptGrandTotal: number): number {
  return Math.max(0, cashPaid - receiptGrandTotal);
}


// GROUP 4 — Payment Math


/**
 * Change amount for cash payment modal.
 * Returns 0 if cashGiven is null/undefined or less than grandTotal.
 */
export function calcCashChange(cashGiven: number | null, grandTotal: number): number {
  if (!cashGiven || cashGiven < grandTotal) return 0;
  return parseFloat((cashGiven - grandTotal).toFixed(2));
}

/**
 * Total of all split payment fields.
 */
export function calcSplitTotal(splits: PaymentSplits): number {
  return (
    (splits.cash || 0) +
    (splits.credit || 0) +
    (splits.card || 0) +
    (splits.gpay || 0) +
    (splits.swiggy || 0) +
    (splits.zomato || 0) +
    (splits.netBanking || 0)
  );
}

/**
 * Change due from split payment (0 if total < grandTotal).
 */
export function calcSplitChange(splitTotal: number, grandTotal: number): number {
  if (splitTotal < grandTotal) return 0;
  return parseFloat((splitTotal - grandTotal).toFixed(2));
}


// GROUP 5 — Utility


/**
 * Formats a number as Indian Rupee string.
 * Example: formatCurrency(1234.5) → '₹1234.50'
 */
export function formatCurrency(value: number): string {
  return '₹' + value.toFixed(2);
}

/**
 * Parses Sub_KOT_No from a raw API item.
 * Handles multiple possible field name spellings (Sub_KOT_No, sub_kot_no, etc.)
 * and both numeric and string values. Returns 1 as safe default.
 */
export function parseSubKotNo(item: any): number {
  if (!item) return 1;
  const val = item.Sub_KOT_No !== undefined ? item.Sub_KOT_No :
    (item.sub_kot_no !== undefined ? item.sub_kot_no :
      (item.Sub_Kot_No !== undefined ? item.Sub_Kot_No :
        (item.sub_kot_sequence !== undefined ? item.sub_kot_sequence :
          (item.Sub_Kot_Sequence !== undefined ? item.Sub_Kot_Sequence : 1))));
  if (val === null || val === undefined) return 1;
  if (typeof val === 'number') return val;
  const str = String(val).trim();
  const match = str.match(/\d+/);
  if (match) return parseInt(match[0], 10);
  return 1;
}

/**
 * Get the highest Sub_KOT_No from existing (saved) cart items, + 1.
 * Used to assign the sub-KOT number for new items added to an existing KOT.
 */
export function getNextNewSubKotNo(cart: CartItem[]): number {
  const savedItems = cart.filter(item => item.isExisting);
  if (savedItems.length === 0) return 1;
  const nums = savedItems.map(item => parseSubKotNo(item));
  return Math.max(...nums) + 1;
}

/**
 * Get a sorted, deduplicated list of all Sub_KOT_No values in the cart.
 */
export function getCartSubKotNumbers(cart: CartItem[]): number[] {
  const nums = new Set<number>();
  cart.forEach(item => nums.add(parseSubKotNo(item)));
  return Array.from(nums).sort((a, b) => a - b);
}

/**
 * Get a sorted, deduplicated list of Sub_KOT_No values for a placed order's items.
 */
export function getOrderSubKotNumbers(items: any[]): number[] {
  const nums = new Set<number>();
  (items || []).forEach((item: any) => nums.add(parseSubKotNo(item)));
  return Array.from(nums).sort((a, b) => a - b);
}

/**
 * Filter a placed order's items by Sub_KOT_No.
 */
export function getOrderItemsBySubKot(items: any[], subKot: number): any[] {
  return (items || []).filter((item: any) => parseSubKotNo(item) === subKot);
}
