import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class FloorTableService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/floortable');
    super(http, 'floortable');
  }

  getFloorTables(branchCode?: string): Observable<any> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${branchCode}` : '';
    return this.getEndpoint(`FloorTableList${query}`);
  }

  createFloorTable(data: any): Observable<any> {
    return this.postEndpoint('AddFloorTable', data);
  }

  updateFloorTable(tableCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateFloorTable/${tableCode}`, data);
  }

  deleteFloorTable(tableCode: string): Observable<any> {
    return this.getEndpoint(`DeleteFloorTable/${tableCode}`);
  }
}
