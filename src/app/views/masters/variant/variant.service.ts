import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class VariantService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/variant');
    super(http, 'variant');
  }

  getVariants(): Observable<any> {
    return this.getEndpoint('VariantList');
  }

  createVariant(data: any): Observable<any> {
    return this.postEndpoint('AddVariant', data);
  }

  updateVariant(variantCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateVariant/${variantCode}`, data);
  }

  deleteVariant(variantCode: string): Observable<any> {
    return this.getEndpoint(`DeleteVariant/${variantCode}`);
  }
}
