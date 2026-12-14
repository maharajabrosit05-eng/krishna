import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { DualPrintEngineService } from '../../../core/printing/engines/dual-print-engine.service';
import { PrintReceiptParams } from '../../../core/printing/models/printing.model';
import { ReceiptPrinterSettingService } from '../../settings/receipt-printer-setting/receipt-printer-setting.service';
import { PrintStudioService } from '../../print-studio/services/print-studio.service';
import { DEFAULT_RECEIPT_LAYOUT } from '../../print-studio/models/thermal-presets.data';
import {
  DeliveryCancelWaitingRequest,
  DeliveryDispatchPreBillRequest,
  DeliveryMarkBilledRequest,
  DeliveryOrderItem,
  DeliveryOrderSummary,
  DeliverySendToKotRequest,
  SaveWaitingDeliveryRequest
} from '../models/delivery-order.model';

function readCaseInsensitive(obj: any, key: string, defaultVal: any = undefined): any {
  if (!obj) return defaultVal;
  if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === lk && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return defaultVal;
}

@Injectable({
  providedIn: 'root'
})
export class DeliveryOrderService {
  private readonly apiBase = `${environment.apiBaseUrl}/api/delivery-order`;
  private dualPrintEngine = inject(DualPrintEngineService);
  private receiptPrinterSettingService = inject(ReceiptPrinterSettingService);
  private printStudioService = inject(PrintStudioService);

  constructor(private http: HttpClient) {}

  saveWaitingOrder(payload: SaveWaitingDeliveryRequest): Observable<any> {
    return this.http.post(`${this.apiBase}/SaveWaitingOrder`, payload);
  }

  getOrders(branchCode: string, status: string = 'ALL'): Observable<any> {
    return this.http.get(
      `${this.apiBase}/List?branchCode=${encodeURIComponent(branchCode)}&status=${encodeURIComponent(status)}`
    );
  }

  getOrderById(deliveryId: number): Observable<any> {
    return this.http.get(`${this.apiBase}/GetById/${deliveryId}`);
  }

  sendToKOT(payload: DeliverySendToKotRequest): Observable<any> {
    return this.http.post(`${this.apiBase}/SendToKOT`, payload);
  }

  markDispatchedPreBill(payload: DeliveryDispatchPreBillRequest): Observable<any> {
    return this.http.post(`${this.apiBase}/MarkDispatchedPreBill`, payload);
  }

  cancelWaiting(payload: DeliveryCancelWaitingRequest): Observable<any> {
    return this.http.post(`${this.apiBase}/CancelWaiting`, payload);
  }

  markBilled(payload: DeliveryMarkBilledRequest): Observable<any> {
    return this.http.post(`${this.apiBase}/MarkBilled`, payload);
  }

  private resolveActiveBranch(order?: DeliveryOrderSummary): string {
    const fromOrder = String(order?.Branch_Code || '').trim();
    if (fromOrder) return fromOrder;
    if (typeof localStorage !== 'undefined') {
      const stored =
        localStorage.getItem('POS_Branch_Code') ||
        localStorage.getItem('Branch_Code') ||
        localStorage.getItem('selectedBranchCode') ||
        localStorage.getItem('branchCode');
      if (stored && stored.trim() && stored.trim().toUpperCase() !== 'ALL') {
        return stored.trim();
      }
    }
    return 'B00001';
  }

  private resolveActiveTill(): string {
    if (typeof localStorage !== 'undefined') {
      const storedTill = (
        localStorage.getItem('Till_Code') ||
        localStorage.getItem('till_code') ||
        localStorage.getItem('selected_till_code') ||
        ''
      ).trim();
      if (storedTill && storedTill.toUpperCase() !== 'DEFAULT' && storedTill.toUpperCase() !== 'C0000') {
        return storedTill;
      }
    }
    return 'C00001';
  }

  private getCachedLayoutFallback(branchCode: string): any {
    if (typeof localStorage !== 'undefined') {
      const raw =
        localStorage.getItem('Active_Receipt_Layout_' + branchCode) ||
        localStorage.getItem('Active_Receipt_Layout');
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.items) return parsed;
        } catch {}
      }
    }
    return JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
  }

  /**
   * Builds normalized PrintReceiptParams for Delivery Pre-Bill / Reprint Pre-Bill.
   */
  buildDeliveryPreBillParams(
    order: DeliveryOrderSummary,
    items: DeliveryOrderItem[],
    branchName: string,
    printerSetting?: any,
    layout?: any,
    isReprint: boolean = false
  ): PrintReceiptParams {
    const branchCode = this.resolveActiveBranch(order);
    const nowStr = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    const subTotal = Number(order.Sub_Total || 0);
    const dlvCharge = Number(order.Delivery_Charge || 0);
    const taxAmt = Number(order.Tax_Amount || 0);
    const netAmt = Number(order.Net_Amount || subTotal + dlvCharge + taxAmt);

    let storedBranch: any = undefined;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('POS_ACTIVE_BRANCH') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const parsedCode = String(parsed?.Branch_Code || parsed?.branchCode || '').trim();
        if (!parsedCode || parsedCode === branchCode) {
          storedBranch = parsed;
        }
      }
    } catch {}

    let autoCutVal: any = readCaseInsensitive(printerSetting, 'Auto_Cut', undefined);
    if (autoCutVal === undefined && printerSetting?.Interface_Detail) {
      try {
        const parsed = typeof printerSetting.Interface_Detail === 'string'
          ? JSON.parse(printerSetting.Interface_Detail)
          : printerSetting.Interface_Detail;
        if (parsed && parsed.Auto_Cut !== undefined) autoCutVal = parsed.Auto_Cut;
        else if (parsed && parsed.Auto_Cut_Paper !== undefined) autoCutVal = parsed.Auto_Cut_Paper;
      } catch {}
    }
    const isAutoCutOff = autoCutVal === 0 || autoCutVal === false || autoCutVal === '0' || autoCutVal === 'false';
    const rawEndFeed = readCaseInsensitive(printerSetting, 'End_Feed_Length', '2');
    const feedLines = Number(rawEndFeed) >= 0 && String(rawEndFeed).trim() !== '' ? Number(rawEndFeed) : 2;
    const endCmd = String(readCaseInsensitive(printerSetting, 'End_Command', '') || '').trim();

    return {
      slipKind: 'PRE_BILL',
      documentTitle: 'DELIVERY PRE-BILL',
      documentSubtitle: 'PAYMENT PENDING',
      hidePayment: true,
      isReprint,
      branchCode,
      orderNo: order.Delivery_No || '',
      kotNo: order.KOT_No || undefined,
      orderType: order.Fulfillment_Mode === 'PICKUP' ? 'PICKUP' : 'DELIVERY',
      dateStr: nowStr,
      driverName: order.Delivery_Boy_Name || undefined,
      driverPhone: order.Delivery_Boy_Phone || undefined,
      customer: order.Customer_Name || '',
      customerPhone: order.Mobile_No || '',
      deliveryAddress: order.Delivery_Address || '',
      remarks: order.Remarks || '',
      tableName: '',
      waiterName: '',
      cart: (items || []).map(it => ({
        Product_Name: it.Product_Name,
        Variant_Name: it.Variant_Name,
        qty: Number(it.Qty || 0),
        Selling_Price: Number(it.Rate || 0),
        rate: Number(it.Rate || 0),
        Total_Amount: Number(it.Amount || 0)
      })) as any,
      subTotal,
      deliveryCharge: dlvCharge,
      gstAmount: taxAmt,
      receiptServiceCharge: 0,
      receiptGrandTotal: netAmt,
      receiptCashPaid: 0,
      receiptChangeDue: 0,
      totalLabel: 'COLLECT AMOUNT:',
      autoCut: !isAutoCutOff,
      feedLinesBeforeCut: feedLines,
      endCommand: endCmd,
      customFooterLines: [
        'Collect Cash / UPI on Delivery.',
        'Official Tax Receipt issued after settlement.'
      ],
      branchProfile: {
        branchData: storedBranch,
        restaurantName: String(branchName || storedBranch?.Branch_Name || 'SMART POS').trim(),
        addressLine1: String(storedBranch?.Address || '').trim(),
        phone: String(storedBranch?.Phone_No || '').trim(),
        mobile: String(storedBranch?.Mobile_No || '').trim(),
        gstin: String(storedBranch?.GST_UIN || '').trim(),
        headerText: String(storedBranch?.Header || '').trim(),
        footerText: String(storedBranch?.Footer || '').trim(),
        logoUrl: layout?.logo?.dataUrl || layout?.logo?.logoUrl || ''
      } as any
    };
  }

  /**
   * Builds thermal Pre-Bill / Delivery Dispatch Slip HTML via the single Print Engine.
   */
  buildDeliveryPreBillHtml(
    order: DeliveryOrderSummary,
    items: DeliveryOrderItem[],
    branchName: string,
    isReprint: boolean = false
  ): string {
    const branchCode = this.resolveActiveBranch(order);
    const layout = this.getCachedLayoutFallback(branchCode);
    const params = this.buildDeliveryPreBillParams(order, items, branchName, undefined, layout, isReprint);
    return this.dualPrintEngine.buildReceiptHtml(params, undefined, layout);
  }

  /**
   * Dispatches Delivery Pre-Bill or Reprint Pre-Bill silently to the active counter's
   * configured thermal printer via DualPrintEngineService (no popup window).
   */
  printDeliveryPreBill(
    order: DeliveryOrderSummary,
    items: DeliveryOrderItem[],
    branchName: string,
    isReprint: boolean = false
  ): Observable<any> {
    const branch = this.resolveActiveBranch(order);
    const till = this.resolveActiveTill();

    return forkJoin({
      printerRes: this.receiptPrinterSettingService.getAllPrintReceipt(branch, till),
      layout: this.printStudioService.getDefaultTemplate(branch, 'Sale bill').pipe(
        catchError(() => of(this.getCachedLayoutFallback(branch)))
      )
    }).pipe(
      switchMap(({ printerRes, layout }) => {
        const rawSetting = printerRes && printerRes.data && (Array.isArray(printerRes.data) ? printerRes.data[0] : printerRes.data);
        if (!rawSetting) {
          throw new Error(`Printer is not configured for counter "${till}". Please configure it in Print Studio.`);
        }

        const iface = String(readCaseInsensitive(rawSetting, 'Printer_Interface', 'Printer Driver') || 'Printer Driver').trim();
        let ifaceDetailStr = readCaseInsensitive(rawSetting, 'Interface_Detail', '');
        let pName = String(readCaseInsensitive(rawSetting, 'Printer_Name', '') || readCaseInsensitive(rawSetting, 'Printer_Device', '') || '').trim();
        let ipAddress = String(readCaseInsensitive(rawSetting, 'IP_Address', '') || '').trim();
        let portNumber = Number(readCaseInsensitive(rawSetting, 'Port_Number', readCaseInsensitive(rawSetting, 'Port', 9100))) || 9100;
        let status = String(readCaseInsensitive(rawSetting, 'Status', 'A') || 'A').trim();
        let parsedDetail: any = null;

        if (ifaceDetailStr) {
          try {
            parsedDetail = typeof ifaceDetailStr === 'string' ? JSON.parse(ifaceDetailStr) : ifaceDetailStr;
            if (parsedDetail?.Printer_Driver && !pName) pName = String(parsedDetail.Printer_Driver).trim();
            if (parsedDetail?.IP_Address && !ipAddress) ipAddress = String(parsedDetail.IP_Address).trim();
            if (parsedDetail?.Port_Number) portNumber = Number(parsedDetail.Port_Number) || 9100;
            if (parsedDetail?.Status) status = String(parsedDetail.Status).trim();
          } catch {}
        }

        if (status === 'D' || status === 'Inactive' || status === '0') {
          throw new Error(`Printer for counter "${till}" is deactivated in Print Studio.`);
        }

        const ifaceLower = iface.toLowerCase();
        const hasValidTarget =
          ((ifaceLower === 'printer driver' || ifaceLower === 'driver') && !!pName && pName.toLowerCase() !== 'none' && pName.toLowerCase() !== 'null') ||
          ((ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') && !!ipAddress) ||
          (ifaceLower === 'bluetooth' && !!(readCaseInsensitive(rawSetting, 'Bluetooth_Name') || readCaseInsensitive(rawSetting, 'Bluetooth_Address') || parsedDetail?.Bluetooth_Name || parsedDetail?.Bluetooth_Address));

        if (!hasValidTarget) {
          throw new Error(`Printer is not configured for counter "${till}". Please assign a printer in Print Studio.`);
        }

        if ((ifaceLower === 'printer driver' || ifaceLower === 'driver') && pName && (!ifaceDetailStr || ifaceDetailStr === '{}')) {
          ifaceDetailStr = JSON.stringify({ Printer_Driver: pName });
        } else if ((ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') && ipAddress && (!ifaceDetailStr || ifaceDetailStr === '{}')) {
          ifaceDetailStr = JSON.stringify({ IP_Address: ipAddress, Port_Number: portNumber });
        }

        const activeLayout = layout && layout.items ? layout : this.getCachedLayoutFallback(branch);
        const normalizedSetting = {
          ...rawSetting,
          Printer_Name: pName,
          Printer_Interface: iface,
          Interface_Detail: ifaceDetailStr,
          IP_Address: ipAddress,
          Port_Number: portNumber,
          Printer_Width: readCaseInsensitive(rawSetting, 'Printer_Width', activeLayout?.paperSize || '80mm-48'),
          Paper_Width: readCaseInsensitive(rawSetting, 'Printer_Width', activeLayout?.paperSize || '80mm-48'),
          No_Of_Print: Number(readCaseInsensitive(rawSetting, 'No_Of_Print', 1)) || 1
        };

        const receiptParams = this.buildDeliveryPreBillParams(
          order,
          items,
          branchName,
          normalizedSetting,
          activeLayout,
          isReprint
        );

        return this.dualPrintEngine.printDocument({
          type: 'PRE_BILL',
          params: receiptParams,
          config: normalizedSetting,
          layoutConfig: activeLayout
        });
      })
    );
  }
}
