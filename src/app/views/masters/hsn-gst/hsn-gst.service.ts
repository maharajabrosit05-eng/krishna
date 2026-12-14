import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class HsnGstService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/hsngst');
    super(http, 'hsngst');
  }

  getHsnGstList(): Observable<any> {
    return this.getEndpoint('HSNGSTList');
  }

  getHsnList(): Observable<any> {
    return this.getEndpoint('HSNList');
  }

  getGstList(): Observable<any> {
    return this.getEndpoint('GSTList');
  }

  createHsnGst(data: any): Observable<any> {
    return this.postEndpoint('AddHSNGST', data);
  }

  updateHsnGst(hsnCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateHSNGST/${hsnCode}`, data);
  }

  deleteHsnGst(hsnCode: string): Observable<any> {
    return this.getEndpoint(`DeleteHSNGST/${hsnCode}`);
  }
}
