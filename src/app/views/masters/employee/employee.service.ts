import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class EmployeeService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/employee');
    super(http, 'employee');
  }

  /** Next employee code (display only, the SP generates the real one) */
  getMaxCode(): Observable<any> {
    return this.getEndpoint('maxcode');
  }

  /** One employee (Counter_Code included, no password) */
  getEmployee(employeeCode: string): Observable<any> {
    return this.getEndpoint(encodeURIComponent(employeeCode));
  }

  /** Active + Deactive employees (password illaama). branchCode ALL / empty -> ellaa branch */
  getEmployees(branchCode?: string): Observable<any> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`list${query}`);
  }

  createEmployee(data: any): Observable<any> {
    return this.postEndpoint('save', data);
  }

  updateEmployee(employeeCode: string, data: any): Observable<any> {
    return this.postEndpoint(`update/${encodeURIComponent(employeeCode)}`, data);
  }

  /** Soft delete (list-la varaadhu, login aagaadhu) */
  deleteEmployee(employeeCode: string, user?: string): Observable<any> {
    const q = user ? `?user=${encodeURIComponent(user)}` : '';
    return this.postEndpoint(`delete/${encodeURIComponent(employeeCode)}${q}`, {});
  }
}
