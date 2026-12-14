import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ProductService } from './product.service';
import { BranchService } from '../branch/branch.service';
import { CategoryService } from '../category/category.service';
import { UomService } from '../uom/uom.service';
import { HsnGstService } from '../hsn-gst/hsn-gst.service';
import { VariantService } from '../variant/variant.service';
import { KitchenService } from '../kitchen/kitchen.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { environment } from '../../../../environments/environment';
import { BulkImportModalComponent } from './bulk-import/bulk-import-modal.component';
import { ProductExportModalComponent } from './export/export-modal.component';
import { ProductBulkEditModalComponent } from './bulk-edit/bulk-edit-modal.component';

import { ProductRow } from './models/product.model';
export type { ProductRow } from './models/product.model';

@Component({
  selector: 'app-product',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent,
    FormKeyboardUxDirective,
    CommonPageHeaderComponent,
    BulkImportModalComponent,
    ProductExportModalComponent,
    ProductBulkEditModalComponent
  ],
  templateUrl: './product.component.html',
  styleUrls: ['./product.component.scss']
})
export class ProductComponent implements OnInit, OnDestroy {

  // ===== RESPONSIVE MOBILE & TABLET STATE =====
  isMobileSearchOpen: boolean = false;
  isTabletMoreActionsOpen: boolean = false;
  selectedRowForAction: any = null;
  isRowActionSheetOpen: boolean = false;
  searchQuery: string = '';
  statusFilter: 'all' | 'active' | 'deactive' = 'active';

  toggleMobileSearch(): void {
    this.isMobileSearchOpen = !this.isMobileSearchOpen;
    if (!this.isMobileSearchOpen && this.searchQuery) {
      this.searchQuery = '';
      this.applyCategoryFilter();
    }
  }

  onSearchChange(query: string): void {
    this.searchQuery = query || '';
    this.applyCategoryFilter();
  }

  onStatusFilterChange(): void {
    this.applyCategoryFilter();
  }

  toggleTabletMoreActions(event?: Event): void {
    if (event) event.stopPropagation();
    this.isTabletMoreActionsOpen = !this.isTabletMoreActionsOpen;
  }

  openRowActionSheet(product: any): void {
    this.selectedRowForAction = product;
    this.isRowActionSheetOpen = true;
  }

  closeRowActionSheet(): void {
    this.isRowActionSheetOpen = false;
    this.selectedRowForAction = null;
  }

  closeDropdowns(): void {
    this.isBranchDropdownOpen = false;
    this.isCategoryDropdownOpen = false;
    this.isColumnsDropdownOpen = false;
  }

  getCategoryName(code: any): string {
    if (!code) return 'General';
    const c = this.categories.find(item => item.Category_Code === code || item.category_code === code);
    return c?.Category_Name || c?.category_name || code;
  }

  getUomName(code: any): string {
    if (!code) return 'PCS';
    const u = this.uoms.find(item => item.UOM_Code === code || item.uom_code === code);
    return u?.UOM_Name || u?.uom_name || code || 'PCS';
  }

  isActive(p: any): boolean {
    const val = p?.Is_Active || p?.is_Active || p?.isActive;
    return val === 'A' || val === 'Y' || val === true || val === 'Active';
  }

  goBack(): void {
    window.history.back();
  }

  // ===== BILLMAN SUMMARY STATS GETTERS =====
  get totalProductsCount(): number {
    return this.allProductsList.length;
  }

  get lowStockCount(): number {
    return this.allProductsList.filter(p => {
      const stock = Number((p as any).Current_Stock || 0);
      return stock > 0 && stock <= 5;
    }).length;
  }

  get outOfStockCount(): number {
    return this.allProductsList.filter(p => {
      const stock = Number((p as any).Current_Stock || 0);
      return stock <= 0;
    }).length;
  }

  get totalPurchaseValue(): number {
    return this.allProductsList.reduce((sum, p) => {
      const cost = Number(p.Cost_Price || 0);
      const stock = Number((p as any).Current_Stock || 0);
      return sum + (cost * Math.max(0, stock));
    }, 0);
  }

  get totalSaleValue(): number {
    return this.allProductsList.reduce((sum, p) => {
      const sale = Number(p.Selling_Price || 0);
      const stock = Number((p as any).Current_Stock || 0);
      return sum + (sale * Math.max(0, stock));
    }, 0);
  }

  onPlaceholderAction(actionName: string) {
    this.toastService.show('success', `${actionName} backend integration is scheduled in roadmap.`);
  }

  // ===== BULK IMPORT MODAL STATE =====
  isBulkImportOpen: boolean = false;

  openBulkImportModal(): void {
    if (this.uoms.length === 0 || this.categories.length === 0) {
      this.loadMasterDropdowns();
    }
    if (this.allProductsList.length === 0) {
      this.fetchData();
    }
    this.isBulkImportOpen = true;
  }

  onBulkImportSuccess(count: number): void {
    this.isBulkImportOpen = false;
    this.toastService.success('Bulk Import', `${count} product(s) successfully imported!`);
    this.fetchData();
  }

  // ===== EXPORT MODAL STATE =====
  isExportModalOpen: boolean = false;

  openExportModal(): void {
    this.isExportModalOpen = true;
  }

  // ===== BULK EDIT INLINE SPREADSHEET STATE =====
  isBulkEditMode: boolean = false;
  isBulkEditModalOpen: boolean = false;

  openBulkEditModal(): void {
    if (this.uoms.length === 0 || this.categories.length === 0 || this.kitchens.length === 0) {
      this.loadMasterDropdowns();
    }
    this.isBulkEditMode = true;
    this.isBulkEditModalOpen = true;
  }

  exitBulkEditMode(): void {
    this.isBulkEditMode = false;
    this.isBulkEditModalOpen = false;
    this.fetchData();
  }

  onBulkEditSaved(count: number): void {
    this.fetchProducts(true);
  }

  get defaultBranchCodesString(): string {
    return this.isAllBranchesSelected ? 'ALL' : (this.selectedBranchCodes.join(',') || 'ALL');
  }

  products: ProductRow[] = [];
  allProductsList: ProductRow[] = [];
  selectedCategoryFilter: string = '';
  selectedBranchFilter: string = '';
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentProduct: ProductRow = {};
  productToDelete: ProductRow | null = null;
  private fetchSubscription?: Subscription;

  // Master dropdown data lists
  branches: any[] = [];
  categories: any[] = [];
  uoms: any[] = [];
  hsns: any[] = [];
  gsts: any[] = [];
  variantsMaster: any[] = [];
  kitchens: any[] = [];

  // Branch multi-selection state for Add/Edit Modal
  isAllBranchesSelected: boolean = true;
  selectedBranchCodes: string[] = [];

  // ===== SEARCHABLE DROPDOWNS STATE & KEYBOARD NAV =====
  @ViewChild('branchSearchInput') branchSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('categorySearchInput') categorySearchInput?: ElementRef<HTMLInputElement>;

  isBranchDropdownOpen: boolean = false;
  isCategoryDropdownOpen: boolean = false;
  branchSearchQuery: string = '';
  categorySearchQuery: string = '';
  highlightedBranchIndex: number = 0;
  highlightedCategoryIndex: number = 0;

  get selectedBranchLabel(): string {
    if (!this.selectedBranchFilter) return 'All Branches';
    const found = this.branches.find(b => b.Branch_Code === this.selectedBranchFilter);
    return found ? `${found.Branch_Code} - ${found.Restaurant_Name || found.Branch_Name}` : this.selectedBranchFilter;
  }

  get selectedCategoryLabel(): string {
    if (!this.selectedCategoryFilter) return `All Categories (${this.allProductsList.length})`;
    const found = this.categories.find(c => c.Category_Code === this.selectedCategoryFilter);
    return found ? `${found.Category_Name} (${this.getCategoryProductCount(found.Category_Code)})` : 'Selected Category';
  }

  get filteredBranches(): any[] {
    const q = (this.branchSearchQuery || '').trim().toLowerCase();
    if (!q) return this.branches;
    return this.branches.filter(b => {
      const code = (b.Branch_Code || '').toLowerCase();
      const name = (b.Restaurant_Name || b.Branch_Name || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }

  get filteredCategories(): any[] {
    const q = (this.categorySearchQuery || '').trim().toLowerCase();
    if (!q) return this.categories;
    return this.categories.filter(c => {
      const name = (c.Category_Name || '').toLowerCase();
      const code = (c.Category_Code || '').toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }

  get categoryOptions(): { code: string; label: string }[] {
    const list: { code: string; label: string }[] = [
      { code: '', label: `All Categories (${this.allProductsList.length})` }
    ];
    for (const c of this.filteredCategories) {
      list.push({
        code: c.Category_Code,
        label: `${c.Category_Name} (${this.getCategoryProductCount(c.Category_Code)})`
      });
    }
    return list;
  }

  get branchOptions(): { code: string; label: string }[] {
    const list: { code: string; label: string }[] = [
      { code: '', label: 'All Branches' }
    ];
    for (const b of this.filteredBranches) {
      list.push({
        code: b.Branch_Code,
        label: `${b.Branch_Code} - ${b.Restaurant_Name || b.Branch_Name} (${this.getBranchProductCount(b.Branch_Code)})`
      });
    }
    return list;
  }

  toggleBranchDropdown(event: Event) {
    event.stopPropagation();
    this.isBranchDropdownOpen = !this.isBranchDropdownOpen;
    if (this.isBranchDropdownOpen) {
      this.isCategoryDropdownOpen = false;
      this.branchSearchQuery = '';
      this.highlightedBranchIndex = 0;
      setTimeout(() => {
        this.branchSearchInput?.nativeElement?.focus();
      }, 50);
    }
  }

  toggleCategoryDropdown(event: Event) {
    event.stopPropagation();
    this.isCategoryDropdownOpen = !this.isCategoryDropdownOpen;
    if (this.isCategoryDropdownOpen) {
      this.isBranchDropdownOpen = false;
      this.categorySearchQuery = '';
      this.highlightedCategoryIndex = 0;
      setTimeout(() => {
        this.categorySearchInput?.nativeElement?.focus();
      }, 50);
    }
  }

  onCategorySearchChange(query: string) {
    this.categorySearchQuery = query;
    this.highlightedCategoryIndex = 0;
  }

  onBranchSearchChange(query: string) {
    this.branchSearchQuery = query;
    this.highlightedBranchIndex = 0;
  }

  onCategoryKeydown(event: KeyboardEvent) {
    const options = this.categoryOptions;
    if (options.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.highlightedCategoryIndex = (this.highlightedCategoryIndex + 1) % options.length;
      this.scrollItemIntoView('cat_opt_' + this.highlightedCategoryIndex);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlightedCategoryIndex = (this.highlightedCategoryIndex - 1 + options.length) % options.length;
      this.scrollItemIntoView('cat_opt_' + this.highlightedCategoryIndex);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = options[this.highlightedCategoryIndex];
      if (selected) {
        this.selectCategory(selected.code);
      }
    } else if (event.key === 'Escape') {
      this.isCategoryDropdownOpen = false;
    }
  }

  onBranchKeydown(event: KeyboardEvent) {
    const options = this.branchOptions;
    if (options.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.highlightedBranchIndex = (this.highlightedBranchIndex + 1) % options.length;
      this.scrollItemIntoView('br_opt_' + this.highlightedBranchIndex);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlightedBranchIndex = (this.highlightedBranchIndex - 1 + options.length) % options.length;
      this.scrollItemIntoView('br_opt_' + this.highlightedBranchIndex);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = options[this.highlightedBranchIndex];
      if (selected) {
        this.selectBranch(selected.code);
      }
    } else if (event.key === 'Escape') {
      this.isBranchDropdownOpen = false;
    }
  }

  private scrollItemIntoView(elementId: string) {
    setTimeout(() => {
      const el = document.getElementById(elementId);
      if (el) {
        el.scrollIntoView({ block: 'nearest' });
      }
    }, 10);
  }

  selectBranch(branchCode: string) {
    this.selectedBranchFilter = branchCode;
    this.isBranchDropdownOpen = false;
    this.onBranchFilterChange();
  }

  selectCategory(categoryCode: string) {
    this.selectedCategoryFilter = categoryCode;
    this.isCategoryDropdownOpen = false;
    this.applyCategoryFilter();
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.isBranchDropdownOpen = false;
    this.isCategoryDropdownOpen = false;
    this.isColumnsDropdownOpen = false;
  }

  // Base Columns: Always visible and permanently non-editable (as shown in reference image)
  readonly baseColumns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', alignment: 'center', sortable: true, width: '45px' },
    { key: 'Product_Name', label: 'PRODUCT NAME', alignment: 'left', sortable: true, type: 'custom' },
    { key: 'Barcode', label: 'BARCODE NUMBER', alignment: 'left', sortable: true, type: 'custom' },
    { key: 'Category_Name', label: 'CATEGORY', alignment: 'left', sortable: true },
    { key: 'UOM_Name', label: 'UNIT', alignment: 'left', sortable: true },
    { key: 'Selling_Price', label: 'SALE PRICE', type: 'custom', alignment: 'right', sortable: true },
    { key: 'MRP_Price', label: 'MRP', type: 'custom', alignment: 'right', sortable: true },
  ];

  // Status column permanently attached at end before actions (enables Centralized Active/Deactive header segment control)
  readonly statusColumn: TableColumn = {
    key: 'Is_Active',
    label: 'STATUS',
    type: 'badge',
    alignment: 'center',
    sortable: true,
    width: '100px'
  };

  // 14 Client-facing Optional Columns configuration
  readonly optionalColumnsDef: { key: string; label: string; col: TableColumn }[] = [
    {
      key: 'Cost_Price',
      label: 'Cost Price (Purchase)',
      col: { key: 'Cost_Price', label: 'COST PRICE', type: 'custom', alignment: 'right', sortable: true }
    },
    {
      key: 'Takeaway_Price',
      label: 'Takeaway Price',
      col: { key: 'Takeaway_Price', label: 'TAKEAWAY PRICE', type: 'custom', alignment: 'right', sortable: true }
    },
    {
      key: 'Swiggy_Price',
      label: 'Swiggy Price',
      col: { key: 'Swiggy_Price', label: 'SWIGGY PRICE', type: 'custom', alignment: 'right', sortable: true }
    },
    {
      key: 'Zomato_Price',
      label: 'Zomato Price',
      col: { key: 'Zomato_Price', label: 'ZOMATO PRICE', type: 'custom', alignment: 'right', sortable: true }
    },
    {
      key: 'GST_Name',
      label: 'Tax / GST %',
      col: { key: 'GST_Name', label: 'TAX / GST %', alignment: 'center', sortable: true }
    },
    {
      key: 'HSN_Name',
      label: 'HSN',
      col: { key: 'HSN_Name', label: 'HSN', alignment: 'center', sortable: true }
    },
    {
      key: 'Kitchen_Name',
      label: 'Kitchen / Counter',
      col: { key: 'Kitchen_Name', label: 'KITCHEN / COUNTER', alignment: 'left', sortable: true }
    },
    {
      key: 'Short_Name',
      label: 'Short Name',
      col: { key: 'Short_Name', label: 'SHORT NAME', alignment: 'left', sortable: true }
    },
    {
      key: 'Is_Taxable',
      label: 'Taxable',
      col: { key: 'Is_Taxable', label: 'TAXABLE', type: 'custom', alignment: 'center', sortable: true }
    },
    {
      key: 'Tax_Inclusive',
      label: 'Tax Inclusive',
      col: { key: 'Tax_Inclusive', label: 'TAX INCLUSIVE', type: 'custom', alignment: 'center', sortable: true }
    },
    {
      key: 'Is_Stock_Item',
      label: 'Is Stock Item',
      col: { key: 'Is_Stock_Item', label: 'STOCK ITEM', type: 'custom', alignment: 'center', sortable: true }
    },
    {
      key: 'Display_Order',
      label: 'Display Order',
      col: { key: 'Display_Order', label: 'DISPLAY ORDER', alignment: 'center', sortable: true }
    },
    {
      key: 'Image_Url',
      label: 'Image',
      col: { key: 'Image_Url', label: 'IMAGE', type: 'custom', alignment: 'center', sortable: false, width: '65px' }
    },
    {
      key: 'Is_Open_Price',
      label: 'Is Open Price',
      col: { key: 'Is_Open_Price', label: 'OPEN PRICE', type: 'custom', alignment: 'center', sortable: true }
    }
  ];

  // Columns visibility state
  isColumnsDropdownOpen: boolean = false;
  columnsSearchQuery: string = '';
  activeOptionalColumnKeys: string[] = [];

  // Image preview modal state
  showImagePreviewModal: boolean = false;
  previewImageUrl: string = '';
  previewImageProductName: string = '';

  // New properties for classification details, short name auto-suggest, and validations
  addClassificationDetails: boolean = false;
  isShortNameManuallyEdited: boolean = false;
  displayOrderErrorMessage: string = '';
  costPriceErrorMessage: string = '';
  mrpPriceErrorMessage: string = '';
  sellingPriceErrorMessage: string = '';
  takeawayPriceErrorMessage: string = '';
  zomatoPriceErrorMessage: string = '';
  swiggyPriceErrorMessage: string = '';
  takeawayExtraCharge: number | string = 0;

  // Image handling state (Cloudflare R2 + Fast Canvas Compression + Direct Camera)
  imageUploading: boolean = false;
  imageCompressing: boolean = false;
  imagePreviewUrl: string | null = null;
  imageErrorMessage: string = '';
  storageUsage: any = null;

  columns: TableColumn[] = [...this.baseColumns, this.statusColumn];

  allColumns: TableColumn[] = [
    { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
    //{ key: 'Product_Code', label: 'Product Code', alignment: 'left', sortable: true },
    { key: 'Product_Name', label: 'Product Name', alignment: 'left', sortable: true },
    { key: 'Barcode', label: 'Barcode', alignment: 'left', sortable: true },
    { key: 'Short_Name', label: 'Short Name', alignment: 'left', sortable: true },
    { key: 'Category_Name', label: 'Category Name', alignment: 'left', sortable: true },
    { key: 'Variant_Name', label: 'Variant Name', alignment: 'left', sortable: true },
    { key: 'MRP_Price', label: 'MRP Price', type: 'number', alignment: 'right', sortable: true },
    { key: 'Cost_Price', label: 'Cost Price', type: 'number', alignment: 'right', sortable: true },
    { key: 'Selling_Price', label: 'Selling Price (Dine In)', type: 'number', alignment: 'right', sortable: true },
    

    //{ key: 'UOM_Code', label: 'UOM Code', alignment: 'left', sortable: true },
    { key: 'UOM_Name', label: 'UOM Name', alignment: 'left', sortable: true },
    //{ key: 'HSN_Code', label: 'HSN Code', alignment: 'left', sortable: true },
    { key: 'HSN_Name', label: 'HSN No', alignment: 'left', sortable: true },
    //{ key: 'GST_Code', label: 'GST Code', alignment: 'left', sortable: true },
    { key: 'GST_Name', label: 'GST No', alignment: 'left', sortable: true },
    { key: 'Mapped_Branches', label: 'Branches', alignment: 'center', sortable: true },
    { key: 'Product_Description', label: 'Description', alignment: 'left', sortable: true },
    
    { key: 'Display_Order', label: 'Display Order', alignment: 'center', sortable: true },
    //{ key: 'Category_Code', label: 'Category Code', alignment: 'left', sortable: true },
    
    
    //{ key: 'Variant_Code', label: 'Variant Code', alignment: 'left', sortable: true },
    
    //{ key: 'Kitchen_Code', label: 'Kitchen Code', alignment: 'left', sortable: true },
    { key: 'Kitchen_Name', label: 'Kitchen Name', alignment: 'left', sortable: true },
    { key: 'Takeaway_Price', label: 'Takeaway Price', type: 'number', alignment: 'right', sortable: true },
    { key: 'Zomato_Price', label: 'Zomato Price', type: 'number', alignment: 'right', sortable: true },
    { key: 'Swiggy_Price', label: 'Swiggy Price', type: 'number', alignment: 'right', sortable: true },
    { key: 'Is_Taxable', label: 'Is Taxable', alignment: 'center', sortable: true },
    { key: 'Tax_Inclusive', label: 'Tax Inclusive', alignment: 'center', sortable: true },
    { key: 'Is_Stock_Item', label: 'Is Stock Item', alignment: 'center', sortable: true },
    { key: 'Is_Available', label: 'Is Available', alignment: 'center', sortable: true },
    { key: 'Created_By', label: 'Created By', alignment: 'left', sortable: true },
    { key: 'Created_On', label: 'Created On', alignment: 'left', sortable: true },
    { key: 'Updated_By', label: 'Updated By', alignment: 'left', sortable: true },
    { key: 'Updated_On', label: 'Updated On', alignment: 'left', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', alignment: 'center', sortable: true }
  ];

  constructor(
    private productService: ProductService,
    private branchService: BranchService,
    private categoryService: CategoryService,
    private uomService: UomService,
    private hsnGstService: HsnGstService,
    private variantService: VariantService,
    private kitchenService: KitchenService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.loadSavedColumns();
    this.loadMasterDropdowns();
    this.fetchData();
    this.loadStorageUsage();
  }

  // ===== COLUMNS CUSTOMIZATION CONTROLS =====
  get activeOptionalColumnsCount(): number {
    return this.activeOptionalColumnKeys.length;
  }

  get filteredOptionalColumns(): { key: string; label: string; col: TableColumn }[] {
    const q = (this.columnsSearchQuery || '').trim().toLowerCase();
    if (!q) return this.optionalColumnsDef;
    return this.optionalColumnsDef.filter(o => 
      o.label.toLowerCase().includes(q) || 
      o.key.toLowerCase().includes(q)
    );
  }

  isOptionalColumnActive(key: string): boolean {
    return this.activeOptionalColumnKeys.includes(key);
  }

  toggleOptionalColumn(key: string) {
    if (this.activeOptionalColumnKeys.includes(key)) {
      this.activeOptionalColumnKeys = this.activeOptionalColumnKeys.filter(k => k !== key);
    } else {
      this.activeOptionalColumnKeys = [...this.activeOptionalColumnKeys, key];
    }
    this.saveAndApplyColumns();
  }

  selectAllOptionalColumns() {
    this.activeOptionalColumnKeys = this.optionalColumnsDef.map(o => o.key);
    this.saveAndApplyColumns();
  }

  resetColumnsToDefault() {
    this.activeOptionalColumnKeys = [];
    this.saveAndApplyColumns();
  }

  private saveAndApplyColumns() {
    try {
      localStorage.setItem('smartpos_product_visible_columns', JSON.stringify(this.activeOptionalColumnKeys));
    } catch (e) {
      console.warn('Could not save column preferences to localStorage', e);
    }
    this.buildActiveColumns();
  }

  loadSavedColumns() {
    try {
      const saved = localStorage.getItem('smartpos_product_visible_columns');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validKeys = this.optionalColumnsDef.map(o => o.key);
          this.activeOptionalColumnKeys = parsed.filter(k => validKeys.includes(k));
        }
      }
    } catch (e) {
      console.warn('Could not load saved columns from localStorage', e);
    }
    this.buildActiveColumns();
  }

  private buildActiveColumns() {
    const optionalActiveCols = this.optionalColumnsDef
      .filter(o => this.activeOptionalColumnKeys.includes(o.key))
      .map(o => o.col);
    
    this.columns = [...this.baseColumns, ...optionalActiveCols, this.statusColumn];
    this.safeDetectChanges();
  }

  toggleColumnsDropdown(event: Event) {
    event.stopPropagation();
    this.isColumnsDropdownOpen = !this.isColumnsDropdownOpen;
    if (this.isColumnsDropdownOpen) {
      this.isBranchDropdownOpen = false;
      this.isCategoryDropdownOpen = false;
      this.columnsSearchQuery = '';
    }
  }

  openImagePreview(imageUrl: string, productName: string, event?: Event) {
    if (event) event.stopPropagation();
    if (!imageUrl) return;
    this.previewImageUrl = imageUrl;
    this.previewImageProductName = productName;
    this.showImagePreviewModal = true;
    this.safeDetectChanges();
  }

  closeImagePreview() {
    this.showImagePreviewModal = false;
    this.previewImageUrl = '';
    this.previewImageProductName = '';
    this.safeDetectChanges();
  }

  private isDestroyed = false;
  private productDetailsSub?: Subscription;

  ngOnDestroy() {
    this.isDestroyed = true;
    this.fetchSubscription?.unsubscribe();
    this.productDetailsSub?.unsubscribe();
  }

  private safeDetectChanges(): void {
    if (!this.isDestroyed) {
      try {
        this.cdr.detectChanges();
      } catch (_) {
        this.cdr.markForCheck();
      }
    }
  }

  // ===== LOAD STORAGE QUOTA & USAGE =====
  loadStorageUsage(): void {
    this.productService.getStorageUsage().subscribe({
      next: (res: any) => {
        let resObj = res;
        if (typeof res === 'string') {
          try { resObj = JSON.parse(res); } catch (_) {}
        }
        if (resObj && (resObj.status || resObj.allocatedLimitMB !== undefined)) {
          this.storageUsage = resObj;
          this.safeDetectChanges();
        }
      },
      error: () => {}
    });
  }

  // ===== LOAD MASTER DROPDOWNS =====
  loadMasterDropdowns() {
    this.branchService.getBranches().subscribe({
      next: (res) => {
        this.branches = (res?.data || []).filter((b: any) => b.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading branches:', err)
    });

    this.categoryService.getCategories().subscribe({
      next: (res) => {
        this.categories = (res?.data || []).filter((c: any) => c.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading categories:', err)
    });

    this.uomService.getuom().subscribe({
      next: (res) => {
        this.uoms = (res?.data || []).filter((u: any) => u.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading UOMs:', err)
    });

    this.hsnGstService.getHsnList().subscribe({
      next: (res) => {
        this.hsns = (res?.data || []).filter((h: any) => h.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading HSNs:', err)
    });

    this.hsnGstService.getGstList().subscribe({
      next: (res) => {
        this.gsts = (res?.data || []).filter((g: any) => g.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading GSTs:', err)
    });

    this.variantService.getVariants().subscribe({
      next: (res) => {
        this.variantsMaster = (res?.data || []).filter((v: any) => v.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading variants:', err)
    });

    this.kitchenService.getKitchens().subscribe({
      next: (res) => {
        this.kitchens = (res?.data || []).filter((k: any) => k.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: (err) => console.error('Error loading kitchens:', err)
    });
  }

  // ===== SYNC NAME VALUES ON DROPDOWN SELECTION =====
  onCategoryChange() {
    const selected = this.categories.find(c => c.Category_Code === this.currentProduct.Category_Code);
    this.currentProduct.Category_Name = selected ? selected.Category_Name : '';
  }

  onUomChange() {
    const selected = this.uoms.find(u => u.UOM_Code === this.currentProduct.UOM_Code);
    this.currentProduct.UOM_Name = selected ? selected.UOM_Name : '';
  }

  onHsnChange() {
    const selected = this.hsns.find(h => h.Hsn_Code === this.currentProduct.HSN_Code);
    this.currentProduct.HSN_Name = selected ? selected.Hsn_Name : '';
  }

  onGstChange() {
    const selected = this.gsts.find(g => g.GST_Code === this.currentProduct.GST_Code);
    this.currentProduct.GST_Name = selected ? selected.GST_Name : '';
    if (this.currentProduct.GST_Code && this.currentProduct.GST_Code.trim() !== '') {
      this.currentProduct.Is_Taxable = 'Y';
    }
  }

  onVariantChange() {
    const selected = this.variantsMaster.find(v => v.Variant_Code === this.currentProduct.Variant_Code);
    this.currentProduct.Variant_Name = selected ? selected.Variant_Name : '';
  }

  onKitchenChange() {
    const selected = this.kitchens.find(k => k.Kitchen_Code === this.currentProduct.Kitchen_Code);
    this.currentProduct.Kitchen_Name = selected ? selected.Kitchen_Name : '';
  }

  onClassificationToggleChange() {
    if (!this.addClassificationDetails) {
      this.currentProduct.Category_Code = '';
      this.currentProduct.Category_Name = '';
      this.currentProduct.UOM_Code = '';
      this.currentProduct.UOM_Name = '';
      this.currentProduct.Variant_Code = '';
      this.currentProduct.Variant_Name = '';
      this.currentProduct.HSN_Code = '';
      this.currentProduct.HSN_Name = '';
      this.currentProduct.GST_Code = '';
      this.currentProduct.GST_Name = '';
      this.currentProduct.Kitchen_Code = '';
      this.currentProduct.Kitchen_Name = '';
    }
  }

  onProductNameInput() {
    if (this.isShortNameManuallyEdited) {
      return;
    }
    this.currentProduct.Short_Name = this.currentProduct.Product_Name || '';
  }

  onShortNameInput() {
    this.isShortNameManuallyEdited = true;
  }

  validateDisplayOrder(): boolean {
    /*
    const val = this.currentProduct.Display_Order;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.displayOrderErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || !Number.isInteger(num) || num < 0) {
      this.displayOrderErrorMessage = 'Display Order must be a whole number (0 or greater).';
      return false;
    }
    */
    this.displayOrderErrorMessage = '';
    return true;
  }

  validateCostPrice(): boolean {
    /*
    const val = this.currentProduct.Cost_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.costPriceErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || num < 0) {
      this.costPriceErrorMessage = 'Cost Price cannot be negative.';
      return false;
    }
    */
    this.costPriceErrorMessage = '';
    return true;
  }

  validateMrpPrice(): boolean {
    /*
    const val = this.currentProduct.MRP_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.mrpPriceErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || num < 0) {
      this.mrpPriceErrorMessage = 'MRP Price cannot be negative.';
      return false;
    }
    */
    this.mrpPriceErrorMessage = '';
    return true;
  }

  validateSellingPrice(): boolean {
    /*
    const val = this.currentProduct.Selling_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.sellingPriceErrorMessage = 'Selling Price is required.';
      return false;
    }
    const num = Number(val);
    if (isNaN(num) || num <= 0) {
      this.sellingPriceErrorMessage = 'Must be greater than 0.';
      return false;
    }
    */
    this.sellingPriceErrorMessage = '';
    if (!this.currentProduct.Takeaway_Price || Number(this.currentProduct.Takeaway_Price) === 0) {
      this.currentProduct.Takeaway_Price = this.currentProduct.Selling_Price;
    }
    return true;
  }

  onTakeawayExtraChargeChange() {
    this.updateTakeawayFromExtra();
  }

  updateTakeawayFromExtra() {
    const base = Number(this.currentProduct.Selling_Price) || 0;
    const extra = Number(this.takeawayExtraCharge) || 0;
    const total = base + extra;
    this.currentProduct.Takeaway_Price = total > 0 ? String(parseFloat(total.toFixed(2))) : (base > 0 ? String(base) : '');
    this.validateTakeawayPrice();
  }

  validateTakeawayPrice(): boolean {
    /*
    const val = this.currentProduct.Takeaway_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.takeawayPriceErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || num < 0) {
      this.takeawayPriceErrorMessage = 'Cannot be negative.';
      return false;
    }
    */
    this.takeawayPriceErrorMessage = '';
    return true;
  }

  validateZomatoPrice(): boolean {
    /*
    const val = this.currentProduct.Zomato_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.zomatoPriceErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || num < 0) {
      this.zomatoPriceErrorMessage = 'Cannot be negative.';
      return false;
    }
    */
    this.zomatoPriceErrorMessage = '';
    return true;
  }

  validateSwiggyPrice(): boolean {
    /*
    const val = this.currentProduct.Swiggy_Price;
    if (val === undefined || val === null || String(val).trim() === '') {
      this.swiggyPriceErrorMessage = '';
      return true;
    }
    const num = Number(val);
    if (isNaN(num) || num < 0) {
      this.swiggyPriceErrorMessage = 'Cannot be negative.';
      return false;
    }
    */
    this.swiggyPriceErrorMessage = '';
    return true;
  }

  // ===== FETCH PRODUCTS =====
  fetchData() {
    this.fetchProducts();
  }

  fetchProducts(silent: boolean = false) {
    if (!silent) {
      this.loading = true;
    }
    this.safeDetectChanges();

    this.fetchSubscription?.unsubscribe();
    this.fetchSubscription = this.productService.getProducts(this.selectedBranchFilter || undefined)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          const list: ProductRow[] = res?.data || [];
          // Deduplicate by Product_Code to prevent duplicate rows
          const uniqueMap = new Map<string, ProductRow>();
          for (const item of list) {
            const key = item.Product_Code || String(item.Product_Id || Math.random());
            if (!uniqueMap.has(key)) {
              uniqueMap.set(key, item);
            }
          }
          this.allProductsList = Array.from(uniqueMap.values())
            .sort((a: ProductRow, b: ProductRow) => (b.Product_Code || '').localeCompare(a.Product_Code || ''));
          this.applyCategoryFilter();
        },
        error: (err) => {
          console.error('Fetch Products Error:', err);
          this.toastService.error('Product', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== CATEGORY & BRANCH FILTERING =====
  applyCategoryFilter() {
    let filtered = [...this.allProductsList];
    if (this.selectedCategoryFilter) {
      filtered = filtered.filter(p => p.Category_Code === this.selectedCategoryFilter);
    }
    if (this.selectedBranchFilter) {
      filtered = filtered.filter(p => {
        if (!p.Mapped_Branches || p.Mapped_Branches === 'ALL') return true;
        const branches = p.Mapped_Branches.split(',').map(b => b.trim());
        return branches.includes(this.selectedBranchFilter);
      });
    }
    if (this.statusFilter === 'active') {
      filtered = filtered.filter(p => this.isActive(p));
    } else if (this.statusFilter === 'deactive') {
      filtered = filtered.filter(p => !this.isActive(p));
    }
    if (this.searchQuery && this.searchQuery.trim()) {
      const q = this.searchQuery.trim().toLowerCase();
      filtered = filtered.filter(p =>
        (p.Product_Name && p.Product_Name.toLowerCase().includes(q)) ||
        (p.Product_Code && p.Product_Code.toLowerCase().includes(q)) ||
        (p.Barcode && p.Barcode.toLowerCase().includes(q)) ||
        (p.Short_Name && p.Short_Name.toLowerCase().includes(q))
      );
    }
    this.products = filtered.map((p: ProductRow, index: number) => ({
      ...p,
      sno: index + 1
    }));
    this.safeDetectChanges();
  }

  onBranchFilterChange() {
    this.fetchProducts();
  }

  getCategoryProductCount(categoryCode: string): number {
    if (!categoryCode) return this.allProductsList.length;
    return this.allProductsList.filter(p => p.Category_Code === categoryCode).length;
  }

  getBranchProductCount(branchCode: string): number {
    if (!branchCode) return this.allProductsList.length;
    return this.allProductsList.filter(p => {
      if (!p.Mapped_Branches || p.Mapped_Branches === 'ALL') return true;
      return p.Mapped_Branches.split(',').map(b => b.trim()).includes(branchCode);
    }).length;
  }

  // ===== BRANCH SELECTION HELPERS =====
  toggleAllBranches(isAll: boolean) {
    this.isAllBranchesSelected = isAll;
    if (isAll) {
      this.selectedBranchCodes = [];
    } else if (this.selectedBranchCodes.length === 0 && this.branches.length > 0) {
      // Default to first branch when switching to specific
      this.selectedBranchCodes = [this.branches[0].Branch_Code];
    }
    this.safeDetectChanges();
  }

  toggleBranchSelection(branchCode: string) {
    const idx = this.selectedBranchCodes.indexOf(branchCode);
    if (idx > -1) {
      this.selectedBranchCodes.splice(idx, 1);
    } else {
      this.selectedBranchCodes.push(branchCode);
    }
    this.safeDetectChanges();
  }

  isBranchChecked(branchCode: string): boolean {
    return this.selectedBranchCodes.includes(branchCode);
  }

  // ===== CREATE / UPDATE ACTIONS =====
  saveProduct(form?: any) {
    /*
    // --- Frontend Validations Commented Out ---
    if (!this.currentProduct.Product_Name?.trim()) {
      this.toastService.error('Product', 'Product name is required.');
      return;
    }

    if (!this.currentProduct.Short_Name?.trim()) {
      this.currentProduct.Short_Name = this.currentProduct.Product_Name.trim();
    }

    if (this.addClassificationDetails) {
      if (!this.currentProduct.Category_Code) {
        this.toastService.error('Product', 'Category is required.');
        return;
      }
      if (!this.currentProduct.UOM_Code) {
        this.toastService.error('Product', 'UOM is required.');
        return;
      }
    }

    // Validate pricing fields
    const costValid = this.validateCostPrice();
    const mrpValid = this.validateMrpPrice();
    const sellingValid = this.validateSellingPrice();
    const takeawayValid = this.validateTakeawayPrice();
    const zomatoValid = this.validateZomatoPrice();
    const swiggyValid = this.validateSwiggyPrice();
    if (!costValid || !mrpValid) {
      this.toastService.error('Product', 'Cost/MRP Pricing cannot be negative.');
      return;
    }
    if (!sellingValid) {
      this.toastService.error('Product', 'Selling Price is required and must be greater than 0.');
      return;
    }
    if (!takeawayValid || !zomatoValid || !swiggyValid) {
      this.toastService.error('Product', 'Takeaway, Zomato or Swiggy price cannot be negative.');
      return;
    }

    if (!this.validateDisplayOrder()) {
      this.toastService.error('Product', 'Please correct the Display Order validation error.');
      return;
    }

    if (!this.isAllBranchesSelected && this.selectedBranchCodes.length === 0) {
      this.toastService.error('Product', 'Please select at least one branch or choose "All Branches".');
      return;
    }
    */

    if (!this.currentProduct.Short_Name?.trim() && this.currentProduct.Product_Name?.trim()) {
      this.currentProduct.Short_Name = this.currentProduct.Product_Name.trim();
    }

    this.saving = true;
    const now = new Date().toISOString();

    const sellingPrice = Number(this.currentProduct.Selling_Price) || 0;
    const branchCodesString = this.isAllBranchesSelected ? 'ALL' : this.selectedBranchCodes.join(',');
    const isTaxable = (this.currentProduct.GST_Code && this.currentProduct.GST_Code.trim() !== '') ? 'Y' : (this.currentProduct.Is_Taxable || 'N');

    const payload = {
      ...this.currentProduct,
      Is_Taxable: isTaxable,
      MRP_Price: Number(this.currentProduct.MRP_Price) || 0,
      Cost_Price: Number(this.currentProduct.Cost_Price) || 0,
      Selling_Price: sellingPrice,
      Takeaway_Price: Number(this.currentProduct.Takeaway_Price) || sellingPrice,
      Zomato_Price: Number(this.currentProduct.Zomato_Price) || sellingPrice,
      Swiggy_Price: Number(this.currentProduct.Swiggy_Price) || sellingPrice,
      Display_Order: Number(this.currentProduct.Display_Order) || 0,
      Is_Open_Price: this.currentProduct.Is_Open_Price || 'N',
      Branch_Codes: branchCodesString,

      Category_Code: this.currentProduct.Category_Code || null,
      Category_Name: this.currentProduct.Category_Name || null,
      UOM_Code: this.currentProduct.UOM_Code || null,
      UOM_Name: this.currentProduct.UOM_Name || null,
      Variant_Code: this.currentProduct.Variant_Code || null,
      Variant_Name: this.currentProduct.Variant_Name || null,
      HSN_Code: this.currentProduct.HSN_Code || null,
      HSN_Name: this.currentProduct.HSN_Name || null,
      GST_Code: this.currentProduct.GST_Code || null,
      GST_Name: this.currentProduct.GST_Name || null,
      Kitchen_Code: this.currentProduct.Kitchen_Code || null,
      Kitchen_Name: this.currentProduct.Kitchen_Name || null,
    };

    if (this.isEditMode) {
      const codeToUpdate = (payload.Product_Code || this.currentProduct.Product_Code || (this.currentProduct as any).Product_Code || '').trim();
      const updatedPayload = {
        ...payload,
        Product_Code: codeToUpdate,
        Updated_By: 'admin',
        Updated_On: now
      };

      this.productService.updateProduct(codeToUpdate, updatedPayload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            let resObj = res;
            if (typeof res === 'string') {
              try { resObj = JSON.parse(res); } catch (_) {}
            }
            if (resObj && (resObj.status === false || resObj.Status === false)) {
              this.toastService.error('Product', resObj.message || resObj.Message || 'Failed to update product.');
              this.fetchData();
              return;
            }
            this.toastService.success('Product', resObj?.message || resObj?.Message || 'Updated successfully.');
            this.closeModal();
            this.fetchData();
          },
          error: (err: any) => {
            console.error('Update Product Error:', err);
            let errorMsg = 'Failed to update product.';
            if (err?.error) {
              if (typeof err.error === 'string') {
                try {
                  const parsed = JSON.parse(err.error);
                  errorMsg = parsed.message || parsed.Message || err.error;
                } catch (_) {
                  errorMsg = err.error;
                }
              } else if (err.error.message || err.error.Message) {
                errorMsg = err.error.message || err.error.Message;
              }
            } else if (err?.message) {
              errorMsg = err.message;
            }
            this.toastService.error('Product', errorMsg);
            this.fetchData();
          }
        });
    } else {
      const newPayload = {
        ...payload,
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      this.productService.createProduct(newPayload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            let resObj = res;
            if (typeof res === 'string') {
              try { resObj = JSON.parse(res); } catch (_) {}
            }
            if (resObj && (resObj.status === false || resObj.Status === false)) {
              this.toastService.error('Product', resObj.message || resObj.Message || 'Failed to create product.');
              this.fetchData();
              return;
            }
            this.toastService.success('Product', resObj?.message || resObj?.Message || 'Created successfully.');
            // Add flow: reset form and stay open
            if (form) {
              form.resetForm({
                Is_Taxable: 'N',
                Tax_Inclusive: 'N',
                Is_Stock_Item: 'N',
                Is_Available: 'N',
                Is_Active: 'A'
              });
            }
            this.currentProduct = {
              Is_Taxable: 'N',
              Tax_Inclusive: 'N',
              Is_Stock_Item: 'N',
              Is_Available: 'N',
      Is_Active: 'A',
      Is_Open_Price: 'N',
              Product_Name: '',
              Short_Name: '',
              Product_Description: '',
              Barcode: '',
              Category_Code: '',
              UOM_Code: '',
              HSN_Code: '',
              GST_Code: '',
              Variant_Code: '',
              Kitchen_Code: '',
              Display_Order: '',
              MRP_Price: '',
              Cost_Price: '',
              Selling_Price: '',
              Image_Url: null
            };
            this.imagePreviewUrl = null;
            this.imageUploading = false;
            this.imageCompressing = false;
            this.imageErrorMessage = '';
            this.isAllBranchesSelected = true;
            this.selectedBranchCodes = [];
            this.addClassificationDetails = false;
            this.isShortNameManuallyEdited = false;
            this.displayOrderErrorMessage = '';
            this.costPriceErrorMessage = '';
            this.mrpPriceErrorMessage = '';
            this.sellingPriceErrorMessage = '';
            this.fetchData();
          },
          error: (err: any) => {
            console.error('Create Product Error:', err);
            let errorMsg = 'Failed to create product.';
            if (err?.error) {
              if (typeof err.error === 'string') {
                try {
                  const parsed = JSON.parse(err.error);
                  errorMsg = parsed.message || parsed.Message || err.error;
                } catch (_) {
                  errorMsg = err.error;
                }
              } else if (err.error.message || err.error.Message) {
                errorMsg = err.error.message || err.error.Message;
              }
            } else if (err?.message) {
              errorMsg = err.message;
            }
            this.toastService.error('Product', errorMsg);
            this.fetchData();
          }
        });
    }
  }

  // ===== DELETE ACTION =====
  confirmDelete() {
    if (!this.productToDelete?.Product_Code) return;
    this.deleting = true;

    const targetCode = this.productToDelete.Product_Code;
    this.products = this.products.filter(p => p.Product_Code !== targetCode);
    this.safeDetectChanges();

    this.productService.deleteProduct(targetCode)
      .pipe(
        finalize(() => {
          this.deleting = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchData();
        },
        error: (err) => {
          console.error('Delete Product Error:', err);
          this.toastService.error('Product', 'Failed to delete product.');
          this.fetchData();
        }
      });
  }

  // ===== MODAL CONTROLS =====
  openAddModal() {
    this.isEditMode = false;
    this.currentProduct = {
      Is_Taxable: 'N',
      Tax_Inclusive: 'N',
      Is_Stock_Item: 'N',
      Is_Available: 'N',
      Is_Active: 'A',
      Product_Name: '',
      Short_Name: '',
      Product_Description: '',
      Barcode: '',
      Category_Code: '',
      UOM_Code: '',
      HSN_Code: '',
      GST_Code: '',
      Variant_Code: '',
      Kitchen_Code: '',
      Display_Order: '',
      MRP_Price: '',
      Cost_Price: '',
      Selling_Price: '',
      Takeaway_Price: '',
      Zomato_Price: '',
      Swiggy_Price: '',
      Image_Url: null
    };
    this.isAllBranchesSelected = true;
    this.selectedBranchCodes = [];
    this.takeawayExtraCharge = 0;
    this.addClassificationDetails = false;
    this.isShortNameManuallyEdited = false;
    this.displayOrderErrorMessage = '';
    this.costPriceErrorMessage = '';
    this.mrpPriceErrorMessage = '';
    this.sellingPriceErrorMessage = '';
    this.takeawayPriceErrorMessage = '';
    this.zomatoPriceErrorMessage = '';
    this.swiggyPriceErrorMessage = '';

    // Reset image state
    this.imageUploading = false;
    this.imageCompressing = false;
    this.imagePreviewUrl = null;
    this.imageErrorMessage = '';

    this.showModal = true;
    this.loadStorageUsage();
    this.safeDetectChanges();
  }

  openEditModal(product: any) {
    this.isEditMode = true;
    this.currentProduct = { ...product };
    this.loadStorageUsage();

    // Reset image state & set existing image preview (with case-insensitive resolution)
    this.imageUploading = false;
    this.imageCompressing = false;
    this.imageErrorMessage = '';
    const resolvedImg = product.Image_Url || product.image_Url || product.imageUrl || product.Image_URL || product.image_url;
    this.currentProduct.Image_Url = resolvedImg || null;
    this.imagePreviewUrl = resolvedImg || null;

    // Normalize Product_Code directly on this.currentProduct
    const pCode = product.Product_Code || product.product_Code || product.productCode || product.product_code || product.Code || product.code;
    if (pCode) {
      this.currentProduct.Product_Code = pCode;
    }

    // Automatic resilience: If product row in memory does not have Image_Url, query fresh details by code
    if (!resolvedImg && pCode) {
      this.productService.getProductByCode(pCode).subscribe({
        next: (res: any) => {
          let item = res?.data;
          if (Array.isArray(item) && item.length > 0) item = item[0];
          const freshImg = item?.Image_Url || item?.image_Url || item?.imageUrl || item?.Image_URL || item?.image_url;
          if (freshImg) {
            this.currentProduct.Image_Url = freshImg;
            this.imagePreviewUrl = freshImg;
            product.Image_Url = freshImg;
            this.safeDetectChanges();
          }
        }
      });
    }

    // Parse branch mapping
    const mapped = (product.Mapped_Branches || '').trim();
    if (!mapped || mapped === 'ALL') {
      this.isAllBranchesSelected = true;
      this.selectedBranchCodes = [];
    } else {
      this.isAllBranchesSelected = false;
      this.selectedBranchCodes = mapped.split(',').map((b: string) => b.trim()).filter((b: string) => b.length > 0);
    }

    // Calculate Parcel Extra charge difference
    const base = Number(product.Selling_Price) || 0;
    const take = Number(product.Takeaway_Price) || base;
    const diff = Math.max(0, parseFloat((take - base).toFixed(2)));
    this.takeawayExtraCharge = diff;
    this.currentProduct.Takeaway_Price = String(take);
    
    // Auto-toggle ON if any classification fields contain values
    if (this.currentProduct.Category_Code || this.currentProduct.UOM_Code || this.currentProduct.Variant_Code ||
        this.currentProduct.HSN_Code || this.currentProduct.GST_Code || this.currentProduct.Kitchen_Code) {
      this.addClassificationDetails = true;
    } else {
      this.addClassificationDetails = false;
    }

    if (this.currentProduct.GST_Code && this.currentProduct.GST_Code.trim() !== '') {
      this.currentProduct.Is_Taxable = 'Y';
    }

    this.isShortNameManuallyEdited = true;
    this.displayOrderErrorMessage = '';
    this.costPriceErrorMessage = '';
    this.mrpPriceErrorMessage = '';
    this.sellingPriceErrorMessage = '';
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.productDetailsSub?.unsubscribe();
    this.currentProduct = {};
    this.isAllBranchesSelected = true;
    this.selectedBranchCodes = [];
    this.addClassificationDetails = false;
    this.isShortNameManuallyEdited = false;
    this.displayOrderErrorMessage = '';
    this.costPriceErrorMessage = '';
    this.mrpPriceErrorMessage = '';
    this.sellingPriceErrorMessage = '';
    this.takeawayPriceErrorMessage = '';
    this.zomatoPriceErrorMessage = '';
    this.swiggyPriceErrorMessage = '';

    // Reset image states
    this.imageUploading = false;
    this.imageCompressing = false;
    this.imagePreviewUrl = null;
    this.imageErrorMessage = '';

    this.safeDetectChanges();
  }

  openDeleteModal(product: any) {
    if (!product) return;
    const pCode = product.Product_Code || product.product_Code || product.productCode || product.product_code || product.Code || product.code;
    this.productToDelete = {
      ...product,
      Product_Code: pCode
    };
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.productToDelete = null;
    this.safeDetectChanges();
  }

  // ===== TOGGLE STATE HANDLERS =====
  toggleTaxable(event: any) {
    this.currentProduct.Is_Taxable = event.target.checked ? 'Y' : 'N';
  }

  toggleTaxInclusive(event: any) {
    this.currentProduct.Tax_Inclusive = event.target.checked ? 'Y' : 'N';
  }

  toggleStockItem(event: any) {
    this.currentProduct.Is_Stock_Item = event.target.checked ? 'Y' : 'N';
  }

  toggleAvailable(event: any) {
    this.currentProduct.Is_Available = event.target.checked ? 'Y' : 'N';
  }

  toggleActiveState(event: any) {
    this.currentProduct.Is_Active = event.target.checked ? 'A' : 'D';
  }

  toggleOpenPrice(event: any) {
    this.currentProduct.Is_Open_Price = event.target.checked ? 'Y' : 'N';
  }


  // =========================================================
  // CLOUDFLARE R2 PRODUCT IMAGE UPLOAD, COMPRESS & CAMERA LOGIC
  // =========================================================

  /**
   * Helper to resolve active branch code for image naming
   */
  getActiveBranchCode(): string {
    if (this.selectedBranchFilter) return this.selectedBranchFilter;
    if (!this.isAllBranchesSelected && this.selectedBranchCodes.length > 0) return this.selectedBranchCodes[0];
    try {
      const direct = localStorage.getItem('Branch_Code') || localStorage.getItem('POS_Branch_Code');
      if (direct) return direct;
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const parsed = JSON.parse(login);
        if (parsed?.Branch_Code) return parsed.Branch_Code;
      }
    } catch (_) {}
    return 'B00001';
  }

  /**
   * Triggers the hidden standard file input
   */
  triggerFileInput(fileInput: HTMLInputElement): void {
    if (this.imageUploading || this.imageCompressing) return;
    fileInput.click();
  }

  /**
   * Triggers the hidden camera capture file input (environment camera)
   */
  triggerCameraInput(cameraInput: HTMLInputElement): void {
    if (this.imageUploading || this.imageCompressing) return;
    cameraInput.click();
  }

  /**
   * Handles file selection from either file picker or camera capture
   */
  onFileSelected(event: any): void {
    const file = event.target?.files?.[0];
    if (!file) return;

    this.imageErrorMessage = '';

    // 0. Storage Quota Pre-check: Block immediately if storage limit is already reached
    if (this.storageUsage?.isLimitReached) {
      this.imageErrorMessage = 'Storage limit reached. Please contact administrator to upgrade your storage.';
      this.toastService.error('Storage Limit Exceeded', this.imageErrorMessage);
      event.target.value = '';
      this.safeDetectChanges();
      return;
    }

    // 1. Strict validation: Max 20 MB (Handles 48MP/50MP iPhone/Android RAW photos smoothly)
    const maxBytes = 20 * 1024 * 1024; // 20 Megabytes
    if (file.size > maxBytes) {
      const actualSizeMB = (file.size / (1024 * 1024)).toFixed(1);
      this.imageErrorMessage = `File size is ${actualSizeMB} MB. Maximum allowed limit is 20 MB.`;
      this.toastService.error('Image Upload', this.imageErrorMessage);
      event.target.value = '';
      this.safeDetectChanges();
      return;
    }

    // 2. Strict validation: Allowed file types
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/jpg', 'image/heic', 'image/heif'];
    if (!allowedTypes.includes(file.type.toLowerCase()) && file.type !== '') {
      this.imageErrorMessage = 'Invalid file format. Only JPG, PNG, and WEBP images are supported.';
      this.toastService.error('Image Upload', this.imageErrorMessage);
      event.target.value = '';
      this.safeDetectChanges();
      return;
    }

    // 3. Fast Canvas Compression (<100ms) down to ~150-250 KB
    this.imageCompressing = true;
    this.safeDetectChanges();

    this.compressImage(file, 900, 0.82)
      .then(({ blob, dataUrl }) => {
        this.imageCompressing = false;
        // Instant visual feedback for user
        this.imagePreviewUrl = dataUrl;
        this.safeDetectChanges();

        // 4. Upload to Cloudflare R2
        this.uploadCompressedImage(blob, file.name);
      })
      .catch((err) => {
        this.imageCompressing = false;
        console.warn('Canvas compression skipped/failed, uploading original:', err);
        this.uploadCompressedImage(file, file.name);
      })
      .finally(() => {
        event.target.value = '';
      });
  }

  /**
   * High performance HTML5 Canvas compressor with createImageBitmap GPU acceleration.
   * Scales image to max 900px maintaining aspect ratio with 0.82 JPEG quality (<100ms).
   */
  private async compressImage(file: File, maxDimension: number = 900, quality: number = 0.82): Promise<{ blob: Blob, dataUrl: string }> {
    // 1. Try modern createImageBitmap for background GPU decoding (Zero UI freezing even for 50MP)
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        let width = bitmap.width;
        let height = bitmap.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(bitmap, 0, 0, width, height);

          return new Promise((resolve, reject) => {
            canvas.toBlob(
              (blob) => {
                bitmap.close();
                if (!blob) return reject(new Error('Canvas blob conversion failed.'));
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve({ blob, dataUrl });
              },
              'image/jpeg',
              quality
            );
          });
        }
      } catch (_) {
        // Fallback to standard Image loading if createImageBitmap encounters format quirks
      }
    }

    // 2. Standard HTMLImageElement fallback
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.onload = (e: any) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Failed to parse image data.'));
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            return reject(new Error('Canvas 2D context unavailable.'));
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                return reject(new Error('Image blob conversion failed.'));
              }
              const dataUrl = canvas.toDataURL('image/jpeg', quality);
              resolve({ blob, dataUrl });
            },
            'image/jpeg',
            quality
          );
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Sends the compressed image Blob to the backend Cloudflare R2 upload endpoint
   * (Branch code excluded from filename as per requirement)
   */
  private uploadCompressedImage(blob: Blob, originalName: string): void {
    this.imageErrorMessage = '';

    // Frontend Storage Limit Validation: Block upload immediately before sending any HTTP bytes
    if (this.storageUsage && this.storageUsage.allocatedLimitMB) {
      const blobMB = blob.size / (1024.0 * 1024.0);
      const usedMB = this.storageUsage.usedSizeMB || 0;
      const limitMB = this.storageUsage.allocatedLimitMB;
      const remainingMB = this.storageUsage.remainingMB !== undefined ? this.storageUsage.remainingMB : Math.max(0, limitMB - usedMB);

      if (this.storageUsage.isLimitReached || (usedMB + blobMB) > limitMB) {
        this.imageErrorMessage = 'Storage limit reached. Please contact administrator to upgrade your storage.';
        this.toastService.error('Storage Limit Exceeded', this.imageErrorMessage);
        this.safeDetectChanges();
        return;
      }
    }

    this.imageUploading = true;
    this.safeDetectChanges();

    const oldImageUrl = this.currentProduct.Image_Url || (this.currentProduct as any).image_Url || (this.currentProduct as any).imageUrl;

    // ⚡ Case-Insensitive Product Code Resolution (Guarantees existing product code is NEVER lost)
    const p = this.currentProduct as any;
    const resolvedProductCode = p.Product_Code || p.product_Code || p.productCode || p.product_code || p.Code || p.code ||
      (p.Barcode ? String(p.Barcode).trim() : null) ||
      ('PROD_' + Date.now().toString().slice(-6));

    const productCode = String(resolvedProductCode).trim();

    const cleanBaseName = originalName.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9]/g, "_");
    const fileToUpload = new File([blob], `${cleanBaseName}.jpg`, { type: 'image/jpeg' });

    // Exclude branchCode so URL format is: products/KrishnaSweets_{ProductCode}_{timestamp}.jpg
    // Also pass oldImageUrl so backend can verify atomic cleanup only on success
    this.productService.uploadProductImage(fileToUpload, productCode, oldImageUrl || undefined)
      .pipe(
        finalize(() => {
          this.imageUploading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          let resObj = res;
          if (typeof res === 'string') {
            try { resObj = JSON.parse(res); } catch (_) {}
          }

          if (resObj && resObj.status && resObj.url) {
            this.currentProduct.Image_Url = resObj.url;
            this.imagePreviewUrl = resObj.url;

            // Immediately update the product row in memory so closing and reopening always has the image!
            const currentPCode = this.currentProduct.Product_Code;
            if (currentPCode) {
              const item = this.allProductsList.find((p: any) => p.Product_Code === currentPCode);
              if (item) {
                item.Image_Url = resObj.url;
              }
            }

            this.toastService.success('Image Upload', 'Image uploaded successfully!');
            // Refresh storage metrics after successful upload
            this.loadStorageUsage();
          } else {
            const msg = resObj?.message || 'Failed to upload image.';
            this.imageErrorMessage = msg;
            this.toastService.error('Image Upload', msg);
            if (resObj?.errorCode === 'STORAGE_LIMIT_EXCEEDED') {
              this.loadStorageUsage();
            }
          }
          this.safeDetectChanges();
        },
        error: (err: any) => {
          console.error('Image Upload API Error:', err);
          const msg = err?.error?.message || err?.message || 'Failed to upload image to Cloudflare R2.';
          this.imageErrorMessage = msg;
          this.toastService.error('Image Upload', msg);
          this.safeDetectChanges();
        }
      });
  }

  /**
   * Handles remote image CDN load failure with smart backend proxy fallback and error guard
   */
  onImageLoadError(event: any): void {
    const target = event?.target as HTMLImageElement;
    if (!target) return;

    // Try fallback once to backend proxy if direct CDN failed and not already tried
    if (this.currentProduct?.Image_Url && target.src && target.src.includes('r2.dev') && !target.src.includes('/api/product/ViewImage')) {
      console.warn('Direct CDN load failed, falling back to backend stream proxy:', target.src);
      target.src = `${environment.apiBaseUrl}/api/product/ViewImage?url=${encodeURIComponent(this.currentProduct.Image_Url)}`;
      return;
    }

    // If still fails, hide image and show clean warning
    console.warn('Image failed to load:', target.src);
    this.imageErrorMessage = 'Failed to load image preview.';
    this.safeDetectChanges();
  }

  /**
   * Removes or deletes the product image
   */
  removeProductImage(): void {
    const existingUrl = this.currentProduct.Image_Url;
    const pCode = this.currentProduct.Product_Code;

    // In Edit mode with saved image on R2: Call delete API to sync DB and R2 bucket
    if (this.isEditMode && pCode && existingUrl && existingUrl.startsWith('http')) {
      this.imageUploading = true;
      this.safeDetectChanges();

      this.productService.deleteProductImage(pCode, existingUrl)
        .pipe(
          finalize(() => {
            this.imageUploading = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            let resObj = res;
            if (typeof res === 'string') {
              try { resObj = JSON.parse(res); } catch (_) {}
            }
            if (resObj && resObj.status === false) {
              this.toastService.error('Delete Image', resObj.message || 'Failed to delete image.');
              return;
            }
            this.currentProduct.Image_Url = null;
            this.imagePreviewUrl = null;
            this.imageErrorMessage = '';
            if (pCode) {
              const matched = this.allProductsList.find((p: any) => p.Product_Code === pCode);
              if (matched) matched.Image_Url = null;
            }
            this.toastService.success('Delete Image', 'Image deleted successfully.');
            this.safeDetectChanges();
          },
          error: (err: any) => {
            console.error('Delete Image Error:', err);
            this.toastService.error('Delete Image', 'Failed to delete image.');
            this.safeDetectChanges();
          }
        });
    } else {
      // In Add mode or unsaved file: Clear local preview and state immediately
      this.currentProduct.Image_Url = null;
      this.imagePreviewUrl = null;
      this.imageErrorMessage = '';
      this.toastService.show('success', 'Image removed.');
      this.safeDetectChanges();
    }
  }
}
