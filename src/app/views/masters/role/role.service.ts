import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({
  providedIn: 'root'
})
export class RoleService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/role');
    super(http, 'role');
  }

  getRoles(): Observable<any> {
    return this.getEndpoint('RoleList');
  }

  createRole(data: any): Observable<any> {
    return this.postEndpoint('AddRole', data);
  }

  updateRole(roleCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateRole/${roleCode}`, data);
  }

  deactivateRole(role: any): Observable<any> {
    return this.postEndpoint(`UpdateRole/${role.Role_Code}`, role);
  }

  deleteRole(roleCode: string): Observable<any> {
    return this.getEndpoint(`DeleteRole/${roleCode}`);
  }
}
