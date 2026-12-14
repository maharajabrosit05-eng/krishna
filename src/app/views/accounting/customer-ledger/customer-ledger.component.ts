import { Component, OnInit, ChangeDetectorRef, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { CustomerBillItemRow, CustomerDueSummary, CustomerLedgerStatementRow } from '../models/accounting.model';
import { BranchService } from '../../masters/branch/branch.service';
import { AuthService } from '../../../core/auth/auth.service';

function getVal(obj: any, key: string): any {
  if (!obj) return undefined;
  if (obj[key] !== undefined) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === lk) return obj[k];
  }
  return undefined;
}

function normalizeCustomerDue(raw: any): CustomerDueSummary {
  return {
    Customer_Code:       String(getVal(raw, 'Customer_Code')       ?? getVal(raw, 'customer_Code')       ?? ''),
    Customer_Name:       String(getVal(raw, 'Customer_Name')       ?? getVal(raw, 'customer_Name')       ?? ''),
    Phone_No:            getVal(raw, 'Phone_No')            ?? getVal(raw, 'phone_No')            ?? null,
    Ledger_Code:         String(getVal(raw, 'Ledger_Code')         ?? getVal(raw, 'ledger_Code')         ?? ''),
    Credit_Limit:        Number(getVal(raw, 'Credit_Limit')        ?? getVal(raw, 'credit_Limit')        ?? 0),
    Total_Due_Amount:    Number(getVal(raw, 'Total_Due_Amount')    ?? getVal(raw, 'total_Due_Amount')    ?? 0),
    Available_Credit:    Number(getVal(raw, 'Available_Credit')    ?? getVal(raw, 'available_Credit')    ?? 0),
    Unpaid_Bill_Count:   Number(getVal(raw, 'Unpaid_Bill_Count')   ?? getVal(raw, 'unpaid_Bill_Count')   ?? 0),
    Last_Due_Bill_Date:  getVal(raw, 'Last_Due_Bill_Date')  ?? getVal(raw, 'last_Due_Bill_Date')  ?? null,
  };
}

function normalizeStatementRow(raw: any): CustomerLedgerStatementRow {
  return {
    Journal_Id:            Number(getVal(raw, 'Journal_Id')            ?? getVal(raw, 'journal_Id')            ?? 0),
    Voucher_No:            String(getVal(raw, 'Voucher_No')            ?? getVal(raw, 'voucher_No')            ?? ''),
    Voucher_Type:          String(getVal(raw, 'Voucher_Type')          ?? getVal(raw, 'voucher_Type')          ?? ''),
    Voucher_Date:          String(getVal(raw, 'Voucher_Date')          ?? getVal(raw, 'voucher_Date')          ?? ''),
    Bill_Or_Receipt_Ref:   getVal(raw, 'Bill_Or_Receipt_Ref')   ?? getVal(raw, 'bill_Or_Receipt_Ref')   ?? null,
    Narration:             getVal(raw, 'Narration')             ?? getVal(raw, 'narration')             ?? null,
    Billed_Due_Amount:     Number(getVal(raw, 'Billed_Due_Amount')     ?? getVal(raw, 'billed_Due_Amount')     ?? 0),
    Collected_Paid_Amount: Number(getVal(raw, 'Collected_Paid_Amount') ?? getVal(raw, 'collected_Paid_Amount') ?? 0),
    Created_By:            getVal(raw, 'Created_By')            ?? getVal(raw, 'created_By')            ?? null,
    Created_On:            getVal(raw, 'Created_On')            ?? getVal(raw, 'created_On')            ?? null,
    Opening_Balance:       Number(getVal(raw, 'Opening_Balance')       ?? getVal(raw, 'opening_Balance')       ?? 0),
    Bill_Id:               getVal(raw, 'Bill_Id') !== undefined && getVal(raw, 'Bill_Id') !== null ? Number(getVal(raw, 'Bill_Id')) : null,
    Bill_No:               getVal(raw, 'Bill_No') ?? null,
    Bill_Paid_Amount:      Number(getVal(raw, 'Bill_Paid_Amount')      ?? 0),
    Bill_Balance_Amount:   Number(getVal(raw, 'Bill_Balance_Amount')   ?? 0),
    Settlement_Status:     getVal(raw, 'Settlement_Status')     ?? null,
    Allocated_Bills_Summary: getVal(raw, 'Allocated_Bills_Summary') ?? null,
  };
}

export interface StatementRunningRow extends CustomerLedgerStatementRow {
  sno: number;
  running_balance: number;
}

export interface BillItemDisplay {
  Product_Name: string;
  Variant_Name?: string | null;
  Qty: number;
  Rate: number;
  Net_Amount: number;
}

@Component({
  selector: 'app-customer-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customer-ledger.component.html',
  styleUrls: ['./customer-ledger.component.scss']
})
export class CustomerLedgerComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private branchService = inject(BranchService);
  public authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  private router = inject(Router);

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  // Filter State
  selectedBranch: string = 'ALL';
  branches: Array<{ branch_Code: string; branch_Name: string }> = [];
  searchQuery: string = '';
  filterOnlyDues: boolean = true;

  // Data
  customerDues: CustomerDueSummary[] = [];
  filteredDues: CustomerDueSummary[] = [];
  isLoading: boolean = false;
  isStatementLoading: boolean = false;

  // Selected Customer Statement Modal State
  selectedCustomer: CustomerDueSummary | null = null;
  statementRows: StatementRunningRow[] = [];
  statementOpeningBalance: number = 0;
  statementTotalBilled: number = 0;
  statementTotalPaid: number = 0;
  statementClosingBalance: number = 0;
  statementFromDate: string = '';
  statementToDate: string = '';
  activePeriodPreset: 'thisMonth' | 'last30' | 'thisYear' | 'custom' = 'thisMonth';
  statementStatusFilter: 'OPEN' | 'PAID' | 'RECEIPT' | 'ALL' = 'OPEN';
  isPrintDropdownOpen: boolean = false;
  viewingBillRow: StatementRunningRow | null = null;
  expandedBillIds: Set<number> = new Set<number>();
  billItemsMap: Record<number, BillItemDisplay[]> = {};
  loadingBillItemsId: number | null = null;
  isPrintingDetailed: boolean = false;

  // KPI Totals
  totalOutstandingDue: number = 0;
  totalDueCustomersCount: number = 0;
  totalUnpaidBillsCount: number = 0;

  ngOnInit(): void {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.statementFromDate = this.formatLocalDateInput(firstDay);
    this.statementToDate = this.formatLocalDateInput(today);

    this.loadBranches();
    this.loadCustomerDues();
  }

  private formatLocalDateInput(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  loadBranches(): void {
    this.branchService.getBranches().pipe(
      timeout(8000),
      catchError(() => of([]))
    ).subscribe((res: any) => {
      const list = res?.data || (Array.isArray(res) ? res : []);
      this.branches = list.map((b: any) => ({
        branch_Code: b.branch_Code || b.Branch_Code,
        branch_Name: b.branch_Name || b.Branch_Name
      }));
      this.cdr.detectChanges();
    });
  }

  loadCustomerDues(): void {
    this.isLoading = true;
    this.accountingService.getCustomerDues(this.selectedBranch).pipe(
      timeout(10000),
      catchError(err => {
        console.error('Error fetching customer dues:', err);
        return of({ status: false, data: [] });
      }),
      finalize(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const rawList = res?.data || (Array.isArray(res) ? res : []);
      this.customerDues = rawList.map((r: any, idx: number) => {
        const item = normalizeCustomerDue(r);
        item.sno = idx + 1;
        return item;
      });
      this.calculateKpis();
      this.applyFilter();
    });
  }

  calculateKpis(): void {
    let dueSum = 0;
    let dueCount = 0;
    let billCount = 0;

    for (const c of this.customerDues) {
      if (c.Total_Due_Amount > 0) {
        dueSum += c.Total_Due_Amount;
        dueCount++;
        billCount += (c.Unpaid_Bill_Count || 0);
      }
    }

    this.totalOutstandingDue = dueSum;
    this.totalDueCustomersCount = dueCount;
    this.totalUnpaidBillsCount = billCount;
  }

  applyFilter(): void {
    const q = (this.searchQuery || '').trim().toLowerCase();
    this.filteredDues = this.customerDues.filter(c => {
      if (this.filterOnlyDues && c.Total_Due_Amount <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        c.Customer_Name.toLowerCase().includes(q) ||
        c.Customer_Code.toLowerCase().includes(q) ||
        (c.Phone_No && c.Phone_No.toLowerCase().includes(q)) ||
        c.Ledger_Code.toLowerCase().includes(q)
      );
    });
    this.cdr.detectChanges();
  }

  onSearchChange(): void {
    this.applyFilter();
  }

  toggleOnlyDues(): void {
    this.filterOnlyDues = !this.filterOnlyDues;
    this.applyFilter();
  }

  setDueFilter(onlyDues: boolean): void {
    if (this.filterOnlyDues === onlyDues) return;
    this.filterOnlyDues = onlyDues;
    this.applyFilter();
  }

  openStatementModal(cust: CustomerDueSummary): void {
    this.selectedCustomer = cust;
    this.statementStatusFilter = 'OPEN';
    this.isPrintDropdownOpen = false;
    this.viewingBillRow = null;
    this.activePeriodPreset = 'thisMonth';
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.statementFromDate = this.formatLocalDateInput(firstDay);
    this.statementToDate = this.formatLocalDateInput(today);
    this.loadStatement();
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
    this.loadStatement();
  }

  onCustomDateChange(): void {
    this.activePeriodPreset = 'custom';
    this.loadStatement();
  }

  getCustomerInitial(name?: string): string {
    const clean = String(name || '').trim();
    return clean ? clean.charAt(0).toUpperCase() : '?';
  }

  closeStatementModal(): void {
    this.selectedCustomer = null;
    this.statementRows = [];
    this.expandedBillIds.clear();
    this.billItemsMap = {};
    this.viewingBillRow = null;
    this.statementStatusFilter = 'OPEN';
    this.isPrintDropdownOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.viewingBillRow) {
      this.closeBillItemsPopup();
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.isPrintDropdownOpen) {
      this.isPrintDropdownOpen = false;
    }
  }

  togglePrintDropdown(event: Event): void {
    event.stopPropagation();
    this.isPrintDropdownOpen = !this.isPrintDropdownOpen;
  }

  get filteredStatementRows(): StatementRunningRow[] {
    if (this.statementStatusFilter === 'ALL') {
      return this.statementRows;
    }
    if (this.statementStatusFilter === 'OPEN') {
      return this.statementRows.filter(
        r => r.Voucher_Type === 'SALES' && (r.Settlement_Status === 'UNPAID' || r.Settlement_Status === 'PARTIAL')
      );
    }
    if (this.statementStatusFilter === 'PAID') {
      return this.statementRows.filter(
        r => r.Voucher_Type === 'SALES' && r.Settlement_Status === 'PAID'
      );
    }
    return this.statementRows.filter(r => r.Voucher_Type === 'RECEIPT');
  }

  toggleBillItems(row: StatementRunningRow): void {
    const billId = Number(row.Bill_Id || 0);
    if (!billId) return;

    this.viewingBillRow = row;
    if (this.billItemsMap[billId]) {
      this.loadingBillItemsId = null;
      this.cdr.detectChanges();
      return;
    }

    this.loadingBillItemsId = billId;
    this.cdr.detectChanges();
    this.accountingService.getBillFullDetails(billId).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: null })),
      finalize(() => {
        this.loadingBillItemsId = null;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const details = Array.isArray(res?.data?.details) ? res.data.details : [];
      this.billItemsMap[billId] = details.map((d: any) => ({
        Product_Name: String(getVal(d, 'Product_Name') ?? ''),
        Variant_Name: getVal(d, 'Variant_Name') ?? null,
        Qty: Number(getVal(d, 'Qty') ?? 0),
        Rate: Number(getVal(d, 'Rate') ?? 0),
        Net_Amount: Number(getVal(d, 'Net_Amount') ?? getVal(d, 'Amount') ?? 0),
      }));
      this.cdr.detectChanges();
    });
  }

  closeBillItemsPopup(): void {
    this.viewingBillRow = null;
    this.loadingBillItemsId = null;
  }

  get viewingBillItems(): BillItemDisplay[] {
    const billId = Number(this.viewingBillRow?.Bill_Id || 0);
    return billId ? (this.billItemsMap[billId] || []) : [];
  }

  get viewingBillDueAmount(): number {
    if (!this.viewingBillRow) return 0;
    const billedP = Math.round((this.viewingBillRow.Billed_Due_Amount || 0) * 100);
    const paidP = Math.round((this.viewingBillRow.Bill_Paid_Amount || 0) * 100);
    const rawBalP = Math.round((this.viewingBillRow.Bill_Balance_Amount || 0) * 100);
    const dueP = this.viewingBillRow.Bill_Balance_Amount !== undefined && this.viewingBillRow.Bill_Balance_Amount !== null
      ? Math.max(0, rawBalP)
      : Math.max(0, billedP - paidP);
    return Number((dueP / 100).toFixed(2));
  }

  get viewingBillItemsTotal(): number {
    const totalPaise = this.viewingBillItems.reduce((s, it) => s + Math.round((Number(it.Net_Amount) || 0) * 100), 0);
    return Number((totalPaise / 100).toFixed(2));
  }

  printWithItems(): void {
    if (!this.selectedCustomer) return;
    this.isPrintingDetailed = true;
    this.cdr.detectChanges();

    this.accountingService.getCustomerBillItemsByRange(
      this.selectedCustomer.Customer_Code,
      this.statementFromDate,
      this.statementToDate
    ).pipe(
      timeout(10000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.isPrintingDetailed = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const rows: any[] = Array.isArray(res?.data) ? res.data : [];
      const grouped: Record<number, BillItemDisplay[]> = {};
      for (const r of rows) {
        const bId = Number(getVal(r, 'Bill_Id') ?? 0);
        if (!bId) continue;
        if (!grouped[bId]) grouped[bId] = [];
        grouped[bId].push({
          Product_Name: String(getVal(r, 'Product_Name') ?? ''),
          Variant_Name: getVal(r, 'Variant_Name') ?? null,
          Qty: Number(getVal(r, 'Qty') ?? 0),
          Rate: Number(getVal(r, 'Rate') ?? 0),
          Net_Amount: Number(getVal(r, 'Item_Net_Amount') ?? getVal(r, 'Amount') ?? 0),
        });
      }
      this.billItemsMap = { ...this.billItemsMap, ...grouped };
      for (const s of this.statementRows) {
        if (s.Bill_Id && this.billItemsMap[s.Bill_Id]?.length) {
          this.expandedBillIds.add(s.Bill_Id);
        }
      }
      this.cdr.detectChanges();
      setTimeout(() => window.print(), 120);
    });
  }

  loadStatement(): void {
    if (!this.selectedCustomer) return;
    this.isStatementLoading = true;

    this.accountingService.getCustomerLedgerStatement(
      this.selectedCustomer.Customer_Code,
      this.statementFromDate,
      this.statementToDate
    ).pipe(
      timeout(10000),
      catchError(err => {
        console.error('Error fetching customer ledger statement:', err);
        return of({ status: false, data: [] });
      }),
      finalize(() => {
        this.isStatementLoading = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const rawList = res?.data || (Array.isArray(res) ? res : []);
      const normalized: CustomerLedgerStatementRow[] = rawList.map(normalizeStatementRow);

      let running = 0;
      let totalBilled = 0;
      let totalPaid = 0;

      if (normalized.length > 0) {
        this.statementOpeningBalance = normalized[0].Opening_Balance || 0;
        running = this.statementOpeningBalance;
      } else {
        this.statementOpeningBalance = 0;
        running = 0;
      }

      this.statementRows = normalized.map((row, index) => {
        const billedPaise = Math.round((row.Billed_Due_Amount || 0) * 100);
        const paidPaise = Math.round((row.Collected_Paid_Amount || 0) * 100);
        const runPaise = Math.round(running * 100) + billedPaise - paidPaise;
        running = Number((runPaise / 100).toFixed(2));
        totalBilled = Number(((Math.round(totalBilled * 100) + billedPaise) / 100).toFixed(2));
        totalPaid = Number(((Math.round(totalPaid * 100) + paidPaise) / 100).toFixed(2));
        return {
          ...row,
          sno: index + 1,
          running_balance: running
        };
      });

      this.statementTotalBilled = totalBilled;
      this.statementTotalPaid = totalPaid;
      this.statementClosingBalance = running;
      this.cdr.detectChanges();
    });
  }

  collectPayment(cust: CustomerDueSummary): void {
    // Navigate to Receipt Voucher with full customer ledger identifiers and due details
    this.router.navigate(['/accounting/receipt-voucher'], {
      queryParams: {
        ledgerCode: cust.Ledger_Code || '',
        customerCode: cust.Customer_Code || '',
        customerName: cust.Customer_Name || '',
        phoneNo: cust.Phone_No || '',
        dueAmount: cust.Total_Due_Amount
      }
    });
  }

  printStatement(): void {
    this.isPrintDropdownOpen = false;
    window.print();
  }

  onPrintWithItemsOption(): void {
    this.isPrintDropdownOpen = false;
    this.printWithItems();
  }

  formatReceiptBillNumbers(row: CustomerLedgerStatementRow): string {
    const raw = String(row.Allocated_Bills_Summary || '').trim();
    if (raw) {
      const bills = raw
        .split(',')
        .map(part => part.replace(/\s*\(Rs\.[^)]*\)/gi, '').trim())
        .map(part => (part === 'OPENING_BAL' ? 'Opening Balance' : part))
        .filter(Boolean);
      if (bills.length > 0) {
        return bills.join(', ');
      }
    }
    if (row.Bill_No && row.Bill_No !== 'OPENING_BAL') return row.Bill_No;
    if (row.Bill_Or_Receipt_Ref) return row.Bill_Or_Receipt_Ref;
    return '-';
  }

  formatVoucherDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  formatNarration(row: CustomerLedgerStatementRow): string {
    if (row.Narration && row.Narration.trim()) return row.Narration;
    if (row.Voucher_Type === 'SALES') {
      return `Credit Sale Invoice ${row.Bill_Or_Receipt_Ref || row.Voucher_No}`;
    }
    if (row.Voucher_Type === 'RECEIPT') {
      return `Receipt Collection ${row.Bill_Or_Receipt_Ref || row.Voucher_No}`;
    }
    return row.Voucher_Type || '-';
  }

  formatStatementDetailsTitle(row: CustomerLedgerStatementRow): string {
    if (row.Voucher_Type === 'SALES') {
      return row.Bill_Or_Receipt_Ref ? `Sales bill ${row.Bill_Or_Receipt_Ref}` : `Sales voucher ${row.Voucher_No}`;
    }
    if (row.Voucher_Type === 'RECEIPT') {
      return row.Bill_Or_Receipt_Ref ? `Payment received ${row.Bill_Or_Receipt_Ref}` : `Payment received`;
    }
    return this.formatNarration(row);
  }

  formatStatementDetailsSubtitle(row: CustomerLedgerStatementRow): string {
    if (row.Voucher_Type === 'SALES') {
      return row.Voucher_No ? `On credit · ${row.Voucher_No}` : 'On credit';
    }
    if (row.Voucher_Type === 'RECEIPT') {
      const narr = (row.Narration || '').trim();
      return narr && row.Voucher_No ? `${narr} · ${row.Voucher_No}` : (row.Voucher_No || narr);
    }
    return row.Voucher_No || '';
  }
}
