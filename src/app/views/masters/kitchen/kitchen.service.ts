import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class KitchenService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/kitchen');
    super(http, 'kitchen');
  }

  getKitchens(branchCode?: string): Observable<any> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${branchCode}` : '';
    return this.getEndpoint(`KitchenList${query}`);
  }

  createKitchen(data: any): Observable<any> {
    return this.postEndpoint('AddKitchen', data);
  }

  updateKitchen(kitchenCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateKitchen/${kitchenCode}`, data);
  }

  deleteKitchen(kitchenCode: string): Observable<any> {
    return this.getEndpoint(`DeleteKitchen/${kitchenCode}`);
  }
}
