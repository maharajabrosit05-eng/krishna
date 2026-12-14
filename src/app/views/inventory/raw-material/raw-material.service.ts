import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { RawMaterialModel } from './models/raw-material.model';

@Injectable({ providedIn: 'root' })
export class RawMaterialService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/item`;

  constructor(private http: HttpClient) {}

  getItems(isActive: string = 'A'): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/list?isActive=${isActive}`);
  }

  getItemByCode(itemCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/${itemCode}`);
  }

  saveItem(model: RawMaterialModel): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, model);
  }

  deleteItem(itemCode: string, userName: string = 'Admin'): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/delete/${itemCode}?userName=${userName}`, {});
  }
}
