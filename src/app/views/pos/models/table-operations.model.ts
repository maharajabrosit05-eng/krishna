export type TableShapeType = 'RECTANGLE' | 'SQUARE' | 'ROUND' | 'OVAL';

export type TableViewDensity = 'STANDARD' | 'COMPACT' | 'SEAT_PILLS' | 'QUICK_GRID';

export type SeatLifecycleStatus = 'EMPTY' | 'OCCUPIED' | 'ORDERING' | 'SERVED' | 'BILL_REQUESTED' | 'PAID';

export interface EdgeSeatsConfig {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SeatItem {
  seatNumber: number;
  label: string; // 'S1', 'S2', ...
  status: SeatLifecycleStatus;
  x: number;
  y: number;
  rotation?: number;
  side?: 'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT' | 'RADIAL';
  subBillGroup?: string; // 'A', 'B', 'C'
  activeKotId?: number;
  customerName?: string;
  originTableName?: string;
  isCrossTable?: boolean;
}

export interface TableLayoutResult {
  shape: TableShapeType;
  tableWidth: number;
  tableHeight: number;
  containerWidth: number;
  containerHeight: number;
  seats: SeatItem[];
  isCompactSeats?: boolean;
  density?: TableViewDensity;
}

export interface TableTransferRequestPayload {
  Branch_Code: string;
  From_Table_Code: string;
  To_Table_Code: string;
  Shifted_By?: string;
  Reason?: string;
}

export interface TableMergeRequestPayload {
  Branch_Code: string;
  Lead_Table_Code: string;
  Child_Table_Codes: string[];
}

export interface TableUnmergeRequestPayload {
  Branch_Code: string;
  Table_Code: string;
}

export interface SeatStatusUpdatePayload {
  Branch_Code: string;
  Table_Code: string;
  Seat_Number: number;
  Seat_Status: SeatLifecycleStatus;
  Sub_Bill_Group?: string;
}

export interface BatchSeatUpdatePayload {
  Branch_Code: string;
  Table_Code: string;
  Seat_Numbers: number[];
  Seat_Status: SeatLifecycleStatus;
  Sub_Bill_Group: string;
  Active_KOT_Id?: string;
}

export interface FreeSeatsPayload {
  Branch_Code: string;
  Table_Code: string;
  Sub_Bill_Group?: string;
  Seat_Numbers?: number[];
  KOT_Id?: number;
}

export interface SeatPartyGroup {
  groupCode: string; // 'A', 'B', 'C'
  seats: number[];
  status: SeatLifecycleStatus;
  kotNo?: string;
  amount?: number;
}
