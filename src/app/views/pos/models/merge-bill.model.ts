/**
 * Enterprise Cross-Table Merge Billing Models
 * Supports:
 *  - Clean 2-column Merge Table Selection Workspace (Lead Table + Child Tables)
 *  - Pre-billing Load into Real POS Billing Screen (full GST, Discounts, Tenders & Print)
 *  - Idempotent Consolidation Settlement Snapshot
 */

export interface MergeableKotSummary {
  KOT_Id: number;
  KOT_No: string;
  Branch_Code?: string;
  Table_Code: string;
  Table_Name: string;
  Floor_Name?: string;
  Chair_Names?: string;
  Sub_Bill_Group?: string;
  Customer_Code?: string;
  Customer_Name?: string;
  Mobile_No?: string;
  Order_Type?: string;
  Order_Status?: string;
  Guest_Count?: number;
  Item_Count: number;
  Total_Amount: number;
}

export interface MergeBillActiveState {
  leadKotId: number;
  leadKotNo: string;
  leadTableCode: string;
  leadTableName: string;
  leadPartyGroup: string;
  childKotIds: number[];
  childTableNames: string[];
  childPartyLabels: string[];
  combinedTableLabel: string;
  allKotNos: string[];
  totalTablesCount: number;
  totalGuestCount: number;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  idempotencyKey: string;
}
