export interface SupplierModel {
  Supplier_Id?: number;
  Supplier_Code?: string;

  // General Details
  Account_Name?: string;
  Company_Short_Name?: string;
  Contact_Person?: string;
  Contact_Phone?: string;
  Designation?: string;
  Mobile_No?: string;
  Email_Id?: string;
  Website?: string;

  // Address Details
  Address?: string;
  City?: string;
  Pin_Code?: string;
  State_Name?: string;
  State_Code?: string;

  // Statutory Details
  GST_No?: string;
  PAN_No?: string;
  CIN_No?: string;
  GST_Treatment?: string;
  FSSAI_No?: string;

  // Banking Details
  Bank_Name?: string;
  Account_Number?: string;
  IFSC_Code?: string;
  Branch_Name?: string;
  Account_Holder_Name?: string;

  // Financial & Credit Balances
  Opening_Balance_To_Pay?: number;
  Opening_Balance_To_Collect?: number;
  Payment_Term_Days?: number;
  Credit_Limit?: number;
  Preferred_Payment_Mode?: string;

  // Secondary / Dispatch Warehouse Address
  Dispatch_Address?: string;
  Dispatch_City?: string;
  Dispatch_State?: string;
  Dispatch_Pincode?: string;
  Is_Same_As_Billing?: string;

  // Status & Audit
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;

  // Fallback compatibility aliases
  Supplier_Name?: string;
  Phone?: string;
  Email?: string;
  GSTIN?: string;
  State?: string;
}

export interface StateItemModel {
  State_Code: string;
  State_Name: string;
}
