import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class RateUpdateService extends BaseCrudService {

  constructor(http: HttpClient) {
    super(http, 'rateupdate');
  }

  /** Load all products with their branch rate grid for a specific branch */
  getRateList(branchCode: string): Observable<any> {
    return this.getEndpoint('GetRateList?branchCode=' + encodeURIComponent(branchCode));
  }

  /** Bulk upsert rates (branch + area type) */
  bulkUpdate(rates: any[], updatedBy: string): Observable<any> {
    return this.postEndpoint('BulkUpdate', { Rates: rates, UpdatedBy: updatedBy });
  }

  /** Reset selected products back to base master price */
  resetToBase(branchCode: string, productCodes: string[], areaType: string, updatedBy: string): Observable<any> {
    return this.postEndpoint('ResetToBase', {
      Branch_Code:   branchCode,
      Product_Codes: productCodes,
      Area_Type:     areaType,
      Updated_By:    updatedBy
    });
  }
}
