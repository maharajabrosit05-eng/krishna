import { Component, Input, Output, EventEmitter, ChangeDetectorRef, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BulkImportService } from './services/bulk-import.service';
import { ProductService } from '../product.service';
import {
  ProductFieldDefinition,
  ColumnMapping,
  ParsedExcelGrid,
  ParsedProductItem,
  BulkImportProgress,
  DuplicateCriterionOption,
  DuplicateMatchInfo,
  DuplicateHandlingAction
} from './models/bulk-import.model';

export type ImportStep = 'UPLOAD' | 'MAP' | 'PREVIEW' | 'IMPORTING' | 'DONE';

@Component({
  selector: 'app-bulk-import-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './bulk-import-modal.component.html',
  styleUrls: ['./bulk-import-modal.component.scss']
})
export class BulkImportModalComponent implements OnInit, OnDestroy {
  @Input() isOpen = false;
  @Input() categories: any[] = [];
  @Input() uoms: any[] = [];
  @Input() gsts: any[] = [];
  @Input() hsns: any[] = [];
  @Input() defaultBranchCodes = 'ALL';
  @Input() existingProducts: any[] = [];

  @Output() closed = new EventEmitter<void>();
  @Output() importCompleted = new EventEmitter<number>();

  currentStep: ImportStep = 'UPLOAD';
  isDragging = false;
  isLoading = false;
  errorMessage = '';

  // File & parsed grid
  selectedFile: File | null = null;
  parsedGrid: ParsedExcelGrid | null = null;

  // Field definitions and mapping
  fields: ProductFieldDefinition[] = [];
  mapping: ColumnMapping = {};
  autoMatchScores: { [fieldKey: string]: number } = {};
  saveMappingTemplate = true;
  isMappingFromSaved = false;

  // Dynamic Composite Duplicate Check Configuration
  duplicateCriteria: DuplicateCriterionOption[] = [];
  duplicateAction: DuplicateHandlingAction = 'SKIP';
  detectedDuplicates: DuplicateMatchInfo[] = [];
  isDuplicateCriteriaModalOpen = false;
  isDuplicateListModalOpen = false;

  // Transformed items and preview
  parsedItems: ParsedProductItem[] = [];
  filterPreviewStatus: 'ALL' | 'VALID' | 'DUPLICATES' | 'INVALID' = 'ALL';
  skipInvalidRows = true;

  // Billman-style Getters
  get mappedFields(): ProductFieldDefinition[] {
    return this.fields.filter(f => this.mapping[f.key] !== null && this.mapping[f.key] !== undefined);
  }

  get sampleRows(): any[][] {
    return this.parsedGrid && this.parsedGrid.rows ? this.parsedGrid.rows.slice(0, 5) : [];
  }

  get missingRequiredFields(): string[] {
    return this.fields
      .filter(f => f.required && (this.mapping[f.key] === null || this.mapping[f.key] === undefined))
      .map(f => f.label);
  }

  get leftFields(): ProductFieldDefinition[] {
    const half = Math.ceil(this.fields.length / 2);
    return this.fields.slice(0, half);
  }

  get rightFields(): ProductFieldDefinition[] {
    const half = Math.ceil(this.fields.length / 2);
    return this.fields.slice(half);
  }

  get activeCriteriaCount(): number {
    return this.duplicateCriteria.filter(c => c.checked).length;
  }

  get activeCriteriaSummary(): string {
    const active = this.duplicateCriteria.filter(c => c.checked).map(c => c.label);
    if (active.length === 0) return 'None (no duplicate check)';
    return active.join(' + ');
  }

  get duplicateCount(): number {
    return this.detectedDuplicates.length;
  }

  getFieldColumnName(key: string, fallbackLabel: string): string {
    switch (key) {
      case 'Product_Name': return 'PRODUCT';
      case 'Product_Code': return 'CODE';
      case 'Barcode': return 'BARCODE';
      case 'Category_Name': return 'CATEGORY';
      case 'UOM_Name': return 'UNIT';
      case 'Selling_Price': return 'SALE PRICE';
      case 'MRP_Price': return 'MRP';
      case 'Cost_Price': return 'COST';
      case 'HSN_Code': return 'HSN';
      case 'GST_Name': return 'GST';
      case 'Short_Name': return 'SHORT NAME';
      case 'Takeaway_Price': return 'TAKEAWAY';
      case 'Kitchen_Name': return 'KITCHEN';
      case 'Variant_Name': return 'VARIANT';
      default: return (fallbackLabel || '').toUpperCase();
    }
  }

  getMappedCellValue(row: any[], fieldKey: string): string {
    const colIdx = this.mapping[fieldKey];
    if (colIdx === null || colIdx === undefined) return '—';
    const val = row[colIdx];
    return (val !== null && val !== undefined && val !== '') ? String(val) : '—';
  }

  // Progress tracking during import
  progress: BulkImportProgress = {
    total: 0,
    completed: 0,
    success: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    percentage: 0,
    isProcessing: false,
    isFinished: false
  };

  importLogs: { name: string; success: boolean; message?: string }[] = [];
  isPaused = false;
  private isCancelled = false;

  get defaultUomLabel(): string {
    const pcs = this.uoms.find(u => {
      const n = (u.Uom_Name || u.UOM_Name || '').toLowerCase();
      return n === 'pcs' || n === 'nos' || n === 'pieces';
    });
    return pcs ? (pcs.Uom_Name || pcs.UOM_Name || 'PCS') : (this.uoms.length > 0 ? (this.uoms[0].Uom_Name || this.uoms[0].UOM_Name || 'PCS') : 'PCS');
  }

  get defaultCategoryLabel(): string {
    return this.categories.length > 0 ? (this.categories[0].Category_Name || 'General') : 'General';
  }

  constructor(
    public bulkImportService: BulkImportService,
    private productService: ProductService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.fields = this.bulkImportService.FIELD_DEFINITIONS;
    this.duplicateCriteria = this.bulkImportService.getDefaultDuplicateCriteria();
  }

  ngOnDestroy(): void {
    this.isCancelled = true;
  }

  // ── RESET & CLOSE ───────────────────────────────────────────────────────────
  close(): void {
    if (this.currentStep === 'DONE') {
      this.finishImport();
      return;
    }
    if (this.progress.isProcessing) {
      if (!confirm('An import is currently in progress. Are you sure you want to stop and exit?')) {
        return;
      }
      this.isCancelled = true;
    }
    this.reset();
    this.closed.emit();
  }

  reset(): void {
    this.currentStep = 'UPLOAD';
    this.selectedFile = null;
    this.parsedGrid = null;
    this.mapping = {};
    this.parsedItems = [];
    this.detectedDuplicates = [];
    this.duplicateAction = 'SKIP';
    this.filterPreviewStatus = 'ALL';
    this.errorMessage = '';
    this.isPaused = false;
    this.isCancelled = false;
    this.isDuplicateCriteriaModalOpen = false;
    this.isDuplicateListModalOpen = false;
    this.progress = {
      total: 0,
      completed: 0,
      success: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      percentage: 0,
      isProcessing: false,
      isFinished: false
    };
    this.importLogs = [];
  }

  // ── STEP 1: FILE SELECTION & PARSING ────────────────────────────────────────
  onDragOver(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging = false;
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging = false;
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      this.handleFileSelected(e.dataTransfer.files[0]);
    }
  }

  onFileInputChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input && input.files && input.files.length > 0) {
      this.handleFileSelected(input.files[0]);
    }
  }

  async handleFileSelected(file: File): Promise<void> {
    const validExtensions = ['.xlsx', '.xls', '.csv'];
    const lowerName = file.name.toLowerCase();
    const isSupported = validExtensions.some(ext => lowerName.endsWith(ext));

    if (!isSupported) {
      this.errorMessage = 'Unsupported file format. Please upload an Excel (.xlsx, .xls) or CSV file.';
      this.cdr.markForCheck();
      return;
    }

    this.selectedFile = file;
    this.isLoading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    try {
      this.parsedGrid = await this.bulkImportService.parseExcelFile(file);

      // Check saved mapping first
      if (this.parsedGrid) {
        const saved = this.bulkImportService.getSavedMapping(this.parsedGrid.fingerprint);
        if (saved) {
          this.mapping = saved;
          this.isMappingFromSaved = true;
        } else {
          const autoMatch = this.bulkImportService.autoMatchColumns(this.parsedGrid.headers);
          this.mapping = autoMatch.mapping;
          this.isMappingFromSaved = false;
        }
      }

      this.currentStep = 'MAP';
    } catch (err: any) {
      this.errorMessage = err?.message || 'Failed to parse spreadsheet file.';
    } finally {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  downloadSampleTemplate(): void {
    this.bulkImportService.generateSampleExcelTemplate();
  }

  // ── STEP 2: COLUMN MAPPING ──────────────────────────────────────────────────
  onMappingChange(fieldKey: string, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = select.value === '' ? null : parseInt(select.value, 10);
    this.mapping[fieldKey] = value;
    this.cdr.markForCheck();
  }

  getSampleValue(colIndex: number | null | undefined): string {
    if (colIndex === null || colIndex === undefined || !this.parsedGrid || this.parsedGrid.rows.length === 0) {
      return '—';
    }
    const val = this.parsedGrid.rows[0][colIndex];
    if (val === null || val === undefined || val === '') return '—';
    return String(val);
  }

  canProceedFromMapping(): boolean {
    return (
      this.mapping['Product_Name'] !== null &&
      this.mapping['Product_Name'] !== undefined
    );
  }

  proceedToPreview(): void {
    if (!this.canProceedFromMapping() || !this.parsedGrid) {
      this.errorMessage = 'Please map at least "Product Name" before proceeding.';
      this.cdr.markForCheck();
      return;
    }

    if (this.saveMappingTemplate) {
      this.bulkImportService.saveMapping(this.parsedGrid.fingerprint, this.mapping);
    }

    // Transform rows
    this.parsedItems = this.bulkImportService.transformRows(this.parsedGrid, this.mapping, {
      categories: this.categories,
      uoms: this.uoms,
      gsts: this.gsts,
      hsns: this.hsns,
      defaultBranchCodes: this.defaultBranchCodes
    });

    // Run dynamic composite key duplicate detection
    this.runDuplicateDetection();

    this.errorMessage = '';
    this.currentStep = 'PREVIEW';
    this.cdr.markForCheck();
  }

  startImportDirectly(): void {
    if (!this.canProceedFromMapping() || !this.parsedGrid) {
      this.errorMessage = 'Please map at least "Product Name" before proceeding.';
      this.cdr.markForCheck();
      return;
    }

    if (this.saveMappingTemplate) {
      this.bulkImportService.saveMapping(this.parsedGrid.fingerprint, this.mapping);
    }

    this.parsedItems = this.bulkImportService.transformRows(this.parsedGrid, this.mapping, {
      categories: this.categories,
      uoms: this.uoms,
      gsts: this.gsts,
      hsns: this.hsns,
      defaultBranchCodes: this.defaultBranchCodes
    });

    this.runDuplicateDetection();
    this.errorMessage = '';
    this.startImport();
  }

  // ── DYNAMIC DUPLICATE DETECTION LOGIC ────────────────────────────────────────
  runDuplicateDetection(): void {
    const result = this.bulkImportService.evaluateDuplicates(
      this.parsedItems,
      this.existingProducts || [],
      this.duplicateCriteria
    );
    this.parsedItems = result.items;
    this.detectedDuplicates = result.duplicates;
    this.cdr.markForCheck();
  }

  toggleDuplicateCriterion(criterion: DuplicateCriterionOption): void {
    criterion.checked = !criterion.checked;
    this.runDuplicateDetection();
  }

  selectAllCriteria(): void {
    this.duplicateCriteria.forEach(c => c.checked = true);
    this.runDuplicateDetection();
  }

  resetDefaultCriteria(): void {
    this.duplicateCriteria = this.bulkImportService.getDefaultDuplicateCriteria();
    this.runDuplicateDetection();
  }

  openDuplicateCriteriaModal(): void {
    this.isDuplicateCriteriaModalOpen = true;
    this.cdr.markForCheck();
  }

  closeDuplicateCriteriaModal(): void {
    this.isDuplicateCriteriaModalOpen = false;
    this.runDuplicateDetection();
    this.cdr.markForCheck();
  }

  openDuplicateListModal(): void {
    this.isDuplicateListModalOpen = true;
    this.cdr.markForCheck();
  }

  closeDuplicateListModal(): void {
    this.isDuplicateListModalOpen = false;
    this.cdr.markForCheck();
  }

  setDuplicateAction(action: DuplicateHandlingAction): void {
    this.duplicateAction = action;
    this.cdr.markForCheck();
  }

  // ── STEP 3: PREVIEW & VALIDATION ────────────────────────────────────────────
  get validCount(): number {
    return this.parsedItems.filter(item => item.isValid && !item.isDuplicate).length;
  }

  get invalidCount(): number {
    return this.parsedItems.filter(item => !item.isValid).length;
  }

  get filteredPreviewItems(): ParsedProductItem[] {
    if (this.filterPreviewStatus === 'VALID') {
      return this.parsedItems.filter(item => item.isValid && !item.isDuplicate);
    }
    if (this.filterPreviewStatus === 'DUPLICATES') {
      return this.parsedItems.filter(item => item.isDuplicate);
    }
    if (this.filterPreviewStatus === 'INVALID') {
      return this.parsedItems.filter(item => !item.isValid);
    }
    return this.parsedItems;
  }

  get itemsToImport(): ParsedProductItem[] {
    let pool = this.parsedItems;
    if (this.skipInvalidRows) {
      pool = pool.filter(item => item.isValid);
    }
    if (this.duplicateAction === 'SKIP') {
      return pool.filter(item => !item.isDuplicate);
    }
    return pool;
  }

  // ── STEP 4: IMPORT EXECUTION ────────────────────────────────────────────────
  async startImport(): Promise<void> {
    const queue = this.itemsToImport;
    if (queue.length === 0) {
      this.errorMessage = 'No products eligible for import under current criteria & settings.';
      this.cdr.markForCheck();
      return;
    }

    this.currentStep = 'IMPORTING';
    this.isCancelled = false;
    this.isPaused = false;
    this.importLogs = [];
    this.progress = {
      total: queue.length,
      completed: 0,
      success: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      percentage: 0,
      isProcessing: true,
      isFinished: false
    };
    this.cdr.markForCheck();

    const criteriaParam = this.duplicateCriteria.filter(c => c.checked).map(c => c.key).join(',');
    const CHUNK_SIZE = 1000;

    for (let offset = 0; offset < queue.length; offset += CHUNK_SIZE) {
      if (this.isCancelled) break;

      while (this.isPaused && !this.isCancelled) {
        await new Promise(r => setTimeout(r, 120));
      }
      if (this.isCancelled) break;

      const chunk = queue.slice(offset, offset + CHUNK_SIZE);
      const rowsPayload = chunk.map(item => ({
        RowNum: item.rowNum,
        Product_Name: item.product.Product_Name,
        Short_Name: item.product.Short_Name,
        Barcode: item.product.Barcode,
        Category_Name: item.product.Category_Name || item.product.Category_Code,
        Category_Code: item.product.Category_Code,
        UOM_Name: item.product.UOM_Name || item.product.UOM_Code,
        UOM_Code: item.product.UOM_Code,
        HSN_Code: item.product.HSN_Code,
        GST_Name: item.product.GST_Name || item.product.GST_Code,
        GST_Code: item.product.GST_Code,
        Kitchen_Name: item.product['Kitchen_Name'] || item.product['Kitchen_Code'],
        Kitchen_Code: item.product['Kitchen_Code'],
        Variant_Name: item.product['Variant_Name'] || item.product['Variant_Code'],
        Variant_Code: item.product['Variant_Code'],
        Selling_Price: item.product.Selling_Price,
        MRP_Price: item.product.MRP_Price,
        Cost_Price: item.product.Cost_Price,
        Takeaway_Price: item.product.Takeaway_Price,
        Zomato_Price: item.product.Zomato_Price,
        Swiggy_Price: item.product.Swiggy_Price,
        Tax_Inclusive: item.product.Tax_Inclusive,
        Is_Taxable: item.product.Is_Taxable,
        Branch_Codes: item.product.Branch_Codes || 'B00001'
      }));

      const requestPayload = {
        Rows: rowsPayload,
        DuplicateAction: this.duplicateAction,
        DuplicateCriteria: criteriaParam,
        Created_By: 'admin',
        Branch_Codes: 'B00001'
      };

      try {
        const res: any = await new Promise((resolve, reject) => {
          this.productService.bulkImportCommit(requestPayload).subscribe({
            next: (data) => resolve(data),
            error: (err) => reject(err)
          });
        });

        if (res && res.status) {
          this.progress.success += (res.imported || 0);
          this.progress.updated = (this.progress.updated || 0) + (res.updated || 0);
          this.progress.skipped = (this.progress.skipped || 0) + (res.skipped || 0);
          this.progress.failed += (res.failed || 0);

          if (res.masters_created) {
            if (res.masters_created.categories?.length) {
              this.importLogs.unshift({
                name: 'System Notice',
                success: true,
                message: `⚡ Auto-created categories: ${res.masters_created.categories.join(', ')}`
              });
            }
            if (res.masters_created.uom?.length) {
              this.importLogs.unshift({
                name: 'System Notice',
                success: true,
                message: `⚡ Auto-created units: ${res.masters_created.uom.join(', ')}`
              });
            }
            if (res.masters_created.gst?.length) {
              this.importLogs.unshift({
                name: 'System Notice',
                success: true,
                message: `⚡ Auto-created GST tax rates: ${res.masters_created.gst.join(', ')}`
              });
            }
          }

          const previewChunk = chunk.slice(0, 10);
          previewChunk.forEach(c => {
            this.importLogs.unshift({
              name: c.product.Product_Name,
              success: true,
              message: 'Saved successfully'
            });
          });

          if (res.errors && res.errors.length) {
            res.errors.forEach((e: string) => {
              this.importLogs.unshift({
                name: 'Item Notice',
                success: false,
                message: e
              });
            });
          }
        } else {
          this.progress.failed += chunk.length;
          this.importLogs.unshift({
            name: 'Batch Error',
            success: false,
            message: res?.message || 'Failed to commit batch'
          });
        }
      } catch (err: any) {
        this.progress.failed += chunk.length;
        this.importLogs.unshift({
          name: 'Network Error',
          success: false,
          message: err?.error?.message || err?.message || 'Server error during batch import'
        });
      }

      this.progress.completed += chunk.length;
      this.progress.percentage = Math.round((this.progress.completed / this.progress.total) * 100);
      this.cdr.markForCheck();
    }

    this.progress.isProcessing = false;
    this.progress.isFinished = true;
    this.isPaused = false;
    if (this.currentStep === 'IMPORTING') {
      this.currentStep = 'DONE';
    }
    this.cdr.markForCheck();
  }

  togglePause(): void {
    this.isPaused = !this.isPaused;
  }

  cancelImport(): void {
    if (confirm('Are you sure you want to cancel the rest of the import? Already created items will be kept.')) {
      this.isCancelled = true;
      this.isPaused = false;
    }
  }

  returnToMapping(): void {
    this.currentStep = 'MAP';
    this.isPaused = false;
    this.isCancelled = false;
    this.cdr.markForCheck();
  }

  finishImport(): void {
    const totalProcessed = (this.progress.success || 0) + (this.progress.updated || 0);
    this.reset();
    this.closed.emit();
    this.importCompleted.emit(totalProcessed);
  }
}
