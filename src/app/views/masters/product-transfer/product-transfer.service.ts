import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';
import { BulkBranchMappingPayload } from './models/product-transfer.model';

@Injectable({ providedIn: 'root' })
export class ProductTransferService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'product');
  }

  /** Load products with branch assignments grid */
  getBranchMappingGrid(categoryCode?: string, searchText?: string): Observable<any> {
    const params: string[] = [];
    if (categoryCode) params.push(`categoryCode=${encodeURIComponent(categoryCode)}`);
    if (searchText) params.push(`searchText=${encodeURIComponent(searchText)}`);
    const query = params.length > 0 ? `BranchMappingGrid?${params.join('&')}` : 'BranchMappingGrid';
    return this.getEndpoint(query);
  }

  /** Bulk save product-branch mapping assignments */
  bulkSaveBranchMapping(payload: BulkBranchMappingPayload): Observable<any> {
    return this.postEndpoint('BulkSaveBranchMapping', payload);
  }
}
