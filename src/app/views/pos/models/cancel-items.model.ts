/**
 * Enterprise Partial-Quantity & Batch Item Cancellation Models
 * Supports:
 *  - Sub-KOT / Reorder grouped view matching Table Details structure
 *  - Split-Bill Billed_Qty guard (only Remaining_Qty = Ordered_Qty - Billed_Qty is cancellable)
 *  - Quick 1-tap Void Reason codes + custom note
 *  - Atomic batch submission + per-kitchen consolidated Cancel KOT receipt
 */

export interface CancelSourceItem {
  KOT_Detail_Id: number;
  KOT_Id: number;
  Product_Code: string;
  Product_Name: string;
  Variant_Name?: string;
  Kitchen_Code?: string;
  Sub_KOT_No: string;
  Sub_KOT_Sequence: number;
  Ordered_Qty: number;
  Billed_Qty: number;
  Remaining_Qty: number;
  Rate: number;
  Cooking_Notes?: string;
  Cancel_Qty: number;
}

export interface CancelSubKotGroup {
  subKotSeq: number;
  subKotNo: string;
  isOriginal: boolean;
  items: CancelSourceItem[];
}

export const CANCEL_REASON_PRESETS: readonly string[] = [
  'Guest Changed Mind',
  'Wrong Punch',
  'Out of Stock',
  'Late Service'
];
