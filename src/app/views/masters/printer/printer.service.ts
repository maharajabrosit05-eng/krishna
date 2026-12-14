import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class PrinterService extends BaseCrudService {
  constructor(http: HttpClient) {
   // super(http, 'https://smartposapi.brositecom.com/api/printer');
    super(http, 'printer');
  }

  getPrinters(branchCode?: string): Observable<any> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${branchCode}` : '';
    return this.getEndpoint(`PrinterList${query}`);
  }

  createPrinter(data: any): Observable<any> {
    return this.postEndpoint('AddPrinter', data);
  }

  updatePrinter(printerCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdatePrinter/${printerCode}`, data);
  }

  deletePrinter(printerCode: string): Observable<any> {
    return this.getEndpoint(`DeletePrinter/${printerCode}`);
  }

  getPrinterWidths(): Observable<any> {
    const attrUrl = this.resolvedApiUrl.replace('/printer', '/attributes');
    return this.http.get(`${attrUrl}/printer-width`);
  }

  getPrinterInterfaces(): Observable<any> {
    const attrUrl = this.resolvedApiUrl.replace('/printer', '/attributes');
    return this.http.get(`${attrUrl}/printer-interface`);
  }
}
