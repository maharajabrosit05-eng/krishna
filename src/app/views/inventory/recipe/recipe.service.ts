import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { RecipeSaveRequest } from './models/recipe.model';

@Injectable({ providedIn: 'root' })
export class RecipeService {
  private baseUrl = `${environment.apiBaseUrl}/api/inventory/recipe`;

  constructor(private http: HttpClient) {}

  getAllRecipes(categoryCode: string = 'ALL', isActive: string = 'A'): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/list?categoryCode=${categoryCode}&isActive=${isActive}`);
  }

  getProductRecipe(productCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/get-by-product/${productCode}`);
  }

  saveRecipe(request: RecipeSaveRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/save`, request);
  }

  deleteRecipe(productCode: string, userName: string = 'Admin'): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/delete/${productCode}?userName=${userName}`, {});
  }
}
