import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../shared/services/base-crud.service';

/**
 * POS counter: salesman (Cake Park style) + header info.
 * API: api/poscounter  (DB/11_Pos_Counter_Salesman.sql)
 */
@Injectable({ providedIn: 'root' })
export class PosCounterService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'poscounter');
  }

  /** Next bill no (preview), today's counter / branch / shift bill counts, counter salesman */
  getHeaderInfo(branchCode: string, tillCode?: string, shiftId?: number | null): Observable<any> {
    const q = new URLSearchParams();
    q.set('branchCode', branchCode || '');
    if (tillCode) q.set('tillCode', tillCode);
    if (shiftId) q.set('shiftId', String(shiftId));
    return this.getEndpoint(`headerinfo?${q.toString()}`);
  }

  /** Active employees of the branch who can be the salesman */
  getSalesmen(branchCode: string): Observable<any> {
    return this.getEndpoint(`salesmen?branchCode=${encodeURIComponent(branchCode || '')}`);
  }

  /** Bill cancel (delete illa): Bill_Status CANCELLED + reason, stock / accounts reverse. DB patch 14 */
  cancelBill(billId: number, reason: string, cancelledBy?: string): Observable<any> {
    return this.postEndpoint('bill/cancel', {
      Bill_Id: billId,
      Reason: reason,
      Cancelled_By: cancelledBy || null
    });
  }

  /** Bill-ah adhe number-la update (items / amount / tenders). Body = SaveDirectBill payload + Bill_Id. DB patch 15 */
  updateBill(payload: any): Observable<any> {
    return this.postEndpoint('bill/update', payload);
  }

  /** Close Cash Register screen data (header, sales by type, tenders, tax, cash in/out, products). DB patch 15 */
  getRegisterSummary(shiftId: number): Observable<any> {
    return this.getEndpoint(`shift/register-summary?shiftId=${encodeURIComponent(String(shiftId))}`);
  }

  /** Close panna aprom complementary / shortage / excess save. DB patch 15 */
  saveCloseExtras(data: { Shift_Id: number; Complementary_Amount: number; Shortage_Amount: number; Excess_Amount: number; Closed_By?: string }): Observable<any> {
    return this.postEndpoint('shift/close-extras', data);
  }

  /** Set the salesman of a counter; every new bill on that counter stores this salesman */
  setSalesman(branchCode: string, tillCode: string, salesmanCode: string, updatedBy?: string): Observable<any> {
    return this.postEndpoint('salesman', {
      Branch_Code: branchCode,
      Till_Code: tillCode,
      Salesman_Code: salesmanCode,
      Updated_By: updatedBy || null
    });
  }
}
