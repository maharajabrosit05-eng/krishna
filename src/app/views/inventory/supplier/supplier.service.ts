import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SupplierModel, StateItemModel } from './models/supplier.model';

@Injectable({ providedIn: 'root' })
export class SupplierService {
  private baseUrl = `${environment.apiBaseUrl}/api/stock/supplier`;

  constructor(private http: HttpClient) {}

  getSuppliers(isActive: string = 'A', supplierCode: string = ''): Observable<any> {
    const codeParam = supplierCode ? `&supplierCode=${encodeURIComponent(supplierCode)}` : '';
    return this.http.get<any>(`${this.baseUrl}/list?isActive=${isActive}${codeParam}`);
  }

  saveSupplier(model: SupplierModel): Observable<any> {
    const accName = (model.Account_Name || model.Supplier_Name || '').trim();
    const payload = {
      ...model,
      Account_Name: accName,
      Supplier_Name: accName,
      Mobile_No: (model.Mobile_No || model.Phone || '').trim(),
      GST_No: (model.GST_No || model.GSTIN || '').trim(),
      Email_Id: (model.Email_Id || model.Email || '').trim(),
      State_Name: (model.State_Name || model.State || 'TAMIL NADU').trim()
    };
    return this.http.post<any>(`${this.baseUrl}/save`, payload);
  }

  deleteSupplier(supplierCode: string, userName: string = 'Admin'): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/delete?supplierCode=${encodeURIComponent(supplierCode)}&userName=${encodeURIComponent(userName)}`, {});
  }

  getStates(): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/states`);
  }
}
