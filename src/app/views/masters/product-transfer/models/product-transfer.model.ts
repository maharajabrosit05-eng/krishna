export interface ProductTransferRow {
  sno?: number;
  Product_Id?: string | number;
  Product_Code: string;
  Product_Name: string;
  Short_Name?: string;
  Barcode?: string;
  Category_Code?: string;
  Category_Name?: string;
  Selling_Price?: number | string;
  Display_Order?: number | string;
  Is_Active?: string;
  Mapped_Branches?: string; // Comma separated branch codes e.g. "B00001,B00002"
  
  // Dynamic UI state
  assignedBranchMap: { [branchCode: string]: boolean };
  isAllBranches: boolean;
  isModified?: boolean;
}

export interface BranchColumn {
  Branch_Code: string;
  Branch_Name?: string;
  Restaurant_Name?: string;
}

export interface BulkBranchMappingPayload {
  Mappings: {
    Product_Code: string;
    Branch_Codes: string;
  }[];
  Updated_By?: string;
}
