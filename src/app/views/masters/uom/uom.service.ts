import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({
  providedIn: 'root'
})
export class UomService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/uom');
    super(http, 'uom');
  }

  getuom(): Observable<any> {
    return this.getEndpoint('UOMList');
  }

  createuom(data: any): Observable<any> {
    return this.postEndpoint('AddUOM', data);
  }

  updateuom(UOM_Code: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateUOM/${UOM_Code}`, data);
  }

  deactivateuom(UOM: any): Observable<any> {
    return this.postEndpoint(`UpdateUOM/${UOM.UOM_Code}`, UOM);
  }

  deleteuom(UOM_Code: string): Observable<any> {
    return this.getEndpoint(`DeleteUOM/${UOM_Code}`);
  }
}
