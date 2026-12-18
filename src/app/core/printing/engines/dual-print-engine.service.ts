import { Injectable, inject } from '@angular/core';
import { Observable, from, of, firstValueFrom } from 'rxjs';
import { switchMap, map, catchError } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { ElectronSpoolerService } from '../electron-spooler.service';
import {
  ThermalPrinterConfig,
  DEFAULT_RECEIPT_CONFIG,
  DEFAULT_TOKEN_CONFIG
} from '../models/printer-config.model';
import {
  ESCPOSBuilder,
  PAPER_58MM,
  PAPER_80MM,
  PAPER_80MM_42,
  PAPER_112MM,
  PaperProfile,
  resolvePaperProfile,
  extractCounterPaperSize
} from './escpos-builder';
import { ThermalRasterizer } from './thermal-rasterizer';
import { UnifiedReceiptBuilder } from '../builders/unified-receipt.builder';
import { buildReceiptHtml, buildInvoiceHtml, buildShiftReportHtml } from '../builders/receipt-print.builder';
import { branchExtrasNeedRaster } from '../branch-print-extras';
import { buildTokenHtml, buildNativeToken } from '../builders/token-print.builder';
import {
  buildNativeKOT as buildKotNativeStream,
  buildKOTHtml as buildKotHtmlFromBuilder,
  resolveKotBuzzerEnabled
} from '../builders/kot-print.builder';
import { environment } from '../../../../environments/environment';
import {
  PrintReceiptParams,
  PrintInvoiceParams,
  ShiftReportPrintParams,
  KOTPrintParams,
  CancelKOTPrintParams,
  TokenPrintParams
} from '../models/printing.model';

@Injectable({
  providedIn: 'root'
})
export class DualPrintEngineService {
  private printAgentService = inject(PrintAgentService);
  private electronSpooler = inject(ElectronSpoolerService);
  private http = inject(HttpClient);

  // Cached configurations
  private configsCache = new Map<string, ThermalPrinterConfig>();

  /**
   * Resolve Paper Profile from Width string
   */
  public getPaperProfile(width: string = '80mm-48'): PaperProfile {
    return resolvePaperProfile(width);
  }

  /**
   * Decide Engine Mode: 'NATIVE' vs 'RASTER'
   *
   * Billman exact logic:
   *  - 'printer' / 'native' (Default & Recommended) -> Pure NATIVE ESC/POS ROM Font A!
   *    (Ultra-crisp 203 DPI hardware text, zero blur, zero ink flooding, instant print)
   *  - Logo is printed as a discrete GS v 0 raster block, NOT forcing the whole receipt to raster!
   *  - Amount in words is printed cleanly in native ESC/POS text.
   *  - Custom font family (e.g. DotGothic16, JetBrains Mono) -> RASTER (2x supersampling)
   *  - Tamil / Regional Unicode (0B80–0BFF) -> RASTER
   *  - Explicit rich render override -> RASTER
   */
  public decideEngineMode(payload: any, config: any): 'NATIVE' | 'RASTER' {
    const layout = config?.layoutConfig || config?.layout || config;

    // Explicit override
    if (config?.Print_Engine_Mode === 'NATIVE_ESCPOS') return 'NATIVE';
    if (config?.Print_Engine_Mode === 'RASTER_1BIT') return 'RASTER';

    // Rich render (HTML full-page raster) — opt-in only
    if (config?.Rich_Render === 'true' || config?.receipt_rich_render === 'true') return 'RASTER';

    // Check Tamil Unicode (0B80–0BFF)
    const str = JSON.stringify(payload || {});
    const hasTamilOrUnicode = /[\u0B80-\u0BFF]/.test(str);
    if (hasTamilOrUnicode) return 'RASTER';

    // Side-by-side logo + store details (2-column header) cannot be laid out side-by-side in Native ESC/POS ROM mode
    const hasLogoUrl = !!(layout?.logo?.dataUrl || layout?.logo?.logoUrl || config?.Logo_Image);
    const isLogoBeside = layout?.logo?.enabled !== false
      && !!layout?.logo?.detailsBesideLogo
      && layout?.logo?.alignment !== 'center'
      && hasLogoUrl;
    if (isLogoBeside) return 'RASTER';

    // Check typography customizations from layoutConfig (Billman parity)
    const famId = String(layout?.typography?.fontFamily || config?.Font_Family || config?.receipt_font_family || 'printer').toLowerCase();
    const isNativeFont = famId === 'printer' || famId === 'native' || famId === 'native-font-a' || famId === 'native-font-b' || famId === '' || famId === 'undefined';

    if (!isNativeFont) {
      // User explicitly selected a custom TTF font (e.g., DotGothic16, JetBrains Mono, Courier Prime)
      return 'RASTER';
    }

    // Default to Billman's standard: NATIVE ESC/POS ROM mode (razor-sharp output!)
    return 'NATIVE';
  }

  /**
   * Build Native ESC/POS Receipt Stream (Unified Architecture - 100% Ditto BillMain)
   * Dispatches directly to UnifiedReceiptBuilder with complete template layout resolution.
   */
  public buildNativeReceipt(
    params: PrintReceiptParams,
    paper: PaperProfile,
    config?: any,
    logoRaster?: { data: Uint8Array; widthBytes: number; height: number }
  ): Uint8Array {
    const layout = config?.layoutConfig || config?.layout || config;
    return UnifiedReceiptBuilder.build(params, paper, layout, logoRaster);
  }

  /**
   * Build Receipt HTML (delegates to single receipt-print.builder template)
   */
  public buildReceiptHtml(params: PrintReceiptParams, config?: any, layoutConfig?: any): string {
    return buildReceiptHtml(params, config, layoutConfig);
  }

  /**
   * Build A4 / Thermal Invoice HTML (delegates to receipt-print.builder)
   */
  public buildInvoiceHtml(params: PrintInvoiceParams, template?: any): string {
    return buildInvoiceHtml(params, template);
  }

  /**
   * Build Shift Report HTML (delegates to receipt-print.builder)
   */
  public buildShiftReportHtml(params: ShiftReportPrintParams): string {
    return buildShiftReportHtml(params);
  }

  /**
   * Build KOT HTML (Normal, Re-Order, Cancel Bill, Cancel Item, Test KOT)
   */
  public buildKOTHtml(params: KOTPrintParams | CancelKOTPrintParams): string {
    return buildKotHtmlFromBuilder(params);
  }

  /**
   * Build Token HTML & Native ESC/POS Stream (delegates to token-print.builder)
   */
  public buildTokenHtml(params: TokenPrintParams): string {
    return buildTokenHtml(params);
  }

  public buildNativeToken(params: TokenPrintParams, paper: PaperProfile = PAPER_80MM, config?: any): Uint8Array {
    return buildNativeToken(params, paper, config);
  }

  /**
   * Build Hardware Calibration + Test Receipt (Column Ruler + Raster Ladder + Test Slip)
   */
  public buildHardwareTestReceipt(
    paper: PaperProfile = PAPER_80MM,
    storeName: string = 'Bros IT Solution',
    customText?: string
  ): ESCPOSBuilder {
    return UnifiedReceiptBuilder.buildHardwareTestReceipt(paper, storeName, customText);
  }

  /**
   * Resolve Dynamic Hardware Buzzer Setting (delegates to kot-print.builder)
   */
  public resolveBuzzerEnabled(config?: any): boolean {
    return resolveKotBuzzerEnabled(config);
  }

  /**
   * Build Native KOT Stream (delegates directly to kot-print.builder)
   */
  public buildNativeKOT(params: KOTPrintParams, paper: PaperProfile, config?: any): Uint8Array {
    return buildKotNativeStream(params, paper, config);
  }

  /**
   * Loads an image URL, scales and binarizes it into 1-Bit ESC/POS Monochrome raster dots.
   * Creates a paper-wide canvas (e.g. 576 dots for 80mm) so the logo is perfectly centered
   * across the thermal paper without firmware-dependent margin issues (100% Ditto BillMain ESCPOSBuilder.loadLogoImage).
   */
  public async loadLogoRaster(
    url: string,
    targetWidthDots: number = 576,
    logoWidthPct: number = 50,
    logoHeightPct: number = 100,
    alignment: 'left' | 'center' | 'right' = 'center',
    nudgeMm: number = 0
  ): Promise<{ data: Uint8Array; widthBytes: number; height: number } | null> {
    const fallbackCached = !url && typeof localStorage !== 'undefined'
      ? (localStorage.getItem('Receipt_Logo_DataURL') || '')
      : '';
    const effectiveInput = (url && url.trim()) ? url.trim() : fallbackCached.trim();
    if (!effectiveInput) return null;
    try {
      let resolvedUrl = effectiveInput;
      if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
        resolvedUrl = `${environment.apiBaseUrl}/api/ReceiptTemplate/proxy-logo?url=${encodeURIComponent(effectiveInput)}`;
      }

      const img = new Image();
      // Only set crossOrigin for remote http/https urls, NOT for base64 or blob!
      if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
        img.crossOrigin = 'anonymous';
      }
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (e) => {
          console.warn('[loadLogoRaster] Image load failed for URL:', resolvedUrl.substring(0, 50), e);
          reject(e);
        };
        img.src = resolvedUrl;
      });

      const naturalW = img.naturalWidth || 100;
      const naturalH = img.naturalHeight || 100;
      const aspect = naturalH / naturalW;

      // Scale width according to logoWidthPct (e.g. 50% of 576 dots = 288 dots)
      const scaleW = Math.max(0.1, Math.min(1.0, (logoWidthPct || 50) / 100));
      const scaleH = Math.max(0.2, Math.min(2.0, (logoHeightPct || 100) / 100));
      const w = Math.round(targetWidthDots * scaleW);
      const h = Math.max(1, Math.round(w * aspect * scaleH));

      // Paper-wide canvas: spans the entire printer head width
      const canvas = document.createElement('canvas');
      canvas.width = targetWidthDots;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      // Pure white paper background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidthDots, h);

      // Align logo across the paper-wide canvas according to layout setting (left / center / right + nudgeMm)
      let baseX = Math.floor((targetWidthDots - w) / 2);
      if (alignment === 'left') baseX = 0;
      else if (alignment === 'right') baseX = targetWidthDots - w;
      const nudgeDots = Math.round((Number(nudgeMm) || 0) * 8);
      const offsetX = Math.max(0, Math.min(targetWidthDots - w, baseX + nudgeDots));
      ctx.drawImage(img, offsetX, 0, w, h);

      const imgData = ctx.getImageData(0, 0, targetWidthDots, h);
      const rgba = imgData.data;
      const widthBytes = Math.ceil(targetWidthDots / 8);
      const monoBuffer = new Uint8Array(widthBytes * h);

      // 1-Bit Monochrome conversion (BillMain 176 ink threshold)
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < targetWidthDots; x++) {
          const idx = (y * targetWidthDots + x) * 4;
          const r = rgba[idx];
          const g = rgba[idx + 1];
          const b = rgba[idx + 2];
          const a = rgba[idx + 3];

          const grey = 0.299 * r + 0.587 * g + 0.114 * b;
          if (a > 64 && grey <= 176) {
            monoBuffer[y * widthBytes + (x >> 3)] |= (0x80 >> (x & 7));
          }
        }
      }

      return { data: monoBuffer, widthBytes, height: h };
    } catch (err) {
      console.warn('[loadLogoRaster] Error creating logo raster:', err);
      return null;
    }
  }

  /**
   * Builds 100% Ditto Native ESC/POS Sample Receipt matching live Print Studio settings
   * Routes through the exact same UnifiedReceiptBuilder used by real billing.
   */
  public async buildNativeSampleReceipt(
    layout: any,
    items: any[],
    paper: PaperProfile = PAPER_80MM,
    metaRows: any[] = [],
    calc: { subTotal: number; totalDiscount: number; netTotal: number; roundOff: number; finalTotal: number; totalQty: number; savings: number; words: string },
    branchData?: any
  ): Promise<Uint8Array> {
    let logoRaster: { data: Uint8Array; widthBytes: number; height: number } | null = null;
    const effectiveLogoUrl = layout?.logo?.dataUrl || layout?.logo?.logoUrl;
    if (layout?.logo?.enabled && effectiveLogoUrl) {
      try {
        const widthPct = Number(layout.logo.widthPercent || 50);
        const heightPct = Number(layout.logo.heightPercent || 100);
        const align = (layout.logo.alignment || 'center') as 'left' | 'center' | 'right';
        const nudgeMm = Number(layout.logo.nudgeMm || 0);
        logoRaster = await this.loadLogoRaster(effectiveLogoUrl, paper.dotWidth, widthPct, heightPct, align, nudgeMm);
      } catch (err) {
        console.warn('[DualPrintEngine] Could not load logo raster:', err);
      }
    }

    const sampleParams = UnifiedReceiptBuilder.buildSampleParams(layout, items, calc, branchData);
    return UnifiedReceiptBuilder.build(sampleParams, paper, layout, logoRaster ?? undefined);
  }

  /**
   * Convert byte array to Base64 (High-speed chunked encoding)
   */
  public toBase64(bytes: Uint8Array): string {
    const CHUNK_SIZE = 0x8000;
    const len = bytes.length;
    let binary = '';
    for (let i = 0; i < len; i += CHUNK_SIZE) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, Math.min(i + CHUNK_SIZE, len))));
    }
    return btoa(binary);
  }

  /**
   * Print Receipt with Dual-Engine
   *
   * BillMain-exact flow:
   *  RASTER: Tamil/unicode text OR custom font → full HTML→raster
   *  NATIVE: Pure ASCII + ROM font → ESC/POS bytes, logo loaded separately as raster block
   */
  public printReceipt(
    params: PrintReceiptParams,
    config: any = DEFAULT_RECEIPT_CONFIG,
    layoutConfigOrHtml?: any,
    maybeHtml?: string
  ): Observable<any> {
    let layoutConfig: any = null;
    let renderedHtml: string | undefined = undefined;

    if (typeof layoutConfigOrHtml === 'string') {
      renderedHtml = layoutConfigOrHtml;
      layoutConfig = config?.layoutConfig || config?.layout || (params as any)?.layoutConfig;
    } else if (layoutConfigOrHtml && typeof layoutConfigOrHtml === 'object') {
      layoutConfig = layoutConfigOrHtml;
      renderedHtml = maybeHtml;
    } else {
      layoutConfig = config?.layoutConfig || config?.layout || (params as any)?.layoutConfig;
      renderedHtml = maybeHtml;
    }

    // Fallback to localStorage if layoutConfig is still not present
    if (!layoutConfig && typeof localStorage !== 'undefined') {
      const bCode = String((params as any)?.branchCode || config?.Branch_Code || '').trim();
      const cached = (bCode ? localStorage.getItem('Active_Receipt_Layout_' + bCode) : null)
        || localStorage.getItem('Active_Receipt_Layout')
        || localStorage.getItem('Active_Receipt_Layout_B00001');
      if (cached) {
        try { layoutConfig = JSON.parse(cached); } catch {}
      }
    }

    // Merge layoutConfig into config so downstream methods have full access
    if (layoutConfig) {
      if (!config) config = {};
      config.layoutConfig = layoutConfig;
    }

    // Fallback: attach active Branch Master row if caller did not supply branchProfile
    if (typeof localStorage !== 'undefined' && (!params.branchProfile || !(params.branchProfile as any).branchData)) {
      try {
        const rawActiveBranch = localStorage.getItem('POS_ACTIVE_BRANCH');
        if (rawActiveBranch) {
          const parsedBranch = JSON.parse(rawActiveBranch);
          params.branchProfile = {
            ...(params.branchProfile || {}),
            branchData: parsedBranch
          } as any;
        }
      } catch { }
    }

    const explicitCounterSize = extractCounterPaperSize(config);
    const resolvedWidthToken = explicitCounterSize || layoutConfig?.paperSize || config?.Paper_Width || config?.Printer_Width || '80mm-48';
    const paper = this.getPaperProfile(resolvedWidthToken);
    const effectiveLayoutConfig = (layoutConfig && explicitCounterSize)
      ? { ...layoutConfig, paperSize: explicitCounterSize }
      : layoutConfig;
    const effectiveConfig = explicitCounterSize
      ? { ...config, layoutConfig: effectiveLayoutConfig ?? config?.layoutConfig, Paper_Width: explicitCounterSize }
      : config;

    let mode = this.decideEngineMode(params, effectiveConfig);
    // Branch Header / Footer Tamil-la irundha native ESC/POS-la print aagaadhu -> RASTER
    if (mode === 'NATIVE' && branchExtrasNeedRaster(params, effectiveLayoutConfig)) {
      mode = 'RASTER';
    }
    let targetPrinterName = effectiveConfig?.Printer_Name || effectiveConfig?.Printer_Device || effectiveConfig?.printer_name || effectiveConfig?.PrinterName || '';
    if (!targetPrinterName && effectiveConfig?.Interface_Detail) {
      try {
        const p = typeof effectiveConfig.Interface_Detail === 'string' ? JSON.parse(effectiveConfig.Interface_Detail) : effectiveConfig.Interface_Detail;
        if (p?.Printer_Driver) targetPrinterName = p.Printer_Driver;
      } catch {}
    }
    const copies = Number(effectiveConfig?.No_Of_Print || 1) || 1;

    console.log(`[DualPrintEngine] Mode: ${mode}, Printer: "${targetPrinterName}", Paper: ${paper.width} (${paper.dotWidth} dots)`);

    // In RASTER mode, ensure HTML is built with the counter's exact paper width
    if (mode === 'RASTER') {
      if (!renderedHtml) {
        renderedHtml = buildReceiptHtml(params, effectiveConfig, effectiveLayoutConfig);
      }

      const standardRasterPath = () => {
        console.log('[DualPrintEngine] Executing Standard 1-Bit Monochrome Raster path...');
        return from(
          ThermalRasterizer.rasterizeHtml(renderedHtml!, paper, config?.Inking_Threshold || 176, config?.Feed_Lines_Before_Cut || 2)
        ).pipe(
          switchMap(async (bytes) => {
            if (this.electronSpooler.isElectronApp) {
              const iface = config?.Printer_Interface;
              if (iface === 'Ethernet') {
                let ip = config?.IP_Address || '';
                let port = Number(config?.Port_Number) || 9100;
                if (!ip && config?.Interface_Detail) {
                  try {
                    const p = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
                    if (p?.IP_Address) ip = p.IP_Address;
                    if (p?.Port_Number) port = Number(p.Port_Number) || 9100;
                  } catch {}
                }
                if (!ip) throw new Error('No IP Address configured for Ethernet printer');
                const netRes = await this.electronSpooler.printNet(ip, port, bytes);
                if (netRes && netRes.success) return 'PRINT_SUCCESS';
                throw new Error(netRes?.message || `Network connection failed to ${ip}:${port}`);
              } else {
                if (!targetPrinterName) throw new Error('No Printer Driver configured');
                console.log(`[DualPrintEngine] Dispatching raster directly to Electron Spooler for "${targetPrinterName}"...`);
                const res = await this.electronSpooler.printRaw(targetPrinterName, bytes, 'SmartPOS Receipt');
                if (res && res.success) return 'PRINT_SUCCESS';
                throw new Error(res?.message || `Failed to print to "${targetPrinterName}". Please check if printer is connected and turned on.`);
              }
            } else {
              const base64 = this.toBase64(bytes);
              return await firstValueFrom(this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, config));
            }
          })
        );
      };

      // ⚡ High-Speed Direct Electron Offscreen Raster path (< 0.2s) (Billman Architecture)
      if (this.electronSpooler.isElectronApp && (config?.Printer_Interface === 'Printer Driver' || !config?.Printer_Interface)) {
        console.log(`[DualPrintEngine] ⚡ Executing High-Speed Electron Offscreen Raster (< 0.2s) to "${targetPrinterName}"...`);
        return from(
          this.electronSpooler.printHtml(
            targetPrinterName || 'RP80 PRINTER',
            renderedHtml,
            paper.width,
            config?.Inking_Threshold || 176,
            config?.Feed_Lines_Before_Cut || 2,
            'SmartPOS Receipt'
          )
        ).pipe(
          switchMap((res) => {
            if (res && res.success) return of('PRINT_SUCCESS');
            console.warn('[DualPrintEngine] Electron printHtml not ready or failed, falling back to standard raster:', res?.message);
            return standardRasterPath();
          }),
          catchError((err) => {
            console.warn('[DualPrintEngine] Electron printHtml IPC error, falling back to standard raster:', err?.message || err);
            return standardRasterPath();
          })
        );
      }

      return standardRasterPath();
    } else {
      console.log('[DualPrintEngine] Executing Native ESC/POS ROM path...');
      // Propagate hardware cut/feed settings from counter config unless already specified on params
      const nativeParams: PrintReceiptParams = { ...params };
      if (nativeParams.autoCut === undefined && config) {
        let ac = config?.Auto_Cut;
        if (ac === undefined && config?.Interface_Detail) {
          try {
            const p = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
            if (p?.Auto_Cut !== undefined) ac = p.Auto_Cut;
            else if (p?.Auto_Cut_Paper !== undefined) ac = p.Auto_Cut_Paper;
          } catch {}
        }
        if (ac === 0 || ac === '0' || ac === false || ac === 'false' || String(config?.End_Command || '').toLowerCase() === 'none') {
          nativeParams.autoCut = false;
        }
      }
      if (nativeParams.feedLinesBeforeCut === undefined) {
        const rawEnd = config?.End_Feed_Length ?? config?.Feed_Lines_Before_Cut;
        if (rawEnd !== undefined && String(rawEnd).trim() !== '') {
          const n = Number(rawEnd);
          if (!isNaN(n) && n >= 0) nativeParams.feedLinesBeforeCut = n;
        }
      }
      if (!nativeParams.endCommand && config?.End_Command) {
        nativeParams.endCommand = String(config.End_Command);
      }

      const logoUrl = layoutConfig?.logo?.dataUrl || config?.layoutConfig?.logo?.dataUrl || nativeParams.branchProfile?.logoUrl || layoutConfig?.logo?.logoUrl;
      const buildAndSend = async (): Promise<Uint8Array> => {
        if (logoUrl && layoutConfig?.logo?.enabled !== false) {
          try {
            const logoW = Number(layoutConfig?.logo?.widthPercent || config?.layoutConfig?.logo?.widthPercent || 50);
            const logoH = Number(layoutConfig?.logo?.heightPercent || config?.layoutConfig?.logo?.heightPercent || 100);
            const logoAlign = (layoutConfig?.logo?.alignment || 'center') as 'left' | 'center' | 'right';
            const logoNudge = Number(layoutConfig?.logo?.nudgeMm || 0);
            const logoRaster = await this.loadLogoRaster(logoUrl, paper.dotWidth, logoW, logoH, logoAlign, logoNudge);
            return this.buildNativeReceipt(nativeParams, paper, config, logoRaster ?? undefined);
          } catch {
            return this.buildNativeReceipt(nativeParams, paper, config);
          }
        }
        return this.buildNativeReceipt(nativeParams, paper, config);
      };
      return from(buildAndSend()).pipe(
        switchMap((bytes) => this.printRawBytes(bytes, config, `SmartPOS_${nativeParams.orderNo || 'Receipt'}`))
      );
    }
  }

  /**
   * Print KOT with Dual-Engine
   */
  public printKOT(
    params: KOTPrintParams,
    config: any = DEFAULT_RECEIPT_CONFIG,
    renderedHtml?: string
  ): Observable<any> {
    const paper = this.getPaperProfile(config?.Paper_Width || config?.Printer_Width || '80mm');
    const mode = this.decideEngineMode(params, config);
    const targetPrinterName = config?.Printer_Name || config?.Printer_Device || config?.printer_name || config?.PrinterName || '';
    const copies = Number(config?.No_Of_Print || 1) || 1;

    const effectiveKotHtml = renderedHtml || (mode === 'RASTER' ? this.buildKOTHtml(params) : undefined);

    if (mode === 'RASTER' && effectiveKotHtml) {
      const renderedHtml = effectiveKotHtml;
      const isBuzzerEnabled = this.resolveBuzzerEnabled(config);

      const standardKotRasterPath = () => {
        return from(
          ThermalRasterizer.rasterizeHtml(renderedHtml!, paper, config?.Inking_Threshold || 176, config?.Feed_Lines_Before_Cut || 2)
        ).pipe(
          switchMap(async (bytes) => {
            let finalBytes = bytes;
            if (isBuzzerEnabled) {
              // Hardware Buzzer Beep: ESC B 2 2 (0x1B, 0x42, 0x02, 0x02)
              const buzzerBytes = new Uint8Array([0x1b, 0x42, 0x02, 0x02]);
              const combined = new Uint8Array(bytes.length + buzzerBytes.length);
              combined.set(bytes, 0);
              combined.set(buzzerBytes, bytes.length);
              finalBytes = combined;
            }
            if (this.electronSpooler.isElectronApp) {
              const iface = config?.Printer_Interface;
              if (iface === 'Ethernet') {
                let ip = config?.IP_Address || '';
                let port = Number(config?.Port_Number) || 9100;
                if (!ip && config?.Interface_Detail) {
                  try {
                    const p = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
                    if (p?.IP_Address) ip = p.IP_Address;
                    if (p?.Port_Number) port = Number(p.Port_Number) || 9100;
                  } catch {}
                }
                if (!ip) throw new Error('No IP Address configured for kitchen printer');
                const netRes = await this.electronSpooler.printNet(ip, port, finalBytes);
                if (netRes && netRes.success) return 'PRINT_SUCCESS';
                throw new Error(netRes?.message || `Network connection failed to ${ip}:${port}`);
              } else {
                if (!targetPrinterName) throw new Error('No Printer Driver configured for kitchen printer');
                const res = await this.electronSpooler.printRaw(targetPrinterName, finalBytes, 'SmartPOS KOT');
                if (res && res.success) return 'PRINT_SUCCESS';
                throw new Error(res?.message || `Spooler failed for printer "${targetPrinterName}"`);
              }
            } else {
              const base64 = this.toBase64(finalBytes);
              return await firstValueFrom(this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, config));
            }
          })
        );
      };

      // ⚡ High-Speed Direct Electron Offscreen Raster path for KOT (< 0.2s)
      if (!isBuzzerEnabled && this.electronSpooler.isElectronApp && (config?.Printer_Interface === 'Printer Driver' || !config?.Printer_Interface)) {
        console.log(`[DualPrintEngine] ⚡ Executing High-Speed Electron Offscreen Raster for KOT to "${targetPrinterName}"...`);
        return from(
          this.electronSpooler.printHtml(
            targetPrinterName,
            renderedHtml,
            paper.width,
            config?.Inking_Threshold || 176,
            config?.Feed_Lines_Before_Cut || 2,
            'SmartPOS KOT'
          )
        ).pipe(
          switchMap((res) => {
            if (res && res.success) return of('PRINT_SUCCESS');
            return standardKotRasterPath();
          }),
          catchError(() => standardKotRasterPath())
        );
      }
      return standardKotRasterPath();
    } else {
      const bytes = this.buildNativeKOT(params, paper, config);
      if (this.electronSpooler.isElectronApp) {
        const iface = config?.Printer_Interface;
        if (iface === 'Ethernet') {
          let ip = config?.IP_Address || '';
          let port = Number(config?.Port_Number) || 9100;
          if (!ip && config?.Interface_Detail) {
            try {
              const p = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
              if (p?.IP_Address) ip = p.IP_Address;
              if (p?.Port_Number) port = Number(p.Port_Number) || 9100;
            } catch {}
          }
          if (!ip) {
            return from(Promise.reject(new Error('No IP Address configured for kitchen printer')));
          }
          return from(this.electronSpooler.printNet(ip, port, bytes)).pipe(
            map((res: any) => {
              if (res && res.success) return 'PRINT_SUCCESS';
              throw new Error(res?.message || `Network connection failed to ${ip}:${port}`);
            })
          );
        } else {
          if (!targetPrinterName) {
            return from(Promise.reject(new Error('No Printer Driver configured for kitchen printer')));
          }
          return from(this.electronSpooler.printRaw(targetPrinterName, bytes, 'SmartPOS KOT')).pipe(
            map((res: any) => {
              if (res && res.success) return 'PRINT_SUCCESS';
              throw new Error(res?.message || `Spooler failed for printer "${targetPrinterName}"`);
            })
          );
        }
      }
      const base64 = this.toBase64(bytes);
      return this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, config);
    }
  }

  /**
   * Print Token Slip with Dual-Engine (1-Bit Monochrome Raster path)
   */
  public printToken(
    params: TokenPrintParams,
    config: any = DEFAULT_TOKEN_CONFIG
  ): Observable<any> {
    const paper = this.getPaperProfile(config?.Paper_Width || config?.Printer_Width || '80mm');
    const targetPrinterName = config?.Printer_Name || config?.Printer_Device || config?.printer_name || config?.PrinterName || '';
    const copies = Number(config?.No_Of_Print || 1) || 1;
    const tokenHtml = buildTokenHtml(params);

    const standardTokenRasterPath = () => {
      console.log(`[DualPrintEngine] Printing Token #${(params as any).tokenNumber || (params as any).tokenNo || ''} to "${targetPrinterName}" via 1-Bit Raster...`);
      return from(
        ThermalRasterizer.rasterizeHtml(tokenHtml, paper, config?.Inking_Threshold || 176, config?.Feed_Lines_Before_Cut || 2)
      ).pipe(
        switchMap(async (bytes) => {
          if (this.electronSpooler.isElectronApp) {
            const res = await this.electronSpooler.printRaw(targetPrinterName, bytes, 'SmartPOS Token');
            if (res && res.success) return 'PRINT_SUCCESS';
            throw new Error(res?.message || 'Print failed');
          } else {
            const base64 = this.toBase64(bytes);
            return await firstValueFrom(this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, config));
          }
        })
      );
    };

    // ⚡ High-Speed Direct Electron Offscreen Raster path for Token (< 0.2s)
    if (this.electronSpooler.isElectronApp && (config?.Printer_Interface === 'Printer Driver' || !config?.Printer_Interface)) {
      console.log(`[DualPrintEngine] ⚡ Executing High-Speed Electron Offscreen Raster for Token to "${targetPrinterName}"...`);
      return from(
        this.electronSpooler.printHtml(
          targetPrinterName,
          tokenHtml,
          paper.width,
          config?.Inking_Threshold || 176,
          config?.Feed_Lines_Before_Cut || 2,
          'SmartPOS Token'
        )
      ).pipe(
        switchMap((res) => {
          if (res && res.success) return of('PRINT_SUCCESS');
          return standardTokenRasterPath();
        }),
        catchError(() => standardTokenRasterPath())
      );
    }

    return standardTokenRasterPath();
  }

  /**
   * Dispatch pre-built Native ESC/POS raw bytes directly to the counter's configured printer
   * (Electron WinSpooler/TCP Socket or Web BOT Agent), avoiding html2canvas UI lag completely.
   */
  public printRawBytes(
    bytes: Uint8Array,
    config: any,
    docName: string = 'SmartPOS Receipt'
  ): Observable<any> {
    const targetPrinterName = config?.Printer_Name || config?.Printer_Device || config?.printer_name || config?.PrinterName || '';
    const copies = Math.max(1, Number(config?.No_Of_Print || 1) || 1);

    return from(
      (async () => {
        if (this.electronSpooler.isElectronApp) {
          const iface = String(config?.Printer_Interface || 'Printer Driver').trim();
          const ifaceLower = iface.toLowerCase();
          if (ifaceLower === 'ethernet' || ifaceLower === 'lan' || ifaceLower === 'network') {
            let ip = config?.IP_Address || '';
            let port = Number(config?.Port_Number) || 9100;
            if (!ip && config?.Interface_Detail) {
              try {
                const p = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
                if (p?.IP_Address) ip = p.IP_Address;
                if (p?.Port_Number) port = Number(p.Port_Number) || 9100;
              } catch {}
            }
            if (!ip) throw new Error('No IP Address configured for Ethernet printer');
            for (let c = 0; c < copies; c++) {
              const netRes = await this.electronSpooler.printNet(ip, port, bytes);
              if (!netRes || !netRes.success) {
                throw new Error(netRes?.message || `Network connection failed to ${ip}:${port}`);
              }
            }
            return 'PRINT_SUCCESS';
          } else {
            if (!targetPrinterName) throw new Error('No Printer Driver configured');
            for (let c = 0; c < copies; c++) {
              const res = await this.electronSpooler.printRaw(targetPrinterName, bytes, docName);
              if (!res || !res.success) {
                throw new Error(res?.message || `Failed to print to "${targetPrinterName}". Please check if printer is connected and turned on.`);
              }
            }
            return 'PRINT_SUCCESS';
          }
        }
        const base64 = this.toBase64(bytes);
        return await firstValueFrom(this.printAgentService.sendRawBytesToPrintAgent(targetPrinterName, base64, copies, config));
      })()
    );
  }

  /**
   * Ready-made HTML-a (eg: Cash Register close report) configured printer-ku anuppum.
   * Electron-la raster spooler, browser-la print agent (sendToPrintAgent) vazhiya.
   */
  public printHtml(html: string, config?: any): Observable<any> {
    return this.printAgentService.sendToPrintAgent(html, config || DEFAULT_RECEIPT_CONFIG);
  }

  /**
   * Unified Single Entry Dispatcher across ALL document types:
   * SALE | REPRINT | PRE_ORDER_ADVANCE | PRE_BILL | TEST_PRINT | KOT | TOKEN | SHIFT_REPORT
   */
  public printDocument(request: {
    type: 'SALE' | 'REPRINT' | 'PRE_ORDER_ADVANCE' | 'PRE_BILL' | 'TEST_PRINT' | 'KOT' | 'TOKEN' | 'SHIFT_REPORT';
    params: any;
    config?: any;
    layoutConfig?: any;
    renderedHtml?: string;
  }): Observable<any> {
    switch (request.type) {
      case 'KOT':
        return this.printKOT(request.params as KOTPrintParams, request.config, request.renderedHtml);
      case 'TOKEN':
        return this.printToken(request.params as TokenPrintParams, request.config);
      case 'SHIFT_REPORT': {
        const html = this.buildShiftReportHtml(request.params as ShiftReportPrintParams);
        return this.printAgentService.sendToPrintAgent(html, request.config || DEFAULT_RECEIPT_CONFIG);
      }
      case 'SALE':
      case 'REPRINT':
      case 'PRE_ORDER_ADVANCE':
      case 'PRE_BILL':
      case 'TEST_PRINT':
      default: {
        const receiptParams: PrintReceiptParams = {
          ...(request.params || {}),
          slipKind: request.params?.slipKind || request.type,
          isReprint: request.type === 'REPRINT' ? true : request.params?.isReprint
        };
        return this.printReceipt(receiptParams, request.config || DEFAULT_RECEIPT_CONFIG, request.layoutConfig, request.renderedHtml);
      }
    }
  }
}
