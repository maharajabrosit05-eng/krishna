export interface WastageItemInput {
  Item_Code: string;
  Item_Name?: string;
  UOM_Name?: string;
  Qty: number;
  Unit_Cost?: number;
  Notes?: string;
  Line_Cost?: number;
}

export interface WastageSaveRequest {
  Branch_Code: string;
  Reason: string;
  Notes?: string;
  Created_By?: string;
  Items: WastageItemInput[];
}
