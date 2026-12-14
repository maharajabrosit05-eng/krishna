import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ReceiptPrinterSettingService {
  private baseUrl: string;

  constructor(private http: HttpClient) {
    this.baseUrl = `${environment.apiBaseUrl}/api`;
  }

  // Fetch the list of available printer width options from backend
  printerWidth(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/printer-width`);
  }

  // Fetch all supported printing interface connection types (e.g. Ethernet, Driver, BT)
  printInterface(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/printer-interface`);
  }

  // Get start/end cutter and cash drawer ESC/POS control commands
  ESCPCommand(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/escpos-command`);
  }

  // Fetch saved printer configurations for a specific till counter in a branch
  getAllPrintReceipt(branchCode: string, tillCode: string): Observable<any> {
    return this.http.get(`${this.baseUrl}/receiptprintersetting/${branchCode}/${tillCode}`);
  }

  // Save or update receipt printer configuration parameters for a till counter in a branch
  savePrintReceipt(branchCode: string, tillCode: string, data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/receiptprintersetting/${branchCode}/${tillCode}`, data);
  }

  Print_Data(postdata: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/print`, postdata);
  }
}
