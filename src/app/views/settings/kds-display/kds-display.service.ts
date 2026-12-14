import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import * as signalR from '@microsoft/signalr';
import { environment } from '../../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class KdsDisplayService {
  private baseApiUrl: string;
  private signalrUrl: string;

  constructor(private http: HttpClient) {
    this.baseApiUrl = `${environment.apiBaseUrl}/api/kds`;
    this.signalrUrl = `${environment.apiBaseUrl}/kitchenHub`;
  }

  // Get active orders list for a kitchen by code
  getPendingOrders(kitchenCode: string): Observable<any> {
    return this.http.get(`${this.baseApiUrl}/orders/${encodeURIComponent(kitchenCode)}`);
  }

  // Submit KOT to KDS
  submitKOTToKDS(payload: any): Observable<any> {
    return this.http.post(`${this.baseApiUrl}/order`, payload);
  }

  // Mark kitchen order completed using kitchenCode
  completeKDSOrder(kotNo: string, kitchenCode: string): Observable<any> {
    return this.http.post(`${this.baseApiUrl}/complete`, { kotNo, kitchenCode });
  }

  // Update KDS order overtime warning/danger level
  updateKDSOverTime(kotNo: string, kitchenCode: string, overTime: number): Observable<any> {
    return this.http.post(`${this.baseApiUrl}/update-overtime`, { kotNo, kitchenCode, overTime });
  }

  // Build and configure HubConnection
  createHubConnection(): signalR.HubConnection {
    return new signalR.HubConnectionBuilder()
      .withUrl(this.signalrUrl, {
        skipNegotiation: true,
        transport: signalR.HttpTransportType.WebSockets
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(signalR.LogLevel.Information)
      .build();
  }
}
