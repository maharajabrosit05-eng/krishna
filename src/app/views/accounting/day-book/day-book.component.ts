import { Component, OnInit, ChangeDetectorRef, inject, HostListener } from '@angular/core';
import { fyDefaultDate } from '../../../core/financial-year/financial-year.context';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { DayBookRow } from '../models/accounting.model';
import { BranchService } from '../../masters/branch/branch.service';
import { AuthService } from '../../../core/auth/auth.service';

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

// Normalise a raw API object → DayBookRow with PascalCase keys
function normalizeDayBookRow(raw: any): DayBookRow {
  return {
    Journal_Id:     Number(getVal(raw, 'Journal_Id')   ?? getVal(raw, 'journal_Id')   ?? 0),
    Voucher_No:     String(getVal(raw, 'Voucher_No')   ?? getVal(raw, 'voucher_No')   ?? ''),
    Voucher_Type:   String(getVal(raw, 'Voucher_Type') ?? getVal(raw, 'voucher_Type') ?? ''),
    Voucher_Date:   String(getVal(raw, 'Voucher_Date') ?? getVal(raw, 'voucher_Date') ?? ''),
    Branch_Code:    String(getVal(raw, 'Branch_Code')  ?? getVal(raw, 'branch_Code')  ?? ''),
    Branch_Name:    String(getVal(raw, 'Branch_Name')  ?? getVal(raw, 'branch_Name')  ?? ''),
    Till_Code:      String(getVal(raw, 'Till_Code')    ?? getVal(raw, 'till_Code')    ?? ''),
    Shift_Code:     String(getVal(raw, 'Shift_Code')   ?? getVal(raw, 'shift_Code')   ?? ''),
    Narration:      String(getVal(raw, 'Narration')    ?? getVal(raw, 'narration')    ?? ''),
    Total_Debit:    Number(getVal(raw, 'Total_Debit')  ?? getVal(raw, 'total_Debit')  ?? 0),
    Total_Credit:   Number(getVal(raw, 'Total_Credit') ?? getVal(raw, 'total_Credit') ?? 0),
    Reference_Type: String(getVal(raw, 'Reference_Type') ?? getVal(raw, 'reference_Type') ?? ''),
    Reference_No:   String(getVal(raw, 'Reference_No')   ?? getVal(raw, 'reference_No')   ?? ''),
    Created_By:     String(getVal(raw, 'Created_By')   ?? getVal(raw, 'created_By')   ?? ''),
    Created_On:     String(getVal(raw, 'Created_On')   ?? getVal(raw, 'created_On')   ?? ''),
    Detail_Id:      Number(getVal(raw, 'Detail_Id')    ?? getVal(raw, 'detail_Id')    ?? 0),
    Line_No:        Number(getVal(raw, 'Line_No')      ?? getVal(raw, 'line_No')      ?? 0),
    Ledger_Code:    String(getVal(raw, 'Ledger_Code')  ?? getVal(raw, 'ledger_Code')  ?? ''),
    Ledger_Name:    String(getVal(raw, 'Ledger_Name')  ?? getVal(raw, 'ledger_Name')  ?? ''),
    Group_Name:     String(getVal(raw, 'Group_Name')   ?? getVal(raw, 'group_Name')   ?? ''),
    Primary_Nature: String(getVal(raw, 'Primary_Nature') ?? getVal(raw, 'primary_Nature') ?? ''),
    Debit_Amount:   Number(getVal(raw, 'Debit_Amount') ?? getVal(raw, 'debit_Amount') ?? 0),
    Credit_Amount:  Number(getVal(raw, 'Credit_Amount') ?? getVal(raw, 'credit_Amount') ?? 0),
    Line_Narration: String(getVal(raw, 'Line_Narration') ?? getVal(raw, 'line_Narration') ?? ''),
  };
}

export interface DayBookVoucherGroup {
  Journal_Id: number;
  Voucher_No: string;
  Voucher_Type: string;
  Voucher_Date: string;
  Formatted_Date: string;
  Narration: string;
  Branch_Name: string;
  Particular: string;
  Debit_Amount: number;
  Credit_Amount: number;
  lines: DayBookRow[];
}

@Component({
  selector: 'app-day-book',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './day-book.component.html',
  styleUrls: ['./day-book.component.scss']
})
export class DayBookComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private branchService = inject(BranchService);
  public authService = inject(AuthService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  isAdmin: boolean = false;
  fromDate: string = '';
  toDate: string = '';
  selectedBranch: string = 'ALL';
  selectedVoucherType: string = 'ALL';

  readonly voucherTypes = [
    { key: 'ALL', label: 'All' },
    { key: 'PAYMENT', label: 'Payment' },
    { key: 'RECEIPT', label: 'Receipt' },
    { key: 'CONTRA', label: 'Contra' },
    { key: 'JOURNAL', label: 'Journal' },
    { key: 'SALES', label: 'Sales' },
    { key: 'PURCHASE', label: 'Purchase' }
  ];

  setVoucherType(type: string): void {
    if (this.selectedVoucherType === type) return;
    this.selectedVoucherType = type;
    this.fetchDayBook();
  }
  
  private _searchQuery: string = '';
  get searchQuery(): string {
    return this._searchQuery;
  }
  set searchQuery(val: string) {
    this._searchQuery = val;
    this.visibleCount = this.pageSize;
  }

  branches: any[] = [];
  dayBookRows: DayBookRow[] = [];
  loading: boolean = false;

  // Accordion Expand / Collapse State
  expandedVoucherKeys: Set<string> = new Set<string>();

  isVoucherExpanded(key: string): boolean {
    return this.expandedVoucherKeys.has(key);
  }

  toggleVoucher(key: string): void {
    if (this.expandedVoucherKeys.has(key)) {
      this.expandedVoucherKeys.delete(key);
    } else {
      this.expandedVoucherKeys.add(key);
    }
  }

  expandAll(): void {
    for (const g of this.groupedVouchers) {
      const key = (g.Voucher_No || String(g.Journal_Id)).trim();
      this.expandedVoucherKeys.add(key);
    }
  }

  collapseAll(): void {
    this.expandedVoucherKeys.clear();
  }

  trackByVoucher(index: number, item: DayBookVoucherGroup): string {
    return (item.Voucher_No || String(item.Journal_Id)).trim();
  }

  // Auto-pagination / Infinite batching: 60 vouchers at a time
  readonly pageSize: number = 60;
  visibleCount: number = 60;

  ngOnInit(): void {
    this.isAdmin = this.authService.isAdmin();
    const today = fyDefaultDate();
    this.fromDate = today;
    this.toDate = today;
    this.selectedBranch = this.isAdmin ? 'ALL' : (this.accountingService.getStoredBranchCode() || 'ALL');

    this.loadBranches();
    this.fetchDayBook();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  loadBranches(): void {
    this.branchService.getBranches().pipe(
      timeout(8000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe((res: any) => {
      const list = res?.data || (Array.isArray(res) ? res : []);
      this.branches = list.map((b: any) => ({
        Branch_Code: b.Branch_Code || b.branch_Code,
        Branch_Name: b.Branch_Name || b.branch_Name
      }));
      this.cdr.detectChanges();
    });
  }

  fetchDayBook(): void {
    this.loading = true;
    this.visibleCount = this.pageSize;
    this.cdr.detectChanges();

    const branch = (!this.selectedBranch || this.selectedBranch === 'undefined' || this.selectedBranch === 'null')
      ? 'ALL'
      : this.selectedBranch;

    this.accountingService.getDayBook(this.fromDate, this.toDate, branch, this.selectedVoucherType).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe(res => {
      if (res && res.status && Array.isArray(res.data)) {
        this.dayBookRows = (res.data as any[]).map(normalizeDayBookRow);
      } else {
        this.dayBookRows = [];
      }
      this.visibleCount = this.pageSize;
      this.loading = false;
      this.cdr.detectChanges();
    });
  }

  get filteredRows(): DayBookRow[] {
    if (!this.searchQuery.trim()) {
      return this.dayBookRows;
    }
    const q = this.searchQuery.toLowerCase();
    return this.dayBookRows.filter(r =>
      r.Voucher_No.toLowerCase().includes(q) ||
      (r.Ledger_Name && r.Ledger_Name.toLowerCase().includes(q)) ||
      (r.Line_Narration && r.Line_Narration.toLowerCase().includes(q)) ||
      (r.Narration && r.Narration.toLowerCase().includes(q))
    );
  }

  get groupedVouchers(): DayBookVoucherGroup[] {
    const map = new Map<string, DayBookVoucherGroup>();
    for (const row of this.filteredRows) {
      const key = (row.Voucher_No || String(row.Journal_Id)).trim();
      if (!map.has(key)) {
        map.set(key, {
          Journal_Id: row.Journal_Id,
          Voucher_No: row.Voucher_No || '',
          Voucher_Type: row.Voucher_Type || '',
          Voucher_Date: row.Voucher_Date || '',
          Formatted_Date: this.formatVoucherDate(row.Voucher_Date || ''),
          Narration: row.Narration || '',
          Branch_Name: row.Branch_Name || '',
          Particular: '',
          Debit_Amount: 0,
          Credit_Amount: 0,
          lines: []
        });
      }
      map.get(key)!.lines.push(row);
    }
    const groups = Array.from(map.values());
    // Ensure Dr (Debit) row comes first, then Cr (Credit) row for clear double-entry rows
    for (const g of groups) {
      g.lines.sort((a, b) => {
        if ((a.Debit_Amount || 0) > 0 && (b.Credit_Amount || 0) > 0) return -1;
        if ((a.Credit_Amount || 0) > 0 && (b.Debit_Amount || 0) > 0) return 1;
        return (a.Line_No || 0) - (b.Line_No || 0);
      });
      g.Particular = this.computeParticular(g);
      const amounts = this.computeAmounts(g);
      g.Debit_Amount = amounts.debit;
      g.Credit_Amount = amounts.credit;
    }
    return groups;
  }

  computeParticular(g: DayBookVoucherGroup): string {
    const narr = (g.Narration || '').trim();

    // 1. If narration contains Vendor / Party / Customer labels
    const vendorMatch = narr.match(/Vendor:\s*([^|;,\n]+)/i);
    if (vendorMatch && vendorMatch[1].trim()) return vendorMatch[1].trim();

    const partyMatch = narr.match(/Party:\s*([^|;,\n]+)/i);
    if (partyMatch && partyMatch[1].trim()) return partyMatch[1].trim();

    const custMatch = narr.match(/Customer:\s*([^|;,\n]+)/i);
    if (custMatch && custMatch[1].trim()) return custMatch[1].trim();

    const vType = (g.Voucher_Type || '').toUpperCase();

    // 2. Sales voucher: In POS retail sales, counterparty is 'THE CUSTOMER'
    if (vType === 'SALES') {
      const debtor = g.lines.find(l =>
        (l.Group_Name || '').toLowerCase().includes('debtor') ||
        (l.Group_Name || '').toLowerCase().includes('customer')
      );
      if (debtor && debtor.Ledger_Name) return debtor.Ledger_Name;
      return 'THE CUSTOMER';
    }

    // 3. Purchase voucher: find creditor / supplier line
    if (vType === 'PURCHASE') {
      const creditor = g.lines.find(l =>
        (l.Credit_Amount || 0) > 0 &&
        ((l.Group_Name || '').toLowerCase().includes('creditor') ||
         (l.Group_Name || '').toLowerCase().includes('payable') ||
         (l.Group_Name || '').toLowerCase().includes('supplier'))
      );
      if (creditor && creditor.Ledger_Name) return creditor.Ledger_Name;

      const anyCr = g.lines.find(l => (l.Credit_Amount || 0) > 0);
      if (anyCr && anyCr.Ledger_Name) return anyCr.Ledger_Name;
    }

    // 4. Payment voucher: debited account is the payee (vendor or expense)
    if (vType === 'PAYMENT') {
      const paidTo = g.lines.find(l =>
        (l.Debit_Amount || 0) > 0 &&
        !(l.Ledger_Name || '').toLowerCase().includes('cash') &&
        !(l.Ledger_Name || '').toLowerCase().includes('bank')
      );
      if (paidTo && paidTo.Ledger_Name) return paidTo.Ledger_Name;
    }

    // 5. Receipt voucher: credited account is the payer (customer or income)
    if (vType === 'RECEIPT') {
      const receivedFrom = g.lines.find(l =>
        (l.Credit_Amount || 0) > 0 &&
        !(l.Ledger_Name || '').toLowerCase().includes('cash') &&
        !(l.Ledger_Name || '').toLowerCase().includes('bank')
      );
      if (receivedFrom && receivedFrom.Ledger_Name) return receivedFrom.Ledger_Name;
    }

    // 6. Contra: destination account or opposite account
    if (vType === 'CONTRA') {
      const dr = g.lines.find(l => (l.Debit_Amount || 0) > 0);
      if (dr && dr.Ledger_Name) return dr.Ledger_Name;
    }

    // 7. General fallback
    for (const l of g.lines) {
      if (l.Ledger_Name) return l.Ledger_Name;
    }
    return narr || 'General Voucher';
  }

  computeAmounts(g: DayBookVoucherGroup): { debit: number; credit: number } {
    const vType = (g.Voucher_Type || '').toUpperCase();
    const drSum = g.lines.reduce((s, l) => s + (Number(l.Debit_Amount) || 0), 0);
    const crSum = g.lines.reduce((s, l) => s + (Number(l.Credit_Amount) || 0), 0);
    const voucherAmt = drSum > 0 ? drSum : crSum;

    if (vType === 'SALES') {
      // In Sales register summary (matching Image 2):
      // Debit column reflects receivable/cash from customer, Credit column is 0
      return { debit: voucherAmt, credit: 0 };
    } else if (vType === 'PURCHASE') {
      // In Purchase register summary:
      // Credit column reflects payable to supplier, Debit column is 0
      return { debit: 0, credit: voucherAmt };
    } else if (vType === 'PAYMENT') {
      // In Payment register summary:
      return { debit: voucherAmt, credit: 0 };
    } else if (vType === 'RECEIPT') {
      // In Receipt register summary:
      return { debit: 0, credit: voucherAmt };
    } else {
      // Contra / Journal:
      return { debit: drSum, credit: crSum };
    }
  }

  get visibleVouchers(): DayBookVoucherGroup[] {
    return this.groupedVouchers.slice(0, this.visibleCount);
  }

  onTableScroll(event: Event): void {
    const target = event.target as HTMLElement;
    if (!target) return;
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 250) {
      if (this.visibleCount < this.groupedVouchers.length) {
        this.visibleCount = Math.min(this.visibleCount + this.pageSize, this.groupedVouchers.length);
        this.cdr.detectChanges();
      }
    }
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    const scrollPosition = window.innerHeight + window.scrollY;
    const threshold = document.documentElement.scrollHeight - 350;
    if (scrollPosition >= threshold) {
      if (this.visibleCount < this.groupedVouchers.length) {
        this.visibleCount = Math.min(this.visibleCount + this.pageSize, this.groupedVouchers.length);
        this.cdr.detectChanges();
      }
    }
  }

  formatVoucherDate(dateStr: string): string {
    if (!dateStr) return '';
    const parts = dateStr.split(/[-/]/);
    if (parts.length === 3) {
      let year = Number(parts[0]);
      let month = Number(parts[1]);
      let day = Number(parts[2]);
      if (parts[0].length === 2 && parts[2].length === 4) {
        day = Number(parts[0]);
        month = Number(parts[1]);
        year = Number(parts[2]);
      }
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${day} ${months[month - 1]} ${year}`;
      }
    }
    return dateStr;
  }

  formatVoucherType(type: string): string {
    if (!type) return '';
    const t = type.toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  get totalDebit(): number {
    return this.filteredRows.reduce((sum, r) => sum + (Number(r.Debit_Amount) || 0), 0);
  }

  get totalCredit(): number {
    return this.filteredRows.reduce((sum, r) => sum + (Number(r.Credit_Amount) || 0), 0);
  }

  get isBalanced(): boolean {
    return Math.abs(this.totalDebit - this.totalCredit) < 0.001;
  }

  resetFilters(): void {
    const today = fyDefaultDate();
    this.fromDate = today;
    this.toDate = today;
    this.selectedBranch = this.isAdmin ? 'ALL' : (this.accountingService.getStoredBranchCode() || 'ALL');
    this.selectedVoucherType = 'ALL';
    this.searchQuery = '';
    this.visibleCount = this.pageSize;
    this.fetchDayBook();
  }
}
