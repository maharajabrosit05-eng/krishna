import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class ProductGroupService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'productgroup');
  }

  getGroups(): Observable<any> {
    return this.getEndpoint('GroupList').pipe(
      catchError(() => of({ status: true, data: [] }))
    );
  }

  getGroupsByCategory(categoryCode: string): Observable<any> {
    return this.getEndpoint(`GroupByCategoryId/${categoryCode}`).pipe(
      catchError(() => of({ status: true, data: [] }))
    );
  }

  createGroup(data: any): Observable<any> {
    return this.postEndpoint('AddProductGroup', data);
  }

  updateGroup(groupCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateProductGroup/${groupCode}`, data);
  }

  deleteGroup(groupCode: string): Observable<any> {
    return this.getEndpoint(`DeleteProductGroup/${groupCode}`);
  }
}
