export interface StockLedgerItem {
  Ledger_Id: number;
  Branch_Code: string;
  Item_Code: string;
  Item_Name: string;
  UOM_Name: string;
  Transaction_Date: string;
  Transaction_Type: string;
  Ref_No: string;
  Qty_In: number;
  Qty_Out: number;
  Balance_Qty: number;
  Unit_Cost: number;
  Total_Amount: number;
  Remarks?: string;
  Created_By?: string;
}
