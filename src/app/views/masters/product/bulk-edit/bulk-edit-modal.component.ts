import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductRow } from '../models/product.model';
import { BulkEditBatchForm, BulkEditFilters, EditableProductRow } from './models/bulk-edit.model';
import { BulkEditService } from './services/bulk-edit.service';
import { ProductService } from '../product.service';
import { ToastService } from '../../../../shared/services/toast.service';

export interface BulkEditOptionalColumn {
  key: string;
  label: string;
  type: 'number' | 'text' | 'hsn_select' | 'kitchen_select' | 'toggle';
  width: string;
}

@Component({
  selector: 'app-product-bulk-edit-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './bulk-edit-modal.component.html',
  styleUrls: ['./bulk-edit-modal.component.scss']
})
export class ProductBulkEditModalComponent implements OnInit, OnChanges {
  @Input() isInline = true;
  @Input() isOpen = true;
  @Input() productsList: ProductRow[] = [];
  @Input() categories: any[] = [];
  @Input() uoms: any[] = [];
  @Input() gsts: any[] = [];
  @Input() hsns: any[] = [];
  @Input() kitchens: any[] = [];

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<number>();

  items: EditableProductRow[] = [];
  selectedIds = new Set<string>();

  // Batch action bar form
  batchForm: BulkEditBatchForm = {
    categoryCode: '',
    uomCode: '',
    gstCode: '',
    status: '',
    salePricePct: null,
    mrpPct: null,
    costPricePct: null
  };

  // Filters state
  filters: BulkEditFilters = {
    searchQuery: '',
    categoryCode: '',
    uomCode: '',
    gstCode: '',
    status: 'ALL',
    salePriceMin: null,
    salePriceMax: null,
    mrpMin: null,
    mrpMax: null,
    missingBarcode: false,
    missingHsn: false,
    missingGst: false
  };

  // ── OPTIONAL COLUMNS CUSTOMIZATION (MATCHING PRODUCT MASTER IMAGE 2) ──────
  readonly optionalColumnsDef: BulkEditOptionalColumn[] = [
    { key: 'Takeaway_Price', label: 'Takeaway Price', type: 'number', width: '120px' },
    { key: 'Swiggy_Price', label: 'Swiggy Price', type: 'number', width: '120px' },
    { key: 'Zomato_Price', label: 'Zomato Price', type: 'number', width: '120px' },
    { key: 'HSN_Code', label: 'HSN', type: 'hsn_select', width: '120px' },
    { key: 'Kitchen_Code', label: 'Kitchen / Counter', type: 'kitchen_select', width: '140px' },
    { key: 'Short_Name', label: 'Short Name', type: 'text', width: '130px' },
    { key: 'Is_Taxable', label: 'Taxable', type: 'toggle', width: '90px' },
    { key: 'Tax_Inclusive', label: 'Tax Inclusive', type: 'toggle', width: '105px' },
    { key: 'Is_Stock_Item', label: 'Is Stock Item', type: 'toggle', width: '100px' },
    { key: 'Display_Order', label: 'Display Order', type: 'number', width: '100px' },
    { key: 'Is_Open_Price', label: 'Is Open Price', type: 'toggle', width: '100px' }
  ];

  isColumnsDropdownOpen: boolean = false;
  columnsSearchQuery: string = '';
  activeOptionalColumnKeys: string[] = [];

  showMoreFilters = false;
  isApplyingBatch = false;
  batchProgress = { total: 0, current: 0, percentage: 0 };

  constructor(
    private bulkEditService: BulkEditService,
    private productService: ProductService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadActiveColumnsFromStorage();
    this.initItems();
  }

  loadActiveColumnsFromStorage(): void {
    try {
      const saved = localStorage.getItem('smartpos_bulk_edit_columns');
      if (saved) {
        this.activeOptionalColumnKeys = JSON.parse(saved);
      }
    } catch (_) {}
  }

  saveActiveColumnsToStorage(): void {
    try {
      localStorage.setItem('smartpos_bulk_edit_columns', JSON.stringify(this.activeOptionalColumnKeys));
    } catch (_) {}
  }

  toggleColumnsDropdown(event: Event): void {
    event.stopPropagation();
    this.isColumnsDropdownOpen = !this.isColumnsDropdownOpen;
    if (this.isColumnsDropdownOpen) {
      this.columnsSearchQuery = '';
    }
    this.cdr.markForCheck();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.isColumnsDropdownOpen) {
      this.isColumnsDropdownOpen = false;
      this.cdr.markForCheck();
    }
  }

  isOptionalColumnActive(key: string): boolean {
    return this.activeOptionalColumnKeys.includes(key);
  }

  toggleOptionalColumn(key: string): void {
    if (this.isOptionalColumnActive(key)) {
      this.activeOptionalColumnKeys = this.activeOptionalColumnKeys.filter(k => k !== key);
    } else {
      this.activeOptionalColumnKeys = [...this.activeOptionalColumnKeys, key];
    }
    this.saveActiveColumnsToStorage();
    this.cdr.markForCheck();
  }

  selectAllOptionalColumns(): void {
    this.activeOptionalColumnKeys = this.optionalColumnsDef.map(c => c.key);
    this.saveActiveColumnsToStorage();
    this.cdr.markForCheck();
  }

  resetColumnsToDefault(): void {
    this.activeOptionalColumnKeys = [];
    this.saveActiveColumnsToStorage();
    this.cdr.markForCheck();
  }

  get activeOptionalColumnsCount(): number {
    return this.activeOptionalColumnKeys.length;
  }

  get activeOptionalColumns(): BulkEditOptionalColumn[] {
    return this.optionalColumnsDef.filter(c => this.activeOptionalColumnKeys.includes(c.key));
  }

  get filteredOptionalColumns(): BulkEditOptionalColumn[] {
    const q = (this.columnsSearchQuery || '').trim().toLowerCase();
    if (!q) return this.optionalColumnsDef;
    return this.optionalColumnsDef.filter(c => c.label.toLowerCase().includes(q));
  }

  onKitchenDropdownChange(item: EditableProductRow): void {
    const matched = this.kitchens.find(k => (k.Kitchen_Code || k.kitchen_code) === item.Kitchen_Code);
    item.Kitchen_Name = matched ? (matched.Kitchen_Name || matched.kitchen_name) : '';
    item.isModified = true;
    this.saveSingleRow(item);
  }

  onHsnDropdownChange(item: EditableProductRow): void {
    const selected = this.hsns.find(h => (h.Hsn_Code || h.HSN_Code) === item.HSN_Code);
    item.HSN_Name = selected ? (selected.Hsn_Name || selected.HSN_Name) : '';
    item.isModified = true;
    this.saveSingleRow(item);
  }

  isBooleanActive(item: any, key: string): boolean {
    const val = item ? item[key] : null;
    return val === 'Y' || val === true || val === 1 || val === '1';
  }

  toggleBooleanColumn(item: EditableProductRow, key: string): void {
    const isTrue = this.isBooleanActive(item, key);
    (item as any)[key] = isTrue ? 'N' : 'Y';
    item.isModified = true;
    this.saveSingleRow(item);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] || changes['isInline']) {
      this.initItems();
    } else if (changes['productsList']) {
      if (!this.items || this.items.length === 0) {
        this.initItems();
      } else {
        // Sync existing items in-place so active scroll and view state are preserved
        const newMap = new Map(this.productsList.map(p => [p.Product_Code, p]));
        for (const it of this.items) {
          const fresh = newMap.get(it.Product_Code);
          if (fresh && !it.isModified) {
            Object.assign(it, fresh, { originalData: { ...fresh } });
          }
        }
        if (this.productsList.length !== this.items.length) {
          this.initItems();
        }
        this.cdr.markForCheck();
      }
    }
  }

  initItems(): void {
    const seen = new Set<string>();
    const uniqueList: ProductRow[] = [];
    for (const p of (this.productsList || [])) {
      const key = p.Product_Code || String((p as any).Product_Id || Math.random());
      if (!seen.has(key)) {
        seen.add(key);
        uniqueList.push(p);
      }
    }

    this.items = uniqueList.map(p => ({
      ...p,
      originalData: { ...p },
      isModified: false,
      isSaving: false
    }));
    this.selectedIds.clear();
    this.displayLimit = 30;
    this.cdr.markForCheck();
  }

  close(): void {
    if (this.isApplyingBatch) {
      if (!confirm('Batch update is in progress. Are you sure you want to exit?')) return;
    }
    this.closed.emit();
  }

  trackByProductCode(index: number, item: EditableProductRow): string {
    return item.Product_Code || String(index);
  }

  // ── PROGRESSIVE INFINITE SCROLL STATE (ULTRA-FAST 0ms RENDERING) ────────────
  displayLimit: number = 30; // Starts with 30 items for instant <5ms render
  readonly scrollChunkSize: number = 30;

  get visibleItems(): EditableProductRow[] {
    return this.filteredItems.slice(0, this.displayLimit);
  }

  get totalFilteredCount(): number {
    return this.filteredItems.length;
  }

  onTableScroll(event: Event): void {
    const target = event.target as HTMLElement;
    if (!target) return;
    // When user scrolls within 250px of the bottom, load the next 30 products
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 250) {
      if (this.displayLimit < this.totalFilteredCount) {
        this.displayLimit = Math.min(this.displayLimit + this.scrollChunkSize, this.totalFilteredCount);
        this.cdr.markForCheck();
      }
    }
  }

  onFilterChange(): void {
    this.displayLimit = 30;
    this.cdr.markForCheck();
  }

  // ── FILTERING LOGIC (BILLMAN EXACT MATCH) ────────────────────────────────────
  get filteredItems(): EditableProductRow[] {
    const q = (this.filters.searchQuery || '').trim().toLowerCase();
    const cat = this.filters.categoryCode;
    const uom = this.filters.uomCode;
    const gst = this.filters.gstCode;
    const st = this.filters.status;

    const spMin = this.filters.salePriceMin;
    const spMax = this.filters.salePriceMax;
    const mrpMin = this.filters.mrpMin;
    const mrpMax = this.filters.mrpMax;

    return this.items.filter(item => {
      // Search text
      if (q) {
        const name = (item.Product_Name || '').toLowerCase();
        const code = (item.Product_Code || '').toLowerCase();
        const barcode = (item.Barcode || '').toLowerCase();
        if (!name.includes(q) && !code.includes(q) && !barcode.includes(q)) {
          return false;
        }
      }

      // Category
      if (cat && (item.Category_Code !== cat)) {
        return false;
      }

      // UOM
      if (uom && (item.UOM_Code !== uom)) {
        return false;
      }

      // GST
      if (gst && (item.GST_Code !== gst)) {
        return false;
      }

      // Status
      const isActive = item.Is_Active === 'A' || item.Is_Active === 'ACTIVE';
      if (st === 'ACTIVE' && !isActive) return false;
      if (st === 'INACTIVE' && isActive) return false;

      // Price Ranges
      const sp = Number(item.Selling_Price) || 0;
      if (spMin !== null && spMin !== undefined && sp < spMin) return false;
      if (spMax !== null && spMax !== undefined && sp > spMax) return false;

      const mrp = Number(item.MRP_Price) || 0;
      if (mrpMin !== null && mrpMin !== undefined && mrp < mrpMin) return false;
      if (mrpMax !== null && mrpMax !== undefined && mrp > mrpMax) return false;

      // Missing fields checks
      if (this.filters.missingBarcode && (item.Barcode || '').trim() !== '') return false;
      if (this.filters.missingHsn && (item.HSN_Code || '').trim() !== '') return false;
      if (this.filters.missingGst && (item.GST_Code || '').trim() !== '') return false;

      return true;
    });
  }

  // ── SELECTION LOGIC ─────────────────────────────────────────────────────────
  isItemSelected(code?: string): boolean {
    return code ? this.selectedIds.has(code) : false;
  }

  toggleItemSelection(code?: string): void {
    if (!code) return;
    if (this.selectedIds.has(code)) {
      this.selectedIds.delete(code);
    } else {
      this.selectedIds.add(code);
    }
    this.cdr.markForCheck();
  }

  get allCurrentPageSelected(): boolean {
    const list = this.visibleItems;
    if (list.length === 0) return false;
    return list.every(item => item.Product_Code && this.selectedIds.has(item.Product_Code));
  }

  toggleSelectAllCurrentPage(checked: boolean): void {
    const list = this.visibleItems;
    if (checked) {
      list.forEach(item => {
        if (item.Product_Code) this.selectedIds.add(item.Product_Code);
      });
    } else {
      list.forEach(item => {
        if (item.Product_Code) this.selectedIds.delete(item.Product_Code);
      });
    }
    this.cdr.markForCheck();
  }

  get allCurrentFilteredSelected(): boolean {
    return this.allCurrentPageSelected;
  }

  toggleSelectAllFiltered(checked: boolean): void {
    this.toggleSelectAllCurrentPage(checked);
  }

  selectAllMatching(): void {
    this.filteredItems.forEach(item => {
      if (item.Product_Code) this.selectedIds.add(item.Product_Code);
    });
    this.cdr.markForCheck();
  }

  clearSelection(): void {
    this.selectedIds.clear();
    this.cdr.markForCheck();
  }

  clearAllFilters(): void {
    this.displayLimit = 30;
    this.filters = {
      searchQuery: '',
      categoryCode: '',
      uomCode: '',
      gstCode: '',
      status: 'ALL',
      salePriceMin: null,
      salePriceMax: null,
      mrpMin: null,
      mrpMax: null,
      missingBarcode: false,
      missingHsn: false,
      missingGst: false
    };
    this.cdr.markForCheck();
  }

  get activeFiltersCount(): number {
    let count = 0;
    if (this.filters.searchQuery) count++;
    if (this.filters.categoryCode) count++;
    if (this.filters.uomCode) count++;
    if (this.filters.gstCode) count++;
    if (this.filters.status !== 'ALL') count++;
    if (this.filters.salePriceMin !== null || this.filters.salePriceMax !== null) count++;
    if (this.filters.mrpMin !== null || this.filters.mrpMax !== null) count++;
    if (this.filters.missingBarcode || this.filters.missingHsn || this.filters.missingGst) count++;
    return count;
  }

  // ── BATCH UPDATE EXECUTION ──────────────────────────────────────────────────
  get hasBatchActionsToApply(): boolean {
    return !!(
      this.batchForm.categoryCode ||
      this.batchForm.uomCode ||
      this.batchForm.gstCode ||
      this.batchForm.status ||
      (this.batchForm.salePricePct !== null && this.batchForm.salePricePct !== undefined) ||
      (this.batchForm.mrpPct !== null && this.batchForm.mrpPct !== undefined) ||
      (this.batchForm.costPricePct !== null && this.batchForm.costPricePct !== undefined)
    );
  }

  async applyBatchToSelected(): Promise<void> {
    const selectedCodes = Array.from(this.selectedIds);
    if (selectedCodes.length === 0) {
      this.toastService.error('Bulk Edit', 'Please select at least one product.');
      return;
    }

    if (!this.hasBatchActionsToApply) {
      this.toastService.error('Bulk Edit', 'Please specify at least one field or price % to update.');
      return;
    }

    const targetItems = this.items.filter(item => item.Product_Code && this.selectedIds.has(item.Product_Code));

    this.isApplyingBatch = true;
    this.batchProgress = {
      total: targetItems.length,
      current: 0,
      percentage: 0
    };
    this.cdr.markForCheck();

    // 1. Apply batch transformations locally
    const transformed = this.bulkEditService.applyBatchTransform(targetItems, this.batchForm, {
      categories: this.categories,
      uoms: this.uoms,
      gsts: this.gsts
    });

    // 2. Persist to backend database via API
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < transformed.length; i++) {
      const item = transformed[i];
      try {
        await new Promise<void>((resolve, reject) => {
          this.bulkEditService.saveSingleProduct(item).subscribe({
            next: (res: any) => {
              let resObj = res;
              if (typeof res === 'string') {
                try { resObj = JSON.parse(res); } catch (_) {}
              }
              if (resObj && (resObj.status === false || resObj.Status === false)) {
                reject(new Error(resObj.message || 'Failed'));
              } else {
                resolve();
              }
            },
            error: err => reject(err)
          });
        });

        // Update local item
        const orig = this.items.find(x => x.Product_Code === item.Product_Code);
        if (orig) {
          Object.assign(orig, item);
          orig.isModified = false;
        }
        successCount++;
      } catch (err) {
        failCount++;
      }

      this.batchProgress.current = i + 1;
      this.batchProgress.percentage = Math.round(((i + 1) / targetItems.length) * 100);
      this.cdr.markForCheck();
      await new Promise(r => setTimeout(r, 15));
    }

    this.isApplyingBatch = false;
    this.toastService.success(
      'Bulk Edit Complete',
      `Updated ${successCount} products successfully${failCount > 0 ? ` (${failCount} failed)` : ''}.`
    );

    // Reset batch form fields
    this.batchForm = {
      categoryCode: '',
      uomCode: '',
      gstCode: '',
      status: '',
      salePricePct: null,
      mrpPct: null,
      costPricePct: null
    };

    this.saved.emit(successCount);
    this.cdr.markForCheck();
  }

  // ── INLINE SINGLE ROW EDITING ───────────────────────────────────────────────
  onInlineCellChange(item: EditableProductRow): void {
    item.isModified = true;
    this.cdr.markForCheck();
  }

  onInlineCellBlur(item: EditableProductRow): void {
    if (item.isModified && !item.isSaving) {
      this.saveSingleRow(item);
    }
  }

  onDropdownChange(item: EditableProductRow): void {
    item.isModified = true;
    this.saveSingleRow(item);
  }

  toggleItemStatus(item: EditableProductRow): void {
    const isCurrentlyActive = item.Is_Active === 'A' || item.Is_Active === 'ACTIVE';
    item.Is_Active = isCurrentlyActive ? 'D' : 'A';
    item.isModified = true;
    this.saveSingleRow(item);
  }

  saveSingleRow(item: EditableProductRow): void {
    if (!item.Product_Code) return;
    item.isSaving = true;
    this.cdr.markForCheck();

    this.bulkEditService.saveSingleProduct(item).subscribe({
      next: (res: any) => {
        let resObj = res;
        if (typeof res === 'string') {
          try { resObj = JSON.parse(res); } catch (_) {}
        }
        if (resObj && (resObj.status === false || resObj.Status === false)) {
          item.isSaving = false;
          this.toastService.error('Error', resObj.message || 'Failed to update product');
          this.cdr.markForCheck();
          return;
        }
        item.isSaving = false;
        item.isModified = false;
        item.originalData = { ...item };
        this.toastService.success('Saved', `${item.Product_Name} updated successfully.`);
        this.saved.emit(1);
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        item.isSaving = false;
        this.toastService.error('Error', err?.message || 'Failed to update product');
        this.cdr.markForCheck();
      }
    });
  }

  discardRowChanges(item: EditableProductRow): void {
    if (item.originalData) {
      Object.assign(item, item.originalData);
      item.isModified = false;
      this.cdr.markForCheck();
    }
  }
}

