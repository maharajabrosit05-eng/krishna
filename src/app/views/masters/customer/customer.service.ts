import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class CustomerService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/customer');
    super(http, 'customer');
  }

  getCustomers(): Observable<any> {
    return this.getEndpoint('CustomerList');
  }

  searchCustomers(query: string, limit: number = 50): Observable<any> {
    const params = new HttpParams()
      .set('query', (query || '').trim())
      .set('limit', String(limit ?? 50));
    return this.http.get(`${this.resolvedApiUrl}/SearchCustomers`, { params });
  }

  quickSaveOrUpdateCustomer(payload: {
    Customer_Code?: string;
    Customer_Name?: string;
    Phone_No: string;
    Address?: string;
    Updated_By?: string;
  }): Observable<any> {
    return this.postEndpoint('QuickSaveOrUpdateCustomer', payload);
  }

  createCustomer(data: any): Observable<any> {
    return this.postEndpoint('AddCustomer', data);
  }

  updateCustomer(customerCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateCustomer/${customerCode}`, data);
  }

  deleteCustomer(customerCode: string): Observable<any> {
    return this.getEndpoint(`DeleteCustomer/${customerCode}`);
  }

  getCustomerByCode(customerCode: string): Observable<any> {
    return this.getEndpoint(`GetCustomerByCode/${customerCode}`);
  }

  getCustomerByPhone(phoneNo: string): Observable<any> {
    return this.getEndpoint(`GetCustomerByPhone/${phoneNo}`);
  }
}
