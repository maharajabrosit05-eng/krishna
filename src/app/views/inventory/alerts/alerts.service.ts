import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AlertsService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/alerts/low-stock`;

  constructor(private http: HttpClient) {}

  getLowStockAlerts(branchCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}?branchCode=${branchCode}`);
  }
}
