/**
 * UnifiedReceiptBuilder -
 *
 * Single unified native ESC/POS receipt builder used by BOTH:
 *  1. Print Studio Live Test Print ("Print Sample (saved settings)")
 *  2. Real POS Billing Screen ("Save & Print", Reprint, Direct Bill)
 *
 * Fully respects ALL ReceiptLayoutConfig properties:
 *  - 15 Presets (Classic, Compact, Star Border, Elegant, Dotted, Flourish, etc.)
 *  - Typography (fontSize, fontSizePx, fontWeight, fontStyle, fontFamily)
 *  - Store Logo (widthPercent, spaceAbove, spaceBelow, alignment)
 *  - Store Header (storeName, tagline, address, phoneLabel, phoneNumbers, gstin, fssai)
 *  - Dynamic Items Table Columns (show/hide Item, Qty, MRP, Rate, Discount, Tax, Amount)
 *  - Bill Metadata Fields (Left / Right aligned dynamic rows)
 *  - Totals & Summaries (Total Items, Total Qty, Discount, Round Off, NET TOTAL, Words)
 *  - Payment Breakdown (Mode, Tendered, Change)
 *  - Footer & Branding
 */

import { ESCPOSBuilder, PaperProfile, PAPER_80MM, fontBPaperConfig } from '../engines/escpos-builder';
import { PrintReceiptParams, ReceiptSlipKind } from '../models/printing.model';
import { numberToIndianWords, resolveCounterDisplayName, formatKotLast6Digits, formatPrintLineNumber, resolveLineDecimals } from './receipt-print.builder';
import { getBranchHeaderLines, getBranchFooterLines, resolveBranchHeaderPrintLines } from '../branch-print-extras';
import { normalizeItemColumns } from '../../../views/print-studio/models/thermal-presets.data';

export class UnifiedReceiptBuilder {

  /** Item line decimals (Print & Design toggles); build-ku munnadi layout-la irundhu set aagum */
  private static lineDec: { qty: boolean; rate: boolean; amount: boolean } = { qty: false, rate: true, amount: true };

  /**
   * Resolves effective slip kind from params (request-driven single-template switch).
   */
  public static resolveSlipKind(params: PrintReceiptParams): ReceiptSlipKind {
    if (params.slipKind) return params.slipKind;
    if (params.isReprint) return 'REPRINT';
    return 'SALE';
  }

  /**
   * Builds Sample PrintReceiptParams matching Print Studio Live Preview (moved from DualPrintEngineService).
   */
  public static buildSampleParams(
    layout: any,
    items: any[],
    calc: { subTotal: number; totalDiscount: number; netTotal: number; roundOff: number; finalTotal: number; totalQty: number; savings: number; words: string },
    branchData?: any
  ): PrintReceiptParams {
    const sampleParams: PrintReceiptParams = {
      slipKind: 'SAMPLE',
      orderNo: 'SAMPLE-001',
      tableName: 'T-04',
      waiterName: 'Admin',
      cashierName: 'Admin',
      cart: (items || []).map(it => ({
        Product_Name: it.name,
        qty: it.qty,
        rate: it.rate,
        Selling_Price: it.rate,
        MRP_Price: it.mrp,
        Discount_Amount: it.discount || 0,
        Total_Amount: it.amount || (it.qty * it.rate)
      })) as any,
      subTotal: calc.subTotal,
      gstAmount: 0,
      receiptServiceCharge: 0,
      receiptGrandTotal: calc.finalTotal,
      receiptCashPaid: calc.finalTotal + 75,
      receiptChangeDue: 75,
      discountAmount: calc.totalDiscount,
      paymentMode: 'CASH',
      dateStr: new Date().toLocaleDateString('en-IN'),
      amountInWords: calc.words,
      savings: calc.savings,
      branchProfile: {
        branchData: branchData || {},
        restaurantName: String(branchData?.Branch_Name || layout?.header?.storeName || '').trim(),
        headerText: String(branchData?.Header || layout?.header?.tagline || '').trim(),
        addressLine1: String(branchData?.Address || layout?.header?.address || '').trim(),
        phone: String(branchData?.Phone_No || layout?.header?.phoneNumbers || '').trim(),
        mobile: String(branchData?.Mobile_No || '').trim(),
        gstin: String(branchData?.GST_UIN || layout?.header?.gstin || '').trim(),
        fssai: String(branchData?.FSSAI_No || layout?.header?.fssaiNumber || '').trim(),
        footerText: String(branchData?.Footer || layout?.footer?.thankYouMessage || '').trim()
      } as any
    };
    return sampleParams;
  }

  /**
   * Builds Hardware Calibration + Test Receipt (Column Ruler + Raster Ladder + Test Slip)
   * using the single UnifiedReceiptBuilder pipeline.
   */
  public static buildHardwareTestReceipt(
    paper: PaperProfile = PAPER_80MM,
    storeName: string = 'Bros IT Solution',
    customText?: string
  ): ESCPOSBuilder {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

    const params: PrintReceiptParams = {
      slipKind: 'HARDWARE_TEST',
      hardwareRuler: true,
      orderNo: 'TEST001',
      tableName: '',
      waiterName: '',
      orderType: 'retail',
      dateStr: `${dateStr} ${timeStr}`,
      cart: [
        { Product_Name: 'Test Item 1', qty: 2, Selling_Price: 100, MRP_Price: 100, Total_Amount: 200 } as any,
        { Product_Name: 'Test Item 2', qty: 1, Selling_Price: 150, MRP_Price: 150, Total_Amount: 150 } as any
      ],
      subTotal: 350,
      gstAmount: 0,
      receiptServiceCharge: 0,
      receiptGrandTotal: 350,
      receiptCashPaid: 350,
      receiptChangeDue: 0,
      paymentMode: 'CASH',
      documentSubtitle: 'Test Print',
      testMessage: customText?.trim() || undefined,
      customFooterLines: ['Printer test successful!', 'Powered by Bros IT Solution'],
      branchProfile: {
        restaurantName: storeName || 'Bros IT Solution'
      }
    };

    const minimalLayout = {
      stylePreset: 'Classic',
      header: { storeName: storeName || 'Bros IT Solution' },
      items: {
        boldHeaders: true,
        columns: [
          { id: 'item', enabled: true },
          { id: 'qty', enabled: true },
          { id: 'amount', enabled: true }
        ]
      },
      totals: { showPaymentBreakdown: true, showRoundOff: false, showTotalItems: false, showTotalQty: false },
      footer: { showThankYou: false, showPoweredBy: false, showTerms: false, showCustomFooter: false }
    };

    return this.buildBuilder(params, paper, minimalLayout);
  }

  /**
   * Emits Font A / Font B Column Ruler and Raster Width Ladder for printer hardware diagnostics.
   */
  private static emitHardwareRuler(b: ESCPOSBuilder, paper: PaperProfile): void {
    const fontB = fontBPaperConfig(paper);

    b.align('left')
      .line('COLUMN RULER - the | must be the last character on the line')
      .ruler({ width: paper.charsPerLine })
      .line(`Font A: ${paper.charsPerLine} columns (${paper.dotWidth} dots)`)
      .feed(1)
      .setFont('B')
      .ruler({ width: fontB.charsPerLine })
      .setFont('A')
      .line(`Font B: ${fontB.charsPerLine} columns`)
      .feed(1);

    const H = 20;
    const bar = (dots: number) => {
      const widthBytes = Math.floor(dots / 8);
      const W = widthBytes * 8;
      const data = new Uint8Array(widthBytes * H);
      const set = (x: number, y: number) => {
        if (x < 0 || x >= W || y < 0 || y >= H) return;
        data[y * widthBytes + (x >> 3)] |= 1 << (7 - (x & 7));
      };
      for (let x = 0; x < W; x++) {
        set(x, H - 1);
        set(x, H - 2);
      }
      for (let x = 0; x < W; x += 64) {
        for (let y = x % 128 === 0 ? 4 : 10; y < H; y++) {
          set(x, y);
          set(x + 1, y);
        }
      }
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < 8; x++) set(x, y);
        for (let x = W - 8; x < W; x++) set(x, y);
      }
      return { data, widthBytes };
    };

    b.align('left')
      .line('RASTER WIDTH LADDER')
      .line('Widest bar with a BLACK BLOCK AT BOTH ENDS')
      .line("is this printer's real image width.")
      .feed(1);

    const ladderWidths = paper.dotWidth <= 384
      ? [288, 320, 352, 384]
      : [448, 480, 512, 528, 544, 560, 576];

    for (const dots of ladderWidths) {
      if (dots <= paper.dotWidth) {
        const { data, widthBytes } = bar(dots);
        b.line(`${dots} dots / ${widthBytes} bytes`);
        b.printRasterImage(data, widthBytes, H);
      }
    }
    b.feed(1).divider('=');
  }

  /**
   * Main Entry Point: Builds a complete, production-grade ESC/POS byte buffer.
   */
  public static build(
    params: PrintReceiptParams,
    paper: PaperProfile = PAPER_80MM,
    layout?: any,
    logoRaster?: { data: Uint8Array; widthBytes: number; height: number }
  ): Uint8Array {
    return this.buildBuilder(params, paper, layout, logoRaster).toUint8Array();
  }

  /**
   * Core ESC/POS Builder returning the ESCPOSBuilder instance (for direct Base64 / Uint8Array output).
   */
  public static buildBuilder(
    params: PrintReceiptParams,
    paper: PaperProfile = PAPER_80MM,
    layout?: any,
    logoRaster?: { data: Uint8Array; widthBytes: number; height: number }
  ): ESCPOSBuilder {
    const b = new ESCPOSBuilder(paper);
    const slipKind = this.resolveSlipKind(params);

    if (params.hardwareRuler) {
      this.emitHardwareRuler(b, paper);
    }

    // ── 1. Preset & Divider Resolution (BillMain: resolveDesign) ─────────────
    const presetName = (layout?.stylePreset || 'Classic').toLowerCase();
    let majorChar = '-';
    let topBorder = false;

    if (presetName.includes('lined') || presetName.includes('double header')) {
      majorChar = '=';
    } else if (presetName.includes('elegant') || presetName.includes('flourish')) {
      majorChar = '~';
    } else if (presetName.includes('star') || presetName.includes('celebration')) {
      majorChar = '*';
      topBorder = true;
    } else if (presetName.includes('dotted')) {
      majorChar = '.';
      topBorder = true;
    } else if (presetName.includes('underline')) {
      majorChar = '_';
    } else if (presetName.includes('bordered')) {
      majorChar = '-';
      topBorder = true;
    } else {
      majorChar = '-'; // Classic, Compact, Dense Grid, etc. use '-'
    }

    b.setDefaultDividerChar(majorChar);

    // ── 2. Font Style & Typography Setup (BillMain: applyFontStyle) ──────────
    const fontStyle = (layout?.typography?.fontStyle || 'standard').toLowerCase();
    const fam = (layout?.typography?.fontFamily || '').toLowerCase();
    const isBaseFontB =
      fam === 'native-font-b' ||
      fontStyle.includes('small') ||
      fontStyle === 'b' ||
      fontStyle === 'small_wide' ||
      fontStyle.includes('typewriter') ||
      fontStyle === 'b2';
    if (fam === 'native-font-b' || fontStyle.includes('small') || fontStyle === 'b' || fontStyle === 'small_wide') {
      b.setFont('B'); // Font B (9×17 dots) - 64 cols on 80mm
    } else if (fontStyle.includes('big') || fontStyle === 'a2' || fontStyle === 'big_print') {
      b.setFont('A').size(2, 1);
    } else if (fontStyle.includes('typewriter') || fontStyle === 'b2') {
      b.setFont('B').size(2, 1);
    } else {
      b.setFont('A'); // Font A (12×24 dots) - 48 cols on 80mm
    }

    // Font Size Scaling (Slider: 10.5px / normal / large / huge)
    const fs = (layout?.typography?.fontSize || '').toLowerCase();
    const fsPx = Number(layout?.typography?.fontSizePx || 0);
    if (fs === 'huge' || fs === 'extralarge' || fsPx >= 16) {
      b.setBaseSize(2, 1);
    } else {
      b.setBaseSize(1, 1);
    }

    // Font Weight Scaling (Slider: Normal / Medium / Bold / Heavy)
    const fw = (layout?.typography?.fontWeight || '').toLowerCase();
    const fwNum = Number(layout?.typography?.fontWeightNum || 400);
    if (fw === 'heavy' || fwNum >= 800) {
      b.setBaseWeight(true); // ESC E (bold) + ESC G (double-strike)
    } else if (fw === 'bold' || fw === 'medium' || fwNum >= 600) {
      b.setBoldEnabled(true);
    } else if (fw === 'light' || fwNum <= 300) {
      b.setBoldEnabled(false);
      b.setBaseWeight(false);
    }

    // ── 3. Optional Top Decorative Border ────────────────────────────────────
    if (topBorder) {
      b.divider();
    }

    // ── 4. Store Heading ABOVE Logo (Dynamic order: Heading -> Logo -> Details/Address) ──
    b.align('center');
    const hasDynamicBranchFields = Array.isArray(layout?.branchHeaderFields) && layout.branchHeaderFields.length > 0;
    const resolvedHeader = resolveBranchHeaderPrintLines(params, layout);
    const wrapHeading = !!(layout?.header?.storeNameWrap ?? resolvedHeader.storeNameWrap);

    const emitNativeHeading = (txt: string, fsDelta = 0) => {
      if (!txt) return;
      const hMul = fsDelta <= -4 ? 1 : (fsDelta >= 14 ? 4 : (fsDelta >= 6 ? 3 : 2));
      if (!wrapHeading && txt.length > paper.charsPerLine) {
        b.setFont('B').bold(true).size(1, Math.min(3, hMul)).line(txt).normalSize().bold(false);
        if (!isBaseFontB) b.setFont('A');
      } else if (fsDelta >= 6 && (wrapHeading || txt.length * 2 <= paper.charsPerLine)) {
        const doubleH = fsDelta >= 14 ? 3 : 2;
        b.bold(true).size(2, doubleH).line(txt).normalSize().bold(false);
      } else {
        b.bold(true).size(1, hMul).line(txt).normalSize().bold(false);
      }
    };

    const emitStyledNativeLine = (txt: string, fsDelta = 0) => {
      if (!txt) return;
      if (fsDelta >= 12 && txt.length * 2 <= paper.charsPerLine) {
        b.bold(true).size(2, 2).line(txt).normalSize().bold(false);
      } else if (fsDelta >= 6) {
        b.bold(true).size(1, 2).line(txt).normalSize().bold(false);
      } else if (fsDelta >= 2) {
        b.bold(true).line(txt).bold(false);
      } else if (fsDelta <= -2) {
        b.setFont('B').line(txt);
        if (!isBaseFontB) b.setFont('A');
      } else {
        b.line(txt);
      }
    };

    if (hasDynamicBranchFields || resolvedHeader.topLines.length > 0) {
      for (const ln of resolvedHeader.topLines.filter(l => l.isTitle)) {
        emitNativeHeading(ln.text, ln.fontSize || 0);
      }
    } else {
      const storeName = layout?.header?.storeName || layout?.storeDetails?.name || params.branchProfile?.restaurantName || '';
      emitNativeHeading(storeName);
    }

    // ── 5. Store Logo Raster (Placed BELOW Store Heading) ──────────────────────
    if (logoRaster && layout?.logo?.enabled !== false) {
      const spaceAbove = Number(layout?.logo?.spaceAbove || 0);
      if (spaceAbove > 0) b.feed(spaceAbove);

      const align = layout?.logo?.alignment || 'center';
      b.align(align);
      b.printRasterImage(logoRaster.data, logoRaster.widthBytes, logoRaster.height);

      const spaceBelow = Number(layout?.logo?.spaceBelow ?? 1);
      if (spaceBelow > 0) b.feed(spaceBelow);
    }

    // ── 5a. Remaining Store Details / Address (Placed BELOW Logo dynamically) ─
    b.align('center');
    if (hasDynamicBranchFields || resolvedHeader.topLines.length > 0) {
      for (const ln of resolvedHeader.topLines.filter(l => !l.isTitle)) {
        emitStyledNativeLine(ln.text, ln.fontSize || 0);
      }
    } else {
      const tagline = layout?.header?.tagline || layout?.storeDetails?.tagline || params.branchProfile?.headerText;
      if (tagline) b.line(tagline);

      const address = layout?.header?.address || layout?.storeDetails?.address || params.branchProfile?.addressLine1;
      if (address) b.line(address);

      const phone = layout?.header?.phoneNumbers || layout?.storeDetails?.phone || params.branchProfile?.phone || params.branchProfile?.mobile;
      if (phone) {
        const phLabel = layout?.header?.phoneLabel || 'Ph';
        b.line(phone.toLowerCase().startsWith('ph') || phone.toLowerCase().startsWith('tel') ? phone : `${phLabel}: ${phone}`);
      }

      const gstin = layout?.header?.gstin || layout?.storeDetails?.gstin || params.branchProfile?.gstin;
      if (gstin) {
        b.line(gstin.toLowerCase().startsWith('gstin') ? gstin : `GSTIN: ${gstin}`);
      }
    }

    if (!hasDynamicBranchFields) {
      for (const hl of getBranchHeaderLines(params)) {
        b.line(hl);
      }
    }

    if (resolvedHeader.docTypeLines.length > 0) {
      b.divider();
      const dtFs = resolvedHeader.docTypeFontSize || 0;
      for (const dt of resolvedHeader.docTypeLines) {
        if (dtFs >= 6) {
          b.align('center').bold(true).size(1, 2).line(dt).normalSize().bold(false);
        } else if (dtFs <= -2) {
          b.align('center').setFont('B').bold(true).line(dt).bold(false);
          if (!isBaseFontB) b.setFont('A');
        } else {
          b.align('center').bold(true).line(dt).bold(false);
        }
      }
    }

    if (params.documentSubtitle && !params.documentTitle) {
      b.line(params.documentSubtitle);
    }

    b.divider();

    // ── 5b. Conditional Document Title / Reprint Banner ──────────────────────
    if (params.documentTitle) {
      b.header(params.documentTitle);
      if (params.documentSubtitle) {
        b.align('center').line(params.documentSubtitle);
      }
      b.divider('-');
    }
   /*  if (params.isReprint || slipKind === 'REPRINT') {
      b.align('center').bold(true).line('*** REPRINT ***').bold(false);
      b.divider('-');
    } */

    // ── 6. Order Metadata Section (Request-Driven + Left/Right Pairs) ────────
    b.align('left');
    if (slipKind === 'PRE_ORDER_ADVANCE') {
      const custDisplay = `${params.customer || 'Walk-in Customer'}${params.customerPhone ? ` (${params.customerPhone})` : ''}`;
      b.bold(true).line(`Customer: ${custDisplay}`).bold(false);
      const bDate = params.bookingDate || params.dateStr || new Date().toLocaleDateString('en-IN');
      const dType = params.orderType || 'STORE_PICKUP';
      if (paper.charsPerLine <= 36) {
        b.line(`Date: ${bDate}`);
        b.line(`Type: ${dType}`);
      } else {
        b.twoColumn(`Date: ${bDate}`, `Type: ${dType}`);
      }
      b.bold(true).line(`Pre-Order No: ${params.preOrderNo || params.orderNo || '-'}`).bold(false);
      if (params.deliveryDue) {
        b.divider('-');
        b.bold(true).twoColumn('Delivery Due:', params.deliveryDue).bold(false);
      }
      if (params.deliveryAddress) b.line(`Address: ${params.deliveryAddress}`);
      if (params.remarks) b.line(`Remarks: ${params.remarks}`);
    } else if (slipKind === 'PRE_BILL') {
      const modeLabel = params.orderType || 'DELIVERY';
      b.twoColumn(`Order No: ${params.orderNo || '-'}`, modeLabel);
      const dStr = params.dateStr || new Date().toLocaleString('en-IN');
      if (params.kotNo) {
        b.twoColumn(`KOT No: ${params.kotNo}`, dStr);
      } else {
        b.line(`Date: ${dStr}`);
      }
      if (params.driverName) {
        b.twoColumn(`Driver: ${params.driverName}`, params.driverPhone || '');
      }
      if (params.customer || params.customerPhone) {
        b.line(`Customer: ${params.customer || '-'}${params.customerPhone ? ' (' + params.customerPhone + ')' : ''}`);
      }
      if (params.deliveryAddress) b.line(`Address: ${params.deliveryAddress}`);
      if (params.remarks) b.line(`Note: ${params.remarks}`);
    } else {
      const metaRows = this.resolveMetaRows(layout?.metaFields, params);
      for (const row of metaRows) {
        if (row.left || row.right) {
          b.twoColumn(row.left, row.right);
        }
      }
      if (params.testMessage) {
        b.divider('-');
        b.align('center').bold(true).line(params.testMessage).bold(false).align('left');
      }
    }
    b.divider();

    // ── 7. Items Table Header & Rows (Dynamic Column Layout) ──────────────────
    const cols = (slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL')
      ? ['item', 'qty', 'rate', 'amount']
      : this.resolveEnabledColumns(layout?.items?.columns);
    const longNameMode = layout?.items?.longItemNames || 'shorten';
    this.lineDec = resolveLineDecimals(layout?.items);

    if (longNameMode === 'wrap_below') {
      // Stacked 2-line mode only when explicitly configured as Wrap below
      this.emitNarrowItemsTable(b, params.cart || [], cols, paper.charsPerLine, layout?.items?.boldHeaders !== false);
    } else {
      // All paper widths (58mm/32 cols, 80mm-42, 80mm-48, 112mm): keep aligned columns; only Item wraps or shortens
      this.emitStandardItemsTable(b, params.cart || [], cols, paper.charsPerLine, layout?.items?.boldHeaders !== false, longNameMode, !!layout?.items?.showUnitWithQty);
    }

    b.tightDivider();

    // ── 8. Totals & Summaries Section (WYSIWYG 1:1 Parity with Live Preview) ──
    b.align('left');

    const totalQty = (params.cart || []).reduce((acc: number, it: any) => acc + (Number(it.qty || it.quantity || 1)), 0);
    const totalItems = (params.cart || []).length;
    const discAmount = params.discountAmount || 0;

    // Subtotal / Discount / Charges / TOTAL line (matching Live Preview + PreOrder/PreBill)
    if (slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL') {
      b.twoColumn('Subtotal', `Rs. ${(params.subTotal || 0).toFixed(2)}`);
      if (discAmount > 0) b.twoColumn('Discount', `(-) Rs. ${discAmount.toFixed(2)}`);
      if (params.receiptServiceCharge && params.receiptServiceCharge > 0) {
        b.twoColumn('Service Charge', `(+) Rs. ${params.receiptServiceCharge.toFixed(2)}`);
      }
      if (params.deliveryCharge && params.deliveryCharge > 0) {
        b.twoColumn('Delivery Charge', `(+) Rs. ${params.deliveryCharge.toFixed(2)}`);
      }
      if (params.additionalCharge && params.additionalCharge > 0) {
        b.twoColumn('Additional Charge', `(+) Rs. ${params.additionalCharge.toFixed(2)}`);
      }
      if (params.gstAmount && params.gstAmount > 0) {
        b.twoColumn('GST Tax', `Rs. ${params.gstAmount.toFixed(2)}`);
      }
    } else {
      if (discAmount > 0 && layout?.totals?.showItemDiscount !== false) {
        const subT = params.subTotal || 0;
        const discPct = subT > 0 ? ` (${Math.round((discAmount / subT) * 100)}%)` : '';
        b.twoColumn(`Discount${discPct}:`, `-${discAmount.toFixed(2)}`);
      }

      b.bold(true).size(1, 2).twoColumn(slipKind === 'HARDWARE_TEST' ? 'Subtotal:' : 'TOTAL:', slipKind === 'HARDWARE_TEST' ? `${(params.subTotal || 0).toFixed(2)}` : `Rs. ${(params.subTotal || 0).toFixed(2)}`).normalSize().bold(false);

      if (params.receiptServiceCharge && params.receiptServiceCharge > 0) {
        b.twoColumn('Service Charge:', params.receiptServiceCharge.toFixed(2));
      }
      if (params.deliveryCharge && params.deliveryCharge > 0) {
        b.twoColumn('Delivery Charge:', params.deliveryCharge.toFixed(2));
      }
    }

    // Round Off
    const finalTotal = params.receiptGrandTotal || params.subTotal || 0;
    const rounded = Math.round(finalTotal);
    const roundOff = params.roundOffAmount !== undefined ? params.roundOffAmount : (rounded - finalTotal);
    if (layout?.totals?.showRoundOff && Math.abs(roundOff) >= 0.01) {
      b.twoColumn('Round Off:', roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2));
    }

    b.tightDivider();

    // NET TOTAL (or TOTAL ORDER AMOUNT / COLLECT AMOUNT)
    const grandTotalLabel = params.totalLabel || (
      slipKind === 'PRE_ORDER_ADVANCE' ? 'TOTAL ORDER AMOUNT' :
      slipKind === 'PRE_BILL' ? 'COLLECT AMOUNT' :
      slipKind === 'HARDWARE_TEST' ? 'TOTAL:' : 'NET TOTAL:'
    );
    b.bold(true).size(1, 2);
    b.twoColumn(grandTotalLabel, slipKind === 'HARDWARE_TEST' ? finalTotal.toFixed(2) : `Rs. ${finalTotal.toFixed(2)}`);
    b.normalSize().bold(false);

    // Pre-Order Advance / Balance Due Block
    if (params.advancePaid !== undefined || params.balanceDue !== undefined) {
      b.tightDivider(22, '-');
      if (params.advancePaid !== undefined) {
        b.bold(true).twoColumn('ADVANCE PAID:', `Rs. ${Number(params.advancePaid || 0).toFixed(2)}`).bold(false);
      }
      if (params.balanceDue !== undefined) {
        b.bold(true).size(1, 2).twoColumn('BALANCE DUE:', `Rs. ${Number(params.balanceDue || 0).toFixed(2)}`).normalSize().bold(false);
        b.tightDivider(22, '=');
      } else {
        b.tightDivider();
      }
    }

    // Total Items & Total Qty
    if (layout?.totals?.showTotalItems || layout?.totals?.showTotalQty || slipKind === 'PRE_ORDER_ADVANCE') {
      if (params.advancePaid === undefined) b.tightDivider();
      const showItems = slipKind === 'PRE_ORDER_ADVANCE' || !!layout?.totals?.showTotalItems;
      const showQty = slipKind === 'PRE_ORDER_ADVANCE' || !!layout?.totals?.showTotalQty;
      const leftPart = showItems ? `Total Items: ${totalItems}` : '';
      const rightPart = showQty ? `Total Qty: ${(() => { const _q = Math.round(Number(totalQty || 0) * 1000) / 1000; return Number.isInteger(_q) ? String(_q) : _q.toFixed(3); })()}` : '';
      b.bold(true).size(1, 2).twoColumn(leftPart, rightPart).normalSize().bold(false);
    }

    // Savings Badge (if enabled)
    const savings = Number(params.savings || 0);
    if (layout?.totals?.showSavingsBadge && savings > 0) {
      b.tightDivider();
      b.align('center').bold(true).line(`You Saved Rs. ${savings.toFixed(2)}`).bold(false).align('left');
    }

    // Amount in Words (if enabled)
    if (layout?.totals?.showAmountInWords) {
      const words = params.amountInWords || numberToIndianWords(finalTotal);
      if (words) {
        b.divider();
        b.align('center').line(words).align('left');
      }
    }

    // Payment Breakdown (skip when hidePayment=true e.g. Pre-Bill / Unpaid Advance)
    if (!params.hidePayment && layout?.totals?.showPaymentBreakdown) {
      b.divider();
      if (slipKind === 'HARDWARE_TEST') {
        b.twoColumn('Status:', 'PAID');
      } else {
        b.twoColumn(`Payment: ${params.paymentMode || 'CASH'}`, 'Status: PAID');
        if (params.receiptCashPaid && params.receiptCashPaid > 0) {
          b.twoColumn('Tendered:', params.receiptCashPaid.toFixed(2));
        }
        if (params.receiptChangeDue && params.receiptChangeDue > 0) {
          b.twoColumn('Change:', params.receiptChangeDue.toFixed(2));
        }
      }
    }

    // ── 9. Footer Message & Branding (Respecting Show/Hide Toggles Exactly) ───
    b.align('center');

    // App Settings / Branch Master Footer
    if (hasDynamicBranchFields) {
      if (resolvedHeader.footerItems.length) {
        b.divider();
        for (const fi of resolvedHeader.footerItems) {
          emitStyledNativeLine(fi.text, fi.fontSize || 0);
        }
      }
    } else {
      const branchFooterLines = getBranchFooterLines(params);
      if (branchFooterLines.length) {
        b.divider();
        for (const fl of branchFooterLines) {
          b.line(fl);
        }
      }
    }

    if (params.customFooterLines && params.customFooterLines.length > 0) {
      b.divider();
      for (const cfl of params.customFooterLines) {
        b.line(cfl);
      }
    }

    const showThankYou = layout?.footer?.showThankYou ?? true;
    const thankYouText = (layout?.footer?.thankYouMessage || params.branchProfile?.footerText || '').trim();
    if (showThankYou && thankYouText) {
      b.divider();
      b.bold(true).line(thankYouText).bold(false);
    }

    const showTerms = layout?.footer?.showTerms ?? false;
    const termsText = (layout?.footer?.termsAndConditions || '').trim();
    if (showTerms && termsText) {
      b.line(termsText);
    }

    const showCustom = layout?.footer?.showCustomFooter ?? false;
    const customText = (layout?.footer?.customFooterText || '').trim();
    if (showCustom && customText) {
      b.line(customText);
    }

    const showPoweredBy = layout?.footer?.showPoweredBy ?? true;
    const poweredByText = (layout?.footer?.poweredByText || 'Powered by SmartPOS').trim();
    if (showPoweredBy && poweredByText) {
      b.line(poweredByText);
    }

    // ── 10. Hardware Cut (Respects Printer Config Auto-Cut & Partial/Full) ───
    const feedLines = params.feedLinesBeforeCut !== undefined && params.feedLinesBeforeCut >= 0
      ? params.feedLinesBeforeCut
      : 2;
    const endCmd = String(params.endCommand || '').toLowerCase();
    if (params.autoCut === false) {
      b.feed(Math.max(1, feedLines));
    } else if (endCmd.includes('partial')) {
      b.partialCut(Math.max(1, feedLines));
    } else {
      b.cut(Math.max(2, feedLines));
    }

    return b;
  }

  /**
   * Resolves enabled metadata fields into Left / Right row pairs.
   */
  private static resolveMetaRows(
    metaFields: any[] | undefined,
    params: PrintReceiptParams
  ): Array<{ left: string; right: string }> {
    if (!metaFields || metaFields.length === 0) {
      // Default 3 standard rows
      const cleanBillNo = (params.orderNo || (params as any).billNo || (params as any).Bill_No || (params as any).Bill_Id || (params as any).billId || '').toString().replace(/^#\s*/, '');
      const billLabel = `Bill No:${cleanBillNo}`;
      const dateStr = params.dateStr || new Date().toLocaleDateString('en-IN');
      const cashierLabel = `Cashier: ${params.cashierName || params.waiterName || 'Admin'}`;
      const counterLabel = `Counter: ${resolveCounterDisplayName(params.tillName || params.tillCode) || 'Counter 1'}`;
      const custDisplay = params.customer ? `Customer: ${params.customer}` : '';
      const orderTypeLabel = params.orderType ? `Type: ${params.orderType}` : '';

      return [
        { left: billLabel, right: `Date: ${dateStr}` },
        { left: cashierLabel, right: counterLabel },
        { left: custDisplay, right: orderTypeLabel }
      ];
    }

    const enabled = metaFields.filter((f: any) => f.enabled);
    const leftItems = enabled.filter((f: any) => f.slot === 'left');
    const rightItems = enabled.filter((f: any) => f.slot === 'right');
    const maxRows = Math.max(leftItems.length, rightItems.length);
    const rows: Array<{ left: string; right: string }> = [];

    const formatField = (f: any): string => {
      if (!f) return '';
      const prefix = f.prefix ? `${f.prefix} ` : '';
      switch (f.id) {
        case 'billNo': {
          const cleanBillNo = (params.orderNo || (params as any).billNo || (params as any).Bill_No || (params as any).Bill_Id || (params as any).billId || '').toString().replace(/^#\s*/, '');
          let pfx = f.prefix;
          if (!pfx || pfx === '#' || pfx.trim() === '') {
            pfx = 'Bill No :';
          }
          const formattedPfx = pfx.trim().endsWith(':') ? `${pfx.trim()} ` : `${pfx.trim()} : `;
          return `${formattedPfx}${cleanBillNo}`;
        }
        case 'dateTime': return `${prefix}${params.dateStr || new Date().toLocaleDateString('en-IN')}`;
        case 'cashier': return `${prefix}${params.cashierName || 'Admin'}`;
        case 'counter': return `${prefix}${resolveCounterDisplayName(params.tillName || params.tillCode) || 'Counter 1'}`;
        case 'customer': return params.customer ? `${prefix}${params.customer}${params.customerPhone ? ' (' + params.customerPhone + ')' : ''}` : '';
        case 'orderType': return `${prefix}${params.orderType || 'Dine-In'}`;
        case 'table': return params.tableName ? `${prefix}${params.tableName}` : '';
        case 'kot': {
          const raw = params.kotNo || (params as any).kot_no || (params as any).KOT_No || ((params as any).kotId ? String((params as any).kotId) : '');
          const k = formatKotLast6Digits(raw);
          return k ? `${prefix}${k}` : '';
        }
        case 'captain': return params.waiterName ? `${prefix}${params.waiterName}` : '';
        case 'token': return (params.tokenNumber || 0) > 0 ? `${prefix}${params.tokenNumber}` : '';
        default: return `${prefix}${f.sampleValue || ''}`;
      }
    };

    for (let i = 0; i < maxRows; i++) {
      rows.push({
        left: formatField(leftItems[i]),
        right: formatField(rightItems[i])
      });
    }

    return rows;
  }

  /**
   * Resolves enabled item columns (always keeping S.No first when enabled).
   */
  private static resolveEnabledColumns(columns?: any[]): string[] {
    const normalized = normalizeItemColumns(columns);
    const enabled = normalized.filter((c: any) => c.enabled).map((c: any) => c.id);
    return enabled.length > 0 ? enabled : ['sno', 'item', 'qty', 'mrp', 'rate', 'amount'];
  }

  /**
   * Standard & 58mm Tabular Emitter with Dynamic Columns (only Item column wraps or truncates).
   */
  private static emitStandardItemsTable(
    b: ESCPOSBuilder,
    items: any[],
    cols: string[],
    charsPerLine: number,
    boldHeaders: boolean,
    longNameMode: 'shorten' | 'wrap' | 'wrap_below' = 'shorten',
    showUnitWithQty: boolean = false
  ): void {
    const is58 = charsPerLine <= 36;
    const is42 = !is58 && charsPerLine <= 44;

    const colWidthSpec: Record<string, { label: string; w: number; left?: boolean }> = {
      sno:      { label: 'SNo',    w: is58 ? 4 : 5, left: true },
      item:     { label: 'Item',   w: 10, left: true },
      qty:      { label: 'Qty',    w: is58 ? (showUnitWithQty ? 5 : 3) : (showUnitWithQty ? 7 : (is42 ? 4 : 6)) },
      unit:     { label: 'Unit',   w: is58 ? 4 : 5 },
      mrp:      { label: 'MRP',    w: is58 ? 7 : (is42 ? 7 : 8) },
      rate:     { label: 'Rate',   w: is58 ? 7 : 8 },
      discount: { label: 'Disc',   w: is58 ? 6 : (is42 ? 6 : 7) },
      tax:      { label: 'Tax',    w: is58 ? 4 : 6 },
      hsn:      { label: 'HSN',    w: is58 ? 5 : 7 },
      amount:   { label: 'Amount', w: is58 ? 8 : (is42 ? 9 : 10) }
    };

    const activeCols = cols.length > 0 ? cols : ['item', 'qty', 'rate', 'amount'];
    const nonItemCols = activeCols.filter(c => c !== 'item');
    const fixedWidthSum = nonItemCols.reduce((sum, c) => sum + (colWidthSpec[c]?.w ?? 7), 0);
    const hasItemCol = activeCols.includes('item');
    const itemWidth = hasItemCol ? Math.max(8, charsPerLine - fixedWidthSum) : 0;

    // Header row
    if (boldHeaders) b.bold(true);
    let hdrLine = '';
    for (const c of activeCols) {
      const spec = colWidthSpec[c] || { label: c.toUpperCase(), w: 7 };
      const w = c === 'item' ? itemWidth : spec.w;
      hdrLine += spec.left
        ? spec.label.substring(0, w).padEnd(w, ' ')
        : spec.label.substring(0, w).padStart(w, ' ');
    }
    b.line(hdrLine);
    b.bold(false).divider('-');

    const wrapNameChunks = (text: string, width: number): string[] => {
      if (text.length <= width) return [text];
      if (longNameMode === 'shorten') {
        return [width > 3 ? `${text.substring(0, width - 3)}...` : text.substring(0, width)];
      }
      const chunks: string[] = [];
      let rem = text;
      while (rem.length > width) {
        let cut = rem.lastIndexOf(' ', width);
        if (cut <= 0) cut = width;
        chunks.push(rem.substring(0, cut).trimEnd());
        rem = rem.substring(cut).trimStart();
      }
      if (rem.length > 0) chunks.push(rem);
      return chunks.length > 0 ? chunks : [''];
    };

    const getCell = (c: string, it: any, idx: number): string => {
      const qtyNum = Number(it.qty || it.quantity || 1);
      const unitStr = String(it.unit || it.UOM_Name || 'pcs');
      const mrpNum = Number(it.MRP_Price || it.mrp || it.Selling_Price || it.rate || 0);
      const rateNum = Number(it.Selling_Price || it.rate || 0);
      const discNum = Number(it.discountAmount || it.Discount_Amount || it.discount || 0);
      const gstPct = Number(it.GST_Percentage || it.tax || 0);
      const amtNum = Number(it.Total_Amount || it.amount || (rateNum * qtyNum));
      switch (c) {
        case 'sno':      return String(idx + 1);
        case 'qty':      return showUnitWithQty
                           ? `${formatPrintLineNumber(qtyNum, 'qty', this.lineDec.qty)}${unitStr}`.substring(0, colWidthSpec['qty'].w)
                           : formatPrintLineNumber(qtyNum, 'qty', this.lineDec.qty);
        case 'unit':     return unitStr;
        case 'mrp':      return mrpNum.toFixed(2);
        case 'rate':     return formatPrintLineNumber(rateNum, 'money', this.lineDec.rate);
        case 'discount': return discNum > 0 ? discNum.toFixed(2) : '-';
        case 'tax':      return gstPct > 0 ? `${gstPct}%` : '-';
        case 'hsn':      return String(it.HSN_Code || it.hsn || '-');
        case 'amount':   return formatPrintLineNumber(amtNum, 'money', this.lineDec.amount);
        default:         return '';
      }
    };

    items.forEach((rawItem, idx) => {
      const it = rawItem as any;
      const baseName = String(it.Product_Name || it.name || 'Item').trim();
      const variant = it.Variant_Name ? ` (${it.Variant_Name})` : '';
      const nameChunks = hasItemCol ? wrapNameChunks(`${baseName}${variant}`, itemWidth) : [''];

      let line1 = '';
      for (const c of activeCols) {
        if (c === 'item') {
          line1 += nameChunks[0].substring(0, itemWidth).padEnd(itemWidth, ' ');
        } else {
          const spec = colWidthSpec[c] || { label: c, w: 7 };
          const val = getCell(c, it, idx);
          line1 += spec.left
            ? val.substring(0, spec.w).padEnd(spec.w, ' ')
            : val.padStart(spec.w, ' ');
        }
      }
      b.line(line1);

      // Extra lines ONLY for wrapped item name continuation (numeric columns never wrap)
      for (let i = 1; i < nameChunks.length; i++) {
        let contLine = '';
        for (const c of activeCols) {
          const w = c === 'item' ? itemWidth : (colWidthSpec[c]?.w ?? 7);
          contLine += c === 'item'
            ? nameChunks[i].substring(0, w).padEnd(w, ' ')
            : ' '.repeat(w);
        }
        b.line(contLine.trimEnd());
      }
    });
  }

  /**
   * Two-Line Wrap Below Table Emitter (explicitly selected via Long Item Names = 'wrap_below').
   */
  private static emitNarrowItemsTable(
    b: ESCPOSBuilder,
    items: any[],
    cols: string[],
    charsPerLine: number = 32,
    boldHeaders: boolean = true
  ): void {
    const numCols = cols.filter(c => c !== 'item');
    const colW = Math.max(7, Math.floor((charsPerLine - 4) / Math.max(1, numCols.length)));
    if (boldHeaders) b.bold(true);
    b.line('Item');
    let subHdr = '    ';
    for (const c of numCols) {
      const lbl = c === 'qty' ? 'Qty' : c === 'mrp' ? 'MRP' : c === 'rate' ? 'Rate' : c === 'discount' ? 'Disc' : c === 'amount' ? 'Amount' : c.toUpperCase();
      subHdr += lbl.padStart(colW, ' ');
    }
    b.line(subHdr.slice(0, charsPerLine));
    b.bold(false).divider('-');

    for (const rawItem of items) {
      const it = rawItem as any;
      const name = String(it.Product_Name || it.name || 'Item').trim();
      const qtyNum = Number(it.qty || it.quantity || 1);
      const mrpNum = Number(it.MRP_Price || it.mrp || it.Selling_Price || it.rate || 0);
      const rateNum = Number(it.Selling_Price || it.rate || 0);
      const discNum = Number(it.discountAmount || it.Discount_Amount || it.discount || 0);
      const amtNum = Number(it.Total_Amount || it.amount || (rateNum * qtyNum));

      b.line(name);
      let vals = '    ';
      for (const c of numCols) {
        const v = c === 'qty' ? formatPrintLineNumber(qtyNum, 'qty', this.lineDec.qty)
          : c === 'mrp' ? mrpNum.toFixed(2)
          : c === 'rate' ? formatPrintLineNumber(rateNum, 'money', this.lineDec.rate)
          : c === 'discount' ? (discNum > 0 ? discNum.toFixed(2) : '-')
          : c === 'amount' ? formatPrintLineNumber(amtNum, 'money', this.lineDec.amount)
          : '-';
        vals += v.padStart(colW, ' ');
      }
      b.line(vals.slice(0, charsPerLine));
    }
  }
}

