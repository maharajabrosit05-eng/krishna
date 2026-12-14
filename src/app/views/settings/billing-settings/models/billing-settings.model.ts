export class BillingSettingsModel {
  // Section 0: Business Operating Mode (Outlet Profile)
  Business_Type: string = 'RESTAURANT'; // 'RESTAURANT' | 'BAKERY_COUNTER'
  Enable_Table_Management: boolean = false;
  Show_Product_Images: boolean = false;
  Show_Product_Images_Classic: boolean = false;
  Enable_Modern_POS: boolean = true;
  Enable_Classic_POS: boolean = true;
  Enable_Grams_Popup: boolean = false;
  Enable_Billing_Sound: boolean = true;
  Enable_Low_Stock_Badge: boolean = false;

  // Section 1: GST / Tax Settings
  GST_Registered: boolean = false;
  GSTIN_Number: string = '';
  GST_Inclusive: boolean = false;
  Enable_Service_Charge: boolean = false;
  Service_Charge_Type: 'PCT' | 'FIXED' = 'PCT';
  Service_Charge_Value: number = 0;
  Service_Charge_Pct: number = 0; // backward compatibility fallback
  Enable_Delivery_Charge: boolean = false;
  Delivery_Charge_Type: 'PCT' | 'FIXED' = 'FIXED';
  Delivery_Charge_Value: number = 0;
  Allow_Manager_Override_Charge: boolean = true;
  Allow_Cashier_Override_Charge: boolean = false;
  Allow_Waiter_Override_Charge: boolean = false;
  Default_GST_Slab: number = 5;
  Per_Category_GST_Override: boolean = false;

  // Section 2: Service Charge & Rounding
  Round_Off_Mode: string = 'NEAREST';
  Min_Order_Value: number = 0;
  Auto_Discount_After_Amount: number = 0;
  Auto_Discount_Pct: number = 0;
  Max_Discount_Pct: number = 100;
}

