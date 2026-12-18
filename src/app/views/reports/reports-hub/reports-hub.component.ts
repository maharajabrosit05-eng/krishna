import { Component, OnInit, inject, ElementRef, ViewChild, HostListener, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { BranchSettingsService } from '../../settings/branch-settings.service';
import { FeatureAccessService } from '../../../core/services/feature-access.service';
import { ReportsService } from '../reports.service';
import { FlatpickrDirective } from '../../../shared/directives/flatpickr.directive';
import { BranchService } from '../../masters/branch/branch.service';
import { CounterService } from '../../masters/counter/counter.service';
import { ShiftService } from '../../masters/shift/shift.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ReportItem, ReportSection, ReportCategoryTab } from './models/reports-hub.model';

export type { ReportItem, ReportSection } from './models/reports-hub.model';

@Component({
  selector: 'app-reports-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, FlatpickrDirective],
  templateUrl: './reports-hub.component.html',
  styleUrls: ['./reports-hub.component.scss']
})
export class ReportsHubComponent implements OnInit {
  public authService = inject(AuthService);
  public router = inject(Router);
  private branchSettingsService = inject(BranchSettingsService);
  private featureAccessService = inject(FeatureAccessService);
  private reportsService = inject(ReportsService);
  private branchService = inject(BranchService);
  private counterService = inject(CounterService);
  private shiftService = inject(ShiftService);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('searchInput') searchInputRef!: ElementRef<HTMLInputElement>;

  searchQuery = '';
  activeCategory = 'all';
  toastMessage: string | null = null;
  private toastTimeout: any;

  isAdmin = false;
  selectedBranchCode = '';
  selectedTill = 'ALL';
  selectedShiftCode = 'ALL';
  fromDate = '';
  toDate = '';
  activeBranchName = '';
  activeTillName = '';
  activeShiftName = '';

  branches: any[] = [];
  counters: any[] = [];
  shifts: any[] = [];

  categories: ReportCategoryTab[] = [
    { tag: 'all', label: 'All' },
    { tag: 'sales', label: 'Sales Reports' },
    // { tag: 'operations', label: 'Operations' },
    { tag: 'tax', label: 'Tax & Compliance' },
    { tag: 'inventory', label: 'Inventory & Stock' }
  ];

  sections: ReportSection[] = [];

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
      event.preventDefault();
      this.searchInputRef?.nativeElement?.focus();
      this.searchInputRef?.nativeElement?.select();
    }
  }

  get isCounterShiftEnabled(): boolean {
    return this.branchSettingsService.isCounterShiftSessionEnabled(this.selectedBranchCode || undefined);
  }

  ngOnInit(): void {
    this.isAdmin = this.authService.isAdmin();
    this.reportsService.initFilters(this.isAdmin);

    this.selectedBranchCode = this.reportsService.selectedBranchCode;
    this.selectedTill = this.reportsService.selectedTillCode;
    this.selectedShiftCode = this.reportsService.selectedShiftCode;
    this.fromDate = this.reportsService.fromDate;
    this.toDate = this.reportsService.toDate;
    this.activeBranchName = this.reportsService.getStoredBranchName() || 'Main Branch';
    this.activeTillName = this.reportsService.getStoredTillName() || 'Main Counter';
    this.activeShiftName = 'All Shifts';

    this.initSections();
    this.loadBranches();
  }

  private initSections(): void {
    this.sections = [
      {
        number: 1,
        title: 'Sales Reports',
        subtitle: 'Sales, payments, and exception insights',
        code: 'sales',
        categoryTag: 'sales',
        items: [
          {
            id: 'bill-wise',
            name: 'Bill-wise Report',
            description: 'Detailed invoice listing and payment status',
            category: 'sales',
            active: true,
            searchKeywords: 'bill wise report invoice list bill number cashier settle'
          },
          {
            id: 'sales-summary',
            name: 'Sales Summary',
            description: 'Aggregated sales totals and daily metrics',
            category: 'sales',
            active: true,
            searchKeywords: 'sales summary daily sales total revenue net amount tax count'
          },
          // {
          //   id: 'executive-summary',
          //   name: 'Executive Sales Summary',
          //   description: 'Executive overview of revenue & collections',
          //   category: 'sales',
          //   active: true,
          //   searchKeywords: 'executive summary management snapshot high level revenue collection'
          // },
          {
            id: 'item-wise',
            name: 'Item-wise Report',
            description: 'Item-level sales volume and turnover',
            category: 'sales',
            active: true,
            searchKeywords: 'item wise report dish food menu product quantity amount'
          },
          {
            id: 'category-wise',
            name: 'Category-wise Report',
            description: 'Menu and category group sales breakdown',
            category: 'sales',
            active: true,
            searchKeywords: 'category wise report menu group department sales'
          },
          {
            id: 'day-summary',
            name: 'Day Summary',
            description: 'Date-wise sales trends and daily audit',
            category: 'sales',
            active: true,
            searchKeywords: 'day summary date wise daily trend audit history'
          },
          {
            id: 'order-type',
            name: 'Order Type Report',
            description: 'Dine-in, takeaway and delivery splits',
            category: 'sales',
            active: true,
            searchKeywords: 'order type dine in takeaway parcel delivery swiggy zomato channel'
          },
          {
            id: 'top-products',
            name: 'Top Products',
            description: 'Fast-moving dishes and high margin items',
            category: 'sales',
            active: true,
            searchKeywords: 'top products best seller fast moving popular ranking'
          },
          {
            id: 'collection',
            name: 'Payment Collection',
            description: 'Settlements and cashier handovers',
            category: 'sales',
            active: true,
            searchKeywords: 'collection payment settlement cashier handover cash drawer'
          },
          {
            id: 'mode-breakup',
            name: 'Payment Mode Breakup',
            description: 'Cash, UPI, Card and Other mode breakdown',
            category: 'sales',
            active: true,
            searchKeywords: 'payment mode breakup cash upi card other credit'
          },
          {
            id: 'cancelled-bills',
            name: 'Cancelled Bills',
            description: 'Void orders and cancellation audit trail',
            category: 'sales',
            active: true,
            searchKeywords: 'cancelled bills void orders delete cancellation audit reason'
          },
          {
            id: 'hourly-trend',
            name: 'Hourly Sales',
            description: 'Peak order hours and customer traffic trends',
            category: 'sales',
            active: true,
            searchKeywords: 'hourly sales hourly trend peak hours sales rush traffic time'
          }
          /* Bakery Mode: Table-wise Revenue & Operations (KOT) reports commented out
          ,{
            id: 'table-revenue',
            name: 'Table-wise Revenue',
            description: 'Table turnover rates and occupancy earnings',
            category: 'sales',
            active: true,
            searchKeywords: 'table revenue floor occupancy turnover dining area'
          }
          */
        ]
      },
      /*
      {
        number: 2,
        title: 'Operations Reports',
        subtitle: 'Daily operations and kitchen performance',
        code: 'operations',
        categoryTag: 'operations',
        items: [
          {
            id: 'kot-pending',
            name: 'KOT Pending',
            description: 'Active kitchen orders waiting to be prepared',
            category: 'operations',
            active: true,
            searchKeywords: 'kot pending kitchen orders active prep live'
          },
          {
            id: 'kot-status',
            name: 'KOT Status',
            description: 'Kitchen order ticketing lifecycle tracking',
            category: 'operations',
            active: true,
            searchKeywords: 'kot status kitchen ticket order status completed ready'
          }
        ]
      },
      */
      {
        number: 3,
        title: 'GST & Tax Compliance Reports',
        subtitle: 'Statutory GST, slab breakup & HSN summaries',
        code: 'finance',
        categoryTag: 'tax',
        items: [
          {
            id: 'gst',
            name: 'GST Report',
            description: 'Tax summary with CGST, SGST and IGST',
            category: 'finance',
            active: true,
            searchKeywords: 'gst tax report cgst sgst igst tax summary slab'
          },
          {
            id: 'gst-monthly',
            name: 'Monthly Sales GST Summary',
            description: 'Consolidated month-wise taxable turnover',
            category: 'finance',
            active: true,
            searchKeywords: 'monthly gst summary sales month return turnover'
          },
          {
            id: 'gst-invoice',
            name: 'Sales GST Invoice Report',
            description: 'B2B and B2C invoice register for filing',
            category: 'finance',
            active: true,
            searchKeywords: 'sales gst invoice b2b b2c invoice tax register'
          },
          {
            id: 'gst-breakup',
            name: 'Sales GST % Break Up Report',
            description: 'Tax slab breakdown (0%, 5%, 12%, 18%)',
            category: 'finance',
            active: true,
            searchKeywords: 'gst percent break up tax slab percentage 5% 12% 18%'
          },
          {
            id: 'gst-hsn',
            name: 'HSN Sales Details (GSTR-1)',
            description: 'HSN code summary for monthly GSTR-1 filing',
            category: 'finance',
            active: true,
            searchKeywords: 'hsn sales details gstr1 return filing hsn code turnover'
          },
          {
            id: 'gst',
            name: 'GST Tax Summary Report',
            description: 'Overall tax liability and compliance snapshot',
            category: 'finance',
            active: true,
            searchKeywords: 'gst tax summary compliance statutory input output'
          },
          {
            id: 'sales-trim',
            name: 'Turnover Adjustment',
            description: 'Calibrate cash turnover & audit sales target',
            category: 'finance',
            active: true,
            searchKeywords: 'turnover adjustment sales scale target cash trim audit quota'
          }
        ]
      },
      {
        number: 4,
        title: 'Inventory & Stock Reports',
        subtitle: 'Live stock valuation, ledger, reorder & supplier audits',
        code: 'inventory',
        categoryTag: 'inventory',
        items: [
          {
            id: 'stock-summary',
            name: 'Stock Summary',
            description: 'Live product stock, cost & retail valuation',
            category: 'inventory',
            active: true,
            searchKeywords: 'stock summary valuation current inventory balance on hand'
          },
          {
            id: 'stock-datewise',
            name: 'Stock Date Wise Report',
            description: 'Opening, Inward, Sales & Closing stock audit',
            category: 'inventory',
            active: true,
            searchKeywords: 'stock date wise opening inward sales closing movement period'
          },
          {
            id: 'stock-detailed',
            name: 'Stock Detailed Report',
            description: 'Line-by-line chronological stock audit ledger',
            category: 'inventory',
            active: true,
            searchKeywords: 'stock detailed movement ledger inward sale transaction item history'
          },
          {
            id: 'stock-report',
            name: 'Stock Report',
            description: 'In-stock, Nil stock & Negative stock operational view',
            category: 'inventory',
            active: true,
            searchKeywords: 'stock report positive nil negative status available level'
          },
          {
            id: 'stock-group',
            name: 'Group Wise',
            description: 'Category and department-wise stock valuation',
            category: 'inventory',
            active: true,
            searchKeywords: 'group wise category department stock value count products'
          },
          {
            id: 'stock-supplier',
            name: 'Supplier Wise',
            description: 'Inventory and purchase history filtered by vendor',
            category: 'inventory',
            active: true,
            searchKeywords: 'supplier wise vendor purchase stock history inward payables'
          },
          {
            id: 'stock-reorder',
            name: 'ReOrder Wise',
            description: 'Low stock alerts and critical shortage deficits',
            category: 'inventory',
            active: true,
            searchKeywords: 'reorder wise low stock alert deficit threshold minimum'
          },
          {
            id: 'stock-reorder-product',
            name: 'Reorder Product',
            description: 'Purchase order replenishment recommendations',
            category: 'inventory',
            active: true,
            searchKeywords: 'reorder product purchase order suggestion replenishment buy po'
          }
        ]
      }
    ];
  }

  setCategory(tag: string): void {
    this.activeCategory = tag;
  }

  /** List re-render aagaama irukka (click miss aagaadhu) */
  trackBySection = (_: number, sec: any) => sec?.number ?? sec?.title;
  trackByReportItem = (_: number, item: any) => (item?.category || '') + '/' + (item?.id || item?.title);

  get visibleSections(): ReportSection[] {
    const q = this.searchQuery.toLowerCase().trim();

    return this.sections
      .filter(sec => {
        if (q) return true; // Global search across all categories
        if (this.activeCategory === 'all') return true;
        return sec.categoryTag === this.activeCategory;
      })
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          if (!this.featureAccessService.canAccessReport(item.id)) {
            return false;
          }
          if (!q) return true;
          return (
            item.name.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            (item.searchKeywords && item.searchKeywords.toLowerCase().includes(q)) ||
            sec.title.toLowerCase().includes(q)
          );
        });

        return {
          ...sec,
          items: filteredItems
        };
      })
      .filter(sec => sec.items.length > 0);
  }

  get totalModulesCount(): number {
    return this.visibleSections.reduce((sum, sec) => sum + sec.items.length, 0);
  }

  loadBranches(): void {
    this.branchService.getBranches().subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.branches = list.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');

        if (!this.selectedBranchCode && this.branches.length > 0) {
          const stored = this.reportsService.getStoredBranchCode();
          this.selectedBranchCode = stored || this.branches[0]?.Branch_Code;
          this.reportsService.selectedBranchCode = this.selectedBranchCode;
        }

        const found = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
        if (found) {
          this.activeBranchName = found.Branch_Name;
        }

        this.loadCounters();
        this.loadShifts();
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadCounters();
        this.loadShifts();
        this.cdr.detectChanges();
      }
    });
  }

  loadCounters(): void {
    this.counterService.getCounters(this.selectedBranchCode).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.counters = list.filter((c: any) => !this.selectedBranchCode || this.selectedBranchCode === 'ALL' || c.Branch_Code === this.selectedBranchCode);

        if (!this.isAdmin) {
          const storedTill = this.reportsService.getStoredTillCode();
          this.selectedTill = storedTill;
          this.reportsService.selectedTillCode = storedTill;
          const foundTill = this.counters.find(x => (x.Counter_Code || x.Till_Code) === storedTill);
          if (foundTill) {
            this.activeTillName = foundTill.Counter_Name || foundTill.Counter_Code;
          }
        } else if (this.selectedTill && this.selectedTill !== 'ALL') {
          const foundTill = this.counters.find(x => (x.Counter_Code || x.Till_Code) === this.selectedTill);
          if (foundTill) {
            this.activeTillName = foundTill.Counter_Name || foundTill.Counter_Code;
          }
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.counters = [];
        this.cdr.detectChanges();
      }
    });
  }

  loadShifts(): void {
    this.shiftService.getShifts(this.selectedBranchCode).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.shifts = list.filter((s: any) => s.Is_Active === 'Y' || s.Is_Active === 'A');

        if (!this.isAdmin) {
          const storedShift = this.reportsService.getStoredShiftCode();
          this.selectedShiftCode = storedShift;
          this.reportsService.selectedShiftCode = storedShift;
          const foundShift = this.shifts.find(x => x.Shift_Code === storedShift);
          if (foundShift) {
            this.activeShiftName = foundShift.Shift_Name;
          }
        } else if (this.selectedShiftCode && this.selectedShiftCode !== 'ALL') {
          const foundShift = this.shifts.find(x => x.Shift_Code === this.selectedShiftCode);
          if (foundShift) {
            this.activeShiftName = foundShift.Shift_Name;
          }
        } else {
          this.activeShiftName = 'All Shifts';
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.shifts = [];
        this.cdr.detectChanges();
      }
    });
  }

  onBranchChange(): void {
    this.reportsService.selectedBranchCode = this.selectedBranchCode;
    const b = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
    if (b) this.activeBranchName = b.Branch_Name;
    else if (this.selectedBranchCode === 'ALL') this.activeBranchName = 'All Branches';
    if (this.isAdmin) {
      this.selectedTill = 'ALL';
      this.reportsService.selectedTillCode = 'ALL';
      this.activeTillName = 'All Counters';
      this.selectedShiftCode = 'ALL';
      this.reportsService.selectedShiftCode = 'ALL';
      this.activeShiftName = 'All Shifts';
    }
    this.loadCounters();
    this.loadShifts();
  }

  onTillChange(): void {
    this.reportsService.selectedTillCode = this.selectedTill;
    if (this.selectedTill === 'ALL') {
      this.activeTillName = 'All Counters';
    } else {
      const c = this.counters.find(x => (x.Counter_Code || x.Till_Code) === this.selectedTill);
      if (c) this.activeTillName = c.Counter_Name || c.Counter_Code;
    }
  }

  onShiftChange(): void {
    this.reportsService.selectedShiftCode = this.selectedShiftCode;
    if (this.selectedShiftCode === 'ALL') {
      this.activeShiftName = 'All Shifts';
    } else {
      const s = this.shifts.find(x => x.Shift_Code === this.selectedShiftCode);
      if (s) this.activeShiftName = s.Shift_Name;
    }
  }

  onHubDateChange(which: 'from' | 'to'): void {
    if (this.fromDate && this.toDate && this.toDate < this.fromDate) {
      if (which === 'from') this.toDate = this.fromDate; else this.fromDate = this.toDate;
    }
    this.onDateChange();
  }

  onDateChange(): void {
    this.reportsService.fromDate = this.fromDate;
    this.reportsService.toDate = this.toDate;
  }

  navigateToReport(category: string, subcategoryId: string, active: boolean): void {
    if (!active) {
      this.showToast('This report is not yet active in POS frontend.');
      return;
    }
    // Sync current filters into shared state before navigating
    this.reportsService.selectedBranchCode = this.selectedBranchCode;
    this.reportsService.selectedTillCode = this.selectedTill;
    this.reportsService.selectedShiftCode = this.selectedShiftCode;
    this.reportsService.fromDate = this.fromDate;
    this.reportsService.toDate = this.toDate;

    this.router.navigate([`/reports/${category}/${subcategoryId}`]);
  }

  goBack(): void {
    if (this.isAdmin) {
      this.router.navigate(['/dashboard']);
    } else {
      this.router.navigate(['/pos']);
    }
  }

  showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toastMessage = null;
    }, 2800);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchInputRef?.nativeElement?.focus();
  }

  refreshFilters(): void {
    this.loadBranches();
    this.showToast('Reports filter refreshed');
  }

  /** Card icon tile-ku 2 ezhuthu: "CHART OF ACCOUNTS" -> "CA" */
  itemInitials(name: string): string {
    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !['OF', 'AND', 'THE', '&'].includes(w.toUpperCase()));
    if (words.length === 0) return '•';
    if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }
}
