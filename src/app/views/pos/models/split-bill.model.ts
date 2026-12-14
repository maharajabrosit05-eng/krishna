/**
 * Enterprise Seat-First Split Bill Draft & Sequential Billing Queue Models
 * Supports:
 *  - Zero-Sum Bipartite Allocation Matrix (Item -> Seat Bucket)
 *  - Auto-grouped Remaining Seat Bucket (e.g. S3, S4 remaining after S1 & S2 allocated)
 *  - Sequential Billing Queue (Check 1 -> Print & Auto-Advance -> Check 2 -> Check 3)
 *  - LocalStorage Write-Ahead Crash Recovery keyed by KOT_Id
 */

export interface SplitSourceItem {
  KOT_Detail_Id: number;
  KOT_Id: number;
  Product_Code: string;
  Product_Name: string;
  Category_Code?: string;
  Variant_Code?: string;
  Variant_Name?: string;
  Kitchen_Code?: string;
  Ordered_Qty: number;
  Billed_Qty: number;
  Remaining_Qty: number;
  Rate: number;
  Remaining_Amount: number;
  Cooking_Notes?: string;
}

export interface SplitSeatBucket {
  /** Unique bucket key, e.g. 'S1', 'S2', or 'SPLIT_1' */
  id: string;
  /** Display label, e.g. 'S1' or 'Split 1' */
  label: string;
  /** Physical chair tokens belonging to this bucket, e.g. ['S1'] or ['A2:S1'] */
  seatLabels: string[];
  /** True when user explicitly started splitting into this seat/group */
  isActiveSplit: boolean;
  /** Quantity allocated per KOT_Detail_Id in this bucket */
  allocations: { [kotDetailId: number]: number };
}

export interface SplitCheckLineItem {
  KOT_Detail_Id: number;
  Product_Code: string;
  Product_Name: string;
  Category_Code?: string;
  Variant_Code?: string;
  Variant_Name?: string;
  Kitchen_Code?: string;
  Qty: number;
  Rate: number;
  Amount: number;
}

export interface SplitCheckQueueItem {
  checkIndex: number;
  label: string;
  seatLabels: string[];
  guestCount: number;
  idempotencyKey: string;
  isRemainderBucket: boolean;
  items: SplitCheckLineItem[];
}

export interface SplitPersistedQueueState {
  kotId: number;
  kotNo: string;
  tableCode: string;
  tableName: string;
  subBillGroup: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  orderType: string;
  totalChecksInitial: number;
  completedChecksCount: number;
  checks: SplitCheckQueueItem[];
}
