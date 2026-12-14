export interface LowStockAlertItem {
  Item_Code: string;
  Item_Name: string;
  Category_Name: string;
  UOM_Name: string;
  Current_Stock: number;
  Min_Stock_Alert: number;
  Shortage_Qty: number;
  Cost_Price: number;
  Reorder_Estimated_Cost: number;
  Alert_Level: string;
}
