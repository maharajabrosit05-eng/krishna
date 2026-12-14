import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { StockAdjustmentSaveRequest } from './models/adjustment.model';

@Injectable({ providedIn: 'root' })
export class StockAdjustmentService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/adjustment`;

  constructor(private http: HttpClient) {}

  saveAdjustment(request: StockAdjustmentSaveRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, request);
  }
}
