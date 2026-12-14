import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface OpenShiftRequest {
  Branch_Code?: string;
  Till_Code?: string;
  Cashier_Code?: string;
  Opening_Balance: number;
  Shift_Code?: string;
  Created_By?: string;
  Session_Token?: string;
  Device_Info?: string;
}

export interface CloseShiftRequest {
  Shift_Id: number;
  Actual_Cash: number;
  Closing_Remarks?: string;
  Closed_By?: string;
  Denominations_Json?: string;
}

export interface DenominationMasterItem {
  Id: number;
  Currency_Code: string;
  Denomination_Value: number;
  Denomination_Label: string;
  Denomination_Type: 'NOTE' | 'COIN';
  Display_Order: number;
}

export interface CashTransactionRequest {
  Shift_Id: number;
  Txn_Type: 'CASH_IN' | 'CASH_OUT' | 'DROP' | 'FLOAT_ADD';
  Amount: number;
  Reason: string;
  Remarks?: string;
  Created_By?: string;
}

export interface AvailableShiftDto {
  Shift_Code: string;
  Shift_Name: string;
  Shift_No: number;
  Start_Time?: string;
  End_Time?: string;
  Branch_Code: string;
  Availability_Status: 'AVAILABLE' | 'ACTIVE_NOW' | 'COMPLETED';
  Active_Shift_Id?: number;
  Active_Cashier?: string;
  Shift_Start_Time?: string;
  Shift_End_Time?: string;
}

export interface ActiveShiftInfo {
  Shift_Id: number;
  Branch_Code: string;
  Till_Code: string;
  Cashier_Code: string;
  Shift_No: number;
  Shift_Code?: string;
  Opening_Time: string;
  Opening_Balance: number;
  Shift_Status: string;
  Session_Token?: string;
  Shift_Duration_Minutes?: number;
}

export interface ShiftSummaryData {
  Shift_Id: number;
  Branch_Code: string;
  Till_Code: string;
  Cashier_Code: string;
  Shift_No: number;
  Opening_Time: string;
  Reading_Time?: string;
  Closing_Time?: string;
  Shift_Status: string;
  Opening_Balance: number;
  Cash_Sales: number;
  UPI_Sales: number;
  Card_Sales: number;
  Split_Sales: number;
  Other_Sales: number;
  Total_Net_Sales: number;
  Total_Cash_In: number;
  Total_Cash_Out: number;
  Expected_Cash: number;
  Actual_Cash?: number;
  Variance_Amount?: number;
  Bill_Count: number;
  Cancelled_Count: number;
  Closing_Remarks?: string;
  Tender_Breakdown?: {
    Tender_Code?: string;
    Tender_Name: string;
    Display_Order?: number;
    Total_Amount: number;
    Bill_Count?: number;
  }[];
}

@Injectable({
  providedIn: 'root'
})
export class TillShiftService {
  private readonly baseUrl = `${environment.apiBaseUrl}/api/shift`;
  private readonly TILL_KEY = 'till_code';
  private readonly SHIFT_ID_KEY = 'active_shift_id';
  private readonly SHIFT_CODE_KEY = 'active_shift_code';

  activeShiftSignal = signal<ActiveShiftInfo | null>(null);

  constructor(private http: HttpClient) {}

  get currentTillCode(): string {
    const val = localStorage.getItem(this.TILL_KEY) || localStorage.getItem('Till_Code');
    return (val && val !== 'DEFAULT') ? val : '';
  }

  set currentTillCode(val: string) {
    if (val && val !== 'DEFAULT') {
      localStorage.setItem(this.TILL_KEY, val);
      localStorage.setItem('Till_Code', val);
    } else {
      localStorage.removeItem(this.TILL_KEY);
      localStorage.removeItem('Till_Code');
    }
  }

  get currentShiftCode(): string {
    return localStorage.getItem(this.SHIFT_CODE_KEY) || localStorage.getItem('Shift_Code') || '';
  }

  set currentShiftCode(val: string) {
    if (val) {
      localStorage.setItem(this.SHIFT_CODE_KEY, val);
      localStorage.setItem('Shift_Code', val);
    } else {
      localStorage.removeItem(this.SHIFT_CODE_KEY);
      localStorage.removeItem('Shift_Code');
    }
  }

  get storedShiftId(): number {
    const raw = localStorage.getItem(this.SHIFT_ID_KEY);
    return raw ? Number(raw) : 0;
  }

  set storedShiftId(val: number) {
    if (val && val > 0) {
      localStorage.setItem(this.SHIFT_ID_KEY, val.toString());
    } else {
      localStorage.removeItem(this.SHIFT_ID_KEY);
    }
  }

  get sessionToken(): string {
    // CRITICAL FIX: Use sessionStorage (tab-isolated) NOT localStorage (browser-wide shared)
    // localStorage → all tabs share same token → SP thinks it's same session → NO BLOCK
    // sessionStorage → each tab has unique token → SP detects different session → BLOCKED
    let token = sessionStorage.getItem('pos_session_token');
    if (!token) {
      token = 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
      sessionStorage.setItem('pos_session_token', token);
    }
    return token;
  }

  get deviceInfo(): string {
    const userAgent = navigator.userAgent;
    const isMobile = /Mobi|Android/i.test(userAgent);
    return isMobile ? 'Mobile POS' : 'Desktop POS (' + (navigator.platform || 'Terminal') + ')';
  }

  checkActiveSession(branchCode: string, cashierCode: string): Observable<any> {
    const branch = branchCode || 'BR001';
    const cashier = cashierCode || 'admin';
    return this.http.post<any>(`${this.baseUrl}/CheckActiveSession`, {
      Branch_Code: branch,
      Cashier_Code: cashier,
      Session_Token: this.sessionToken,
      Device_Info: this.deviceInfo
    }).pipe(
      tap((res) => {
        if (res?.status && res?.data && res.data.length > 0) {
          const s = res.data[0];
          if (s.Session_Status === 'AUTO_RESUME') {
            this.storedShiftId = s.Shift_Id;
            if (s.Shift_Code) {
              this.currentShiftCode = s.Shift_Code;
            }
            if (s.Till_Code) {
              this.currentTillCode = s.Till_Code;
            }
            this.activeShiftSignal.set(s);
          }
        }
      })
    );
  }

  sendHeartbeat(shiftId: number): Observable<any> {
    if (!shiftId || shiftId <= 0) return of({ status: false });
    return this.http.post<any>(`${this.baseUrl}/Heartbeat`, {
      Shift_Id: shiftId,
      Session_Token: this.sessionToken
    });
  }

  sendBeaconOffline(shiftId: number): boolean {
    if (!shiftId || shiftId <= 0) return false;
    const url = `${this.baseUrl}/BeaconOffline`;
    const payload = JSON.stringify({
      Shift_Id: shiftId,
      Session_Token: this.sessionToken
    });
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      return navigator.sendBeacon(url, blob);
    }
    return false;
  }

  openShift(req: OpenShiftRequest): Observable<any> {
    if (!req.Session_Token) req.Session_Token = this.sessionToken;
    if (!req.Device_Info) req.Device_Info = this.deviceInfo;
    return this.http.post<any>(`${this.baseUrl}/OpenShift`, req).pipe(
      tap((res) => {
        if (res?.status && res?.data && res.data.length > 0) {
          const shift = res.data[0];
          this.storedShiftId = shift.Shift_Id;
          const scode = shift.Shift_Code || req.Shift_Code;
          if (scode) {
            this.currentShiftCode = scode;
          }
          if (shift.Till_Code && shift.Till_Code !== 'DEFAULT') {
            this.currentTillCode = shift.Till_Code;
          }
          this.activeShiftSignal.set(shift);
        }
      })
    );
  }


  getActiveShift(branchCode: string, tillCode?: string): Observable<any> {
    const till = tillCode || this.currentTillCode;
    return this.http.get<any>(`${this.baseUrl}/GetActiveShift`, {
      params: { branchCode, tillCode: till }
    }).pipe(
      tap((res) => {
        if (res?.status && res?.data && res.data.length > 0) {
          const shift = res.data[0];
          this.storedShiftId = shift.Shift_Id;
          if (shift.Shift_Code) {
            this.currentShiftCode = shift.Shift_Code;
          }
          this.activeShiftSignal.set(shift);
        } else {
          this.storedShiftId = 0;
          this.currentShiftCode = '';
          this.activeShiftSignal.set(null);
        }
      }),
      catchError(() => {
        this.activeShiftSignal.set(null);
        return of({ status: false, data: [] });
      })
    );
  }

  addCashTransaction(req: CashTransactionRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/AddCashTransaction`, req);
  }

  getCurrentShiftSummary(shiftId?: number, branchCode?: string, tillCode?: string): Observable<any> {
    const sid = shiftId || this.storedShiftId;
    const branch = branchCode || '';
    const till = tillCode || this.currentTillCode;

    return this.http.get<any>(`${this.baseUrl}/GetCurrentShiftSummary`, {
      params: {
        shiftId: sid > 0 ? sid.toString() : '',
        branchCode: branch,
        tillCode: till
      }
    });
  }

  getDenominations(currencyCode: string = 'INR'): Observable<any> {
    const cur = currencyCode || 'INR';
    return this.http.get<any>(`${this.baseUrl}/GetDenominations/${cur}`).pipe(
      catchError(() => of({ status: false, data: [] }))
    );
  }

  closeShift(req: CloseShiftRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/CloseShift`, req).pipe(
      tap((res) => {
        if (res?.status) {
          this.storedShiftId = 0;
          this.activeShiftSignal.set(null);
        }
      })
    );
  }

  getCashTransactions(shiftId: number): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/GetCashTransactions`, {
      params: { shiftId: shiftId.toString() }
    });
  }

  getBranchCountersWithStatus(branchCode?: string, cashierCode?: string): Observable<any> {
    const branch = branchCode || 'BR001';
    const cashier = cashierCode || '';
    return this.http.get<any>(`${this.baseUrl}/GetLockStatus`, {
      params: { branchCode: branch, cashierCode: cashier }
    });
  }

  getAvailableShifts(branchCode?: string, tillCode?: string, businessDate?: string): Observable<any> {
    const branch = branchCode || 'BR001';
    const till = tillCode || this.currentTillCode || 'DEFAULT';
    const params: any = { branchCode: branch, tillCode: till };
    if (businessDate) {
      params.businessDate = businessDate;
    }
    return this.http.get<any>(`${this.baseUrl}/GetAvailableShifts`, { params });
  }

  getShiftMasterList(branchCode?: string): Observable<any> {
    const branch = branchCode || 'BR001';
    return this.http.get<any>(`${this.baseUrl}/ShiftMasterList`, {
      params: { branchCode: branch }
    });
  }

  lockCounter(req: { Branch_Code?: string; Counter_Code: string; Cashier_Code?: string; Cashier_Name?: string }): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/LockCounter`, req).pipe(
      tap((res) => {
        if (res?.status) {
          this.currentTillCode = req.Counter_Code;
          localStorage.setItem('Till_Code', req.Counter_Code);
        }
      })
    );
  }

  releaseCounter(req: { Branch_Code?: string; Counter_Code: string; Cashier_Code?: string }): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/ReleaseCounter`, req);
  }
}

