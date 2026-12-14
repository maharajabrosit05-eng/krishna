export class OperationsSettingsModel {
  // B1 - Table Management
  Floors_List: string = 'Ground Floor, First Floor';
  Tables_Per_Floor: number = 10;
  Table_Capacity_Chairs: number = 4;
  Allow_Merge_Tables: boolean = true;
  Allow_Transfer_Order: boolean = true;
  Auto_Release_Table_Minutes: number = 30;

  // B2 - Order Management
  Allow_Dine_In: boolean = true;
  Allow_Take_Away: boolean = true;
  Allow_Delivery: boolean = true;
  Default_Order_Type: string = 'Dine In';
  KOT_Mandatory: boolean = true;
  Allow_Modification_After_KOT: boolean = false;
  Require_Guest_Count: boolean = false;
  Allow_Open_Items: boolean = true;
  Cancel_KOT_Requires_Approval: boolean = true;
  Held_Orders_Expire_Hours: number = 24;

  // B3 - Discount & Offers
  Max_Discount_Pct: number = 100;
  Discount_Approval_Limit_Pct: number = 20;
  Allow_Pct_Discount: boolean = true;
  Allow_Flat_Discount: boolean = true;
  Allow_Complimentary_Discount: boolean = true;
  Complimentary_Reason_Required: boolean = true;
  Discount_Visible_On_Receipt: boolean = true;
}
