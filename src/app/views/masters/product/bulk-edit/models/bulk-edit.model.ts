import { ProductRow } from '../../models/product.model';

export interface BulkEditBatchForm {
  categoryCode: string; // '' means '— keep —'
  uomCode: string;      // '' means '— keep —'
  gstCode: string;      // '' means '— keep —'
  status: string;       // '' means '— keep —', 'A', 'D'
  salePricePct: number | null; // e.g. 10 or -5
  mrpPct: number | null;       // e.g. 10 or -5
  costPricePct: number | null;
}

export interface BulkEditFilters {
  searchQuery: string;
  categoryCode: string;
  uomCode: string;
  gstCode: string;
  status: string; // 'ALL' | 'ACTIVE' | 'INACTIVE'
  salePriceMin: number | null;
  salePriceMax: number | null;
  mrpMin: number | null;
  mrpMax: number | null;
  missingBarcode: boolean;
  missingHsn: boolean;
  missingGst: boolean;
}

export interface EditableProductRow {
  sno?: number;
  Product_Id?: string;
  Product_Code?: string;
  Product_Name?: string;
  Short_Name?: string;
  Product_Description?: string | null;
  Barcode?: string | null;
  Category_Code?: string | null;
  Category_Name?: string | null;
  UOM_Code?: string | null;
  UOM_Name?: string | null;
  HSN_Code?: string | null;
  HSN_Name?: string | null;
  GST_Code?: string | null;
  GST_Name?: string | null;
  Variant_Code?: string | null;
  Variant_Name?: string | null;
  Kitchen_Code?: string | null;
  Kitchen_Name?: string | null;
  Selling_Price?: any;
  MRP_Price?: any;
  Cost_Price?: any;
  Takeaway_Price?: any;
  Zomato_Price?: any;
  Swiggy_Price?: any;
  Is_Taxable?: string;
  Tax_Inclusive?: string;
  Is_Stock_Item?: string;
  Is_Open_Price?: string;
  Is_Available?: string;
  Display_Order?: string;
  Is_Active?: string;
  Branch_Codes?: string;
  Mapped_Branches?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
  Image_Url?: string | null;
  Current_Stock?: number;

  // Editor tracking state
  isSelected?: boolean;
  isModified?: boolean;
  isSaving?: boolean;
  originalData?: any;
  [key: string]: any;
}

