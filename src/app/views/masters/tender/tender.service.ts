import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class TenderService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/tender');
    super(http, 'tender');
  }

  getTenders(): Observable<any> {
    return this.getEndpoint('TenderList');
  }

  createTender(data: any): Observable<any> {
    return this.postEndpoint('AddTender', data);
  }

  updateTender(tenderCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateTender/${tenderCode}`, data);
  }

  deleteTender(tenderCode: string): Observable<any> {
    return this.getEndpoint(`DeleteTender/${tenderCode}`);
  }
}
