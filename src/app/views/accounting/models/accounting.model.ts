export type AccountNature = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';

export interface ApiResponse<T = any> {
  status: boolean;
  data: T;
  message?: string;
  status_code?: string;
}

export interface AccountGroup {
  Group_Code: string;
  Group_Name: string;
  Primary_Nature: AccountNature | string;
  Parent_Group_Code?: string | null;
  Is_System: boolean;
  Display_Order: number;
  Is_Active: string;
  // UI helpers
  ledgers?: LedgerMaster[];
  totalBalance?: number;
}

export interface LedgerMaster {
  sno?: number;
  Ledger_Id: number;
  Ledger_Code: string;
  Ledger_Name: string;
  Group_Code: string;
  Group_Name: string;
  Primary_Nature: AccountNature | string;
  Branch_Code?: string | null;
  Opening_Balance: number;
  Opening_Type: 'DR' | 'CR';
  Current_Balance: number;
  Current_Type: 'DR' | 'CR';
  Is_System: boolean;
  Linked_Entity_Type?: string | null;
  Linked_Entity_Code?: string | null;
  Credit_Limit: number;
  Is_Active: string;
}

export interface LedgerSaveRequest {
  Ledger_Code: string;
  Ledger_Name: string;
  Group_Code: string;
  Branch_Code?: string | null;
  Opening_Balance: number;
  Opening_Type: string;
  Credit_Limit: number;
  User_Name?: string;
}

export interface TenderMapping {
  sno?: number;
  Tender_Code: string;
  Tender_Name: string;
  Display_Order?: number;
  Is_Active: string;
  Ledger_Code?: string | null;
  Ledger_Name?: string | null;
  Group_Code?: string | null;
  Group_Name?: string | null;
  Primary_Nature?: string | null;
}

export interface TenderMappingUpdateRequest {
  Tender_Code: string;
  Ledger_Code: string;
}

export interface BankAccount {
  sno?: number;
  Bank_Id: number;
  Bank_Code: string;
  Bank_Name: string;
  Account_Number: string;
  IFSC_Code?: string | null;
  Branch_Name?: string | null;
  Ledger_Code: string;
  Ledger_Name?: string | null;
  Opening_Balance: number;
  Current_Balance: number;
  Is_Default: boolean;
  Is_Active: string;
  Branch_Code?: string | null;
}

export interface BankAccountSaveRequest {
  Bank_Code: string;
  Bank_Name: string;
  Account_Number: string;
  IFSC_Code?: string | null;
  Branch_Name?: string | null;
  Ledger_Code: string;
  Opening_Balance: number;
  Is_Default: boolean;
  Branch_Code?: string | null;
  User_Name?: string;
}

export interface PaymentVoucherSaveRequest {
  Voucher_Date: string;
  Branch_Code: string;
  Expense_Code: string;
  Amount: number;
  Payment_Mode: string;
  Bank_Ledger_Code?: string | null;
  Till_Code?: string;
  Shift_Code?: string;
  Shift_Id?: number | null;
  Narration?: string;
  User_Name?: string;
}

export interface ReceiptAllocationItem {
  Allocation_Type: 'BILL' | 'OPENING_BAL' | 'ADVANCE' | string;
  Bill_Id?: number | null;
  Bill_No?: string | null;
  Sales_Journal_Id?: number | null;
  Sales_Voucher_No?: string | null;
  Original_Due_Amount: number;
  Allocated_Amount: number;
}

export interface ReceiptVoucherSaveRequest {
  Voucher_Date: string;
  Branch_Code: string;
  Received_To: string; // CASH, BANK, UPI
  Bank_Ledger_Code?: string | null;
  Credit_Ledger_Code: string;
  Amount: number;
  Narration?: string;
  Reference_No?: string;
  Till_Code?: string;
  Shift_Code?: string;
  Shift_Id?: number | null;
  User_Name?: string;
  Allocations?: ReceiptAllocationItem[];
}

export interface ContraVoucherSaveRequest {
  Voucher_Date: string;
  Branch_Code: string;
  Contra_Type: string; // CASH_TO_BANK, BANK_TO_CASH, BANK_TO_BANK
  From_Ledger_Code: string;
  To_Ledger_Code: string;
  Amount: number;
  Narration?: string;
  Reference_No?: string;
  Till_Code?: string;
  Shift_Code?: string;
  Shift_Id?: number | null;
  User_Name?: string;
}

export interface DayBookRow {
  sno?: number;
  Journal_Id: number;
  Voucher_No: string;
  Voucher_Type: string;
  Voucher_Date: string;
  Branch_Code?: string | null;
  Branch_Name?: string | null;
  Till_Code?: string | null;
  Shift_Code?: string | null;
  Narration?: string | null;
  Total_Debit: number;
  Total_Credit: number;
  Reference_Type?: string | null;
  Reference_No?: string | null;
  Created_By?: string | null;
  Created_On?: string | null;
  Detail_Id: number;
  Line_No: number;
  Ledger_Code: string;
  Ledger_Name?: string | null;
  Group_Name?: string | null;
  Primary_Nature?: string | null;
  Debit_Amount: number;
  Credit_Amount: number;
  Line_Narration?: string | null;
}

export interface CustomerDueSummary {
  sno?: number;
  Customer_Code: string;
  Customer_Name: string;
  Phone_No?: string | null;
  Ledger_Code: string;
  Credit_Limit: number;
  Total_Due_Amount: number;
  Available_Credit: number;
  Unpaid_Bill_Count: number;
  Last_Due_Bill_Date?: string | null;
}

export interface CustomerLedgerStatementRow {
  Journal_Id: number;
  Voucher_No: string;
  Voucher_Type: string;
  Voucher_Date: string;
  Bill_Or_Receipt_Ref?: string | null;
  Narration?: string | null;
  Billed_Due_Amount: number;
  Collected_Paid_Amount: number;
  Created_By?: string | null;
  Created_On?: string | null;
  Opening_Balance: number;
  Bill_Id?: number | null;
  Bill_No?: string | null;
  Bill_Paid_Amount?: number;
  Bill_Balance_Amount?: number;
  Settlement_Status?: string | null;
  Allocated_Bills_Summary?: string | null;
}

export interface CustomerOpenBillRow {
  Customer_Code?: string | null;
  Ledger_Code: string;
  Allocation_Type: 'BILL' | 'OPENING_BAL' | string;
  Bill_Id: number;
  Bill_No: string;
  Sales_Journal_Id: number;
  Voucher_No: string;
  Bill_Date: string;
  Bill_Total_Amount: number;
  Original_Due_Amount: number;
  Already_Paid_Amount: number;
  Balance_Due: number;
  Bill_Status: 'UNPAID' | 'PARTIAL' | string;
  Ledger_Current_Balance: number;
  Available_Advance_Credit: number;
}

export interface CustomerBillItemRow {
  Bill_Id: number;
  Bill_No: string;
  Bill_Date: string;
  Sales_Voucher_No: string;
  Sales_Journal_Id: number;
  Billed_Due_Amount: number;
  Bill_Net_Amount: number;
  Bill_Detail_Id: number;
  Product_Code: string;
  Product_Name: string;
  Variant_Name?: string | null;
  Qty: number;
  Rate: number;
  Amount: number;
  Discount_Amount: number;
  Tax_Amount: number;
  Item_Net_Amount: number;
  Cooking_Notes?: string | null;
}

export type CustomerKhataStatementRow = CustomerLedgerStatementRow;

export interface SupplierPayableSummary {
  sno?: number;
  Supplier_Code: string;
  Supplier_Name: string;
  Company_Short_Name?: string | null;
  Contact_Person?: string | null;
  Phone?: string | null;
  Email?: string | null;
  GSTIN?: string | null;
  City?: string | null;
  State?: string | null;
  Payment_Term_Days: number;
  Credit_Limit: number;
  Ledger_Code: string;
  Total_Payable_Amount: number;
  Balance_Type: string;
  Unpaid_Bill_Count: number;
  Lifetime_Purchases: number;
  Last_Purchase_Date?: string | null;
}

export interface SupplierStatementRow {
  Journal_Id: number;
  Voucher_No: string;
  Voucher_Type: string;
  Voucher_Date: string;
  Reference_Type?: string | null;
  Reference_No?: string | null;
  Line_Narration?: string | null;
  Debit_Amount: number;
  Credit_Amount: number;
  Opening_Balance: number;
}

// ─── Phase 8: Financial Statements Models ─────────────────────────
export interface TrialBalanceRow {
  Ledger_Id: number;
  Ledger_Code: string;
  Ledger_Name: string;
  Group_Code: string;
  Group_Name: string;
  Primary_Nature: string;
  Opening_Debit: number;
  Opening_Credit: number;
  Period_Debit: number;
  Period_Credit: number;
  Closing_Debit: number;
  Closing_Credit: number;
  Closing_Balance_Signed: number;
  Display_Order: number;
}

export interface ProfitAndLossRow {
  PL_Section: 'TRADING_INCOME' | 'DIRECT_EXPENSE' | 'INDIRECT_EXPENSE';
  Group_Code: string;
  Group_Name: string;
  Ledger_Code: string;
  Ledger_Name: string;
  Net_Amount: number;
}

export interface BalanceSheetRow {
  BS_Section: 'ASSETS' | 'LIABILITIES' | 'EQUITY';
  Primary_Nature: string;
  Group_Code: string;
  Group_Name: string;
  Ledger_Code: string;
  Ledger_Name: string;
  Amount: number;
}

export interface FinancialKpis {
  Total_Revenue: number;
  Total_Purchases: number;
  Total_Operating_Expenses: number;
  Gross_Profit: number;
  Net_Profit: number;
  Net_Margin_Percentage: number;
  Cash_In_Till: number;
  Bank_And_UPI_Balance: number;
  Customer_Khata_Dues: number;
  Supplier_Payables_Outstanding: number;
}
