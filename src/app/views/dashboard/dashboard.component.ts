import { Component, OnInit, OnDestroy, AfterViewInit, ChangeDetectorRef, HostListener, inject, ViewChild, ElementRef } from '@angular/core';
import flatpickr from 'flatpickr';
import type { Instance as FlatpickrInstance } from 'flatpickr/dist/types/instance';
import { fyDefaultDate, getSelectedFinancialYear } from '../../core/financial-year/financial-year.context';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of, Subscription, timer } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ChartjsComponent } from '@coreui/angular-chartjs';
import { ReportsService } from '../reports/reports.service';
import { PosService } from '../pos/pos.service';
import { PreOrderService } from '../pre-order/pre-order.service';
import { BranchSettingsService } from '../settings/branch-settings.service';
import { FeatureAccessService } from '../../core/services/feature-access.service';
import { AuthService } from '../../core/auth/auth.service';
import { BranchService } from '../masters/branch/branch.service';
import { CounterService } from '../masters/counter/counter.service';
import { ShiftService } from '../masters/shift/shift.service';
import { TenderService } from '../masters/tender/tender.service';

interface KpiData {
  todaySales: number;
  totalBills: number;
  advanceCollected: number;
  totalKots: number;
  dineInCount: number;
  takeawayCount: number;
  occupiedTables: number;
  totalTables: number;
  totalCustomers: number;
  pendingKots: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, ChartjsComponent, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss']
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  // ===== From / To Date: thani thani flatpickr =====
  @ViewChild('fromDateInput') fromDateInput?: ElementRef<HTMLInputElement>;
  @ViewChild('toDateInput') toDateInput?: ElementRef<HTMLInputElement>;
  private fromPicker: FlatpickrInstance | null = null;
  private toPicker: FlatpickrInstance | null = null;

  ngAfterViewInit(): void {
    this.initDatePickers();
  }

  private initDatePickers(): void {
    const fy = getSelectedFinancialYear();
    const common: any = {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'd M Y',
      allowInput: false,
      disableMobile: true,
      minDate: fy.start,
      maxDate: fy.end
    };
    if (this.fromDateInput?.nativeElement) {
      this.fromPicker = flatpickr(this.fromDateInput.nativeElement, {
        ...common,
        defaultDate: this.fromDate || undefined,
        onChange: (_sel: Date[], str: string) => this.onFromDatePicked(str)
      }) as FlatpickrInstance;
    }
    if (this.toDateInput?.nativeElement) {
      this.toPicker = flatpickr(this.toDateInput.nativeElement, {
        ...common,
        defaultDate: this.toDate || undefined,
        minDate: this.fromDate || fy.start,
        onChange: (_sel: Date[], str: string) => this.onToDatePicked(str)
      }) as FlatpickrInstance;
    }
  }

  onFromDatePicked(value: string): void {
    if (!value || value === this.fromDate) return;
    this.fromDate = value;
    // To date From-ku munnaadi irundhaa, To = From
    if (this.toDate && this.toDate < value) {
      this.toDate = value;
      this.toPicker?.setDate(value, false);
    }
    this.toPicker?.set('minDate', value);
    this.activePreset = 'custom';
    this.loadAllDashboardData(true);
  }

  onToDatePicked(value: string): void {
    if (!value || value === this.toDate) return;
    this.toDate = value;
    this.activePreset = 'custom';
    this.loadAllDashboardData(true);
  }

  /** Presets / matha idathula date maarinaa pickers-um sync */
  private syncDatePickers(): void {
    this.fromPicker?.setDate(this.fromDate, false);
    this.toPicker?.set('minDate', this.fromDate);
    this.toPicker?.setDate(this.toDate, false);
  }

  // ===== DASHBOARD METADATA =====
  currentTime: string = '';
  currentDate: string = '';
  branchName: string = 'Main Branch';
  branchCode: string = '';
  employeeName: string = 'Admin';
  systemOnline: boolean = true;
  fromDate: string = '';
  toDate: string = '';

  // Hourly Chart Configuration
  hourlyChartType: 'line' | 'bar' = 'line';
  rawHourlyTrend: any[] = [];
  totalHourlySales: number = 0;

  // ===== BRANCH, TILL & SHIFT FILTERING =====
  branches: any[] = [];
  counters: any[] = [];
  shifts: any[] = [];
  selectedTill: string = 'ALL';
  selectedShiftCode: string = 'ALL';
  currentShiftName: string = '';
  isAdmin: boolean = false;

  // Custom Dropdown & Calendar Open States
  isBranchDropdownOpen: boolean = false;
  isTillDropdownOpen: boolean = false;
  isShiftDropdownOpen: boolean = false;
  isDatepickerOpen: boolean = false;

  // Custom Calendar State
  calendarViewDate: Date = new Date();
  calendarDays: any[] = [];
  dateSelectionStep: 'start' | 'end' = 'start';
  tempFromDate: string = '';
  tempToDate: string = '';
  activePreset: 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'custom' = 'today';

  get calendarMonthYearLabel(): string {
    return this.calendarViewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  /** Admin-ku "All Branches" option: branchCode = 'ALL' */
  readonly ALL_BRANCHES = 'ALL';

  get isAllBranches(): boolean {
    return this.branchCode === this.ALL_BRANCHES;
  }

  /** Branch settings check-ku: ALL-na login branch settings use aagum */
  private get settingsBranchCode(): string | undefined {
    return this.isAllBranches ? undefined : (this.branchCode || undefined);
  }

  get selectedBranchDisplayName(): string {
    if (this.isAllBranches) return 'All Branches';
    const b = this.branches.find(x => x.Branch_Code === this.branchCode);
    return b ? b.Branch_Name : (this.branchName || 'Select Branch');
  }

  get selectedTillDisplayName(): string {
    if (this.selectedTill === 'ALL') return 'All Counters';
    const c = this.counters.find(x => (x.Counter_Code || x.Till_Code) === this.selectedTill);
    if (c) return c.Counter_Name || c.Counter_Code;
    // Counter list innum load aagalaina: login-la select panna counter peyar
    const storedCode = localStorage.getItem('Till_Code');
    const storedName = localStorage.getItem('Till_Name');
    if (storedCode === this.selectedTill && storedName && storedName !== storedCode) return storedName;
    return this.selectedTill;
  }

  get selectedShiftDisplayName(): string {
    if (this.selectedShiftCode === 'ALL') return 'All Shifts';
    const s = this.shifts.find(x => x.Shift_Code === this.selectedShiftCode);
    return s ? s.Shift_Name : (this.currentShiftName || this.selectedShiftCode);
  }

  toggleBranchDropdown(event: MouseEvent) {
    event.stopPropagation();
    this.isBranchDropdownOpen = !this.isBranchDropdownOpen;
    this.isTillDropdownOpen = false;
    this.isShiftDropdownOpen = false;
    this.isDatepickerOpen = false;
  }

  toggleTillDropdown(event: MouseEvent) {
    event.stopPropagation();
    this.isTillDropdownOpen = !this.isTillDropdownOpen;
    this.isBranchDropdownOpen = false;
    this.isShiftDropdownOpen = false;
    this.isDatepickerOpen = false;
  }

  toggleShiftDropdown(event: MouseEvent) {
    event.stopPropagation();
    this.isShiftDropdownOpen = !this.isShiftDropdownOpen;
    this.isBranchDropdownOpen = false;
    this.isTillDropdownOpen = false;
    this.isDatepickerOpen = false;
  }

  toggleDatepicker(event: MouseEvent) {
    event.stopPropagation();
    this.isDatepickerOpen = !this.isDatepickerOpen;
    this.isBranchDropdownOpen = false;
    this.isTillDropdownOpen = false;
    this.isShiftDropdownOpen = false;

    if (this.isDatepickerOpen) {
      this.tempFromDate = this.fromDate;
      this.tempToDate = this.toDate;
      this.dateSelectionStep = 'start';
      if (this.fromDate) {
        const parts = this.fromDate.split('-');
        if (parts.length === 3) {
          this.calendarViewDate = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
        }
      } else {
        this.calendarViewDate = new Date();
      }
      this.generateCalendar();
    }
  }

  prevMonth(event: MouseEvent) {
    event.stopPropagation();
    this.calendarViewDate = new Date(this.calendarViewDate.getFullYear(), this.calendarViewDate.getMonth() - 1, 1);
    this.generateCalendar();
  }

  nextMonth(event: MouseEvent) {
    event.stopPropagation();
    this.calendarViewDate = new Date(this.calendarViewDate.getFullYear(), this.calendarViewDate.getMonth() + 1, 1);
    this.generateCalendar();
  }

  selectPreset(preset: 'today' | 'yesterday' | 'last7' | 'thisMonth', event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.activePreset = preset;
    const now = new Date();

    if (preset === 'today') {
      this.tempFromDate = this.formatDate(now);
      this.tempToDate = this.formatDate(now);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      this.tempFromDate = this.formatDate(y);
      this.tempToDate = this.formatDate(y);
    } else if (preset === 'last7') {
      const past = new Date(now);
      past.setDate(now.getDate() - 6);
      this.tempFromDate = this.formatDate(past);
      this.tempToDate = this.formatDate(now);
    } else if (preset === 'thisMonth') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      this.tempFromDate = this.formatDate(first);
      this.tempToDate = this.formatDate(now);
    }

    this.fromDate = this.tempFromDate;
    this.toDate = this.tempToDate;
    this.isDatepickerOpen = false;
    this.generateCalendar();
    this.loadAllDashboardData(true);
  }

  onDateCellClick(day: any, event: MouseEvent) {
    event.stopPropagation();
    this.activePreset = 'custom';

    if (this.dateSelectionStep === 'start') {
      this.tempFromDate = day.dateStr;
      this.tempToDate = day.dateStr;
      this.dateSelectionStep = 'end';
    } else {
      if (day.dateStr < this.tempFromDate) {
        this.tempToDate = this.tempFromDate;
        this.tempFromDate = day.dateStr;
      } else {
        this.tempToDate = day.dateStr;
      }
      this.dateSelectionStep = 'start';
    }
    this.generateCalendar();
  }

  applyDateSelection(event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.fromDate = this.tempFromDate || this.fromDate;
    this.toDate = this.tempToDate || this.toDate;
    this.isDatepickerOpen = false;
    this.loadAllDashboardData(true);
  }

  cancelDateSelection(event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.isDatepickerOpen = false;
  }

  generateCalendar() {
    const year = this.calendarViewDate.getFullYear();
    const month = this.calendarViewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const startDayOfWeek = firstDay.getDay(); // 0 = Sun
    const totalDays = lastDay.getDate();

    const days: any[] = [];
    const todayStr = this.formatDate(new Date());

    // Preceding days from previous month
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const dayNum = prevMonthLastDay - i;
      const d = new Date(year, month - 1, dayNum);
      const dStr = this.formatDate(d);
      days.push(this.buildCalendarDayObj(d, dStr, dayNum, false, todayStr));
    }

    // Current month days
    for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
      const d = new Date(year, month, dayNum);
      const dStr = this.formatDate(d);
      days.push(this.buildCalendarDayObj(d, dStr, dayNum, true, todayStr));
    }

    // Trailing days from next month
    const remainingSlots = 42 - days.length;
    for (let dayNum = 1; dayNum <= remainingSlots; dayNum++) {
      const d = new Date(year, month + 1, dayNum);
      const dStr = this.formatDate(d);
      days.push(this.buildCalendarDayObj(d, dStr, dayNum, false, todayStr));
    }

    this.calendarDays = days;
  }

  private buildCalendarDayObj(d: Date, dStr: string, dayNumber: number, isCurrentMonth: boolean, todayStr: string) {
    const isStart = dStr === this.tempFromDate;
    const isEnd = dStr === this.tempToDate;
    const isInRange = Boolean(this.tempFromDate && this.tempToDate && dStr >= this.tempFromDate && dStr <= this.tempToDate);

    return {
      date: d,
      dateStr: dStr,
      dayNumber,
      isCurrentMonth,
      isToday: dStr === todayStr,
      isStart,
      isEnd,
      isInRange,
      isSelected: isStart || isEnd
    };
  }

  selectAllBranches(event?: MouseEvent) {
    if (event) event.stopPropagation();
    if (!this.isAdmin) return;
    this.isBranchDropdownOpen = false;
    this.branchCode = this.ALL_BRANCHES;
    this.branchName = 'All Branches';
    this.selectedTill = 'ALL';
    this.selectedShiftCode = 'ALL';
    this.loadCountersForBranch();
    this.loadShiftsForBranch();
    this.loadAllDashboardData();
  }

  selectBranchItem(b: any, event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.isBranchDropdownOpen = false;
    this.branchCode = b.Branch_Code;
    this.branchName = b.Branch_Name;
    this.selectedTill = 'ALL';
    this.selectedShiftCode = 'ALL';
    this.loadCountersForBranch();
    this.loadShiftsForBranch();
    this.loadAllDashboardData();
  }

  selectTillItem(code: string, event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.isTillDropdownOpen = false;
    this.selectedTill = code;
    this.onTillChange();
  }

  selectShiftItem(code: string, event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.isShiftDropdownOpen = false;
    this.selectedShiftCode = code;
    const matched = this.shifts.find((s: any) => s.Shift_Code === code);
    if (matched) this.currentShiftName = matched.Shift_Name;
    this.onShiftChange();
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.isBranchDropdownOpen = false;
    this.isTillDropdownOpen = false;
    this.isShiftDropdownOpen = false;
    this.isDatepickerOpen = false;
  }

  // ===== KPI STATES =====
  kpi: KpiData = {
    todaySales: 0,
    totalBills: 0,
    advanceCollected: 0,
    totalKots: 0,
    dineInCount: 0,
    takeawayCount: 0,
    occupiedTables: 0,
    totalTables: 0,
    totalCustomers: 0,
    pendingKots: 0
  };

  // ===== LIVE KOT & TABLES STATS =====
  kotCounts = { new: 0, preparing: 0, ready: 0, served: 0 };
  recentKots: any[] = [];
  floorTables: any[] = [];
  
  // ===== TOP SELLING & TRANSACTIONS =====
  topSellingItems: any[] = [];
  categorySales: any[] = [];
  recentTransactions: any[] = [];
  totalPaymentSales: number = 0;

  // ===== DYNAMIC CHART LEGEND ITEMS =====
  orderTypeLegendItems: { label: string; amount?: number; pct: number; color: string }[] = [];
  paymentLegendItems: { label: string; amount?: number; pct: number; color: string }[] = [];

  // ===== CHART DATA CONFIGS =====
  hourlyChartData: any = {};
  hourlyChartOptions: any = {};

  orderTypeChartData: any = {};
  orderTypeChartOptions: any = {};

  paymentChartData: any = {};
  paymentChartOptions: any = {};

  // ===== LIFECYCLE SUBSCRIPTIONS =====
  private timerSub?: Subscription;
  private refreshSub?: Subscription;
  loading: boolean = true;

  private branchSettingsService = inject(BranchSettingsService);
  private featureAccessService = inject(FeatureAccessService);
  public authService = inject(AuthService);
  private branchService = inject(BranchService);
  private counterService = inject(CounterService);
  private shiftService = inject(ShiftService);
  private tenderService = inject(TenderService);
  private preOrderService = inject(PreOrderService);

  constructor(
    private reportsService: ReportsService,
    private posService: PosService,
    private cdr: ChangeDetectorRef
  ) {}

  /**
   * Mode check getter — used in template to hide KOT/Table widgets in Bakery/Counter mode.
   * Pure read-only, no side effects on business logic.
   */
  get isBakery(): boolean {
    return this.branchSettingsService.isBakeryMode(this.settingsBranchCode);
  }

  get isTableEnabled(): boolean {
    return this.branchSettingsService.isTableManagementEnabled(this.settingsBranchCode);
  }

  get isCounterShiftEnabled(): boolean {
    return this.branchSettingsService.isCounterShiftSessionEnabled(this.settingsBranchCode);
  }

  canShow(widgetKey: string): boolean {
    return this.featureAccessService.canShowWidget(widgetKey);
  }

  ngOnInit() {
    // Selected FY-kulla default date (current FY-na innaikku, old FY-na 31-Mar)
    this.fromDate = fyDefaultDate();
    this.toDate = fyDefaultDate();

    this.isAdmin = this.authService.isAdmin();
    if (this.isAdmin) {
      this.selectedTill = 'ALL';
      this.selectedShiftCode = 'ALL';
      this.loadBranchList();
    } else {
      this.selectedTill = localStorage.getItem('Till_Code') || localStorage.getItem('selected_till_code') || 'C00001';
      this.selectedShiftCode = localStorage.getItem('active_shift_code') || localStorage.getItem('Selected_Shift_Code') || 'SH00001';
    }

    this.initMetadataAndLoad();
    this.startClock();
    this.startRefreshLoop();
  }

  loadBranchList() {
    this.branchService.getBranches().subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.branches = list.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');
        this.loadCountersForBranch();
        this.loadShiftsForBranch();
      },
      error: () => {
        this.loadCountersForBranch();
        this.loadShiftsForBranch();
      }
    });
  }

  loadCountersForBranch() {
    this.counterService.getCounters(this.branchCode).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.counters = list.filter((c: any) => !this.branchCode || this.branchCode === 'ALL' || c.Branch_Code === this.branchCode);
      },
      error: () => {
        this.counters = [];
      }
    });
  }

  loadShiftsForBranch() {
    this.shiftService.getShifts(this.branchCode).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.shifts = list.filter((s: any) => s.Is_Active === 'Y' || s.Is_Active === 'A');
        if (!this.isAdmin) {
          const matched = this.shifts.find((s: any) => s.Shift_Code === this.selectedShiftCode);
          if (matched) {
            this.currentShiftName = matched.Shift_Name;
          }
        }
      },
      error: () => {
        this.shifts = [];
      }
    });
  }

  onBranchChange(event: any) {
    const code = event.target.value;
    this.branchCode = code;
    const b = this.branches.find(x => x.Branch_Code === code);
    if (b) this.branchName = b.Branch_Name;
    this.selectedTill = 'ALL';
    this.selectedShiftCode = 'ALL';
    this.loadCountersForBranch();
    this.loadShiftsForBranch();
    this.loadAllDashboardData();
  }

  onTillChange() {
    this.loadAllDashboardData();
  }

  onShiftChange() {
    this.loadAllDashboardData();
  }

  private initMetadataAndLoad() {
    const loginData = localStorage.getItem('Login_Details');
    if (loginData) {
      try {
        const parsed = JSON.parse(loginData);
        this.employeeName = parsed.Employee_Name || parsed.User_Name || 'Admin';
        if (parsed.Branch_Code) this.branchCode = parsed.Branch_Code;
        if (parsed.Branch_Name) this.branchName = parsed.Branch_Name;
      } catch (e) {
      }
    }

    // Admin login: default "All Branches" (ella branch data). Matha users: avanga login branch mattum.
    if (this.isAdmin) {
      this.branchCode = this.ALL_BRANCHES;
      this.branchName = 'All Branches';
    }

    this.loadShiftsForBranch();

    if (!this.branchCode) {
      // First-time fresh login: resolve branch from backend and immediately fetch dashboard
      this.posService.getBranches().subscribe({
        next: (res: any) => {
          const list = (res?.data || res || []).filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');
          const branch = list.find((b: any) => (b.Branch_Name || '').toLowerCase().includes('villivakkam')) || list[0];
          if (branch) {
            this.branchCode = branch.Branch_Code || '';
            this.branchName = branch.Branch_Name || 'Main Branch';
            if (loginData) {
              try {
                const parsed = JSON.parse(loginData);
                parsed.Branch_Code = this.branchCode;
                parsed.Branch_Name = this.branchName;
                localStorage.setItem('Login_Details', JSON.stringify(parsed));
              } catch (e) {}
            }
          }
          this.loadShiftsForBranch();
          this.loadAllDashboardData();
        },
        error: () => {
          this.loadAllDashboardData();
        }
      });
    } else {
      this.loadAllDashboardData();
    }
  }

  getGreeting(): string {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      return 'Good Morning';
    } else if (hour >= 12 && hour < 17) {
      return 'Good Afternoon';
    } else if (hour >= 17 && hour < 21) {
      return 'Good Evening';
    } else {
      return 'Good Night';
    }
  }

  // ===== REALTIME CLOCK LOOP =====
  private startClock() {
    this.timerSub = timer(0, 1000).subscribe(() => {
      const now = new Date();
      this.currentDate = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      this.currentTime = now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit' });
      this.cdr.detectChanges();
    });
  }

  // ===== AUTO REFRESH LOOP (Every 60s) =====
  private startRefreshLoop() {
    this.refreshSub = timer(60000, 60000).subscribe(() => {
      this.loadAllDashboardData(false);
    });
  }

  // ===== DATA FETCH & ORCHESTRATION =====
  loadAllDashboardData(showSpinner = true) {
    if (showSpinner) {
      this.loading = true;
    }
    this.systemOnline = true;

    if (!this.fromDate) {
      this.fromDate = fyDefaultDate();
    }
    if (!this.toDate) {
      this.toDate = fyDefaultDate();
    }

    const start = this.fromDate;
    const end = this.toDate;
    const tillToQuery = this.isAdmin ? (this.selectedTill || 'ALL') : (this.selectedTill || 'ALL');
    const shiftToQuery = this.isAdmin ? (this.selectedShiftCode || 'ALL') : (this.selectedShiftCode || 'ALL');

    forkJoin({
      summary: this.reportsService.getDashboardSummary(this.branchCode, start, end, tillToQuery, undefined, shiftToQuery),
      hourlyTrend: this.reportsService.getHourlyTrend(this.branchCode, start, end, tillToQuery, shiftToQuery),
      paymentBreakup: this.reportsService.getDaySummary(this.branchCode, start, end, tillToQuery, shiftToQuery),
      topProducts: this.reportsService.getTopProducts(this.branchCode, start, end, tillToQuery, shiftToQuery),
      categorySales: this.reportsService.getCategoryWise(this.branchCode, start, end, tillToQuery, shiftToQuery),
      recentBills: this.reportsService.getBillWise(this.branchCode, start, end, tillToQuery, shiftToQuery),
      tenders: this.tenderService.getTenders(),
      preOrders: this.branchCode
        ? this.preOrderService
            .getPreOrderList(this.branchCode, start, end, 'ALL', undefined, 'BOOKING')
            .pipe(catchError(() => of({ status: false, data: [] })))
        : of({ status: false, data: [] })
    }).subscribe({
      next: (res: any) => {
        const preOrderRows: any[] = Array.isArray(res.preOrders?.data) ? res.preOrders.data : [];
        const advanceCollected = preOrderRows.reduce((sum, p) => {
          const status = String(this.getVal(p, 'Order_Status', '')).toUpperCase().trim();
          if (status === 'CANCELLED') {
            return sum;
          }
          return sum + (Number(this.getVal(p, 'Advance_Amount')) || 0);
        }, 0);

        // 1. Process KPI Summary Cards
        if (res.summary && res.summary.status) {
          const s = res.summary.data;
          this.kpi = {
            todaySales: Number(this.getVal(s, 'Today_Sales')) || 0,
            totalBills: Number(this.getVal(s, 'Total_Bills')) || 0,
            advanceCollected,
            totalKots: Number(this.getVal(s, 'Total_KOTs')) || Number(this.getVal(s, 'Total_Kots')) || 0,
            dineInCount: Number(this.getVal(s, 'DineIn_Count')) || Number(this.getVal(s, 'DineInCount')) || 0,
            takeawayCount: Number(this.getVal(s, 'Takeaway_Count')) || Number(this.getVal(s, 'TakeawayCount')) || 0,
            occupiedTables: Number(this.getVal(s, 'Occupied_Tables')) || 0,
            totalTables: Number(this.getVal(s, 'Total_Tables')) || 0,
            totalCustomers: Number(this.getVal(s, 'Total_Customers')) || 0,
            pendingKots: Number(this.getVal(s, 'Pending_KOTs')) || Number(this.getVal(s, 'Pending_Kots')) || 0
          };
        } else {
          this.kpi.advanceCollected = advanceCollected;
        }

        // 2. Process Hourly Sales Trend Chart
        this.buildHourlyChart(res.hourlyTrend?.data || []);

        // 3. Process Payment Collection Bar Chart (from Tender Master)
        this.buildPaymentChart(res.paymentBreakup?.data, res.tenders, res.recentBills?.data || []);

        // 4. Process Top Selling Items Leaderboard (Clean, no mock fallbacks)
        this.topSellingItems = (res.topProducts?.data || []).slice(0, 5).map((item: any) => ({
          Product_Name: this.getVal(item, 'Product_Name'),
          Total_Qty: Number(this.getVal(item, 'Total_Qty')) || 0,
          Total_Revenue: Number(this.getVal(item, 'Total_Revenue')) || 0
        }));

        // 5. Process Category Wise Sales (Clean, no mock fallbacks)
        this.categorySales = (res.categorySales?.data || []).slice(0, 5).map((cat: any) => ({
          Category_Name: this.getVal(cat, 'Category_Name') || this.getVal(cat, 'category_Name') || 'General',
          Total_Qty: Number(this.getVal(cat, 'Total_Qty')) || Number(this.getVal(cat, 'total_Qty')) || 0,
          Total_Amount: Number(this.getVal(cat, 'Total_Amount')) || Number(this.getVal(cat, 'total_Amount')) || 0
        }));

        // 6. Process Recent Transactions Table (Filtered by Till / Cashier)
        const allBills = res.recentBills?.data || [];
        const filteredBills = (this.selectedTill && this.selectedTill !== 'ALL')
          ? allBills.filter((bill: any) => {
              const tCode = this.getVal(bill, 'Till_Code', '');
              const createdBy = this.getVal(bill, 'Created_By', '');
              if (!this.isAdmin) {
                return tCode === this.selectedTill || (this.employeeName && createdBy && createdBy.toLowerCase() === this.employeeName.toLowerCase());
              }
              return tCode === this.selectedTill;
            })
          : allBills;

        this.recentTransactions = filteredBills.slice(0, 5).map((bill: any) => ({
          Bill_No: this.getVal(bill, 'Bill_No'),
          Bill_Time: this.getVal(bill, 'Bill_Time') || this.getVal(bill, 'Created_On'),
          Table_Name: this.getVal(bill, 'Table_Name') || this.getVal(bill, 'Order_Type'),
          Grand_Total: Number(this.getVal(bill, 'Grand_Total')) || Number(this.getVal(bill, 'Net_Amount')) || 0,
          Payment_Mode: this.getVal(bill, 'Payment_Mode')
        }));

        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('[Dashboard] Error loading statistics:', err);
        this.systemOnline = false;
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // ===== KOT PROCESSING =====
  private processKots(kotList: any[]) {
    // Map counts
    this.kotCounts = { new: 0, preparing: 0, ready: 0, served: 0 };
    
    kotList.forEach(k => {
      const status = (this.getVal(k, 'Order_Status', '')).toUpperCase();
      if (status === 'KOT' || status === 'NEW') {
        this.kotCounts.new++;
      } else if (status === 'PREPARING') {
        this.kotCounts.preparing++;
      } else if (status === 'READY') {
        this.kotCounts.ready++;
      } else if (status === 'SERVED' || status === 'CHECKOUT' || status === 'COMPLETED') {
        this.kotCounts.served++;
      }
    });

    // Recent 5 KOTs for quick activity stream
    this.recentKots = kotList.slice(0, 5).map(k => {
      const rawStatus = (this.getVal(k, 'Order_Status', 'New')).toLowerCase();
      let badgeClass = 'badge-new';
      let statusText = 'New';

      if (rawStatus.includes('prep') || rawStatus === 'kot') {
        badgeClass = 'badge-preparing';
        statusText = 'Preparing';
      } else if (rawStatus.includes('read')) {
        badgeClass = 'badge-ready';
        statusText = 'Ready';
      } else if (rawStatus.includes('serv') || rawStatus.includes('done')) {
        badgeClass = 'badge-served';
        statusText = 'Served';
      }

      return {
        kotNo: this.getVal(k, 'KOT_No') || '#' + this.getVal(k, 'KOT_Id'),
        tableName: this.getVal(k, 'Table_Name') || 'Takeaway',
        statusText: statusText,
        badgeClass: badgeClass,
        time: this.formatTime(new Date(this.getVal(k, 'KOT_Time') || this.getVal(k, 'Created_On') || new Date()))
      };
    });
  }

  // ===== TABLE OCCUPANCY MAPPING =====
  private processFloorTables(tables: any, kotStatus: any, rawKotList: any) {
    // Build map of occupied tables: TableCode / TableName -> 'KOT' | 'CHECKOUT'
    const tableStatusMap = new Map<string, string>();
    
    // 1. Scan active KOTs from POS live endpoint (/api/kot/KOTList)
    const activeKots = Array.isArray(rawKotList) ? rawKotList : (rawKotList?.data || []);
    activeKots.forEach((k: any) => {
      const isActive = String(this.getVal(k, 'Is_Active', 'A')).toUpperCase();
      const orderStatus = String(this.getVal(k, 'Order_Status', '')).trim().toUpperCase();
      
      if (isActive === 'A' && orderStatus !== 'BILLED' && orderStatus !== 'CANCELLED') {
        const tCode = String(this.getVal(k, 'Table_Code', '')).trim().toUpperCase();
        const tName = String(this.getVal(k, 'Table_Name', '')).trim().toUpperCase();
        const status = orderStatus === 'CHECKOUT' ? 'CHECKOUT' : 'KOT';
        
        if (tCode) tableStatusMap.set(tCode, status);
        if (tName) tableStatusMap.set(tName, status);
      }
    });

    // 2. Also scan kotStatus report records (supplement/fallback)
    const reportKots = Array.isArray(kotStatus) ? kotStatus : (kotStatus?.data || []);
    reportKots.forEach((k: any) => {
      const orderStatus = String(this.getVal(k, 'Order_Status', '')).trim().toUpperCase();
      if (orderStatus !== 'BILLED' && orderStatus !== 'CANCELLED') {
        const tCode = String(this.getVal(k, 'Table_Code', '')).trim().toUpperCase();
        const tName = String(this.getVal(k, 'Table_Name', '')).trim().toUpperCase();
        const status = orderStatus === 'CHECKOUT' ? 'CHECKOUT' : 'KOT';
        
        if (tCode && !tableStatusMap.has(tCode)) tableStatusMap.set(tCode, status);
        if (tName && !tableStatusMap.has(tName)) tableStatusMap.set(tName, status);
      }
    });

    const rawTables = Array.isArray(tables) ? tables : (tables?.data || []);
    this.floorTables = (rawTables || [])
      .filter((t: any) => String(this.getVal(t, 'Is_Active', 'A')).toUpperCase() !== 'D')
      .map((t: any) => {
        const tCode = String(this.getVal(t, 'Table_Code', '')).trim();
        const tName = String(this.getVal(t, 'Table_Name', '')).trim() || tCode;
        
        const codeKey = tCode.toUpperCase();
        const nameKey = tName.toUpperCase();
        
        const activeStatus = tableStatusMap.get(codeKey) || tableStatusMap.get(nameKey);
        
        let statusClass = 'table-available';
        let statusText = 'Available';

        if (activeStatus === 'CHECKOUT') {
          statusClass = 'table-billing';
          statusText = 'Checkout';
        } else if (activeStatus === 'KOT') {
          statusClass = 'table-occupied';
          statusText = 'Occupied';
        } else if (String(this.getVal(t, 'Table_Status', '')).trim().toLowerCase() === 'reserved') {
          statusClass = 'table-reserved';
          statusText = 'Reserved';
        }

        return {
          code: tCode,
          name: tName,
          statusClass: statusClass,
          statusText: statusText
        };
      });
  }

  // ===== CHART BUILDERS =====
  setHourlyChartType(type: 'line' | 'bar') {
    this.hourlyChartType = type;
    this.buildHourlyChart(this.rawHourlyTrend);
  }

  private buildHourlyChart(trend: any[]) {
    this.rawHourlyTrend = trend || [];
    const isSingleDay = !this.fromDate || !this.toDate || this.fromDate === this.toDate;

    let labels: string[] = [];
    let values: number[] = [];

    // Check if trend contains actual calendar dates (e.g. 2026-10-01 or 01-10-2026)
    const hasCalendarDateLabels = Array.isArray(trend) && trend.some(t => {
      const txt = String(this.getVal(t, 'Date', '') || this.getVal(t, 'Date_Text', '') || '').trim();
      return /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(txt) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(txt);
    });

    if (isSingleDay && !hasCalendarDateLabels) {
      // Build full continuous restaurant hourly timeline from 06:00 AM to 11:00 PM (6 to 23)
      for (let h = 6; h <= 23; h++) {
        const h12 = h > 12 ? h - 12 : (h === 0 ? 12 : h);
        const ampm = h >= 12 ? 'PM' : 'AM';
        labels.push(`${h12} ${ampm}`);

        const match = (trend || []).find(t => {
          const hNum = Number(this.getVal(t, 'Hour_Number', -1));
          if (hNum === h) return true;

          const txt = String(this.getVal(t, 'Hour_Text', '') || this.getVal(t, 'hour_text', '')).trim();
          if (txt) {
            // Extract the starting hour (e.g. from "13:00 - 14:00" or "13:00 to 14:00" or "13:00" or "13")
            const cleanHour = txt.replace('to', '-').split('-')[0].trim();
            const parsedH = parseInt(cleanHour.split(':')[0], 10);
            if (!isNaN(parsedH) && parsedH === h) return true;
          }
          return false;
        });

        const val = match
          ? Number(this.getVal(match, 'Total_Revenue', 0)) ||
            Number(this.getVal(match, 'Hourly_Sales', 0)) ||
            Number(this.getVal(match, 'total_Revenue', 0)) ||
            Number(this.getVal(match, 'totalRevenue', 0)) || 0
          : 0;
        values.push(val);
      }
    } else {
      // Multi-day trend mapping (e.g. from 01 Oct to 10 Oct)
      labels = (trend || []).map(t => {
        const raw = this.getVal(t, 'Hour_Text') || this.getVal(t, 'Date') || `${this.getVal(t, 'Hour_Number')}:00`;
        return String(raw).replace(' - ', ' to ');
      });
      values = (trend || []).map(t =>
        Number(this.getVal(t, 'Total_Revenue', 0)) ||
        Number(this.getVal(t, 'Hourly_Sales', 0)) ||
        Number(this.getVal(t, 'total_Revenue', 0)) || 0
      );
    }

    let calculatedSum = values.reduce((a, b) => a + b, 0);
    this.totalHourlySales = calculatedSum > 0 ? calculatedSum : this.kpi.todaySales;

    const maxVal = Math.max(...values, 0);
    const suggestedMax = maxVal > 4000 ? Math.ceil(maxVal * 1.25) : 5000;
    const isBar = this.hourlyChartType === 'bar';

    this.hourlyChartData = {
      labels: labels,
      datasets: [
        {
          label: 'Sales (₹)',
          backgroundColor: isBar ? 'rgba(37, 99, 235, 0.85)' : 'rgba(37, 99, 235, 0.16)',
          borderColor: '#2563eb',
          borderWidth: isBar ? 1 : 3.5,
          borderRadius: isBar ? 6 : 0,
          borderSkipped: false,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#2563eb',
          pointBorderWidth: 2.5,
          pointRadius: isBar ? 0 : 5,
          pointHoverRadius: isBar ? 0 : 8,
          pointHoverBackgroundColor: '#2563eb',
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 3,
          data: values,
          fill: !isBar,
          tension: 0.45
        }
      ]
    };

    this.hourlyChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 1200,
        easing: 'easeInOutCubic'
      },
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleColor: '#f8fafc',
          bodyColor: '#60a5fa',
          borderColor: '#3b82f6',
          borderWidth: 1,
          cornerRadius: 10,
          padding: 12,
          boxPadding: 4,
          usePointStyle: true,
          titleFont: { family: 'Outfit, Inter, sans-serif', size: 12, weight: '700' },
          bodyFont: { family: 'Outfit, Inter, sans-serif', size: 14, weight: '800' },
          callbacks: {
            title: (items: any[]) => items[0]?.label || '',
            label: (context: any) => ` Total Sales: ₹${Number(context.raw || 0).toLocaleString('en-IN')}`
          }
        }
      },
      layout: {
        padding: {
          top: 10,
          bottom: 15,
          left: 6,
          right: 12
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          min: 0,
          suggestedMax: suggestedMax,
          border: {
            display: true,
            color: '#cbd5e1',
            width: 1.5
          },
          grid: {
            color: 'rgba(226, 232, 240, 0.75)',
            borderDash: [4, 4],
            drawBorder: true,
            borderColor: '#cbd5e1'
          },
          ticks: {
            color: '#64748b',
            font: { family: 'Outfit, Inter, sans-serif', size: 11, weight: '600' },
            padding: 8,
            maxTicksLimit: 6,
            callback: (val: any) => {
              const num = Number(val);
              if (num === 0) return '₹0';
              if (num >= 100000) {
                const inL = num / 100000;
                return `₹${inL % 1 === 0 ? inL.toFixed(0) : inL.toFixed(1)}L`;
              }
              if (num >= 1000) {
                const inK = num / 1000;
                return `₹${inK % 1 === 0 ? inK.toFixed(0) : inK.toFixed(1)}k`;
              }
              return `₹${num}`;
            }
          }
        },
        x: {
          border: {
            display: true,
            color: '#cbd5e1',
            width: 1.5
          },
          grid: {
            display: true,
            color: 'rgba(241, 245, 249, 0.8)',
            borderDash: [3, 3],
            drawBorder: true,
            borderColor: '#cbd5e1'
          },
          ticks: {
            display: true,
            color: '#475569',
            font: { family: 'Outfit, Inter, sans-serif', size: 11, weight: '700' },
            padding: 8,
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 10
          }
        }
      }
    };
  }

  private buildOrderTypeChart(orderTypes: any[]) {
    const labels = orderTypes.map(o => this.getVal(o, 'Order_Type'));
    const values = orderTypes.map(o => Number(this.getVal(o, 'Total_Revenue')) || 0);

    // Clean, no dummy fallback
    const total = values.reduce((a, b) => a + b, 0);
    const colors = ['#3b82f6', '#f97316', '#eab308', '#a855f7', '#64748b'];
    this.orderTypeLegendItems = labels.map((lbl, idx) => ({
      label: lbl,
      amount: values[idx] || 0,
      pct: total > 0 ? Math.round((values[idx] / total) * 100) : 0,
      color: colors[idx % colors.length]
    }));

    this.orderTypeChartData = {
      labels: labels,
      datasets: [{
        data: values,
        backgroundColor: colors.slice(0, labels.length),
        borderWidth: 3,
        borderColor: '#ffffff',
        hoverOffset: 6
      }]
    };

    this.orderTypeChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleColor: '#ffffff',
          bodyColor: '#60a5fa',
          borderColor: '#3b82f6',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 10,
          callbacks: {
            label: (ctx: any) => ` ₹${Number(ctx.raw || 0).toLocaleString('en-IN')}`
          }
        }
      },
      cutout: '66%'
    };
  }

  private buildPaymentChart(breakup: any, tendersRes?: any, allBills: any[] = []) {
    // 1. Extract active tenders from Tender Master
    let rawTenders: any[] = [];
    if (tendersRes && Array.isArray(tendersRes.data)) {
      rawTenders = tendersRes.data;
    } else if (Array.isArray(tendersRes)) {
      rawTenders = tendersRes;
    }

    let activeTenders = rawTenders
      .filter((t: any) => t.Is_Active === 'A' || t.Is_Active === 'Y' || t.Is_Active === '1' || t.Is_Active === true || !t.Is_Active)
      .map((t: any) => (t.Tender_Name || t.Tender_Code || '').trim())
      .filter((name: string) => name.length > 0 && name.toUpperCase() !== 'SPLIT');

    // Fallback if Tender Master has no rows in DB yet
    if (activeTenders.length === 0) {
      activeTenders = ['CASH', 'UPI', 'CARD'];
    }

    // Filter out any legacy 'SPLIT' / 'OTHERS' noise
    const seen = new Set<string>();
    const uniqueTenders: string[] = [];
    for (const t of activeTenders) {
      const upper = t.toUpperCase();
      if (upper !== 'SPLIT' && upper !== 'OTHER' && upper !== 'OTHERS' && !seen.has(upper)) {
        seen.add(upper);
        uniqueTenders.push(upper);
      }
    }

    // 2. Compute amounts for each tender dynamically
    const tenderAmounts: { [key: string]: number } = {};
    uniqueTenders.forEach(t => tenderAmounts[t] = 0);

    const dynamicModes = breakup ? (this.getVal(breakup, 'Payment_Modes') || this.getVal(breakup, 'payment_Modes')) : null;
    const hasDynamicModes = Array.isArray(dynamicModes) && dynamicModes.length > 0;

    if (hasDynamicModes) {
      for (const pm of dynamicModes) {
        const modeName = String(pm.tender_Name ?? pm.Tender_Name ?? pm.tender_Code ?? pm.Tender_Code ?? '').trim().toUpperCase();
        const amt = Number(pm.total_Amount ?? pm.Total_Amount ?? 0) || 0;
        if (!modeName || modeName === 'SPLIT') continue;
        if (!seen.has(modeName)) {
          seen.add(modeName);
          uniqueTenders.push(modeName);
        }
        tenderAmounts[modeName] = (tenderAmounts[modeName] || 0) + amt;
      }
    } else if (breakup) {
      const cashAmt = Number(this.getVal(breakup, 'Cash_Amount')) || 0;
      const upiAmt = Number(this.getVal(breakup, 'UPI_Amount')) || 0;
      const cardAmt = Number(this.getVal(breakup, 'Card_Amount')) || 0;

      if (tenderAmounts.hasOwnProperty('CASH')) tenderAmounts['CASH'] += cashAmt;
      if (tenderAmounts.hasOwnProperty('UPI')) tenderAmounts['UPI'] += upiAmt;
      if (tenderAmounts.hasOwnProperty('CARD')) tenderAmounts['CARD'] += cardAmt;

      // Fallback reconciliation with bills list when dynamic Payment_Modes isn't present yet
      if (allBills && allBills.length > 0) {
        const billSums: { [key: string]: number } = {};
        for (const b of allBills) {
          const mode = (this.getVal(b, 'Payment_Mode') || '').toUpperCase().trim();
          const amt = Number(this.getVal(b, 'Grand_Total')) || Number(this.getVal(b, 'Net_Amount')) || 0;
          if (mode && mode !== 'SPLIT') {
            billSums[mode] = (billSums[mode] || 0) + amt;
          }
        }

        for (const t of uniqueTenders) {
          if (billSums[t] !== undefined && billSums[t] > (tenderAmounts[t] || 0)) {
            tenderAmounts[t] = billSums[t];
          }
        }
      }
    }

    const values = uniqueTenders.map(t => tenderAmounts[t] || 0);
    this.totalPaymentSales = values.reduce((sum, v) => sum + v, 0);

    // Dynamic two-line labels matching user's image: ['₹0', 'CASH'], ['₹0', 'UPI'], ['₹0', 'CARD']
    const labels = uniqueTenders.map(t => [
      `₹${(tenderAmounts[t] || 0).toLocaleString('en-IN')}`,
      t
    ]);

    const barColors = [
      '#38bdf8', '#818cf8', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#06b6d4', '#4ade80'
    ];

    this.paymentChartData = {
      labels: labels,
      datasets: [{
        label: 'Collection',
        data: values,
        backgroundColor: barColors.slice(0, uniqueTenders.length),
        borderRadius: 8,
        borderSkipped: false,
        maxBarThickness: 48
      }]
    };

    const maxVal = Math.max(...values, 0);
    const suggestedMax = maxVal > 4000 ? Math.ceil(maxVal * 1.25) : 5000;

    this.paymentChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleColor: '#ffffff',
          bodyColor: '#38bdf8',
          borderColor: '#38bdf8',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 10,
          callbacks: {
            title: (items: any[]) => {
              const idx = items[0]?.dataIndex;
              return uniqueTenders[idx] || '';
            },
            label: (ctx: any) => ` Amount: ₹${Number(ctx.raw || 0).toLocaleString('en-IN')}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: '#475569',
            font: { weight: 'bold', size: 11 },
            maxRotation: 0,
            autoSkip: false
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: suggestedMax,
          ticks: {
            color: '#64748b',
            font: { family: 'Outfit, Inter, sans-serif', size: 11, weight: '600' },
            padding: 8,
            maxTicksLimit: 6,
            callback: (val: any) => {
              const num = Number(val);
              if (num === 0) return '₹0';
              if (num >= 100000) {
                const inL = num / 100000;
                return `₹${inL % 1 === 0 ? inL.toFixed(0) : inL.toFixed(1)}L`;
              }
              if (num >= 1000) {
                const inK = num / 1000;
                return `₹${inK % 1 === 0 ? inK.toFixed(0) : inK.toFixed(1)}k`;
              }
              return `₹${num}`;
            }
          },
          grid: {
            color: '#f1f5f9'
          }
        }
      }
    };
  }

  // ===== HELPERS =====
  getFormattedDateString(dateStr: string): string {
    if (!dateStr) return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const year = parts[0];
        const monthNum = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        const date = new Date(Number(year), monthNum, day);
        return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    } catch (e) {
      // fallback
    }
    return dateStr;
  }

  onFromDateChange(event: any) {
    this.fromDate = event.target.value;
    this.loadAllDashboardData(true);
  }

  onToDateChange(event: any) {
    this.toDate = event.target.value;
    this.loadAllDashboardData(true);
  }

  private formatDate(date: Date): string {
    const d = new Date(date);
    let month = '' + (d.getMonth() + 1);
    let day = '' + d.getDate();
    const year = d.getFullYear();
    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;
    return [year, month, day].join('-');
  }

  private formatTime(date: Date): string {
    let hours = date.getHours();
    let minutes = date.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // 0 should be 12
    const minStr = minutes < 10 ? '0' + minutes : minutes;
    return `${hours}:${minStr} ${ampm}`;
  }

  getVal(obj: any, key: string, defaultValue: any = ''): any {
    if (!obj) return defaultValue;
    const lowerKey = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lowerKey) {
        return obj[k];
      }
    }
    return defaultValue;
  }

  ngOnDestroy(): void {
    this.timerSub?.unsubscribe();
    try { this.fromPicker?.destroy(); this.toPicker?.destroy(); } catch { }
    this.refreshSub?.unsubscribe();
  }
}
