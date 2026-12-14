import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class ProductService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/product');
    super(http, 'product');
  }

  getProducts(branchCode?: string): Observable<any> {
    const url = branchCode ? `ProductList?branchCode=${encodeURIComponent(branchCode)}` : 'ProductList';
    return this.getEndpoint(url);
  }

  getAvailableProducts(): Observable<any> {
    return this.getEndpoint('AvailableProductList');
  }

  getProductByCode(code: string): Observable<any> {
    return this.getEndpoint(`ProductByCode/${code}`);
  }

  createProduct(data: any, duplicateCriteria?: string, duplicateAction?: string): Observable<any> {
    let endpoint = 'AddProduct';
    const params: string[] = [];
    if (duplicateCriteria) params.push(`duplicateCriteria=${encodeURIComponent(duplicateCriteria)}`);
    if (duplicateAction) params.push(`duplicateAction=${encodeURIComponent(duplicateAction)}`);
    if (params.length > 0) endpoint += `?${params.join('&')}`;
    return this.postEndpoint(endpoint, data);
  }

  bulkImportCommit(payload: any): Observable<any> {
    return this.postEndpoint('BulkImportCommit', payload);
  }

  updateProduct(code: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateProduct/${code}`, data);
  }

  deleteProduct(code: string): Observable<any> {
    return this.getEndpoint(`DeleteProduct/${code}`);
  }

  uploadProductImage(file: Blob | File, productCode: string, previousImageUrl?: string): Observable<any> {
    const formData = new FormData();
    const fileName = (file instanceof File && file.name) ? file.name : `${productCode || 'prod'}_${Date.now()}.jpg`;
    formData.append('file', file, fileName);
    formData.append('productCode', productCode || 'NEW');
    if (previousImageUrl) {
      formData.append('previousImageUrl', previousImageUrl);
    }
    return this.http.post(`${this.resolvedApiUrl}/UploadProductImage`, formData);
  }

  deleteProductImage(productCode: string, imageUrl: string): Observable<any> {
    const pCode = encodeURIComponent(productCode || '');
    const imgUrl = encodeURIComponent(imageUrl || '');
    return this.http.post(`${this.resolvedApiUrl}/DeleteProductImage?productCode=${pCode}&imageUrl=${imgUrl}`, {});
  }

  getStorageUsage(): Observable<any> {
    return this.getEndpoint('GetStorageUsage');
  }
}
