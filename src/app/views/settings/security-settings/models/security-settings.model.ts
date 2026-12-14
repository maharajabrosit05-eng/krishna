export class SecuritySettingsModel {
  // C1 - User Roles & Permissions
  Cashier_Max_Discount_Pct: number = 5;
  Manager_Max_Discount_Pct: number = 20;
  Admin_Full_Access: boolean = true;
  Waiter_View_Only: boolean = true;
  
  // Permissions Matrix
  // Void KOT
  Void_KOT_Cashier: boolean = false;
  Void_KOT_Manager: boolean = true;
  Void_KOT_Admin: boolean = true;
  Void_KOT_Waiter: boolean = false;
  // Cancel Bill
  Cancel_Bill_Cashier: boolean = false;
  Cancel_Bill_Manager: boolean = true;
  Cancel_Bill_Admin: boolean = true;
  Cancel_Bill_Waiter: boolean = false;
  // Access Reports
  Access_Reports_Cashier: boolean = false;
  Access_Reports_Manager: boolean = true;
  Access_Reports_Admin: boolean = true;
  Access_Reports_Waiter: boolean = false;

  // C2 - Session & Security
  Auto_Logout_Minutes: number = 30;
  Require_Manager_PIN: boolean = true;
  Override_Price_Needs_Approval: boolean = true;
  Day_End_Closing_Procedure: boolean = true;
  Require_Reason_For_Cancellation: boolean = true;

  // C3 - Shift Management
  Shift_Morning_Active: boolean = true;
  Shift_Evening_Active: boolean = true;
  Shift_Night_Active: boolean = false;
  Cash_Drawer_Reconciliation: boolean = true;
  Sales_Report_Per_Shift: boolean = true;
  Petty_Cash_Tracking: boolean = true;
}
