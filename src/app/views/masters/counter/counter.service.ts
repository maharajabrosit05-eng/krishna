import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class CounterService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/counter');
    super(http, 'counter');
  }

  getCounters(branchCode?: string): Observable<any> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${branchCode}` : '';
    return this.getEndpoint(`CounterList${query}`);
  }

  createCounter(data: any): Observable<any> {
    return this.postEndpoint('AddCounter', data);
  }

  updateCounter(counterCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateCounter/${counterCode}`, data);
  }

  deleteCounter(counterCode: string): Observable<any> {
    return this.getEndpoint(`DeleteCounter/${counterCode}`);
  }

  getCounterByCode(counterCode: string): Observable<any> {
    return this.getEndpoint(`GetCounterByCode/${counterCode}`);
  }
}
