import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable, from, throwError, of } from "rxjs";
import { tap, switchMap, map, catchError } from "rxjs/operators";
import { ThermalRasterizer } from "../../core/printing/engines/thermal-rasterizer";
import { resolvePaperProfile, extractCounterPaperSize } from "../../core/printing/engines/escpos-builder";
import { ElectronSpoolerService } from "../../core/printing/electron-spooler.service";

/**
 * PrintAgentService
 *
 * CORRECT ARCHITECTURE (matching seniors' flow):
 *
 *   Angular → POST directly to localhost:8081/api/print (BOT-Print-Service.exe)
 *           → BOT exe renders HTML via HtmlRenderer.dll (Print_As_Image=1)
 *           → ESC/POS bytes sent to Thermal Printer via Printer Driver
 *
 * NOTE: We do NOT route through the cloud API for printing.
 * Cloud API (suprabathamrestaurantapi.brositecom.com) runs on a remote server,
 * so it CANNOT reach the customer's local localhost:8081.
 * The frontend must POST directly to the local BOT agent exe.
 */
@Injectable({ providedIn: "root" })
export class PrintAgentService {
  private electronSpooler = inject(ElectronSpoolerService);

  /** Default port matches BOT-Print-Service HttpServerPort config */
  private readonly DEFAULT_HTTP_PORT = "8081";
  private readonly DEFAULT_HTTPS_PORT = "8082";

  constructor(private http: HttpClient) {
    // Automatically correct legacy ports in printPreference to match BOT Print Service default port (8081)
    const stored = localStorage.getItem("printPreference");
    if (stored) {
      try {
        const pref = JSON.parse(stored);
        if (pref && (pref.defaultHttpHostNumber === '8080' || pref.defaultHttpHostNumber === '8083')) {
          pref.defaultHttpHostNumber = '8081';
          localStorage.setItem("printPreference", JSON.stringify(pref));
        }
      } catch (e) {
        // Ignore parse errors
      }
    }
  }

  /**
   * Returns the LOCAL BOT-Print-Service agent URL from localStorage (printPreference),
   * or falls back to http://localhost:8081/api/print.
   * This is the direct endpoint on the customer's local machine.
   */
  private getAgentUrl(): string {
    const stored = localStorage.getItem("printPreference");
    if (stored) {
      try {
        const pref = JSON.parse(stored);
        const type = pref.defaultHttpType || "http";
        if (type === "https") {
          const host = pref.defaultHttpsHost || "localhost";
          const port = pref.defaultHttpsHostNumber || this.DEFAULT_HTTPS_PORT;
          return `https://${host}:${port}/api/print`;
        }
        const host = pref.defaultHttpLocalHost || "localhost";
        const port = pref.defaultHttpHostNumber || this.DEFAULT_HTTP_PORT;
        return `http://${host}:${port}/api/print`;
      } catch {
        // Ignore parse errors, fall through to default
      }
    }
    return `http://localhost:${this.DEFAULT_HTTP_PORT}/api/print`;
  }

  /**
   * Sends an HTML receipt/KOT/token string DIRECTLY to the local BOT-Print-Service exe.
   * The BOT exe renders the HTML via HtmlRenderer.dll and prints via Printer Driver.
   *
   * @param htmlContent    Full HTML string of the receipt/KOT/token
   * @param printerConfig  Printer settings object from API (must have valid Interface_Detail)
   */
  sendToPrintAgent(htmlContent: string, printerConfig: any): Observable<any> {
    const getVal = (obj: any, key: string, def: any = ''): any => {
      if (!obj) return def;
      if (obj[key] !== undefined) return obj[key];
      const lo = key.toLowerCase();
      for (const k of Object.keys(obj)) {
        if (k.toLowerCase() === lo) return obj[k];
      }
      return def;
    };

    const agentUrl = this.getAgentUrl();

    // ── Clean HTML before sending to BOT exe ─────────────────────────────────
    // BOT-Print-Service exe has a ~150KB body size limit.
    // Receipt HTML can be 200KB+ due to:
    //   1. Base64 embedded logo images (can be 200KB+ alone!)
    //   2. Angular _ngcontent scoping attributes on every element
    //   3. Angular HTML comments (<!--bindings={}-->)
    // Token print (3KB) works fine; Receipt (262KB) was causing 400 Bad Request.
    let cleanHtml = htmlContent;

    // 1. Handle base64 logo: Keep custom logos (< 150KB chars)
    const imgRegex = /<img([\s\S]*?)src=["'](data:image\/[^;]+;base64,([\s\S]*?))["']([\s\S]*?)>/gi;

    // FIX: Preserve small logos with a temp placeholder BEFORE step 2 strip runs.
    // Previously small logos were kept in step 1 but step 2's second regex
    // stripped ALL base64 src attributes including the kept ones — resulting in blank logo on print.
    const preservedLogos: string[] = [];
    const LOGO_PLACEHOLDER_PREFIX = '__KEPT_LOGO_BASE64_';

    cleanHtml = cleanHtml.replace(imgRegex, (match, prefix, base64Data, rawBase64, suffix) => {
      const cleanData = base64Data.replace(/[\r\n\s]/g, '');
      if (cleanData.length < 150000) {
        // Preserve small logo: replace with a temp placeholder to protect from step 2 strip
        const idx = preservedLogos.length;
        const normalizedTag = `<img${prefix}src="${cleanData}"${suffix}>`;
        preservedLogos.push(normalizedTag);
        console.log(`[PrintAgent] Custom logo preserved (${cleanData.length} chars). Placeholder idx: ${idx}`);
        return `${LOGO_PLACEHOLDER_PREFIX}${idx}__`;
      }
      console.log(`[PrintAgent] Custom logo too large (${cleanData.length} chars).`);
      return '';
    });

    // Strip OTHER large custom images that remain (non-logo base64 images not handled above)
    cleanHtml = cleanHtml
      .replace(/ src="data:image\/[^;]+;base64,[^"]+"/gi, ' src=""')
      .replace(/ src='data:image\/[^;]+;base64,[^']+'/gi, " src=''")
      // 2. Remove Angular scoping attributes (_ngcontent-xxx="", _nghost-xxx="")
      .replace(/ _ngcontent-[a-zA-Z0-9_-]+-c\d+="[^"]*"/g, '')
      .replace(/ _nghost-[a-zA-Z0-9_-]+-c\d+="[^"]*"/g, '')
      // 3. Remove Angular HTML comments (<!--bindings={...}--> etc.)
      .replace(/<!--[\s\S]*?-->/g, '')
      // 4. Collapse excessive whitespace
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    // Restore preserved small logos — swap placeholders back to original <img src="data:image/..."> tags
    // This MUST happen after all strip/clean steps so logos are not accidentally removed above.
    if (preservedLogos.length > 0) {
      preservedLogos.forEach((logoHtml, idx) => {
        cleanHtml = cleanHtml.replace(`${LOGO_PLACEHOLDER_PREFIX}${idx}__`, logoHtml);
      });
      console.log(`[PrintAgent] Restored ${preservedLogos.length} preserved logo(s) back into print HTML.`);
    }

    // Payload format matches BOT-Print-Service exe sampleData.json spec exactly
    const rawImageCmd = getVal(printerConfig, 'Image_Print_Command', 'None');
    const rawEndCmd = getVal(printerConfig, 'End_Command', 'None');
    const rawPrintImg = getVal(printerConfig, 'Print_As_Image', '1');
    const isPrintImage = rawPrintImg === '1' || rawPrintImg === 1 || rawPrintImg === true || rawPrintImg === 'true';

    // Smart defaults: DB la "None" irunthalum correct command use pannurom
    // sampleData.json spec: Image_Print_Command = "BitImageMode-GS;v;0" for Printer Driver mode
    const imageCmd = (isPrintImage && (!rawImageCmd || rawImageCmd === 'None'))
      ? 'BitImageMode-GS;v;0'   // EPSON-compatible ESC/POS image print command
      : rawImageCmd;

    // End command: paper cut command — "None" irunthal FullCut use pannurom
    const endCmd = (!rawEndCmd || rawEndCmd === 'None')
      ? 'FullCut-1-GS;V;0'     // Standard full paper cut
      : rawEndCmd;

    let ifaceDetail = getVal(printerConfig, 'Interface_Detail', '{}');
    let pName = getVal(printerConfig, 'Printer_Name') || getVal(printerConfig, 'Printer_Device') || '';
    if (!ifaceDetail || ifaceDetail === '{}' || ifaceDetail === '""') {
      const iface = getVal(printerConfig, 'Printer_Interface', 'Printer Driver');
      if (iface === 'Printer Driver') {
        if (!pName) pName = 'RP80 PRINTER';
        ifaceDetail = JSON.stringify({ Printer_Driver: pName });
      } else if (iface === 'Ethernet') {
        ifaceDetail = JSON.stringify({ IP_Address: getVal(printerConfig, 'IP_Address'), Port_Number: getVal(printerConfig, 'Port_Number') });
      } else if (iface === 'Bluetooth') {
        ifaceDetail = JSON.stringify({ Bluetooth_Name: getVal(printerConfig, 'Bluetooth_Name'), Bluetooth_Address: getVal(printerConfig, 'Bluetooth_Add') });
      }
    } else {
      // Validate that ifaceDetail actually contains Printer_Driver if in driver mode
      try {
        const parsed = JSON.parse(ifaceDetail);
        if (parsed.Printer_Driver && !pName) pName = parsed.Printer_Driver;
        if (!parsed.Printer_Driver && getVal(printerConfig, 'Printer_Interface', 'Printer Driver') === 'Printer Driver') {
          parsed.Printer_Driver = pName || 'RP80 PRINTER';
          ifaceDetail = JSON.stringify(parsed);
        }
      } catch {}
    }

    const rawStartFeed = getVal(printerConfig, 'Start_Feed_Length');
    const startFeed = (rawStartFeed !== undefined && rawStartFeed !== null && String(rawStartFeed).trim() !== '')
      ? String(rawStartFeed).trim() : '0';

    const rawEndFeed = getVal(printerConfig, 'End_Feed_Length');
    const endFeed = (rawEndFeed !== undefined && rawEndFeed !== null && String(rawEndFeed).trim() !== '')
      ? String(rawEndFeed).trim() : '2';

    // ── UNIVERSAL FAIL-SAFE: 100% Winspool RAW Bypass Relay ──────────────────
    // Thermal printers are hardware ESC/POS character devices; sending raw HTML
    // string characters causes the printer to print raw HTML markup and base64 text.
    // When HTML is detected, we automatically rasterize it using ThermalRasterizer
    // into 1-Bit ESC/POS Monochrome raster bytes (GS v 0) with clean blade cut (GS V 66 0).
    const isHtml = /<(!DOCTYPE|html|head|body|div|table|span|p|style)/i.test(cleanHtml);
    if (isHtml) {
      const widthToken = extractCounterPaperSize(printerConfig) || getVal(printerConfig, 'Printer_Width', '80mm-48');
      const paper = resolvePaperProfile(widthToken);
      const targetPrinterName = pName || getVal(printerConfig, 'Printer_Name') || getVal(printerConfig, 'Printer_Device') || 'RP80 PRINTER';
      const copies = Number(getVal(printerConfig, 'No_Of_Print', 1)) || 1;
      const feed = Number(endFeed) || 2;
      const inking = Number(getVal(printerConfig, 'Inking_Threshold', 176)) || 176;

      const standardRasterSend = () => {
        console.log(`[PrintAgent] HTML document detected for "${targetPrinterName}". Converting via ThermalRasterizer to 1-Bit ESC/POS...`);
        return from(ThermalRasterizer.rasterizeHtml(cleanHtml, paper, inking, feed)).pipe(
          switchMap((bytes: Uint8Array) => {
            const CHUNK_SIZE = 0x8000;
            const len = bytes.length;
            let binary = '';
            for (let i = 0; i < len; i += CHUNK_SIZE) {
              binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, Math.min(i + CHUNK_SIZE, len))));
            }
            const base64 = btoa(binary);
            console.log(`[PrintAgent] Dispatching ${bytes.length} bytes (${base64.length} base64 chars) via Winspool RAW bypass`);
            return this.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, printerConfig);
          })
        );
      };

      // ⚡ High-Speed Direct Electron Offscreen Raster (< 0.2s) (Billman 100% Architecture)
      if (this.electronSpooler.isElectronApp && (getVal(printerConfig, 'Printer_Interface', 'Printer Driver') === 'Printer Driver')) {
        console.log(`[PrintAgent] ⚡ Direct Electron Offscreen Raster for "${targetPrinterName}" (< 0.2s)...`);
        return from(this.electronSpooler.printHtml(targetPrinterName, cleanHtml, paper.width, inking, feed, 'SmartPOS Print')).pipe(
          switchMap((res) => {
            if (res && res.success) return of('PRINT_SUCCESS');
            return standardRasterSend();
          }),
          catchError(() => standardRasterSend())
        );
      }

      return standardRasterSend();
    }

    // Fallback: If not HTML (plain text / raw command), send as base64 string
    const rawB64 = btoa(cleanHtml);
    return this.sendRawBytesToPrintAgent(pName || 'RP80 Printer', rawB64, Number(getVal(printerConfig, 'No_Of_Print', 1)) || 1, printerConfig);
  }

  /**
   * High-Speed Winspool RAW Bypass Relay
   * Sends 1-Bit Raster or Native ESC/POS Base64 bytes directly to the local BOT Agent.
   * Zero Chromium / WebView2 overhead, instant 5ms execution with in-line hardware cut.
   * Supports Printer Driver, Ethernet (Network Socket 9100), and Bluetooth interfaces.
   */
  sendRawBytesToPrintAgent(printerName: string, rawBytesBase64: string, copies: number = 1, config?: any): Observable<any> {
    const iface = config?.Printer_Interface || 'Printer Driver';

    // Extract detail fields from Interface_Detail JSON if present
    let detailIp = config?.IP_Address || '';
    let detailPort = Number(config?.Port_Number) || 9100;
    let driverName = printerName || config?.Printer_Name || config?.Printer_Device || '';

    if (config?.Interface_Detail) {
      try {
        const parsed = typeof config.Interface_Detail === 'string'
          ? JSON.parse(config.Interface_Detail)
          : config.Interface_Detail;
        if (parsed) {
          if (!detailIp && parsed.IP_Address) detailIp = parsed.IP_Address;
          if (parsed.Port_Number) detailPort = Number(parsed.Port_Number) || 9100;
          if (!driverName && parsed.Printer_Driver) driverName = parsed.Printer_Driver;
        }
      } catch {}
    }

    // 1. DUAL-ENGINE: In Electron Native Desktop mode, direct Windows Spooler / TCP Socket
    if (this.electronSpooler.isElectronApp) {
      const ifaceLower = String(iface || '').trim().toLowerCase();
      if (ifaceLower === 'printer driver' || ifaceLower === 'driver' || !ifaceLower) {
        const target = (driverName || '').trim();
        if (!target || target.toLowerCase() === 'none' || target.toLowerCase() === 'null') {
          console.error(`[PrintAgent] Printer Driver print failed: No Windows printer driver configured for "${config?.Kitchen_Name || printerName || 'Printer'}"`);
          return throwError(() => new Error(`No Windows Printer Driver configured for "${config?.Kitchen_Name || printerName || 'Printer'}"`));
        }
        console.log(`[PrintAgent] In Electron Desktop mode: routing ${rawBytesBase64.length} chars directly via WinSpooler to "${target}"`);
        return from(this.electronSpooler.printRaw(target, rawBytesBase64, 'SmartPOS Print')).pipe(
          map((res: { success: boolean; message: string }) => {
            if (res && res.success) {
              return 'PRINT_SUCCESS';
            }
            throw new Error(res?.message || `Spooler write failed on "${target}"`);
          })
        );
      } else if (ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') {
        const ip = (detailIp || (printerName && printerName.includes('.') ? printerName.split(':')[0] : '')).trim();
        const port = detailPort || (printerName && printerName.includes(':') ? Number(printerName.split(':')[1]) : 9100);

        if (!ip || port <= 0 || port > 65535) {
          console.error(`[PrintAgent] Ethernet print failed: Invalid/missing IP address or port for printer "${printerName}"`);
          return throwError(() => new Error(`Invalid/missing IP or Port for Ethernet printer "${config?.Kitchen_Name || printerName || 'Printer'}"`));
        }

        console.log(`[PrintAgent] In Electron Desktop mode: routing ${rawBytesBase64.length} chars to Network printer ${ip}:${port}`);
        return from(this.electronSpooler.printNet(ip, port, rawBytesBase64)).pipe(
          map((res: { success: boolean; message: string }) => {
            if (res && res.success) {
              return 'PRINT_SUCCESS';
            }
            throw new Error(res?.message || `Network connection failed to ${ip}:${port}`);
          })
        );
      } else {
        console.error(`[PrintAgent] Unsupported printer interface "${iface}" in Electron desktop mode`);
        return throwError(() => new Error(`Unsupported printer interface "${iface}" for "${config?.Kitchen_Name || printerName || 'Printer'}"`));
      }
    }

    // 2. Web browser fallback: send to local BOT agent HTTP server (localhost:8081)
    const agentUrl = this.getAgentUrl();
    let ifaceDetail = JSON.stringify({ Printer_Driver: driverName || 'RP80 PRINTER' });
    if (iface === 'Ethernet') {
      ifaceDetail = JSON.stringify({
        IP_Address: detailIp,
        Port_Number: detailPort
      });
    } else if (iface === 'Bluetooth') {
      ifaceDetail = JSON.stringify({
        Bluetooth_Name: config?.Bluetooth_Name || '',
        Bluetooth_Address: config?.Bluetooth_Add || config?.Bluetooth_Address || ''
      });
    }

    const payload = [{
      Printer_Width: extractCounterPaperSize(config) || config?.Printer_Width || '80mm-48',
      Printer_Interface: iface,
      Interface_Detail: ifaceDetail,
      Raw_Base64_Data: rawBytesBase64,
      Data_To_Print: rawBytesBase64,
      No_Of_Print: copies
    }];

    console.log(`[PrintAgent] Dispatching RAW Bytes (${iface}) to '${driverName || detailIp}' (${rawBytesBase64.length} chars)`);
    return this.http.post(agentUrl, payload, { responseType: 'text' }).pipe(
      map((res: string) => {
        const trimmed = (res || '').trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed && (parsed.status === false || parsed.success === false || parsed.ok === false)) {
              throw new Error(parsed.message || parsed.error || `Print failed on "${driverName || detailIp}"`);
            }
          } catch (e: any) {
            if (e instanceof SyntaxError) {
              // ignore non-JSON text
            } else {
              throw e;
            }
          }
        }
        const lower = trimmed.toLowerCase();
        if (
          lower === 'false' ||
          lower === '0' ||
          lower.startsWith('error') ||
          lower.startsWith('fail') ||
          lower.includes('not found') ||
          lower.includes('invalid printer') ||
          lower.includes('cannot open') ||
          lower.includes('unreachable') ||
          lower.includes('timed out')
        ) {
          throw new Error(trimmed || `Print failed on "${driverName || detailIp}"`);
        }
        console.log(`[PrintAgent] ✅ RAW response: ${res}`);
        return res;
      }),
      catchError((err: any) => {
        console.error('[PrintAgent] Failed to communicate with print bridge:', err);
        const customMsg = err?.message || `Desktop print failed on "${driverName || detailIp}". Please ensure SmartPOS Electron Desktop App is running.`;
        return throwError(() => new Error(customMsg));
      })
    );
  }
}

