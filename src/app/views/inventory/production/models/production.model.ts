export interface KitchenProductionSaveRequest {
  Branch_Code: string;
  Product_Code: string;
  Produced_Qty: number;
  Remarks?: string;
  Created_By?: string;
}

export interface KitchenProductionResponse {
  Production_No: string;
  Product_Code: string;
  Product_Name: string;
  Produced_Qty: number;
  Total_Batch_Cost: number;
  Message: string;
}
