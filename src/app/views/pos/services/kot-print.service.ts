import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PrintEngineService } from '../../../core/printing/print-engine.service';
import { KOTPrintParams, CancelKOTPrintParams, PrinterDeviceSetting } from '../../../core/printing/models/printing.model';

@Injectable({
  providedIn: 'root'
})
export class KotPrintService {
  private printEngine = inject(PrintEngineService);

  /**
   * Dispatches a KOT order print job to physical kitchen printer.
   */
  printKOT(params: KOTPrintParams, printer?: PrinterDeviceSetting): Observable<any> {
    return this.printEngine.printKOT(params, printer);
  }

  /**
   * Dispatches a Cancel Bill KOT print job to physical kitchen printer.
   */
  printCancelKOT(params: CancelKOTPrintParams, printer?: PrinterDeviceSetting): Observable<any> {
    return this.printEngine.printCancelKOT(params, printer);
  }

  /**
   * Dispatches a Cancel Item KOT print job to physical kitchen printer.
   */
  printItemCancelKOT(params: CancelKOTPrintParams, printer?: PrinterDeviceSetting): Observable<any> {
    return this.printEngine.printItemCancelKOT(params, printer);
  }
}
