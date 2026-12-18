import {
  Component, Input, Output, EventEmitter,
  ChangeDetectionStrategy, ElementRef, ViewChild, OnInit, OnChanges, DoCheck, ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ReceiptLayoutConfig, PaperSize, SlipType, PreviewMode, BillMetaFieldItem, DEFAULT_META_FIELDS } from '../../models/print-studio.model';
import { STYLE_PRESETS_INFO, THERMAL_FONT_FAMILIES } from '../../models/thermal-presets.data';
import { PrintStudioService } from '../../services/print-studio.service';
import { ThermalRasterizer, DualPrintEngineService, PAPER_58MM, PAPER_80MM, PAPER_112MM } from '../../../../core/printing';
import { PrintReceiptParams } from '../../../../core/printing/models/printing.model';
import { buildThermalDesignerReceiptHtml, numberToIndianWords } from '../../../../core/printing/builders/receipt-print.builder';
import { environment } from '../../../../../environments/environment';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-live-thermal-preview',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './live-thermal-preview.component.html',
  styleUrls: ['./live-thermal-preview.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LiveThermalPreviewComponent implements OnInit, OnChanges, DoCheck {
  @Input() layout!: ReceiptLayoutConfig;
  /** Branch Header / Footer (App Settings) preview-kku endha branch */
  @Input() branchCode = '';
  @Input() branchData: any = null;
  /** Print & Design-la Header / Footer switch maarinaa increment -> preview refresh */
  @Input() branchPrintRev = 0;
  @Input() paperSize: PaperSize = '80mm-48';

  readonly paperSizeOptions: Array<{ label: string; value: PaperSize }> = [
    { label: '48 Cols (3")', value: '80mm-48' },
    { label: '42 Cols (3")', value: '80mm-42' },
    { label: '58mm', value: '58mm' },
    { label: '112mm', value: '112mm' }
  ];

  isPaperActive(optValue: PaperSize): boolean {
    if (this.paperSize === optValue) return true;
    // Map legacy '80mm' saved templates to active 48-col pill
    return optValue === '80mm-48' && this.paperSize === '80mm';
  }
  @Input() activeSlip: SlipType = 'Bill';
  @Input() previewMode: PreviewMode = 'Normal';
  @Input() defaultPrinter = '';

  @Output() paperSizeChange = new EventEmitter<PaperSize>();
  @Output() slipChange = new EventEmitter<SlipType>();
  @Output() modeChange = new EventEmitter<PreviewMode>();

  @ViewChild('receiptEl') receiptEl?: ElementRef;

  isPrinting = false;
  safeBillReceiptHtml: SafeHtml = '';
  private lastPreviewSignature = '';

  get previewStoreName(): string {
    const tplBranchName = this.layout?.branchHeaderFields?.find(f => f.id === 'branchName')?.value;
    if (tplBranchName !== undefined && tplBranchName !== null) {
      return String(tplBranchName).trim();
    }
    return String(
      this.branchData?.Branch_Name ||
      this.branchData?.branchName ||
      this.layout?.header?.storeName ||
      ''
    ).trim();
  }

  get previewZoom(): number {
    if (this.paperSize === '58mm') return 0.70;
    if (this.paperSize === '112mm') return 0.55;
    return 0.625; // 80mm
  }

  // Sample invoice data
  sampleBillItems = [
    { name: 'Masala Dosa',        qty: 2, unit: 'pcs', mrp: 125.00, rate: 105.00, hsn: '1905', discount: 0,     tax: 5, amount: 210.00 },
    { name: 'Filter Coffee',      qty: 2, unit: 'pcs', mrp: 50.00,  rate: 42.00,  hsn: '0901', discount: 0,     tax: 5, amount: 84.00  },
    { name: 'Idli (2 pcs)',       qty: 1, unit: 'pcs', mrp: 40.00,  rate: 40.00,  hsn: '1905', discount: 0,     tax: 0, amount: 40.00  },
    { name: 'Paneer Butter Masala',qty:1, unit: 'pcs', mrp: 230.00, rate: 210.00, hsn: '2106', discount: 18.40, tax: 5, amount: 191.60 }
  ];

  sampleKOTItems = [
    { name: 'Masala Dosa', qty: 2, note: 'Less spicy' },
    { name: 'Filter Coffee', qty: 1, note: '' },
    { name: 'Idli', qty: 2, note: 'Extra chutney' }
  ];

  constructor(
    private printService: PrintStudioService,
    private dualPrintEngine: DualPrintEngineService,
    private sanitizer: DomSanitizer,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.syncLogoDataUrl();
    this.updateBillReceiptPreview();
  }

  ngOnChanges() {
    this.syncLogoDataUrl();
    this.updateBillReceiptPreview();
    this.cdr.markForCheck();
  }

  ngDoCheck(): void {
    if (this.activeSlip === 'Bill' && this.layout) {
      try {
        const branchSig = this.branchData ? JSON.stringify(this.branchData) : '';
        const sig = JSON.stringify(this.layout) + '_' + this.paperSize + '_' + this.previewMode + '_' + this.branchCode + '_' + this.branchPrintRev + '_' + branchSig;
        if (sig !== this.lastPreviewSignature) {
          this.lastPreviewSignature = sig;
          this.syncLogoDataUrl();
          this.updateBillReceiptPreview();
          this.cdr.markForCheck();
        }
      } catch {}
    }
  }

  /**
   * Constructs sample print receipt parameters for the Single-Source-of-Truth builder.
   * Reads header values exclusively from Branch Master (branchData).
   */
  getSamplePrintParams(): PrintReceiptParams {
    const isReprint = this.previewMode === 'Reprint';
    const b = this.branchData || {};
    const storeName = String(b.Branch_Name || b.branchName || '').trim();
    const address = String(b.Address || b.address || '').trim();
    const phone = String(b.Phone_No || b.phoneNo || '').trim();
    const mobile = String(b.Mobile_No || b.mobileNo || '').trim();
    const gstin = String(b.GST_UIN || b.gstin || '').trim();
    const logoUrl = this.layout?.logo?.enabled
      ? (this.layout?.logo?.dataUrl || this.layout?.logo?.logoUrl || '')
      : '';

    return {
      orderNo: 'SAMPLE-001',
      kotNo: '#12',
      tableName: 'T-04',
      cashierName: 'Admin',
      waiterName: 'Counter 1',
      cart: this.sampleBillItems.map(it => ({
        Product_Name: it.name,
        Selling_Price: it.rate,
        MRP_Price: it.mrp,
        qty: it.qty,
        unit: it.unit,
        discountAmount: it.discount,
        GST_Percentage: it.tax,
        amount: it.amount
      })) as any,
      subTotal: 544.00,
      gstAmount: 22.00,
      receiptServiceCharge: 0,
      receiptGrandTotal: 526.00,
      receiptCashPaid: 601.00,
      receiptChangeDue: 75.00,
      orderType: 'Dine-In',
      customer: 'Sample Kumar',
      customerPhone: '9876543210',
      discountAmount: 18.40,
      tokenNumber: 42,
      tillCode: 'Counter 1',
      paymentMode: 'CASH',
      isReprint: isReprint,
      branchProfile: {
        branchData: this.branchData || {},
        restaurantName: storeName,
        addressLine1: address,
        city: String(b.City || '').trim(),
        phone,
        mobile,
        gstin,
        fssai: String(b.FSSAI_No || '').trim(),
        headerText: String(b.Header || '').trim(),
        footerText: String(b.Footer || '').trim(),
        logoUrl
      } as any
    };
  }

  /**
   * Updates the live thermal bill receipt preview using the Single Source of Truth builder.
   */
  updateBillReceiptPreview(): void {
    if (!this.layout) return;
    try {
      const sampleParams = this.getSamplePrintParams();
      if (this.branchCode) (sampleParams as any).branchCode = this.branchCode;
      const rawHtml = buildThermalDesignerReceiptHtml(sampleParams, this.layout);
      this.safeBillReceiptHtml = this.sanitizer.bypassSecurityTrustHtml(rawHtml);
    } catch (e) {
      console.error('[LiveThermalPreview] Failed to update preview HTML:', e);
    }
  }

  /**
   * Pre-loads logo as Base64 Data URL to bypass browser cross-origin canvas security.
   * This guarantees 100% successful thermal raster printing of store logos without CORS errors.
   */
  async syncLogoDataUrl(): Promise<void> {
    const logo = this.layout?.logo;
    if (!logo || !logo.enabled || !logo.logoUrl) {
      if (logo) logo.dataUrl = '';
      return;
    }

    if (logo.logoUrl.startsWith('data:image')) {
      logo.dataUrl = logo.logoUrl;
      this.cdr.markForCheck();
      return;
    }

    if (logo.dataUrl && logo.dataUrl.startsWith('data:image') && !logo.logoUrl.startsWith('http')) return;

    if (logo.logoUrl.startsWith('http://') || logo.logoUrl.startsWith('https://')) {
      const targetUrl = logo.logoUrl;
      try {
        const proxyUrl = `${environment.apiBaseUrl}/api/ReceiptTemplate/proxy-logo?url=${encodeURIComponent(targetUrl)}`;
        const res = await fetch(proxyUrl);
        if (res.ok) {
          const blob = await res.blob();
          const reader = new FileReader();
          reader.onload = (e: any) => {
            if (this.layout?.logo && this.layout.logo.logoUrl === targetUrl) {
              this.layout.logo.dataUrl = e.target.result;
              this.updateBillReceiptPreview();
              this.cdr.markForCheck();
            }
          };
          reader.readAsDataURL(blob);
        }
      } catch (err) {
        console.warn('[LiveThermalPreview] Could not proxy logo to DataURL:', err);
      }
    }
  }

  // ─── Paper / Slip / Mode ─────────────────────────────────────────────────────
  setPaper(size: PaperSize) {
    this.paperSize = size;
    if (this.layout) this.layout.paperSize = size;
    this.paperSizeChange.emit(size);
    this.updateBillReceiptPreview();
  }
  setSlip(slip: SlipType)   {
    this.activeSlip = slip;
    this.slipChange.emit(slip);
    if (slip === 'Bill') this.updateBillReceiptPreview();
  }
  setMode(mode: PreviewMode){
    this.previewMode = mode;
    this.modeChange.emit(mode);
    this.updateBillReceiptPreview();
  }

  // ─── Computed ────────────────────────────────────────────────────────────────
  get paperPx(): number {
    if (this.paperSize === '58mm')  return 260;
    if (this.paperSize === '112mm') return 480;
    if (this.paperSize === '80mm-42') return 320;
    return 360; // Standard 80mm / 80mm-48 (48-col)
  }

  get charWidth(): number {
    if (this.paperSize === '58mm')  return 44;
    if (this.paperSize === '112mm') return 88;
    if (this.paperSize === '80mm-42') return 52;
    return 60; // Standard 80mm / 80mm-48
  }

  get fontSizePx(): number {
    if (this.layout?.typography?.fontSizePx) {
      return this.layout.typography.fontSizePx;
    }
    const fs = this.layout?.typography?.fontSize;
    if (fs === 'huge') return 16;
    if (fs === 'extralarge') return 14;
    if (fs === 'large') return 12.5;
    return 11;
  }

  get fontWeightNum(): number {
    if (this.layout?.typography?.fontWeightNum) {
      return this.layout.typography.fontWeightNum;
    }
    const wt = this.layout?.typography?.fontWeight;
    if (wt === 'light') return 300;
    if (wt === 'normal') return 400;
    if (wt === 'medium') return 500;
    if (wt === 'heavy') return 900;
    return 700; // default bold
  }

    get effectiveFontSizePx(): number {
    let base = this.fontSizePx;
    // 58mm width compensation: ensure all 22 fonts fit cleanly
    if (this.paperSize === '58mm') {
      base = Math.min(base, 10.2);
      const fam = this.layout?.typography?.fontFamily;
      if (fam === 'space-mono' || fam === 'courier-prime' || fam === 'special-elite' || fam === 'dot-gothic') {
        base = 9.5;
      }
    }
    if (this.layout?.typography?.fontStyle === 'big_print') {
      return Math.round(base * 1.20);
    }
    if (this.layout?.typography?.fontStyle === 'small_wide') {
      return Math.max(9, Math.round(base * 0.95));
    }
    return base;
  }

  get effectiveFontWeightNum(): number {
    const base = this.fontWeightNum;
    if (this.layout?.typography?.fontStyle === 'big_print') {
      return Math.max(base, 700);
    }
    return base;
  }

  get numColumns() {
    return this.enabledColumns.filter(c => c.id !== 'item');
  }

  get isMrpInColumns(): boolean {
    return this.numColumns.some(c => c.id === 'mrp');
  }

  get isMrpEnabled(): boolean {
    return this.enabledColumns.some(c => c.id === 'mrp');
  }

  get isTwoLineItems(): boolean {
    return this.layout?.items?.longItemNames === 'wrap_below';
  }

get currentFontFamilyCss(): string {
    const fontStyle = this.layout?.typography?.fontStyle;
    if (fontStyle === 'typewriter') {
      return "'Special Elite', 'Courier Prime', 'Courier New', Courier, monospace";
    }
    const famId = this.layout?.typography?.fontFamily;
    const found = THERMAL_FONT_FAMILIES.find(f => f.id === famId);
    if (found) return found.cssFamily;
    if (famId === 'monospace') return "'Consolas', 'Courier New', monospace";
    if (famId === 'sans') return "'Plus Jakarta Sans', system-ui, sans-serif";
    return "'Consolas', 'Courier Prime', monospace";
  }

  get dividerChar(): string {
    const p = STYLE_PRESETS_INFO.find(s => s.id === this.layout?.stylePreset);
    return p?.divider ?? '-';
  }

  dividerLine(len?: number): string {
    const ch = this.dividerChar;
    const count = len ?? (this.paperSize === '112mm' ? 88 : this.paperSize === '58mm' ? 44 : this.paperSize === '80mm-48' ? 64 : 52);
    if (ch === ' ') return ' '.repeat(count);
    return ch.repeat(count);
  }

  logoNaturalRatio = 1.0;

  get logoSrc(): string {
    return this.layout?.logo?.enabled
      ? (this.layout?.logo?.dataUrl || this.layout?.logo?.logoUrl || '')
      : '';
  }

  onLogoImageLoaded(event: Event) {
    const img = event.target as HTMLImageElement;
    if (img && img.naturalWidth && img.naturalHeight) {
      this.logoNaturalRatio = img.naturalWidth / img.naturalHeight;
      this.cdr.markForCheck();
    }
  }

  get logoCalculatedWidth(): number {
    const wPct = this.getLogoWidthPercent();
    return Math.round((this.paperPx || 384) * (wPct / 100));
  }

  get logoCalculatedHeight(): number {
    const baseW = this.logoCalculatedWidth;
    const ratio = this.logoNaturalRatio > 0 ? this.logoNaturalRatio : 1.0;
    const baseH = baseW / ratio;
    const hScale = (this.layout?.logo?.heightPercent || 100) / 100;
    return Math.max(10, Math.round(baseH * hScale));
  }

  getLogoNudgeTransform(): string {
    const nudge = this.layout?.logo?.nudgeMm || 0;
    return nudge !== 0 ? `translateX(${nudge}mm)` : '';
  }

  get isLogoBeside(): boolean {
    return !!(this.layout?.logo?.enabled && 
              this.layout?.logo?.logoUrl && 
              this.layout?.logo?.detailsBesideLogo && 
              this.layout?.logo?.alignment !== 'center');
  }

  getLogoTransform(): string {
    const nudge = this.layout?.logo?.nudgeMm || 0;
    const heightScale = (this.layout?.logo?.heightPercent || 100) / 100;
    return `translateX(${nudge}mm) scaleY(${heightScale})`;
  }

  getLogoWidthPercent(): number {
    const w = this.layout?.logo?.widthPercent || 30;
    return this.isLogoBeside ? Math.min(w, 50) : w;
  }

  getColFontClass(colId: string): string {
    const items = this.layout?.items;
    if (!items) return '';
    let font = 'default';
    switch (colId) {
      case 'rate': font = items.rateFont || 'default'; break;
      case 'mrp': font = items.mrpFont || 'default'; break;
      case 'discount': font = items.discountFont || 'default'; break;
      case 'tax': font = items.taxFont || 'default'; break;
      case 'amount': font = items.amountFont || 'default'; break;
      default: return '';
    }
    return `col-font-${font}`;
  }

  get enabledColumns() {
    return (this.layout?.items?.columns ?? []).filter(c => c.enabled);
  }

  get metaFields(): BillMetaFieldItem[] {
    const list = (this.layout?.metaFields && this.layout.metaFields.length > 0)
      ? this.layout.metaFields
      : DEFAULT_META_FIELDS;
    return list.filter(f => f.id !== 'captain' && f.id !== 'outstanding');
  }

  get enabledMetaFields(): BillMetaFieldItem[] {
    return this.metaFields.filter(f => f.enabled);
  }

  get metaFieldRows(): Array<{ left?: BillMetaFieldItem; right?: BillMetaFieldItem }> {
    const enabled = this.enabledMetaFields;
    const leftItems = enabled.filter(f => f.slot === 'left');
    const rightItems = enabled.filter(f => f.slot === 'right');
    const maxRows = Math.max(leftItems.length, rightItems.length);
    const rows: Array<{ left?: BillMetaFieldItem; right?: BillMetaFieldItem }> = [];
    for (let i = 0; i < maxRows; i++) {
      rows.push({
        left: leftItems[i],
        right: rightItems[i]
      });
    }
    return rows;
  }

  get subTotal(): number {
    return this.sampleBillItems.reduce((a, it) => a + (it.qty * it.rate), 0);
  }
  get totalDiscount(): number {
    return this.sampleBillItems.reduce((a, it) => a + (it.discount || 0), 0);
  }
  get netTotal(): number { return this.subTotal - this.totalDiscount; }
  get roundOff(): number { const n = this.netTotal; return +(Math.round(n) - n).toFixed(2); }
  get finalTotal(): number { return Math.round(this.netTotal); }
  get savings(): number {
    const mrpTotal = this.sampleBillItems.reduce((a, it) => a + (it.qty * it.mrp), 0);
    return Math.max(0, mrpTotal - this.finalTotal);
  }
  get totalQty(): number { return this.sampleBillItems.reduce((a, it) => a + it.qty, 0); }
  get isReprint(): boolean { return this.previewMode === 'Reprint'; }
  get isUnpaid(): boolean  { return false; }
  get isPartPaid(): boolean { return false; }

  // ✅ FIX: Tax breakdown computed from sample items (matches receipt builder logic)
  get taxBreakdownRows(): { rate: number; halfRate: string; halfTax: string }[] {
    const taxGroups: { [rate: number]: number } = {};
    this.sampleBillItems.forEach(it => {
      const rate = it.tax || 0;
      if (rate > 0) {
        if (!taxGroups[rate]) taxGroups[rate] = 0;
        taxGroups[rate] += (it.qty * it.rate) * (rate / 100);
      }
    });
    return Object.keys(taxGroups).map(r => {
      const rate = parseFloat(r);
      return {
        rate,
        halfRate: (rate / 2).toFixed(1),
        halfTax: (taxGroups[rate] / 2).toFixed(2)
      };
    }).filter(r => r.rate > 0);
  }

  get sampleGstTotal(): number {
    return this.sampleBillItems.reduce((a, it) => a + (it.qty * it.rate) * ((it.tax || 0) / 100), 0);
  }

  amountInWords(): string {
    return numberToIndianWords(this.finalTotal);
  }

  getItemValue(item: any, colId: string): string {
    switch (colId) {
      case 'item':     return item.name;
      case 'qty':      return this.layout?.items?.showUnitWithQty ? `${item.qty} ${item.unit}` : `${item.qty}`;
      case 'mrp':      return item.mrp.toFixed(2);
      case 'rate':     return item.rate.toFixed(2);
      case 'hsn':      return item.hsn;
      case 'unit':     return item.unit;
      case 'discount': return item.discount ? item.discount.toFixed(2) : '-';
      case 'tax':      return item.tax ? `${item.tax}%` : '-';
      case 'amount':   return item.amount.toFixed(2);
      default: return '';
    }
  }

  // ─── Print Sample ────────────────────────────────────────────────────────────
  async printSample() {
    this.isPrinting = true;
    this.cdr.markForCheck();

    try {
      const paperProfile = this.dualPrintEngine.getPaperProfile(this.paperSize);
      let rawBytes: Uint8Array;

      // Safe DOM element resolution: @ViewChild or querySelector
      const el = this.receiptEl?.nativeElement || (document.querySelector('.thermal-preview-paper') as HTMLElement);

      // Check typography & beside-logo layout (side-by-side header needs full RASTER for exact WYSIWYG)
      const famId = String(this.layout?.typography?.fontFamily || 'printer').toLowerCase();
      const isNativeFont = famId === 'printer' || famId === 'native' || famId === 'native-font-a' || famId === 'native-font-b';
      const hasLogo = !!(this.layout?.logo?.dataUrl || this.layout?.logo?.logoUrl);
      const isLogoBeside = this.layout?.logo?.enabled !== false
        && !!this.layout?.logo?.detailsBesideLogo
        && this.layout?.logo?.alignment !== 'center'
        && hasLogo;

      if (this.activeSlip === 'KOT') {
        rawBytes = this.dualPrintEngine.buildNativeKOT({
          kotNo: 'KOT-001',
          tableName: 'T-05',
          orderType: 'DINE_IN',
          kitchenName: 'Main Kitchen',
          isReorder: false,
          items: this.sampleKOTItems.map(it => ({
            Product_Name: it.name,
            qty: it.qty,
            note: it.note
          }))
        }, paperProfile);
      } else if (isNativeFont && !isLogoBeside) {
        // ── Billman Native ROM Mode (Default & Recommended) ───────────────────
        // Printer built-in font -> High-speed, razor-sharp native ESC/POS character mode
        const calc = {
          subTotal: this.subTotal,
          totalDiscount: this.totalDiscount,
          netTotal: this.netTotal,
          roundOff: this.roundOff,
          finalTotal: this.finalTotal,
          totalQty: this.totalQty,
          savings: this.savings,
          words: this.amountInWords()
        };
        let effectiveBranch = this.branchData;
        if (!effectiveBranch && typeof localStorage !== 'undefined') {
          try {
            const rawB = localStorage.getItem('POS_ACTIVE_BRANCH');
            if (rawB) effectiveBranch = JSON.parse(rawB);
          } catch { }
        }
        rawBytes = await this.dualPrintEngine.buildNativeSampleReceipt(
          this.layout,
          this.sampleBillItems,
          paperProfile,
          this.metaFieldRows,
          calc,
          effectiveBranch
        );
      } else {
        // ── Custom TTF Font Mode (Raster with 2x supersampling) ────────────────
        console.log(`[PrintSample] Rasterizing custom font (${famId}) via buildThermalDesignerReceiptHtml...`);
        const sampleParams = this.getSamplePrintParams();
        if (this.branchCode) (sampleParams as any).branchCode = this.branchCode;
        const html = buildThermalDesignerReceiptHtml(sampleParams, this.layout);
        rawBytes = await ThermalRasterizer.rasterizeHtml(html, paperProfile, (this.layout as any)?.inking?.threshold || 176, (this.layout as any)?.paperFeed?.linesBeforeCut || 2);
      }

      const base64Data = this.dualPrintEngine.toBase64(rawBytes);

      this.printService.printSampleReceipt(base64Data, this.defaultPrinter, this.paperSize, true).subscribe({
        next: () => {
          this.isPrinting = false;
          this.cdr.markForCheck();
          Swal.fire({ icon: 'success', title: 'Printed Successfully!', timer: 2000, showConfirmButton: false });
        },
        error: (err: any) => {
          this.isPrinting = false;
          this.cdr.markForCheck();
          Swal.fire({
            icon: 'error',
            title: 'Print Failed',
            text: err?.message || 'Unable to print receipt. Please check printer connection.'
          });
        }
      });
    } catch (err: any) {
      console.error('[LiveThermalPreview] Print error:', err);
      this.isPrinting = false;
      this.cdr.markForCheck();
      Swal.fire('Error', 'Failed to generate print stream: ' + (err?.message || err), 'error');
    }
  }

  trackByIdx(i: number) { return i; }
  trackByColId(_: number, col: any) { return col.id; }
}
