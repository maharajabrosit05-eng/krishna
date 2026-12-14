import { Component, OnInit, OnDestroy, HostListener, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BarcodeUpdateService } from './barcode-update.service';
import { ProductService } from '../product/product.service';
import { CategoryService } from '../category/category.service';
import { ProductGroupService } from '../product-group/product-group.service';
import { ToastService } from '../../../shared/services/toast.service';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { BarcodeProductRow } from './models/barcode-update.model';

@Component({
  selector: 'app-barcode-update',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent],
  templateUrl: './barcode-update.component.html',
  styleUrls: ['./barcode-update.component.scss']
})
export class BarcodeUpdateComponent implements OnInit, OnDestroy {

  // ── Data ──────────────────────────────────────────────────────────────────
  allProducts: BarcodeProductRow[] = [];
  filteredProducts: BarcodeProductRow[] = [];
  categories: any[] = [];
  productGroups: any[] = [];

  // ── Filter State ──────────────────────────────────────────────────────────
  selectedCategory: string = '';
  selectedProductGroup: string = '';
  searchQuery: string = '';
  filterTab: 'all' | 'missing_barcode' | 'missing_shortname' | 'modified' = 'all';

  // ── Pagination ────────────────────────────────────────────────────────────
  currentPage: number = 1;
  pageSize: number = 50;

  // ── UI / Action State ─────────────────────────────────────────────────────
  loading: boolean = false;
  saving: boolean = false;
  selectAll: boolean = false;
  currentCashierName: string = 'admin';

  private sub?: Subscription;

  // ── Auto-Save: Per-row debounce timers (700ms) ───────────────────────────
  private rowSaveTimers = new Map<string, any>();

  constructor(
    private barcodeUpdateService: BarcodeUpdateService,
    private productService: ProductService,
    private categoryService: CategoryService,
    private productGroupService: ProductGroupService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    try {
      const raw = sessionStorage.getItem('sessionData');
      if (raw) {
        const session = JSON.parse(raw);
        this.currentCashierName = session?.Employee_Name || session?.User_Name || 'admin';
      }
    } catch {}

    this.loadInitialData();
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    if (this.modifiedCount > 0 && !this.hasDuplicates) {
      this.saveChanges(true);
    }
  }

  ngOnDestroy(): void {
    // Clear all pending auto-save timers
    this.rowSaveTimers.forEach(t => clearTimeout(t));
    this.rowSaveTimers.clear();
    if (this.modifiedCount > 0 && !this.hasDuplicates) {
      this.saveChanges(true);
    }
    this.sub?.unsubscribe();
  }

  // ── Load Categories & Products ────────────────────────────────────────────
  loadInitialData(): void {
    this.loading = true;

    forkJoin({
      categories: this.categoryService.getCategories(),
      groups: this.productGroupService.getGroups()
    }).subscribe({
      next: (res: any) => {
        this.categories = (res.categories?.data || []).filter((c: any) => c.Is_Active === 'A');
        this.productGroups = (res.groups?.data || []).filter((g: any) => g.Is_Active === 'A');
        this.loadProducts();
      },
      error: () => {
        this.loadProducts();
      }
    });
  }

  loadProducts(): void {
    this.loading = true;

    // Try dedicated barcode update list endpoint first
    this.barcodeUpdateService.getBarcodeList()
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          let list: any[] = [];
          if (res?.data && Array.isArray(res.data)) {
            list = res.data;
          } else if (Array.isArray(res)) {
            list = res;
          }

          if (list.length > 0) {
            this.processProducts(list);
          } else {
            this.fallbackLoadProducts();
          }
        },
        error: () => {
          // Fallback to standard product list if dedicated API not yet deployed
          this.fallbackLoadProducts();
        }
      });
  }

  private fallbackLoadProducts(): void {
    this.loading = true;
    this.productService.getProducts()
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          const list = res?.data || (Array.isArray(res) ? res : []);
          this.processProducts(list);
        },
        error: () => {
          this.toastService.show('error', 'Failed to load product list.');
        }
      });
  }

  private processProducts(rawList: any[]): void {
    this.allProducts = rawList
      .filter((p: any) => (p.Is_Active || 'A') === 'A')
      .map((p: any) => {
        const baseShort = (p.Base_Short_Name ?? p.Short_Name ?? '').toString().trim();
        const baseBar   = (p.Base_Barcode ?? p.Barcode ?? '').toString().trim();
        return {
          Product_Code:            p.Product_Code || '',
          Product_Name:            p.Product_Name || '',
          Category_Code:           p.Category_Code || '',
          Category_Name:           p.Category_Name || this.getCategoryName(p.Category_Code),
          Product_Group_Code:      p.Product_Group_Code || '',
          Product_Group_Name:      p.Product_Group_Name || '',
          Selling_Price:           Number(p.Selling_Price || 0),
          Is_Active:               p.Is_Active || 'A',

          Base_Short_Name:         baseShort,
          Base_Barcode:            baseBar,

          Short_Name:              baseShort,
          Barcode:                 baseBar,

          _isSelected:             false,
          _isDirty:                false,
          _isShortNameDirty:       false,
          _isBarcodeDirty:         false,
          _barcodeDuplicateWith:   '',
          _shortNameDuplicateWith: ''
        };
      });

    this.validateDuplicateBarcodes();
    this.validateDuplicateShortNames();
    this.applyFilters();
  }

  private getCategoryName(categoryCode: string): string {
    const found = this.categories.find(c => c.Category_Code === categoryCode);
    return found ? (found.Category_Name || categoryCode) : categoryCode;
  }

  // ── Filters & Search ──────────────────────────────────────────────────────
  onCategoryChange(): void {
    this.selectedProductGroup = '';
    if (this.selectedCategory) {
      this.productGroupService.getGroupsByCategory(this.selectedCategory).subscribe({
        next: (res: any) => {
          this.productGroups = (res?.data || []).filter((g: any) => g.Is_Active === 'A');
          this.cdr.detectChanges();
        },
        error: () => {
          this.productGroups = [];
        }
      });
    } else {
      this.productGroupService.getGroups().subscribe({
        next: (res: any) => {
          this.productGroups = (res?.data || []).filter((g: any) => g.Is_Active === 'A');
          this.cdr.detectChanges();
        }
      });
    }
    this.applyFilters();
  }

  setFilterTab(tab: 'all' | 'missing_barcode' | 'missing_shortname' | 'modified'): void {
    this.filterTab = tab;
    this.currentPage = 1;
    this.applyFilters();
  }

  applyFilters(): void {
    const query = (this.searchQuery || '').trim().toLowerCase();

    this.filteredProducts = this.allProducts.filter(p => {
      // 1. Category Filter
      if (this.selectedCategory && p.Category_Code !== this.selectedCategory) {
        return false;
      }

      // 2. Product Group Filter
      if (this.selectedProductGroup && p.Product_Group_Code !== this.selectedProductGroup) {
        return false;
      }

      // 3. Tab Filter
      if (this.filterTab === 'missing_barcode' && p.Barcode.trim() !== '') {
        return false;
      }
      if (this.filterTab === 'missing_shortname' && p.Short_Name.trim() !== '') {
        return false;
      }
      if (this.filterTab === 'modified' && !p._isDirty) {
        return false;
      }

      // 4. Text Search
      if (query) {
        const matchesName    = p.Product_Name.toLowerCase().includes(query);
        const matchesCode    = p.Product_Code.toLowerCase().includes(query);
        const matchesShort   = p.Short_Name.toLowerCase().includes(query);
        const matchesBarcode = p.Barcode.toLowerCase().includes(query);
        const matchesCat     = (p.Category_Name || '').toLowerCase().includes(query);

        if (!matchesName && !matchesCode && !matchesShort && !matchesBarcode && !matchesCat) {
          return false;
        }
      }

      return true;
    });

    this.currentPage = 1;
    this.updateSelectAllState();
    this.cdr.detectChanges();
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.applyFilters();
  }

  // ── Field Editing & Dirty Tracking ─────────────────────────────────────────
  onShortNameChange(row: BarcodeProductRow): void {
    const current = (row.Short_Name || '').trim();
    const base    = (row.Base_Short_Name || '').trim();

    row._isShortNameDirty = current !== base;
    this.updateRowDirty(row);
    this.validateDuplicateShortNames();

    // Auto-save: trigger after 700ms if dirty and no duplicate
    if (row._isDirty && !row._shortNameDuplicateWith && !row._barcodeDuplicateWith) {
      this.scheduleRowAutoSave(row);
    } else {
      this.cancelRowAutoSave(row.Product_Code);
    }
  }

  onBarcodeChange(row: BarcodeProductRow): void {
    const current = (row.Barcode || '').trim();
    const base    = (row.Base_Barcode || '').trim();

    row._isBarcodeDirty = current !== base;
    this.updateRowDirty(row);
    this.validateDuplicateBarcodes();

    // Auto-save: trigger after 700ms if dirty and no duplicate
    if (row._isDirty && !row._barcodeDuplicateWith && !row._shortNameDuplicateWith) {
      this.scheduleRowAutoSave(row);
    } else {
      this.cancelRowAutoSave(row.Product_Code);
    }
  }

  // ── Auto-Save Helpers ─────────────────────────────────────────────────────
  private scheduleRowAutoSave(row: BarcodeProductRow): void {
    // Cancel previous timer for this row if user is still typing
    this.cancelRowAutoSave(row.Product_Code);

    const timer = setTimeout(() => {
      this.autoSaveRow(row);
      this.rowSaveTimers.delete(row.Product_Code);
    }, 700);

    this.rowSaveTimers.set(row.Product_Code, timer);
  }

  private cancelRowAutoSave(productCode: string): void {
    if (this.rowSaveTimers.has(productCode)) {
      clearTimeout(this.rowSaveTimers.get(productCode));
      this.rowSaveTimers.delete(productCode);
    }
  }

  private autoSaveRow(row: BarcodeProductRow): void {
    // Guard: skip if reverted, duplicate, or already saving
    if (!row._isDirty) return;
    if (row._barcodeDuplicateWith || row._shortNameDuplicateWith) return;

    const payload = [{
      Product_Code: row.Product_Code,
      Short_Name:   (row.Short_Name || '').trim(),
      Barcode:      (row.Barcode || '').trim()
    }];

    this.barcodeUpdateService.bulkUpdate(payload, this.currentCashierName)
      .subscribe({
        next: (res: any) => {
          if (res?.status === true || res?.rows_affected > 0 || res?.message) {
            // Commit new values as base (mark as saved)
            row.Base_Short_Name         = row.Short_Name;
            row.Base_Barcode            = row.Barcode;
            row._isDirty                = false;
            row._isShortNameDirty       = false;
            row._isBarcodeDirty         = false;
            row._isSelected             = false;
            row._barcodeDuplicateWith   = '';
            row._shortNameDuplicateWith = '';
            this.applyFilters();
            this.cdr.detectChanges();
          } else {
            this.toastService.show('error', res?.message || 'Auto-save failed for ' + row.Product_Name);
          }
        },
        error: () => {
          this.toastService.show('error', 'Auto-save failed for ' + row.Product_Name + '. Try Save Changes button.');
        }
      });
  }

  validateDuplicateBarcodes(): void {
    // Reset all barcode duplicate flags first
    this.allProducts.forEach(p => { p._barcodeDuplicateWith = ''; });

    // Only check DIRTY rows: does the new barcode value clash with any other product?
    for (const dirtyP of this.allProducts) {
      if (!dirtyP._isBarcodeDirty) continue;   // skip unmodified rows
      const newBar = (dirtyP.Barcode || '').trim();
      if (!newBar) continue;

      for (const otherP of this.allProducts) {
        if (otherP.Product_Code === dirtyP.Product_Code) continue;
        const otherBar = (otherP.Barcode || '').trim();
        if (otherBar.toLowerCase() === newBar.toLowerCase()) {
          dirtyP._barcodeDuplicateWith = otherP.Product_Name;
          break;
        }
      }
    }
  }

  validateDuplicateShortNames(): void {
    // Reset all short name duplicate flags first
    this.allProducts.forEach(p => { p._shortNameDuplicateWith = ''; });

    // Only check DIRTY rows: does the new short name clash with any other product?
    for (const dirtyP of this.allProducts) {
      if (!dirtyP._isShortNameDirty) continue;   // skip unmodified rows
      const newShort = (dirtyP.Short_Name || '').trim().toUpperCase();
      if (!newShort) continue;

      for (const otherP of this.allProducts) {
        if (otherP.Product_Code === dirtyP.Product_Code) continue;
        const otherShort = (otherP.Short_Name || '').trim().toUpperCase();
        if (otherShort === newShort) {
          dirtyP._shortNameDuplicateWith = otherP.Product_Name;
          break;
        }
      }
    }
  }

  get hasBarcodeDuplicates(): boolean {
    return this.allProducts.some(p => (p.Barcode || '').trim() !== '' && !!p._barcodeDuplicateWith);
  }

  get hasShortNameDuplicates(): boolean {
    return this.allProducts.some(p => (p.Short_Name || '').trim() !== '' && !!p._shortNameDuplicateWith);
  }

  get hasDuplicates(): boolean {
    return this.hasBarcodeDuplicates || this.hasShortNameDuplicates;
  }

  private updateRowDirty(row: BarcodeProductRow): void {
    row._isDirty = row._isShortNameDirty || row._isBarcodeDirty;
    if (row._isDirty) {
      row._isSelected = true;
    }
  }

  revertRow(row: BarcodeProductRow): void {
    row.Short_Name              = row.Base_Short_Name;
    row.Barcode                 = row.Base_Barcode;
    row._isShortNameDirty       = false;
    row._isBarcodeDirty         = false;
    row._isDirty                = false;
    row._isSelected             = false;
    row._barcodeDuplicateWith   = '';
    row._shortNameDuplicateWith = '';
    this.validateDuplicateBarcodes();
    this.validateDuplicateShortNames();
    this.cdr.detectChanges();
  }

  revertAllChanges(): void {
    this.allProducts.forEach(p => {
      if (p._isDirty) {
        this.revertRow(p);
      }
    });
    this.toastService.show('success', 'All uncommitted changes reverted.');
    this.applyFilters();
  }

  // ── Selection Management ──────────────────────────────────────────────────
  toggleSelectAll(checked: boolean): void {
    this.selectAll = checked;
    const pageItems = this.paginatedProducts;
    pageItems.forEach(p => p._isSelected = checked);
    this.cdr.detectChanges();
  }

  onRowSelectChange(): void {
    this.updateSelectAllState();
  }

  updateSelectAllState(): void {
    const pageItems = this.paginatedProducts;
    if (pageItems.length === 0) {
      this.selectAll = false;
      return;
    }
    this.selectAll = pageItems.every(p => p._isSelected);
  }

  // ── Summary Stats ─────────────────────────────────────────────────────────
  get totalCount(): number {
    return this.allProducts.length;
  }

  get missingBarcodeCount(): number {
    return this.allProducts.filter(p => !p.Barcode || p.Barcode.trim() === '').length;
  }

  get missingShortNameCount(): number {
    return this.allProducts.filter(p => !p.Short_Name || p.Short_Name.trim() === '').length;
  }

  get modifiedCount(): number {
    return this.allProducts.filter(p => p._isDirty).length;
  }

  get selectedCount(): number {
    return this.allProducts.filter(p => p._isSelected).length;
  }

  // ── Pagination Helpers ────────────────────────────────────────────────────
  get totalPages(): number {
    if (this.pageSize === -1) return 1;
    return Math.ceil(this.filteredProducts.length / this.pageSize) || 1;
  }

  get paginatedProducts(): BarcodeProductRow[] {
    if (this.pageSize === -1) return this.filteredProducts;
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredProducts.slice(start, start + this.pageSize);
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.updateSelectAllState();
      this.cdr.detectChanges();
    }
  }

  // ── Save Bulk Changes ─────────────────────────────────────────────────────
  saveChanges(silent: boolean = false): void {
    this.validateDuplicateBarcodes();
    this.validateDuplicateShortNames();

    const duplicateShortRows = this.allProducts.filter(p => (p.Short_Name || '').trim() !== '' && !!p._shortNameDuplicateWith);
    if (duplicateShortRows.length > 0) {
      const dup = duplicateShortRows[0];
      if (!silent) {
        this.toastService.show('error', `Duplicate Short Name "${dup.Short_Name}" found! Already assigned to "${dup._shortNameDuplicateWith}".`);
      }
      return;
    }

    const duplicateRows = this.allProducts.filter(p => (p.Barcode || '').trim() !== '' && !!p._barcodeDuplicateWith);
    if (duplicateRows.length > 0) {
      const dup = duplicateRows[0];
      if (!silent) {
        this.toastService.show('error', `Duplicate barcode "${dup.Barcode}" found! Already assigned to "${dup._barcodeDuplicateWith}".`);
      }
      return;
    }

    const dirtyItems = this.allProducts.filter(p => p._isDirty);

    if (dirtyItems.length === 0) {
      if (!silent) this.toastService.show('error', 'No changes to save.');
      return;
    }

    if (!silent) this.saving = true;

    const payload = dirtyItems.map(p => ({
      Product_Code: p.Product_Code,
      Short_Name:   p.Short_Name ? p.Short_Name.trim() : '',
      Barcode:      p.Barcode ? p.Barcode.trim() : ''
    }));

    this.barcodeUpdateService.bulkUpdate(payload, this.currentCashierName)
      .pipe(finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          if (res?.status === true || res?.status === 'true' || res?.rows_affected > 0 || res?.message) {
            // Commit changes to Base values
            dirtyItems.forEach(p => {
              p.Base_Short_Name       = p.Short_Name;
              p.Base_Barcode          = p.Barcode;
              p._isDirty              = false;
              p._isShortNameDirty     = false;
              p._isBarcodeDirty       = false;
              p._isSelected           = false;
              p._barcodeDuplicateWith   = '';
              p._shortNameDuplicateWith = '';
            });

            if (!silent) {
              this.toastService.show('success', `${dirtyItems.length} Product Barcode & Short Name(s) updated successfully!`);
              this.applyFilters();
            }
          } else if (!silent) {
            this.toastService.show('error', res?.message || 'Failed to save changes.');
          }
        },
        error: (err: any) => {
          if (!silent) {
            this.toastService.show('error', err?.error?.message || 'Error occurred while saving bulk barcode updates.');
          }
        }
      });
  }
}
