import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class CategoryService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'category');
  }

  getCategories(): Observable<any> {
    return this.getEndpoint('CategoryList');
  }

  createCategory(data: any): Observable<any> {
    return this.postEndpoint('AddCategory', data);
  }

  updateCategory(categoryCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateCategory/${categoryCode}`, data);
  }

  deleteCategory(categoryCode: string): Observable<any> {
    return this.getEndpoint(`DeleteCategory/${categoryCode}`);
  }
}
