export interface ProductInwardItemInput {
  Product_Code: string;
  Barcode?: string;
  Product_Name: string;
  Category_Name?: string;
  UOM_Code?: string;
  UOM_Name?: string;
  Decimal_Places?: number;
  HSN_Code?: string;
  HSN_Name?: string;
  Current_Stock: number;
  Qty: number;
  New_Stock: number;
  Unit_Cost: number;
  MRP_Price?: number;
  Tax_Percent: number;
  Tax_Amount: number;
  Total_Amount: number;
  Selling_Price?: number;
  Min_Alert_Qty?: number;
  Remarks?: string;
}

export interface SaveProductInwardRequest {
  Branch_Code: string;
  Supplier_Code?: string;
  Supplier_Name?: string;
  Invoice_No?: string;
  Invoice_Date?: string;
  Inward_Type: string; // 'PURCHASE' or 'OPENING'
  Remarks?: string;
  Created_By?: string;
  Items: {
    Product_Code: string;
    Product_Name: string;
    Qty: number;
    Unit_Cost: number;
    Tax_Percent: number;
    Tax_Amount: number;
    Total_Amount: number;
    Selling_Price?: number;
    Min_Alert_Qty?: number;
  }[];
}

export interface ProductInwardMainModel {
  Inward_Id: number;
  Inward_No: string;
  Branch_Code: string;
  Supplier_Code?: string;
  Supplier_Name?: string;
  Invoice_No?: string;
  Invoice_Date: string;
  Total_Items: number;
  Sub_Total: number;
  Tax_Amount: number;
  Net_Amount: number;
  Inward_Type: string;
  Remarks?: string;
  Created_By?: string;
  Created_On?: string;
  Details?: any[];
}

export interface ProductStockSummaryModel {
  Stock_Id?: number;
  Branch_Code: string;
  Product_Code: string;
  Product_Name: string;
  Category_Name?: string;
  UOM_Code?: string;
  Current_Stock: number;
  Min_Alert_Qty: number;
  Last_Cost: number;
  Last_Inward_Date?: string;
  Last_Updated?: string;
  Stock_Status: string;
}
