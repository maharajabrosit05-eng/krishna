export interface DaySummaryReport {
  Payment_Mode: string;
  Bill_Count: number;
  Sub_Total: number;
  Discount_Amount: number;
  Tax_Amount: number;
  Net_Amount: number;
}

export interface BillWiseReport {
  Bill_No: string;
  KOT_No: string;
  Bill_Time: string;
  Net_Amount: number;
  Payment_Mode: string;
  Remarks: string;
}

export interface ItemWiseReport {
  Item_Code: string;
  Item_Name: string;
  Quantity: number;
  Rate: number;
  Amount: number;
}

export interface CategoryItemDetail {
  Product_Code?: string;
  Product_Name?: string;
  Variant_Name?: string;
  Qty?: number;
  Amount?: number;
  Avg_Rate?: number;
  Category_Share_Pct?: number;
  product_Code?: string;
  product_Name?: string;
  variant_Name?: string;
  qty?: number;
  amount?: number;
  avg_Rate?: number;
  category_Share_Pct?: number;
}

export interface CategoryWiseReport {
  Category_Code?: string;
  Category_Name?: string;
  Total_Qty?: number;
  Total_Amount?: number;
  Contribution_Percentage?: number;
  Items?: CategoryItemDetail[];
  category_Code?: string;
  category_Name?: string;
  total_Qty?: number;
  total_Amount?: number;
  contribution_Percentage?: number;
  items?: CategoryItemDetail[];
}

export interface OrderTypeReport {
  Order_Type: string;
  Order_Count: number;
  Total_Amount: number;
}

export interface TopProductsReport {
  Item_Name: string;
  Total_Qty: number;
  Total_Revenue: number;
}

export interface PaymentCollectionReport {
  Bill_No: string;
  KOT_No: string;
  Bill_Time: string;
  Paid_Amount: number;
  Payment_Mode: string;
  Payment_Reference: string;
  Remarks: string;
}

export interface PaymentModeBreakupReport {
  Payment_Mode: string;
  Total_Transactions: number;
  Total_Amount: number;
}

export interface KOTPendingReport {
  KOT_Id: number;
  KOT_No: string;
  Table_Name: string;
  Created_By: string;
  Created_On: string;
  Order_Status: string;
  Order_Type: string;
}

export interface KOTStatusReport {
  KOT_No: string;
  Table_Name: string;
  Order_Status: string;
  Updated_By: string;
  Updated_On: string;
}

export interface HourlySalesTrendReport {
  Hour_Of_Day: number;
  Bill_Count: number;
  Total_Sales: number;
  Avg_Bill_Value: number;
}

export interface TableWiseRevenueReport {
  Table_Code: string;
  Table_Name: string;
  Bill_Count: number;
  Total_Revenue: number;
}

export interface GSTReport {
  Bill_No: string;
  KOT_No: string;
  Bill_Date: string;
  Sub_Total: number;
  Discount_Amount: number;
  Taxable_Value: number;
  CGST_Amount: number;
  SGST_Amount: number;
  Tax_Amount: number;
  Grand_Total: number;
}

export interface GstMonthlySummaryReport {
  MONTH_NAME: string;
  SUB_TOTAL: number;
  CGST: number;
  SGST: number;
  IGST: number;
  AMOUNT: number;
}

export interface GstInvoiceReport {
  NAME: string;
  GST_NO: string;
  INVOICE_NO: string;
  INVOICE_DATE: string;
  SUB_TOTAL: number;
  TOTAL_DISC: number;
  LESS: number;
  TAXABLE_AMOUNT: number;
  TOTAL_CGST: number;
  TOTAL_SGST: number;
  TOTAL_IGST: number;
  NET: number;
}

export interface GstPercentageBreakupReport {
  CUS_NAME: string;
  CUS_GSTNO: string;
  INVOICE_NO: string;
  INVOICE_DATE: string;
  BILL_TYPE: string;
  QTY: number;
  TOTAL_DISC: number;
  TAXABLE_0: number;
  CGST_0: number;
  SGST_0: number;
  IGST_0: number;
  TOTAL_0: number;
  TAXABLE_5: number;
  CGST_2_5: number;
  SGST_2_5: number;
  IGST_5: number;
  TOTAL_5: number;
  TAXABLE_12: number;
  CGST_6: number;
  SGST_6: number;
  IGST_12: number;
  TOTAL_12: number;
  TAXABLE_18: number;
  CGST_9: number;
  SGST_9: number;
  IGST_18: number;
  TOTAL_18: number;
  TAXABLE_28: number;
  CGST_14: number;
  SGST_14: number;
  IGST_28: number;
  TOTAL_28: number;
  TOTAL: number;
}

export interface GstHsnSummaryReport {
  SNO: number;
  BRANCH: string;
  FINANCIYAL_YEAR: string;
  UNIT: string;
  QTY: number;
  HSN_CODE: string;
  TAXABLE: number;
  CGST: number;
  SGST: number;
  IGST: number;
  GST_VALUE: number;
  AMOUNT: number;
}

export interface CancelledBillReport {
  Bill_No: string;
  KOT_No: string;
  Bill_Time: string;
  Grand_Total: number;
  Cancelled_By: string;
  Cancelled_Time: string;
  Remarks: string;
}
