import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';
import { BulkBarcodeUpdateRequest } from './models/barcode-update.model';

@Injectable({ providedIn: 'root' })
export class BarcodeUpdateService extends BaseCrudService {

  constructor(http: HttpClient) {
    super(http, 'barcodeupdate');
  }

  /** Load all products with their current Base Short Name and Barcode */
  getBarcodeList(): Observable<any> {
    return this.getEndpoint('GetBarcodeList');
  }

  /** Bulk update Short_Name and Barcode in M_ProductMaster */
  bulkUpdate(items: any[], updatedBy: string): Observable<any> {
    const payload: BulkBarcodeUpdateRequest = {
      Items: items,
      UpdatedBy: updatedBy
    };
    return this.postEndpoint('BulkUpdate', payload);
  }
}
