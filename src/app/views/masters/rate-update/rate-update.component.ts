import { Component, OnInit, OnDestroy, ChangeDetectorRef } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { Subscription, forkJoin } from "rxjs";
import { finalize } from "rxjs/operators";
import { RateUpdateService } from "./rate-update.service";
import { BranchService } from "../branch/branch.service";
import { CategoryService } from "../category/category.service";
import { CounterService } from "../counter/counter.service";
import { ProductGroupService } from "../product-group/product-group.service";
import { ToastService } from "../../../shared/services/toast.service";
import { CommonPageHeaderComponent } from "../../../shared/components/common-page-header/common-page-header.component";
import { RateProductRow, AREA_TYPES } from "./models/rate-update.model";

@Component({
  selector: "app-rate-update",
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent],
  templateUrl: "./rate-update.component.html",
  styleUrls: ["./rate-update.component.scss"]
})
export class RateUpdateComponent implements OnInit, OnDestroy {

  // ── Data ──────────────────────────────────────────────────────────────────
  allProducts: RateProductRow[] = [];
  filteredProducts: RateProductRow[] = [];
  branches: any[] = [];
  categories: any[] = [];
  counters: any[] = [];
  productGroups: any[] = [];
  areaTypes = AREA_TYPES;

  // ── Filters & Options ──────────────────────────────────────────────────────
  selectedBranches: string[] = [];
  selectedOutlet: string = "all";
  applyToTarget: "selected" | "all" = "selected";
  selectedCategory: string = "";
  selectedProductGroup: string = "";
  selectedAreaType: string = "DINE_IN";
  searchQuery: string = "";

  // ── Rules Form State ──────────────────────────────────────────────────────
  updateType: "increase" | "decrease" | "set" = "increase";
  updateValue: number = 0;
  updateUnit: "amount" | "percent" = "amount";
  roundOff: number = 0; // 0: Exact, 1: Nearest 1, 5: Nearest 5, 10: Nearest 10, -1: Ceil, -2: Floor

  setUpdateUnit(unit: "amount" | "percent"): void {
    if (this.updateUnit !== unit) {
      this.updateUnit = unit;
      this.recalculateAllPreview();
      this.cdr.detectChanges();
    }
  }

  // ── Pagination ─────────────────────────────────────────────────────────────
  currentPage: number = 1;
  pageSize: number = 50;

  // ── State ──────────────────────────────────────────────────────────────────
  loading: boolean = false;
  saving: boolean = false;
  selectAll: boolean = true;
  branchDropdownOpen: boolean = false;
  showResetConfirmModal: boolean = false;

  private sub?: Subscription;
  private currentCashierName: string = "admin";

  constructor(
    private rateUpdateService: RateUpdateService,
    private branchService: BranchService,
    private categoryService: CategoryService,
    private counterService: CounterService,
    private productGroupService: ProductGroupService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    try {
      const raw = sessionStorage.getItem("sessionData");
      if (raw) {
        const session = JSON.parse(raw);
        if (session?.Branch_Code) this.selectedBranches = [session.Branch_Code];
        this.currentCashierName = session?.Employee_Name || session?.User_Name || "admin";
      }
    } catch { }

    // If branch is known from session, fetch rates immediately in parallel
    if (this.selectedBranches.length > 0) {
      this.loadRates();
    }

    forkJoin({
      branches: this.branchService.getBranches(),
      categories: this.categoryService.getCategories(),
      counters: this.counterService.getCounters(),
      groups: this.productGroupService.getGroups()
    }).subscribe({
      next: (res: any) => {
        this.branches = (res.branches?.data || []).filter((b: any) => b.Is_Active === "A");
        this.categories = (res.categories?.data || []).filter((c: any) => c.Is_Active === "A");
        this.counters = (res.counters?.data || []).filter((c: any) => c.Is_Active === "A");
        this.productGroups = (res.groups?.data || []).filter((g: any) => g.Is_Active === "A");
        if (this.branches.length > 0 && this.selectedBranches.length === 0) {
          this.selectedBranches = [this.branches[0].Branch_Code];
          this.loadRates();
        }
        this.cdr.detectChanges();
      },
      error: () => this.toastService.show("error", "Failed to load branches, categories and counters")
    });
  }

  onCategoryChange(): void {
    this.selectedProductGroup = "";
    if (this.selectedCategory) {
      this.productGroupService.getGroupsByCategory(this.selectedCategory).subscribe({
        next: (res: any) => {
          this.productGroups = (res?.data || []).filter((g: any) => g.Is_Active === "A");
          this.cdr.detectChanges();
        },
        error: () => {
          this.productGroups = [];
        }
      });
    } else {
      this.productGroupService.getGroups().subscribe({
        next: (res: any) => {
          this.productGroups = (res?.data || []).filter((g: any) => g.Is_Active === "A");
          this.cdr.detectChanges();
        }
      });
    }
    this.applyFilters();
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  // ── Helper ────────────────────────────────────────────────────────────────
  getBaseRate(p: RateProductRow): number {
    if (!p) return 0;
    if (this.selectedAreaType === "TAKEAWAY") {
      return (p.Master_Takeaway_Price != null && Number(p.Master_Takeaway_Price) > 0)
        ? Number(p.Master_Takeaway_Price)
        : (Number(p.Base_Price) || 0);
    } else if (this.selectedAreaType === "ZOMATO") {
      return (p.Master_Zomato_Price != null && Number(p.Master_Zomato_Price) > 0)
        ? Number(p.Master_Zomato_Price)
        : (Number(p.Base_Price) || 0);
    } else if (this.selectedAreaType === "SWIGGY") {
      return (p.Master_Swiggy_Price != null && Number(p.Master_Swiggy_Price) > 0)
        ? Number(p.Master_Swiggy_Price)
        : (Number(p.Base_Price) || 0);
    }
    return Number(p.Base_Price) || 0;
  }

  private getVal(obj: any, ...keys: string[]): any {
    if (!obj) return null;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null) return obj[k];
      const lowerKey = k.toLowerCase();
      for (const prop of Object.keys(obj)) {
        if (prop.toLowerCase() === lowerKey && obj[prop] !== undefined && obj[prop] !== null) {
          return obj[prop];
        }
      }
    }
    return null;
  }

  // ── Load Products + Rates ──────────────────────────────────────────────────
  loadRates(): void {
    if (!this.selectedBranches.length) {
      this.toastService.show("error", "Please select at least one branch");
      return;
    }
    this.loading = true;
    this.allProducts = [];
    this.filteredProducts = [];

    const mainBranch = this.selectedBranches[0];
    this.sub = this.rateUpdateService.getRateList(mainBranch)
      .pipe(finalize(() => { this.loading = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (res: any) => {
          const rows: any[] = Array.isArray(res?.data) ? res.data : [];
          this.allProducts = rows.map(r => {
            const basePrice = Number(this.getVal(r, 'Base_Price', 'Selling_Price', 'selling_price', 'BasePrice', 'sellingPrice', 'Price')) || 0;
            const masterTakeaway = Number(this.getVal(r, 'Master_Takeaway_Price', 'master_takeaway_price', 'MasterTakeawayPrice', 'Takeaway_Price', 'takeaway_price', 'TakeawayPrice', 'TakeAway_Price')) || basePrice;
            const masterZomato = Number(this.getVal(r, 'Master_Zomato_Price', 'master_zomato_price', 'MasterZomatoPrice', 'Zomato_Price', 'zomato_price', 'ZomatoPrice')) || basePrice;
            const masterSwiggy = Number(this.getVal(r, 'Master_Swiggy_Price', 'master_swiggy_price', 'MasterSwiggyPrice', 'Swiggy_Price', 'swiggy_price', 'SwiggyPrice')) || basePrice;

            const allPrice = this.getVal(r, 'All_Price', 'all_price', 'AllPrice');
            const dineInPrice = this.getVal(r, 'DineIn_Price', 'dinein_price', 'DineInPrice');
            const takeawayPrice = this.getVal(r, 'Branch_Takeaway_Price', 'branch_takeaway_price', 'Takeaway_Price', 'takeaway_price', 'TakeawayPrice', 'TakeAway_Price');
            const deliveryPrice = this.getVal(r, 'Delivery_Price', 'delivery_price', 'DeliveryPrice');
            const zomatoPrice = this.getVal(r, 'Branch_Zomato_Price', 'branch_zomato_price', 'Zomato_Price', 'zomato_price', 'ZomatoPrice');
            const swiggyPrice = this.getVal(r, 'Branch_Swiggy_Price', 'branch_swiggy_price', 'Swiggy_Price', 'swiggy_price', 'SwiggyPrice');

            let currentRate = basePrice;
            if (this.selectedAreaType === "ALL") {
              currentRate = (allPrice != null && Number(allPrice) > 0) ? Number(allPrice) : basePrice;
            } else if (this.selectedAreaType === "DINE_IN") {
              currentRate = (dineInPrice != null && Number(dineInPrice) > 0) ? Number(dineInPrice) : basePrice;
            } else if (this.selectedAreaType === "TAKEAWAY") {
              currentRate = (takeawayPrice != null && Number(takeawayPrice) > 0) ? Number(takeawayPrice) : masterTakeaway;
            } else if (this.selectedAreaType === "ZOMATO") {
              currentRate = (zomatoPrice != null && Number(zomatoPrice) > 0) ? Number(zomatoPrice) : masterZomato;
            } else if (this.selectedAreaType === "SWIGGY") {
              currentRate = (swiggyPrice != null && Number(swiggyPrice) > 0) ? Number(swiggyPrice) : masterSwiggy;
            }

            return {
              Product_Code:          this.getVal(r, 'Product_Code', 'product_code', 'ProductCode') || '',
              Barcode:               this.getVal(r, 'Barcode', 'barcode') || '',
              Product_Name:          this.getVal(r, 'Product_Name', 'product_name', 'ProductName') || '',
              Short_Name:            this.getVal(r, 'Short_Name', 'short_name', 'ShortName') || '',
              Category_Code:         this.getVal(r, 'Category_Code', 'category_code', 'CategoryCode') || '',
              Category_Name:         this.getVal(r, 'Category_Name', 'category_name', 'CategoryName') || 'General',
              UOM_Name:              this.getVal(r, 'UOM_Name', 'uom_name', 'UomName', 'UOM') || 'NOS',
              Base_Price:            basePrice,
              Master_Takeaway_Price: masterTakeaway,
              Master_Zomato_Price:   masterZomato,
              Master_Swiggy_Price:   masterSwiggy,
              All_Price:             allPrice != null ? Number(allPrice) : null,
              DineIn_Price:          dineInPrice != null ? Number(dineInPrice) : null,
              Takeaway_Price:        takeawayPrice != null ? Number(takeawayPrice) : null,
              Delivery_Price:        deliveryPrice != null ? Number(deliveryPrice) : null,
              Zomato_Price:          zomatoPrice != null ? Number(zomatoPrice) : null,
              Swiggy_Price:          swiggyPrice != null ? Number(swiggyPrice) : null,
              Has_All_Rate:          (allPrice != null ? 'Y' : 'N') as any,
              Has_DineIn_Rate:       (dineInPrice != null ? 'Y' : 'N') as any,
              Has_Takeaway_Rate:     (takeawayPrice != null ? 'Y' : 'N') as any,
              Has_Delivery_Rate:     (deliveryPrice != null ? 'Y' : 'N') as any,
              Has_Zomato_Rate:       (zomatoPrice != null ? 'Y' : 'N') as any,
              Has_Swiggy_Rate:       (swiggyPrice != null ? 'Y' : 'N') as any,
              Updated_By:            this.getVal(r, 'Updated_By', 'updated_by') || '',
              Updated_On:            this.getVal(r, 'Updated_On', 'updated_on') || null,
              _current_rate:         currentRate,
              _update_delta:         0,
              _new_rate:             currentRate,
              _isDirty:              false,
              _isSelected:           false,
              _isEditing:            false
            };
          });
          this.selectAll = false;
          this.recalculateAllPreview();
          this.applyFilters();
        },
        error: () => this.toastService.show("error", "Failed to load product rates from database")
      });
  }

  // ── Calculation Engine ─────────────────────────────────────────────────────
  private calculateRowRate(p: RateProductRow, delta: number): void {
    const baseForArea = this.getBaseRate(p);
    let current = baseForArea;
    if (this.selectedAreaType === "ALL") {
      current = (p.All_Price != null && Number(p.All_Price) > 0) ? Number(p.All_Price) : baseForArea;
    } else if (this.selectedAreaType === "DINE_IN") {
      current = (p.DineIn_Price != null && Number(p.DineIn_Price) > 0) ? Number(p.DineIn_Price) : baseForArea;
    } else if (this.selectedAreaType === "TAKEAWAY") {
      current = (p.Takeaway_Price != null && Number(p.Takeaway_Price) > 0) ? Number(p.Takeaway_Price) : baseForArea;
    } else if (this.selectedAreaType === "ZOMATO") {
      current = (p.Zomato_Price != null && Number(p.Zomato_Price) > 0) ? Number(p.Zomato_Price) : baseForArea;
    } else if (this.selectedAreaType === "SWIGGY") {
      current = (p.Swiggy_Price != null && Number(p.Swiggy_Price) > 0) ? Number(p.Swiggy_Price) : baseForArea;
    }

    p._current_rate = current;

    // Use top delta if provided (> 0), otherwise preserve row's existing delta if selected
    const effectiveDelta = delta > 0 ? delta : (p._isSelected ? (Number(p._update_delta) || 0) : 0);

    if (p._isSelected && effectiveDelta > 0) {
      p._update_delta = effectiveDelta;
      let newPrice = current;

      if (this.updateType === "set") {
        newPrice = effectiveDelta;
      } else if (this.updateType === "increase") {
        if (this.updateUnit === "percent") {
          newPrice = current + (current * (effectiveDelta / 100));
        } else {
          newPrice = current + effectiveDelta;
        }
      } else if (this.updateType === "decrease") {
        if (this.updateUnit === "percent") {
          newPrice = Math.max(0, current - (current * (effectiveDelta / 100)));
        } else {
          newPrice = Math.max(0, current - effectiveDelta);
        }
      }

      newPrice = this.applyRoundOff(newPrice);
      p._new_rate = parseFloat(newPrice.toFixed(2));
      p._isDirty = true;
    } else if (!p._isSelected) {
      p._update_delta = 0;
      p._new_rate = current;
      p._isDirty = false;
    }
  }

  private applyRoundOff(val: number): number {
    if (isNaN(val) || val <= 0) return 0;
    const r = Number(this.roundOff);
    if (r === 1) {
      return Math.round(val);
    } else if (r === 5) {
      return Math.round(val / 5) * 5;
    } else if (r === 10) {
      return Math.round(val / 10) * 10;
    } else if (r === -1) {
      return Math.ceil(val);
    } else if (r === -2) {
      return Math.floor(val);
    }
    return parseFloat(val.toFixed(2));
  }

  recalculateAllPreview(): void {
    const delta = Number(this.updateValue) || 0;
    this.allProducts.forEach(p => {
      this.calculateRowRate(p, delta);
    });
  }

  onRuleChange(): void {
    this.recalculateAllPreview();
    this.cdr.detectChanges();
  }

  onRowSelectChange(p: RateProductRow): void {
    const delta = Number(this.updateValue) || 0;
    this.calculateRowRate(p, delta);
    this.checkSelectAllState();
    this.cdr.detectChanges();
  }

  onRowDeltaChange(p: RateProductRow): void {
    const delta = Number(p._update_delta) || 0;
    let newPrice = p._current_rate;
    if (delta > 0) {
      p._isSelected = true;
      if (this.updateType === "set") {
        newPrice = delta;
      } else if (this.updateType === "increase") {
        if (this.updateUnit === "percent") {
          newPrice = p._current_rate + (p._current_rate * (delta / 100));
        } else {
          newPrice = p._current_rate + delta;
        }
      } else if (this.updateType === "decrease") {
        if (this.updateUnit === "percent") {
          newPrice = Math.max(0, p._current_rate - (p._current_rate * (delta / 100)));
        } else {
          newPrice = Math.max(0, p._current_rate - delta);
        }
      }
      newPrice = this.applyRoundOff(newPrice);
      p._isDirty = true;
    } else {
      p._isDirty = false;
      newPrice = p._current_rate;
    }
    p._new_rate = parseFloat(newPrice.toFixed(2));
    this.checkSelectAllState();
    this.cdr.detectChanges();
  }

  // ── Filters & Search ───────────────────────────────────────────────────────
  applyFilters(): void {
    let result = [...this.allProducts];
    if (this.selectedCategory) {
      result = result.filter(p => p.Category_Code === this.selectedCategory);
    }
    if (this.searchQuery?.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      result = result.filter(p =>
        (p.Product_Name && p.Product_Name.toLowerCase().includes(q)) ||
        (p.Short_Name && p.Short_Name.toLowerCase().includes(q)) ||
        (p.Barcode && String(p.Barcode).toLowerCase().includes(q)) ||
        (p.Product_Code && p.Product_Code.toLowerCase().includes(q))
      );
    }
    this.filteredProducts = result;
    this.currentPage = 1;
    this.checkSelectAllState();
    this.cdr.detectChanges();
  }

  // ── Metrics ────────────────────────────────────────────────────────────────
  get totalItemsCount(): number { return this.filteredProducts.length; }
  get totalSelectedCount(): number { return this.filteredProducts.filter(p => p._isSelected).length; }
  get toBeUpdatedCount(): number {
    return this.applyToTarget === "all" ? this.filteredProducts.length : this.totalSelectedCount;
  }

  // ── Multi-Branch Selection ─────────────────────────────────────────────────
  toggleBranch(code: string): void {
    const idx = this.selectedBranches.indexOf(code);
    if (idx > -1) {
      if (this.selectedBranches.length > 1) this.selectedBranches.splice(idx, 1);
    } else {
      this.selectedBranches.push(code);
    }
    this.loadRates();
  }

  isBranchSelected(code: string): boolean {
    return this.selectedBranches.includes(code);
  }

  get branchSelectLabel(): string {
    if (this.selectedBranches.length === 0) return "Select Branch";
    if (this.selectedBranches.length === 1) {
      const b = this.branches.find(x => x.Branch_Code === this.selectedBranches[0]);
      return b ? b.Branch_Name : this.selectedBranches[0];
    }
    return `${this.selectedBranches.length} Selected`;
  }

  // ── Selection & Area Toggles ───────────────────────────────────────────────
  toggleSelectAll(): void {
    const delta = Number(this.updateValue) || 0;
    this.filteredProducts.forEach(p => {
      p._isSelected = this.selectAll;
      this.calculateRowRate(p, delta);
    });
    this.cdr.detectChanges();
  }

  checkSelectAllState(): void {
    if (!this.filteredProducts.length) {
      this.selectAll = false;
    } else {
      this.selectAll = this.filteredProducts.every(p => p._isSelected);
    }
  }

  setApplyTo(target: "selected" | "all"): void {
    this.applyToTarget = target;
  }

  setAreaType(area: string): void {
    this.selectedAreaType = area;
    this.recalculateAllPreview();
  }

  // ── Pagination ─────────────────────────────────────────────────────────────
  get paginatedProducts(): RateProductRow[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredProducts.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.ceil(this.filteredProducts.length / this.pageSize) || 1;
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) this.currentPage = page;
  }

  // ── Save All Changes ───────────────────────────────────────────────────────
  saveAllRates(): void {
    const targets = this.applyToTarget === "all"
      ? this.filteredProducts
      : this.filteredProducts.filter(p => p._isSelected);

    if (!targets.length) {
      this.toastService.show("error", "No items selected to update");
      return;
    }

    const ratesPayload: any[] = [];
    this.selectedBranches.forEach(branchCode => {
      targets.forEach(p => {
        ratesPayload.push({
          Branch_Code: branchCode,
          Product_Code: p.Product_Code,
          Area_Type: this.selectedAreaType,
          Selling_Price: p._new_rate
        });
      });
    });

    this.saving = true;
    this.rateUpdateService.bulkUpdate(ratesPayload, this.currentCashierName)
      .pipe(finalize(() => { this.saving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.show("success", `${targets.length} item rates updated successfully!`);
            targets.forEach(p => {
              p._current_rate = p._new_rate;
              p._update_delta = 0;
              p._isDirty = false;
              p._isSelected = false;
              if (this.selectedAreaType === 'ALL') p.All_Price = p._new_rate;
              else if (this.selectedAreaType === 'DINE_IN') p.DineIn_Price = p._new_rate;
              else if (this.selectedAreaType === 'TAKEAWAY') p.Takeaway_Price = p._new_rate;
              else if (this.selectedAreaType === 'ZOMATO') p.Zomato_Price = p._new_rate;
              else if (this.selectedAreaType === 'SWIGGY') p.Swiggy_Price = p._new_rate;
            });
            this.updateValue = 0;
            this.selectAll = false;
            this.cdr.detectChanges();
          } else {
            this.toastService.show("error", res?.message || "Failed to update rates");
          }
        },
        error: () => this.toastService.show("error", "Server error while updating rates")
      });
  }

  // ── Reset to Base Price Confirmation Modal (Header Button Only) ───────────
  openResetConfirmModal(): void {
    if (this.totalSelectedCount === 0) {
      this.toastService.show("error", "Please select at least one item to reset");
      return;
    }
    this.showResetConfirmModal = true;
  }

  cancelResetModal(): void {
    this.showResetConfirmModal = false;
  }

  confirmResetToBase(): void {
    this.showResetConfirmModal = false;
    this.resetSelectedToBase();
  }

  // ── Reset to Base Price ───────────────────────────────────────────────────
  resetSelectedToBase(): void {
    const targets = this.applyToTarget === "all"
      ? this.filteredProducts
      : this.filteredProducts.filter(p => p._isSelected);

    if (!targets.length) {
      this.toastService.show("error", "No items selected to reset");
      return;
    }

    const productCodes = targets.map(p => p.Product_Code);
    const branchCode = this.selectedBranches[0] || '';

    this.saving = true;
    this.rateUpdateService.resetToBase(branchCode, productCodes, this.selectedAreaType, this.currentCashierName)
      .pipe(finalize(() => { this.saving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.show("success", `${targets.length} item(s) reset to Base Master Price successfully!`);
            targets.forEach(p => {
              const baseForArea = this.getBaseRate(p);
              p._current_rate = baseForArea;
              p._new_rate = baseForArea;
              p._update_delta = 0;
              p._isDirty = false;
              p._isSelected = false;
              if (this.selectedAreaType === 'ALL') p.All_Price = null;
              else if (this.selectedAreaType === 'DINE_IN') p.DineIn_Price = null;
              else if (this.selectedAreaType === 'TAKEAWAY') p.Takeaway_Price = null;
              else if (this.selectedAreaType === 'ZOMATO') p.Zomato_Price = null;
              else if (this.selectedAreaType === 'SWIGGY') p.Swiggy_Price = null;
            });
            this.updateValue = 0;
            this.selectAll = false;
            this.cdr.detectChanges();
          } else {
            this.toastService.show("error", res?.message || "Failed to reset rates");
          }
        },
        error: () => this.toastService.show("error", "Server error while resetting rates")
      });
  }

  resetSingleItem(p: RateProductRow): void {
    const branchCode = this.selectedBranches[0] || '';
    const baseForArea = this.getBaseRate(p);
    this.saving = true;
    this.rateUpdateService.resetToBase(branchCode, [p.Product_Code], this.selectedAreaType, this.currentCashierName)
      .pipe(finalize(() => { this.saving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.show("success", `${p.Product_Name} reset to Base Rate (₹${baseForArea})!`);
            p._current_rate = baseForArea;
            p._new_rate = baseForArea;
            p._update_delta = 0;
            p._isDirty = false;
            p._isSelected = false;
            if (this.selectedAreaType === 'ALL') p.All_Price = null;
            else if (this.selectedAreaType === 'DINE_IN') p.DineIn_Price = null;
            else if (this.selectedAreaType === 'TAKEAWAY') p.Takeaway_Price = null;
            else if (this.selectedAreaType === 'ZOMATO') p.Zomato_Price = null;
            else if (this.selectedAreaType === 'SWIGGY') p.Swiggy_Price = null;
            this.cdr.detectChanges();
          } else {
            this.toastService.show("error", res?.message || "Failed to reset rate");
          }
        },
        error: () => this.toastService.show("error", "Server error while resetting rate")
      });
  }

  saveSingleItem(p: RateProductRow): void {
    if (!this.selectedBranches.length) {
      this.toastService.show("error", "Please select a branch first");
      return;
    }

    const ratesPayload: any[] = [];
    this.selectedBranches.forEach(branchCode => {
      ratesPayload.push({
        Branch_Code: branchCode,
        Product_Code: p.Product_Code,
        Area_Type: this.selectedAreaType,
        Selling_Price: p._new_rate
      });
    });

    this.saving = true;
    this.rateUpdateService.bulkUpdate(ratesPayload, this.currentCashierName)
      .pipe(finalize(() => { this.saving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.show("success", `${p.Product_Name} rate saved successfully (₹${p._new_rate})!`);
            p._current_rate = p._new_rate;
            p._update_delta = 0;
            p._isDirty = false;
            p._isSelected = false;
            if (this.selectedAreaType === 'ALL') p.All_Price = p._new_rate;
            else if (this.selectedAreaType === 'DINE_IN') p.DineIn_Price = p._new_rate;
            else if (this.selectedAreaType === 'TAKEAWAY') p.Takeaway_Price = p._new_rate;
            else if (this.selectedAreaType === 'ZOMATO') p.Zomato_Price = p._new_rate;
            else if (this.selectedAreaType === 'SWIGGY') p.Swiggy_Price = p._new_rate;
            this.cdr.detectChanges();
          } else {
            this.toastService.show("error", res?.message || "Failed to save rate");
          }
        },
        error: () => this.toastService.show("error", "Server error while saving rate")
      });
  }

  trackByCode(_: number, p: RateProductRow): string { return p.Product_Code; }
}
