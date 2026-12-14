export interface BarcodeProductRow {
  Product_Code:          string;
  Product_Name:          string;
  Category_Code:         string;
  Category_Name?:        string;
  Product_Group_Code?:   string;
  Product_Group_Name?:   string;
  Selling_Price?:        number;
  Is_Active?:            string;

  // Base saved values from DB
  Base_Short_Name:       string;
  Base_Barcode:          string;

  // Working / Editable fields
  Short_Name:            string;
  Barcode:               string;

  // UI tracking fields
  _isSelected:           boolean;
  _isDirty:              boolean;
  _isShortNameDirty:     boolean;
  _isBarcodeDirty:       boolean;
  _barcodeDuplicateWith?:   string;
  _shortNameDuplicateWith?: string;
}

export interface BulkBarcodeUpdateItem {
  Product_Code: string;
  Short_Name:   string;
  Barcode:      string;
}

export interface BulkBarcodeUpdateRequest {
  Items:      BulkBarcodeUpdateItem[];
  UpdatedBy:  string;
}
