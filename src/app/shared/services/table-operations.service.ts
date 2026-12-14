import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class TableOperationsService {
  private baseUrl = `${environment.apiBaseUrl}/api/tableops`;

  constructor(private http: HttpClient) {}

  transferTable(branchCode: string, fromTableCode: string, toTableCode: string, shiftedBy?: string, reason?: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/transfer`, {
      Branch_Code: branchCode,
      From_Table_Code: fromTableCode,
      To_Table_Code: toTableCode,
      Shifted_By: shiftedBy || 'Cashier',
      Reason: reason || 'Customer request'
    });
  }

  mergeTables(branchCode: string, leadTableCode: string, childTableCodes: string[]): Observable<any> {
    return this.http.post(`${this.baseUrl}/merge`, {
      Branch_Code: branchCode,
      Lead_Table_Code: leadTableCode,
      Child_Table_Codes: childTableCodes
    });
  }

  unmergeTable(branchCode: string, tableCode: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/unmerge`, {
      Branch_Code: branchCode,
      Table_Code: tableCode
    });
  }

  getSeatStatus(branchCode: string, tableCode: string): Observable<any> {
    return this.http.get(`${this.baseUrl}/seatstatus/${branchCode}/${tableCode}`);
  }

  updateSeatStatus(branchCode: string, tableCode: string, seatNumber: number, seatStatus: string, subBillGroup = 'A'): Observable<any> {
    return this.http.post(`${this.baseUrl}/updateseatstatus`, {
      Branch_Code: branchCode,
      Table_Code: tableCode,
      Seat_Number: seatNumber,
      Seat_Status: seatStatus,
      Sub_Bill_Group: subBillGroup
    });
  }
}
