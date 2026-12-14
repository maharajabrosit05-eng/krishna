export interface PreOrderItem {
  Product_Code: string;
  Product_Name: string;
  Category_Code?: string;
  Variant_Code?: string;
  Variant_Name?: string;
  UOM: string;
  UOM_Code?: string;
  Decimal_Places?: number;
  Qty: number;
  Rate: number;
  Amount: number;
  Tax_Percentage: number;
  Tax_Amount: number;
  Discount_Amount: number;
  Net_Amount: number;
  Item_Notes?: string;
  Message_Text?: string;
  Customization_Json?: string;
}

export interface PreOrderTenderLine {
  Payment_Mode: string;   // 'CASH', 'UPI', 'CARD', 'SWIGGY', 'ZOMATO', 'AMAZON PAY' etc.
  Amount: number;
  Reference_No?: string;
}

export interface SavePreOrderPayload {
  Branch_Code: string;
  Till_Code?: string;
  Shift_Code?: string;
  Cashier_Code?: string;
  Customer_Name: string;
  Customer_Mobile: string;
  Delivery_Address?: string;
  Delivery_Date: string; // YYYY-MM-DD
  Delivery_Time?: string;
  Delivery_Type: 'PICKUP' | 'HOME_DELIVERY';
  Sub_Total: number;
  Discount_Percentage: number;
  Discount_Amount: number;
  Discount_Note?: string;
  Add_Charge: number;
  Add_Charge_Note?: string;
  Service_Charge: number;
  Service_Charge_Note?: string;
  Delivery_Charge: number;
  Delivery_Charge_Note?: string;
  Tax_Amount: number;
  Round_Off: number;
  Net_Amount: number;
  Advance_Amount: number;
  Advance_Payment_Mode: string;
  Advance_Payment_Ref?: string;
  Adv_Tenders?: PreOrderTenderLine[];
  Remarks?: string;
  Created_By?: string;
  Items: PreOrderItem[];
}

export interface PreOrderListItem {
  PreOrder_Id: number;
  PreOrder_No: string;
  Branch_Code: string;
  Customer_Name: string;
  Customer_Mobile: string;
  Delivery_Address?: string;
  Booking_Date: string;
  Delivery_Date: string;
  Delivery_Time?: string;
  Delivery_Type: string;
  Sub_Total: number;
  Discount_Amount: number;
  Add_Charge: number;
  Delivery_Charge: number;
  Tax_Amount: number;
  Net_Amount: number;
  Advance_Amount: number;
  Advance_Payment_Mode: string;
  Balance_Amount: number;
  Order_Status: 'BOOKED' | 'READY' | 'DELIVERED' | 'CANCELLED';
  Bill_Id?: number;
  Bill_No?: string;
  Created_On: string;
  Delivered_On?: string;
  Display_Badge?: string;
  Item_Count: number;
  Primary_Item_Preview?: string;
}

export interface SettlePreOrderPayload {
  PreOrder_Id: number;
  Balance_Paid_Amount: number;
  Balance_Payment_Mode: string;
  Balance_Payment_Ref?: string;
  Bal_Tenders?: PreOrderTenderLine[];
  Cashier_Code: string;
  Till_Code?: string;
  Shift_Code?: string;
}

export interface UpdatePreOrderStatusPayload {
  PreOrder_Id: number;
  New_Status: 'READY' | 'IN_PROGRESS' | 'BOOKED';
  Updated_By?: string;
}

export interface CancelPreOrderPayload {
  PreOrder_Id: number;
  Cancellation_Reason?: string | null;
  Refund_Amount: number;
  Cancelled_By?: string;
}
