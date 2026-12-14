import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { shareReplay } from 'rxjs/operators';
import { environment } from '../../../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ReceiptTemplateService {
  // Local API Base URL for testing (Swagger: https://localhost:7008/swagger/index.html)
  private baseUrl: string;
  private templateCache = new Map<string, Observable<any>>();

  constructor(private http: HttpClient) {
    this.baseUrl = `${environment.apiBaseUrl}/api`;
  }

  getReceiptTemp(branchCode: string, tillCode: string): Observable<any> {
    const key = `${branchCode}_${tillCode}`;
    if (this.templateCache.has(key)) {
      return this.templateCache.get(key)!;
    }

    const request$ = this.http.get(`${this.baseUrl}/receiptsetting/${branchCode}/${tillCode}`).pipe(
      shareReplay(1)
    );

    this.templateCache.set(key, request$);
    return request$;
  }

  saveReceiptTemp(branchCode: string, tillCode: string, data: any): Observable<any> {
    const key = `${branchCode}_${tillCode}`;
    this.templateCache.delete(key);
    return this.http.post(`${this.baseUrl}/receiptsetting/${branchCode}/${tillCode}`, data);
  }

  getTillsDropdown(): Observable<any> {
    return this.http.get(`${this.baseUrl}/till/TillDropdown`);
  }
}
