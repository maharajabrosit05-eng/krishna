export interface ProductFieldDefinition {
  key: string;
  label: string;
  required: boolean;
  synonyms: string[];
  example: string;
  description: string;
  type?: 'string' | 'number';
}

export type ColumnMapping = { [fieldKey: string]: number | null };

export interface ParsedExcelGrid {
  headers: string[];
  rows: any[][];
  fingerprint: string;
  fileName: string;
  totalRows: number;
}

export interface DuplicateCriterionOption {
  key: string;          // 'Product_Name' | 'Selling_Price' | 'MRP_Price' | 'Barcode' | 'UOM_Code' | 'Category_Code' | 'HSN_Code' | 'GST_Code'
  fieldKey: string;     // key in ProductFieldDefinition
  label: string;        // Human label
  description: string;  // Explanatory note
  checked: boolean;     // Whether used in composite key check
}

export interface DuplicateMatchInfo {
  rowNum: number;
  productName: string;
  sellingPrice: number;
  mrpPrice?: number;
  barcode?: string;
  uomName?: string;
  categoryName?: string;
  matchedProductCode: string;
  matchedProductName: string;
  matchedSellingPrice?: number;
  matchedUom?: string;
  matchedBarcode?: string;
  matchedReasons: string[];
  source: 'EXISTING_DB' | 'INTRA_FILE';
}

export type DuplicateHandlingAction = 'SKIP' | 'UPDATE' | 'IMPORT_ALL';

export interface ParsedProductItem {
  rowNum: number;
  isValid: boolean;
  isDuplicate?: boolean;
  duplicateMatch?: DuplicateMatchInfo;
  errors: string[];
  product: {
    Product_Name: string;
    Short_Name?: string;
    Barcode?: string | null;
    Category_Code?: string | null;
    Category_Name?: string | null;
    UOM_Code?: string | null;
    UOM_Name?: string | null;
    Selling_Price: number;
    MRP_Price?: number;
    Cost_Price?: number;
    Takeaway_Price?: number;
    Zomato_Price?: number;
    Swiggy_Price?: number;
    HSN_Code?: string | null;
    GST_Code?: string | null;
    GST_Name?: string | null;
    Kitchen_Name?: string | null;
    Kitchen_Code?: string | null;
    Variant_Name?: string | null;
    Variant_Code?: string | null;
    Is_Taxable?: string;
    Tax_Inclusive?: string;
    Is_Stock_Item?: string;
    Is_Available?: string;
    Is_Active?: string;
    Branch_Codes?: string;
    [key: string]: any;
  };
}

export interface BulkImportProgress {
  total: number;
  completed: number;
  success: number;
  updated?: number;
  skipped?: number;
  failed: number;
  percentage: number;
  isProcessing: boolean;
  isFinished: boolean;
}
