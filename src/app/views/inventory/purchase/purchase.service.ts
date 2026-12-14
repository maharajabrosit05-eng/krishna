import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class PurchaseService {
  private stockBaseUrl = `${environment.apiBaseUrl}/api/stock`;
  private productUrl = `${environment.apiBaseUrl}/api/product/ProductList`;

  constructor(private http: HttpClient) {}

  /** 1. Get Suppliers List */
  getSuppliers(isActive: string = 'A'): Observable<any> {
    return this.http.get<any>(`${this.stockBaseUrl}/supplier/list?isActive=${isActive}`);
  }

  /** 2. Save Purchase / Opening Stock Inward */
  savePurchaseInward(request: any): Observable<any> {
    return this.http.post<any>(`${this.stockBaseUrl}/inward/save`, request);
  }

  /** 3. Get Inward Invoices History */
  getPurchaseInwardList(branchCode: string, fromDate?: string, toDate?: string, supplierCode: string = 'ALL', inwardType?: string): Observable<any> {
    let url = `${this.stockBaseUrl}/inward/list?branchCode=${encodeURIComponent(branchCode)}`;
    if (fromDate) url += `&fromDate=${encodeURIComponent(fromDate)}`;
    if (toDate) url += `&toDate=${encodeURIComponent(toDate)}`;
    if (supplierCode && supplierCode !== 'ALL') url += `&supplierCode=${encodeURIComponent(supplierCode)}`;
    if (inwardType && inwardType !== 'ALL') url += `&inwardType=${encodeURIComponent(inwardType)}`;
    return this.http.get<any>(url);
  }

  /** 4. Get Single Inward Invoice Details by ID or Inward No */
  getPurchaseInwardById(inwardId?: number, inwardNo?: string): Observable<any> {
    let url = `${this.stockBaseUrl}/inward/detail?`;
    if (inwardId) url += `inwardId=${inwardId}&`;
    if (inwardNo) url += `inwardNo=${encodeURIComponent(inwardNo)}&`;
    return this.http.get<any>(url);
  }

  /** 5. Get Real-Time Live Product Stock Balance */
  getProductStockSummary(branchCode: string, searchText?: string, lowStockOnly: boolean = false): Observable<any> {
    let url = `${this.stockBaseUrl}/balance/current?branchCode=${encodeURIComponent(branchCode)}&lowStockOnly=${lowStockOnly}`;
    if (searchText && searchText.trim()) {
      url += `&searchText=${encodeURIComponent(searchText.trim())}`;
    }
    return this.http.get<any>(url);
  }

  /** 6. Get Real-Time Low Stock Alerts */
  getLowStockAlerts(branchCode: string): Observable<any> {
    return this.http.get<any>(`${this.stockBaseUrl}/balance/alerts?branchCode=${encodeURIComponent(branchCode)}`);
  }

  /** 7. Get Available Products from Product Master */
  getProducts(branchCode: string = ''): Observable<any> {
    return this.http.get<any>(this.productUrl);
  }

  /** 8. Get Real-Time Dynamic Next Inward Reference (REF/1.../branchprefix/financial_year) */
  getNextInwardRef(branchCode: string = 'B00001'): Observable<any> {
    return this.http.get<any>(`${this.stockBaseUrl}/inward/next-ref?branchCode=${encodeURIComponent(branchCode)}`);
  }
}

