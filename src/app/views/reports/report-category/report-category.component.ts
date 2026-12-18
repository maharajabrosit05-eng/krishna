import {
  Component, OnInit, OnDestroy, AfterViewInit, inject,
  ChangeDetectorRef, ChangeDetectionStrategy, HostListener
} from '@angular/core';
import { fyDefaultDate, getSelectedFinancialYear } from '../../../core/financial-year/financial-year.context';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { ReportsService } from '../reports.service';
import { BranchService } from '../../masters/branch/branch.service';
import { CounterService } from '../../masters/counter/counter.service';
import { ShiftService } from '../../masters/shift/shift.service';
import { AuthService } from '../../../core/auth/auth.service';
import { DataTableComponent, TableColumn, TableFooterSummary } from '../../../shared/components/data-table/data-table.component';
import { FlatpickrDirective } from '../../../shared/directives/flatpickr.directive';
import { PrintAgentService } from '../../../shared/services/print-agent.service';
import { ReceiptPrinterSettingService } from '../../settings/receipt-printer-setting/receipt-printer-setting.service';
import { ToastService } from '../../../shared/services/toast.service';
import { BranchSettingsService } from '../../settings/branch-settings.service';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { SubcategoryConfig } from './models/report-category.model';
@Component({
  selector: 'app-report-category',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [CommonModule, FormsModule, DataTableComponent, FlatpickrDirective],
  templateUrl: './report-category.component.html',
  styleUrls: ['./report-category.component.scss']
})
export class ReportCategoryComponent implements OnInit, OnDestroy, AfterViewInit {

  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private reportsSvc = inject(ReportsService);
  private branchSvc = inject(BranchService);
  private counterService = inject(CounterService);
  private shiftService = inject(ShiftService);
  private authService = inject(AuthService);
  private printAgentService = inject(PrintAgentService);
  private receiptPrinterSettingService = inject(ReceiptPrinterSettingService);
  private toastService = inject(ToastService);
  private branchSettingsService = inject(BranchSettingsService);
  private location = inject(Location);
  private router = inject(Router);

  goBack(): void {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigate(['/reports']);
    }
  }

  // ─── State ────────────────────────────────────────────────────────────────
  categoryCode: string = '';
  activeSubcategory: string = '';
  activeReportName: string = 'Report';

  fromDate: string = '';
  toDate: string = '';
  selectedBranchCode: string = '';
  selectedTill: string = 'ALL';
  selectedShiftCode: string = 'ALL';
  activeBranchName: string = '';
  activeTillName: string = '';
  activeShiftName: string = '';
  isAdmin: boolean = false;

  get isCounterShiftEnabled(): boolean {
    return this.branchSettingsService.isCounterShiftSessionEnabled(this.selectedBranchCode || undefined);
  }

  branches: any[] = [];
  counters: any[] = [];
  shifts: any[] = [];
  tableData: any[] = [];
  tableColumns: TableColumn[] = [];
  loading: boolean = false;
  showExportMenu: boolean = false;

  categorySearchText: string = '';
  salesSummarySearchText: string = '';
  allCategoriesExpanded: boolean = false;
  executiveSummaryData: any = null;
  salesDaySummaryTax: number = 0;
  salesDaySummarySubTotal: number = 0;
  salesDaySummaryNetRevenue: number = 0;
  salesExecDiscount: number = 0;
  salesExecRoundOff: number = 0;
  salesExecChargesAdj: number = 0;
  salesFooterSummary: TableFooterSummary | null = null;
  categoryDisplayLimit: number = 60;

  // Executive Summary accordion state
  sec1Expanded: boolean = true;
  sec2Expanded: boolean = true;
  sec3Expanded: boolean = true;
  sec4Expanded: boolean = true;
  allExecutiveExpanded: boolean = true;

  // ─── Sales Turnover Adjustment State ──────────────────────────────────────
  salesTrimPercentage: number = 50;
  salesTrimData: any = null;
  salesTrimLoading: boolean = false;
  salesTrimSearchText: string = '';
  showTrimConfirmModal: boolean = false;
  isApplyingTrim: boolean = false;
  trimFeedbackMessage: string = '';
  trimFeedbackType: 'success' | 'danger' = 'success';

  private configs: Record<string, SubcategoryConfig[]> = {};
  private subs = new Subscription();

  // ─── Lifecycle ────────────────────────────────────────────────────────────
  ngOnInit(): void {
    this.buildConfigs();

    this.isAdmin = this.authService.isAdmin();
    this.reportsSvc.initFilters(this.isAdmin);

    this.selectedBranchCode = this.reportsSvc.selectedBranchCode;
    this.selectedTill = this.reportsSvc.selectedTillCode;
    this.selectedShiftCode = this.reportsSvc.selectedShiftCode || 'ALL';
    this.fromDate = this.reportsSvc.fromDate;
    this.toDate = this.reportsSvc.toDate;
    this.activeBranchName = this.reportsSvc.getStoredBranchName() || 'Main Branch';
    this.activeTillName = this.reportsSvc.getStoredTillName() || 'Main Counter';
    this.activeShiftName = 'All Shifts';

    // Single reactive chain: route params → fetch branches → fetch report
    const chain$ = this.route.params.pipe(
      switchMap(params => {
        this.categoryCode = params['category'] || '';
        this.activeSubcategory = params['subcategoryId'] || '';
        this.applyColumns();
        return this.branchSvc.getBranches();
      })
    );

    this.subs.add(
      chain$.subscribe({
        next: (res: any) => {
          // Resolve branch list (handles both raw array and { data: [...] } shape)
          const list: any[] = Array.isArray(res)
            ? res
            : Array.isArray(res?.data) ? res.data : [];

          this.branches = list.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');

          // Pick default branch if not already selected
          if (!this.selectedBranchCode && this.branches.length > 0) {
            const stored = this.reportsSvc.getStoredBranchCode();
            this.selectedBranchCode = stored || this.branches[0]?.Branch_Code || '';
            this.reportsSvc.selectedBranchCode = this.selectedBranchCode;
          }

          const found = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
          if (found) {
            this.activeBranchName = found.Branch_Name;
          } else if (this.selectedBranchCode === 'ALL') {
            this.activeBranchName = 'All Branches';
          }

          this.loadCountersForBranch();
          // Fetch the actual report data
          this.fetchReportData();
        },
        error: (err: any) => {
          console.error('[ReportCategory] Branch load error:', err);
          this.loading = false;
          this.cdr.detectChanges(); // ← force UI update even on error
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  ngAfterViewInit(): void {
    if (this.activeSubcategory === 'sales-trim') {
      this.focusTrimInput();
    }
  }

  focusTrimInput(): void {
    setTimeout(() => {
      const el = document.getElementById('trimPercentageInput') as HTMLInputElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 150);
  }

  loadCountersForBranch(): void {
    this.counterService.getCounters(this.selectedBranchCode).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.counters = list.filter((c: any) => !this.selectedBranchCode || this.selectedBranchCode === 'ALL' || c.Branch_Code === this.selectedBranchCode);

        if (!this.isAdmin) {
          const storedTill = this.reportsSvc.getStoredTillCode();
          this.selectedTill = storedTill;
          this.reportsSvc.selectedTillCode = storedTill;
          const foundTill = this.counters.find(x => (x.Counter_Code || x.Till_Code) === storedTill);
          if (foundTill) {
            this.activeTillName = foundTill.Counter_Name || foundTill.Counter_Code;
          }
        } else if (this.selectedTill && this.selectedTill !== 'ALL') {
          const foundTill = this.counters.find(x => (x.Counter_Code || x.Till_Code) === this.selectedTill);
          if (foundTill) {
            this.activeTillName = foundTill.Counter_Name || foundTill.Counter_Code;
          }
        } else {
          this.activeTillName = 'All Counters';
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.counters = [];
        this.cdr.detectChanges();
      }
    });
  }

  loadShiftsForBranch(): void {
    this.shifts = [];
  }

  onBranchChange(): void {
    this.reportsSvc.selectedBranchCode = this.selectedBranchCode;
    const b = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
    if (b) this.activeBranchName = b.Branch_Name;
    else if (this.selectedBranchCode === 'ALL') this.activeBranchName = 'All Branches';
    if (this.isAdmin) {
      this.selectedTill = 'ALL';
      this.reportsSvc.selectedTillCode = 'ALL';
      this.activeTillName = 'All Counters';
      this.selectedShiftCode = 'ALL';
      this.reportsSvc.selectedShiftCode = 'ALL';
      this.activeShiftName = 'All Shifts';
    }
    this.loadCountersForBranch();
    this.fetchReportData();
  }

  // ─── Filter Events ────────────────────────────────────────────────────────
  onFilterChange(): void {
    this.reportsSvc.selectedTillCode = this.selectedTill;
    this.reportsSvc.selectedShiftCode = this.selectedShiftCode;
    if (this.selectedTill === 'ALL') {
      this.activeTillName = 'All Counters';
    } else {
      const c = this.counters.find(x => (x.Counter_Code || x.Till_Code) === this.selectedTill);
      if (c) this.activeTillName = c.Counter_Name || c.Counter_Code;
    }
    if (this.selectedShiftCode === 'ALL') {
      this.activeShiftName = 'All Shifts';
    } else {
      const s = this.shifts.find(x => x.Shift_Code === this.selectedShiftCode);
      if (s) this.activeShiftName = s.Shift_Name;
    }
    this.fetchReportData();
  }

  /** From / To date maathuna udane (From mattum maathinaalum) report reload */
  onReportDateChange(which: 'from' | 'to'): void {
    if (which === 'from' && this.fromDate && this.toDate && this.toDate < this.fromDate) {
      this.toDate = this.fromDate;
    }
    if (which === 'to' && this.fromDate && this.toDate && this.toDate < this.fromDate) {
      this.fromDate = this.toDate;
    }
    this.reportsSvc.fromDate = this.fromDate;
    this.reportsSvc.toDate = this.toDate;
    if (this.fromDate && this.toDate) {
      this.fetchReportData();
    }
  }

  onDateChange(): void {
    this.reportsSvc.fromDate = this.fromDate;
    this.reportsSvc.toDate = this.toDate;
    if (this.fromDate && this.toDate) {
      this.fetchReportData();
    }
  }

  /** Separate method so the button can call it independently */
  onRefreshClick(): void {
    this.fetchReportData();
  }

  // ─── Data Fetching ────────────────────────────────────────────────────────
  fetchReportData(): void {
    if (!this.selectedBranchCode) {
      this.tableData = [];
      this.executiveSummaryData = null;
      return;
    }

    if (this.activeSubcategory === 'sales-trim') {
      this.loadSalesTrimPreview();
      return;
    }

    const catConfigs = this.configs[this.categoryCode] || [];
    const cfg = catConfigs.find(c => c.id === this.activeSubcategory);
    if (!cfg) {
      console.warn('[ReportCategory] No config found for', this.categoryCode, '/', this.activeSubcategory);
      return;
    }

    // ✅ Set loading THEN immediately detectChanges so skeleton shows
    this.loading = true;
    this.tableData = [];
    this.executiveSummaryData = null;
    this.salesDaySummaryTax = 0;
    this.salesDaySummarySubTotal = 0;
    this.salesDaySummaryNetRevenue = 0;
    this.salesExecDiscount = 0;
    this.salesExecRoundOff = 0;
    this.salesExecChargesAdj = 0;
    this.salesFooterSummary = null;
    this.categoryDisplayLimit = 60;
    this.cdr.detectChanges();

    const tillToQuery = this.isCounterShiftEnabled
      ? (this.isAdmin ? (this.selectedTill || 'ALL') : (this.selectedTill || localStorage.getItem('Till_Code') || 'ALL'))
      : 'ALL';
    const shiftToQuery = 'ALL';

    const fetchSalesMeta =
      (this.categoryCode === 'sales' && this.activeSubcategory !== 'sales-trim') ||
      this.activeSubcategory === 'hourly-trend' ||
      this.activeSubcategory === 'table-revenue';

    const request$ = fetchSalesMeta
      ? forkJoin({
          report: cfg.fetchMethod(this.selectedBranchCode, this.fromDate, this.toDate, tillToQuery, shiftToQuery),
          daySummary: this.activeSubcategory === 'day-summary'
            ? of(null)
            : this.reportsSvc.getDaySummary(this.selectedBranchCode, this.fromDate, this.toDate, tillToQuery, shiftToQuery).pipe(
                catchError(() => of(null))
              ),
          execSummary: this.activeSubcategory === 'executive-summary'
            ? of(null)
            : this.reportsSvc.getExecutiveSalesSummary(this.selectedBranchCode, this.fromDate, this.toDate, tillToQuery, shiftToQuery).pipe(
                catchError(() => of(null))
              )
        })
      : cfg.fetchMethod(this.selectedBranchCode, this.fromDate, this.toDate, tillToQuery, shiftToQuery);

    request$.subscribe({
      next: (payload: any) => {
        const res = fetchSalesMeta ? payload?.report : payload;
        if (fetchSalesMeta) {
          const dsSource = this.activeSubcategory === 'day-summary' ? res : payload?.daySummary;
          const esSource = this.activeSubcategory === 'executive-summary' ? res : payload?.execSummary;
          const meta = this.extractSalesTotalsMeta(dsSource, esSource);
          this.salesDaySummaryTax = meta.tax;
          this.salesDaySummarySubTotal = meta.subTotal;
          this.salesDaySummaryNetRevenue = meta.netRevenue;
          this.salesExecDiscount = meta.discount;
          this.salesExecRoundOff = meta.roundOff;
          this.salesExecChargesAdj = meta.chargesAdj;
        }
        if (this.activeSubcategory === 'executive-summary') {
          this.executiveSummaryData = this.normalizeExecutiveSummary(res);
        }

        // Resolve data array from various API response shapes
        let rows: any[] = [];

        if (Array.isArray(res)) {
          rows = res;
        } else if (res?.status === true || res?.status === 'true') {
          if (Array.isArray(res.data)) {
            rows = res.data;
          } else if (res.data && typeof res.data === 'object') {
            rows = [res.data];   // single-record responses (e.g. DaySummary)
          }
        } else if (res && typeof res === 'object' && !res.hasOwnProperty('status')) {
          // Raw object with no status wrapper — treat as single row
          rows = [res];
        }

        if (this.activeSubcategory === 'day-summary' && rows.length > 0) {
          const firstPm = rows[0].payment_Modes || rows[0].Payment_Modes;
          if (Array.isArray(firstPm) && firstPm.length > 0) {
            const dynamicPmCols: TableColumn[] = firstPm.map((p: any) => {
              const tName = String(p.tender_Name ?? p.Tender_Name ?? '').trim();
              const safeKey = 'pm_' + tName.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
              return { key: safeKey, label: this.formatPaymentModeSalesLabel(tName), type: 'number', alignment: 'right' };
            });
            this.tableColumns = [
              { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
              { key: 'net_Revenue', label: 'Net Revenue', type: 'number', alignment: 'right', width: '250px' },
              { key: 'total_Bills', label: 'Total Bills', type: 'number', alignment: 'center' },
              { key: 'total_GST', label: 'Total GST', type: 'number', alignment: 'right' },
              ...dynamicPmCols,
              { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right' },
              { key: 'cancelled_Count', label: 'Cancelled Orders', type: 'number', alignment: 'center' }
            ];
          }
        }

        this.tableData = rows.map((row, index) => {
          const normalized = this.normalizeRow(row, this.tableColumns.length > 0 ? this.tableColumns.filter(c => c.key !== 'sno') : cfg.columns);
          normalized.sno = index + 1;

          // Auto-derive stock_Status if empty or not returned
          if (!normalized.stock_Status || normalized.stock_Status === '') {
            const cs = normalized.current_Stock ?? row.Current_Stock ?? row.current_Stock;
            if (cs !== undefined && cs !== null) {
              const stockNum = Number(cs);
              normalized.stock_Status = stockNum > 0 ? 'IN STOCK' : (stockNum === 0 ? 'NIL STOCK' : 'NEGATIVE');
            }
          }

          // Preserve dynamic payment modes for Sales Summary / Day Summary
          const pmRaw = row.payment_Modes || row.Payment_Modes;
          if (Array.isArray(pmRaw)) {
            normalized.payment_Modes = pmRaw.map((p: any) => {
              const tName = String(p.tender_Name ?? p.Tender_Name ?? '').trim();
              const amt = Number(p.total_Amount ?? p.Total_Amount ?? 0);
              const safeKey = 'pm_' + tName.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
              normalized[safeKey] = amt;
              return {
                tender_Code: String(p.tender_Code ?? p.Tender_Code ?? ''),
                tender_Name: tName,
                display_Order: Number(p.display_Order ?? p.Display_Order ?? 999),
                total_Amount: amt,
                bill_Count: Number(p.bill_Count ?? p.Bill_Count ?? 0)
              };
            });
          }

          // Preserve hierarchical items for category-wise report
          const itemsRaw = row.items || row.Items || [];
          normalized.items = itemsRaw.map((it: any) => ({
            product_Code: it.product_Code || it.Product_Code || '',
            product_Name: it.product_Name || it.Product_Name || '',
            variant_Name: it.variant_Name || it.Variant_Name || '',
            qty: Number(it.qty ?? it.Qty ?? 0),
            amount: Number(it.amount ?? it.Amount ?? 0),
            avg_Rate: Number(it.avg_Rate ?? it.Avg_Rate ?? 0),
            category_Share_Pct: Number(it.category_Share_Pct ?? it.Category_Share_Pct ?? 0)
          }));
          normalized.expanded = false;
          return normalized;
        });
        this.allCategoriesExpanded = false;
        this.salesFooterSummary = this.buildSalesFooterSummary();
        this.loading = false;

        // ✅ CRITICAL — force Angular to redraw with the new data
        this.cdr.detectChanges();

        console.log(`[ReportCategory] ✓ ${cfg.name} — ${this.tableData.length} rows`);
        
      },
      error: (err: any) => {
        console.error('[ReportCategory] API error:', err);
        this.tableData = [];
        this.executiveSummaryData = null;
        this.loading = false;
        this.cdr.detectChanges(); // ← force UI update on error too
      }
    });
  }

  // ─── Category-Wise Hierarchical Helpers ────────────────────────────────────
  toggleCategory(cat: any): void {
    cat.expanded = !cat.expanded;
    this.allCategoriesExpanded = this.tableData.length > 0 && this.tableData.every(c => c.expanded);
    this.cdr.detectChanges();
  }

  toggleAllCategories(): void {
    this.allCategoriesExpanded = !this.allCategoriesExpanded;
    this.tableData.forEach(c => c.expanded = this.allCategoriesExpanded);
    this.cdr.detectChanges();
  }

  getFilteredCategoryData(): any[] {
    if (!this.tableData || this.tableData.length === 0) return [];
    if (!this.categorySearchText || !this.categorySearchText.trim()) {
      return this.tableData;
    }
    const q = this.categorySearchText.toLowerCase().trim();
    return this.tableData.filter(cat => {
      const catNameMatch = (cat.category_Name || '').toLowerCase().includes(q);
      const itemMatch = cat.items && cat.items.some((it: any) =>
        (it.product_Name || '').toLowerCase().includes(q) ||
        (it.product_Code || '').toLowerCase().includes(q)
      );
      return catNameMatch || itemMatch;
    });
  }

  getVisibleCategoryData(): any[] {
    return this.getFilteredCategoryData().slice(0, this.categoryDisplayLimit);
  }

  onCategorySearchChange(): void {
    this.categoryDisplayLimit = 60;
  }

  onCategoryScroll(event: Event): void {
    const target = event.target as HTMLElement;
    if (!target) return;
    const filtered = this.getFilteredCategoryData();
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 250) {
      if (this.categoryDisplayLimit < filtered.length) {
        this.categoryDisplayLimit = Math.min(this.categoryDisplayLimit + 60, filtered.length);
        this.cdr.detectChanges();
      }
    }
  }

  getCategoryGrandTotalQty(): number {
    return (this.tableData || []).reduce((sum, cat) => sum + (Number(cat.total_Qty) || 0), 0);
  }

  getCategoryGrandTotalAmount(): number {
    return (this.tableData || []).reduce((sum, cat) => sum + (Number(cat.total_Amount) || 0), 0);
  }

  // ─── Executive Summary Helpers ─────────────────────────────────────────────
  normalizeExecutiveSummary(raw: any): any {
    if (!raw) return null;
    const data = raw.data || raw;
    const bs = data.billing_Success || data.Billing_Success || {};
    const bc = data.billing_Cancel || data.Billing_Cancel || {};
    const ot = data.order_Types || data.Order_Types || [];
    const pm = data.payment_Modes || data.Payment_Modes || [];

    return {
      billing_Success: {
        order_Count: Number(bs.order_Count ?? bs.Order_Count ?? 0),
        min_Invoice_No: String(bs.min_Invoice_No ?? bs.Min_Invoice_No ?? ''),
        max_Invoice_No: String(bs.max_Invoice_No ?? bs.Max_Invoice_No ?? ''),
        invoice_Nos_Range: bs.invoice_Nos_Range || bs.Invoice_Nos_Range || (bs.min_Invoice_No ? `${bs.min_Invoice_No} - ${bs.max_Invoice_No}` : '-'),
        sub_Total: Number(bs.sub_Total ?? bs.Sub_Total ?? 0),
        discount: Number(bs.discount ?? bs.Discount ?? 0),
        delivery_Charge: Number(bs.delivery_Charge ?? bs.Delivery_Charge ?? 0),
        container_Charge: Number(bs.container_Charge ?? bs.Container_Charge ?? 0),
        service_Charge: Number(bs.service_Charge ?? bs.Service_Charge ?? 0),
        additional_Charge: Number(bs.additional_Charge ?? bs.Additional_Charge ?? 0),
        round_Off: Number(bs.round_Off ?? bs.Round_Off ?? 0),
        waived_Off: Number(bs.waived_Off ?? bs.Waived_Off ?? 0),
        gst_Amount: Number(bs.gst_Amount ?? bs.GST_Amount ?? bs.total_GST ?? bs.Total_GST ?? 0),
        grand_Total: Number(bs.grand_Total ?? bs.Grand_Total ?? 0),
        net_Sales: Number(bs.net_Sales ?? bs.Net_Sales ?? 0),
      },
      billing_Cancel: {
        order_Count: Number(bc.order_Count ?? bc.Order_Count ?? 0),
        amount: Number(bc.amount ?? bc.Amount ?? 0),
      },
      order_Types: Array.isArray(ot) ? ot.map((o: any) => ({
        order_Type: o.order_Type || o.Order_Type || '-',
        count: Number(o.count ?? o.Count ?? 0),
        total_Amount: Number(o.total_Amount ?? o.Total_Amount ?? 0)
      })) : [],
      payment_Modes: Array.isArray(pm) ? pm.map((p: any) => ({
        payment_Type: p.payment_Type || p.Payment_Type || '-',
        count: Number(p.count ?? p.Count ?? 0),
        total_Amount: Number(p.total_Amount ?? p.Total_Amount ?? 0)
      })) : []
    };
  }

  getExecutiveOrderTypesTotalQty(): number {
    if (!this.executiveSummaryData?.order_Types) return 0;
    return this.executiveSummaryData.order_Types.reduce((sum: number, it: any) => sum + (it.count || 0), 0);
  }

  getExecutiveOrderTypesTotalAmount(): number {
    if (!this.executiveSummaryData?.order_Types) return 0;
    return this.executiveSummaryData.order_Types.reduce((sum: number, it: any) => sum + (it.total_Amount || 0), 0);
  }

  getExecutivePaymentModesTotalAmount(): number {
    if (!this.executiveSummaryData?.payment_Modes) return 0;
    return this.executiveSummaryData.payment_Modes.reduce((sum: number, it: any) => sum + (it.total_Amount || 0), 0);
  }

  toggleSec(secNum: number): void {
    if (secNum === 1) this.sec1Expanded = !this.sec1Expanded;
    if (secNum === 2) this.sec2Expanded = !this.sec2Expanded;
    if (secNum === 3) this.sec3Expanded = !this.sec3Expanded;
    if (secNum === 4) this.sec4Expanded = !this.sec4Expanded;
    this.allExecutiveExpanded = this.sec1Expanded && this.sec2Expanded && this.sec3Expanded && this.sec4Expanded;
    this.cdr.detectChanges();
  }

  toggleAllExecutiveSections(): void {
    this.allExecutiveExpanded = !this.allExecutiveExpanded;
    this.sec1Expanded = this.allExecutiveExpanded;
    this.sec2Expanded = this.allExecutiveExpanded;
    this.sec3Expanded = this.allExecutiveExpanded;
    this.sec4Expanded = this.allExecutiveExpanded;
    this.cdr.detectChanges();
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────
  /** Date picker min / max = selected financial year */
  readonly fyRange = getSelectedFinancialYear();

  private initDefaultDates(): void {
    const today = new Date(fyDefaultDate() + 'T00:00:00');
    const pad = (n: number) => String(n).padStart(2, '0');
    this.fromDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    this.toDate = this.fromDate;
  }

  private getSessionBranch(): string {
    try {
      const raw = sessionStorage.getItem('sessionData');
      if (raw) return JSON.parse(raw)?.Branch_Code || '';
    } catch { /* ignore */ }
    return '';
  }

  private applyColumns(): void {
    if (this.activeSubcategory === 'sales-trim') {
      this.activeReportName = 'Turnover Adjustment';
      this.tableColumns = [];
      this.tableData = [];
      this.loading = false;
      this.focusTrimInput();
      return;
    }

    const catConfigs = this.configs[this.categoryCode] || [];
    const cfg = catConfigs.find(c => c.id === this.activeSubcategory);
    if (cfg) {
      this.activeReportName = cfg.name;
      this.tableColumns = [
        { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
        ...cfg.columns
      ];
    } else {
      this.activeReportName = 'View Report';
      this.tableColumns = [];
    }
    this.tableData = [];
    this.loading = false;
  }
    @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (!target.closest('.export-dropdown-container')) {
      this.showExportMenu = false;
    }
  }

  toggleExportDropdown(e: MouseEvent): void {
    e.stopPropagation();
    this.showExportMenu = !this.showExportMenu;
  }

  private getSelectedBranchName(): string {
    const found = this.branches?.find(b => b.Branch_Code === this.selectedBranchCode);
    return found ? found.Branch_Name : (this.selectedBranchCode || 'All Branches');
  }

  getCategoryDisplayName(): string {
    const map: Record<string, string> = {
      'sales': 'Sales Reports',
      'operations': 'Operations Reports',
      'finance': 'GST & Tax Compliance',
      'tax': 'GST & Tax Compliance',
      'inventory': 'Inventory & Stock'
    };
    return map[this.categoryCode] || 'Reports';
  }

  exportToExcel(): void {
    this.showExportMenu = false;
    if (!this.tableData || !this.tableData.length) return;

    if (this.activeSubcategory === 'category-wise') {
      const exportData: any[] = [];
      this.tableData.forEach((cat: any) => {
        // Category Header Row
        exportData.push({
          '#': cat.sno,
          'Category / Item': `CATEGORY: ${cat.category_Name}`,
          'Variant': '',
          'Qty Sold': cat.total_Qty,
          'Total Revenue (₹)': cat.total_Amount,
          'Contribution %': `${cat.contribution_Percentage}%`
        });

        // Sub items
        if (cat.items && cat.items.length > 0) {
          cat.items.forEach((it: any) => {
            exportData.push({
              '#': '',
              'Category / Item': `    • ${it.product_Name}`,
              'Variant': it.variant_Name || '-',
              'Qty Sold': it.qty,
              'Total Revenue (₹)': it.amount,
              'Contribution %': `${it.category_Share_Pct}% (of cat)`
            });
          });
        }
      });

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Category Sales');
      const fileName = `Category_Wise_Sales_${this.fromDate}_to_${this.toDate}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      return;
    }

    if (this.activeSubcategory === 'sales-summary') {
      const rows = this.getSalesSummaryVerticalRows(true).map(r => ({
        'Particulars': r.isSectionHeader ? `[${r.section}]` : r.label,
        'Value': r.isSectionHeader ? '' : r.value
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Sales Summary');
      const fileName = `Sales_Summary_${this.fromDate}_to_${this.toDate}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      return;
    }

    // Map table columns to exact clean Excel columns
    const exportData = this.tableData.map(row => {
      const rowObj: any = {};
      this.tableColumns.forEach(col => {
        rowObj[col.label] = row[col.key] ?? '';
      });
      return rowObj;
    });

    // Generate real .xlsx Excel Workbook
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');

    const fileName = `${this.activeReportName.replace(/[^a-zA-Z0-9]/g, '_')}_${this.fromDate}_to_${this.toDate}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  }

  exportToPDF(): void {
    this.showExportMenu = false;
    if (!this.tableData || !this.tableData.length) return;

    // Create Landscape A4 PDF Document
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    // Report Header Title
    doc.setFontSize(15);
    doc.setTextColor(30, 64, 175); // Royal Blue
    doc.text(this.activeReportName, 14, 14);

    // Subheader Details (Branch & Date Range)
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Branch: ${this.getSelectedBranchName()}   |   Period: ${this.fromDate} to ${this.toDate}   |   Generated: ${new Date().toLocaleString()}`, 14, 20);

    if (this.activeSubcategory === 'category-wise') {
      const headers = [['#', 'Category / Item Name', 'Variant', 'Qty Sold', 'Total Revenue', '% Share']];
      const rows: any[] = [];

      this.tableData.forEach((cat: any) => {
        rows.push([
          cat.sno,
          `[CATEGORY] ${cat.category_Name}`,
          `${cat.items?.length || 0} items`,
          String(cat.total_Qty),
          Number(cat.total_Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          `${cat.contribution_Percentage}%`
        ]);

        if (cat.items && cat.items.length > 0) {
          cat.items.forEach((it: any) => {
            rows.push([
              '',
              `    • ${it.product_Name}`,
              it.variant_Name || '-',
              String(it.qty),
              Number(it.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
              `${it.category_Share_Pct}%`
            ]);
          });
        }
      });

      autoTable(doc, {
        head: headers,
        body: rows,
        startY: 24,
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2, font: 'helvetica' },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] }
      });

      const fileName = `Category_Wise_Sales_${this.fromDate}_to_${this.toDate}.pdf`;
      doc.save(fileName);
      return;
    }

    if (this.activeSubcategory === 'sales-summary') {
      const rows = this.getSalesSummaryVerticalRows(true).map(r => [
        r.isSectionHeader ? r.section : r.label,
        r.isSectionHeader ? '' : r.value
      ]);
      autoTable(doc, {
        head: [['Particulars', 'Value']],
        body: rows,
        startY: 24,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 2.5, font: 'helvetica' },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
      });
      doc.save(`Sales_Summary_${this.fromDate}_to_${this.toDate}.pdf`);
      return;
    }

    const headers = [this.tableColumns.map(c => c.label)];
    const rows = this.tableData.map(row => {
      return this.tableColumns.map(col => {
        let val = row[col.key] ?? '';
        if (col.type === 'number' && typeof val === 'number') {
          return val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        return String(val);
      });
    });

    // Generate Auto-Formatted Grid Table
    autoTable(doc, {
      head: headers,
      body: rows,
      startY: 24,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2, font: 'helvetica' },
      headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    // Direct Instant Download as .pdf File
    const fileName = `${this.activeReportName.replace(/[^a-zA-Z0-9]/g, '_')}_${this.fromDate}_to_${this.toDate}.pdf`;
    doc.save(fileName);
  }

  private formatDateDisplay(d: string): string {
    if (!d) return '';
    const parts = d.split('-');
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return d;
  }

  printReportThermal(mode: 'items' | 'category' | 'executive' | 'sales-summary' | 'item-wise' = 'items'): void {
    this.showExportMenu = false;

    if (this.activeSubcategory === 'executive-summary' || mode === 'executive') {
      if (!this.executiveSummaryData) {
        alert('No executive summary data available to print');
        return;
      }
    } else {
      if (!this.tableData || this.tableData.length === 0) {
        alert('No data available to print');
        return;
      }
    }

    const branchName = this.getSelectedBranchName() || 'SMART POS';
    const branchCode = this.selectedBranchCode || this.getSessionBranch() || 'B00001';
    const tillCode = localStorage.getItem('Till_Code') || 'DEFAULT';
    const fromDateStr = this.formatDateDisplay(this.fromDate);
    const toDateStr = this.formatDateDisplay(this.toDate);
    const now = new Date();
    const printTimeStr = now.toLocaleDateString('en-GB') + ' ' + now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    let printHtml = '';

    // ─────────────────────────────────────────────────────────────────────────
    // 1. DEDICATED LAYOUT: EXECUTIVE SALES SUMMARY (Matches physical printout)
    // ─────────────────────────────────────────────────────────────────────────
    if (this.activeSubcategory === 'executive-summary' || mode === 'executive') {
      const bs = this.executiveSummaryData?.billing_Success || {};
      const bc = this.executiveSummaryData?.billing_Cancel || {};
      const ot = this.executiveSummaryData?.order_Types || [];
      const pm = this.executiveSummaryData?.payment_Modes || [];

      let orderTypesRowsHtml = '';
      if (ot && ot.length > 0) {
        ot.forEach((item: any) => {
          orderTypesRowsHtml += `
            <tr>
              <td style="font-size: 21px; padding: 3px 0;">${item.order_Type || '-'}</td>
              <td style="font-size: 21px; text-align: center; padding: 3px 0;">${item.count || 0}</td>
              <td style="font-size: 21px; text-align: right; padding: 3px 0;">${Number(item.total_Amount || 0).toFixed(2)}</td>
            </tr>
          `;
        });
      } else {
        orderTypesRowsHtml = `<tr><td colspan="3" style="text-align: center; font-size: 19px; padding: 6px 0; color: #555;">No records</td></tr>`;
      }

      let paymentModesRowsHtml = '';
      if (pm && pm.length > 0) {
        pm.forEach((item: any) => {
          paymentModesRowsHtml += `
            <tr>
              <td style="font-size: 21px; padding: 3px 0;">${item.payment_Type} :</td>
              <td style="font-size: 21px; text-align: right; padding: 3px 0;">${Number(item.total_Amount || 0).toFixed(2)}</td>
            </tr>
          `;
        });
      } else {
        paymentModesRowsHtml = `<tr><td colspan="2" style="text-align: center; font-size: 19px; padding: 6px 0; color: #555;">No records</td></tr>`;
      }

      printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Executive Sales Summary</title>
  <style>
    @page { size: 80mm auto; margin: 4mm 2mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-variant-numeric: tabular-nums; }
    html, body {
      width: 576px; margin: 0 auto; padding: 0;
      background: #ffffff; color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 21px; font-weight: normal;
      line-height: 1.32;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .rc { width: 564px; max-width: 564px; margin: 0 auto; }
    .text-center { text-align: center; }
    .text-start  { text-align: left; }
    .text-end    { text-align: right; }
    .fw-bold     { font-weight: bold; }
    .divider-dash { border-top: 2px dashed #000000; margin: 8px 0; }
    .divider-double { border-top: 3px double #000000; border-bottom: 3px double #000000; height: 6px; margin: 8px 0; }
    .sec-header { font-size: 24px; font-weight: bold; color: #000000; margin-top: 8px; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { vertical-align: top; word-wrap: break-word; overflow-wrap: break-word; }
  </style>
</head>
<body>
  <div class="rc">
    <!-- Header -->
    <div class="text-center" style="margin-bottom: 6px;">
      <div style="font-size: 32px; font-weight: bold; text-transform: uppercase; margin-bottom: 3px;">${branchName}</div>
      <div style="font-size: 24px; font-weight: bold; text-transform: uppercase; margin-bottom: 3px;">Executive Sales Summary</div>
      <div style="font-size: 21px; font-weight: bold; margin-top: 2px;">
        <span>From: <b>${fromDateStr}</b></span> &nbsp;|&nbsp; <span>To: <b>${toDateStr}</b></span>
      </div>
      <div style="font-size: 19px; margin-top: 2px;">
        Printed On: ${printTimeStr}
      </div>
    </div>

    <div class="divider-dash"></div>

    <!-- 1. Billing (Success) -->
    <div class="sec-header">Billing (Success)</div>
    <table>
      <thead>
        <tr style="border-bottom: 2px dashed #000000;">
          <th style="text-align: left; width: 60%; font-size: 22px; font-weight: bold; padding: 4px 0;">Order</th>
          <th style="text-align: right; width: 40%; font-size: 22px; font-weight: bold; padding: 4px 0;">Total (&#x20B9;)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Count :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${bs.order_Count || 0}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Invoice Nos. :</td>
          <td style="font-size: 19px; text-align: right; padding: 3px 0; word-break: break-all;">${bs.invoice_Nos_Range || (bs.min_Invoice_No ? bs.min_Invoice_No + ' - ' + bs.max_Invoice_No : '-')}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Sub Total :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.sub_Total || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Discount :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.discount || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Delivery Charge :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.delivery_Charge || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Container Charge :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.container_Charge || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Service Charge :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.service_Charge || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Additional Charge :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.additional_Charge || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Round Off :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.round_Off || 0).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Waived off :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bs.waived_Off || 0).toFixed(2)}</td>
        </tr>
        <tr style="font-weight: bold; border-top: 1px dashed #000000;">
          <td style="font-size: 23px; font-weight: bold; padding: 5px 0 3px 0;">Grand Total :</td>
          <td style="font-size: 23px; font-weight: bold; text-align: right; padding: 5px 0 3px 0;">${(bs.grand_Total || 0).toFixed(2)}</td>
        </tr>
        <tr style="font-weight: bold;">
          <td style="font-size: 22px; font-weight: bold; padding: 3px 0;">Net Sales :</td>
          <td style="font-size: 22px; font-weight: bold; text-align: right; padding: 3px 0;">${(bs.net_Sales || 0).toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <!-- 2. Billing (Cancel) -->
    <div class="sec-header">Billing (Cancel)</div>
    <table>
      <thead>
        <tr style="border-bottom: 2px dashed #000000;">
          <th style="text-align: left; width: 60%; font-size: 22px; font-weight: bold; padding: 4px 0;">Order</th>
          <th style="text-align: right; width: 40%; font-size: 22px; font-weight: bold; padding: 4px 0;">Total (&#x20B9;)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Count :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${bc.order_Count || 0}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Amount :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${(bc.amount || 0).toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <!-- 3. Order Type -->
    <div class="sec-header">Order Type</div>
    <table>
      <thead>
        <tr style="border-bottom: 2px dashed #000000;">
          <th style="text-align: left; width: 50%; font-size: 22px; font-weight: bold; padding: 4px 0;">Order</th>
          <th style="text-align: center; width: 22%; font-size: 22px; font-weight: bold; padding: 4px 0;">Count</th>
          <th style="text-align: right; width: 28%; font-size: 22px; font-weight: bold; padding: 4px 0;">Total (&#x20B9;)</th>
        </tr>
      </thead>
      <tbody>
        ${orderTypesRowsHtml}
      </tbody>
      <tfoot>
        <tr style="font-weight: bold; border-top: 1px dashed #000000;">
          <td style="font-size: 22px; font-weight: bold; padding: 4px 0;">Total:</td>
          <td style="font-size: 22px; font-weight: bold; text-align: center; padding: 4px 0;">${this.getExecutiveOrderTypesTotalQty()}</td>
          <td style="font-size: 22px; font-weight: bold; text-align: right; padding: 4px 0;">${this.getExecutiveOrderTypesTotalAmount().toFixed(2)}</td>
        </tr>
      </tfoot>
    </table>

    <div class="divider-dash"></div>

    <!-- 4. Payment Mode -->
    <div class="sec-header">Payment Mode</div>
    <table>
      <thead>
        <tr style="border-bottom: 2px dashed #000000;">
          <th style="text-align: left; width: 60%; font-size: 22px; font-weight: bold; padding: 4px 0;">Payment Type</th>
          <th style="text-align: right; width: 40%; font-size: 22px; font-weight: bold; padding: 4px 0;">Total (&#x20B9;)</th>
        </tr>
      </thead>
      <tbody>
        ${paymentModesRowsHtml}
      </tbody>
      <tfoot>
        <tr style="font-weight: bold; border-top: 1px dashed #000000;">
          <td style="font-size: 22px; font-weight: bold; padding: 4px 0;">Total:</td>
          <td style="font-size: 22px; font-weight: bold; text-align: right; padding: 4px 0;">${this.getExecutivePaymentModesTotalAmount().toFixed(2)}</td>
        </tr>
      </tfoot>
    </table>

    <div class="divider-dash"></div>

    <div class="text-center" style="font-size: 21px; font-weight: bold; color: #000000; margin-top: 10px; margin-bottom: 15px;">
      *** End of Report ***
    </div>
  </div>
</body>
</html>`;

    } else if (this.activeSubcategory === 'sales-summary' || mode === 'sales-summary') {
      // ─────────────────────────────────────────────────────────────────────────
      // 2. DEDICATED LAYOUT: SALES SUMMARY (All columns printed one by one)
      // ─────────────────────────────────────────────────────────────────────────
      const {
        totalRevenue,
        totalBills,
        subTotal,
        taxAmount,
        discountAmount,
        paymentModes,
        dineInAmount,
        dineInCount,
        takeawayAmount,
        takeawayCount,
        deliveryAmount,
        deliveryCount,
        cancelledCount,
        cancelledAmount
      } = this.getSalesSummaryTotals();

      const salesSummaryPaymentRowsHtml = (paymentModes || []).map(pm => `
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">${this.formatPaymentModeSalesLabel(pm.tender_Name)} :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">&#x20B9;${pm.total_Amount.toFixed(2)}</td>
        </tr>`).join('');

      printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Sales Summary Report</title>
  <style>
    @page { size: 80mm auto; margin: 4mm 2mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-variant-numeric: tabular-nums; }
    html, body {
      width: 576px; margin: 0 auto; padding: 0;
      background: #ffffff; color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 21px; font-weight: normal;
      line-height: 1.32;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .rc { width: 564px; max-width: 564px; margin: 0 auto; }
    .text-center { text-align: center; }
    .text-start  { text-align: left; }
    .text-end    { text-align: right; }
    .fw-bold     { font-weight: bold; }
    .divider-dash { border-top: 2px dashed #000000; margin: 8px 0; }
    .divider-double { border-top: 3px double #000000; border-bottom: 3px double #000000; height: 6px; margin: 8px 0; }
    .sec-header { font-size: 23px; font-weight: bold; color: #000000; margin-top: 8px; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { vertical-align: top; word-wrap: break-word; overflow-wrap: break-word; }
  </style>
</head>
<body>
  <div class="rc">
    <!-- Header -->
    <div class="text-center" style="margin-bottom: 6px;">
      <div style="font-size: 32px; font-weight: bold; text-transform: uppercase; margin-bottom: 3px;">${branchName}</div>
      <div style="font-size: 24px; font-weight: bold; text-transform: uppercase; margin-bottom: 3px;">Sales Summary Report</div>
      <div style="font-size: 21px; font-weight: bold; margin-top: 2px;">
        <span>From: <b>${fromDateStr}</b></span> &nbsp;|&nbsp; <span>To: <b>${toDateStr}</b></span>
      </div>
      <div style="font-size: 19px; margin-top: 2px;">
        Printed On: ${printTimeStr}
      </div>
    </div>

    <div class="divider-dash"></div>

    <!-- 1. Overall Revenue Summary -->
    <div class="sec-header">Sales & Revenue</div>
    <table>
      <tbody>
        <tr style="font-weight: bold;">
          <td style="font-size: 23px; font-weight: bold; padding: 4px 0;">Total Revenue :</td>
          <td style="font-size: 23px; font-weight: bold; text-align: right; padding: 4px 0;">&#x20B9;${totalRevenue.toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Total Bills :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${totalBills}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Sub Total :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">&#x20B9;${subTotal.toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Tax Amount :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">&#x20B9;${taxAmount.toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Discount Amount :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">&#x20B9;${discountAmount.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <!-- 2. Payment Modes -->
    <div class="sec-header">Payment Mode Breakup</div>
    <table>
      <tbody>
        ${salesSummaryPaymentRowsHtml}
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <!-- 3. Channels / Order Types -->
    <div class="sec-header">Channel Breakup</div>
    <table>
      <thead>
        <tr style="border-bottom: 2px dashed #000000;">
          <th style="text-align: left; width: 50%; font-size: 21px; font-weight: bold; padding: 4px 0;">Channel</th>
          <th style="text-align: center; width: 22%; font-size: 21px; font-weight: bold; padding: 4px 0;">Count</th>
          <th style="text-align: right; width: 28%; font-size: 21px; font-weight: bold; padding: 4px 0;">Revenue (&#x20B9;)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Dine-In</td>
          <td style="font-size: 21px; text-align: center; padding: 3px 0;">${dineInCount}</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${dineInAmount.toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Takeaway</td>
          <td style="font-size: 21px; text-align: center; padding: 3px 0;">${takeawayCount}</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${takeawayAmount.toFixed(2)}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Delivery</td>
          <td style="font-size: 21px; text-align: center; padding: 3px 0;">${deliveryCount}</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${deliveryAmount.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <!-- 4. Cancelled Orders -->
    <div class="sec-header">Cancelled Orders</div>
    <table>
      <tbody>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Cancelled Count :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">${cancelledCount}</td>
        </tr>
        <tr>
          <td style="font-size: 21px; padding: 3px 0;">Cancelled Amount :</td>
          <td style="font-size: 21px; text-align: right; padding: 3px 0;">&#x20B9;${cancelledAmount.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div class="divider-dash"></div>

    <div class="text-center" style="font-size: 21px; font-weight: bold; color: #000000; margin-top: 10px; margin-bottom: 15px;">
      *** End of Report ***
    </div>
  </div>
</body>
</html>`;

    } else {
      // ───────────────────────────────────────────────────────────────────────
      // 2. EXISTING CATEGORY WISE & GENERIC REPORTS (100% PRESERVED UNTOUCHED)
      // ───────────────────────────────────────────────────────────────────────
      const reportTitle = mode === 'category'
        ? 'Category Wise Report'
        : (this.activeSubcategory === 'category-wise' ? 'Item Wise Report' : (this.activeReportName || 'Sales Report'));

      let tableBodyHtml = '';
      let grandQty = 0;
      let grandAmount = 0;

      if (this.activeSubcategory === 'category-wise') {
        grandQty = this.getCategoryGrandTotalQty();
        grandAmount = this.getCategoryGrandTotalAmount();

        if (mode === 'category') {
          // Category Wise Only (Category Name + Qty + Amount, No sub-items)
          this.tableData.forEach((cat: any, index: number) => {
            const catNo = cat.sno || (index + 1);
            const catName = (cat.category_Name || '').toUpperCase();
            const catQty = cat.total_Qty || 0;
            const catAmount = (Number(cat.total_Amount) || 0).toFixed(2);

            tableBodyHtml += `
              <tr class="item-row">
                <td class="col-name" style="font-size: 22px; font-weight: normal; color: #000000; padding: 4px 0;">
                  ${catNo}. ${catName}
                </td>
                <td class="col-qty" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 4px 6px 4px 0;">
                  ${catQty}
                </td>
                <td class="col-amt" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 4px 0;">
                  &#x20B9;${catAmount}
                </td>
              </tr>
            `;
          });
        } else {
          // Item Wise (Category Header + Nested Items + SubTotal)
          this.tableData.forEach((cat: any, index: number) => {
            const catNo = cat.sno || (index + 1);
            const catName = (cat.category_Name || '').toUpperCase();
            const catQty = cat.total_Qty || 0;
            const catAmount = (Number(cat.total_Amount) || 0).toFixed(2);

            tableBodyHtml += `
              <tr class="cat-row ${index === 0 ? 'first-row' : ''}">
                <td colspan="3" class="col-name fw-bold" style="font-size: 25px; font-weight: bold; color: #000000; padding: ${index === 0 ? '4px' : '10px'} 0 4px 0;">
                  ${catNo}. ${catName}
                </td>
              </tr>
            `;

            if (cat.items && cat.items.length > 0) {
              cat.items.forEach((it: any) => {
                const variantStr = it.variant_Name ? ` <span style="font-size: 20px; font-weight: normal; color: #000000;">(${it.variant_Name})</span>` : '';
                const itemQty = it.qty || 0;
                const itemAmount = (Number(it.amount) || 0).toFixed(2);

                tableBodyHtml += `
                  <tr class="item-row">
                    <td class="col-name item-indent" style="font-size: 22px; font-weight: normal; color: #000000; padding: 2px 0 2px 24px;">
                      &bull; ${it.product_Name}${variantStr}
                    </td>
                    <td class="col-qty" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 2px 6px 2px 0;">
                      ${itemQty}
                    </td>
                    <td class="col-amt" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 2px 0 2px 0;">
                      &#x20B9;${itemAmount}
                    </td>
                  </tr>
                `;
              });
            }

            tableBodyHtml += `
              <tr class="subtotal-row">
                <td class="col-name" style="font-size: 22px; font-weight: bold; color: #000000; padding: 4px 0 8px 24px;">
                  Sub Total:
                </td>
                <td class="col-qty fw-bold" style="font-size: 22px; font-weight: bold; color: #000000; text-align: right; padding: 4px 6px 8px 0;">
                  ${catQty}
                </td>
                <td class="col-amt fw-bold" style="font-size: 22px; font-weight: bold; color: #000000; text-align: right; padding: 4px 0 8px 0;">
                  &#x20B9;${catAmount}
                </td>
              </tr>
            `;
          });
        }
      } else {
        // Generic fallback for any other subcategory
        this.tableData.forEach((row: any, index: number) => {
          const col1 = row.product_Name || row.category_Name || row.order_Type || row.bill_No || `Item ${index + 1}`;
          const col2 = row.total_Qty ?? row.total_Bills ?? row.qty ?? '-';
          const col3 = Number(row.total_Amount ?? row.total_Revenue ?? row.net_Revenue ?? row.amount ?? 0).toFixed(2);
          if (Number(col2)) grandQty += Number(col2);
          if (Number(col3)) grandAmount += Number(col3);

          tableBodyHtml += `
            <tr class="item-row">
              <td class="col-name" style="font-size: 22px; font-weight: normal; color: #000000; padding: 4px 0;">${index + 1}. ${col1}</td>
              <td class="col-qty" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 4px 6px 4px 0;">${col2}</td>
              <td class="col-amt" style="font-size: 22px; font-weight: normal; color: #000000; text-align: right; padding: 4px 0;">&#x20B9;${col3}</td>
            </tr>
          `;
        });
      }

      printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${reportTitle}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm 2mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-variant-numeric: tabular-nums; }
    html, body {
      width: 576px; margin: 0 auto; padding: 0;
      background: #ffffff; color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 22px; font-weight: normal;
      line-height: 1.35;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .rc { width: 564px; max-width: 564px; margin: 0 auto; }
    .text-center { text-align: center; }
    .text-start  { text-align: left; }
    .text-end    { text-align: right; }
    .fw-bold     { font-weight: bold; }
    .divider-dash { border-top: 2px dashed #000000; margin: 8px 0; }
    .divider-double { border-top: 3px double #000000; border-bottom: 3px double #000000; height: 6px; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { vertical-align: top; word-wrap: break-word; overflow-wrap: break-word; }
    .col-name { width: 54%; text-align: left; padding-right: 6px; }
    .col-qty  { width: 18%; text-align: right; padding-right: 6px; white-space: nowrap; }
    .col-amt  { width: 28%; text-align: right; white-space: nowrap; }
    thead th  { font-size: 24px; font-weight: bold; color: #000000; text-transform: uppercase; padding-bottom: 8px; border-bottom: 2px dashed #000000; }
    .grand-total-row td { font-size: 28px; font-weight: bold; color: #000000; padding: 8px 0; }
  </style>
</head>
<body>
  <div class="rc">
    <!-- Header: Center Aligned & Solid Black -->
    <div class="text-center" style="margin-bottom: 6px;">
      <div style="font-size: 34px; font-weight: bold; color: #000000; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">${branchName}</div>
      <div style="font-size: 26px; font-weight: bold; color: #000000; text-transform: uppercase; margin-bottom: 4px;">${reportTitle}</div>
      <div style="font-size: 22px; font-weight: bold; color: #000000; margin-top: 2px;">
        <span>From: <b>${fromDateStr}</b></span> &nbsp;|&nbsp; <span>To: <b>${toDateStr}</b></span>
      </div>
      <div style="font-size: 20px; font-weight: bold; color: #000000; margin-top: 2px;">
        Printed On: ${printTimeStr}
      </div>
    </div>

    <div class="divider-dash"></div>

    <!-- 3 Columns Table -->
    <table>
      <thead>
        <tr>
          <th class="col-name">${mode === 'category' ? 'Category Name' : 'Category / Item'}</th>
          <th class="col-qty">Qty</th>
          <th class="col-amt">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${tableBodyHtml}
      </tbody>
    </table>

    <div class="divider-double"></div>

    <!-- Grand Total Summary -->
    <table>
      <tr class="grand-total-row">
        <td class="col-name fw-bold" style="font-size: 28px; font-weight: bold; color: #000000;">GRAND TOTAL:</td>
        <td class="col-qty fw-bold" style="font-size: 28px; font-weight: bold; color: #000000; text-align: right; padding-right: 6px;">${grandQty}</td>
        <td class="col-amt fw-bold" style="font-size: 28px; font-weight: bold; color: #000000; text-align: right;">&#x20B9;${grandAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
    </table>

    <div class="divider-dash"></div>

    <div class="text-center" style="font-size: 22px; font-weight: bold; color: #000000; margin-top: 8px; margin-bottom: 15px;">
      *** End of Report ***
    </div>
  </div>
</body>
</html>`;
    }

    // Fetch Receipt Printer Setting from backend and send silently to Print Agent
    this.receiptPrinterSettingService.getAllPrintReceipt(branchCode, tillCode).subscribe({
      next: (res: any) => {
        const printerSetting = res?.data?.[0] || res?.data || {};

        this.printAgentService.sendToPrintAgent(printHtml, printerSetting).subscribe({
          next: (printRes: any) => {
            console.log('[PRINT] Report printed silently via Print Agent:', printRes);
            this.toastService.show('success', 'Report printed successfully via Print Agent!');
          },
          error: (err: any) => {
            console.warn('[PRINT] Print failed:', err);
            this.toastService.show('error', 'Print failed: ' + (err?.message || 'Check printer connection.'));
          }
        });
      },
      error: (err: any) => {
        console.error('[PRINT] Failed to fetch receipt printer setting:', err);
        this.toastService.show('error', '⚠️ Failed to fetch receipt printer settings.');
      }
    });
  }






  formatPaymentModeSalesLabel(rawName: string): string {
    const clean = String(rawName || '').trim();
    if (!clean) return 'Sales';
    const upper = clean.toUpperCase();
    if (upper === 'UPI') return 'UPI Sales';
    if (upper === 'CASH') return 'Cash Sales';
    if (upper === 'CARD') return 'Card Sales';
    if (upper === 'DUE') return 'Due Sales';
    if (upper.endsWith('SALES')) return clean;
    const titled = clean.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    return `${titled} Sales`;
  }

  getSalesSummaryTotals() {
    let totalRevenue = 0;
    let totalBills = 0;
    let subTotal = 0;
    let taxAmount = 0;
    let discountAmount = 0;
    let cashAmount = 0;
    let upiAmount = 0;
    let cardAmount = 0;
    let otherAmount = 0;
    let dineInAmount = 0;
    let dineInCount = 0;
    let takeawayAmount = 0;
    let takeawayCount = 0;
    let deliveryAmount = 0;
    let deliveryCount = 0;
    let cancelledCount = 0;
    let cancelledAmount = 0;

    const pmMap = new Map<string, { tender_Code: string; tender_Name: string; display_Order: number; total_Amount: number; bill_Count: number }>();

    (this.tableData || []).forEach((row: any) => {
      totalRevenue += Number(row.total_Revenue || 0);
      totalBills += Number(row.total_Bills || 0);
      subTotal += Number(row.sub_Total || 0);
      taxAmount += Number(row.tax_Amount || 0);
      discountAmount += Number(row.discount_Amount || 0);
      cashAmount += Number(row.cash_Amount || 0);
      upiAmount += Number(row.upi_Amount || 0);
      cardAmount += Number(row.card_Amount || 0);
      otherAmount += Number(row.other_Amount || 0);
      dineInAmount += Number(row.dineIn_Amount || 0);
      dineInCount += Number(row.dineIn_Count || 0);
      takeawayAmount += Number(row.takeaway_Amount || 0);
      takeawayCount += Number(row.takeaway_Count || 0);
      deliveryAmount += Number(row.delivery_Amount || 0);
      deliveryCount += Number(row.delivery_Count || 0);
      cancelledCount += Number(row.cancelled_Bills_Count || 0);
      cancelledAmount += Number(row.cancelled_Bills_Amount || 0);

      if (Array.isArray(row.payment_Modes)) {
        for (const pm of row.payment_Modes) {
          const tName = String(pm.tender_Name || pm.tender_Code || '').trim();
          if (!tName || tName.toUpperCase() === 'SPLIT') continue;
          const key = tName.toUpperCase();
          const existing = pmMap.get(key);
          if (existing) {
            existing.total_Amount += Number(pm.total_Amount || 0);
            existing.bill_Count += Number(pm.bill_Count || 0);
          } else {
            pmMap.set(key, {
              tender_Code: String(pm.tender_Code || key),
              tender_Name: tName,
              display_Order: Number(pm.display_Order ?? 999),
              total_Amount: Number(pm.total_Amount || 0),
              bill_Count: Number(pm.bill_Count || 0)
            });
          }
        }
      }
    });

    let paymentModes = Array.from(pmMap.values()).sort((a, b) =>
      a.display_Order !== b.display_Order ? a.display_Order - b.display_Order : a.tender_Name.localeCompare(b.tender_Name)
    );

    if (paymentModes.length === 0) {
      paymentModes = [
        { tender_Code: 'CASH', tender_Name: 'Cash', display_Order: 1, total_Amount: cashAmount, bill_Count: 0 },
        { tender_Code: 'UPI', tender_Name: 'UPI', display_Order: 2, total_Amount: upiAmount, bill_Count: 0 },
        { tender_Code: 'CARD', tender_Name: 'Card', display_Order: 3, total_Amount: cardAmount, bill_Count: 0 }
      ];
      if (otherAmount > 0) {
        paymentModes.push({ tender_Code: 'UNMAPPED', tender_Name: 'Unmapped', display_Order: 99, total_Amount: otherAmount, bill_Count: 0 });
      }
    }

    const periodLabel = this.fromDate === this.toDate
      ? this.formatDateDisplay(this.fromDate)
      : `${this.formatDateDisplay(this.fromDate)} to ${this.formatDateDisplay(this.toDate)}`;

    return {
      periodLabel,
      totalRevenue,
      totalBills,
      subTotal,
      taxAmount,
      discountAmount,
      cashAmount,
      upiAmount,
      cardAmount,
      otherAmount,
      paymentModes,
      dineInAmount,
      dineInCount,
      takeawayAmount,
      takeawayCount,
      deliveryAmount,
      deliveryCount,
      cancelledCount,
      cancelledAmount
    };
  }

  getSalesSummaryVerticalRows(includeHeaders: boolean = true): {
    section: string;
    label: string;
    value: string;
    isTotal?: boolean;
    isDanger?: boolean;
    isSectionHeader?: boolean;
  }[] {
    if (!this.tableData || this.tableData.length === 0) return [];

    const s = this.getSalesSummaryTotals();
    const fmt = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const q = (this.salesSummarySearchText || '').trim().toLowerCase();

    const groups: {
      section: string;
      rows: { label: string; value: string; isTotal?: boolean; isDanger?: boolean }[];
    }[] = [
      {
        section: 'Billing & Revenue Summary',
        rows: [
          { label: 'Date / Period', value: s.periodLabel },
          { label: 'Total Revenue', value: fmt(s.totalRevenue), isTotal: true },
          { label: 'Total Bills', value: String(s.totalBills) },
          { label: 'Sub Total', value: fmt(s.subTotal) },
          { label: 'Tax Amount', value: fmt(s.taxAmount) },
          { label: 'Discount Amount', value: fmt(s.discountAmount) }
        ]
      },
      {
        section: 'Payment Mode Breakup',
        rows: s.paymentModes.map(pm => ({
          label: this.formatPaymentModeSalesLabel(pm.tender_Name),
          value: fmt(pm.total_Amount)
        }))
      },
      {
        section: 'Order Channel Breakup',
        rows: [
          { label: 'Dine-In Revenue', value: fmt(s.dineInAmount) },
          { label: 'Dine-In Count', value: String(s.dineInCount) },
          { label: 'Takeaway Revenue', value: fmt(s.takeawayAmount) },
          { label: 'Takeaway Count', value: String(s.takeawayCount) },
          { label: 'Delivery Revenue', value: fmt(s.deliveryAmount) },
          { label: 'Delivery Count', value: String(s.deliveryCount) }
        ]
      },
      {
        section: 'Cancelled Orders',
        rows: [
          { label: 'Cancelled Count', value: String(s.cancelledCount), isDanger: true },
          { label: 'Cancelled Amount', value: fmt(s.cancelledAmount), isDanger: true }
        ]
      }
    ];

    const out: {
      section: string;
      label: string;
      value: string;
      isTotal?: boolean;
      isDanger?: boolean;
      isSectionHeader?: boolean;
    }[] = [];

    for (const g of groups) {
      const matched = !q
        ? g.rows
        : g.rows.filter(r =>
            r.label.toLowerCase().includes(q) ||
            r.value.toLowerCase().includes(q) ||
            g.section.toLowerCase().includes(q)
          );
      if (matched.length === 0) continue;
      if (includeHeaders) {
        out.push({ section: g.section, label: g.section, value: '', isSectionHeader: true });
      }
      for (const r of matched) {
        out.push({ section: g.section, ...r });
      }
    }
    return out;
  }

  getPaymentBreakupSummary(): { cash: number; upi: number } {
    let cash = 0;
    let upi = 0;

    if (this.tableData && this.tableData.length > 0) {
      for (const row of this.tableData) {
        const mode = String(row.payment_Mode || row.payment_mode || row.Payment_Mode || '').trim().toUpperCase();
        const amount = parseFloat(row.paid_Amount || row.paid_amount || row.Paid_Amount || '0') || 0;

        if (mode === 'CASH') {
          cash += amount;
        } else if (mode === 'UPI' || mode === 'GPAY' || mode === 'PHONEPE' || mode === 'PAYTM') {
          upi += amount;
        }
      }
    }
    return { cash, upi };
  }

  getKotStatusCounts(): { kotCount: number; billCount: number } {
    let kotCount = 0;
    let billCount = 0;

    if (this.activeSubcategory === 'kot-status' && this.tableData) {
      kotCount = this.tableData.length;

      const uniqueBills = new Set<string>();
      for (const row of this.tableData) {
        const bNo = String(row.bill_No || row.bill_no || row.Bill_No || '').trim();
        if (bNo && bNo !== '-' && bNo.toLowerCase() !== 'null') {
          uniqueBills.add(bNo);
        }
      }
      billCount = uniqueBills.size;
    }

    return { kotCount, billCount };
  }

  getReportSummary(): { amount: number | null; count: number } {
    const count = this.tableData?.length || 0;
    if (count === 0) return { amount: null, count: 0 };

    const firstRow = this.tableData[0];
    const keys = Object.keys(firstRow);

    const totalKeys = [
      'grand_total', 'total_amount', 'total_revenue', 'net_revenue', 'paid_amount', 'bill_amount',
      'stock_value', 'retail_value', 'total_cost_value', 'total_retail_value', 'lifetime_inward_value',
      'estimated_cost_to_restock', 'estimated_cost', 'inward_value', 'sales_value'
    ];
    const targetKey = keys.find(k => totalKeys.includes(k.toLowerCase()));

    if (targetKey) {
      const sum = this.tableData.reduce((acc, row) => {
        const val = parseFloat(row[targetKey]);
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
      return { amount: sum, count };
    }

    return { amount: null, count };
  }

  private extractSalesTotalsMeta(dsRes: any, esRes: any): {
    tax: number;
    subTotal: number;
    netRevenue: number;
    discount: number;
    roundOff: number;
    chargesAdj: number;
  } {
    let tax = 0;
    let subTotal = 0;
    let netRevenue = 0;
    if (dsRes) {
      const dsRaw = dsRes?.data !== undefined ? dsRes.data : dsRes;
      const dsRec = Array.isArray(dsRaw) ? dsRaw[0] : dsRaw;
      if (dsRec && typeof dsRec === 'object') {
        tax = Number(dsRec.total_GST ?? dsRec.Total_GST ?? dsRec.tax_Amount ?? dsRec.Tax_Amount ?? 0) || 0;
        subTotal = Number(dsRec.total_Revenue ?? dsRec.Total_Revenue ?? dsRec.sub_Total ?? dsRec.Sub_Total ?? 0) || 0;
        netRevenue = Number(dsRec.net_Revenue ?? dsRec.Net_Revenue ?? 0) || 0;
      }
    }

    let discount = 0;
    let roundOff = 0;
    let chargesAdj = 0;
    if (esRes) {
      const norm = this.normalizeExecutiveSummary(esRes);
      const bs = norm?.billing_Success;
      if (bs) {
        if (!subTotal && bs.sub_Total) subTotal = Number(bs.sub_Total) || 0;
        if (!netRevenue && bs.net_Sales) netRevenue = Number(bs.net_Sales) || 0;
        if (!tax && bs.gst_Amount) tax = Number(bs.gst_Amount) || 0;
        discount = Number(bs.discount || 0);
        roundOff = Number(bs.round_Off || 0);
        chargesAdj = Number(
          (
            Number(bs.delivery_Charge || 0) +
            Number(bs.container_Charge || 0) +
            Number(bs.service_Charge || 0) +
            Number(bs.additional_Charge || 0) -
            Number(bs.waived_Off || 0)
          ).toFixed(2)
        );
      }
    }

    // Ensure mathematical identity: SubTotal + Tax - Discount + RoundOff + ChargesAdj === NetRevenue
    if (netRevenue > 0 || subTotal > 0) {
      const residual = Number((netRevenue - (subTotal + tax - discount + roundOff + chargesAdj)).toFixed(2));
      if (Math.abs(residual) >= 0.01) {
        chargesAdj = Number((chargesAdj + residual).toFixed(2));
      }
    }

    return {
      tax,
      subTotal,
      netRevenue,
      discount,
      roundOff,
      chargesAdj: Math.abs(chargesAdj) >= 0.01 ? chargesAdj : 0
    };
  }

  getCategoryChargesAdjustment(): number {
    const base = this.getCategoryGrandTotalAmount();
    if (this.salesDaySummaryNetRevenue <= 0 && this.salesDaySummarySubTotal <= 0) return 0;
    const residual = Number(
      (this.salesDaySummaryNetRevenue - (base + this.salesDaySummaryTax - this.salesExecDiscount + this.salesExecRoundOff)).toFixed(2)
    );
    return Math.abs(residual) >= 0.01 ? residual : 0;
  }

  getSalesSummaryChargesAdjustment(): number {
    const s = this.getSalesSummaryTotals();
    const residual = Number(
      (s.totalRevenue - (s.subTotal + s.taxAmount - this.salesExecDiscount + this.salesExecRoundOff)).toFixed(2)
    );
    return Math.abs(residual) >= 0.01 ? residual : 0;
  }

  absNum(val: number): number {
    return Math.abs(Number(val || 0));
  }

  private buildStandardSalesBreakdown(
    totalAutoSumKey: string,
    usePreTaxBase: boolean = false,
    baseRevenueOverride?: number
  ): any[] {
    const tax = this.salesDaySummaryTax;
    const discount = this.salesExecDiscount;
    const roundOff = this.salesExecRoundOff;
    const subTotal = this.salesDaySummarySubTotal;
    const netRevenue = this.salesDaySummaryNetRevenue;

    let otherAdj = this.salesExecChargesAdj;
    if (usePreTaxBase && baseRevenueOverride !== undefined && (netRevenue > 0 || subTotal > 0)) {
      const residual = Number((netRevenue - (baseRevenueOverride + tax - discount + roundOff)).toFixed(2));
      otherAdj = Math.abs(residual) >= 0.01 ? residual : 0;
    }

    const items: any[] = [
      usePreTaxBase
        ? { label: 'Total Revenue', autoSumKey: totalAutoSumKey }
        : { label: 'Total Revenue', value: subTotal, hideWhenFiltered: true },
      { label: 'Tax (GST)', value: tax, isTax: true, hideWhenFiltered: true },
      { label: 'Discount', value: discount, isDiscount: true, hideWhenFiltered: true },
      { label: 'Round Off', value: roundOff, isRoundOff: true, hideWhenFiltered: true }
    ];

    if (Math.abs(otherAdj) >= 0.01) {
      items.push({ label: 'Charges / Adj', value: otherAdj, isAdjustment: true, hideWhenFiltered: true });
    }

    items.push(
      usePreTaxBase
        ? {
            label: 'Grand Total',
            autoSumKey: totalAutoSumKey,
            addTaxAmount: Number((tax - discount + roundOff + otherAdj).toFixed(2)),
            isTotal: true
          }
        : { label: 'Grand Total', autoSumKey: totalAutoSumKey, isTotal: true }
    );

    return items;
  }

  private buildSalesFooterSummary(): TableFooterSummary | null {
    if (!this.tableData || this.tableData.length === 0) return null;

    const sumKey = (k: string) => (this.tableData || []).reduce((acc, r) => acc + (Number(r?.[k]) || 0), 0);
    const tax = this.salesDaySummaryTax;

    switch (this.activeSubcategory) {
      case 'item-wise': {
        const baseRev = sumKey('total_Amount');
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Qty', label: 'Total Qty', autoSum: true, format: 'decimal' }
          ],
          breakdownLabelColKey: 'total_Amount',
          breakdownValueColKey: 'total_Amount',
          breakdown: this.buildStandardSalesBreakdown('total_Amount', true, baseRev)
        };
      }

      case 'bill-wise':
        return {
          title: 'TOTAL SUMMARY',
          breakdownLabelColKey: 'grand_Total',
          breakdownValueColKey: 'grand_Total',
          breakdown: this.buildStandardSalesBreakdown('grand_Total', false)
        };

      case 'day-summary': {
        const dynamicPmTotals = (this.tableColumns || [])
          .filter(c => c.key.startsWith('pm_'))
          .map(c => ({ key: c.key, label: c.label, autoSum: true, format: 'currency' as const }));
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Bills', label: 'Total Bills', autoSum: true, format: 'integer' },
            ...dynamicPmTotals,
            { key: 'cash_Amount', label: 'Cash Sales', autoSum: true, format: 'currency' },
            { key: 'upi_Amount', label: 'UPI Sales', autoSum: true, format: 'currency' },
            { key: 'card_Amount', label: 'Card Sales', autoSum: true, format: 'currency' },
            { key: 'cancelled_Count', label: 'Cancelled', autoSum: true, format: 'integer' }
          ],
          breakdownLabelColKey: 'net_Revenue',
          breakdownValueColKey: 'net_Revenue',
          breakdown: this.buildStandardSalesBreakdown('net_Revenue', false)
        };
      }

      case 'order-type':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Bills', label: 'Total Bills', autoSum: true, format: 'integer' }
          ],
          breakdownLabelColKey: 'total_Revenue',
          breakdownValueColKey: 'total_Revenue',
          breakdown: this.buildStandardSalesBreakdown('total_Revenue', false)
        };

      case 'top-products': {
        const topSum = sumKey('total_Revenue');
        const matchesDayTotal = this.tableData.length < 10 || Math.abs(topSum - this.salesDaySummarySubTotal) < 1;
        const breakdown = matchesDayTotal
          ? this.buildStandardSalesBreakdown('total_Revenue', true, topSum)
          : [
              { label: 'Top 10 Revenue', autoSumKey: 'total_Revenue', isTotal: true },
              { label: 'Day Sub Total', value: this.salesDaySummarySubTotal, hideWhenFiltered: true },
              { label: 'Day Tax (GST)', value: tax, isTax: true, hideWhenFiltered: true },
              { label: 'Day Discount', value: this.salesExecDiscount, isDiscount: true, hideWhenFiltered: true },
              { label: 'Day Round Off', value: this.salesExecRoundOff, isRoundOff: true, hideWhenFiltered: true },
              { label: 'Day Grand Total', value: this.salesDaySummaryNetRevenue, isTotal: true, hideWhenFiltered: true }
            ];
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Qty', label: 'Total Qty', autoSum: true, format: 'decimal' }
          ],
          breakdownLabelColKey: 'total_Revenue',
          breakdownValueColKey: 'total_Revenue',
          breakdown
        };
      }

      case 'collection':
        return {
          title: 'TOTAL SUMMARY',
          breakdownLabelColKey: 'paid_Amount',
          breakdownValueColKey: 'paid_Amount',
          breakdown: this.buildStandardSalesBreakdown('paid_Amount', false)
        };

      case 'mode-breakup':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'percentage_Of_Total', label: 'Share %', autoSum: true, format: 'decimal' }
          ],
          breakdownLabelColKey: 'total_Amount',
          breakdownValueColKey: 'total_Amount',
          breakdown: this.buildStandardSalesBreakdown('total_Amount', false)
        };

      case 'hourly-trend':
      case 'table-revenue':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Bills', label: 'Total Bills', autoSum: true, format: 'integer' }
          ],
          breakdownLabelColKey: 'total_Revenue',
          breakdownValueColKey: 'total_Revenue',
          breakdown: this.buildStandardSalesBreakdown('total_Revenue', false)
        };

      case 'cancelled-bills':
        return {
          title: 'TOTAL SUMMARY',
          breakdownLabelColKey: 'grand_Total',
          breakdownValueColKey: 'grand_Total',
          breakdown: [
            { label: 'Total Revenue', autoSumKey: 'grand_Total' },
            { label: 'Tax (GST)', value: 0, isTax: true, hideWhenFiltered: true },
            { label: 'Discount', value: 0, isDiscount: true, hideWhenFiltered: true },
            { label: 'Round Off', value: 0, isRoundOff: true, hideWhenFiltered: true },
            { label: 'Grand Total', autoSumKey: 'grand_Total', isTotal: true }
          ]
        };

      case 'kot-pending':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Items', label: 'Total Items', autoSum: true, format: 'integer' },
            { key: 'total_Qty', label: 'Total Qty', autoSum: true, format: 'decimal', highlight: 'total' }
          ]
        };

      case 'kot-status':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'bill_Amount', label: 'Total Bill Amount', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'gst-monthly':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'sub_Total', label: 'Sub Total', autoSum: true, format: 'currency' },
            { key: 'cgst', label: 'CGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgst', label: 'SGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'igst', label: 'IGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'amount', label: 'Total Amount', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'gst-invoice':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'suB_TOTAL', label: 'Sub Total', autoSum: true, format: 'currency' },
            { key: 'totaL_DISC', label: 'Total Disc', autoSum: true, format: 'currency' },
            { key: 'less', label: 'Less', autoSum: true, format: 'currency' },
            { key: 'taxablE_AMOUNT', label: 'Taxable', autoSum: true, format: 'currency' },
            { key: 'totaL_CGST', label: 'CGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_SGST', label: 'SGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_IGST', label: 'IGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'net', label: 'Net Amount', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'gst-breakup':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'qty', label: 'Qty', autoSum: true, format: 'decimal' },
            { key: 'totaL_DISC', label: 'Total Disc', autoSum: true, format: 'currency' },
            { key: 'taxablE_0', label: 'Taxable 0%', autoSum: true, format: 'currency' },
            { key: 'totaL_0', label: 'Total 0%', autoSum: true, format: 'currency' },
            { key: 'taxablE_5', label: 'Taxable 5%', autoSum: true, format: 'currency' },
            { key: 'cgsT_2_5', label: 'CGST 2.5%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgsT_2_5', label: 'SGST 2.5%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_5', label: 'Total 5%', autoSum: true, format: 'currency' },
            { key: 'taxablE_12', label: 'Taxable 12%', autoSum: true, format: 'currency' },
            { key: 'cgsT_6', label: 'CGST 6%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgsT_6', label: 'SGST 6%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_12', label: 'Total 12%', autoSum: true, format: 'currency' },
            { key: 'taxablE_18', label: 'Taxable 18%', autoSum: true, format: 'currency' },
            { key: 'cgsT_9', label: 'CGST 9%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgsT_9', label: 'SGST 9%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_18', label: 'Total 18%', autoSum: true, format: 'currency' },
            { key: 'taxablE_28', label: 'Taxable 28%', autoSum: true, format: 'currency' },
            { key: 'cgsT_14', label: 'CGST 14%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgsT_14', label: 'SGST 14%', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'totaL_28', label: 'Total 28%', autoSum: true, format: 'currency' },
            { key: 'total', label: 'Grand Total', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'gst-hsn':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'qty', label: 'Total Qty', autoSum: true, format: 'decimal' },
            { key: 'taxable', label: 'Taxable', autoSum: true, format: 'currency' },
            { key: 'cgst', label: 'CGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgst', label: 'SGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'igst', label: 'IGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'gsT_VALUE', label: 'GST Value', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'amount', label: 'Total Amount', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'gst':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'sub_Total', label: 'Sub Total', autoSum: true, format: 'currency' },
            { key: 'discount_Amount', label: 'Discount', autoSum: true, format: 'currency' },
            { key: 'taxable_Value', label: 'Taxable', autoSum: true, format: 'currency' },
            { key: 'cgst_Amount', label: 'CGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'sgst_Amount', label: 'SGST', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'tax_Amount', label: 'Tax (GST)', autoSum: true, format: 'currency', highlight: 'tax' },
            { key: 'grand_Total', label: 'Grand Total', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-summary':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'current_Stock', label: 'Total Stock', autoSum: true, format: 'decimal' },
            { key: 'stock_Value', label: 'Total Cost', autoSum: true, format: 'currency', highlight: 'total' },
            { key: 'retail_Value', label: 'Total Retail', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-datewise':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'opening_Stock', label: 'Opening Qty', autoSum: true, format: 'decimal' },
            { key: 'inward_Qty', label: 'Inward Qty', autoSum: true, format: 'decimal' },
            { key: 'inward_Value', label: 'Inward Value', autoSum: true, format: 'currency', highlight: 'total' },
            { key: 'sales_Qty', label: 'Sales Qty', autoSum: true, format: 'decimal' },
            { key: 'sales_Value', label: 'Sales Value', autoSum: true, format: 'currency', highlight: 'total' },
            { key: 'closing_Stock', label: 'Closing Qty', autoSum: true, format: 'decimal' },
            { key: 'live_Stock', label: 'Live Qty', autoSum: true, format: 'decimal' }
          ]
        };

      case 'stock-detailed':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'in_Qty', label: 'Total In', autoSum: true, format: 'decimal' },
            { key: 'out_Qty', label: 'Total Out', autoSum: true, format: 'decimal' },
            { key: 'total_Amount', label: 'Total Amount', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-report':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'current_Stock', label: 'Total Stock', autoSum: true, format: 'decimal' },
            { key: 'stock_Value', label: 'Stock Valuation', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-group':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'total_Items', label: 'Total Items', autoSum: true, format: 'integer' },
            { key: 'in_Stock_Items', label: 'In-Stock', autoSum: true, format: 'integer' },
            { key: 'out_Of_Stock_Items', label: 'Nil-Stock', autoSum: true, format: 'integer' },
            { key: 'total_Stock_Qty', label: 'Total Qty', autoSum: true, format: 'decimal' },
            { key: 'total_Cost_Value', label: 'Total Cost', autoSum: true, format: 'currency', highlight: 'total' },
            { key: 'total_Retail_Value', label: 'Total Retail', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-supplier':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'current_Stock', label: 'Current Stock', autoSum: true, format: 'decimal' },
            { key: 'lifetime_Inward_Qty', label: 'Inward Qty', autoSum: true, format: 'decimal' },
            { key: 'lifetime_Inward_Value', label: 'Inward Value', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-reorder':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'current_Stock', label: 'Current Stock', autoSum: true, format: 'decimal' },
            { key: 'deficit_Qty', label: 'Total Deficit', autoSum: true, format: 'decimal' },
            { key: 'estimated_Cost_To_Restock', label: 'Restock Cost', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      case 'stock-reorder-product':
        return {
          title: 'TOTAL SUMMARY',
          columnTotals: [
            { key: 'current_Stock', label: 'Current Stock', autoSum: true, format: 'decimal' },
            { key: 'suggested_Order_Qty', label: 'Suggested Qty', autoSum: true, format: 'decimal' },
            { key: 'estimated_Cost', label: 'Est. PO Cost', autoSum: true, format: 'currency', highlight: 'total' }
          ]
        };

      default:
        return null;
    }
  }

  /**
   * Case-insensitive key normalizer.
   * .NET System.Text.Json camelCase serializer converts e.g. Bill_No → bill_No,
   * KOT_No → kot_No, CGST_Amount → cgst_Amount.
   * This handles any edge cases safely.
   */
  private normalizeRow(row: any, columns: TableColumn[]): any {
    if (!row || typeof row !== 'object') return {};
    const result: any = {};
    const rowKeys = Object.keys(row);

    for (const col of columns) {
      const colLower = col.key.toLowerCase();
      // Case-insensitive lookup
      const match = rowKeys.find(k => k.toLowerCase() === colLower);
      result[col.key] = match !== undefined ? row[match] : null;
    }
    return result;
  }

  // ─── Report Configurations ────────────────────────────────────────────────
  private buildConfigs(): void {
    const s = this.reportsSvc;

    this.configs = {

      // ══════════ SALES ══════════════════════════════════════════════════════
      sales: [
        {
          id: 'bill-wise',
          name: 'Bill-wise Report',
          columns: [
            { key: 'bill_No', label: 'Bill No' },
            { key: 'kot_No', label: 'KOT No' },
            { key: 'bill_Time', label: 'Date Time', type: 'date' },
            { key: 'order_Type', label: 'Channel' },
            { key: 'table_Name', label: 'Table' },
            { key: 'customer_Name', label: 'Customer' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'tax_Amount', label: 'Tax Amount', type: 'number', alignment: 'right' },
            { key: 'grand_Total', label: 'Grand Total', type: 'number', alignment: 'right', width: '250px' },
            { key: 'payment_Mode', label: 'Payment Mode' },
            { key: 'billed_By', label: 'Billed By' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getBillWise(b, f, t, till, shift)
        },
        {
          id: 'sales-summary',
          name: 'Sales Summary',
          columns: [
            { key: 'bill_Date', label: 'Date', type: 'date', sortable: true },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right' },
            { key: 'total_Bills', label: 'Total Bills', type: 'number', alignment: 'center' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'tax_Amount', label: 'Tax Amount', type: 'number', alignment: 'right' },
            { key: 'discount_Amount', label: 'Discount Amount', type: 'number', alignment: 'right' },
            { key: 'cash_Amount', label: 'Cash Sales', type: 'number', alignment: 'right' },
            { key: 'upi_Amount', label: 'UPI Sales', type: 'number', alignment: 'right' },
            { key: 'card_Amount', label: 'Card Sales', type: 'number', alignment: 'right' },
            { key: 'dineIn_Amount', label: 'Dine-In Revenue', type: 'number', alignment: 'right' },
            { key: 'dineIn_Count', label: 'Dine-In Count', type: 'number', alignment: 'center' },
            { key: 'takeaway_Amount', label: 'Takeaway Revenue', type: 'number', alignment: 'right' },
            { key: 'takeaway_Count', label: 'Takeaway Count', type: 'number', alignment: 'center' },
            { key: 'delivery_Amount', label: 'Delivery Revenue', type: 'number', alignment: 'right' },
            { key: 'delivery_Count', label: 'Delivery Count', type: 'number', alignment: 'center' },
            { key: 'cancelled_Bills_Count', label: 'Cancelled Count', type: 'number', alignment: 'center' },
            { key: 'cancelled_Bills_Amount', label: 'Cancelled Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getSalesSummary(b, f, t, till, shift)
        },
        {
          id: 'executive-summary',
          name: 'Executive Sales Summary',
          columns: [
            { key: 'bill_Date', label: 'Date', type: 'date', sortable: true },
            { key: 'total_Revenue', label: 'Net Revenue', type: 'number', alignment: 'right' },
            { key: 'total_Bills', label: 'Total Bills', type: 'number', alignment: 'center' },
            { key: 'gross_Sales', label: 'Gross Sales', type: 'number', alignment: 'right' },
            { key: 'total_Discounts', label: 'Total Discounts', type: 'number', alignment: 'right' },
            { key: 'total_Tax', label: 'Total Tax', type: 'number', alignment: 'right' },
            { key: 'average_Ticket_Value', label: 'Avg Ticket Value (ATV)', type: 'number', alignment: 'right' },
            { key: 'discount_Ratio', label: 'Discount Ratio (%)', type: 'number', alignment: 'right' },
            { key: 'cash_Amount', label: 'Cash Sales', type: 'number', alignment: 'right' },
            { key: 'upi_Amount', label: 'UPI Sales', type: 'number', alignment: 'right' },
            { key: 'card_Amount', label: 'Card Sales', type: 'number', alignment: 'right' },
            { key: 'cancelled_Bills_Count', label: 'Cancelled Count', type: 'number', alignment: 'center' },
            { key: 'cancelled_Bills_Amount', label: 'Cancelled Amount', type: 'number', alignment: 'right' },
            { key: 'cancelled_Ratio', label: 'Cancelled Ratio (%)', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getExecutiveSalesSummary(b, f, t, till, shift)
        },
        {
          id: 'item-wise',
          name: 'Item-wise Sales',
          columns: [
            { key: 'product_Name', label: 'Item Name' },
            { key: 'variant_Name', label: 'Variant' },
            { key: 'total_Qty', label: 'Qty Sold', type: 'number', alignment: 'center' },
            { key: 'total_Amount', label: 'Total Revenue', type: 'number', alignment: 'right', width: '240px' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getItemWise(b, f, t, till, shift)
        },
        {
          id: 'day-summary',
          name: 'Day Summary Report',
          columns: [
            { key: 'net_Revenue', label: 'Net Revenue', type: 'number', alignment: 'right' },
            { key: 'total_Bills', label: 'Total Bills', type: 'number', alignment: 'center' },
            { key: 'total_GST', label: 'Total GST', type: 'number', alignment: 'right' },
            { key: 'cash_Amount', label: 'Cash Sales', type: 'number', alignment: 'right' },
            { key: 'upi_Amount', label: 'UPI Sales', type: 'number', alignment: 'right' },
            { key: 'card_Amount', label: 'Card Sales', type: 'number', alignment: 'right' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right' },
            { key: 'cancelled_Count', label: 'Cancelled Orders', type: 'number', alignment: 'center' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getDaySummary(b, f, t, till, shift)
        },
        {
          id: 'category-wise',
          name: 'Category-wise Sales',
          columns: [
            { key: 'category_Code', label: 'Category Code' },
            { key: 'category_Name', label: 'Category Name' },
            { key: 'total_Qty', label: 'Qty Sold', type: 'number', alignment: 'center' },
            { key: 'total_Amount', label: 'Total Revenue', type: 'number', alignment: 'right' },
            { key: 'contribution_Percentage', label: 'Contribution %', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getCategoryWise(b, f, t, till, shift)
        },
        {
          id: 'order-type',
          name: 'Order Type Split',
          columns: [
            { key: 'order_Type', label: 'Order Channel' },
            { key: 'total_Bills', label: 'Total Bills', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Net Sales', type: 'number', alignment: 'right', width: '250px' },
            { key: 'total_GST', label: 'Total Tax', type: 'number', alignment: 'right' },
            { key: 'avg_Bill_Value', label: 'Avg Bill Value', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getOrderType(b, f, t, till, shift)
        },
        {
          id: 'top-products',
          name: 'Top 10 Products',
          columns: [
            { key: 'product_Rank', label: 'Rank', type: 'number', alignment: 'center' },
            { key: 'product_Name', label: 'Product Name' },
            { key: 'total_Qty', label: 'Total Qty', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right', width: '250px' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getTopProducts(b, f, t, till, shift)
        },
        {
          id: 'collection',
          name: 'Payment Collection Log',
          columns: [
            { key: 'bill_No', label: 'Bill No' },
            { key: 'kot_No', label: 'KOT No' },
            { key: 'bill_Time', label: 'Payment Date', type: 'date' },
            { key: 'paid_Amount', label: 'Collected Amount', type: 'number', alignment: 'right', width: '250px' },
            { key: 'payment_Mode', label: 'Payment Mode' },
            { key: 'payment_Reference', label: 'Transaction ID' },
            { key: 'billed_By', label: 'Billed By' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getPaymentCollection(b, f, t, till, shift)
        },
        {
          id: 'mode-breakup',
          name: 'Payment Mode Breakup',
          columns: [
            { key: 'payment_Mode', label: 'Mode' },
            { key: 'total_Amount', label: 'Collected Amount', type: 'number', alignment: 'right', width: '250px' },
            { key: 'percentage_Of_Total', label: 'Percentage %', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getPaymentModeBreakup(b, f, t, till, shift)
        },
        {
          id: 'gst-monthly',
          name: 'Monthly Sales GST Summary',
          columns: [
            { key: 'month_Name', label: 'Month Name' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'cgst', label: 'CGST', type: 'number', alignment: 'right' },
            { key: 'sgst', label: 'SGST', type: 'number', alignment: 'right' },
            { key: 'igst', label: 'IGST', type: 'number', alignment: 'right' },
            { key: 'amount', label: 'Total Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTMonthlySummary(b)
        },
        {
          id: 'gst-invoice',
          name: 'Sales GST Invoice Report',
          columns: [
            { key: 'name', label: 'Customer Name' },
            { key: 'gsT_NO', label: 'GSTIN No' },
            { key: 'invoicE_NO', label: 'Invoice No' },
            { key: 'invoicE_DATE', label: 'Invoice Date' },
            { key: 'suB_TOTAL', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'totaL_DISC', label: 'Total Disc', type: 'number', alignment: 'right' },
            { key: 'less', label: 'Less', type: 'number', alignment: 'right' },
            { key: 'taxablE_AMOUNT', label: 'Taxable Amount', type: 'number', alignment: 'right' },
            { key: 'totaL_CGST', label: 'Total CGST', type: 'number', alignment: 'right' },
            { key: 'totaL_SGST', label: 'Total SGST', type: 'number', alignment: 'right' },
            { key: 'totaL_IGST', label: 'Total IGST', type: 'number', alignment: 'right' },
            { key: 'net', label: 'Net Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTInvoiceReport(b, f, t)
        },
        {
          id: 'gst-breakup',
          name: 'Sales GST % Break Up Report',
          columns: [
            { key: 'cuS_NAME', label: 'Customer Name' },
            { key: 'cuS_GSTNO', label: 'GSTIN' },
            { key: 'invoicE_NO', label: 'Invoice No' },
            { key: 'invoicE_DATE', label: 'Date' },
            { key: 'bilL_TYPE', label: 'Bill Type' },
            { key: 'qty', label: 'Qty', type: 'number', alignment: 'center' },
            { key: 'totaL_DISC', label: 'Total Disc', type: 'number', alignment: 'right' },
            { key: 'taxablE_0', label: 'Taxable 0%', type: 'number', alignment: 'right' },
            { key: 'totaL_0', label: 'Total 0%', type: 'number', alignment: 'right' },
            { key: 'taxablE_5', label: 'Taxable 5%', type: 'number', alignment: 'right' },
            { key: 'cgsT_2_5', label: 'CGST 2.5%', type: 'number', alignment: 'right' },
            { key: 'sgsT_2_5', label: 'SGST 2.5%', type: 'number', alignment: 'right' },
            { key: 'totaL_5', label: 'Total 5%', type: 'number', alignment: 'right' },
            { key: 'taxablE_12', label: 'Taxable 12%', type: 'number', alignment: 'right' },
            { key: 'cgsT_6', label: 'CGST 6%', type: 'number', alignment: 'right' },
            { key: 'sgsT_6', label: 'SGST 6%', type: 'number', alignment: 'right' },
            { key: 'totaL_12', label: 'Total 12%', type: 'number', alignment: 'right' },
            { key: 'taxablE_18', label: 'Taxable 18%', type: 'number', alignment: 'right' },
            { key: 'cgsT_9', label: 'CGST 9%', type: 'number', alignment: 'right' },
            { key: 'sgsT_9', label: 'SGST 9%', type: 'number', alignment: 'right' },
            { key: 'totaL_18', label: 'Total 18%', type: 'number', alignment: 'right' },
            { key: 'taxablE_28', label: 'Taxable 28%', type: 'number', alignment: 'right' },
            { key: 'cgsT_14', label: 'CGST 14%', type: 'number', alignment: 'right' },
            { key: 'sgsT_14', label: 'SGST 14%', type: 'number', alignment: 'right' },
            { key: 'totaL_28', label: 'Total 28%', type: 'number', alignment: 'right' },
            { key: 'total', label: 'Grand Total', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTPercentageBreakup(b, f, t)
        },
        {
          id: 'gst-hsn',
          name: 'HSN Sales Details',
          columns: [
            { key: 'branch', label: 'Branch' },
            { key: 'financiyaL_YEAR', label: 'Financial Year' },
            { key: 'unit', label: 'Unit' },
            { key: 'qty', label: 'Qty', type: 'number', alignment: 'center' },
            { key: 'hsN_CODE', label: 'HSN' },
            { key: 'taxable', label: 'Taxable Value', type: 'number', alignment: 'right' },
            { key: 'cgst', label: 'CGST', type: 'number', alignment: 'right' },
            { key: 'sgst', label: 'SGST', type: 'number', alignment: 'right' },
            { key: 'igst', label: 'IGST', type: 'number', alignment: 'right' },
            { key: 'gsT_VALUE', label: 'GST Value', type: 'number', alignment: 'right' },
            { key: 'amount', label: 'Total Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTHsnSummary(b, f, t)
        },
        {
          id: 'gst',
          name: 'GST Tax Report',
          columns: [
            { key: 'bill_No', label: 'Bill No' },
            { key: 'kot_No', label: 'KOT No' },
            { key: 'bill_Date', label: 'Bill Date', type: 'date' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'discount_Amount', label: 'Discount', type: 'number', alignment: 'right' },
            { key: 'taxable_Value', label: 'Taxable Value', type: 'number', alignment: 'right' },
            { key: 'cgst_Amount', label: 'CGST (2.5%)', type: 'number', alignment: 'right' },
            { key: 'sgst_Amount', label: 'SGST (2.5%)', type: 'number', alignment: 'right' },
            { key: 'tax_Amount', label: 'Total GST (5%)', type: 'number', alignment: 'right' },
            { key: 'grand_Total', label: 'Grand Total', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTReport(b, f, t, till, shift)
        },
        {
          id: 'cancelled-bills',
          name: 'Cancelled Bills Report',
          columns: [
            { key: 'bill_No', label: 'Bill No' },
            { key: 'kot_No', label: 'KOT No' },
            { key: 'cancel_Type', label: 'Type', alignment: 'center' },
            { key: 'counter_Name', label: 'Counter' },
            { key: 'bill_Time', label: 'Bill Time', type: 'date' },
            { key: 'grand_Total', label: 'Bill Amount', type: 'number', alignment: 'right' },
            { key: 'cancelled_By', label: 'Cancelled By' },
            { key: 'cancelled_Time', label: 'Cancelled Time', type: 'date' },
            { key: 'remarks', label: 'Reason' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getCancelledBills(b, f, t, till, shift)
        },
        {
          id: 'hourly-trend',
          name: 'Hourly Sales',
          columns: [
            { key: 'hour_Text', label: 'Hour Window', alignment: 'center' },
            { key: 'total_Bills', label: 'Bill Count', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right', width: '250px' },
            { key: 'average_Bill', label: 'Avg Spend / Bill', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getHourlyTrend(b, f, t, till, shift)
        },
        {
          id: 'table-revenue',
          name: 'Table-wise Revenue',
          columns: [
            { key: 'table_Code', label: 'Table Code' },
            { key: 'table_Name', label: 'Table Name' },
            { key: 'total_Bills', label: 'Bill Count', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right', width: '250px' },
            { key: 'avg_Spend_Per_Table', label: 'Avg Spend / Table', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getTableWiseRevenue(b, f, t, till, shift)
        },
        {
          id: 'counter-sales',
          name: 'Counter Wise Sales',
          columns: [
            { key: 'counter_Name', label: 'Counter' },
            { key: 'total_Bills', label: 'Bill Count', type: 'number', alignment: 'center' },
            { key: 'first_Serial', label: 'Counter Serial From', type: 'number', alignment: 'center' },
            { key: 'last_Serial', label: 'Counter Serial To', type: 'number', alignment: 'center' },
            { key: 'first_Bill_No', label: 'First Bill No' },
            { key: 'last_Bill_No', label: 'Last Bill No' },
            { key: 'cash_Amount', label: 'Cash', type: 'number', alignment: 'right' },
            { key: 'other_Amount', label: 'UPI / Card / Other', type: 'number', alignment: 'right' },
            { key: 'total_Amount', label: 'Total Sales', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t) => s.getCounterWiseSales(b, f, t)
        },
        {
          id: 'sales-trim',
          name: 'Turnover Adjustment',
          columns: [],
          fetchMethod: () => {}
        }
      ],

      // ══════════ OPERATIONS ═════════════════════════════════════════════════
      operations: [
        {
          id: 'kot-pending',
          name: 'Pending KOT Orders',
          columns: [
            { key: 'kot_Id', label: 'KOT ID', type: 'number', alignment: 'center' },
            { key: 'kot_No', label: 'KOT Number' },
            { key: 'kot_Time', label: 'KOT Time', type: 'date' },
            { key: 'order_Type', label: 'Channel' },
            { key: 'table_Name', label: 'Table' },
            { key: 'customer_Name', label: 'Customer' },
            { key: 'order_Status', label: 'Status' },
            { key: 'created_By', label: 'Waiter' },
            { key: 'total_Items', label: 'Items Count', type: 'number', alignment: 'center' },
            { key: 'total_Qty', label: 'Total Qty', type: 'number', alignment: 'center' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getKOTPending(b, f, t, till, shift)
        },
        {
          id: 'kot-status',
          name: 'KOT Status Audit',
          columns: [
            { key: 'kot_Id', label: 'KOT ID', type: 'number', alignment: 'center' },
            { key: 'kot_No', label: 'KOT Number' },
            { key: 'kot_Time', label: 'KOT Time', type: 'date' },
            { key: 'order_Type', label: 'Channel' },
            { key: 'table_Name', label: 'Table' },
            { key: 'customer_Name', label: 'Customer' },
            { key: 'order_Status', label: 'Status' },
            { key: 'created_By', label: 'Created By' },
            { key: 'bill_No', label: 'Bill No' },
            { key: 'bill_Amount', label: 'Bill Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getKOTStatus(b, f, t, till, shift)
        },
        {
          id: 'hourly-trend',
          name: 'Hourly Sales',
          columns: [
            { key: 'hour_Text', label: 'Hour Window', alignment: 'center' },
            { key: 'total_Bills', label: 'Bill Count', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right' },
            { key: 'average_Bill', label: 'Avg Spend / Bill', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getHourlyTrend(b, f, t, till, shift)
        },
        {
          id: 'table-revenue',
          name: 'Table-wise Revenue',
          columns: [
            { key: 'table_Code', label: 'Table Code' },
            { key: 'table_Name', label: 'Table Name' },
            { key: 'total_Bills', label: 'Bill Count', type: 'number', alignment: 'center' },
            { key: 'total_Revenue', label: 'Total Revenue', type: 'number', alignment: 'right' },
            { key: 'avg_Spend_Per_Table', label: 'Avg Spend / Table', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getTableWiseRevenue(b, f, t, till, shift)
        }
      ],

      // ══════════ FINANCE & COMPLIANCE ══════════════════════════════════════
      finance: [
        {
          id: 'gst-monthly',
          name: 'Monthly Sales GST Summary',
          columns: [
            { key: 'month_Name', label: 'Month Name' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'cgst', label: 'CGST', type: 'number', alignment: 'right' },
            { key: 'sgst', label: 'SGST', type: 'number', alignment: 'right' },
            { key: 'igst', label: 'IGST', type: 'number', alignment: 'right' },
            { key: 'amount', label: 'Total Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTMonthlySummary(b)
        },
        {
          id: 'gst-invoice',
          name: 'Sales GST Invoice Report',
          columns: [
            { key: 'name', label: 'Customer Name' },
            { key: 'gsT_NO', label: 'GSTIN No' },
            { key: 'invoicE_NO', label: 'Invoice No' },
            { key: 'invoicE_DATE', label: 'Invoice Date' },
            { key: 'suB_TOTAL', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'totaL_DISC', label: 'Total Disc', type: 'number', alignment: 'right' },
            { key: 'less', label: 'Less', type: 'number', alignment: 'right' },
            { key: 'taxablE_AMOUNT', label: 'Taxable Amount', type: 'number', alignment: 'right' },
            { key: 'totaL_CGST', label: 'Total CGST', type: 'number', alignment: 'right' },
            { key: 'totaL_SGST', label: 'Total SGST', type: 'number', alignment: 'right' },
            { key: 'totaL_IGST', label: 'Total IGST', type: 'number', alignment: 'right' },
            { key: 'net', label: 'Net Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTInvoiceReport(b, f, t)
        },
        {
          id: 'gst-breakup',
          name: 'Sales GST % Break Up Report',
          columns: [
            { key: 'cuS_NAME', label: 'Customer Name' },
            { key: 'cuS_GSTNO', label: 'GSTIN' },
            { key: 'invoicE_NO', label: 'Invoice No' },
            { key: 'invoicE_DATE', label: 'Date' },
            { key: 'bilL_TYPE', label: 'Bill Type' },
            { key: 'qty', label: 'Qty', type: 'number', alignment: 'center' },
            { key: 'totaL_DISC', label: 'Total Disc', type: 'number', alignment: 'right' },
            { key: 'taxablE_0', label: 'Taxable 0%', type: 'number', alignment: 'right' },
            { key: 'totaL_0', label: 'Total 0%', type: 'number', alignment: 'right' },
            { key: 'taxablE_5', label: 'Taxable 5%', type: 'number', alignment: 'right' },
            { key: 'cgsT_2_5', label: 'CGST 2.5%', type: 'number', alignment: 'right' },
            { key: 'sgsT_2_5', label: 'SGST 2.5%', type: 'number', alignment: 'right' },
            { key: 'totaL_5', label: 'Total 5%', type: 'number', alignment: 'right' },
            { key: 'taxablE_12', label: 'Taxable 12%', type: 'number', alignment: 'right' },
            { key: 'cgsT_6', label: 'CGST 6%', type: 'number', alignment: 'right' },
            { key: 'sgsT_6', label: 'SGST 6%', type: 'number', alignment: 'right' },
            { key: 'totaL_12', label: 'Total 12%', type: 'number', alignment: 'right' },
            { key: 'taxablE_18', label: 'Taxable 18%', type: 'number', alignment: 'right' },
            { key: 'cgsT_9', label: 'CGST 9%', type: 'number', alignment: 'right' },
            { key: 'sgsT_9', label: 'SGST 9%', type: 'number', alignment: 'right' },
            { key: 'totaL_18', label: 'Total 18%', type: 'number', alignment: 'right' },
            { key: 'taxablE_28', label: 'Taxable 28%', type: 'number', alignment: 'right' },
            { key: 'cgsT_14', label: 'CGST 14%', type: 'number', alignment: 'right' },
            { key: 'sgsT_14', label: 'SGST 14%', type: 'number', alignment: 'right' },
            { key: 'totaL_28', label: 'Total 28%', type: 'number', alignment: 'right' },
            { key: 'total', label: 'Grand Total', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTPercentageBreakup(b, f, t)
        },
        {
          id: 'gst-hsn',
          name: 'HSN Sales Details',
          columns: [
            { key: 'branch', label: 'Branch' },
            { key: 'financiyaL_YEAR', label: 'Financial Year' },
            { key: 'unit', label: 'Unit' },
            { key: 'qty', label: 'Qty', type: 'number', alignment: 'center' },
            { key: 'hsN_CODE', label: 'HSN' },
            { key: 'taxable', label: 'Taxable Value', type: 'number', alignment: 'right' },
            { key: 'cgst', label: 'CGST', type: 'number', alignment: 'right' },
            { key: 'sgst', label: 'SGST', type: 'number', alignment: 'right' },
            { key: 'igst', label: 'IGST', type: 'number', alignment: 'right' },
            { key: 'gsT_VALUE', label: 'GST Value', type: 'number', alignment: 'right' },
            { key: 'amount', label: 'Total Amount', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTHsnSummary(b, f, t)
        },
        {
          id: 'gst',
          name: 'GST Tax Report',
          columns: [
            { key: 'bill_No', label: 'Bill No' },
            { key: 'kot_No', label: 'KOT No' },
            { key: 'bill_Date', label: 'Bill Date', type: 'date' },
            { key: 'sub_Total', label: 'Sub Total', type: 'number', alignment: 'right' },
            { key: 'discount_Amount', label: 'Discount', type: 'number', alignment: 'right' },
            { key: 'taxable_Value', label: 'Taxable Value', type: 'number', alignment: 'right' },
            { key: 'cgst_Amount', label: 'CGST (2.5%)', type: 'number', alignment: 'right' },
            { key: 'sgst_Amount', label: 'SGST (2.5%)', type: 'number', alignment: 'right' },
            { key: 'tax_Amount', label: 'Total GST (5%)', type: 'number', alignment: 'right' },
            { key: 'grand_Total', label: 'Grand Total', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getGSTReport(b, f, t, till, shift)
        },
        {
          id: 'sales-trim',
          name: 'Turnover Adjustment',
          columns: [],
          fetchMethod: () => {}
        }
      ],

      // ══════════ INVENTORY & STOCK ═══════════════════════════════════════════
      inventory: [
        {
          id: 'stock-summary',
          name: 'Stock Summary Report',
          columns: [
            { key: 'product_Name', label: 'Product Name' },
            { key: 'category_Name', label: 'Category' },
            { key: 'uoM_Name', label: 'UOM' },
            { key: 'current_Stock', label: 'Current Stock', type: 'number', alignment: 'right' },
            { key: 'cost_Price', label: 'Cost Rate', type: 'number', alignment: 'right' },
            { key: 'selling_Price', label: 'Retail Rate', type: 'number', alignment: 'right' },
            { key: 'stock_Value', label: 'Valuation (Cost)', type: 'number', alignment: 'right' },
            { key: 'retail_Value', label: 'Valuation (Retail)', type: 'number', alignment: 'right' },
            { key: 'reorder_Level', label: 'Min Alert', type: 'number', alignment: 'right' },
            { key: 'stock_Status', label: 'Status', type: 'badge' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockSummary(b)
        },
        {
          id: 'stock-datewise',
          name: 'Stock Date Wise Audit Report',
          columns: [
            { key: 'product_Name', label: 'Product Name' },
            { key: 'category_Name', label: 'Category' },
            { key: 'uoM_Name', label: 'UOM' },
            { key: 'opening_Stock', label: 'Opening Qty', type: 'number', alignment: 'right' },
            { key: 'inward_Qty', label: 'Inward (+)', type: 'number', alignment: 'right' },
            { key: 'inward_Value', label: 'Inward Value (₹)', type: 'number', alignment: 'right' },
            { key: 'sales_Qty', label: 'Sales (-)', type: 'number', alignment: 'right' },
            { key: 'sales_Value', label: 'Sales Value (₹)', type: 'number', alignment: 'right' },
            { key: 'closing_Stock', label: 'Closing Stock', type: 'number', alignment: 'right' },
            { key: 'live_Stock', label: 'Live Stock', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockDateWise(b, f, t)
        },
        {
          id: 'stock-detailed',
          name: 'Stock Detailed Ledger Report',
          columns: [
            { key: 'txn_Date', label: 'Txn Date', type: 'date' },
            { key: 'reference_No', label: 'Reference No' },
            { key: 'txn_Type', label: 'Txn Type', type: 'badge' },
            { key: 'particulars', label: 'Particulars / Vendor / Customer' },
            { key: 'product_Name', label: 'Product Name' },
            { key: 'in_Qty', label: 'In (+)', type: 'number', alignment: 'right' },
            { key: 'out_Qty', label: 'Out (-)', type: 'number', alignment: 'right' },
            { key: 'rate', label: 'Rate (₹)', type: 'number', alignment: 'right' },
            { key: 'total_Amount', label: 'Amount (₹)', type: 'number', alignment: 'right' },
            { key: 'created_By', label: 'User' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockDetailed(b, 'ALL', f, t)
        },
        {
          id: 'stock-report',
          name: 'Stock Status Report',
          columns: [
            { key: 'product_Name', label: 'Product Name' },
            { key: 'category_Name', label: 'Category' },
            { key: 'uoM_Name', label: 'UOM' },
            { key: 'current_Stock', label: 'Current Stock', type: 'number', alignment: 'right' },
            { key: 'cost_Price', label: 'Cost Price', type: 'number', alignment: 'right' },
            { key: 'stock_Value', label: 'Stock Valuation', type: 'number', alignment: 'right' },
            { key: 'stock_Status', label: 'Availability', type: 'badge' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockReportWise(b, 'ALL')
        },
        {
          id: 'stock-group',
          name: 'Group Wise Stock Valuation',
          columns: [
            { key: 'category_Code', label: 'Group Code' },
            { key: 'category_Name', label: 'Category / Group' },
            { key: 'total_Items', label: 'Total Items', type: 'number', alignment: 'right' },
            { key: 'in_Stock_Items', label: 'In-Stock', type: 'number', alignment: 'right' },
            { key: 'out_Of_Stock_Items', label: 'Nil-Stock', type: 'number', alignment: 'right' },
            { key: 'total_Stock_Qty', label: 'Total Stock Qty', type: 'number', alignment: 'right' },
            { key: 'total_Cost_Value', label: 'Valuation (Cost)', type: 'number', alignment: 'right' },
            { key: 'total_Retail_Value', label: 'Valuation (Retail)', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockGroupWise(b)
        },
        {
          id: 'stock-supplier',
          name: 'Supplier Wise Inventory Report',
          columns: [
            { key: 'supplier_Code', label: 'Supplier Code' },
            { key: 'supplier_Name', label: 'Supplier / Vendor' },
            { key: 'product_Name', label: 'Product Name' },
            { key: 'current_Stock', label: 'Current Stock', type: 'number', alignment: 'right' },
            { key: 'last_Purchase_Rate', label: 'Last Purchase Rate', type: 'number', alignment: 'right' },
            { key: 'last_Inward_No', label: 'Last Inward No' },
            { key: 'last_Inward_Date', label: 'Last Inward Date', type: 'date' },
            { key: 'lifetime_Inward_Qty', label: 'Lifetime Inward Qty', type: 'number', alignment: 'right' },
            { key: 'lifetime_Inward_Value', label: 'Lifetime Inward Value', type: 'number', alignment: 'right' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockSupplierWise(b, 'ALL')
        },
        {
          id: 'stock-reorder',
          name: 'ReOrder Wise Deficit Report',
          columns: [
            { key: 'product_Name', label: 'Product Name' },
            { key: 'category_Name', label: 'Category' },
            { key: 'uoM_Name', label: 'UOM' },
            { key: 'current_Stock', label: 'Current Stock', type: 'number', alignment: 'right' },
            { key: 'reorder_Level', label: 'Min Threshold', type: 'number', alignment: 'right' },
            { key: 'deficit_Qty', label: 'Shortage / Deficit', type: 'number', alignment: 'right' },
            { key: 'cost_Price', label: 'Cost Price', type: 'number', alignment: 'right' },
            { key: 'estimated_Cost_To_Restock', label: 'Restock Cost (₹)', type: 'number', alignment: 'right' },
            { key: 'alert_Status', label: 'Urgency Level', type: 'badge' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockReorderWise(b)
        },
        {
          id: 'stock-reorder-product',
          name: 'Reorder Product Planning',
          columns: [
            { key: 'product_Name', label: 'Product Name' },
            { key: 'category_Name', label: 'Category' },
            { key: 'current_Stock', label: 'Current Stock', type: 'number', alignment: 'right' },
            { key: 'reorder_Threshold', label: 'Min Alert Level', type: 'number', alignment: 'right' },
            { key: 'suggested_Order_Qty', label: 'Suggested Order Qty', type: 'number', alignment: 'right' },
            { key: 'last_Purchase_Rate', label: 'Last Purchase Rate', type: 'number', alignment: 'right' },
            { key: 'estimated_Cost', label: 'Estimated PO Cost', type: 'number', alignment: 'right' },
            { key: 'last_Supplier_Name', label: 'Preferred Vendor' },
            { key: 'supplier_Phone', label: 'Vendor Contact' }
          ],
          fetchMethod: (b, f, t, till, shift) => s.getStockReorderProduct(b)
        }
      ]

    };
  }

  // ─── Turnover Adjustment (Sales Trim) Methods ────────────────────────────
  loadSalesTrimPreview(): void {
    if (!this.selectedBranchCode) return;
    this.salesTrimLoading = true;
    this.loading = true;
    this.cdr.detectChanges();

    this.reportsSvc.getSalesTrimPreview(
      this.selectedBranchCode,
      this.fromDate,
      this.toDate,
      this.salesTrimPercentage
    ).subscribe({
      next: (res: any) => {
        if (res?.status && res.data) {
          this.salesTrimData = res.data;
        } else {
          this.salesTrimData = null;
        }
        this.salesTrimLoading = false;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        console.error('[ReportCategory] SalesTrim preview error:', err);
        this.salesTrimData = null;
        this.salesTrimLoading = false;
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private trimDebounceTimer: any;

  onTrimPercentageKeyDown(event: KeyboardEvent): void {
    // Block negative '-', '+', and exponent 'e'/'E' to enforce strictly positive numbers
    if (['-', '+', 'e', 'E'].includes(event.key)) {
      event.preventDefault();
      return;
    }

    // Handle Up / Down arrow keys to strictly bound between 1 and 100
    if (event.key === 'ArrowUp') {
      const input = event.target as HTMLInputElement;
      const current = parseFloat(input?.value || '0');
      if (current >= 100) {
        event.preventDefault();
        input.value = '100';
        this.salesTrimPercentage = 100;
        return;
      }
    }
    if (event.key === 'ArrowDown') {
      const input = event.target as HTMLInputElement;
      const current = parseFloat(input?.value || '0');
      if (current <= 1) {
        event.preventDefault();
        input.value = '1';
        this.salesTrimPercentage = 1;
        return;
      }
    }

    // Allow navigation/editing keys
    if (
      event.key === 'Backspace' ||
      event.key === 'Tab' ||
      event.key === 'Delete' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'Enter' ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    // If key is a digit, check if projected value > 100
    if (/^[0-9]$/.test(event.key)) {
      const input = event.target as HTMLInputElement;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const currentVal = input.value || '';
      const projectedVal = currentVal.substring(0, start) + event.key + currentVal.substring(end);
      const parsed = parseFloat(projectedVal);

      if (!isNaN(parsed) && parsed > 100) {
        event.preventDefault();
        input.value = '100';
        this.salesTrimPercentage = 100;
        this.triggerTrimDebounce();
      }
    }
  }

  onTrimPercentageInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input) return;

    let val = input.value;
    if (val === '' || val === null || val === undefined) {
      return;
    }

    let parsed = parseFloat(val);
    if (isNaN(parsed)) return;

    // Strict boundary: clamp to 100 if > 100 immediately in DOM and state
    if (parsed > 100) {
      input.value = '100';
      this.salesTrimPercentage = 100;
    } else if (parsed < 0) {
      input.value = '1';
      this.salesTrimPercentage = 1;
    } else {
      this.salesTrimPercentage = parsed;
    }

    this.triggerTrimDebounce();
  }

  onTrimPercentagePaste(event: ClipboardEvent): void {
    event.preventDefault();
    const pasteText = event.clipboardData?.getData('text') || '';
    let parsed = parseFloat(pasteText);
    const input = event.target as HTMLInputElement;
    if (isNaN(parsed) || parsed < 1) {
      parsed = 1;
    } else if (parsed > 100) {
      parsed = 100;
    }
    if (input) {
      input.value = String(parsed);
    }
    this.salesTrimPercentage = parsed;
    this.triggerTrimDebounce();
  }

  private triggerTrimDebounce(): void {
    clearTimeout(this.trimDebounceTimer);
    this.trimDebounceTimer = setTimeout(() => {
      if (this.salesTrimPercentage > 0 && this.salesTrimPercentage <= 100) {
        this.loadSalesTrimPreview();
      }
    }, 350);
  }

  onTrimPercentageBlur(event?: Event): void {
    const input = (event?.target as HTMLInputElement) || (document.getElementById('trimPercentageInput') as HTMLInputElement);
    if (!this.salesTrimPercentage || this.salesTrimPercentage < 1) {
      this.salesTrimPercentage = 1;
      if (input) input.value = '1';
    } else if (this.salesTrimPercentage > 100) {
      this.salesTrimPercentage = 100;
      if (input) input.value = '100';
    } else if (input) {
      input.value = String(this.salesTrimPercentage);
    }
    this.loadSalesTrimPreview();
  }

  openTrimModal(): void {
    if (!this.salesTrimData || !this.salesTrimData.metrics?.original_Cash_Sales) {
      this.toastService.show('error', 'No eligible cash sales found for this period.');
      return;
    }
    this.showTrimConfirmModal = true;
  }

  closeTrimModal(): void {
    this.showTrimConfirmModal = false;
  }

  confirmApplyTrim(): void {
    this.isApplyingTrim = true;
    const payload = {
      branchCode: this.selectedBranchCode,
      fromDate: this.fromDate,
      toDate: this.toDate,
      targetPercentage: this.salesTrimPercentage,
      appliedBy: localStorage.getItem('Employee_Code') || localStorage.getItem('User_Name') || 'admin'
    };

    this.reportsSvc.applySalesTrim(payload).subscribe({
      next: (res: any) => {
        this.isApplyingTrim = false;
        this.showTrimConfirmModal = false;
        if (res?.status) {
          this.trimFeedbackMessage = `Successfully calibrated cash turnover to ${this.salesTrimPercentage}%!`;
          this.trimFeedbackType = 'success';
          this.toastService.show('success', this.trimFeedbackMessage);
          this.loadSalesTrimPreview();
        } else {
          this.trimFeedbackMessage = res?.message || 'Failed to adjust turnover.';
          this.trimFeedbackType = 'danger';
          this.toastService.show('error', this.trimFeedbackMessage);
        }
        this.cdr.detectChanges();
        setTimeout(() => {
          this.trimFeedbackMessage = '';
          this.cdr.detectChanges();
        }, 6000);
      },
      error: (err: any) => {
        this.isApplyingTrim = false;
        this.showTrimConfirmModal = false;
        this.trimFeedbackMessage = err?.error?.message || 'An error occurred while adjusting sales.';
        this.trimFeedbackType = 'danger';
        this.toastService.show('error', this.trimFeedbackMessage);
        this.cdr.detectChanges();
      }
    });
  }

  getFilteredTrimItems(): any[] {
    if (!this.salesTrimData?.items) return [];
    if (!this.salesTrimSearchText || !this.salesTrimSearchText.trim()) {
      return this.salesTrimData.items;
    }
    const q = this.salesTrimSearchText.toLowerCase().trim();
    return this.salesTrimData.items.filter((it: any) =>
      (it.product_Name || '').toLowerCase().includes(q) ||
      (it.category_Code || '').toLowerCase().includes(q)
    );
  }

  getTrimItemsTotalOriginalQty(): number {
    return (this.salesTrimData?.items || []).reduce((sum: number, it: any) => sum + (Number(it.original_Qty) || 0), 0);
  }

  getTrimItemsTotalAdjustedQty(): number {
    return (this.salesTrimData?.items || []).reduce((sum: number, it: any) => sum + (Number(it.adjusted_Qty) || 0), 0);
  }

  getTrimItemsTotalOriginalAmount(): number {
    return (this.salesTrimData?.items || []).reduce((sum: number, it: any) => sum + (Number(it.original_Amount) || 0), 0);
  }

  getTrimItemsTotalAdjustedAmount(): number {
    return (this.salesTrimData?.items || []).reduce((sum: number, it: any) => sum + (Number(it.adjusted_Amount) || 0), 0);
  }

  getTrimReductionAmount(): number {
    if (!this.salesTrimData?.metrics) return 0;
    const m = this.salesTrimData.metrics;
    if (m.cash_Reduction_Amount !== undefined && m.cash_Reduction_Amount !== null && Number(m.cash_Reduction_Amount) > 0) {
      return Number(m.cash_Reduction_Amount);
    }
    const orig = Number(m.original_Cash_Sales) || 0;
    const target = Number(m.target_Cash_Sales) || 0;
    return Math.max(0, orig - target);
  }

  getTrimOriginalCashBills(): number {
    if (!this.salesTrimData?.metrics) return 0;
    const m = this.salesTrimData.metrics;
    return Number(m.original_Cash_Bills || m.total_Cash_Bills || 0);
  }
}
