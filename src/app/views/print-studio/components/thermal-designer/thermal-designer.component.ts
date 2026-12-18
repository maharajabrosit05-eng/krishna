import {
  Component, Input, Output, EventEmitter,
  ChangeDetectionStrategy, ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { PrintStudioService } from '../../services/print-studio.service';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import Swal from 'sweetalert2';
import { AppSettingsService } from '../../../app-settings/app-settings.service';
import {
  saveBranchPrintExtras,
  buildBranchHeaderFieldStates,
  getBranchFieldValue,
  resolveBranchFieldOrder,
  ResolvedBranchHeaderState
} from '../../../../core/printing/branch-print-extras';

import {
  ReceiptLayoutConfig, ThermalStylePreset, BusinessTemplateId, PaperSize,
  ItemColumnItem, DocumentType, BillMetaFieldItem, DEFAULT_META_FIELDS,
  BRANCH_HEADER_FIELD_DEFS, BranchHeaderFieldFlag
} from '../../models/print-studio.model';
import {
  BUSINESS_TEMPLATES, STYLE_PRESETS_INFO, DEFAULT_RECEIPT_LAYOUT, THERMAL_FONT_FAMILIES, normalizeItemColumns
} from '../../models/thermal-presets.data';

@Component({
  selector: 'app-thermal-designer',
  standalone: true,
  imports: [CommonModule, FormsModule, DragDropModule],
  templateUrl: './thermal-designer.component.html',
  styleUrls: ['./thermal-designer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ThermalDesignerComponent {
  private _layout!: ReceiptLayoutConfig;
  private _paperSize?: PaperSize;

  @Input() set layout(val: ReceiptLayoutConfig) {
    this._layout = val;
    if (val) {
      if (!val.header) val.header = { phoneLabel: 'Ph' };
      if (!val.items) val.items = { ...DEFAULT_RECEIPT_LAYOUT.items };
      val.items.columns = normalizeItemColumns(val.items.columns);
      this.ensureMetaFields();
      this.ensureBranchHeaderFields();
      this.rebuildBranchHeaderRows();
      if (val.paperSize) {
        this._paperSize = val.paperSize;
      }
    }
    this.cdr.markForCheck();
  }
  get layout(): ReceiptLayoutConfig {
    return this._layout;
  }

  private _branchData: any = null;
  @Input() set branchData(val: any) {
    this._branchData = val || null;
    this.ensureBranchHeaderFields();
    this.rebuildBranchHeaderRows();
    this.cdr.markForCheck();
  }
  get branchData(): any {
    return this._branchData;
  }

  branchHeaderRows: ResolvedBranchHeaderState[] = [];
  docTypeRow: ResolvedBranchHeaderState | null = null;

  ensureBranchHeaderFields() {
    if (!this._layout) return;
    if (!this._layout.header) this._layout.header = { phoneLabel: 'Ph', storeNameWrap: false };
    const existing = Array.isArray(this._layout.branchHeaderFields) ? this._layout.branchHeaderFields : [];
    const existingMap = new Map<string, BranchHeaderFieldFlag>();
    existing.forEach((f, idx) => {
      if (f?.id) {
        const rawFs = Number((f as any).fontSize);
        const fontSize = Number.isFinite(rawFs) ? Math.max(-6, Math.min(24, Math.round(rawFs))) : 0;
        existingMap.set(f.id, {
          id: f.id,
          enabled: f.enabled === 1 || (f.enabled as any) === true ? 1 : 0,
          order: typeof f.order === 'number' ? f.order : idx,
          ...(f.value !== undefined && f.value !== null ? { value: String(f.value) } : {}),
          ...(fontSize !== 0 ? { fontSize } : {}),
          ...(f.wrap !== undefined ? { wrap: !!f.wrap } : {})
        });
      }
    });

    const resolvedWrap = this._layout.header.storeNameWrap !== undefined
      ? !!this._layout.header.storeNameWrap
      : !!existingMap.get('branchName')?.wrap;
    this._layout.header.storeNameWrap = resolvedWrap;

    const normalized: BranchHeaderFieldFlag[] = BRANCH_HEADER_FIELD_DEFS.map((def, idx) => {
      const hit = existingMap.get(def.id);
      return {
        id: def.id,
        enabled: hit ? hit.enabled : def.defaultEnabled,
        order: resolveBranchFieldOrder(def, idx, hit?.order, id => existingMap.get(id)?.order),
        ...(hit && hit.value !== undefined ? { value: hit.value } : {}),
        ...(hit && hit.fontSize ? { fontSize: hit.fontSize } : {}),
        ...(def.id === 'branchName' ? { wrap: resolvedWrap } : {})
      };
    });

    normalized.sort((a, b) => a.order - b.order);
    normalized.forEach((f, i) => f.order = i);
    this._layout.branchHeaderFields = normalized;
  }

  private rebuildBranchHeaderRows(): void {
    const allStates = buildBranchHeaderFieldStates(this._branchData, this._layout);
    this.docTypeRow = allStates.find(r => r.id === 'docTypeLabel') || null;
    this.branchHeaderRows = allStates.filter(r => r.id !== 'docTypeLabel');
  }

  ensureMetaFields() {
    if (!this._layout) return;
    if (!this._layout.metaFields || this._layout.metaFields.length === 0) {
      this._layout.metaFields = JSON.parse(JSON.stringify(DEFAULT_META_FIELDS));
    } else {
      // Exclude temporarily disabled fields (Captain/Waiter & Customer Outstanding)
      this._layout.metaFields = this._layout.metaFields.filter(f => f.id !== 'captain' && f.id !== 'outstanding');
      const existingIds = new Set(this._layout.metaFields.map(f => f.id));
      DEFAULT_META_FIELDS.forEach(def => {
        if (!existingIds.has(def.id)) {
          this._layout.metaFields!.push({ ...def, order: this._layout.metaFields!.length });
        }
      });
    }
    this._layout.metaFields?.forEach((f, i) => f.order = i);
  }

  @Input() set paperSize(val: PaperSize | undefined) {
    if (!val) return;
    const oldPaper = this._paperSize || this._layout?.paperSize || '80mm';
    this._paperSize = val;
    if (this._layout) {
      this._layout.paperSize = val;
    }
    const oldRec = oldPaper === '58mm' ? 10 : oldPaper === '112mm' ? 13 : 11;
    if (this.currentFontSizePx === oldRec) {
      this.selectFontSize(this.recommendedFontSize);
    }
    this.cdr.markForCheck();
  }
  get paperSize(): PaperSize | undefined {
    return this._paperSize || this._layout?.paperSize;
  }

  // Branch maarumbodhu Branch Master Header / Footer + print flags reload
  private _branchCode = 'B00001';
  @Input() set branchCode(val: string) {
    const next = (val || 'B00001').trim();
    const changed = next !== this._branchCode || !this.branchPrintLoaded;
    this._branchCode = next;
    if (changed) this.loadBranchPrint();
  }
  get branchCode(): string {
    return this._branchCode;
  }

  // ── Branch Header / Footer (Branch Master text, App Settings flags) ──
  branchHeaderText = '';
  branchFooterText = '';
  branchPrintHeader = true;
  branchPrintFooter = true;
  branchPrintLoading = false;
  branchPrintSaving = false;
  private branchPrintLoaded = false;

  /** Print flags maarinaa preview refresh panna parent-ku sollum */
  @Output() branchPrintChanged = new EventEmitter<void>();
  @Input() isSaving = false;
  @Input() isDirty = false;

  fontFamilies = THERMAL_FONT_FAMILIES;

  @Output() layoutChange = new EventEmitter<ReceiptLayoutConfig>();
  @Output() saveRequested = new EventEmitter<void>();
  @Output() resetRequested = new EventEmitter<void>();
  @Output() applyToAllRequested = new EventEmitter<void>();

  businessTemplates = BUSINESS_TEMPLATES;
  stylePresets = STYLE_PRESETS_INFO;

  // Track which accordion sections are open
  openSections: Record<string, boolean> = {
    templates: true,
    styles: true,
    storeHeader: true,
    metaFields: true,
    logo: true,
    itemTable: true,
    columnFonts: false,
    columns: false,
    totals: false,
    footer: false,
    upiQr: false
  };

  fontOptions = [
    { value: 'default', label: 'Default' },
    { value: 'normal', label: 'Normal' },
    { value: 'bold', label: 'Bold' },
    { value: 'big', label: 'Big' },
    { value: 'big_bold', label: 'Big & Bold' }
  ];

  phoneLabelOptions: Array<'Tel' | 'Ph' | 'Phone' | 'Mob' | 'WhatsApp'> = ['Tel', 'Ph', 'Phone', 'Mob', 'WhatsApp'];
  rowSizeOptions: Array<'small' | 'normal' | 'large' | 'extralarge'> = ['small', 'normal', 'large', 'extralarge'];
  longNameOptions: Array<{ value: 'shorten' | 'wrap' | 'wrap_below', label: string }> = [
    { value: 'shorten', label: 'Shorten with ...' },
    { value: 'wrap', label: 'Wrap to next line' },
    { value: 'wrap_below', label: 'Wrap below' }
  ];
  spacingOptions: Array<'compact' | 'small' | 'medium' | 'large'> = ['compact', 'small', 'medium', 'large'];

  isUploadingLogo = false;

  constructor(
    private cdr: ChangeDetectorRef,
    private printStudioService: PrintStudioService,
    private appSettingsService: AppSettingsService
  ) { }

  /** Branch Master Header / Footer + show flags load (App Settings-oda same data) */
  loadBranchPrint(): void {
    const code = this._branchCode;
    if (!code || !this.appSettingsService) return;
    this.branchPrintLoading = true;
    this.cdr.markForCheck();
    this.appSettingsService.getBranchSettings(code).subscribe({
      next: res => {
        if (code !== this._branchCode) return;   // branch maaridichu
        const row = res?.data?.[0];
        if (row) saveBranchPrintExtras(row);   // preview / print cache
        this.branchHeaderText = String(row?.Header ?? '').trim();
        this.branchFooterText = String(row?.Footer ?? '').trim();
        this.branchPrintHeader = row ? !!row.Print_Header : true;
        this.branchPrintFooter = row ? !!row.Print_Footer : true;
        this.branchPrintLoaded = true;
        this.branchPrintLoading = false;
        this.cdr.markForCheck();
        this.branchPrintChanged.emit();
      },
      error: () => {
        this.branchPrintLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  /** Show Header / Show Footer switch -> udane save (App Settings-laiyum adhe value) */
  setBranchPrint(kind: 'header' | 'footer', value: boolean): void {
    const prevHeader = this.branchPrintHeader;
    const prevFooter = this.branchPrintFooter;
    if (kind === 'header') this.branchPrintHeader = value; else this.branchPrintFooter = value;
    this.branchPrintSaving = true;
    this.cdr.markForCheck();

    this.appSettingsService.saveBranchPrint(this._branchCode, this.branchPrintHeader, this.branchPrintFooter).subscribe({
      next: res => {
        this.branchPrintSaving = false;
        if (!res?.status) {
          this.branchPrintHeader = prevHeader;
          this.branchPrintFooter = prevFooter;
          Swal.fire({ icon: 'error', title: 'Save failed', text: res?.message || 'Could not save print setting.' });
        }
        this.cdr.markForCheck();
        this.branchPrintChanged.emit();
      },
      error: () => {
        this.branchPrintSaving = false;
        this.branchPrintHeader = prevHeader;
        this.branchPrintFooter = prevFooter;
        this.cdr.markForCheck();
        Swal.fire({ icon: 'error', title: 'Save failed', text: 'Could not save print setting.' });
      }
    });
  }

  toggleSection(section: string) {
    this.openSections[section] = !this.openSections[section];
  }

  // Emit a changed layout clone
  private emit() {
    this.layoutChange.emit(JSON.parse(JSON.stringify(this.layout)));
  }

  // ─── Business Templates ──────────────────────────────────────────────────────
  selectBusinessTemplate(id: BusinessTemplateId) {
    this.layout.businessTemplate = id;
    const card = this.businessTemplates.find(b => b.id === id);
    if (card) this.layout.stylePreset = card.defaultStyle;

    this.layout.items.columns.forEach(col => {
      if (['qty', 'rate'].includes(col.id)) col.enabled = true;
      if (col.id === 'hsn') col.enabled = false;
    });
    this.emit();
  }

  // ─── Style Presets ───────────────────────────────────────────────────────────
  selectStylePreset(style: ThermalStylePreset) {
    this.layout.stylePreset = style;
    this.emit();
  }

  ensureTypography() {
    if (!this.layout.typography) {
      this.layout.typography = {
        fontSize: 'normal',
        fontSizePx: 11,
        fontWeight: 'normal',
        fontWeightNum: 400,
        fontStyle: 'standard',
        fontFamily: 'printer',
        narrowImagePrints: false
      };
    }
  }

  readonly fontWeightSteps = [
    { step: 1, key: 'light', num: 300, label: 'Light (300)' },
    { step: 2, key: 'normal', num: 400, label: 'Normal (400) ★' },
    { step: 3, key: 'medium', num: 500, label: 'Medium (500)' },
    { step: 4, key: 'bold', num: 700, label: 'Bold (700)' },
    { step: 5, key: 'heavy', num: 900, label: 'Heavy (900)' }
  ];

  readonly fontSizePoints = [
    { val: 9, pct: 0 },
    { val: 10, pct: 11.1 },
    { val: 11, pct: 22.2 },
    { val: 12, pct: 33.3 },
    { val: 13, pct: 44.4 },
    { val: 14, pct: 55.5 },
    { val: 15, pct: 66.6 },
    { val: 16, pct: 77.7 },
    { val: 17, pct: 88.8 },
    { val: 18, pct: 100 }
  ];

  readonly fontWeightPoints = [
    { step: 1, pct: 0, num: 300, label: '300' },
    { step: 2, pct: 25, num: 400, label: '400★', recommended: true },
    { step: 3, pct: 50, num: 500, label: '500' },
    { step: 4, pct: 75, num: 700, label: '700' },
    { step: 5, pct: 100, num: 900, label: '900' }
  ];

  get recommendedFontSize(): number {
    const paper = this.paperSize || this.layout?.paperSize || '80mm';
    if (paper === '58mm') return 10;
    if (paper === '112mm') return 13;
    return 11; // 80mm standard
  }

  get isFontSizeRecommended(): boolean {
    return this.currentFontSizePx === this.recommendedFontSize;
  }

  get isFontWeightRecommended(): boolean {
    return this.currentFontWeightStep === 2;
  }

  selectFontSize(val: number) {
    this.ensureTypography();
    if (this.layout.typography) {
      this.layout.typography.fontSizePx = val;
      if (val >= 15.5) this.layout.typography.fontSize = 'huge';
      else if (val >= 13.5) this.layout.typography.fontSize = 'extralarge';
      else if (val >= 12) this.layout.typography.fontSize = 'large';
      else this.layout.typography.fontSize = 'normal';
    }
    this.emit();
  }

  selectFontWeight(step: number) {
    this.ensureTypography();
    const found = this.fontWeightSteps.find(s => s.step === step) || this.fontWeightSteps[1];
    if (this.layout.typography) {
      this.layout.typography.fontWeight = found.key as any;
      this.layout.typography.fontWeightNum = found.num;
    }
    this.emit();
  }



  get currentFontWeightStep(): number {
    const num = this.layout.typography?.fontWeightNum;
    if (num) {
      if (num <= 300) return 1;
      if (num <= 400) return 2;
      if (num <= 500) return 3;
      if (num <= 700) return 4;
      return 5;
    }
    const wt = this.layout.typography?.fontWeight;
    if (wt === 'light') return 1;
    if (wt === 'normal') return 2;
    if (wt === 'medium') return 3;
    if (wt === 'heavy') return 5;
    return 2; // default normal (400)
  }

  get fontWeightDisplay(): string {
    const step = this.currentFontWeightStep;
    const found = this.fontWeightSteps.find(s => s.step === step);
    return found ? found.label : 'Normal (400)';
  }

  onFontWeightSliderChange(event: Event) {
    this.ensureTypography();
    const step = parseInt((event.target as HTMLInputElement).value, 10);
    const found = this.fontWeightSteps.find(s => s.step === step) || this.fontWeightSteps[3];
    if (this.layout.typography) {
      this.layout.typography.fontWeight = found.key as any;
      this.layout.typography.fontWeightNum = found.num;
    }
    this.emit();
  }

  get currentFontSizePx(): number {
    if (this.layout.typography?.fontSizePx) {
      return this.layout.typography.fontSizePx;
    }
    const fs = this.layout.typography?.fontSize;
    if (fs === 'huge') return 16;
    if (fs === 'extralarge') return 14;
    if (fs === 'large') return 12.5;
    return 11;
  }

  get fontSizeDisplay(): string {
    const px = this.currentFontSizePx;
    return `${px}px`;
  }

  onFontSizeSliderChange(event: Event) {
    this.ensureTypography();
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (this.layout.typography) {
      this.layout.typography.fontSizePx = val;
      if (val >= 15.5) this.layout.typography.fontSize = 'huge';
      else if (val >= 13.5) this.layout.typography.fontSize = 'extralarge';
      else if (val >= 12) this.layout.typography.fontSize = 'large';
      else this.layout.typography.fontSize = 'normal';
    }
    this.emit();
  }

  getPresetDividerSample(divider: string): string {
    if (!divider || divider === ' ') return '       ';
    return divider.repeat(12);
  }

  updateTypography(field: string, value: any) {
    this.ensureTypography();
    (this.layout.typography as any)[field] = value;
    this.emit();
  }

  createNewDesign() {
    Swal.fire({
      title: 'Create Your Own Design',
      input: 'text',
      inputLabel: 'Design Name',
      inputValue: `Custom ${this.layout.stylePreset} Design`,
      showCancelButton: true,
      confirmButtonText: 'Create',
      confirmButtonColor: '#2563eb'
    }).then(res => {
      if (res.isConfirmed && res.value) {
        this.layout.templateName = res.value;
        this.emit();
      }
    });
  }

  // ─── Store Header (Read-Only from Branch Master, 1/0 + Drag & Drop) ─────────
  updateHeader(field: string, value: any) {
    if (!this.layout.header) {
      this.layout.header = { phoneLabel: 'Ph', storeNameWrap: false };
    }
    (this.layout.header as any)[field] = value;
    if (field === 'storeNameWrap') {
      this.ensureBranchHeaderFields();
      const bnItem = this.layout.branchHeaderFields?.find(f => f.id === 'branchName');
      if (bnItem) {
        bnItem.wrap = !!value;
      }
    }
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  private reorderVisibleBranchFields(fromIdx: number, toIdx: number): void {
    this.ensureBranchHeaderFields();
    const visible = [...this.branchHeaderRows];
    if (fromIdx < 0 || fromIdx >= visible.length || toIdx < 0 || toIdx >= visible.length) return;
    if (visible[fromIdx]?.isFooter || visible[toIdx]?.isFooter) return;
    moveItemInArray(visible, fromIdx, toIdx);
    const orderById = new Map<string, number>();
    visible.forEach((r, idx) => orderById.set(r.id, r.isFooter ? 999 : idx));
    const list = this.layout.branchHeaderFields!;
    list.forEach(f => {
      if (f.id === 'docTypeLabel') f.order = 998;
      else f.order = orderById.get(f.id) ?? f.order;
    });
    list.sort((a, b) => a.order - b.order);
    list.forEach((f, idx) => { f.order = f.id === 'footer' ? 999 : idx; });
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  moveBranchHeaderField(idx: number, delta: -1 | 1) {
    this.reorderVisibleBranchFields(idx, idx + delta);
  }

  toggleBranchHeaderField(row: ResolvedBranchHeaderState) {
    if (!row.hasData) return;
    this.ensureBranchHeaderFields();
    const list = this.layout.branchHeaderFields!;
    const item = list.find(f => f.id === row.id);
    if (!item) return;
    item.enabled = item.enabled === 1 ? 0 : 1;
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  getBranchInputValue(row: ResolvedBranchHeaderState): string {
    this.ensureBranchHeaderFields();
    const item = this.layout.branchHeaderFields?.find(f => f.id === row.id);
    if (item && item.value !== undefined && item.value !== null) {
      return String(item.value);
    }
    return getBranchFieldValue(this._branchData, row.id) || row.rawValue || '';
  }

  onBranchFieldChange(row: ResolvedBranchHeaderState, value: string): void {
    this.ensureBranchHeaderFields();
    const item = this.layout.branchHeaderFields!.find(f => f.id === row.id);
    if (item) {
      item.value = value ?? '';
    }
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  getBranchFieldFontSize(row: ResolvedBranchHeaderState): number {
    const item = this.layout?.branchHeaderFields?.find(f => f.id === row.id);
    const val = Number(item?.fontSize ?? row.fontSize ?? 0);
    return Number.isFinite(val) ? Math.max(-6, Math.min(24, Math.round(val))) : 0;
  }

  stepBranchFieldFontSize(row: ResolvedBranchHeaderState, delta: number): void {
    if (!row.hasData) return;
    this.ensureBranchHeaderFields();
    const item = this.layout.branchHeaderFields!.find(f => f.id === row.id);
    if (!item) return;
    const next = Math.max(-6, Math.min(24, this.getBranchFieldFontSize(row) + delta));
    if (next === 0) {
      delete item.fontSize;
    } else {
      item.fontSize = next;
    }
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  resetBranchFieldFontSize(row: ResolvedBranchHeaderState): void {
    if (!row.hasData || this.getBranchFieldFontSize(row) === 0) return;
    this.ensureBranchHeaderFields();
    const item = this.layout.branchHeaderFields!.find(f => f.id === row.id);
    if (!item) return;
    delete item.fontSize;
    this.rebuildBranchHeaderRows();
    this.emit();
  }

  formatBranchFieldFontSize(delta: number): string {
    if (!delta) return 'Def';
    return delta > 0 ? `+${delta}` : `${delta}`;
  }

  isMultilineBranchField(id: string): boolean {
    return id === 'address' || id === 'header' || id === 'footer';
  }

  getBranchFieldMaxLength(id: string): number {
    switch (id) {
      case 'branchName':   return 150;
      case 'phoneNo':
      case 'mobileNo':
      case 'stateCode':
      case 'panNo':        return 20;
      case 'pinCode':      return 10;
      case 'fssaiNo':      return 30;
      case 'gstUin':
      case 'serviceTaxNo':
      case 'cinNo':        return 50;
      case 'city':
      case 'stateName':
      case 'countryName':
      case 'docTypeLabel': return 100;
      case 'email':        return 150;
      case 'website':      return 250;
      case 'address':      return 500;
      case 'header':
      case 'footer':       return 2000;
      default:             return 200;
    }
  }

  trackByHeaderFieldId(_: number, row: ResolvedBranchHeaderState) { return row.id; }

  // ─── Logo ────────────────────────────────────────────────────────────────────
  updateLogo(field: string, value: any) {
    (this.layout.logo as any)[field] = value;
    this.emit();
  }

  resetLogoSize() {
    this.layout.logo.widthPercent = 30;
    this.layout.logo.heightPercent = 100;
    this.layout.logo.nudgeMm = 0;
    this.layout.logo.spaceAbove = 0;
    this.layout.logo.spaceBelow = 0;
    this.emit();
  }

  onLogoAlignChange(align: any) {
    this.layout.logo.alignment = align;
    if (align === 'center') {
      this.layout.logo.detailsBesideLogo = false;
    }
    this.emit();
  }

  private compressLogoForThermal(file: File, maxWidth: number = 576): Promise<Blob> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev: any) => {
        const img = new Image();
        img.onload = () => {
          try {
            let targetW = img.naturalWidth || maxWidth;
            let targetH = img.naturalHeight || maxWidth;
            if (targetW > maxWidth) {
              const ratio = maxWidth / targetW;
              targetW = maxWidth;
              targetH = Math.max(1, Math.round(targetH * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(file);
              return;
            }
            ctx.clearRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            canvas.toBlob(
              (blob) => resolve(blob || file),
              'image/png',
              0.92
            );
          } catch {
            resolve(file);
          }
        };
        img.onerror = () => resolve(file);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  async onLogoFileSelected(event: any) {
    const file: File | undefined = event.target?.files?.[0];
    if (!file) return;
    if (event.target) {
      event.target.value = '';
    }

    if (file.size > 2 * 1024 * 1024) {
      Swal.fire('File Too Large', 'Please upload a logo smaller than 2MB for optimal thermal printing.', 'warning');
      return;
    }

    const templateId = String(this.layout?.templateId || '');
    const branchCode = this.branchCode || this.layout?.branchCode || 'B00001';

    this.isUploadingLogo = true;
    this.cdr.markForCheck();

    const uploadBlob = await this.compressLogoForThermal(file, 576);
    const fileToUpload = new File([uploadBlob], 'receipt-logo.png', { type: uploadBlob.type || 'image/png' });

    this.printStudioService.uploadReceiptLogo(fileToUpload, templateId, branchCode).subscribe({
      next: (res: any) => {
        this.isUploadingLogo = false;
        if (res && res.status && res.logoUrl) {
          this.layout.logo.logoUrl = res.logoUrl;
          this.layout.logo.dataUrl = '';
          this.layout.logo.enabled = true;
          this.printStudioService.syncActiveLayoutCache(branchCode, this.layout);
          this.emit();
          this.cdr.markForCheck();
          Swal.fire({
            icon: 'success',
            title: 'Logo Saved!',
            text: 'Receipt logo saved directly in database.',
            timer: 1800,
            showConfirmButton: false
          });
        } else {
          Swal.fire('Upload Failed', res?.message || 'Unable to save logo to database.', 'error');
          this.cdr.markForCheck();
        }
      },
      error: (err: any) => {
        this.isUploadingLogo = false;
        this.cdr.markForCheck();
        Swal.fire('Save Failed', err?.error?.message || 'Could not save logo to database. Please try again.', 'error');
      }
    });
  }

  removeLogo() {
    const templateId = String(this.layout?.templateId || '');
    const branchCode = this.branchCode || this.layout?.branchCode || 'B00001';

    Swal.fire({
      title: 'Remove Logo?',
      text: 'This will remove the logo from the database receipt template.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      cancelButtonColor: '#6B7280',
      confirmButtonText: 'Yes, Remove'
    }).then((result) => {
      if (result.isConfirmed) {
        this.isUploadingLogo = true;
        this.cdr.markForCheck();

        this.printStudioService.deleteReceiptLogo(templateId, branchCode, '').subscribe({
          next: () => {
            this.isUploadingLogo = false;
            this.layout.logo.dataUrl = '';
            this.layout.logo.logoUrl = '';
            this.layout.logo.enabled = false;
            this.printStudioService.syncActiveLayoutCache(branchCode, this.layout);
            this.emit();
            this.cdr.markForCheck();
            Swal.fire({
              icon: 'success',
              title: 'Logo Removed',
              text: 'Logo removed from database successfully.',
              timer: 1800,
              showConfirmButton: false
            });
          },
          error: (err: any) => {
            this.isUploadingLogo = false;
            this.cdr.markForCheck();
            Swal.fire('Remove Failed', err?.error?.message || 'Failed to remove logo from database.', 'error');
          }
        });
      }
    });
  }

  // ─── Item Table ──────────────────────────────────────────────────────────────
  updateItems(field: string, value: any) {
    (this.layout.items as any)[field] = value;
    this.emit();
  }

  // ─── Column Fonts ────────────────────────────────────────────────────────────
  getColFont(colKey: string): string {
    const k = colKey.toLowerCase();
    if (k === 'rate') return this.layout.items.rateFont;
    if (k === 'mrp') return this.layout.items.mrpFont;
    if (k === 'discount') return this.layout.items.discountFont;
    if (k === 'tax') return this.layout.items.taxFont;
    if (k === 'amount') return this.layout.items.amountFont;
    return 'default';
  }

  setColFont(colKey: string, font: any) {
    const k = colKey.toLowerCase();
    if (k === 'rate') this.layout.items.rateFont = font;
    else if (k === 'mrp') this.layout.items.mrpFont = font;
    else if (k === 'discount') this.layout.items.discountFont = font;
    else if (k === 'tax') this.layout.items.taxFont = font;
    else if (k === 'amount') this.layout.items.amountFont = font;
    this.emit();
  }

  // ─── Drag & Drop / Reorder Meta Fields ──────────────────────────────────────
  dropMetaField(event: CdkDragDrop<BillMetaFieldItem[]>) {
    if (!this.layout.metaFields) return;
    if (event.previousIndex === 0 || event.currentIndex === 0) return; // Bill No always first
    moveItemInArray(this.layout.metaFields, event.previousIndex, event.currentIndex);
    this.layout.metaFields.forEach((field, idx) => field.order = idx);
    this.emit();
  }

  moveMetaFieldUp(idx: number) {
    if (!this.layout.metaFields || idx <= 1) return;
    moveItemInArray(this.layout.metaFields, idx, idx - 1);
    this.layout.metaFields.forEach((field, i) => field.order = i);
    this.emit();
  }

  moveMetaFieldDown(idx: number) {
    if (!this.layout.metaFields || idx >= this.layout.metaFields.length - 1) return;
    moveItemInArray(this.layout.metaFields, idx, idx + 1);
    this.layout.metaFields.forEach((field, i) => field.order = i);
    this.emit();
  }

  toggleMetaField(field: BillMetaFieldItem) {
    if (field.isFixed) return;
    field.enabled = !field.enabled;
    this.emit();
  }

  setMetaFieldSlot(field: BillMetaFieldItem, slot: 'left' | 'right') {
    field.slot = slot;
    this.emit();
  }

  // ─── Drag & Drop Columns ─────────────────────────────────────────────────────
  private getMovableColumnBounds(): { first: number; last: number } {
    const cols = this.layout.items.columns;
    let first = -1;
    let last = -1;
    cols.forEach((c, idx) => {
      if (!c.isFixed) {
        if (first === -1) first = idx;
        last = idx;
      }
    });
    return { first, last };
  }

  dropColumn(event: CdkDragDrop<ItemColumnItem[]>) {
    const { first, last } = this.getMovableColumnBounds();
    if (first === -1) return;
    if (event.previousIndex < first || event.previousIndex > last) return;
    if (event.currentIndex < first || event.currentIndex > last) return;
    moveItemInArray(this.layout.items.columns, event.previousIndex, event.currentIndex);
    this.layout.items.columns.forEach((col, idx) => col.order = idx);
    this.emit();
  }

  moveColumnUp(idx: number) {
    const { first } = this.getMovableColumnBounds();
    if (first === -1 || idx <= first) return;
    moveItemInArray(this.layout.items.columns, idx, idx - 1);
    this.layout.items.columns.forEach((col, i) => col.order = i);
    this.emit();
  }

  moveColumnDown(idx: number) {
    const { last } = this.getMovableColumnBounds();
    if (last === -1 || idx >= last) return;
    moveItemInArray(this.layout.items.columns, idx, idx + 1);
    this.layout.items.columns.forEach((col, i) => col.order = i);
    this.emit();
  }

  toggleColumn(col: ItemColumnItem) {
    if (col.isFixed && col.id !== 'sno') return;
    col.enabled = !col.enabled;
    this.emit();
  }

  getMovableColumns(): ItemColumnItem[] {
    return this.layout.items.columns.filter(c => !c.isFixed);
  }

  // ─── Totals ──────────────────────────────────────────────────────────────────
  updateTotals(field: string, value: any) {
    (this.layout.totals as any)[field] = value;
    this.emit();
  }

  // ─── Footer ──────────────────────────────────────────────────────────────────
  updateFooter(field: string, value: any) {
    (this.layout.footer as any)[field] = value;
    this.emit();
  }

  // ─── Actions ─────────────────────────────────────────────────────────────────
  onSave() { this.saveRequested.emit(); }
  onReset() { this.resetRequested.emit(); }
  onApplyToAll() { this.applyToAllRequested.emit(); }

  trackByColId(_: number, col: ItemColumnItem) { return col.id; }
}
