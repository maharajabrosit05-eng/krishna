import { Injectable } from '@angular/core';
import { getSelectedFinancialYear } from '../../core/financial-year/financial-year.context';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../shared/services/base-crud.service';
import { environment } from '../../../environments/environment';

const BASE = `${environment.apiBaseUrl}/api`;
/** Standard KOT API headers — OID = Organisation ID, EID = Employee ID */
const kotHeaders = () => ({
  OID: '1',  // TODO: replace with real org ID from auth/session
  EID: '1'   // TODO: replace with real employee ID from auth/session
});

@Injectable({ providedIn: 'root' })
export class PosService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, BASE);
  }

  // ── Master Data ───────────────────────────────────────────────────────────────

  getAvailableProducts(branchCode: string = ''): Observable<any> {
    const url = branchCode
      ? `${BASE}/product/ProductList?branchCode=${encodeURIComponent(branchCode)}`
      : `${BASE}/product/ProductList`;
    return this.http.get(url);
  }

  searchProducts(
    query: string,
    branchCode: string = '',
    categoryCode: string = '',
    searchMode: 'ALL' | 'NAME' | 'BARCODE' = 'ALL',
    limit: number = 0
  ): Observable<any> {
    let params = new HttpParams()
      .set('query', (query || '').trim())
      .set('searchMode', searchMode || 'ALL')
      .set('limit', String(limit ?? 0));

    if (branchCode && branchCode.trim()) {
      params = params.set('branchCode', branchCode.trim());
    }
    if (categoryCode && categoryCode.trim()) {
      params = params.set('categoryCode', categoryCode.trim());
    }

    return this.http.get(`${BASE}/product/SearchProducts`, { params });
  }

  toggleFavorite(productCode: string, isFavorite: string): Observable<any> {
    return this.http.post(`${BASE}/product/ToggleFavorite`, {
      productCode: productCode,
      isFavorite: isFavorite
    });
  }

  getCategories(): Observable<any> {
    return this.http.get(`${BASE}/category/CategoryList`);
  }

  getCustomers(): Observable<any> {
    return this.http.get(`${BASE}/customer/CustomerList`);
  }

  searchCustomers(query: string, limit: number = 50): Observable<any> {
    const params = new HttpParams()
      .set('query', (query || '').trim())
      .set('limit', String(limit ?? 50));
    return this.http.get(`${BASE}/customer/SearchCustomers`, { params });
  }

  quickSaveOrUpdateCustomer(payload: {
    Customer_Code?: string;
    Customer_Name?: string;
    Phone_No: string;
    Address?: string;
    Updated_By?: string;
  }): Observable<any> {
    return this.http.post(`${BASE}/customer/QuickSaveOrUpdateCustomer`, payload);
  }

  getFloorTables(): Observable<any> {
    return this.http.get(`${BASE}/floortable/FloorTableList`);
  }

  getEmployees(): Observable<any> {
    return this.http.get(`${BASE}/employee/EmployeeList`);
  }

  /** GET /api/branch/BranchList — used to resolve Branch_Code dynamically */
  getBranches(): Observable<any> {
    return this.http.get(`${BASE}/branch/BranchList`);
  }

  

  // ── KOT — Read APIs ──────────────────────────────────────────────────────────

  /**
   * GET /api/kot/KOTList
   * Returns all KOTs. Used when "KOT Orders" panel opens.
   */
  getKOTList(branchCode?: string): Observable<any> {
    // POS-ku: indha branch, nethu + innaikku orders mattum (shift midnight cross pannaalum varum).
    // Running KOTs epovumey varum (SP_KOT_LIST). Munnadi full FY + ella branch load aagi slow-aa irundhuchu.
    const fy = getSelectedFinancialYear();
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    let from = fmt(yesterday);
    let to = fmt(today);
    if (fy?.start && from < fy.start) from = fy.start;
    if (fy?.end && to > fy.end) to = fy.end;
    if (from > to) { from = fy.start; to = fy.end; }
    const params: any = { fromDate: from, toDate: to };
    if (branchCode) params.branchCode = branchCode;
    return this.http.get(`${BASE}/kot/KOTList`, {
      headers: kotHeaders(),
      params
    });
  }

  /**
   * GET /api/kot/GetKOTById/{kotId}
   * Returns details of a single KOT.
   */
  getKOTById(kotId: number): Observable<any> {
    return this.http.get(`${BASE}/kot/GetKOTById/${kotId}`, { headers: kotHeaders() });
  }

  getActiveKOTByTable(tableCode: string, branchCode: string): Observable<any> {
    return this.http.get(`${BASE}/kot/GetActiveKOTByTable`, {
      headers: kotHeaders(),
      params: { tableCode, branchCode }
    });
  }

  /**
   * GET /api/kot/CheckTableAvailability
   * Checks table availability and occupied chairs.
   */
  checkTableAvailability(branchCode: string, tableCode: string): Observable<any> {
    return this.http.get(`${BASE}/kot/CheckTableAvailability`, {
      headers: kotHeaders(),
      params: { branchCode, tableCode }
    });
  }

  /**
   * GET /api/kot/GetActiveTakeawayKOTList
   * Returns all active Takeaway KOTs.
   */
  getActiveTakeawayKOTList(branchCode: string): Observable<any> {
    return this.http.get(`${BASE}/kot/GetActiveTakeawayKOTList`, {
      headers: kotHeaders(),
      params: { branchCode }
    });
  }

  // ── KOT — Write APIs ─────────────────────────────────────────────────────────

  /**
   * POST /api/kot/SaveKOT
   * Creates a new KOT. Returns KOT_Id of the created record.
   * Payload schema (from Swagger):
   * { KOT_Id, KOT_No, Branch_Code, Table_Code, Guest_Count,
   *   Customer_Code, Customer_Name, Mobile_No, Order_Type,
   *   Remarks, Created_By, Items: [...] }
   */
  saveKOT(data: any): Observable<any> {
    return this.http.post(`${BASE}/kot/SaveKOT`, data, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/ReorderKOT
   * Adds more items to an existing KOT (same table, same session).
   * Payload: { KOT_Id, Items: [...] }
   */
  reorderKOT(data: any): Observable<any> {
    return this.http.post(`${BASE}/kot/ReorderKOT`, data, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/CheckoutKOT
   * Marks a KOT as checked-out (ready for billing).
   * Payload: { KOT_Id }
   */
  checkoutKOT(kotId: number, isActive: string = 'A', updatedBy: string = 'admin'): Observable<any> {
    return this.http.post(`${BASE}/kot/CheckoutKOT`, {
      KOT_Id: kotId,
      IsActive: isActive,
      Is_Active: isActive,
      Updated_By: updatedBy,
      UpdatedBy: updatedBy
    }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/ReopenKOT
   * Re-opens a checked-out KOT.
   * Payload: { KOT_Id }
   */
  reopenKOT(kotId: number, updatedBy: string = 'admin'): Observable<any> {
    return this.http.post(`${BASE}/kot/ReopenKOT`, {
      KOT_Id: kotId,
      Updated_By: updatedBy,
      UpdatedBy: updatedBy
    }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/CompleteKOT
   * Marks KOT as fully complete / Billed.
   * Payload: { KOT_Id, KOT_No, Updated_By }
   */
  completeKOT(kotId: number, kotNo: string = '', updatedBy: string = 'Billed'): Observable<any> {
    return this.http.post(`${BASE}/kot/CompleteKOT`, {
      KOT_Id: kotId,
      KOT_No: kotNo,
      Updated_By: updatedBy
    }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/SaveBill
   * Saves bill and payment details.
   */
  saveBill(data: {
    KOT_Id: number;
    Discount_Percentage: number;
    Discount_Amount: number;
    Discount_Note?: string | null;
    Service_Charge?: number;
    Service_Charge_Note?: string | null;
    Delivery_Charge?: number;
    Delivery_Charge_Note?: string | null;
    Add_Charge?: number;
    Add_Charge_Note?: string | null;
    Tax_Amount: number;
    Round_Off: number;
    Paid_Amount: number;
    Payment_Mode: string;
    Payment_Reference: string;
    Remarks: string;
    Created_By: string;
    Till_Code?: string;
    Shift_Id?: number;
    Shift_Code?: string;
  }): Observable<any> {
    return this.http.post(`${BASE}/kot/SaveBill`, data, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/SaveDirectBill
   * Saves direct counter bill and takeaway orders in 1 step without prior KOT/Checkout requirement.
   */
  saveDirectBill(data: any): Observable<any> {
    return this.http.post(`${BASE}/kot/SaveDirectBill`, data, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/UpdateItemStatus
   * Updates status of a single item inside a KOT.
   * Payload: { KOT_Id, Product_Code, Status }
   * Status values: 'ORDERED' | 'COOKING' | 'READY' | 'SERVED'
   */
  updateItemStatus(data: { KOT_Id: number; Product_Code: string; Status: string }): Observable<any> {
    return this.http.post(`${BASE}/kot/UpdateItemStatus`, data, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/CancelKOT
   * Cancels a KOT.
   * Payload: { KOT_Id }
   */
  cancelKOT(kotId: number, updatedBy: string = 'admin'): Observable<any> {
    return this.http.post(`${BASE}/kot/CancelKOT`, {
      KOT_Id: kotId,
      Updated_By: updatedBy,
      UpdatedBy: updatedBy
    }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/CancelKOTItem
   * Cancels a single KOT item.
   * Payload: { KOT_Id, KOT_Detail_Id, Updated_By }
   */
  cancelKOTItem(kotId: number, kotDetailId: number, updatedBy: string = 'admin'): Observable<any> {
    return this.http.post(`${BASE}/kot/CancelKOTItem`, {
      KOT_Id: kotId,
      KOT_Detail_Id: kotDetailId,
      Updated_By: updatedBy
    }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/CancelKOTItemsBatch
   * Cancels partial or full quantities for one or more KOT detail lines in an atomic transaction.
   */
  cancelKOTItemsBatch(data: {
    KOT_Id: number;
    Cancel_Reason?: string;
    Updated_By: string;
    Items: { KOT_Detail_Id: number; Cancel_Qty: number }[];
  }): Observable<any> {
    return this.http.post(`${BASE}/kot/CancelKOTItemsBatch`, data, { headers: kotHeaders() });
  }

  getBillByKotId(kotId: number): Observable<any> {
    return this.http.get(`${BASE}/kot/GetBillByKotId/${kotId}`, { headers: kotHeaders() });
  }

  /**
   * GET /api/kot/GetSplitKOTDetails/:kotId
   * Retrieves KOT items with ordered, billed, and remaining quantities for Split Billing.
   */
  getSplitKOTDetails(kotId: number): Observable<any> {
    return this.http.get(`${BASE}/kot/GetSplitKOTDetails/${kotId}`, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/SaveSplitSubBill
   * Generates a partial itemized split sub-bill for friends paying separately over time.
   */
  saveSplitSubBill(data: any): Observable<any> {
    return this.http.post(`${BASE}/kot/SaveSplitSubBill`, data, { headers: kotHeaders() });
  }

  /**
   * GET /api/kot/GetActiveMergeableKots
   * Retrieves active dine-in KOTs/tables eligible for cross-table bill consolidation.
   */
  getActiveMergeableKots(branchCode: string, excludeKotId: number = 0): Observable<any> {
    return this.http.get(`${BASE}/kot/GetActiveMergeableKots?branchCode=${encodeURIComponent(branchCode)}&excludeKotId=${excludeKotId}`, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/GetMergePreviewDetails
   * Fetches combined KOT headers & remaining unbilled items for lead + child KOTs in one round-trip.
   */
  getMergePreviewDetails(branchCode: string, kotIds: number[]): Observable<any> {
    return this.http.post(`${BASE}/kot/GetMergePreviewDetails`, { Branch_Code: branchCode, KOT_Ids: kotIds }, { headers: kotHeaders() });
  }

  /**
   * POST /api/kot/ConsolidateKots
   * Merges multiple tables/KOTs into a single consolidated bill and frees all merged tables.
   */
  consolidateKots(data: any): Observable<any> {
    return this.http.post(`${BASE}/kot/ConsolidateKots`, data, { headers: kotHeaders() });
  }

  /**
   * GET /api/kot/GetBillFullDetails/:billId
   * Loads Bill_Main + all Bill_Details + Bill_Consolidated_Mapping sources for merged/multi-KOT receipts.
   */
  getBillFullDetails(billId: number): Observable<any> {
    return this.http.get(`${BASE}/kot/GetBillFullDetails/${billId}`, { headers: kotHeaders() });
  }

  getNextDirectBillToken(branchCode: string, kotId?: number): Observable<any> {
    const params: any = { branchCode };
    if (kotId) {
      params.kotId = kotId.toString();
    }
    return this.http.get(`${BASE}/kot/GetNextDirectBillToken`, {
      headers: kotHeaders(),
      params
    });
  }

  getTodayCounterBillCount(branchCode: string, tillCode?: string): Observable<any> {
    const params: any = { branchCode };
    if (tillCode) {
      params.tillCode = tillCode;
    }
    return this.http.get(`${BASE}/kot/GetTodayCounterBillCount`, {
      headers: kotHeaders(),
      params
    });
  }
}

