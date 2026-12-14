import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { SupplierPayableSummary, SupplierStatementRow } from '../models/accounting.model';
import { BranchService } from '../../masters/branch/branch.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

// ─── Case-insensitive key lookup helper ─────────────────────────────────────
function getVal(obj: any, key: string): any {
  if (!obj) return undefined;
  if (obj[key] !== undefined) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === lk) return obj[k];
  }
  return undefined;
}

function normalizeSupplierPayable(raw: any): SupplierPayableSummary {
  return {
    Supplier_Code:        String(getVal(raw, 'Supplier_Code')        ?? getVal(raw, 'supplier_Code')        ?? ''),
    Supplier_Name:        String(getVal(raw, 'Supplier_Name')        ?? getVal(raw, 'supplier_Name')        ?? ''),
    Company_Short_Name:   getVal(raw, 'Company_Short_Name')   ?? getVal(raw, 'company_Short_Name')   ?? null,
    Contact_Person:       getVal(raw, 'Contact_Person')       ?? getVal(raw, 'contact_Person')       ?? null,
    Phone:                getVal(raw, 'Phone')                ?? getVal(raw, 'phone')                ?? null,
    Email:                getVal(raw, 'Email')                ?? getVal(raw, 'email')                ?? null,
    GSTIN:                getVal(raw, 'GSTIN')                ?? getVal(raw, 'gstin')                ?? null,
    City:                 getVal(raw, 'City')                 ?? getVal(raw, 'city')                 ?? null,
    State:                getVal(raw, 'State')                ?? getVal(raw, 'state')                ?? null,
    Payment_Term_Days:    Number(getVal(raw, 'Payment_Term_Days')    ?? getVal(raw, 'payment_Term_Days')    ?? 0),
    Credit_Limit:         Number(getVal(raw, 'Credit_Limit')         ?? getVal(raw, 'credit_Limit')         ?? 0),
    Ledger_Code:          String(getVal(raw, 'Ledger_Code')          ?? getVal(raw, 'ledger_Code')          ?? ''),
    Total_Payable_Amount: Number(getVal(raw, 'Total_Payable_Amount') ?? getVal(raw, 'total_Payable_Amount') ?? 0),
    Balance_Type:         String(getVal(raw, 'Balance_Type')         ?? getVal(raw, 'balance_Type')         ?? 'CR'),
    Unpaid_Bill_Count:    Number(getVal(raw, 'Unpaid_Bill_Count')    ?? getVal(raw, 'unpaid_Bill_Count')    ?? 0),
    Lifetime_Purchases:   Number(getVal(raw, 'Lifetime_Purchases')   ?? getVal(raw, 'lifetime_Purchases')   ?? 0),
    Last_Purchase_Date:   getVal(raw, 'Last_Purchase_Date')   ?? getVal(raw, 'last_Purchase_Date')   ?? null,
  };
}

function normalizeSupplierStatementRow(raw: any): SupplierStatementRow {
  return {
    Journal_Id:      Number(getVal(raw, 'Journal_Id')      ?? getVal(raw, 'journal_Id')      ?? 0),
    Voucher_No:      String(getVal(raw, 'Voucher_No')      ?? getVal(raw, 'voucher_No')      ?? ''),
    Voucher_Type:    String(getVal(raw, 'Voucher_Type')    ?? getVal(raw, 'voucher_Type')    ?? ''),
    Voucher_Date:    String(getVal(raw, 'Voucher_Date')    ?? getVal(raw, 'voucher_Date')    ?? ''),
    Reference_Type:  getVal(raw, 'Reference_Type')  ?? getVal(raw, 'reference_Type')  ?? null,
    Reference_No:    getVal(raw, 'Reference_No')    ?? getVal(raw, 'reference_No')    ?? null,
    Line_Narration:  getVal(raw, 'Line_Narration')  ?? getVal(raw, 'line_Narration')  ?? null,
    Debit_Amount:    Number(getVal(raw, 'Debit_Amount')    ?? getVal(raw, 'debit_Amount')    ?? 0),
    Credit_Amount:   Number(getVal(raw, 'Credit_Amount')   ?? getVal(raw, 'credit_Amount')   ?? 0),
    Opening_Balance: Number(getVal(raw, 'Opening_Balance') ?? getVal(raw, 'opening_Balance') ?? 0),
  };
}

export interface SupplierStatementRunningRow extends SupplierStatementRow {
  running_balance: number;
}

@Component({
  selector: 'app-supplier-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './supplier-ledger.component.html',
  styleUrls: ['./supplier-ledger.component.scss']
})
export class SupplierLedgerComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private branchService = inject(BranchService);
  public authService = inject(AuthService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  // Filter / State
  selectedBranch: string = 'ALL';
  searchQuery: string = '';
  showPendingOnly: boolean = false;
  isLoading: boolean = false;
  branches: any[] = [];

  // Data
  suppliers: SupplierPayableSummary[] = [];

  // Statement Modal State
  selectedSupplier: SupplierPayableSummary | null = null;
  statementRows: SupplierStatementRunningRow[] = [];
  statementOpeningBalance: number = 0;
  statementTotalDebit: number = 0;
  statementTotalCredit: number = 0;
  statementClosingBalance: number = 0;
  isStatementLoading: boolean = false;
  showStatementModal: boolean = false;
  statementFromDate: string = '';
  statementToDate: string = '';
  activePeriodPreset: 'thisMonth' | 'last30' | 'thisYear' | 'custom' = 'thisMonth';

  ngOnInit(): void {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.statementFromDate = this.formatLocalDateInput(firstDay);
    this.statementToDate = this.formatLocalDateInput(today);

    this.loadBranches();
    this.loadSupplierPayables();
  }

  private formatLocalDateInput(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  loadBranches(): void {
    this.branchService.getBranches().pipe(
      timeout(6000),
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

  loadSupplierPayables(): void {
    this.isLoading = true;
    this.cdr.detectChanges();

    const branch = (!this.selectedBranch || this.selectedBranch === 'undefined' || this.selectedBranch === 'null')
      ? 'ALL'
      : this.selectedBranch;

    this.accountingService.getSupplierPayables(branch).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      if (res && res.status && Array.isArray(res.data)) {
        this.suppliers = (res.data as any[]).map(normalizeSupplierPayable);
      } else {
        this.suppliers = [];
      }
      this.cdr.detectChanges();
    });
  }

  get filteredSuppliers(): SupplierPayableSummary[] {
    let list = this.suppliers;

    if (this.showPendingOnly) {
      list = list.filter(s => s.Total_Payable_Amount > 0);
    }

    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(s =>
        s.Supplier_Name.toLowerCase().includes(q) ||
        s.Supplier_Code.toLowerCase().includes(q) ||
        (s.Phone && s.Phone.includes(q)) ||
        (s.GSTIN && s.GSTIN.toLowerCase().includes(q)) ||
        (s.Contact_Person && s.Contact_Person.toLowerCase().includes(q))
      );
    }

    return list.map((item, idx) => ({ ...item, sno: idx + 1 }));
  }

  // KPI Calculations
  get totalOutstandingPayable(): number {
    return this.suppliers.reduce((sum, s) => sum + (s.Total_Payable_Amount > 0 ? s.Total_Payable_Amount : 0), 0);
  }

  get payableSupplierCount(): number {
    return this.suppliers.filter(s => s.Total_Payable_Amount > 0).length;
  }

  get totalUnpaidBills(): number {
    return this.suppliers.reduce((sum, s) => sum + (s.Unpaid_Bill_Count || 0), 0);
  }

  setPayableFilter(pendingOnly: boolean): void {
    if (this.showPendingOnly === pendingOnly) return;
    this.showPendingOnly = pendingOnly;
    this.cdr.detectChanges();
  }

  // ─── Statement Modal ────────────────────────────────────────────────────────
  openStatement(supplier: SupplierPayableSummary): void {
    this.selectedSupplier = supplier;
    this.showStatementModal = true;
    this.activePeriodPreset = 'thisMonth';
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.statementFromDate = this.formatLocalDateInput(firstDay);
    this.statementToDate = this.formatLocalDateInput(today);
    this.fetchStatement();
  }

  setPeriodPreset(preset: 'thisMonth' | 'last30' | 'thisYear' | 'custom'): void {
    this.activePeriodPreset = preset;
    if (preset === 'custom') return;

    const now = new Date();
    let from = new Date(now.getFullYear(), now.getMonth(), 1);
    if (preset === 'last30') {
      from = new Date(now);
      from.setDate(now.getDate() - 29);
    } else if (preset === 'thisYear') {
      from = new Date(now.getFullYear(), 0, 1);
    }
    this.statementFromDate = this.formatLocalDateInput(from);
    this.statementToDate = this.formatLocalDateInput(now);
    this.fetchStatement();
  }

  onCustomDateChange(): void {
    this.activePeriodPreset = 'custom';
    this.fetchStatement();
  }

  getSupplierInitial(name?: string): string {
    const clean = String(name || '').trim();
    return clean ? clean.charAt(0).toUpperCase() : '?';
  }

  closeStatementModal(): void {
    this.showStatementModal = false;
    this.selectedSupplier = null;
    this.statementRows = [];
  }

  fetchStatement(): void {
    if (!this.selectedSupplier) return;
    this.isStatementLoading = true;
    this.cdr.detectChanges();

    this.accountingService.getSupplierStatement(
      this.selectedSupplier.Supplier_Code,
      this.statementFromDate,
      this.statementToDate
    ).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.isStatementLoading = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      if (res && res.status && Array.isArray(res.data)) {
        const rawList: SupplierStatementRow[] = (res.data as any[]).map(normalizeSupplierStatementRow);

        this.statementOpeningBalance = rawList.length > 0 ? rawList[0].Opening_Balance : 0;
        let running = this.statementOpeningBalance;

        this.statementRows = rawList.map(row => {
          // In Supplier accounting: Credit increases payable (Purchase), Debit decreases payable (Payment / Debit note)
          running = running + row.Credit_Amount - row.Debit_Amount;
          return {
            ...row,
            running_balance: running
          };
        });

        this.statementTotalDebit = rawList.reduce((sum, r) => sum + r.Debit_Amount, 0);
        this.statementTotalCredit = rawList.reduce((sum, r) => sum + r.Credit_Amount, 0);
        this.statementClosingBalance = running;
      } else {
        this.statementRows = [];
        this.statementOpeningBalance = 0;
        this.statementTotalDebit = 0;
        this.statementTotalCredit = 0;
        this.statementClosingBalance = 0;
      }
      this.cdr.detectChanges();
    });
  }

  // Pay Vendor Action (Routes to Payment Voucher pre-filled)
  paySupplier(supplier: SupplierPayableSummary): void {
    this.router.navigate(['/accounting/payment-voucher'], {
      queryParams: {
        ledgerCode: supplier.Ledger_Code,
        amount: supplier.Total_Payable_Amount > 0 ? supplier.Total_Payable_Amount : null,
        vendorName: supplier.Supplier_Name
      }
    });
  }

  printStatement(): void {
    window.print();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  // ─── Formatting Helpers for Professional UI ──────────────────────────────────
  formatVoucherDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '-';
    const clean = dateStr.trim().split(' ')[0].split('T')[0];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    // YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      const parts = clean.split('-');
      const m = months[parseInt(parts[1], 10) - 1] || parts[1];
      return `${parts[2]} ${m} ${parts[0]}`;
    }
    // DD/MM/YYYY
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(clean)) {
      const parts = clean.split('/');
      const m = months[parseInt(parts[1], 10) - 1] || parts[1];
      return `${parts[0].padStart(2, '0')} ${m} ${parts[2]}`;
    }
    return clean;
  }

  formatNarration(r: SupplierStatementRow): string {
    let text = (r.Line_Narration || '').trim();
    if (!text) {
      if (r.Voucher_Type === 'PURCHASE') return 'Purchase Inward';
      if (r.Voucher_Type === 'PAYMENT') return 'Vendor Payment';
      if (r.Voucher_Type === 'DEBIT_NOTE') return 'Debit Note';
      return '-';
    }
    // Clean up developer-facing repetitive patterns
    text = text.replace(/^\[Supplier\]\s*[^:]+?\s*(paid via|received via)/i, 'Payment via');
    text = text.replace(/^Payable to\s*[^:]+?\s*for Inward\s*([^\s]+)?/i, 'Purchase Inward');
    text = text.replace(/^Payable to\s*[^:]+?\s*for\s*/i, 'Purchase ');
    return text || r.Voucher_Type;
  }

  formatStatementDetailsTitle(r: SupplierStatementRow): string {
    if (r.Voucher_Type === 'PURCHASE') {
      return r.Reference_No ? `Purchase bill ${r.Reference_No}` : `Purchase voucher ${r.Voucher_No}`;
    }
    if (r.Voucher_Type === 'PAYMENT') {
      return r.Reference_No ? `Payment made ${r.Reference_No}` : 'Payment made';
    }
    if (r.Voucher_Type === 'DEBIT_NOTE') {
      return r.Reference_No ? `Debit note ${r.Reference_No}` : `Debit note ${r.Voucher_No}`;
    }
    return this.formatNarration(r);
  }

  formatStatementDetailsSubtitle(r: SupplierStatementRow): string {
    if (r.Voucher_Type === 'PURCHASE') {
      return r.Voucher_No ? `On credit · ${r.Voucher_No}` : 'On credit';
    }
    if (r.Voucher_Type === 'PAYMENT' || r.Voucher_Type === 'DEBIT_NOTE') {
      const narr = this.formatNarration(r);
      return narr && r.Voucher_No ? `${narr} · ${r.Voucher_No}` : (r.Voucher_No || narr);
    }
    return r.Voucher_No || '';
  }
}
