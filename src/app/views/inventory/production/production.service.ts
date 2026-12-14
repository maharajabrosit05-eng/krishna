import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { KitchenProductionSaveRequest } from './models/production.model';

@Injectable({ providedIn: 'root' })
export class ProductionService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/production`;

  constructor(private http: HttpClient) {}

  saveProduction(request: KitchenProductionSaveRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, request);
  }

  getStockLedger(branchCode: string, itemCode: string = 'ALL', fromDate?: string, toDate?: string): Observable<any> {
    let url = `${this.baseUrl}/stock-ledger?branchCode=${branchCode}&itemCode=${itemCode}`;
    if (fromDate) url += `&fromDate=${fromDate}`;
    if (toDate) url += `&toDate=${toDate}`;
    return this.http.get<any>(url);
  }
}
