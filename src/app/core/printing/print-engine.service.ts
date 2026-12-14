import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PrintAgentService } from '../../shared/services/print-agent.service';
import { DualPrintEngineService } from './engines/dual-print-engine.service';
import { ThermalPrinterConfig, DEFAULT_RECEIPT_CONFIG } from './models/printer-config.model';
import { ReceiptTemplate } from '../../views/settings/receipt-template/models/receipt-template.model';
import {
  PrintInvoiceParams,
  PrintReceiptParams,
  ShiftReportPrintParams,
  KOTPrintParams,
  CancelKOTPrintParams,
  TokenPrintParams,
  PrinterDeviceSetting
} from './models/printing.model';
import {
  buildInvoiceHtml,
  buildReceiptHtml,
  buildShiftReportHtml
} from './builders/receipt-print.builder';
import {
  buildKitchenKOTHtml,
  buildKitchenCancelKOTHtml,
  buildKitchenItemCancelHtml
} from './builders/kot-print.builder';
import { buildTokenHtml } from './builders/token-print.builder';

@Injectable({
  providedIn: 'root'
})
export class PrintEngineService {
  private printAgentService = inject(PrintAgentService);
  private dualPrintEngine = inject(DualPrintEngineService);

  // ── BUILDER METHODS (Pure HTML Generation) ───────────────────────────────────

  buildReceipt(params: PrintReceiptParams, template?: ReceiptTemplate): string {
    return buildReceiptHtml(params, template);
  }

  buildInvoice(params: PrintInvoiceParams, template?: ReceiptTemplate): string {
    return buildInvoiceHtml(params, template);
  }

  buildShiftReport(params: ShiftReportPrintParams): string {
    return buildShiftReportHtml(params);
  }

  buildKOT(params: KOTPrintParams): string {
    return buildKitchenKOTHtml(params);
  }

  buildCancelKOT(params: CancelKOTPrintParams): string {
    return buildKitchenCancelKOTHtml(params);
  }

  buildItemCancelKOT(params: CancelKOTPrintParams): string {
    return buildKitchenItemCancelHtml(params);
  }

  buildToken(params: TokenPrintParams): string {
    return buildTokenHtml(params);
  }

  // ── DISPATCH METHODS (Send directly to Hardware / Windows Print Agent) ───────

  printReceipt(
    params: PrintReceiptParams,
    printer?: PrinterDeviceSetting,
    template?: ReceiptTemplate
  ): Observable<any> {
    const html = this.buildReceipt(params, template);

    // If Dual-Core Direct Engine is active, use high-speed 1-bit raster / native ESC/POS bypass
    const pName = printer?.Printer_Name || printer?.['Printer_Device'] || 'RP80 Printer';
    const config: ThermalPrinterConfig = {
      ...DEFAULT_RECEIPT_CONFIG,
      Printer_Name: pName,
      Paper_Width: (printer?.['Paper_Width'] as any) || '80mm',
      Print_Engine_Mode: (printer?.['Print_Engine_Mode'] as any) || 'DUAL_AUTO'
    };

    return this.dualPrintEngine.printReceipt(params, config, html);
  }

  printKOT(
    params: KOTPrintParams,
    printer?: PrinterDeviceSetting
  ): Observable<any> {
    const html = this.buildKOT(params);

    const pName = printer?.Printer_Name || printer?.['Printer_Device'] || 'RP80 Printer';
    const config: ThermalPrinterConfig = {
      ...DEFAULT_RECEIPT_CONFIG,
      Printer_Target: 'KOT',
      Printer_Name: pName,
      Paper_Width: (printer?.['Paper_Width'] as any) || '80mm',
      Print_Engine_Mode: (printer?.['Print_Engine_Mode'] as any) || 'DUAL_AUTO'
    };

    return this.dualPrintEngine.printKOT(params, config, html);
  }

  printCancelKOT(
    params: CancelKOTPrintParams,
    printer?: PrinterDeviceSetting
  ): Observable<any> {
    const html = this.buildCancelKOT(params);
    return this.printAgentService.sendToPrintAgent(html, printer);
  }

  printItemCancelKOT(
    params: CancelKOTPrintParams,
    printer?: PrinterDeviceSetting
  ): Observable<any> {
    const html = this.buildItemCancelKOT(params);
    return this.printAgentService.sendToPrintAgent(html, printer);
  }

  printToken(
    params: TokenPrintParams,
    printer?: PrinterDeviceSetting
  ): Observable<any> {
    const html = this.buildToken(params);
    return this.printAgentService.sendToPrintAgent(html, printer);
  }
}

