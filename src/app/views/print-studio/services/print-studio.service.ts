import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { ReceiptLayoutConfig, KOTStationRouting } from '../models/print-studio.model';
import { DEFAULT_RECEIPT_LAYOUT } from '../models/thermal-presets.data';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { sanitizeLayoutForTemplateSave } from '../../../core/printing/branch-print-extras';

@Injectable({
  providedIn: 'root'
})
export class PrintStudioService {
  private baseUrl = `${environment.apiBaseUrl}/api`;

  constructor(
    private http: HttpClient,
    private printAgentService: PrintAgentService
  ) {}

  /**
   * Loads saved thermal templates for branch (Supports both route and query params)
   */
  getTemplates(branchCode: string, documentType = 'receipt'): Observable<any[]> {
    return this.http.get<any>(`${this.baseUrl}/ReceiptTemplate/list/${branchCode}`, {
      params: { docType: documentType }
    }).pipe(
      map(res => (res && res.data) ? res.data : (Array.isArray(res) ? res : [])),
      catchError(() => {
        return this.http.get<any>(`${this.baseUrl}/ReceiptTemplate/list`, {
          params: { branchCode, docType: documentType }
        }).pipe(
          map(res => (res && res.data) ? res.data : (Array.isArray(res) ? res : [])),
          catchError(err => {
            console.warn('[PrintStudio] Fallback to local storage or defaults:', err);
            return of([]);
          })
        );
      })
    );
  }

  clearLegacyLogoCache(branchCode?: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem('Receipt_Logo_DataURL');
      localStorage.removeItem('Receipt_Logo');
      localStorage.removeItem('Branch_Receipt_Logo_B00001');
      if (branchCode) {
        localStorage.removeItem('Branch_Receipt_Logo_' + branchCode);
      }
    } catch {}
  }

  syncActiveLayoutCache(branchCode: string, layout: ReceiptLayoutConfig, documentType = 'Sale bill'): void {
    if (typeof localStorage === 'undefined' || !layout) return;
    try {
      const cleanLayout = sanitizeLayoutForTemplateSave({ ...layout, branchCode: branchCode || layout.branchCode });
      const serialized = JSON.stringify(cleanLayout);
      if (branchCode) {
        localStorage.setItem(`Active_Receipt_Layout_${branchCode}_${documentType}`, serialized);
        if (documentType === 'Sale bill' || documentType === 'receipt') {
          localStorage.setItem('Active_Receipt_Layout_' + branchCode, serialized);
        }
      }
      if (!documentType || documentType === 'Sale bill' || documentType === 'receipt') {
        localStorage.setItem('Active_Receipt_Layout', serialized);
      }
      localStorage.setItem('Active_Receipt_Layout_TS', Date.now().toString());
      this.clearLegacyLogoCache(branchCode);
    } catch {}
  }

  private cloneDefaultLayout(branchCode?: string): ReceiptLayoutConfig {
    const fresh: ReceiptLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
    delete fresh.templateId;
    if (branchCode) fresh.branchCode = branchCode;
    return fresh;
  }

  /**
   * Loads default layout for branch directly from Receipt_Templates DB
   */
  getDefaultTemplate(branchCode: string, documentType = 'receipt'): Observable<ReceiptLayoutConfig> {
    const parseAndSync = (res: any): ReceiptLayoutConfig | null => {
      if (res && res.data && res.data.layout_Json) {
        try {
          const parsed: ReceiptLayoutConfig = JSON.parse(res.data.layout_Json);
          parsed.templateId = res.data.template_Id || res.data.Template_Id || parsed.templateId;
          parsed.branchCode = res.data.branch_Code || res.data.Branch_Code || branchCode;
          parsed.templateName = res.data.template_Name || res.data.Template_Name || parsed.templateName;
          const bnWrap = Array.isArray(parsed.branchHeaderFields)
            ? !!parsed.branchHeaderFields.find((f: any) => f?.id === 'branchName')?.wrap
            : false;
          parsed.header = {
            ...(parsed.header || {}),
            phoneLabel: parsed.header?.phoneLabel || 'Ph',
            storeNameWrap: parsed.header?.storeNameWrap !== undefined ? !!parsed.header.storeNameWrap : bnWrap
          };
          this.syncActiveLayoutCache(branchCode, parsed, documentType);
          return parsed;
        } catch {
          return null;
        }
      }
      return null;
    };

    const readBranchCache = (): ReceiptLayoutConfig => {
      if (typeof localStorage !== 'undefined') {
        const exactKey = `Active_Receipt_Layout_${branchCode}_${documentType}`;
        const saleKey = (documentType === 'Sale bill' || documentType === 'receipt')
          ? `Active_Receipt_Layout_${branchCode}`
          : '';
        const cached = localStorage.getItem(exactKey) || (saleKey ? localStorage.getItem(saleKey) : null);
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (!parsed.branchCode || parsed.branchCode === branchCode) {
              parsed.branchCode = branchCode;
              const bnWrap = Array.isArray(parsed.branchHeaderFields)
            ? !!parsed.branchHeaderFields.find((f: any) => f?.id === 'branchName')?.wrap
            : false;
          parsed.header = {
            ...(parsed.header || {}),
            phoneLabel: parsed.header?.phoneLabel || 'Ph',
            storeNameWrap: parsed.header?.storeNameWrap !== undefined ? !!parsed.header.storeNameWrap : bnWrap
          };
              return parsed;
            }
          } catch {}
        }
      }
      return this.cloneDefaultLayout(branchCode);
    };

    return this.http.get<any>(`${this.baseUrl}/ReceiptTemplate/default/${branchCode}`, {
      params: { docType: documentType, _t: Date.now().toString() }
    }).pipe(
      map(res => parseAndSync(res) ?? this.cloneDefaultLayout(branchCode)),
      catchError(() => of(readBranchCache()))
    );
  }

  /**
   * Saves a template layout JSON into Receipt_Templates table
   * Sends both snake_case and camelCase for 100% C# API compatibility
   */
  saveTemplate(payload: any): Observable<any> {
    const docType = payload.documentType || 'receipt';
    const body = {
      Template_Id: payload.templateId ? String(payload.templateId) : undefined,
      Branch_Code: payload.branchCode,
      Template_Name: payload.templateName,
      Document_Type: docType,
      Paper_Size: payload.paperSize || '80mm',
      Theme_Name: payload.themeName || 'classic',
      Is_Default: payload.isDefault ?? true,
      Layout_Json: payload.layoutJson,
      // camelCase mirror
      templateId: payload.templateId ? String(payload.templateId) : undefined,
      branchCode: payload.branchCode,
      templateName: payload.templateName,
      documentType: docType,
      paperSize: payload.paperSize || '80mm',
      themeName: payload.themeName || 'classic',
      isDefault: payload.isDefault ?? true,
      layoutJson: payload.layoutJson
    };
    if (typeof localStorage !== 'undefined' && payload.layoutJson) {
      try {
        if (payload.branchCode) {
          localStorage.setItem(`Active_Receipt_Layout_${payload.branchCode}_${docType}`, payload.layoutJson);
          if (docType === 'Sale bill' || docType === 'receipt') {
            localStorage.setItem('Active_Receipt_Layout_' + payload.branchCode, payload.layoutJson);
          }
        }
        if (docType === 'Sale bill' || docType === 'receipt') {
          localStorage.setItem('Active_Receipt_Layout', payload.layoutJson);
        }
        // ✅ FIX: Stamp a save timestamp so pos.component can detect layout change and clear stale cache
        localStorage.setItem('Active_Receipt_Layout_TS', Date.now().toString());
      } catch {}
    }
    return this.http.post<any>(`${this.baseUrl}/ReceiptTemplate/save`, body);
  }

  /**
   * Sets a template as default
   */
  setDefaultTemplate(templateId: number, branchCode: string, documentType: string): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/ReceiptTemplate/set-default`, {
      templateId,
      branchCode,
      documentType
    });
  }

  /**
  * Retrieves KOT Kitchen Station Routing list
  */
  getKOTStations(branchCode: string): Observable<KOTStationRouting[]> {
    const getVal = (obj: any, key: string, def: any = ''): any => {
      if (!obj) return def;
      if (obj[key] !== undefined) return obj[key];
      const lo = key.toLowerCase();
      for (const k of Object.keys(obj)) {
        if (k.toLowerCase() === lo) return obj[k];
      }
      return def;
    };

    return this.http.get<any>(`${this.baseUrl}/KOTPrinterSetting/list/${branchCode}`).pipe(
      map(res => {
        const raw = Array.isArray(res) ? res : (res && res.data ? res.data : []);
        return raw.map((item: any) => {
          let rawDetail = getVal(item, 'Interface_Detail', '');
          let parsedDetail: any = {};
          if (rawDetail) {
            try {
              parsedDetail = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail;
            } catch {}
          }

          let iface = getVal(item, 'Printer_Interface') || getVal(item, 'Connection_Type') || 'Printer Driver';
          let ip = String(parsedDetail.IP_Address ?? getVal(item, 'IP_Address') ?? '').trim();
          let port = Number(parsedDetail.Port_Number ?? getVal(item, 'Port_Number') ?? getVal(item, 'Port') ?? 9100) || 9100;
          let driver = String(parsedDetail.Printer_Driver ?? getVal(item, 'Printer_Name') ?? '').trim();

          // Buzzer state: check parsedDetail.Buzzer_Enabled then item.Buzzer_Enabled
          let isBuzzerActive = false;
          const buzzerVal = parsedDetail.Buzzer_Enabled !== undefined ? parsedDetail.Buzzer_Enabled : getVal(item, 'Buzzer_Enabled');
          if (buzzerVal === 1 || buzzerVal === true || buzzerVal === '1' || buzzerVal === 'true') {
            isBuzzerActive = true;
          } else if (buzzerVal === 0 || buzzerVal === false || buzzerVal === '0' || buzzerVal === 'false') {
            isBuzzerActive = false;
          } else {
            isBuzzerActive = false;
          }

          // Auto-cut: check parsedDetail.Auto_Cut then item.Auto_Cut and End_Command
          let isAutoCut = true;
          const cutVal = parsedDetail.Auto_Cut !== undefined ? parsedDetail.Auto_Cut : getVal(item, 'Auto_Cut');
          const endCmd = getVal(item, 'End_Command', 'FullCut-1-GS;V;0');
          if (cutVal === 0 || cutVal === false || cutVal === '0' || cutVal === 'false' || endCmd === 'None') {
            isAutoCut = false;
          }

          // Status: 'A' vs 'D'
          const rawStatus = getVal(item, 'Status') || parsedDetail.Status || 'A';
          const normalizedStatus = (rawStatus === 'D' || rawStatus === 'Inactive' || rawStatus === '0') ? 'D' : 'A';

          const kCode = getVal(item, 'Kitchen_Code');
          const kName = getVal(item, 'Kitchen_Name', 'Kitchen');

          return {
            kitchenCode: kCode,
            kitchenName: kName,
            connectionType: (iface === 'Ethernet' || iface === 'Printer Driver' || iface === 'Bluetooth') ? iface : 'Printer Driver',
            ipAddress: ip,
            port: Number(port) || 9100,
            driverName: driver || '',
            bluetoothName: getVal(item, 'Bluetooth_Name') || parsedDetail.Bluetooth_Name || '',
            bluetoothAddress: getVal(item, 'Bluetooth_Address') || parsedDetail.Bluetooth_Address || '',
            paperWidth: (getVal(item, 'Paper_Width') || parsedDetail.Paper_Width) === '58mm' ? '58mm' : '80mm',
            buzzerEnabled: isBuzzerActive,
            autoCut: isAutoCut,
            status: normalizedStatus,

            // Advanced hardware tuning fields
            startFeedLength: String(getVal(item, 'Start_Feed_Length', '0')),
            endFeedLength: String(getVal(item, 'End_Feed_Length', '2')),
            startCommand: getVal(item, 'Start_Command', 'None'),
            endCommand: endCmd,
            printAsImage: getVal(item, 'Print_As_Image') === '1' || getVal(item, 'Print_As_Image') === 1,
            imagePrintCommand: getVal(item, 'Image_Print_Command', 'BitImageMode-GS;v;0'),
            cashDrawerCommand: 'None',
            testPrintText: getVal(item, 'Test_Print_Text') || `KOT TEST PRINT - ${kName}`,
            noOfPrint: Number(getVal(item, 'No_Of_Print', 1)) || 1,
            isExpanded: false
          } as KOTStationRouting;
        });
      }),
      catchError(() => of([]))
    );
  }

  /**
   * Saves KOT Station setting
   */
  saveKOTStation(station: KOTStationRouting, branchCode: string): Observable<any> {
    const statusVal = (station.status === 'D' || station.status === 'Inactive' || station.status === '0') ? 'D' : 'A';

    const detailObj = {
      Printer_Driver: station.driverName || '',
      IP_Address: station.ipAddress || '',
      Port_Number: Number(station.port) || 9100,
      Bluetooth_Name: station.bluetoothName || '',
      Bluetooth_Address: station.bluetoothAddress || '',
      Buzzer_Enabled: station.buzzerEnabled ? 1 : 0,
      Auto_Cut: station.autoCut ? 1 : 0,
      Paper_Width: station.paperWidth || '80mm',
      Status: statusVal
    };

    const payload = {
      Branch_Code: branchCode,
      Kitchen_Code: station.kitchenCode,
      Kitchen_Name: station.kitchenName,
      Printer_Width: station.paperWidth === '58mm' ? '384' : '576',
      Printer_Interface: station.connectionType,
      Interface_Detail: JSON.stringify(detailObj),
      Start_Feed_Length: String(station.startFeedLength ?? '0'),
      End_Feed_Length: String(station.endFeedLength ?? '2'),
      Start_Command: station.startCommand || 'None',
      End_Command: station.endCommand || (station.autoCut ? 'FullCut-1-GS;V;0' : 'None'),
      Print_As_Image: '0',
      Image_Print_Command: station.imagePrintCommand || 'BitImageMode-GS;v;0',
      Cash_Drawer_Command: 'None',
      Test_Print_Text: station.testPrintText || `KOT TEST PRINT - ${station.kitchenName}`,
      No_Of_Print: Number(station.noOfPrint) || 1,
      Status: statusVal
    };
    return this.http.post<any>(`${this.baseUrl}/KOTPrinterSetting/${branchCode}`, payload);
  }

  /**
   * Saves Receipt Counter setting to database
   */
  saveReceiptCounter(counter: any, branchCode: string): Observable<any> {
    const statusVal = (counter.status === 'D' || counter.status === 'Inactive' || counter.status === '0') ? 'D' : 'A';

    const detailObj = {
      Printer_Driver: counter.driverName || '',
      IP_Address: counter.ipAddress || '',
      Port_Number: Number(counter.port) || 9100,
      Bluetooth_Name: counter.bluetoothName || '',
      Bluetooth_Address: counter.bluetoothAddress || '',
      Auto_Cut: counter.autoCut ? 1 : 0,
      Paper_Width: counter.paperWidth || '80mm-48',
      Status: statusVal
    };

    const payload = {
      Branch_Code: branchCode,
      Till_Code: counter.counterCode,
      Printer_Width: counter.paperWidth === '58mm' ? '384' : (counter.paperWidth === '112mm' ? '832' : (counter.paperWidth === '80mm-42' ? '504' : '576-48')),
      Printer_Interface: counter.connectionType,
      Interface_Detail: JSON.stringify(detailObj),
      Start_Feed_Length: String(counter.startFeedLength ?? '0'),
      End_Feed_Length: String(counter.endFeedLength ?? '2'),
      Start_Command: counter.startCommand || 'None',
      End_Command: counter.endCommand || (counter.autoCut ? 'FullCut-1-GS;V;0' : 'None'),
      Print_As_Image: counter.printAsImage ? '1' : '0',
      Image_Print_Command: counter.imagePrintCommand || 'BitImageMode-GS;v;0',
      Cash_Drawer_Command: counter.cashDrawerCommand || 'None',
      Test_Print_Text: counter.testPrintText || `RECEIPT TEST - ${counter.counterName}`,
      No_Of_Print: Number(counter.noOfPrint) || 1,
      Status: statusVal
    };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('Receipt_Printer_Config_TS', Date.now().toString());
      } catch {}
    }
    return this.http.post<any>(`${this.baseUrl}/receiptprintersetting/${branchCode}/${counter.counterCode}`, payload);
  }

  /**
   * Fetches Receipt Counter settings for a specific branch & till
   */
  getReceiptCounterSetting(branchCode: string, tillCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/receiptprintersetting/${branchCode}/${tillCode}`);
  }

  /**
   * Saves receipt logo directly in Receipt_Templates DB (Base64 DataURL, no S3/R2)
   */
  uploadReceiptLogo(file: File | Blob, templateId: string, branchCode?: string, previousLogoUrl?: string): Observable<any> {
    const formData = new FormData();
    const fileName = (file as File).name || 'receipt-logo.png';
    formData.append('file', file, fileName);
    formData.append('templateId', templateId || '');
    formData.append('branchCode', branchCode || 'B00001');
    if (previousLogoUrl) {
      formData.append('previousLogoUrl', previousLogoUrl);
    }
    return this.http.post<any>(`${this.baseUrl}/ReceiptTemplate/upload-logo`, formData);
  }

  /**
   * Removes receipt logo directly from Receipt_Templates DB (no S3/R2)
   */
  deleteReceiptLogo(templateId: string, branchCode?: string, logoUrl?: string): Observable<any> {
    const tId = encodeURIComponent(templateId || '');
    const bCode = encodeURIComponent(branchCode || 'B00001');
    const lUrl = encodeURIComponent(logoUrl || '');
    return this.http.post<any>(`${this.baseUrl}/ReceiptTemplate/delete-logo?templateId=${tId}&branchCode=${bCode}&logoUrl=${lUrl}`, {});
  }

  /**
   * Sends sample receipt or KOT print to local BOT agent at localhost:8081
   * Supports both 1-Bit Raw Raster Base64 bytes (Ultra-Fast Winspool RAW Bypass) and legacy HTML.
   */
  printSampleReceipt(content: string, printerName?: string, paperSize: '80mm-42' | '80mm-48' | '80mm' | '58mm' | '112mm' = '80mm-48', isRawBase64 = false, config?: any): Observable<any> {
    if (isRawBase64 || content.startsWith('BASE64:')) {
      const b64 = content.startsWith('BASE64:') ? content.substring('BASE64:'.length).trim() : content;
      return this.printAgentService.sendRawBytesToPrintAgent(printerName || 'RP80 PRINTER', b64, 1, config);
    }

    const iface = config?.Printer_Interface || 'Printer Driver';
    let ifaceDetail = JSON.stringify({ Printer_Driver: printerName || 'RP80 PRINTER' });
    if (iface === 'Ethernet') {
      ifaceDetail = JSON.stringify({
        IP_Address: config?.IP_Address || '',
        Port_Number: Number(config?.Port_Number) || 9100
      });
    }

    const paperWidthToken = paperSize === '58mm'
      ? '384'
      : (paperSize === '112mm' ? '832' : (paperSize === '80mm-42' ? '504' : '576-48'));
    const printerConfig = {
      Printer_Width: paperWidthToken,
      Paper_Width: paperSize,
      Printer_Interface: iface,
      Interface_Detail: ifaceDetail,
      Start_Feed_Length: '0',
      End_Feed_Length: '2',
      Start_Command: 'None',
      End_Command: 'FullCut-1-GS;V;0',
      Print_As_Image: '1',
      Image_Print_Command: 'BitImageMode-GS;v;0',
      Cash_Drawer_Command: 'None',
      No_Of_Print: 1
    };

    return this.printAgentService.sendToPrintAgent(content, printerConfig);
  }
}

