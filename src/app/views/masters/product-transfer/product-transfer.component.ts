import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ProductTransferService } from './product-transfer.service';
import { BranchService } from '../branch/branch.service';
import { CategoryService } from '../category/category.service';
import { ToastService } from '../../../shared/services/toast.service';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { ProductTransferRow, BranchColumn } from './models/product-transfer.model';

@Component({
  selector: 'app-product-transfer',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent],
  templateUrl: './product-transfer.component.html',
  styleUrls: ['./product-transfer.component.scss']
})
export class ProductTransferComponent implements OnInit, OnDestroy {
  // ── Data State ─────────────────────────────────────────────────────────────
  allProducts: ProductTransferRow[] = [];
  filteredProducts: ProductTransferRow[] = [];
  branches: BranchColumn[] = [];
  categories: any[] = [];

  // ── Filters & Search ───────────────────────────────────────────────────────
  searchQuery: string = '';
  selectedCategory: string = '';
  selectedBranchFilter: string = ''; // 'all' | 'unassigned' | specific branch

  // ── UI / Loading State ─────────────────────────────────────────────────────
  loading: boolean = false;
  saving: boolean = false;
  private fetchSubscription?: Subscription;

  // ── Pagination ─────────────────────────────────────────────────────────────
  currentPage: number = 1;
  pageSize: number = 50;

  constructor(
    private productTransferService: ProductTransferService,
    private branchService: BranchService,
    private categoryService: CategoryService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadInitialData();
  }

  ngOnDestroy(): void {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  // ── Load Dropdowns and Grid ────────────────────────────────────────────────
  loadInitialData(): void {
    this.loading = true;
    this.safeDetectChanges();

    forkJoin({
      branchesRes: this.branchService.getBranches(),
      categoriesRes: this.categoryService.getCategories()
    }).subscribe({
      next: ({ branchesRes, categoriesRes }) => {
        this.branches = (branchesRes?.data || []).filter((b: any) => b.Is_Active === 'A');
        this.categories = (categoriesRes?.data || []).filter((c: any) => c.Is_Active === 'A');
        this.fetchGridData();
      },
      error: (err) => {
        console.error('Error loading branch/category masters:', err);
        this.toastService.error('Product Transfer', 'Failed to load branch data.');
        this.loading = false;
        this.safeDetectChanges();
      }
    });
  }

  fetchGridData(): void {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription?.unsubscribe();
    this.fetchSubscription = this.productTransferService.getBranchMappingGrid()
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          const list = res?.data || [];
          this.allProducts = list.map((item: any, index: number) => {
            const mappedStr = (item.Mapped_Branches || '').trim();
            const assignedMap: { [branchCode: string]: boolean } = {};

            if (mappedStr === 'ALL') {
              this.branches.forEach(b => { assignedMap[b.Branch_Code] = true; });
            } else if (mappedStr.length > 0 && mappedStr !== 'NONE') {
              const activeCodes = mappedStr.split(',').map((c: string) => c.trim());
              this.branches.forEach(b => {
                assignedMap[b.Branch_Code] = activeCodes.includes(b.Branch_Code);
              });
            } else {
              this.branches.forEach(b => { assignedMap[b.Branch_Code] = false; });
            }

            const allChecked = this.branches.length > 0 && this.branches.every(b => assignedMap[b.Branch_Code]);

            return {
              sno: index + 1,
              Product_Id: item.Product_Id,
              Product_Code: item.Product_Code,
              Product_Name: item.Product_Name,
              Short_Name: item.Short_Name,
              Barcode: item.Barcode,
              Category_Code: item.Category_Code,
              Category_Name: item.Category_Name,
              Selling_Price: item.Selling_Price,
              Display_Order: item.Display_Order,
              Is_Active: item.Is_Active,
              Mapped_Branches: mappedStr,
              assignedBranchMap: assignedMap,
              isAllBranches: allChecked,
              isModified: false
            } as ProductTransferRow;
          });

          this.applyFilters();
        },
        error: (err) => {
          console.error('Error loading product branch mapping grid:', err);
          this.toastService.error('Product Transfer', 'Failed to load product grid.');
        }
      });
  }

  // ── Filters & Search ───────────────────────────────────────────────────────
  applyFilters(): void {
    let result = [...this.allProducts];

    // Category filter
    if (this.selectedCategory) {
      result = result.filter(p => p.Category_Code === this.selectedCategory);
    }

    // Branch filter
    if (this.selectedBranchFilter && this.selectedBranchFilter !== 'all') {
      if (this.selectedBranchFilter === 'unassigned') {
        result = result.filter(p => this.branches.every(b => !p.assignedBranchMap[b.Branch_Code]));
      } else {
        result = result.filter(p => p.assignedBranchMap[this.selectedBranchFilter]);
      }
    }

    // Search query
    if (this.searchQuery && this.searchQuery.trim().length > 0) {
      const q = this.searchQuery.trim().toLowerCase();
      result = result.filter(p =>
        (p.Product_Name && p.Product_Name.toLowerCase().includes(q)) ||
        (p.Product_Code && p.Product_Code.toLowerCase().includes(q)) ||
        (p.Short_Name && p.Short_Name.toLowerCase().includes(q)) ||
        (p.Barcode && p.Barcode.toLowerCase().includes(q))
      );
    }

    result.forEach((p, idx) => { p.sno = idx + 1; });
    this.filteredProducts = result;
    this.currentPage = 1;
    this.safeDetectChanges();
  }

  onSearchChange(): void {
    this.applyFilters();
  }

  onCategoryChange(): void {
    this.applyFilters();
  }

  onBranchFilterChange(): void {
    this.applyFilters();
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.applyFilters();
  }

  // ── Branch Matrix Toggles (Immediate Auto-Save) ────────────────────────────
  toggleProductBranch(product: ProductTransferRow, branchCode: string): void {
    const prevState = !!product.assignedBranchMap[branchCode];
    const newState = !prevState;
    product.assignedBranchMap[branchCode] = newState;
    product.isAllBranches = this.branches.length > 0 && this.branches.every(b => product.assignedBranchMap[b.Branch_Code]);
    this.safeDetectChanges();

    // Auto-save immediately
    this.saveSingleProduct(product, () => {
      // Revert if API fails
      product.assignedBranchMap[branchCode] = prevState;
      product.isAllBranches = this.branches.length > 0 && this.branches.every(b => product.assignedBranchMap[b.Branch_Code]);
      this.safeDetectChanges();
    });
  }

  toggleRowAllBranches(product: ProductTransferRow): void {
    const prevMap = { ...product.assignedBranchMap };
    const prevAll = product.isAllBranches;
    const newState = !product.isAllBranches;

    product.isAllBranches = newState;
    this.branches.forEach(b => {
      product.assignedBranchMap[b.Branch_Code] = newState;
    });
    this.safeDetectChanges();

    // Auto-save immediately
    this.saveSingleProduct(product, () => {
      product.assignedBranchMap = prevMap;
      product.isAllBranches = prevAll;
      this.safeDetectChanges();
    });
  }

  // ── Column Bulk Toggles (Immediate Auto-Save) ──────────────────────────────
  isBranchAllChecked(branchCode: string): boolean {
    if (this.filteredProducts.length === 0) return false;
    return this.filteredProducts.every(p => p.assignedBranchMap[branchCode]);
  }

  isBranchIndeterminate(branchCode: string): boolean {
    if (this.filteredProducts.length === 0) return false;
    const checkedCount = this.filteredProducts.filter(p => p.assignedBranchMap[branchCode]).length;
    return checkedCount > 0 && checkedCount < this.filteredProducts.length;
  }

  toggleColumnBranch(branchCode: string): void {
    const targetState = !this.isBranchAllChecked(branchCode);
    this.filteredProducts.forEach(p => {
      p.assignedBranchMap[branchCode] = targetState;
      p.isAllBranches = this.branches.length > 0 && this.branches.every(b => p.assignedBranchMap[b.Branch_Code]);
    });
    this.safeDetectChanges();

    // Auto-save all affected products immediately
    this.saveProductsBulk(this.filteredProducts);
  }

  // ── Global Actions (Immediate Auto-Save) ───────────────────────────────────
  enableAllVisible(): void {
    this.filteredProducts.forEach(p => {
      this.branches.forEach(b => {
        p.assignedBranchMap[b.Branch_Code] = true;
      });
      p.isAllBranches = true;
    });
    this.safeDetectChanges();
    this.saveProductsBulk(this.filteredProducts, 'All visible products enabled');
  }

  disableAllVisible(): void {
    this.filteredProducts.forEach(p => {
      this.branches.forEach(b => {
        p.assignedBranchMap[b.Branch_Code] = false;
      });
      p.isAllBranches = false;
    });
    this.safeDetectChanges();
    this.saveProductsBulk(this.filteredProducts, 'All visible products disabled');
  }

  // ── Counts & Metrics ───────────────────────────────────────────────────────
  getBranchProductCount(branchCode: string): number {
    return this.allProducts.filter(p => p.assignedBranchMap[branchCode]).length;
  }

  // ── Pagination ─────────────────────────────────────────────────────────────
  get paginatedProducts(): ProductTransferRow[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredProducts.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredProducts.length / this.pageSize));
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.safeDetectChanges();
    }
  }

  // ── Auto-Save Core Methods ─────────────────────────────────────────────────
  private getProductBranchString(product: ProductTransferRow): string {
    if (product.isAllBranches) return 'ALL';
    const activeBranchCodes = this.branches
      .filter(b => product.assignedBranchMap[b.Branch_Code])
      .map(b => b.Branch_Code);
    return activeBranchCodes.length > 0 ? activeBranchCodes.join(',') : 'NONE';
  }

  private saveSingleProduct(product: ProductTransferRow, onErrorCallback?: () => void): void {
    const branchStr = this.getProductBranchString(product);
    this.productTransferService.bulkSaveBranchMapping({
      Mappings: [{ Product_Code: product.Product_Code, Branch_Codes: branchStr }],
      Updated_By: 'admin'
    }).subscribe({
      next: (res: any) => {
        if (res && (res.status === false || res.Status === false)) {
          this.toastService.error('Product Transfer', res.message || 'Failed to save changes.');
          if (onErrorCallback) onErrorCallback();
        } else {
          product.Mapped_Branches = branchStr;
        }
      },
      error: (err: any) => {
        console.error('Auto-save error:', err);
        this.toastService.error('Product Transfer', 'Failed to auto-save.');
        if (onErrorCallback) onErrorCallback();
      }
    });
  }

  private saveProductsBulk(products: ProductTransferRow[], successMsg?: string): void {
    if (!products || products.length === 0) return;

    this.saving = true;
    this.safeDetectChanges();

    const mappings = products.map(p => ({
      Product_Code: p.Product_Code,
      Branch_Codes: this.getProductBranchString(p)
    }));

    this.productTransferService.bulkSaveBranchMapping({
      Mappings: mappings,
      Updated_By: 'admin'
    }).pipe(
      finalize(() => {
        this.saving = false;
        this.safeDetectChanges();
      })
    ).subscribe({
      next: (res: any) => {
        if (res && (res.status === false || res.Status === false)) {
          this.toastService.error('Product Transfer', res.message || 'Failed to save changes.');
        } else {
          products.forEach(p => {
            p.Mapped_Branches = this.getProductBranchString(p);
          });
          const msg = successMsg || `Updated ${products.length} products successfully!`;
          this.toastService.success('Product Transfer', msg);
        }
      },
      error: (err: any) => {
        console.error('Bulk auto-save error:', err);
        this.toastService.error('Product Transfer', 'Failed to auto-save.');
      }
    });
  }
}
