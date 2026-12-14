export interface StockAdjustmentSaveRequest {
  Branch_Code: string;
  Item_Code: string;
  Physical_Qty: number;
  Reason: string;
  Created_By?: string;
}
