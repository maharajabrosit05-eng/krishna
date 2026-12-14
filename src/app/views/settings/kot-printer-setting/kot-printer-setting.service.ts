import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class KOTPrinterSettingService {
  private baseUrl: string;

  constructor(private http: HttpClient) {
    this.baseUrl = `${environment.apiBaseUrl}/api`;
  }

  // Fetch printer width options list from attributes
  printerWidth(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/printer-width`);
  }

  // Fetch supported printer interface types list from attributes
  printInterface(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/printer-interface`);
  }

  // Fetch ESC/POS printer initialization, cutter, and drawer commands
  ESCPCommand(): Observable<any> {
    return this.http.get(`${this.baseUrl}/attributes/escpos-command`);
  }

  // Fetch all configured KOT printer records for a branch
  getAllKOTPrintList(branchCode: string): Observable<any> {
    return this.http.get(`${this.baseUrl}/kotprintersetting/list/${branchCode}`);
  }

  // Save or update KOT printer settings for a specific kitchen in a branch
  saveKotPrint(branchCode: string, data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/kotprintersetting/${branchCode}`, data);
  }

  Print_Data(postdata: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/print`, postdata);
  }
}
