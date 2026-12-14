export interface CartItem {
  Product_Code: string;
  Product_Name: string;
  Short_Name: string;
  Barcode?: string;
  Category_Name: string;
  Category_Code: string;       // KOT API: Items[].Category_Code
  Variant_Name: string;
  Variant_Code: string;        // KOT API: Items[].Variant_Code
  Kitchen_Code: string;        // KOT API: Items[].Kitchen_Code
  UOM_Name: string;
  UOM_Code?: string;
  Decimal_Places?: number;
  Selling_Price: number;
  MRP_Price: number;
  Is_Taxable: string;
  Gst_Name: string;
  /**
   * PERMANENT GST RESOLUTION CONTRACT:
   * - number   → resolved correctly from GST master (use for calculations)
   * - null     → GST rate could NOT be resolved from master data → HARD BLOCK
   *              (show red ERR badge on item, block checkout until fixed)
   * - NEVER use a default/fallback number when rate is unknown.
   *   Silent wrong tax is worse than a visible error.
   */
  GST_Percentage: number | null;
  GST_Code?: string;
  HSN_Code?: string;
  qty: number;
  note: string;
  showNoteInput: boolean;
  discPercent?: number;
  discAmount?: number;
  discAmountDisplay?: string; // transient display string while user is actively typing discount in Classic table
  discNote?: string;
  isExisting?: boolean; // locks item if already saved to KOT
  Sub_KOT_No?: number; // part number
  KOT_Id?: number;
  KOT_No?: string;
  KOT_Detail_Id?: number; // needed for cancelKOTItem (void individual item from existing KOT)
  Image_Url?: string;
  _imgFailed?: boolean;
  Is_Open_Price?: string;
}
