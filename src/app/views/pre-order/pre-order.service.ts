import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  SavePreOrderPayload,
  SettlePreOrderPayload,
  UpdatePreOrderStatusPayload,
  CancelPreOrderPayload
} from './models/pre-order.model';

@Injectable({
  providedIn: 'root'
})
export class PreOrderService {
  private readonly baseUrl = `${environment.apiBaseUrl}/api/preorder`;

  constructor(private http: HttpClient) {}

  savePreOrder(payload: SavePreOrderPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, payload);
  }

  getPreOrderList(
    branchCode: string,
    fromDate?: string,
    toDate?: string,
    status: string = 'ALL',
    searchQuery?: string,
    dateFilterType: 'DELIVERY' | 'BOOKING' | 'ALL' = 'DELIVERY'
  ): Observable<any> {
    let params = new HttpParams()
      .set('branchCode', branchCode)
      .set('status', status)
      .set('dateFilterType', dateFilterType);

    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    if (searchQuery && searchQuery.trim()) params = params.set('searchQuery', searchQuery.trim());

    return this.http.get<any>(`${this.baseUrl}/list`, { params });
  }

  getPreOrderById(id: number): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/${id}`);
  }

  settlePreOrder(payload: SettlePreOrderPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/settle`, payload);
  }

  updateStatus(payload: UpdatePreOrderStatusPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/update-status`, payload);
  }

  cancelPreOrder(payload: CancelPreOrderPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/cancel`, payload);
  }

  getNextPreOrderNo(branchCode: string): Observable<any> {
    const params = new HttpParams().set('branchCode', branchCode);
    return this.http.get<any>(`${this.baseUrl}/next-number`, { params });
  }
}

