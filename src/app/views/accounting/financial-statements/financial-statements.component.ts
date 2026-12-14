import { Component, OnInit, ChangeDetectorRef, inject, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { BranchService } from '../../masters/branch/branch.service';
import { AuthService } from '../../../core/auth/auth.service';
import {
  TrialBalanceRow,
  ProfitAndLossRow,
  BalanceSheetRow,
  FinancialKpis
} from '../models/accounting.model';

// Case-insensitive key lookup helper
function getVal(obj: any, ...keys: string[]): any {
  if (!obj) return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined) return obj[key];
    const lk = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lk) return obj[k];
    }
  }
  return undefined;
}

function normalizeTrialBalanceRow(raw: any): TrialBalanceRow {
  return {
    Ledger_Id: Number(getVal(raw, 'Ledger_Id', 'ledger_Id') ?? 0),
    Ledger_Code: String(getVal(raw, 'Ledger_Code', 'ledger_Code') ?? ''),
    Ledger_Name: String(getVal(raw, 'Ledger_Name', 'ledger_Name') ?? ''),
    Group_Code: String(getVal(raw, 'Group_Code', 'group_Code') ?? ''),
    Group_Name: String(getVal(raw, 'Group_Name', 'group_Name') ?? ''),
    Primary_Nature: String(getVal(raw, 'Primary_Nature', 'primary_Nature') ?? ''),
    Opening_Debit: Number(getVal(raw, 'Opening_Debit', 'opening_Debit') ?? 0),
    Opening_Credit: Number(getVal(raw, 'Opening_Credit', 'opening_Credit') ?? 0),
    Period_Debit: Number(getVal(raw, 'Period_Debit', 'period_Debit') ?? 0),
    Period_Credit: Number(getVal(raw, 'Period_Credit', 'period_Credit') ?? 0),
    Closing_Debit: Number(getVal(raw, 'Closing_Debit', 'closing_Debit') ?? 0),
    Closing_Credit: Number(getVal(raw, 'Closing_Credit', 'closing_Credit') ?? 0),
    Closing_Balance_Signed: Number(getVal(raw, 'Closing_Balance_Signed', 'closing_Balance_Signed') ?? 0),
    Display_Order: Number(getVal(raw, 'Display_Order', 'display_Order') ?? 0)
  };
}

function normalizePLRow(raw: any): ProfitAndLossRow {
  return {
    PL_Section: (getVal(raw, 'PL_Section', 'pL_Section') ?? 'INDIRECT_EXPENSE') as any,
    Group_Code: String(getVal(raw, 'Group_Code', 'group_Code') ?? ''),
    Group_Name: String(getVal(raw, 'Group_Name', 'group_Name') ?? ''),
    Ledger_Code: String(getVal(raw, 'Ledger_Code', 'ledger_Code') ?? ''),
    Ledger_Name: String(getVal(raw, 'Ledger_Name', 'ledger_Name') ?? ''),
    Net_Amount: Number(getVal(raw, 'Net_Amount', 'net_Amount') ?? 0)
  };
}

function normalizeBSRow(raw: any): BalanceSheetRow {
  return {
    BS_Section: (getVal(raw, 'BS_Section', 'bS_Section') ?? 'ASSETS') as any,
    Primary_Nature: String(getVal(raw, 'Primary_Nature', 'primary_Nature') ?? ''),
    Group_Code: String(getVal(raw, 'Group_Code', 'group_Code') ?? ''),
    Group_Name: String(getVal(raw, 'Group_Name', 'group_Name') ?? ''),
    Ledger_Code: String(getVal(raw, 'Ledger_Code', 'ledger_Code') ?? ''),
    Ledger_Name: String(getVal(raw, 'Ledger_Name', 'ledger_Name') ?? ''),
    Amount: Number(getVal(raw, 'Amount', 'amount') ?? 0)
  };
}

function normalizeKpis(raw: any): FinancialKpis {
  return {
    Total_Revenue: Number(getVal(raw, 'Total_Revenue', 'total_Revenue') ?? 0),
    Total_Purchases: Number(getVal(raw, 'Total_Purchases', 'total_Purchases') ?? 0),
    Total_Operating_Expenses: Number(getVal(raw, 'Total_Operating_Expenses', 'total_Operating_Expenses') ?? 0),
    Gross_Profit: Number(getVal(raw, 'Gross_Profit', 'gross_Profit') ?? 0),
    Net_Profit: Number(getVal(raw, 'Net_Profit', 'net_Profit') ?? 0),
    Net_Margin_Percentage: Number(getVal(raw, 'Net_Margin_Percentage', 'net_Margin_Percentage') ?? 0),
    Cash_In_Till: Number(getVal(raw, 'Cash_In_Till', 'cash_In_Till') ?? 0),
    Bank_And_UPI_Balance: Number(getVal(raw, 'Bank_And_UPI_Balance', 'bank_And_UPI_Balance') ?? 0),
    Customer_Khata_Dues: Number(getVal(raw, 'Customer_Khata_Dues', 'customer_Khata_Dues') ?? 0),
    Supplier_Payables_Outstanding: Number(getVal(raw, 'Supplier_Payables_Outstanding', 'supplier_Payables_Outstanding') ?? 0)
  };
}

@Component({
  selector: 'app-financial-statements',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './financial-statements.component.html',
  styleUrls: ['./financial-statements.component.scss']
})
export class FinancialStatementsComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private branchService = inject(BranchService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  activeTab: 'tb' | 'pl' | 'bs' = 'tb';
  isAdmin: boolean = false;
  branches: Array<{ branch_Code: string; branch_Name: string }> = [];
  selectedBranch: string = 'ALL';

  fromDate: string = '';
  toDate: string = '';
  asOnDate: string = '';
  searchQuery: string = '';

  loading: boolean = false;
  kpis: FinancialKpis | null = null;

  // Trial Balance State
  @ViewChild('tbScrollFooter') tbScrollFooter?: ElementRef<HTMLDivElement>;
  tbRows: TrialBalanceRow[] = [];
  tbFilterGroup: string = 'ALL';

  syncTbScroll(event: Event): void {
    const target = event.target as HTMLElement;
    if (this.tbScrollFooter && this.tbScrollFooter.nativeElement && target) {
      this.tbScrollFooter.nativeElement.scrollLeft = target.scrollLeft;
    }
  }

  // Profit & Loss State
  plRows: ProfitAndLossRow[] = [];

  // Balance Sheet State
  bsRows: BalanceSheetRow[] = [];

  ngOnInit(): void {
    this.isAdmin = this.authService.isAdmin();
    const today = new Date().toISOString().slice(0, 10);
    this.toDate = today;
    this.asOnDate = today;

    // Default FromDate to start of current Indian FY (1st April)
    const now = new Date();
    const fyYear = now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
    this.fromDate = `${fyYear}-04-01`;

    const storedBranch = this.accountingService.getStoredBranchCode();
    this.selectedBranch = (this.isAdmin || !storedBranch) ? 'ALL' : storedBranch;

    // Check route data or URL path for tab
    const rDataTab = this.route.snapshot.data['tab'];
    const currentUrl = this.router.url;
    if (rDataTab === 'pl' || currentUrl.includes('profit-loss')) {
      this.activeTab = 'pl';
    } else if (rDataTab === 'bs' || currentUrl.includes('balance-sheet')) {
      this.activeTab = 'bs';
    } else {
      this.activeTab = 'tb';
    }

    // Check query params for deep-linking (e.g. ?tab=pl or ?tab=bs)
    this.route.queryParams.subscribe((params: any) => {
      if (params['tab']) {
        const t = params['tab'].toLowerCase();
        if (t === 'pl' || t === 'profit-loss') this.activeTab = 'pl';
        else if (t === 'bs' || t === 'balance-sheet') this.activeTab = 'bs';
        else this.activeTab = 'tb';
      }
    });

    this.loadBranches();
    this.loadActiveData();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  switchTab(tab: 'tb' | 'pl' | 'bs'): void {
    this.activeTab = tab;
    this.searchQuery = '';
    this.loadActiveData();
  }

  loadBranches(): void {
    this.branchService.getBranches().pipe(
      timeout(5000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe((res: any) => {
      const list = res?.data || (Array.isArray(res) ? res : []);
      this.branches = list.map((b: any) => ({
        branch_Code: b.Branch_Code || b.branch_Code,
        branch_Name: b.Branch_Name || b.branch_Name
      }));
      this.cdr.detectChanges();
    });
  }

  onFilterChange(): void {
    this.loadActiveData();
  }

  loadActiveData(): void {
    this.loadKpis();
    if (this.activeTab === 'tb') {
      this.loadTrialBalance();
    } else if (this.activeTab === 'pl') {
      this.loadProfitAndLoss();
    } else if (this.activeTab === 'bs') {
      this.loadBalanceSheet();
    }
  }

  loadKpis(): void {
    this.accountingService.getFinancialKpis(this.selectedBranch, this.fromDate, this.toDate).pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: null }))
    ).subscribe((res: any) => {
      if (res && res.status && res.data) {
        this.kpis = normalizeKpis(res.data);
      }
      this.cdr.detectChanges();
    });
  }

  loadTrialBalance(): void {
    this.loading = true;
    this.cdr.markForCheck();

    this.accountingService.getTrialBalance(this.selectedBranch, this.fromDate, this.toDate).pipe(
      timeout(10000),
      catchError((err) => {
        console.error('Failed to load trial balance:', err);
        return of({ status: false, data: [] });
      })
    ).subscribe({
      next: (res: any) => {
        try {
          if (res && res.status && Array.isArray(res.data)) {
            this.tbRows = (res.data as any[]).map(normalizeTrialBalanceRow);
          } else {
            this.tbRows = [];
          }
        } catch (e) {
          console.error('Error processing trial balance rows:', e);
          this.tbRows = [];
        } finally {
          this.loading = false;
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        console.error('Trial balance subscription error:', err);
        this.tbRows = [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      complete: () => {
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  loadProfitAndLoss(): void {
    this.loading = true;
    this.cdr.markForCheck();

    this.accountingService.getProfitAndLoss(this.selectedBranch, this.fromDate, this.toDate).pipe(
      timeout(10000),
      catchError((err) => {
        console.error('Failed to load profit and loss:', err);
        return of({ status: false, data: [] });
      })
    ).subscribe({
      next: (res: any) => {
        try {
          if (res && res.status && Array.isArray(res.data)) {
            this.plRows = (res.data as any[]).map(normalizePLRow);
          } else {
            this.plRows = [];
          }
        } catch (e) {
          console.error('Error processing profit and loss rows:', e);
          this.plRows = [];
        } finally {
          this.loading = false;
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        console.error('Profit and loss subscription error:', err);
        this.plRows = [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      complete: () => {
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  loadBalanceSheet(): void {
    this.loading = true;
    this.cdr.markForCheck();

    this.accountingService.getBalanceSheet(this.selectedBranch, this.asOnDate).pipe(
      timeout(10000),
      catchError((err) => {
        console.error('Failed to load balance sheet:', err);
        return of({ status: false, data: [] });
      })
    ).subscribe({
      next: (res: any) => {
        try {
          if (res && res.status && Array.isArray(res.data)) {
            this.bsRows = (res.data as any[]).map(normalizeBSRow);
          } else {
            this.bsRows = [];
          }
        } catch (e) {
          console.error('Error processing balance sheet rows:', e);
          this.bsRows = [];
        } finally {
          this.loading = false;
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        console.error('Balance sheet subscription error:', err);
        this.bsRows = [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      complete: () => {
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Trial Balance Computed Getters ───────────────────────────────
  get filteredTbRows(): TrialBalanceRow[] {
    let list = this.tbRows;
    if (this.tbFilterGroup !== 'ALL') {
      list = list.filter((r: TrialBalanceRow) => r.Primary_Nature === this.tbFilterGroup);
    }
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter((r: TrialBalanceRow) =>
        r.Ledger_Name.toLowerCase().includes(q) ||
        r.Ledger_Code.toLowerCase().includes(q) ||
        r.Group_Name.toLowerCase().includes(q)
      );
    }
    return list;
  }

  get tbTotalOpeningDebit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Opening_Debit, 0);
  }

  get tbTotalOpeningCredit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Opening_Credit, 0);
  }

  get tbTotalPeriodDebit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Period_Debit, 0);
  }

  get tbTotalPeriodCredit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Period_Credit, 0);
  }

  get tbTotalClosingDebit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Closing_Debit, 0);
  }

  get tbTotalClosingCredit(): number {
    return this.filteredTbRows.reduce((s, r) => s + r.Closing_Credit, 0);
  }

  get tbClosingDiscrepancy(): number {
    return Math.abs(this.tbTotalClosingDebit - this.tbTotalClosingCredit);
  }

  // ─── Profit & Loss Computed Getters ───────────────────────────────
  get plTradingIncomeRows(): ProfitAndLossRow[] {
    return this.plRows.filter((r: ProfitAndLossRow) => r.PL_Section === 'TRADING_INCOME');
  }

  get plDirectExpenseRows(): ProfitAndLossRow[] {
    return this.plRows.filter((r: ProfitAndLossRow) => r.PL_Section === 'DIRECT_EXPENSE');
  }

  get plIndirectExpenseRows(): ProfitAndLossRow[] {
    return this.plRows.filter((r: ProfitAndLossRow) => r.PL_Section === 'INDIRECT_EXPENSE');
  }

  get plTotalTradingIncome(): number {
    return this.plTradingIncomeRows.reduce((s, r) => s + r.Net_Amount, 0);
  }

  get plTotalDirectExpense(): number {
    return this.plDirectExpenseRows.reduce((s, r) => s + r.Net_Amount, 0);
  }

  get plGrossProfit(): number {
    return this.plTotalTradingIncome - this.plTotalDirectExpense;
  }

  get plTotalIndirectExpense(): number {
    return this.plIndirectExpenseRows.reduce((s, r) => s + r.Net_Amount, 0);
  }

  get plNetProfit(): number {
    return this.plGrossProfit - this.plTotalIndirectExpense;
  }

  get plNetMargin(): number {
    return this.plTotalTradingIncome > 0
      ? (this.plNetProfit / this.plTotalTradingIncome) * 100
      : 0;
  }

  // ─── Balance Sheet Computed Getters ───────────────────────────────
  get bsAssetRows(): BalanceSheetRow[] {
    return this.bsRows.filter((r: BalanceSheetRow) => r.BS_Section === 'ASSETS');
  }

  get bsLiabilityRows(): BalanceSheetRow[] {
    return this.bsRows.filter((r: BalanceSheetRow) => r.BS_Section === 'LIABILITIES');
  }

  get bsEquityRows(): BalanceSheetRow[] {
    return this.bsRows.filter((r: BalanceSheetRow) => r.BS_Section === 'EQUITY');
  }

  get bsTotalAssets(): number {
    return this.bsAssetRows.reduce((s, r) => s + r.Amount, 0);
  }

  get bsTotalLiabilities(): number {
    return this.bsLiabilityRows.reduce((s, r) => s + r.Amount, 0);
  }

  get bsTotalEquity(): number {
    return this.bsEquityRows.reduce((s, r) => s + r.Amount, 0);
  }

  get bsTotalLiabilitiesAndEquity(): number {
    return this.bsTotalLiabilities + this.bsTotalEquity;
  }

  get bsDiscrepancy(): number {
    return Math.abs(this.bsTotalAssets - this.bsTotalLiabilitiesAndEquity);
  }

  printReport(): void {
    window.print();
  }
}
