export interface CustomerModel {
  sno?: number;
  Customer_Id?: string;
  Customer_Code?: string;
  Customer_Name?: string;
  Phone_No?: string;
  Email?: string;
  Website?: string;
  Is_B2B?: string; // 'Y' | 'N'

  // GST Details
  GST_State?: string;
  GST_Type?: string;
  GSTIN_No?: string;
  PAN_No?: string;
  CIN_No?: string;

  // Payment Details
  Opening_Balance_To_Pay?: number;
  Opening_Balance_To_Collect?: number;
  Payment_Term_Days?: number;
  Credit_Limit?: number;
  Currency?: string;
  Bank_Name?: string;
  Preferred_Payment_Mode?: string;
  Account_Number?: string;
  IFSC_Code?: string;

  // Billing Address
  Address?: string; // Main / Billing Address
  Billing_Address?: string;
  Billing_Area?: string;
  Billing_Country?: string;
  Billing_State?: string;
  Billing_City?: string;
  Billing_Pincode?: string;
  Billing_Phone?: string;

  // Delivery Address
  Delivery_Address?: string;
  Delivery_Area?: string;
  Delivery_Country?: string;
  Delivery_State?: string;
  Delivery_City?: string;
  Delivery_Pincode?: string;
  Delivery_Phone?: string;
  Is_Same_As_Billing?: string; // 'Y' | 'N'

  // Contact Details
  Contact_Person_Name?: string;
  Contact_Phone?: string;
  Contact_Designation?: string;
  Contact_Department?: string;
  Contact_Landline?: string;
  Contact_Email?: string;
  Remarks?: string;

  // CRM & Geo-Delivery
  DOB?: string;
  FSSAI_No?: string;
  Google_Map_URL?: string;
  Latitude?: string;
  Longitude?: string;

  // Status & Audit
  Is_Active?: string; // 'A' | 'D'
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}
