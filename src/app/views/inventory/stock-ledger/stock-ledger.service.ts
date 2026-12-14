import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class StockLedgerService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/production/stock-ledger`;

  constructor(private http: HttpClient) {}

  getStockLedger(branchCode: string, itemCode: string = 'ALL', fromDate?: string, toDate?: string): Observable<any> {
    let url = `${this.baseUrl}?branchCode=${branchCode}&itemCode=${itemCode}`;
    if (fromDate) url += `&fromDate=${fromDate}`;
    if (toDate) url += `&toDate=${toDate}`;
    return this.http.get<any>(url);
  }
}
