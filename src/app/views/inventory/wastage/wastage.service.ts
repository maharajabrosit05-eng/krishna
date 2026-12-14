import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { WastageSaveRequest } from './models/wastage.model';

@Injectable({ providedIn: 'root' })
export class WastageService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/wastage`;

  constructor(private http: HttpClient) {}

  saveWastage(request: WastageSaveRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, request);
  }
}
