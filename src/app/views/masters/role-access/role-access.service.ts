import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, timeout, catchError, of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { RolePermissionItem, SaveRolePermissionsRequest } from './models/role-access.model';

@Injectable({
  providedIn: 'root'
})
export class RoleAccessService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiBaseUrl}/api/roleaccess`;

  getRoles(): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/GetRoles`).pipe(
      timeout(3500),
      catchError(err => of({ status: false, message: err?.message, data: ['ADMIN', 'MANAGER', 'CASHIER', 'WAITER'] }))
    );
  }

  getPermissions(role: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/GetPermissions`, { params: { role } }).pipe(
      timeout(3500),
      catchError(err => of({ status: false, role: role, message: err?.message, data: [] }))
    );
  }

  savePermissions(payload: SaveRolePermissionsRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/SavePermissions`, payload).pipe(
      timeout(6000),
      catchError(err => of({ status: false, message: err?.message || 'Server timeout' }))
    );
  }
}
