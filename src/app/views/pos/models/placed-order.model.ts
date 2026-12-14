export interface RecentOrder {
  Order_No: string;
  Customer_Name: string;
  Order_Type: 'Dine In' | 'Take Away' | 'Delivery' | 'Direct Bill';
  Table_Name?: string;
  Time: string;
  Amount: number;
  Token_No: number;
}

export interface PlacedOrderItem {
  Product_Code: string;
  Product_Name: string;
  Variant_Name?: string;
  Kitchen_Code?: string;        // KOT API field — shown in expanded table
  Status?: string;              // KOT item status: ORDERED | COOKING | READY | SERVED
  qty: number;
  Selling_Price: number;
  totalAmount: number;
  Sub_KOT_No?: number | string; // sub-KOT part number
}

export interface PlacedOrder {
  KOT_Id?: number;
  Order_No: string;
  Customer_Code?: string;
  Customer_Name: string;
  Order_Type: 'Dine In' | 'Take Away' | 'Delivery' | 'Direct Bill';
  Table_Code?: string;
  Table_Name?: string;
  Employee_Info: string; // e.g. "E011 / Emp2" (TODO: replace with real employee info once backend endpoint is ready)
  Time: string;
  Amount: number;
  Status: string; // e.g. "SELLING_PRICE" (TODO: replace with real order status once available)
  Items: PlacedOrderItem[];
  isExpanded?: boolean;
  Guest_Count?: number;
}
