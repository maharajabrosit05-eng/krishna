import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject, HostListener, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { of, forkJoin } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { BankAccount, DayBookRow } from '../models/accounting.model';

// ─── Case-insensitive key lookup (API returns camelCase, interface uses PascalCase) ──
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

function normalizeDayBookRow(raw: any): DayBookRow {
  return {
    Journal_Id:     Number(getVal(raw, 'Journal_Id', 'journal_Id')     ?? 0),
    Voucher_No:     String(getVal(raw, 'Voucher_No', 'voucher_No')     ?? ''),
    Voucher_Type:   String(getVal(raw, 'Voucher_Type', 'voucher_Type') ?? ''),
    Voucher_Date:   String(getVal(raw, 'Voucher_Date', 'voucher_Date') ?? ''),
    Branch_Code:    String(getVal(raw, 'Branch_Code', 'branch_Code')   ?? ''),
    Branch_Name:    String(getVal(raw, 'Branch_Name', 'branch_Name')   ?? ''),
    Till_Code:      String(getVal(raw, 'Till_Code', 'till_Code')       ?? ''),
    Shift_Code:     String(getVal(raw, 'Shift_Code', 'shift_Code')     ?? ''),
    Narration:      String(getVal(raw, 'Narration', 'narration')       ?? ''),
    Total_Debit:    Number(getVal(raw, 'Total_Debit', 'total_Debit')   ?? 0),
    Total_Credit:   Number(getVal(raw, 'Total_Credit', 'total_Credit') ?? 0),
    Reference_Type: String(getVal(raw, 'Reference_Type', 'reference_Type') ?? ''),
    Reference_No:   String(getVal(raw, 'Reference_No', 'reference_No')     ?? ''),
    Created_By:     String(getVal(raw, 'Created_By', 'created_By')     ?? ''),
    Created_On:     String(getVal(raw, 'Created_On', 'created_On')     ?? ''),
    Detail_Id:      Number(getVal(raw, 'Detail_Id', 'detail_Id')       ?? 0),
    Line_No:        Number(getVal(raw, 'Line_No', 'line_No')           ?? 0),
    Ledger_Code:    String(getVal(raw, 'Ledger_Code', 'ledger_Code')   ?? ''),
    Ledger_Name:    String(getVal(raw, 'Ledger_Name', 'ledger_Name')   ?? ''),
    Group_Name:     String(getVal(raw, 'Group_Name', 'group_Name')     ?? ''),
    Primary_Nature: String(getVal(raw, 'Primary_Nature', 'primary_Nature') ?? ''),
    Debit_Amount:   Number(getVal(raw, 'Debit_Amount', 'debit_Amount') ?? 0),
    Credit_Amount:  Number(getVal(raw, 'Credit_Amount', 'credit_Amount') ?? 0),
    Line_Narration: String(getVal(raw, 'Line_Narration', 'line_Narration') ?? ''),
  };
}

function normalizeBankAccount(raw: any): BankAccount {
  return {
    Bank_Id: Number(getVal(raw, 'Bank_Id', 'bankId', 'bank_id') ?? 0),
    Bank_Code: String(getVal(raw, 'Bank_Code', 'bankCode', 'bank_code') ?? '').trim(),
    Bank_Name: String(getVal(raw, 'Bank_Name', 'bankName', 'bank_name') ?? '').trim(),
    Account_Number: String(getVal(raw, 'Account_Number', 'accountNumber', 'account_number') ?? '').trim(),
    IFSC_Code: getVal(raw, 'IFSC_Code', 'ifscCode', 'ifsc_code'),
    Branch_Name: getVal(raw, 'Branch_Name', 'branchName', 'branch_name'),
    Ledger_Code: String(getVal(raw, 'Ledger_Code', 'ledgerCode', 'ledger_code') ?? '').trim(),
    Ledger_Name: getVal(raw, 'Ledger_Name', 'ledgerName', 'ledger_name'),
    Opening_Balance: Number(getVal(raw, 'Opening_Balance', 'openingBalance', 'opening_balance') ?? 0),
    Current_Balance: Number(getVal(raw, 'Current_Balance', 'currentBalance', 'current_balance') ?? 0),
    Is_Default: Boolean(getVal(raw, 'Is_Default', 'isDefault', 'is_default') ?? false),
    Is_Active: String(getVal(raw, 'Is_Active', 'isActive', 'is_active') ?? 'A'),
    Branch_Code: getVal(raw, 'Branch_Code', 'branchCode', 'branch_code')
  };
}
import { BranchService } from '../../masters/branch/branch.service';
import { CounterService } from '../../masters/counter/counter.service';
import { ShiftService } from '../../masters/shift/shift.service';
import { ExpenseService } from '../../masters/expense/expense.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../shared/services/toast.service';
import { TillShiftService } from '../../../core/services/till-shift.service';

export interface PaymentVoucherRow {
  sno?: number;
  Journal_Id?: number;
  Voucher_No: string;
  Voucher_Date: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Till_Code?: string;
  Shift_Code?: string;
  Expense_Code?: string;
  Expense_Name: string;
  Amount: number;
  Payment_Mode: string;
  Bank_Ledger_Code?: string;
  Ledger_Name?: string;
  Narration?: string;
  Created_By?: string;
  Created_On?: string;
}

@Component({
  selector: 'app-payment-voucher',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payment-voucher.component.html',
  styleUrls: ['./payment-voucher.component.scss']
})
export class PaymentVoucherComponent implements OnInit, OnDestroy {
  private static cachedCategoriesByBranch = new Map<string, any[]>();
  private static cachedBankAccountsByBranch = new Map<string, BankAccount[]>();
  private static cachedCashBalanceByBranch = new Map<string, number | null>();
  private static cachedBankMainBalanceByBranch = new Map<string, number | null>();

  @Input() isDrawerMode: boolean = false;
  @Input() branchCode: string = '';
  @Input() tillCode: string = '';
  @Input() shiftId: number | null = null;
  @Input() shiftCode: string = '';
  @Output() closeDrawer = new EventEmitter<void>();
  @Output() expenseSaved = new EventEmitter<any>();

  private accountingService = inject(AccountingService);
  private branchService = inject(BranchService);
  private counterService = inject(CounterService);
  private shiftService = inject(ShiftService);
  private expenseService = inject(ExpenseService);
  public authService = inject(AuthService);
  private tillShiftService = inject(TillShiftService);
  private toastService = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  isAdmin: boolean = false;
  selectedBranchCode: string = 'ALL';
  selectedTill: string = 'ALL';
  selectedShiftCode: string = 'ALL';
  fromDate: string = '';
  toDate: string = '';

  vouchers: PaymentVoucherRow[] = [];
  branches: any[] = [];
  counters: any[] = [];
  shifts: any[] = [];
  categories: any[] = [];
  expenseCategories: any[] = [];
  supplierCategories: any[] = [];
  bankAccounts: BankAccount[] = [];

  loading: boolean = false;
  saving: boolean = false;
  showModal: boolean = false;

  // New Voucher Form
  modalBranchCode: string = '';
  modalBranchName: string = '';
  modalTillCode: string = 'C00001';
  modalTillName: string = '';
  modalShiftCode: string = 'DYNAMIC';
  modalShiftId: number | null = null;
  modalCounters: any[] = [];
  modalShifts: any[] = [];
  showContextOverride: boolean = false;

  nextVoucherNo: string = 'PV-Loading...';
  voucherDate: string = '';
  selectedExpenseCode: string = '';
  selectedExpenseName: string = '';
  voucherAmount: number | null = null;
  paymentMode: 'CASH' | 'BANK' | 'UPI' = 'CASH';
  selectedBankLedger: string = '';
  narration: string = '';
  referenceNo: string = '';
  drawerCashAvailable: number | null = null;
  cashLedgerBalance: number | null = null;
  bankMainLedgerBalance: number | null = null;
  hasActiveOpenShiftForModal: boolean = false;

  // Custom Searchable Dropdown state
  isExpenseDropdownOpen: boolean = false;
  expenseSearchQuery: string = '';
  highlightedExpenseIndex: number = 0;

  // Simplified modal progressive disclosure toggles
  showNoteFields: boolean = false;
  showAccountingEntry: boolean = false;

  searchQuery: string = '';

  ngOnInit(): void {
    this.isAdmin = this.authService.isAdmin();
    const today = new Date().toISOString().slice(0, 10);
    this.fromDate = today;
    this.toDate = today;
    this.voucherDate = today;

    if (this.isDrawerMode) {
      const resolvedBranch = (this.branchCode || this.accountingService.getStoredBranchCode() || '').trim();
      const cacheKey = (resolvedBranch || 'DEFAULT').toUpperCase();
      this.selectedBranchCode = resolvedBranch || 'ALL';
      this.modalBranchCode = resolvedBranch;
      this.modalTillCode = this.tillCode || 'C00001';
      this.modalShiftId = this.shiftId;
      this.modalShiftCode = this.shiftCode || 'DYNAMIC';

      // Instant zero-lag hydration from session cache while background refresh runs
      const cachedCats = PaymentVoucherComponent.cachedCategoriesByBranch.get(cacheKey);
      if (cachedCats && cachedCats.length > 0) {
        this.categories = cachedCats.map(c => ({ ...c }));
        this.expenseCategories = this.categories;
      }
      const cachedBanks = PaymentVoucherComponent.cachedBankAccountsByBranch.get(cacheKey);
      if (cachedBanks) {
        this.bankAccounts = cachedBanks.map(b => ({ ...b }));
        if (this.bankAccounts.length > 0) {
          const def = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
          this.selectedBankLedger = def.Ledger_Code;
        } else {
          this.selectedBankLedger = 'LED_BANK_MAIN';
        }
      }
      if (PaymentVoucherComponent.cachedCashBalanceByBranch.has(cacheKey)) {
        this.cashLedgerBalance = PaymentVoucherComponent.cachedCashBalanceByBranch.get(cacheKey) ?? null;
      }
      if (PaymentVoucherComponent.cachedBankMainBalanceByBranch.has(cacheKey)) {
        this.bankMainLedgerBalance = PaymentVoucherComponent.cachedBankMainBalanceByBranch.get(cacheKey) ?? null;
      }

      this.openAddModal(false, true, true);
      this.fetchMasterLedgers();
      this.accountingService.getBankAccounts().pipe(
        timeout(5000),
        catchError(() => of({ status: true, data: [] }))
      ).subscribe(res => {
        if (res && res.data && Array.isArray(res.data)) {
          this.bankAccounts = res.data.map(normalizeBankAccount);
          PaymentVoucherComponent.cachedBankAccountsByBranch.set(cacheKey, this.bankAccounts.map(b => ({ ...b })));
          if (this.bankAccounts.length > 0 && !this.selectedBankLedger) {
            const def = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
            this.selectedBankLedger = def.Ledger_Code;
          } else if (this.bankAccounts.length === 0) {
            this.selectedBankLedger = 'LED_BANK_MAIN';
          }
        }
        this.cdr.detectChanges();
      });
      return;
    }

    this.selectedBranchCode = this.isAdmin ? 'ALL' : (this.accountingService.getStoredBranchCode() || 'ALL');
    this.modalBranchCode = this.accountingService.getStoredBranchCode() || '';

    this.loadMasterFilters();
    this.fetchVouchers();
    this.openAddModal(false, true, true);
  }

  ngOnDestroy(): void {}

  goBack(): void {
    if (this.isDrawerMode) {
      this.closeDrawer.emit();
      return;
    }
    this.router.navigate(['/accounting']);
  }

  loadMasterFilters(): void {
    // Branches
    this.branchService.getBranches().pipe(
      timeout(5000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe(res => {
      if (res && res.data) {
        this.branches = res.data;
        if (!this.modalBranchCode && this.branches.length > 0) {
          this.modalBranchCode = this.branches[0].Branch_Code;
        }
        this.updateModalCountersAndShifts();
      }
      this.cdr.detectChanges();
    });

    // Expense Master Categories (pure Expense Entry list; Supplier Payments use dedicated Supplier Voucher)
    this.fetchMasterLedgers(() => {
      if (this.selectedExpenseCode) {
        const cat = this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
        this.selectedExpenseName = cat ? cat.Expense_Name : '';
      }
    });

    // Bank Accounts
    this.accountingService.getBankAccounts().pipe(
      timeout(5000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe(res => {
      if (res && res.data && Array.isArray(res.data)) {
        this.bankAccounts = res.data.map(normalizeBankAccount);
        if (this.bankAccounts.length > 0) {
          const def = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
          this.selectedBankLedger = def.Ledger_Code;
        } else {
          this.selectedBankLedger = 'LED_BANK_MAIN';
        }
      } else {
        this.selectedBankLedger = 'LED_BANK_MAIN';
      }
      this.cdr.detectChanges();
    });
  }

  fetchMasterLedgers(onDone?: () => void): void {
    forkJoin({
      ledgers: this.accountingService.getLedgers().pipe(timeout(6000), catchError(() => of({ status: true, data: [] }))),
      expenses: this.expenseService.getExpenses().pipe(timeout(6000), catchError(() => of({ status: true, data: [] })))
    }).subscribe(({ ledgers: res, expenses: expRes }: any) => {
      const ledgerRows: any[] = (res && Array.isArray(res.data)) ? res.data : [];
      const ledgerByCode = new Map<string, any>();
      for (const l of ledgerRows) {
        const lc = String(l.Ledger_Code || l.ledger_Code || '').trim();
        if (lc) ledgerByCode.set(lc.toUpperCase(), l);
      }

      const cashRow = ledgerByCode.get('LED_CASH_MAIN');
      this.cashLedgerBalance = cashRow
        ? Number(cashRow.Current_Balance ?? cashRow.current_Balance ?? 0)
        : null;

      const bankMainRow = ledgerByCode.get('LED_BANK_MAIN');
      this.bankMainLedgerBalance = bankMainRow
        ? Number(bankMainRow.Current_Balance ?? bankMainRow.current_Balance ?? 0)
        : null;

      const expRows: any[] = (expRes && Array.isArray(expRes.data)) ? expRes.data : [];
      const activeExpenses = expRows.filter((e: any) => (e.Is_Active || 'A') === 'A');

      // Only active M_ExpenseMaster items (guaranteed valid in SP_ACC_SAVE_PAYMENT_VOUCHER)
      const expenseMasterItems = activeExpenses.map((e: any) => {
        const expCode = String(e.Expense_Code || '').trim();
        const lc = String(e.Ledger_Code || '').trim();
        const expType = String(e.Expense_Type || 'INDIRECT').toUpperCase();
        const matchedLedger = lc ? ledgerByCode.get(lc.toUpperCase()) : null;
        return {
          Expense_Code: expCode,
          Ledger_Code: lc || `LED_EXP_${expCode}`,
          Expense_Name: e.Expense_Name,
          Group_Code: expType === 'DIRECT' ? 'AG_DIR_EXP' : 'AG_INDIR_EXP',
          Group_Name: expType === 'DIRECT' ? 'Direct Expense' : 'Indirect Expense',
          Current_Balance: matchedLedger ? Number(matchedLedger.Current_Balance ?? matchedLedger.current_Balance ?? 0) : 0,
          isSupplier: false
        };
      });

      this.categories = expenseMasterItems;
      this.expenseCategories = expenseMasterItems;
      this.supplierCategories = [];

      const cacheKey = (this.modalBranchCode || this.branchCode || this.accountingService.getStoredBranchCode() || 'DEFAULT').trim().toUpperCase();
      PaymentVoucherComponent.cachedCategoriesByBranch.set(cacheKey, expenseMasterItems.map((c: any) => ({ ...c })));
      PaymentVoucherComponent.cachedCashBalanceByBranch.set(cacheKey, this.cashLedgerBalance);
      PaymentVoucherComponent.cachedBankMainBalanceByBranch.set(cacheKey, this.bankMainLedgerBalance);

      if (this.selectedExpenseCode) {
        const cur = this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
        if (cur) {
          this.selectedExpenseName = cur.Expense_Name;
        } else {
          this.selectedExpenseCode = '';
          this.selectedExpenseName = '';
        }
      }

      if (onDone) onDone();
      this.cdr.detectChanges();
    });
  }

  refreshDrawerCashBalance(): void {
    const sid = this.modalShiftId || undefined;
    this.tillShiftService.getCurrentShiftSummary(sid, this.modalBranchCode, this.modalTillCode).pipe(
      timeout(4000),
      catchError(() => of({ status: false, data: [] }))
    ).subscribe((res: any) => {
      const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
      if (row && Number(row.Shift_Id || 0) > 0 && row.Shift_Status !== 'NO_ACTIVE_SHIFT') {
        this.hasActiveOpenShiftForModal = true;
        if (!this.modalShiftId || this.modalShiftId <= 0) {
          this.modalShiftId = Number(row.Shift_Id);
        }
        if (row.Shift_Code && (!this.modalShiftCode || this.modalShiftCode === 'DYNAMIC')) {
          this.modalShiftCode = String(row.Shift_Code);
        }
        if (row.Till_Code && row.Till_Code !== 'DEFAULT') {
          this.modalTillCode = String(row.Till_Code);
          this.syncModalTillName();
        }
        this.drawerCashAvailable = Number(row.Expected_Cash ?? 0);
      } else {
        this.hasActiveOpenShiftForModal = false;
        this.drawerCashAvailable = this.cashLedgerBalance;
      }
      this.cdr.detectChanges();
    });
  }

  getAvailableCashBalance(): number | null {
    return this.hasActiveOpenShiftForModal ? this.drawerCashAvailable : this.cashLedgerBalance;
  }

  updateModalCountersAndShifts(): void {
    const branch = this.modalBranchCode;
    if (!branch) return;

    const bObj = this.branches.find(b => b.Branch_Code === branch);
    if (bObj) {
      this.modalBranchName = bObj.Branch_Name || bObj.Branch_Code;
    }

    this.counterService.getCounters(branch).pipe(
      timeout(4000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe((res: any) => {
      this.modalCounters = (res && res.data) ? res.data : [];
      const currentTill = this.tillShiftService.currentTillCode || localStorage.getItem('Till_Code');
      if (currentTill && this.modalCounters.some(c => (c.Counter_Code || c.Till_Code) === currentTill)) {
        this.modalTillCode = currentTill;
      } else if (this.modalCounters.length > 0) {
        this.modalTillCode = this.modalCounters[0].Counter_Code || this.modalCounters[0].Till_Code || 'C00001';
      }
      this.syncModalTillName();
      this.cdr.detectChanges();
    });

    this.shiftService.getShifts(branch).pipe(
      timeout(4000),
      catchError(() => of({ status: true, data: [] }))
    ).subscribe((res: any) => {
      this.modalShifts = (res && res.data) ? res.data : [];
      const currentShift = this.tillShiftService.currentShiftCode || localStorage.getItem('Shift_Code');
      if (currentShift && this.modalShifts.some(s => s.Shift_Code === currentShift)) {
        this.modalShiftCode = currentShift;
      } else if (this.modalShifts.length > 0) {
        this.modalShiftCode = this.modalShifts[0].Shift_Code || 'DYNAMIC';
      }
      this.cdr.detectChanges();
    });
  }

  syncModalTillName(): void {
    const tObj = this.modalCounters.find(c => (c.Counter_Code || c.Till_Code) === this.modalTillCode);
    this.modalTillName = tObj ? (tObj.Counter_Name || tObj.Counter_Code) : (localStorage.getItem('Till_Name') || this.modalTillCode || 'Counter');
  }

  onModalTillChange(): void {
    this.syncModalTillName();
    this.refreshDrawerCashBalance();
  }

  fetchVouchers(): void {
    this.loading = true;
    this.cdr.detectChanges();

    this.accountingService.getDayBook(this.fromDate, this.toDate, this.selectedBranchCode, 'PAYMENT').pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe(res => {
      if (res && res.status && Array.isArray(res.data)) {
        // Normalize rows first (API returns camelCase keys)
        const normalized: DayBookRow[] = (res.data as any[]).map(normalizeDayBookRow);

        // Group DayBook rows by Voucher_No
        const grouped = new Map<string, DayBookRow[]>();
        for (const row of normalized) {
          if (!grouped.has(row.Voucher_No)) {
            grouped.set(row.Voucher_No, []);
          }
          grouped.get(row.Voucher_No)!.push(row);
        }

        const list: PaymentVoucherRow[] = [];
        grouped.forEach((lines, vNo) => {
          const header = lines[0];
          const expLine = lines.find(l => l.Debit_Amount > 0) || header;
          const crLine = lines.find(l => l.Credit_Amount > 0);

          list.push({
            Journal_Id: header.Journal_Id,
            Voucher_No: vNo,
            Voucher_Date: header.Voucher_Date,
            Branch_Code: header.Branch_Code || '',
            Branch_Name: header.Branch_Name || '',
            Till_Code: header.Till_Code || '',
            Shift_Code: header.Shift_Code || '',
            Expense_Name: expLine.Line_Narration || expLine.Ledger_Name || 'Expense',
            Amount: header.Total_Debit,
            Payment_Mode: (crLine && crLine.Ledger_Code === 'LED_CASH_MAIN') ? 'CASH' : 'BANK / UPI',
            Ledger_Name: expLine.Ledger_Name || '',
            Narration: header.Narration || '',
            Created_By: header.Created_By || '',
            Created_On: header.Created_On || ''
          });
        });

        this.vouchers = list;
      } else {
        this.vouchers = [];
      }
      this.loading = false;
      this.cdr.detectChanges();
    });
  }

  get filteredVouchers(): PaymentVoucherRow[] {
    let list = this.vouchers;

    if (this.selectedTill !== 'ALL') {
      list = list.filter(v => v.Till_Code === this.selectedTill);
    }
    if (this.selectedShiftCode !== 'ALL') {
      list = list.filter(v => v.Shift_Code === this.selectedShiftCode);
    }
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase();
      list = list.filter(v =>
        v.Voucher_No.toLowerCase().includes(q) ||
        v.Expense_Name.toLowerCase().includes(q) ||
        (v.Narration && v.Narration.toLowerCase().includes(q))
      );
    }

    return list;
  }

  get totalAmount(): number {
    return this.filteredVouchers.reduce((sum, v) => sum + (Number(v.Amount) || 0), 0);
  }

  resetDateRange(): void {
    const today = new Date().toISOString().slice(0, 10);
    this.fromDate = today;
    this.toDate = today;
    this.selectedBranchCode = 'ALL';
    this.selectedTill = 'ALL';
    this.selectedShiftCode = 'ALL';
    this.searchQuery = '';
    this.fetchVouchers();
  }

  openAddModal(keepValues: boolean = false, openDropdown: boolean = !keepValues, skipInitialFetch: boolean = false): void {
    this.isExpenseDropdownOpen = false;
    this.expenseSearchQuery = '';
    this.showNoteFields = false;
    this.showAccountingEntry = false;
    this.voucherDate = new Date().toISOString().slice(0, 10);
    if (!keepValues) {
      this.voucherAmount = null;
      this.paymentMode = 'CASH';
      this.narration = '';
      this.referenceNo = '';
      this.selectedExpenseCode = '';
      this.selectedExpenseName = '';
      this.selectedBankLedger = this.bankAccounts.length > 0
        ? (this.bankAccounts.find(b => b.Is_Default)?.Ledger_Code || this.bankAccounts[0].Ledger_Code)
        : 'LED_BANK_MAIN';
    }
    this.showContextOverride = false;

    // 1. Auto-inherit Branch from active session (or POS Drawer input)
    this.modalBranchCode = (this.isDrawerMode && this.branchCode) ||
                           this.authService.currentUser?.BranchCode ||
                           this.accountingService.getStoredBranchCode() ||
                           localStorage.getItem('Branch_Code') ||
                           (this.branches.length > 0 ? this.branches[0].Branch_Code : 'BR001');

    const branchObj = this.branches.find(b => b.Branch_Code === this.modalBranchCode);
    this.modalBranchName = branchObj ? (branchObj.Branch_Name || branchObj.Branch_Code) : (this.authService.currentUser?.BranchName || localStorage.getItem('Branch_Name') || this.modalBranchCode);

    // 2. Auto-inherit Active Till/Counter from active session (or POS Drawer input)
    const currentTill = (this.isDrawerMode && this.tillCode) || this.tillShiftService.currentTillCode || localStorage.getItem('Till_Code');
    if (currentTill && currentTill !== 'DEFAULT') {
      this.modalTillCode = currentTill;
    } else if (this.modalCounters.length > 0) {
      this.modalTillCode = this.modalCounters[0].Counter_Code || this.modalCounters[0].Till_Code || 'C00001';
    } else {
      this.modalTillCode = 'C00001';
    }
    this.syncModalTillName();

    // 3. Auto-inherit Dynamic Shift Session (or POS Drawer input)
    this.modalShiftId = (this.isDrawerMode && this.shiftId) ||
                        this.tillShiftService.storedShiftId ||
                        (localStorage.getItem('active_shift_id') ? Number(localStorage.getItem('active_shift_id')) : null);

    this.modalShiftCode = (this.isDrawerMode && this.shiftCode) ||
                          this.tillShiftService.currentShiftCode ||
                          localStorage.getItem('Shift_Code') ||
                          'DYNAMIC';

    this.refreshNextVoucherNo();

    if (!skipInitialFetch) {
      // Ensure Expense & Supplier categories are loaded
      if (this.categories.length === 0) {
        this.fetchMasterLedgers();
      } else if (this.selectedExpenseCode) {
        const cur = this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
        if (cur) this.selectedExpenseName = cur.Expense_Name;
      }

      // Refresh Bank Accounts & live Cash Drawer / Cash Ledger balance on modal open
      this.accountingService.getBankAccounts().subscribe((res: any) => {
        if (res && res.data && Array.isArray(res.data)) {
          this.bankAccounts = res.data.map(normalizeBankAccount);
          if (this.bankAccounts.length > 0 && !this.selectedBankLedger) {
            const def = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
            this.selectedBankLedger = def.Ledger_Code;
          } else if (this.bankAccounts.length === 0) {
            this.selectedBankLedger = 'LED_BANK_MAIN';
          }
        }
        this.cdr.detectChanges();
      });

      this.fetchMasterLedgers();
    } else if (this.selectedExpenseCode) {
      const cur = this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
      if (cur) this.selectedExpenseName = cur.Expense_Name;
    }

    this.refreshDrawerCashBalance();

    this.showModal = true;
    if (openDropdown) {
      setTimeout(() => {
        if (!this.showModal) return;
        this.isExpenseDropdownOpen = true;
        this.expenseSearchQuery = '';
        const selectedIdx = this.filteredExpenseCategories.findIndex((c: any) => c.Expense_Code === this.selectedExpenseCode);
        this.highlightedExpenseIndex = selectedIdx >= 0 ? selectedIdx : 0;
        this.cdr.detectChanges();
        setTimeout(() => {
          const el = document.getElementById('expenseSearchInput');
          if (el) {
            el.focus();
          }
          this.scrollHighlightedItem('expenseOptionsList');
        }, 30);
        if (this.isDrawerMode) {
          // Ensure autofocus persists cleanly once the 250ms left-to-right slide-in finishes
          setTimeout(() => {
            if (!this.showModal || !this.isExpenseDropdownOpen) return;
            const el = document.getElementById('expenseSearchInput');
            if (el && document.activeElement !== el) {
              el.focus();
            }
          }, 280);
        }
      }, 60);
    }
  }

  closeModal(): void {
    this.isExpenseDropdownOpen = false;
    this.expenseSearchQuery = '';
    this.referenceNo = '';
    this.showModal = false;
    if (this.isDrawerMode && this.vouchers.length === 0) {
      this.fetchVouchers();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.isExpenseDropdownOpen && !target.closest('.custom-searchable-dropdown')) {
      this.isExpenseDropdownOpen = false;
      this.cdr.detectChanges();
    }
  }

  toggleExpenseDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.isExpenseDropdownOpen = !this.isExpenseDropdownOpen;
    if (this.isExpenseDropdownOpen) {
      this.expenseSearchQuery = '';
      const selectedIdx = this.filteredExpenseCategories.findIndex((c: any) => c.Expense_Code === this.selectedExpenseCode);
      this.highlightedExpenseIndex = selectedIdx >= 0 ? selectedIdx : 0;
      setTimeout(() => {
        const el = document.getElementById('expenseSearchInput');
        if (el) {
          el.focus();
        }
        this.scrollHighlightedItem('expenseOptionsList');
      }, 50);
    }
    this.cdr.detectChanges();
  }

  closeExpenseDropdown(): void {
    this.isExpenseDropdownOpen = false;
    this.cdr.detectChanges();
  }

  selectExpenseCategory(cat: any, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.selectedExpenseCode = cat.Expense_Code;
    this.selectedExpenseName = cat.Expense_Name;
    this.isExpenseDropdownOpen = false;
    this.expenseSearchQuery = '';
    this.onExpenseCategoryChange();
    this.cdr.detectChanges();
    this.focusElementById('paymentAmountInput', true);
  }

  onExpenseKeyDown(event: KeyboardEvent): void {
    if (!this.isExpenseDropdownOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        this.toggleExpenseDropdown(event);
      }
      return;
    }

    const items = this.filteredExpenseCategories;
    if (items.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      this.highlightedExpenseIndex = (this.highlightedExpenseIndex + 1) % items.length;
      this.scrollHighlightedItem('expenseOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      this.highlightedExpenseIndex = (this.highlightedExpenseIndex - 1 + items.length) % items.length;
      this.scrollHighlightedItem('expenseOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      const idx = Math.min(Math.max(this.highlightedExpenseIndex, 0), items.length - 1);
      if (items[idx]) {
        this.selectExpenseCategory(items[idx]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeExpenseDropdown();
    }
  }

  onAmountEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const amt = Number(this.voucherAmount || 0);
    if (amt > 0) {
      this.focusPaymentModeButton(this.paymentMode);
    } else {
      this.focusElementById('paymentAmountInput');
    }
  }

  onPaymentModeKeyDown(event: KeyboardEvent): void {
    const modes: Array<'CASH' | 'UPI' | 'BANK'> = ['CASH', 'UPI', 'BANK'];
    const curIdx = Math.max(0, modes.indexOf(this.paymentMode));

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      const nextMode = modes[(curIdx + 1) % modes.length];
      this.onPaymentModeChange(nextMode);
      this.cdr.detectChanges();
      this.focusPaymentModeButton(nextMode);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      const prevMode = modes[(curIdx - 1 + modes.length) % modes.length];
      this.onPaymentModeChange(prevMode);
      this.cdr.detectChanges();
      this.focusPaymentModeButton(prevMode);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (this.paymentMode !== 'CASH') {
        this.focusElementById('paymentBankSelect');
      } else {
        this.focusElementById('paymentSaveBtn');
      }
    }
  }

  onBankSelectEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.focusElementById('paymentSaveBtn');
  }

  private focusPaymentModeButton(mode: 'CASH' | 'UPI' | 'BANK'): void {
    this.focusElementById(`payMode${mode}`);
  }

  private focusElementById(id: string, selectText: boolean = false): void {
    setTimeout(() => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLElement | null;
      if (el) {
        el.focus();
        if (selectText && el instanceof HTMLInputElement && el.value) {
          el.select();
        }
      }
    }, 20);
  }

  private scrollHighlightedItem(containerId: string): void {
    setTimeout(() => {
      const container = document.getElementById(containerId);
      const active = container?.querySelector('.dropdown-option-item.highlighted') as HTMLElement;
      if (container && active) {
        const cTop = container.scrollTop;
        const cHeight = container.clientHeight;
        const aTop = active.offsetTop - container.offsetTop;
        const aHeight = active.offsetHeight;
        if (aTop < cTop) {
          container.scrollTop = aTop;
        } else if (aTop + aHeight > cTop + cHeight) {
          container.scrollTop = aTop + aHeight - cHeight;
        }
      }
    }, 10);
  }

  refreshNextVoucherNo(): void {
    if (!this.modalBranchCode) return;
    this.accountingService.getNextVoucherNo('PAYMENT', this.voucherDate, this.modalBranchCode).subscribe(res => {
      if (res && res.status && res.data && res.data.nextVoucherNo) {
        this.nextVoucherNo = res.data.nextVoucherNo;
      } else {
        this.nextVoucherNo = 'PV/1/BI/26-27';
      }
      this.cdr.detectChanges();
    });
  }

  getSelectedExpenseObj(): any {
    return this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
  }

  clearForm(): void {
    this.openAddModal(false, false, true);
  }

  getExpenseInitial(name?: string): string {
    const clean = String(name || '').trim();
    return clean ? clean.charAt(0).toUpperCase() : '?';
  }

  isSelectedExpenseSupplier(): boolean {
    return false;
  }

  getSelectedExpenseDisplay(): string {
    if (!this.selectedExpenseCode) {
      return 'Select Expense Category';
    }
    const found = this.getSelectedExpenseObj();
    return found ? found.Expense_Name : (this.selectedExpenseName || this.selectedExpenseCode);
  }

  getSelectedExpenseType(): string {
    const found = this.getSelectedExpenseObj();
    return found ? (found.Group_Name || 'Direct Expense') : '-';
  }

  getSelectedExpenseLedgerCode(): string {
    const found = this.getSelectedExpenseObj();
    return found ? (found.Ledger_Code || '-') : '-';
  }

  getSelectedExpenseBalance(): number {
    const found = this.getSelectedExpenseObj();
    return found ? (Number(found.Current_Balance) || 0) : 0;
  }

  getProjectedExpenseBalance(): number {
    const curPaise = Math.round(this.getSelectedExpenseBalance() * 100);
    const amtPaise = Math.max(0, Math.round((Number(this.voucherAmount) || 0) * 100));
    return Number(((curPaise + amtPaise) / 100).toFixed(2));
  }

  toggleNoteFields(): void {
    this.showNoteFields = !this.showNoteFields;
  }

  toggleAccountingEntry(): void {
    this.showAccountingEntry = !this.showAccountingEntry;
  }

  getSourceSummaryLabel(): string {
    if (this.paymentMode === 'CASH') return 'Paid from cash drawer';
    if (this.paymentMode === 'UPI') return 'Paid via UPI / QR';
    return 'Paid from bank account';
  }

  getSourceAccountBalance(): number | null {
    if (this.paymentMode === 'CASH') {
      return this.getAvailableCashBalance();
    }
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.selectedBankLedger);
    if (b) return b.Current_Balance || 0;
    if (this.selectedBankLedger === 'LED_BANK_MAIN') return this.bankMainLedgerBalance;
    return null;
  }

  getSourceAccountPreview(): string {
    if (this.paymentMode === 'CASH') {
      return 'Cash-in-Hand (Main Till)';
    }
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.selectedBankLedger);
    return b ? `${b.Bank_Name} (${b.Bank_Code || b.Account_Number})` : 'Main Bank / UPI Settlement';
  }

  get filteredExpenseCategories(): any[] {
    if (!this.expenseSearchQuery || !this.expenseSearchQuery.trim()) {
      return this.categories;
    }
    const q = this.expenseSearchQuery.trim().toLowerCase();
    return this.categories.filter((c: any) =>
      (c.Expense_Name && c.Expense_Name.toLowerCase().includes(q)) ||
      (c.Expense_Code && c.Expense_Code.toLowerCase().includes(q)) ||
      (c.Group_Name && c.Group_Name.toLowerCase().includes(q))
    );
  }

  onExpenseCategoryChange(): void {
    const cat = this.categories.find((c: any) => c.Expense_Code === this.selectedExpenseCode);
    this.selectedExpenseName = cat ? cat.Expense_Name : '';
  }

  onPaymentModeChange(mode: 'CASH' | 'BANK' | 'UPI'): void {
    this.paymentMode = mode;
    if (mode !== 'CASH') {
      if (this.bankAccounts.length > 0) {
        const hasMatch = this.bankAccounts.some(b => b.Ledger_Code === this.selectedBankLedger);
        if (!hasMatch) {
          this.selectedBankLedger = (this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0]).Ledger_Code;
        }
      } else {
        this.selectedBankLedger = 'LED_BANK_MAIN';
      }
    }
  }

  saveVoucher(): void {
    if (!this.selectedExpenseCode) {
      this.toastService.show('error', 'Please select an Expense Category');
      return;
    }
    const roundedAmt = Number((Math.round((Number(this.voucherAmount) || 0) * 100) / 100).toFixed(2));
    if (!roundedAmt || roundedAmt <= 0) {
      this.toastService.show('error', 'Please enter a valid Amount greater than ₹0');
      return;
    }
    if (!this.modalBranchCode) {
      this.toastService.show('error', 'Branch is required');
      return;
    }
    if (this.paymentMode !== 'CASH' && !this.selectedBankLedger) {
      this.toastService.show('error', 'Please select a Paying Bank Account');
      return;
    }

    if (this.paymentMode === 'CASH') {
      const availableCash = this.getAvailableCashBalance();
      if (availableCash !== null && roundedAmt > availableCash + 0.005) {
        this.toastService.show(
          'error',
          `Insufficient Cash in ${this.hasActiveOpenShiftForModal ? 'Drawer' : 'Cash-in-Hand'}! Available: ₹${availableCash.toFixed(2)}`
        );
        return;
      }
    }

    this.saving = true;

    const finalNarration = [
      this.narration?.trim(),
      this.referenceNo?.trim() ? `Ref: ${this.referenceNo.trim()}` : ''
    ].filter(Boolean).join(' | ') || `${this.selectedExpenseName} paid via ${this.paymentMode}`;

    const payload = {
      Voucher_Date: this.voucherDate,
      Branch_Code: this.modalBranchCode,
      Expense_Code: this.selectedExpenseCode,
      Amount: roundedAmt,
      Payment_Mode: this.paymentMode,
      Bank_Ledger_Code: this.paymentMode !== 'CASH' ? this.selectedBankLedger : null,
      Till_Code: this.modalTillCode || 'C00001',
      Shift_Code: this.modalShiftCode || 'SH00001',
      Shift_Id: this.modalShiftId,
      Narration: finalNarration,
      User_Name: this.authService.currentUser?.UserName || 'ADMIN'
    };

    this.accountingService.savePaymentVoucher(payload).subscribe({
      next: (res) => {
        this.saving = false;
        if (res.status) {
          const vNo = res.data?.voucherNo || this.nextVoucherNo;
          this.toastService.show('success', `Expense Entry ${vNo} saved successfully!`);
          // Stay cleanly on Expense Entry page for next rapid entry
          this.voucherAmount = null;
          this.narration = '';
          this.referenceNo = '';
          this.refreshNextVoucherNo();
          if (!this.isDrawerMode || this.vouchers.length > 0) {
            this.fetchVouchers();
          }
          this.fetchMasterLedgers();
          this.refreshDrawerCashBalance();
          if (this.isDrawerMode) {
            this.expenseSaved.emit({
              voucherNo: vNo,
              amount: roundedAmt,
              paymentMode: this.paymentMode,
              branchCode: this.modalBranchCode
            });
          }
        } else {
          this.toastService.show('error', res.message || 'Failed to save expense entry');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', err.message || 'Server error saving expense entry');
        this.cdr.detectChanges();
      }
    });
  }
}
