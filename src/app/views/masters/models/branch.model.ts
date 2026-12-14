// ── masters/models/branch.model.ts ───────────────────────────────────────────
// Model file for Branch master data.
// Interface moved here for reusability across branch component, dashboard, reports, etc.
//
// TODO: Update branch.component.ts to import BranchRow from here instead of defining inline.
// USAGE: import { BranchRow } from '../models/branch.model';

export interface BranchRow {
  sno?: number;
  Branch_Id?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Phone_No?: string;
  Mobile_No?: string | null;
  Email?: string | null;
  Website?: string | null;
  Address?: string;
  Pin_Code?: string;
  Country_Name?: string;
  State_Name?: string;
  State_Code?: string;
  City?: string | null; // Added City parameter
  GST_UIN?: string | null;
  Service_Tax_No?: string | null;
  PAN_No?: string | null;
  CIN_No?: string | null;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}
