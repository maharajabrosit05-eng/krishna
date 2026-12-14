import { Component, OnInit, AfterViewInit, ChangeDetectorRef, ElementRef, ViewChild, HostListener, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../shared/services/toast.service';
import { PurchaseService } from './purchase.service';
import { SupplierService } from '../supplier/supplier.service';
import {
  ProductInwardItemInput,
  ProductInwardMainModel,
  ProductStockSummaryModel
} from './models/purchase.model';
import { SupplierModel } from '../supplier/models/supplier.model';
import { KgWeightModalComponent, isItemKgUom } from '../../../shared/components/kg-weight-modal/kg-weight-modal.component';

@Component({
  selector: 'app-purchase',
  standalone: true,
  imports: [CommonModule, FormsModule, KgWeightModalComponent],
  templateUrl: './purchase.component.html',
  styleUrls: ['./purchase.component.scss']
})
export class PurchaseComponent implements OnInit, AfterViewInit {
  activeTab: 'stock' | 'entry' | 'history' = 'entry';

  // Branch & Session
  branchCode = 'B00001';

  // Live Inventory Balance (Tab 1)
  stockSummaryList: ProductStockSummaryModel[] = [];
  loadingStock = false;
  stockSearchText = '';
  selectedCategoryFilter = 'ALL';
  lowStockOnly = false;
  categoryList: { Category_Code: string; Category_Name: string }[] = [];

  // Purchase Inward Entry (Tab 2)
  batchHeader = {
    Inward_No: 'REF/1...',
    Branch_Code: 'B00001',
    Supplier_Code: '',
    Supplier_Name: '',
    Invoice_No: '',
    Invoice_Date: '',
    Inward_Type: 'PURCHASE', // 'PURCHASE' or 'OPENING'
    Remarks: '',
    Created_By: 'Admin'
  };

  suppliers: SupplierModel[] = [];
  products: any[] = [];
  filteredProducts: any[] = [];
  loadingProducts = false;
  saving = false;

  // Searchable Supplier Dropdown
  supplierSearchText = '';
  showSupplierDropdown = false;
  highlightedSupplierIndex = 0;
  @ViewChild('supplierTrigger') supplierTrigger?: ElementRef<HTMLElement>;
  @ViewChild('supplierSearchInput') supplierSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('supplierComboboxContainer') supplierComboboxContainer?: ElementRef<HTMLElement>;

  // ── KG / Grams Quantity Modal ──────────────────────────────────────────
  showKgWeightModal: boolean = false;
  private suppressQtyModalOnFocus: boolean = false;
  kgModalProduct: any = null;
  kgModalInitialQty: number = 0;

  // Active Item Keyboard Fast-Entry Line
  activeItem: ProductInwardItemInput = this.getEmptyItemRow();
  inwardItems: ProductInwardItemInput[] = [];

  barcodeSearchText = '';
  productSearchText = '';
  showProductDropdown = false;
  highlightedProductIndex = 0;
  matchingProducts: any[] = [];

  showBarcodeDropdown = false;
  highlightedBarcodeIndex = 0;
  matchingBarcodeProducts: any[] = [];

  @ViewChild('barcodeInput') barcodeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('productSearchInput') productSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('qtyInput') qtyInput?: ElementRef<HTMLInputElement>;
  @ViewChild('costInput') costInput?: ElementRef<HTMLInputElement>;

  // Inward History Logs (Tab 3)
  inwardList: ProductInwardMainModel[] = [];
  loadingHistory = false;
  historyFromDate = '';
  historyToDate = '';
  historySupplierFilter = 'ALL';

  // History Detail Modal
  showDetailModal = false;
  loadingDetailItems = false;
  selectedInwardDetail?: any;
  selectedInwardItems: any[] = [];

  constructor(
    private purchaseService: PurchaseService,
    private supplierService: SupplierService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    const session = JSON.parse(localStorage.getItem('Login_Details') || sessionStorage.getItem('Login_Details') || '{}');
    this.branchCode = session.Branch_Code || sessionStorage.getItem('Branch_Code') || localStorage.getItem('Branch_Code') || 'B00001';
    this.batchHeader.Branch_Code = this.branchCode;
    this.batchHeader.Created_By = session.Login_Id || session.username || 'Admin';

    this.initDates();
    this.loadSuppliers();
    this.loadProductCatalog();
    this.loadStockSummary();
    this.loadInwardHistory(true);
    this.loadNextInwardRef();
  }

  ngAfterViewInit(): void {
    if (this.activeTab === 'entry') {
      this.focusSupplierTrigger();
    }
  }

  focusSupplierTrigger(): void {
    setTimeout(() => {
      if (this.batchHeader.Inward_Type !== 'OPENING' && this.supplierTrigger?.nativeElement) {
        this.supplierTrigger.nativeElement.focus();
      } else {
        this.productSearchInput?.nativeElement.focus();
      }
    }, 120);
  }

  loadNextInwardRef(): void {
    this.purchaseService.getNextInwardRef(this.branchCode).subscribe({
      next: (res: any) => {
        const nextNo = this.getVal(res?.data, 'Next_Inward_No') || this.getVal(res, 'Next_Inward_No');
        if (nextNo) {
          this.batchHeader.Inward_No = nextNo;
          this.cdr.detectChanges();
        }
      },
      error: (err) => {
        console.warn('Could not fetch next inward reference from DB:', err);
      }
    });
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalShortcuts(event: KeyboardEvent): void {
    if (this.showKgWeightModal) {
      return;
    }
    if (event.key === 'F2') {
      event.preventDefault();
      if (this.activeTab === 'entry' && this.inwardItems.length > 0 && !this.saving) {
        this.saveInwardBatch();
      }
    }
  }

  private initDates(): void {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;

    this.batchHeader.Invoice_Date = todayStr;
    this.historyFromDate = todayStr;
    this.historyToDate = todayStr;
  }

  switchTab(tab: 'stock' | 'entry' | 'history'): void {
    this.activeTab = tab;
    if (tab === 'stock') {
      this.loadStockSummary();
    } else if (tab === 'history') {
      this.loadInwardHistory();
    } else if (tab === 'entry') {
      this.loadNextInwardRef();
      this.focusSupplierTrigger();
    }
    this.cdr.detectChanges();
  }

  // Case-Insensitive property resolver
  getVal(obj: any, key: string, defaultValue: any = ''): any {
    if (!obj) return defaultValue;
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
    const targetKey = key.toLowerCase().replace(/_/g, '');
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase().replace(/_/g, '') === targetKey) {
        return obj[k] !== undefined && obj[k] !== null ? obj[k] : defaultValue;
      }
    }
    return defaultValue;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.showSupplierDropdown && this.supplierComboboxContainer) {
      const clickedInside = this.supplierComboboxContainer.nativeElement.contains(event.target as Node);
      if (!clickedInside) {
        this.showSupplierDropdown = false;
        this.cdr.detectChanges();
      }
    }
  }

  // ── 1. SUPPLIERS & PRODUCTS CATALOG ──────────────────────────────────────
  loadSuppliers(): void {
    this.supplierService.getSuppliers('A').subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          // Normalize casing safely so properties like Account_Name/Supplier_Code are never undefined
          this.suppliers = res.data.map((raw: any) => {
            const code = this.getVal(raw, 'Supplier_Code') || this.getVal(raw, 'supplierCode') || '';
            const name = this.getVal(raw, 'Account_Name') || this.getVal(raw, 'accountName') || this.getVal(raw, 'Supplier_Name') || this.getVal(raw, 'supplierName') || '';
            return {
              ...raw,
              Supplier_Id: this.getVal(raw, 'Supplier_Id', 0),
              Supplier_Code: code,
              Account_Name: name,
              Supplier_Name: name,
              Contact_Person: this.getVal(raw, 'Contact_Person') || this.getVal(raw, 'contactPerson') || '',
              Mobile_No: this.getVal(raw, 'Mobile_No') || this.getVal(raw, 'mobileNo') || this.getVal(raw, 'Contact_Phone') || '',
              City: this.getVal(raw, 'City') || this.getVal(raw, 'city') || '',
              GST_No: this.getVal(raw, 'GST_No') || this.getVal(raw, 'gstNo') || '',
              Is_Active: this.getVal(raw, 'Is_Active', 'A')
            };
          });
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.suppliers = [];
        this.cdr.detectChanges();
      }
    });
  }

  // Searchable Supplier Dropdown Helpers
  get filteredSuppliers(): SupplierModel[] {
    const q = (this.supplierSearchText || '').trim().toLowerCase();
    if (!q) {
      return this.suppliers.filter(s => s.Supplier_Code !== 'SUP0000');
    }
    return this.suppliers.filter(s => {
      if (s.Supplier_Code === 'SUP0000') return false;
      const name = (s.Account_Name || s.Supplier_Name || '').toLowerCase();
      const code = (s.Supplier_Code || '').toLowerCase();
      const phone = (s.Mobile_No || '').toLowerCase();
      const city = (s.City || '').toLowerCase();
      return name.includes(q) || code.includes(q) || phone.includes(q) || city.includes(q);
    });
  }

  get selectedSupplierDisplayText(): string {
    if (this.batchHeader.Inward_Type === 'OPENING') {
      return 'OPENING STOCK';
    }
    if (!this.batchHeader.Supplier_Code) {
      return '';
    }
    const found = this.suppliers.find(s => s.Supplier_Code === this.batchHeader.Supplier_Code);
    if (found) {
      return found.Account_Name || found.Supplier_Name || '';
    }
    return this.batchHeader.Supplier_Name || '';
  }

  toggleSupplierDropdown(open?: boolean): void {
    if (this.batchHeader.Inward_Type === 'OPENING') return;
    this.showSupplierDropdown = open !== undefined ? open : !this.showSupplierDropdown;
    if (this.showSupplierDropdown) {
      this.supplierSearchText = '';
      this.highlightedSupplierIndex = 0;
      setTimeout(() => this.supplierSearchInput?.nativeElement.focus(), 60);
    }
    this.cdr.detectChanges();
  }

  onSupplierTriggerKeydown(event: KeyboardEvent): void {
    if (this.batchHeader.Inward_Type === 'OPENING') return;

    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.batchHeader.Supplier_Code) {
        // Supplier is already selected -> jump directly to Product Name
        this.productSearchInput?.nativeElement.focus();
      } else {
        // No supplier selected -> open dropdown search
        this.toggleSupplierDropdown(true);
      }
    } else if (event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.toggleSupplierDropdown(true);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      // Direct typing opens dropdown with character
      event.preventDefault();
      this.supplierSearchText = event.key;
      this.toggleSupplierDropdown(true);
    }
  }

  selectSupplier(s: SupplierModel): void {
    this.batchHeader.Supplier_Code = s.Supplier_Code || '';
    this.batchHeader.Supplier_Name = s.Account_Name || s.Supplier_Name || '';
    this.showSupplierDropdown = false;
    this.supplierSearchText = '';
    this.cdr.detectChanges();
    setTimeout(() => {
      this.productSearchInput?.nativeElement.focus();
    }, 60);
  }

  clearSelectedSupplier(event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.batchHeader.Supplier_Code = '';
    this.batchHeader.Supplier_Name = '';
    this.showSupplierDropdown = false;
    this.supplierSearchText = '';
    this.cdr.detectChanges();
    this.focusSupplierTrigger();
  }

  onSupplierSearchKeydown(event: KeyboardEvent): void {
    const list = this.filteredSuppliers;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length > 0) {
        this.highlightedSupplierIndex = (this.highlightedSupplierIndex + 1) % list.length;
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length > 0) {
        this.highlightedSupplierIndex = (this.highlightedSupplierIndex - 1 + list.length) % list.length;
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (list.length > 0 && list[this.highlightedSupplierIndex]) {
        this.selectSupplier(list[this.highlightedSupplierIndex]);
      }
    } else if (event.key === 'Escape') {
      this.showSupplierDropdown = false;
      this.focusSupplierTrigger();
    }
  }

  onSupplierChange(): void {
    const sup = this.suppliers.find(s => s.Supplier_Code === this.batchHeader.Supplier_Code);
    if (sup) {
      this.batchHeader.Supplier_Name = sup.Account_Name || sup.Supplier_Name || '';
    }
  }

  onInwardTypeChange(): void {
    if (this.batchHeader.Inward_Type === 'OPENING') {
      this.showSupplierDropdown = false;
      const openingSup = this.suppliers.find(s => s.Supplier_Code === 'SUP0000');
      if (openingSup) {
        this.batchHeader.Supplier_Code = openingSup.Supplier_Code || 'SUP0000';
        this.batchHeader.Supplier_Name = openingSup.Account_Name || 'OPENING STOCK';
      } else {
        this.batchHeader.Supplier_Code = 'SUP0000';
        this.batchHeader.Supplier_Name = 'OPENING STOCK';
      }
    } else {
      if (this.batchHeader.Supplier_Code === 'SUP0000') {
        this.batchHeader.Supplier_Code = '';
        this.batchHeader.Supplier_Name = '';
      }
    }
  }

  getProductCategory(prodCode: string): string {
    if (!prodCode) return 'General';
    const p = this.products.find(x => this.getVal(x, 'Product_Code') === prodCode);
    return p ? (this.getVal(p, 'Category_Name') || 'General') : 'General';
  }

  getProductUOM(prodCode: string): string {
    if (!prodCode) return 'PCS';
    const p = this.products.find(x => this.getVal(x, 'Product_Code') === prodCode);
    return p ? (this.getVal(p, 'UOM_Name') || this.getVal(p, 'UOM_Code') || 'PCS') : 'PCS';
  }

  getProductName(prodCode: string): string {
    if (!prodCode) return '';
    const p = this.products.find(x => this.getVal(x, 'Product_Code') === prodCode);
    return p ? (this.getVal(p, 'Product_Name') || '') : '';
  }

  loadProductCatalog(): void {
    this.loadingProducts = true;
    this.purchaseService.getProducts(this.branchCode).subscribe({
      next: (res: any) => {
        this.loadingProducts = false;
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.products = list.map((p: any) => ({
          ...p,
          Product_Code: this.getVal(p, 'Product_Code'),
          Product_Name: this.getVal(p, 'Product_Name'),
          Barcode: this.getVal(p, 'Barcode'),
          HSN_Code: this.getVal(p, 'HSN_Code') || this.getVal(p, 'hsnCode') || '',
          HSN_Name: this.getVal(p, 'HSN_Name') || this.getVal(p, 'Hsn_Name') || this.getVal(p, 'hsnName') || this.getVal(p, 'HSNName') || this.getVal(p, 'HSN_Code') || '',
          Category_Code: this.getVal(p, 'Category_Code'),
          Category_Name: this.getVal(p, 'Category_Name'),
          UOM_Code: this.getVal(p, 'UOM_Code'),
          UOM_Name: this.getVal(p, 'UOM_Name'),
          Decimal_Places: Number(this.getVal(p, 'Decimal_Places', 0)),
          Selling_Price: Number(this.getVal(p, 'Selling_Price', 0)),
          Cost_Price: Number(this.getVal(p, 'Cost_Price') || this.getVal(p, 'Cost_Rate', 0)),
          MRP_Price: Number(this.getVal(p, 'MRP_Price') || this.getVal(p, 'mrpPrice') || this.getVal(p, 'MRP', 0)),
          Tax_Percentage: Number(this.getVal(p, 'Tax_Percentage', 0)),
          GST_Name: this.getVal(p, 'GST_Name'),
          Is_Active: this.getVal(p, 'Is_Active', 'A')
        })).filter((p: any) => p.Is_Active === 'A' || !p.Is_Active);
        this.filteredProducts = [...this.products];
        this.extractCategories();

        if (this.stockSummaryList && this.stockSummaryList.length > 0) {
          this.stockSummaryList.forEach(item => {
            if (!item.Product_Name) {
              item.Product_Name = this.getProductName(item.Product_Code);
            }
            if (!item.Category_Name || item.Category_Name === 'General') {
              item.Category_Name = this.getProductCategory(item.Product_Code);
            }
            if (!item.UOM_Code || item.UOM_Code === 'PCS') {
              item.UOM_Code = this.getProductUOM(item.Product_Code);
            }
          });
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadingProducts = false;
        this.cdr.detectChanges();
      }
    });
  }

  private extractCategories(): void {
    const map = new Map<string, string>();
    this.products.forEach(p => {
      const cCode = this.getVal(p, 'Category_Code');
      const cName = this.getVal(p, 'Category_Name');
      if (cCode) {
        map.set(cCode, cName || cCode);
      }
    });
    if (map.size > 0) {
      this.categoryList = Array.from(map.entries()).map(([Category_Code, Category_Name]) => ({
        Category_Code,
        Category_Name
      }));
    }
  }

  // ── 2. LIVE STOCK TAB (TAB 1) ─────────────────────────────────────────────
  loadStockSummary(): void {
    this.loadingStock = true;
    this.purchaseService.getProductStockSummary(this.branchCode, '', false).subscribe({
      next: (res: any) => {
        this.loadingStock = false;
        if (res && res.status && Array.isArray(res.data)) {
          this.stockSummaryList = res.data.map((r: any) => {
            const pCode = this.getVal(r, 'Product_Code', '');
            const pName = this.getVal(r, 'Product_Name', '') || this.getProductName(pCode);
            return {
              Stock_Id: Number(this.getVal(r, 'Stock_Id', 0)),
              Branch_Code: this.getVal(r, 'Branch_Code', this.branchCode),
              Product_Code: pCode,
              Product_Name: pName,
              Category_Name: this.getVal(r, 'Category_Name', '') || this.getProductCategory(pCode),
              UOM_Code: this.getVal(r, 'UOM_Code', '') || this.getProductUOM(pCode),
              Current_Stock: Number(this.getVal(r, 'Current_Stock', 0)),
              Min_Alert_Qty: Number(this.getVal(r, 'Min_Alert_Qty', 5)),
              Last_Cost: Number(this.getVal(r, 'Last_Cost', 0)),
              Last_Inward_Date: this.getVal(r, 'Last_Inward_Date', null),
              Last_Updated: this.getVal(r, 'Last_Updated', null),
              Stock_Status: this.getVal(r, 'Stock_Status', 'IN STOCK')
            };
          });
        } else {
          this.stockSummaryList = [];
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadingStock = false;
        this.stockSummaryList = [];
        this.cdr.detectChanges();
      }
    });
  }

  get filteredStockList(): ProductStockSummaryModel[] {
    const q = (this.stockSearchText || '').toLowerCase().trim();
    return this.stockSummaryList.filter(item => {
      const matchSearch = !q ||
        (item.Product_Name || '').toLowerCase().includes(q) ||
        (item.Product_Code || '').toLowerCase().includes(q);

      const matchCategory = this.selectedCategoryFilter === 'ALL' ||
        item.Category_Name === this.selectedCategoryFilter;

      const matchLowStock = !this.lowStockOnly ||
        Number(item.Current_Stock) <= Number(item.Min_Alert_Qty || 5);

      return matchSearch && matchCategory && matchLowStock;
    });
  }

  get lowStockCount(): number {
    return this.stockSummaryList.filter(s => Number(s.Current_Stock) <= Number(s.Min_Alert_Qty || 5)).length;
  }

  quickInwardFromStock(item: ProductStockSummaryModel): void {
    const prod = this.products.find(p => p.Product_Code === item.Product_Code);
    this.switchTab('entry');
    if (prod) {
      this.selectProduct(prod);
    } else {
      this.activeItem = {
        Product_Code: item.Product_Code,
        Product_Name: item.Product_Name,
        UOM_Code: item.UOM_Code || 'PCS',
        Current_Stock: item.Current_Stock,
        Qty: 1,
        New_Stock: item.Current_Stock + 1,
        Unit_Cost: item.Last_Cost || 0,
        Tax_Percent: 0,
        Tax_Amount: 0,
        Total_Amount: item.Last_Cost || 0
      };
      this.productSearchText = item.Product_Name;
      setTimeout(() => this.qtyInput?.nativeElement.focus(), 100);
    }
  }

  // ── 3. FAST PRODUCT ENTRY & AUTOCOMPLETE (TAB 2) ──────────────────────────
  getEmptyItemRow(): ProductInwardItemInput {
    return {
      Product_Code: '',
      Product_Name: '',
      Barcode: '',
      HSN_Code: '',
      HSN_Name: '',
      Category_Name: '',
      UOM_Code: 'PCS',
      Current_Stock: 0,
      Qty: 1,
      New_Stock: 1,
      Unit_Cost: 0,
      MRP_Price: 0,
      Tax_Percent: 0,
      Tax_Amount: 0,
      Total_Amount: 0,
      Selling_Price: 0,
      Min_Alert_Qty: 5
    };
  }

  resetActiveItem(): void {
    this.activeItem = this.getEmptyItemRow();
    this.barcodeSearchText = '';
    this.productSearchText = '';
    this.showProductDropdown = false;
    this.showBarcodeDropdown = false;
    this.highlightedProductIndex = 0;
    this.highlightedBarcodeIndex = 0;
    this.matchingProducts = [];
    this.matchingBarcodeProducts = [];
  }

  get selectedProductGstDisplay(): string {
    if (!this.activeItem.Product_Code) return '-';
    return this.activeItem.Tax_Percent > 0 ? `${this.activeItem.Tax_Percent}%` : '0%';
  }

  get selectedProductUomDisplay(): string {
    if (!this.activeItem.Product_Code) return '-';
    return this.activeItem.UOM_Code || 'PCS';
  }

  onProductSearchInput(): void {
    const q = (this.productSearchText || '').toLowerCase().trim();
    if (!q) {
      this.matchingProducts = [];
      this.showProductDropdown = false;
      return;
    }

    this.matchingProducts = this.products.filter(p => {
      const pName = (p.Product_Name || '').toLowerCase();
      const pShort = (p.Short_Name || '').toLowerCase();
      const pBarcode = (p.Barcode || '').toLowerCase();
      return pName.includes(q) || pShort.includes(q) || pBarcode.includes(q);
    }).slice(0, 10);

    this.showProductDropdown = this.matchingProducts.length > 0;
    this.highlightedProductIndex = 0;
  }

  onProductSearchKeydown(event: KeyboardEvent): void {
    const q = (this.productSearchText || '').toLowerCase().trim();
    if (!q) {
      if (event.key === 'Enter') event.preventDefault();
      return;
    }

    if (event.key === 'ArrowDown') {
      if (this.showProductDropdown && this.matchingProducts.length > 0) {
        event.preventDefault();
        this.highlightedProductIndex = (this.highlightedProductIndex + 1) % this.matchingProducts.length;
        this.scrollHighlightedProductIntoView();
      }
      return;
    } else if (event.key === 'ArrowUp') {
      if (this.showProductDropdown && this.matchingProducts.length > 0) {
        event.preventDefault();
        this.highlightedProductIndex = (this.highlightedProductIndex - 1 + this.matchingProducts.length) % this.matchingProducts.length;
        this.scrollHighlightedProductIntoView();
      }
      return;
    } else if (event.key === 'Escape') {
      this.showProductDropdown = false;
      return;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (this.showProductDropdown && this.matchingProducts.length > 0) {
        this.selectProduct(this.matchingProducts[this.highlightedProductIndex]);
        this.showProductDropdown = false;
        return;
      }
      const exact = this.products.find(p =>
        (p.Barcode && p.Barcode.toLowerCase() === q) ||
        (p.Product_Code && p.Product_Code.toLowerCase() === q) ||
        (p.Product_Name && p.Product_Name.toLowerCase() === q)
      );
      if (exact) {
        this.selectProduct(exact);
      }
    }
  }

  onBarcodeSearchInput(): void {
    const q = (this.barcodeSearchText || '').toLowerCase().trim();
    if (!q) {
      this.matchingBarcodeProducts = [];
      this.showBarcodeDropdown = false;
      return;
    }

    // Match Classic View: show ONLY exact Barcode/Shortcode match when present (e.g. "1" shows ONLY barcode "1", not "10/11/13")
    const exactMatches = this.products.filter(p => {
      const pBarcode = (p.Barcode || '').toString().trim().toLowerCase();
      const pShort = (p.Short_Name || '').toString().trim().toLowerCase();
      const pCode = (p.Product_Code || '').toString().trim().toLowerCase();
      return pBarcode === q || pShort === q || pCode === q;
    });

    if (exactMatches.length > 0) {
      this.matchingBarcodeProducts = exactMatches;
    } else {
      this.matchingBarcodeProducts = this.products.filter(p => {
        const pBarcode = (p.Barcode || '').toString().trim().toLowerCase();
        const pShort = (p.Short_Name || '').toString().trim().toLowerCase();
        return pBarcode.startsWith(q) || pShort.startsWith(q);
      }).slice(0, 10);
    }

    this.showBarcodeDropdown = this.matchingBarcodeProducts.length > 0;
    this.highlightedBarcodeIndex = 0;
  }

  onBarcodeKeydown(event: KeyboardEvent): void {
    const q = (this.barcodeSearchText || '').trim().toLowerCase();
    if (event.key === 'ArrowDown') {
      if (this.showBarcodeDropdown && this.matchingBarcodeProducts.length > 0) {
        event.preventDefault();
        this.highlightedBarcodeIndex = (this.highlightedBarcodeIndex + 1) % this.matchingBarcodeProducts.length;
        this.scrollHighlightedProductIntoView();
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      if (this.showBarcodeDropdown && this.matchingBarcodeProducts.length > 0) {
        event.preventDefault();
        this.highlightedBarcodeIndex = (this.highlightedBarcodeIndex - 1 + this.matchingBarcodeProducts.length) % this.matchingBarcodeProducts.length;
        this.scrollHighlightedProductIntoView();
      }
      return;
    }
    if (event.key === 'Escape') {
      this.showBarcodeDropdown = false;
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!q) {
        this.productSearchInput?.nativeElement.focus();
        return;
      }
      if (this.showBarcodeDropdown && this.matchingBarcodeProducts.length > 0) {
        this.selectProduct(this.matchingBarcodeProducts[this.highlightedBarcodeIndex]);
        this.showBarcodeDropdown = false;
        return;
      }
      const found = this.products.find(p =>
        (p.Barcode && p.Barcode.toString().trim().toLowerCase() === q) ||
        (p.Short_Name && p.Short_Name.toString().trim().toLowerCase() === q) ||
        (p.Product_Code && p.Product_Code.toString().trim().toLowerCase() === q)
      );
      if (found) {
        this.selectProduct(found);
        this.showBarcodeDropdown = false;
      } else {
        this.toastService.show('error', `No product found for barcode: ${q}`);
      }
    }
  }

  onBarcodeBlur(): void {
    setTimeout(() => {
      this.showBarcodeDropdown = false;
    }, 250);
  }

  scrollHighlightedProductIntoView(): void {
    setTimeout(() => {
      const activeRow = document.querySelector('.autocomplete-dropdown .autocomplete-item.highlighted') as HTMLElement | null;
      const container = activeRow?.closest('.autocomplete-dropdown') as HTMLElement | null;
      if (!activeRow || !container) return;
      const rowTop = activeRow.offsetTop;
      const rowBottom = rowTop + activeRow.offsetHeight;
      const viewTop = container.scrollTop;
      const viewBottom = viewTop + container.clientHeight;
      if (rowTop < viewTop) {
        container.scrollTop = rowTop;
      } else if (rowBottom > viewBottom) {
        container.scrollTop = rowBottom - container.clientHeight;
      }
    }, 10);
  }

  onProductSearchBlur(): void {
    setTimeout(() => {
      this.showProductDropdown = false;
    }, 250);
  }

  selectProduct(p: any): void {
    if (!p) return;

    // Check live stock from summary or product master
    const stockRow = this.stockSummaryList.find(s => s.Product_Code === p.Product_Code);
    const currStock = stockRow ? Number(stockRow.Current_Stock) : Number(p.Current_Stock || 0);

    // Extract tax %
    let taxPct = 0;
    if (p.GST_Name && p.GST_Name.includes('%')) {
      taxPct = parseFloat(p.GST_Name.replace('%', '')) || 0;
    } else if (p.Tax_Percentage) {
      taxPct = Number(p.Tax_Percentage) || 0;
    }

    const rawCost = Number(p.Cost_Price || p.Cost_Rate || 0);
    const mrpPrice = Number(p.MRP_Price || p.mrpPrice || p.MRP || 0);
    const sellingPrice = Number(p.Selling_Price || 0);
    // If Cost_Price is 0 (typical for cafe/bakery/restaurant food items), fallback to Selling_Price or MRP_Price so Net Total calculates accurately
    const unitCost = rawCost > 0 ? rawCost : (sellingPrice > 0 ? sellingPrice : mrpPrice);
    const hsnCode = p.HSN_Code || '';
    const hsnName = p.HSN_Name || p.Hsn_Name || p.hsnName || p.HSNName || p.HSN_Code || '';
    const qty = 1;
    const taxAmt = (unitCost * qty * taxPct) / 100;
    const totalAmt = (unitCost * qty) + taxAmt;

    this.activeItem = {
      Product_Code: p.Product_Code,
      Product_Name: p.Product_Name,
      Barcode: p.Barcode || '',
      HSN_Code: hsnCode,
      HSN_Name: hsnName,
      Category_Name: p.Category_Name || 'General',
      UOM_Code: p.UOM_Name || p.UOM_Code || 'PCS',
      UOM_Name: p.UOM_Name || p.UOM_Code || '',           // ✅ Carry UOM_Name for isItemKgUom() check
      Decimal_Places: Number(p.Decimal_Places || 0),     // ✅ Carry Decimal_Places for isItemKgUom() fallback
      Current_Stock: currStock,
      Qty: qty,
      New_Stock: currStock + qty,
      Unit_Cost: unitCost,
      MRP_Price: mrpPrice,
      Tax_Percent: taxPct,
      Tax_Amount: taxAmt,
      Total_Amount: totalAmt,
      Selling_Price: sellingPrice,
      Min_Alert_Qty: 5
    };

    this.barcodeSearchText = p.Barcode || '';
    this.productSearchText = p.Product_Name || '';
    this.showProductDropdown = false;
    this.showBarcodeDropdown = false;
    this.suppressQtyModalOnFocus = false;

    if (this.isItemKgUom(p)) {
      this.openKgWeightModal(p);
      return;
    }

    // Jump immediately to Inward Qty input and select number for fast entry
    setTimeout(() => {
      if (this.qtyInput?.nativeElement) {
        this.qtyInput.nativeElement.focus();
        this.qtyInput.nativeElement.select();
      }
    }, 60);
  }

  onQtyInputClick(): void {
    if (this.activeItem?.Product_Code && this.isItemKgUom(this.activeItem)) {
      this.openKgWeightModal(this.activeItem);
    }
  }

  // ✅ NEW: Triggered when focus arrives on Qty input (Tab / Enter from product search / barcode)
  // If active item is KG type and modal isn't already open → open KG weight selector automatically
  onQtyInputFocus(): void {
    if (this.suppressQtyModalOnFocus) return;
    if (this.activeItem?.Product_Code && this.isItemKgUom(this.activeItem) && !this.showKgWeightModal) {
      this.openKgWeightModal(this.activeItem, Number(this.activeItem.Qty) > 0 && Number(this.activeItem.Qty) !== 1);
    }
  }

  onBatchItemQtyClick(it: any): void {
    if (this.isItemKgUom(it)) {
      this.activeItem = { ...it };
      this.productSearchText = it.Product_Name || '';
      this.barcodeSearchText = it.Barcode || '';
      this.openKgWeightModal(it, true);
    }
  }

  // ── KG / Grams Modal Logic (Shared Component) ────────────────────────────
  isItemKgUom(item: any): boolean {
    return isItemKgUom(item);
  }

  openKgWeightModal(product: any, isEditExisting: boolean = false): void {
    if (!product) return;
    this.kgModalProduct = product;
    this.kgModalInitialQty = (isEditExisting && Number(this.activeItem?.Qty) > 0)
      ? Number(this.activeItem.Qty)
      : 0;
    this.showKgWeightModal = true;
    this.cdr.detectChanges();
  }

  closeKgWeightModal(): void {
    this.showKgWeightModal = false;
    this.kgModalProduct = null;
    this.kgModalInitialQty = 0;
    this.suppressQtyModalOnFocus = true;
    setTimeout(() => {
      this.suppressQtyModalOnFocus = false;
    }, 400);
    this.cdr.detectChanges();
  }

  onKgModalInvalid(): void {
    this.toastService.show('error', 'Please enter a valid quantity / weight');
  }

  onKgModalConfirmed(qty: number): void {
    if (qty <= 0) {
      this.onKgModalInvalid();
      return;
    }
    this.activeItem.Qty = qty;
    this.onQtyOrCostChange();
    this.closeKgWeightModal();

    setTimeout(() => {
      if (this.qtyInput?.nativeElement) {
        this.qtyInput.nativeElement.focus();
        this.qtyInput.nativeElement.select();
      }
    }, 80);
  }

  onQtyKeydown(event: KeyboardEvent): void {
    if (this.showKgWeightModal) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === '-' || event.key === 'e' || event.key === '+') {
      event.preventDefault();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.addItemToBatch();
    }
  }

  onCostKeydown(event: KeyboardEvent): void {
    if (this.showKgWeightModal) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.addItemToBatch();
    }
  }

  onQtyOrCostChange(): void {
    const qty = Number(this.activeItem.Qty) || 0;
    const cost = Number(this.activeItem.Unit_Cost) || 0;
    const taxPct = Number(this.activeItem.Tax_Percent) || 0;

    this.activeItem.New_Stock = (Number(this.activeItem.Current_Stock) || 0) + qty;
    this.activeItem.Tax_Amount = (cost * qty * taxPct) / 100;
    this.activeItem.Total_Amount = (cost * qty) + this.activeItem.Tax_Amount;
  }

  addItemToBatch(): void {
    if (!this.activeItem.Product_Code) {
      this.toastService.show('error', 'Please search and select a product first.');
      setTimeout(() => this.productSearchInput?.nativeElement.focus(), 50);
      return;
    }

    const qty = Number(this.activeItem.Qty);
    if (!qty || isNaN(qty) || qty <= 0) {
      this.toastService.show('error', 'Inward quantity must be greater than 0.');
      this.activeItem.Qty = 1;
      setTimeout(() => {
        if (this.qtyInput?.nativeElement) {
          this.qtyInput.nativeElement.focus();
          this.qtyInput.nativeElement.select();
        }
      }, 50);
      return;
    }

    // Check if already in batch -> update qty
    const existingIndex = this.inwardItems.findIndex(x => x.Product_Code === this.activeItem.Product_Code);
    if (existingIndex > -1) {
      this.inwardItems[existingIndex].Qty += qty;
      this.inwardItems[existingIndex].New_Stock = this.inwardItems[existingIndex].Current_Stock + this.inwardItems[existingIndex].Qty;
      const sub = this.inwardItems[existingIndex].Qty * this.inwardItems[existingIndex].Unit_Cost;
      this.inwardItems[existingIndex].Tax_Amount = (sub * this.inwardItems[existingIndex].Tax_Percent) / 100;
      this.inwardItems[existingIndex].Total_Amount = sub + this.inwardItems[existingIndex].Tax_Amount;
      this.toastService.show('success', `Updated quantity for ${this.activeItem.Product_Name}`);
    } else {
      this.inwardItems.unshift({ ...this.activeItem });
    }

    // Reset line and jump back to product search input for next scan/search
    this.resetActiveItem();
    setTimeout(() => {
      this.productSearchInput?.nativeElement.focus();
    }, 60);
  }

  removeItem(index: number): void {
    this.inwardItems.splice(index, 1);
  }

  clearBatch(): void {
    this.inwardItems = [];
    this.resetActiveItem();
    this.loadNextInwardRef();
    this.focusSupplierTrigger();
  }

  // Summary Totals
  get totalBatchQty(): number {
    return this.inwardItems.reduce((sum, item) => sum + (Number(item.Qty) || 0), 0);
  }

  get totalSubTotal(): number {
    return this.inwardItems.reduce((sum, item) => sum + ((Number(item.Qty) || 0) * (Number(item.Unit_Cost) || 0)), 0);
  }

  get totalTaxAmount(): number {
    return this.inwardItems.reduce((sum, item) => sum + (Number(item.Tax_Amount) || 0), 0);
  }

  get totalNetAmount(): number {
    return this.inwardItems.reduce((sum, item) => sum + (Number(item.Total_Amount) || 0), 0);
  }

  // ── 4. SAVE INWARD BATCH (API INTEGRATION) ────────────────────────────────
  saveInwardBatch(): void {
    if (this.inwardItems.length === 0) {
      this.toastService.show('error', 'Batch is empty. Add at least one product.');
      return;
    }

    if (this.batchHeader.Inward_Type !== 'OPENING' && !this.batchHeader.Supplier_Code) {
      this.toastService.show('error', 'Please select a supplier.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();

    const payload = {
      Branch_Code: this.branchCode,
      Supplier_Code: this.batchHeader.Supplier_Code || (this.batchHeader.Inward_Type === 'OPENING' ? 'SUP0000' : ''),
      Supplier_Name: this.batchHeader.Supplier_Name || (this.batchHeader.Inward_Type === 'OPENING' ? 'OPENING STOCK' : ''),
      Invoice_No: this.batchHeader.Invoice_No || '',
      Invoice_Date: this.batchHeader.Invoice_Date || '',
      Inward_Type: this.batchHeader.Inward_Type || 'PURCHASE',
      Remarks: this.batchHeader.Remarks || '',
      Created_By: this.batchHeader.Created_By || 'Admin',
      Items: this.inwardItems.map(it => ({
        Product_Code: it.Product_Code,
        Product_Name: it.Product_Name,
        Qty: Number(it.Qty),
        Unit_Cost: Number(it.Unit_Cost),
        Tax_Percent: Number(it.Tax_Percent),
        Tax_Amount: Number(it.Tax_Amount),
        Total_Amount: Number(it.Total_Amount),
        Selling_Price: Number(it.Selling_Price || 0),
        Min_Alert_Qty: Number(it.Min_Alert_Qty || 5)
      }))
    };

    this.purchaseService.savePurchaseInward(payload).subscribe({
      next: (res: any) => {
        this.saving = false;
        if (res && res.status) {
          const invNo = res.data?.Inward_No || res.data?.inward_No || '';
          this.toastService.show('success', `Stock Inward saved successfully! Ref: ${invNo}`);
          this.clearBatch();
          this.loadNextInwardRef();
          // Switch to Live Inventory Balance tab to show updated stock immediately!
          this.switchTab('stock');
        } else {
          this.toastService.show('error', res.message || 'Failed to save stock inward.');
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.saving = false;
        this.toastService.show('error', 'Server error while saving: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  // ── 5. INWARD HISTORY TAB (TAB 3) ─────────────────────────────────────────
  loadInwardHistory(silent: boolean = false): void {
    if (!silent) this.loadingHistory = true;
    this.purchaseService.getPurchaseInwardList(
      this.branchCode,
      this.historyFromDate,
      this.historyToDate,
      this.historySupplierFilter
    ).subscribe({
      next: (res: any) => {
        if (!silent) this.loadingHistory = false;
        if (res && res.status && Array.isArray(res.data)) {
          this.inwardList = res.data.map((r: any) => ({
            Inward_Id: Number(this.getVal(r, 'Inward_Id', 0)),
            Inward_No: this.getVal(r, 'Inward_No', ''),
            Branch_Code: this.getVal(r, 'Branch_Code', this.branchCode),
            Supplier_Code: this.getVal(r, 'Supplier_Code', ''),
            Supplier_Name: this.getVal(r, 'Supplier_Name', ''),
            Invoice_No: this.getVal(r, 'Invoice_No', ''),
            Invoice_Date: this.getVal(r, 'Invoice_Date', ''),
            Total_Items: Number(this.getVal(r, 'Total_Items', 0)),
            Sub_Total: Number(this.getVal(r, 'Sub_Total', 0)),
            Tax_Amount: Number(this.getVal(r, 'Tax_Amount', 0)),
            Net_Amount: Number(this.getVal(r, 'Net_Amount', 0)),
            Inward_Type: this.getVal(r, 'Inward_Type', 'PURCHASE'),
            Remarks: this.getVal(r, 'Remarks', ''),
            Created_By: this.getVal(r, 'Created_By', 'Admin'),
            Created_On: this.getVal(r, 'Created_On', '')
          }));
        } else {
          this.inwardList = [];
        }
        this.cdr.detectChanges();
      },
      error: () => {
        if (!silent) this.loadingHistory = false;
        this.inwardList = [];
        this.cdr.detectChanges();
      }
    });
  }

  viewInwardDetail(item: ProductInwardMainModel): void {
    this.selectedInwardDetail = item;
    this.selectedInwardItems = [];
    this.loadingDetailItems = true;
    this.showDetailModal = true;
    this.cdr.detectChanges();

    this.purchaseService.getPurchaseInwardById(item.Inward_Id, item.Inward_No).subscribe({
      next: (res: any) => {
        this.ngZone.run(() => {
          this.loadingDetailItems = false;
          if (res && res.status && res.data) {
            const rawHeader = res.data.Header || res.data.header || item;
            this.selectedInwardDetail = {
              Inward_Id: Number(this.getVal(rawHeader, 'Inward_Id', item.Inward_Id)),
              Inward_No: this.getVal(rawHeader, 'Inward_No', item.Inward_No),
              Branch_Code: this.getVal(rawHeader, 'Branch_Code', item.Branch_Code),
              Supplier_Code: this.getVal(rawHeader, 'Supplier_Code', item.Supplier_Code),
              Supplier_Name: this.getVal(rawHeader, 'Supplier_Name', item.Supplier_Name),
              Invoice_No: this.getVal(rawHeader, 'Invoice_No', item.Invoice_No),
              Invoice_Date: this.getVal(rawHeader, 'Invoice_Date', item.Invoice_Date),
              Total_Items: Number(this.getVal(rawHeader, 'Total_Items', item.Total_Items)),
              Sub_Total: Number(this.getVal(rawHeader, 'Sub_Total', item.Sub_Total)),
              Tax_Amount: Number(this.getVal(rawHeader, 'Tax_Amount', item.Tax_Amount)),
              Net_Amount: Number(this.getVal(rawHeader, 'Net_Amount', item.Net_Amount)),
              Inward_Type: this.getVal(rawHeader, 'Inward_Type', item.Inward_Type),
              Remarks: this.getVal(rawHeader, 'Remarks', item.Remarks),
              Created_By: this.getVal(rawHeader, 'Created_By', item.Created_By),
              Created_On: this.getVal(rawHeader, 'Created_On', item.Created_On)
            };

            const rawItems = res.data.Items || res.data.items || [];
            this.selectedInwardItems = rawItems.map((it: any) => ({
              Det_Id: Number(this.getVal(it, 'Det_Id', 0)),
              Inward_Id: Number(this.getVal(it, 'Inward_Id', 0)),
              Inward_No: this.getVal(it, 'Inward_No', ''),
              Product_Code: this.getVal(it, 'Product_Code', ''),
              Product_Name: this.getVal(it, 'Product_Name', ''),
              Qty: Number(this.getVal(it, 'Qty', 0)),
              Unit_Cost: Number(this.getVal(it, 'Unit_Cost', 0)),
              Tax_Percent: Number(this.getVal(it, 'Tax_Percent', 0)),
              Tax_Amount: Number(this.getVal(it, 'Tax_Amount', 0)),
              Total_Amount: Number(this.getVal(it, 'Total_Amount', 0)),
              Selling_Price: Number(this.getVal(it, 'Selling_Price', 0)),
              Min_Alert_Qty: Number(this.getVal(it, 'Min_Alert_Qty', 5))
            }));
          }
          this.cdr.markForCheck();
          this.cdr.detectChanges();
        });
      },
      error: () => {
        this.ngZone.run(() => {
          this.loadingDetailItems = false;
          this.cdr.markForCheck();
          this.cdr.detectChanges();
        });
      }
    });
  }

  closeDetailModal(): void {
    this.showDetailModal = false;
    this.loadingDetailItems = false;
    this.selectedInwardDetail = undefined;
    this.selectedInwardItems = [];
  }

  // ── 6. PRINT INWARD SLIP / RECEIPT ─────────────────────────────────────────
  printInwardSlip(inwardDetail?: any, items?: any[]): void {
    const detail = inwardDetail || this.selectedInwardDetail;
    const itemList = items || this.selectedInwardItems || [];

    if (!detail) {
      this.toastService.show('error', 'No inward details to print.');
      return;
    }

    const inwardNo = this.getVal(detail, 'Inward_No', 'INWARD');
    const inwardType = this.getVal(detail, 'Inward_Type', 'PURCHASE');
    const supplierName = this.getVal(detail, 'Supplier_Name', '—');
    const invoiceNo = this.getVal(detail, 'Invoice_No', '—');
    const invoiceDate = this.getVal(detail, 'Invoice_Date');
    const createdBy = this.getVal(detail, 'Created_By', 'Admin');
    const subTotal = Number(this.getVal(detail, 'Sub_Total', 0));
    const taxAmount = Number(this.getVal(detail, 'Tax_Amount', 0));
    const netAmount = Number(this.getVal(detail, 'Net_Amount', 0));

    const printWindow = window.open('', '_blank', 'width=850,height=900');
    if (!printWindow) {
      this.toastService.show('error', 'Please allow popups to print inward slip.');
      return;
    }

    const rowsHtml = itemList.map((it: any, idx: number) => {
      const pName = this.getVal(it, 'Product_Name', '');
      const pCode = this.getVal(it, 'Product_Code', '');
      const qty = Number(this.getVal(it, 'Qty', 0));
      const unitCost = Number(this.getVal(it, 'Unit_Cost', 0));
      const taxPct = Number(this.getVal(it, 'Tax_Percent', 0));
      const totalAmt = Number(this.getVal(it, 'Total_Amount', 0));
      return `
      <tr>
        <td style="text-align: center; padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${idx + 1}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">
          <strong>${pName}</strong>
          ${pCode ? `<br><small style="color:#64748b;">${pCode}</small>` : ''}
        </td>
        <td style="text-align: right; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">${qty}</td>
        <td style="text-align: right; padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">₹${unitCost.toFixed(2)}</td>
        <td style="text-align: right; padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${taxPct}%</td>
        <td style="text-align: right; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">₹${totalAmt.toFixed(2)}</td>
      </tr>
    `;
    }).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Stock Inward Slip - ${inwardNo}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 24px; color: #1e293b; }
          .header { text-align: center; margin-bottom: 20px; border-bottom: 2px dashed #cbd5e1; padding-bottom: 16px; }
          .title { font-size: 20px; font-weight: 800; letter-spacing: 0.5px; margin: 0; color: #0f172a; }
          .subtitle { font-size: 13px; color: #64748b; margin-top: 4px; }
          .meta-grid { display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 13px; line-height: 1.6; background: #f8fafc; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0; }
          .meta-col { flex: 1; }
          .badge-ref { display: inline-block; background: #2563eb; color: #fff; padding: 4px 10px; border-radius: 6px; font-weight: bold; font-family: monospace; font-size: 14px; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px; }
          th { background: #f1f5f9; padding: 8px; text-align: left; font-weight: 700; border-bottom: 2px solid #cbd5e1; font-size: 12px; }
          .totals-section { margin-top: 20px; display: flex; justify-content: flex-end; }
          .totals-box { width: 280px; font-size: 13px; line-height: 1.8; }
          .totals-row { display: flex; justify-content: space-between; }
          .totals-grand { font-size: 16px; font-weight: 800; color: #2563eb; border-top: 2px solid #0f172a; padding-top: 6px; margin-top: 6px; }
          .footer-sign { margin-top: 50px; display: flex; justify-content: space-between; font-size: 12px; color: #64748b; }
          .sign-line { border-top: 1px solid #94a3b8; width: 180px; text-align: center; padding-top: 6px; margin-top: 40px; }
          @media print {
            body { margin: 0; }
            @page { margin: 12mm; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="title">STOCK INWARD SLIP (GRN)</h1>
          <div class="subtitle">Branch: ${this.branchCode} &bull; Generated: ${new Date().toLocaleString('en-IN')}</div>
        </div>

        <div class="meta-grid">
          <div class="meta-col">
            <div><strong>Inward Reference No:</strong></div>
            <div class="badge-ref">${inwardNo}</div>
            <div style="margin-top: 8px;"><strong>Inward Type:</strong> ${inwardType}</div>
          </div>
          <div class="meta-col" style="text-align: right;">
            <div><strong>Supplier:</strong> ${supplierName}</div>
            <div><strong>Supplier Bill No:</strong> ${invoiceNo}</div>
            <div><strong>Invoice Date:</strong> ${invoiceDate ? new Date(invoiceDate).toLocaleDateString('en-IN') : '—'}</div>
            <div><strong>Created By:</strong> ${createdBy}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 40px; text-align: center;">#</th>
              <th>Product Details</th>
              <th style="width: 70px; text-align: right;">Qty</th>
              <th style="width: 100px; text-align: right;">Unit Cost</th>
              <th style="width: 60px; text-align: right;">GST%</th>
              <th style="width: 110px; text-align: right;">Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="totals-section">
          <div class="totals-box">
            <div class="totals-row">
              <span>Sub Total:</span>
              <span>₹${subTotal.toFixed(2)}</span>
            </div>
            <div class="totals-row">
              <span>GST / Tax Amount:</span>
              <span>₹${taxAmount.toFixed(2)}</span>
            </div>
            <div class="totals-row totals-grand">
              <span>Net Inward Total:</span>
              <span>₹${netAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div class="footer-sign">
          <div>
            <div class="sign-line">Received / Checked By</div>
          </div>
          <div>
            <div class="sign-line">Store Manager Signature</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  }
}

