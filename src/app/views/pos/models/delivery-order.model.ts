export type DeliveryFulfillmentMode = 'DELIVERY' | 'PICKUP';
export type DeliveryOrderStatus = 'WAITING' | 'KOT' | 'DISPATCHED' | 'BILLED' | 'CANCELLED';

export interface DeliveryOrderItem {
  Detail_Id?: number;
  Delivery_Id?: number;
  Product_Code: string;
  Product_Name: string;
  Category_Code?: string;
  Variant_Code?: string;
  Variant_Name?: string;
  Kitchen_Code?: string;
  Cooking_Notes?: string;
  Qty: number;
  Rate: number;
  Amount: number;
}

export interface DeliveryOrderSummary {
  Delivery_Id: number;
  Delivery_No: string;
  Branch_Code: string;
  Fulfillment_Mode: DeliveryFulfillmentMode;
  Customer_Code?: string;
  Customer_Name: string;
  Mobile_No: string;
  Delivery_Address?: string;
  Remarks?: string;
  Total_Qty: number;
  Sub_Total: number;
  Delivery_Charge: number;
  Tax_Amount: number;
  Net_Amount: number;
  Order_Status: DeliveryOrderStatus;
  KOT_Id?: number | null;
  KOT_No?: string | null;
  Bill_Id?: number | null;
  Bill_No?: string | null;
  Delivery_Boy_Name?: string | null;
  Delivery_Boy_Phone?: string | null;
  PreBill_Printed_On?: string | null;
  PreBill_Count: number;
  Created_By?: string;
  Created_On?: string;
  Updated_On?: string;
}

export interface SaveWaitingDeliveryRequest {
  Branch_Code: string;
  Fulfillment_Mode: DeliveryFulfillmentMode;
  Customer_Code?: string;
  Customer_Name: string;
  Mobile_No: string;
  Delivery_Address?: string;
  Remarks?: string;
  Delivery_Charge: number;
  Tax_Amount: number;
  Net_Amount: number;
  Till_Code?: string;
  Shift_Id?: number | null;
  Shift_Code?: string;
  Created_By?: string;
  Items: DeliveryOrderItem[];
}

export interface DeliverySendToKotRequest {
  Delivery_Id: number;
  Created_By?: string;
}

export interface DeliveryDispatchPreBillRequest {
  Delivery_Id: number;
  Delivery_Boy_Name?: string;
  Delivery_Boy_Phone?: string;
  Updated_By?: string;
}

export interface DeliveryCancelWaitingRequest {
  Delivery_Id: number;
  Reason?: string;
  Updated_By?: string;
}

export interface DeliveryMarkBilledRequest {
  Delivery_Id: number;
  Bill_Id?: number | null;
  Bill_No?: string | null;
  KOT_Id?: number | null;
  KOT_No?: string | null;
  Updated_By?: string;
}
