import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { RawCategoryModel, RawCategorySaveRequest } from './models/raw-category.model';

@Injectable({ providedIn: 'root' })
export class RawCategoryService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/raw-category`;

  constructor(private http: HttpClient) {}

  getRawCategories(isActive: string = 'A'): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/list?isActive=${isActive}`);
  }

  saveRawCategory(request: RawCategorySaveRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, request);
  }

  deleteRawCategory(categoryCode: string, userName: string = 'Admin'): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/delete/${encodeURIComponent(categoryCode)}?userName=${encodeURIComponent(userName)}`, {});
  }
}
