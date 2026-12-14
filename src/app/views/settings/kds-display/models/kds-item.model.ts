export interface KdsOrderItem {
  ProductName: string;
  Qty: number;
  KitchenCode: string;
  KitchenName: string;
  Note?: string;
  Status: string; // 'Pending', 'Preparing', 'Ready', 'Completed'
}

export interface KdsOrder {
  KOTNo: string;
  TableName: string;
  OrderType: string;
  CustomerName: string;
  CreatedOn: string | Date;
  Items: KdsOrderItem[];
}
