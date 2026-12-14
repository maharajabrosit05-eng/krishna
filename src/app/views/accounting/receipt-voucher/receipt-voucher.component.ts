import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { BankAccount, CustomerOpenBillRow, DayBookRow, LedgerMaster, ReceiptAllocationItem, ReceiptVoucherSaveRequest } from '../models/accounting.model';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../shared/services/toast.service';
import { TillShiftService } from '../../../core/services/till-shift.service';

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

export interface OpenBillAllocationRow extends CustomerOpenBillRow {
  enterAmount: number;
}

export interface ReceiptVoucherRow {
  sno?: number;
  Journal_Id?: number;
  Voucher_No: string;
  Voucher_Date: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Till_Code?: string;
  Shift_Code?: string;
  Ledger_Code?: string;
  Ledger_Name: string;
  Amount: number;
  Received_To: string;
  Bank_Ledger_Code?: string;
  Bank_Name?: string;
  Reference_No?: string;
  Narration?: string;
  Created_By?: string;
  Created_On?: string;
}

export interface BillItemViewRow {
  Product_Name: string;
  Variant_Name?: string | null;
  Qty: number;
  Rate: number;
  Net_Amount: number;
}

@Component({
  selector: 'app-receipt-voucher',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './receipt-voucher.component.html',
  styleUrls: ['./receipt-voucher.component.scss']
})
export class ReceiptVoucherComponent implements OnInit, OnDestroy {
  private accountingService = inject(AccountingService);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  private tillShiftService = inject(TillShiftService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  private pendingCollectPrefill: {
    ledgerCode: string;
    customerCode: string;
    customerName: string;
    phoneNo: string;
    dueAmount: number;
  } | null = null;

  loading: boolean = false;
  saving: boolean = false;
  showModal: boolean = false;

  vouchers: ReceiptVoucherRow[] = [];
  allLedgers: LedgerMaster[] = [];
  creditLedgers: LedgerMaster[] = [];
  bankAccounts: BankAccount[] = [];

  // Custom searchable dropdown state
  isLedgerDropdownOpen: boolean = false;
  ledgerSearchQuery: string = '';
  highlightedLedgerIndex: number = 0;

  // Bill-by-bill customer dues allocation state
  customerInfoByLedger = new Map<string, { customerCode: string; phoneNo: string; unpaidCount: number; dueAmount: number }>();
  openBills: OpenBillAllocationRow[] = [];
  readonly billPageSize: number = 60;
  currentBillPage: number = 1;
  loadingOpenBills: boolean = false;
  autoAllocateFifo: boolean = true;
  availableAdvanceCredit: number = 0;
  excessAdvanceAmount: number = 0;

  // Per-bill items viewer drawer state
  viewingBill: OpenBillAllocationRow | null = null;
  billItemsCache: Record<number, BillItemViewRow[]> = {};
  loadingBillItems: boolean = false;

  // Simplified modal progressive disclosure toggles
  showNoteFields: boolean = false;
  showAccountingEntry: boolean = false;

  fromDate: string = this.getTodayDate();
  toDate: string = this.getTodayDate();
  searchQuery: string = '';

  activeBranchCode: string = '';
  activeBranchName: string = '';
  activeTillCode: string = 'C00001';
  activeShiftCode: string = 'SH00001';
  activeShiftId: number | null = null;
  activeSessionId: string = '';

  // Form Model
  newVoucher: {
    Voucher_Date: string;
    Next_Voucher_No: string;
    Received_To: 'CASH' | 'UPI' | 'BANK';
    Credit_Ledger_Code: string;
    Bank_Ledger_Code: string;
    Amount: number | null;
    Reference_No: string;
    Narration: string;
  } = {
    Voucher_Date: this.getTodayDate(),
    Next_Voucher_No: 'RV-AUTO',
    Received_To: 'CASH',
    Credit_Ledger_Code: '',
    Bank_Ledger_Code: '',
    Amount: null,
    Reference_No: '',
    Narration: ''
  };

  ngOnInit(): void {
    this.resolveActiveBranchAndShift();
    this.initCollectPrefillFromRoute();
    this.fetchCreditLedgers();
    this.fetchBankAccounts();
    this.fetchVouchers();
    if (!this.pendingCollectPrefill) {
      this.openAddModal(true, true);
    }
  }

  ngOnDestroy(): void {}

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  getTodayDate(): string {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  resolveActiveBranchAndShift(): void {
    const currentUser = this.authService.currentUser;
    this.activeBranchCode = currentUser?.BranchCode || this.accountingService.getStoredBranchCode() || localStorage.getItem('Branch_Code') || 'BR0001';
    this.activeBranchName = currentUser?.BranchName || localStorage.getItem('Branch_Name') || 'Main Branch';

    const localShiftCode = this.tillShiftService.currentShiftCode || localStorage.getItem('active_shift_code') || localStorage.getItem('Shift_Code') || localStorage.getItem('Selected_Shift_Code') || 'SH00001';
    const localTillCode  = this.tillShiftService.currentTillCode  || localStorage.getItem('till_code') || localStorage.getItem('Till_Code') || localStorage.getItem('active_till_code') || localStorage.getItem('Selected_Till_Code') || 'C00001';
    const storedSid = this.tillShiftService.storedShiftId;
    const localShiftId = storedSid > 0 ? String(storedSid) : (localStorage.getItem('active_shift_id') || localStorage.getItem('Selected_Shift_Id'));
    const localSessionId = localStorage.getItem('active_session_id') || '';

    this.activeShiftCode = localShiftCode;
    this.activeTillCode  = localTillCode;
    this.activeSessionId = localSessionId;
    if (localShiftId && !isNaN(Number(localShiftId))) {
      this.activeShiftId = Number(localShiftId);
    }

    // Sync live Shift_Id, Shift_Code & Till_Code silently from active DB shift
    this.tillShiftService.getCurrentShiftSummary(this.activeShiftId || undefined, this.activeBranchCode, this.activeTillCode).pipe(
      timeout(4000),
      catchError(() => of(null))
    ).subscribe((res: any) => {
      const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
      if (row && Number(row.Shift_Id || 0) > 0 && row.Shift_Status !== 'NO_ACTIVE_SHIFT') {
        this.activeShiftId = Number(row.Shift_Id);
        if (row.Shift_Code) this.activeShiftCode = String(row.Shift_Code);
        if (row.Till_Code && row.Till_Code !== 'DEFAULT') this.activeTillCode = String(row.Till_Code);
        if (row.Branch_Code) this.activeBranchCode = String(row.Branch_Code);
      }
    });
  }

  fetchCreditLedgers(autoSelectDefault: boolean = false): void {
    forkJoin({
      ledgers: this.accountingService.getLedgers(this.activeBranchCode).pipe(
        timeout(8000),
        catchError(() => of({ status: false, data: [] }))
      ),
      dues: this.accountingService.getCustomerDues(this.activeBranchCode).pipe(
        timeout(6000),
        catchError(() => of({ status: false, data: [] }))
      )
    }).subscribe({
      next: ({ ledgers: res, dues: duesRes }) => {
        const dueByLedger = new Map<string, number>();
        this.customerInfoByLedger.clear();
        if (duesRes && duesRes.status && Array.isArray(duesRes.data)) {
          for (const d of duesRes.data) {
            const code = String(getVal(d, 'Ledger_Code', 'ledger_Code', 'ledgerCode') ?? '').trim().toUpperCase();
            const dueAmt = Number(getVal(d, 'Total_Due_Amount', 'total_Due_Amount', 'totalDueAmount') ?? 0);
            const cCode = String(getVal(d, 'Customer_Code', 'customer_Code') ?? '').trim();
            const phone = String(getVal(d, 'Phone_No', 'phone_No') ?? '').trim();
            const unpaid = Number(getVal(d, 'Unpaid_Bill_Count', 'unpaid_Bill_Count') ?? 0);
            if (code) {
              dueByLedger.set(code, dueAmt);
              this.customerInfoByLedger.set(code, {
                customerCode: cCode,
                phoneNo: phone,
                unpaidCount: unpaid,
                dueAmount: dueAmt
              });
            }
          }
        }

        if (res && res.status && Array.isArray(res.data)) {
          const normalizedAll: LedgerMaster[] = res.data.map((l: any) => {
            const ledgerCode = String(getVal(l, 'Ledger_Code', 'ledger_Code', 'ledgerCode') ?? '').trim();
            const groupCode = String(getVal(l, 'Group_Code', 'group_Code', 'groupCode') ?? '').trim();
            const primaryNature = String(getVal(l, 'Primary_Nature', 'primary_Nature', 'primaryNature') ?? 'LIABILITY').trim().toUpperCase();
            const openBal = Number(getVal(l, 'Opening_Balance', 'opening_Balance', 'openingBalance') ?? 0);
            let currBal = Number(getVal(l, 'Current_Balance', 'current_Balance', 'currentBalance') ?? 0);
            const openTypeRaw = String(getVal(l, 'Opening_Type', 'opening_Type', 'openingType') ?? 'DR').trim().toUpperCase();
            const currTypeRaw = String(getVal(l, 'Current_Type', 'current_Type', 'currentType') ?? (primaryNature === 'ASSET' ? 'DR' : 'CR')).trim().toUpperCase();

            // Cross-check customer due amount if debtor balance is missing/zero
            const upperCode = ledgerCode.toUpperCase();
            if (groupCode.toUpperCase() === 'AG_DEBTORS' && currBal === 0 && dueByLedger.has(upperCode)) {
              const liveDue = dueByLedger.get(upperCode) || 0;
              if (liveDue > 0) currBal = liveDue;
            }

            return {
              Ledger_Id: Number(getVal(l, 'Ledger_Id', 'ledger_Id', 'ledgerId') ?? 0),
              Ledger_Code: ledgerCode,
              Ledger_Name: String(getVal(l, 'Ledger_Name', 'ledger_Name', 'ledgerName') ?? '').trim(),
              Group_Code: groupCode,
              Group_Name: String(getVal(l, 'Group_Name', 'group_Name', 'groupName') ?? '').trim(),
              Primary_Nature: primaryNature,
              Branch_Code: getVal(l, 'Branch_Code', 'branch_Code', 'branchCode') ?? null,
              Opening_Balance: openBal,
              Opening_Type: (openTypeRaw === 'CR' ? 'CR' : 'DR') as 'DR' | 'CR',
              Current_Balance: currBal,
              Current_Type: (currTypeRaw === 'DR' ? 'DR' : 'CR') as 'DR' | 'CR',
              Is_System: Boolean(getVal(l, 'Is_System', 'is_System', 'isSystem') ?? false),
              Credit_Limit: Number(getVal(l, 'Credit_Limit', 'credit_Limit', 'creditLimit') ?? 0),
              Is_Active: String(getVal(l, 'Is_Active', 'is_Active', 'isActive') ?? 'A')
            };
          });

          this.allLedgers = normalizedAll;

          // Filter ledgers suitable for receipts: Customer advances (Liability), Debtors (Asset), Direct/Indirect Income
          const filtered = normalizedAll.filter((l) => {
            const nature = (l.Primary_Nature || '').toUpperCase();
            const group = (l.Group_Code || '').toUpperCase();
            return nature === 'LIABILITY' || nature === 'INCOME' || group === 'AG_DEBTORS' || group === 'AG_CUST_ADV';
          });

          const list = filtered.length > 0 ? filtered : normalizedAll;
          // Prioritize customers with active pending dues first, then debtors, advances, income
          this.creditLedgers = [...list].sort((a, b) => {
            const aIsDebtor = a.Group_Code.toUpperCase() === 'AG_DEBTORS' || a.Primary_Nature === 'ASSET';
            const bIsDebtor = b.Group_Code.toUpperCase() === 'AG_DEBTORS' || b.Primary_Nature === 'ASSET';
            const aDue = aIsDebtor && a.Current_Balance > 0 ? 1 : 0;
            const bDue = bIsDebtor && b.Current_Balance > 0 ? 1 : 0;
            if (aDue !== bDue) return bDue - aDue;
            if (aDue === 1 && bDue === 1 && b.Current_Balance !== a.Current_Balance) {
              return b.Current_Balance - a.Current_Balance;
            }
            if (aIsDebtor !== bIsDebtor) return aIsDebtor ? -1 : 1;
            return a.Ledger_Name.localeCompare(b.Ledger_Name);
          });

          if (this.pendingCollectPrefill) {
            this.resolveAndApplyCollectPrefill(this.pendingCollectPrefill);
            this.pendingCollectPrefill = null;
            this.focusElementById('receiptAmountInput');
          } else if (autoSelectDefault || !this.newVoucher.Credit_Ledger_Code) {
            if (this.creditLedgers.length > 0) {
              this.newVoucher.Credit_Ledger_Code = this.creditLedgers[0].Ledger_Code;
            }
          }
          if (this.showModal && this.newVoucher.Credit_Ledger_Code) {
            this.loadOpenBillsForSelectedLedger();
          }
        } else if (this.pendingCollectPrefill) {
          this.pendingCollectPrefill = null;
        }
        this.cdr.detectChanges();
      }
    });
  }

  fetchBankAccounts(): void {
    this.accountingService.getBankAccounts(this.activeBranchCode).pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.bankAccounts = res.data.map(normalizeBankAccount).map(b => ({
            ...b,
            Ledger_Code: (!b.Ledger_Code || b.Ledger_Code === 'BANK_ACCOUNTS') ? 'LED_BANK_MAIN' : b.Ledger_Code
          }));
          if (this.bankAccounts.length > 0) {
            const hasMatch = this.bankAccounts.some(b => b.Ledger_Code === this.newVoucher.Bank_Ledger_Code);
            if (!hasMatch) {
              const defBank = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
              this.newVoucher.Bank_Ledger_Code = defBank.Ledger_Code;
            }
          }
        }
        this.cdr.detectChanges();
      }
    });
  }

  fetchVouchers(): void {
    this.loading = true;
    this.cdr.detectChanges();

    this.accountingService.getDayBook(this.fromDate, this.toDate, 'ALL', 'RECEIPT').pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          const rawRows: DayBookRow[] = res.data.map(normalizeDayBookRow);
          
          // Group by Journal_Id to display clean voucher header with party name
          const groupedMap = new Map<number, ReceiptVoucherRow>();
          for (const row of rawRows) {
            if (!groupedMap.has(row.Journal_Id)) {
              groupedMap.set(row.Journal_Id, {
                Journal_Id: row.Journal_Id,
                Voucher_No: row.Voucher_No,
                Voucher_Date: row.Voucher_Date,
                Branch_Code: row.Branch_Code || '',
                Branch_Name: row.Branch_Name || '',
                Till_Code: row.Till_Code || '',
                Shift_Code: row.Shift_Code || '',
                Ledger_Code: row.Ledger_Code,
                Ledger_Name: row.Ledger_Name || 'Receipt Entry',
                Amount: row.Total_Debit || row.Total_Credit || 0,
                Received_To: row.Ledger_Code.includes('CASH') ? 'CASH' : 'BANK',
                Reference_No: row.Reference_No || '',
                Narration: row.Narration || '',
                Created_By: row.Created_By || '',
                Created_On: row.Created_On || ''
              });
            } else {
              // Update credit ledger name if second line
              const existing = groupedMap.get(row.Journal_Id)!;
              if (row.Credit_Amount > 0) {
                existing.Ledger_Name = row.Ledger_Name || existing.Ledger_Name;
                existing.Ledger_Code = row.Ledger_Code;
              }
            }
          }

          this.vouchers = Array.from(groupedMap.values()).map((v, i) => ({
            ...v,
            sno: i + 1
          }));
        } else {
          this.vouchers = [];
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load receipt vouchers');
        this.cdr.detectChanges();
      }
    });
  }

  get filteredVouchers(): ReceiptVoucherRow[] {
    if (!this.searchQuery.trim()) {
      return this.vouchers;
    }
    const q = this.searchQuery.toLowerCase();
    return this.vouchers.filter(v =>
      v.Voucher_No.toLowerCase().includes(q) ||
      v.Ledger_Name.toLowerCase().includes(q) ||
      (v.Reference_No && v.Reference_No.toLowerCase().includes(q)) ||
      (v.Narration && v.Narration.toLowerCase().includes(q)) ||
      v.Received_To.toLowerCase().includes(q)
    );
  }

  get totalReceiptAmount(): number {
    return this.filteredVouchers.reduce((sum, v) => sum + (v.Amount || 0), 0);
  }

  openAddModal(openDropdown: boolean = true, skipInitialFetch: boolean = false): void {
    this.pendingCollectPrefill = null;
    this.isLedgerDropdownOpen = false;
    this.ledgerSearchQuery = '';
    this.showNoteFields = false;
    this.showAccountingEntry = false;
    this.resolveActiveBranchAndShift();
    this.newVoucher = {
      Voucher_Date: this.getTodayDate(),
      Next_Voucher_No: 'Generating...',
      Received_To: 'CASH',
      Credit_Ledger_Code: this.creditLedgers.length > 0 ? this.creditLedgers[0].Ledger_Code : '',
      Bank_Ledger_Code: this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : 'LED_BANK_MAIN',
      Amount: null,
      Reference_No: '',
      Narration: ''
    };

    this.showModal = true;
    this.autoAllocateFifo = true;
    this.excessAdvanceAmount = 0;
    this.fetchNextVoucherNo();
    if (!skipInitialFetch) {
      this.fetchCreditLedgers(!this.newVoucher.Credit_Ledger_Code);
      this.fetchBankAccounts();
    } else if (this.newVoucher.Credit_Ledger_Code) {
      this.loadOpenBillsForSelectedLedger();
    }
    if (openDropdown) {
      setTimeout(() => {
        if (!this.showModal || this.pendingCollectPrefill) return;
        this.isLedgerDropdownOpen = true;
        this.ledgerSearchQuery = '';
        const selectedIdx = this.filteredCreditLedgers.findIndex(l => l.Ledger_Code === this.newVoucher.Credit_Ledger_Code);
        this.highlightedLedgerIndex = selectedIdx >= 0 ? selectedIdx : 0;
        this.cdr.detectChanges();
        setTimeout(() => {
          const el = document.getElementById('ledgerSearchInput');
          if (el) {
            el.focus();
          }
          this.scrollHighlightedItem('ledgerOptionsList');
        }, 30);
      }, 60);
    }
  }

  private initCollectPrefillFromRoute(): void {
    const qp = this.route.snapshot.queryParams;
    const ledgerCode = String(qp['ledgerCode'] || '').trim();
    const customerCode = String(qp['customerCode'] || '').trim();
    const customerName = String(qp['customerName'] || '').trim();
    const phoneNo = String(qp['phoneNo'] || '').trim();
    const rawDue = Number(qp['dueAmount'] ?? qp['amount'] ?? 0);
    const dueAmount = !isNaN(rawDue) && rawDue > 0 ? Math.round(rawDue * 100) / 100 : 0;

    if (!ledgerCode && !customerCode && !customerName && dueAmount <= 0) {
      return;
    }

    this.pendingCollectPrefill = {
      ledgerCode,
      customerCode,
      customerName,
      phoneNo,
      dueAmount
    };

    const resolvedCode = ledgerCode || (customerCode ? `LED_CUST_${customerCode}` : '');
    if (resolvedCode && !this.creditLedgers.some((l) => l.Ledger_Code.toUpperCase() === resolvedCode.toUpperCase())) {
      const placeholderLedger: LedgerMaster = {
        Ledger_Id: 0,
        Ledger_Code: resolvedCode,
        Ledger_Name: customerName || resolvedCode,
        Group_Code: 'AG_DEBTORS',
        Group_Name: 'Sundry Debtors (Accounts Receivable)',
        Primary_Nature: 'ASSET',
        Branch_Code: this.activeBranchCode || null,
        Opening_Balance: 0,
        Opening_Type: 'DR',
        Current_Balance: dueAmount,
        Current_Type: 'DR',
        Is_System: false,
        Credit_Limit: 0,
        Is_Active: 'A'
      };
      this.creditLedgers = [placeholderLedger, ...this.creditLedgers];
      if (!this.allLedgers.some((l) => l.Ledger_Code.toUpperCase() === resolvedCode.toUpperCase())) {
        this.allLedgers = [placeholderLedger, ...this.allLedgers];
      }
    }

    this.isLedgerDropdownOpen = false;
    this.ledgerSearchQuery = '';
    this.showAccountingEntry = false;
    this.newVoucher = {
      Voucher_Date: this.getTodayDate(),
      Next_Voucher_No: 'Generating...',
      Received_To: 'CASH',
      Credit_Ledger_Code: resolvedCode,
      Bank_Ledger_Code: this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : 'LED_BANK_MAIN',
      Amount: null,
      Reference_No: '',
      Narration: ''
    };
    this.showNoteFields = false;
    this.autoAllocateFifo = true;
    this.showModal = true;
    this.fetchNextVoucherNo();
    this.loadOpenBillsForSelectedLedger();
    setTimeout(() => this.focusElementById('receiptAmountInput'), 60);

    // Consume route query params immediately so refresh or later visits start clean
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true
    });
  }

  private resolveAndApplyCollectPrefill(prefill: {
    ledgerCode: string;
    customerCode: string;
    customerName: string;
    phoneNo: string;
    dueAmount: number;
  }): void {
    const pool = [...this.creditLedgers, ...this.allLedgers];
    const targetLedgerCode = prefill.ledgerCode.toUpperCase();
    const targetCustLedgerCode = prefill.customerCode ? `LED_CUST_${prefill.customerCode}`.toUpperCase() : '';
    const targetName = prefill.customerName.trim().toLowerCase();

    let matched: LedgerMaster | undefined;
    if (targetLedgerCode) {
      matched = pool.find((l) => l.Ledger_Code.toUpperCase() === targetLedgerCode);
    }
    if (!matched && targetCustLedgerCode) {
      matched = pool.find((l) => l.Ledger_Code.toUpperCase() === targetCustLedgerCode);
    }
    if (!matched && targetName) {
      const nameMatches = pool.filter((l) => l.Ledger_Name.trim().toLowerCase() === targetName);
      if (nameMatches.length > 0) {
        matched =
          nameMatches.find((l) => prefill.dueAmount > 0 && Math.abs(l.Current_Balance - prefill.dueAmount) < 0.01) ||
          nameMatches.find((l) => l.Current_Balance > 0) ||
          nameMatches[0];
      }
    }

    if (!matched) {
      const fallbackCode = prefill.ledgerCode || (prefill.customerCode ? `LED_CUST_${prefill.customerCode}` : '');
      if (fallbackCode) {
        matched = {
          Ledger_Id: 0,
          Ledger_Code: fallbackCode,
          Ledger_Name: prefill.customerName || fallbackCode,
          Group_Code: 'AG_DEBTORS',
          Group_Name: 'Sundry Debtors (Accounts Receivable)',
          Primary_Nature: 'ASSET',
          Branch_Code: this.activeBranchCode || null,
          Opening_Balance: 0,
          Opening_Type: 'DR',
          Current_Balance: prefill.dueAmount,
          Current_Type: 'DR',
          Is_System: false,
          Credit_Limit: 0,
          Is_Active: 'A'
        };
      }
    }

    if (matched) {
      if (!this.creditLedgers.some((l) => l.Ledger_Code.toUpperCase() === matched!.Ledger_Code.toUpperCase())) {
        this.creditLedgers = [matched, ...this.creditLedgers];
      }
      if (matched.Current_Balance <= 0 && prefill.dueAmount > 0) {
        matched.Current_Balance = prefill.dueAmount;
      }
      this.newVoucher.Credit_Ledger_Code = matched.Ledger_Code;
      this.newVoucher.Amount = null;
    }
  }

  fetchNextVoucherNo(): void {
    this.accountingService.getNextVoucherNo('RECEIPT', this.newVoucher.Voucher_Date, this.activeBranchCode).pipe(
      timeout(4000),
      catchError(() => of({ status: false, data: { nextVoucherNo: 'RV/1/BI/26-27' } }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && res.data && res.data.nextVoucherNo) {
          this.newVoucher.Next_Voucher_No = res.data.nextVoucherNo;
        } else {
          this.newVoucher.Next_Voucher_No = 'RV/1/BI/26-27';
        }
        this.cdr.detectChanges();
      }
    });
  }

  closeModal(): void {
    this.isLedgerDropdownOpen = false;
    this.ledgerSearchQuery = '';
    this.viewingBill = null;
    this.showModal = false;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.viewingBill) {
      this.closeBillItemsView();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.isLedgerDropdownOpen && !target.closest('.custom-searchable-dropdown')) {
      this.isLedgerDropdownOpen = false;
      this.cdr.detectChanges();
    }
  }

  toggleLedgerDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.isLedgerDropdownOpen = !this.isLedgerDropdownOpen;
    if (this.isLedgerDropdownOpen) {
      this.ledgerSearchQuery = '';
      const selectedIdx = this.filteredCreditLedgers.findIndex(l => l.Ledger_Code === this.newVoucher.Credit_Ledger_Code);
      this.highlightedLedgerIndex = selectedIdx >= 0 ? selectedIdx : 0;
      setTimeout(() => {
        const el = document.getElementById('ledgerSearchInput');
        if (el) {
          el.focus();
        }
        this.scrollHighlightedItem('ledgerOptionsList');
      }, 50);
    }
    this.cdr.detectChanges();
  }

  onLedgerKeyDown(event: KeyboardEvent): void {
    if (!this.isLedgerDropdownOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        this.toggleLedgerDropdown(event);
      }
      return;
    }

    const items = this.filteredCreditLedgers;
    if (items.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      this.highlightedLedgerIndex = (this.highlightedLedgerIndex + 1) % items.length;
      this.scrollHighlightedItem('ledgerOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      this.highlightedLedgerIndex = (this.highlightedLedgerIndex - 1 + items.length) % items.length;
      this.scrollHighlightedItem('ledgerOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      const idx = Math.min(Math.max(this.highlightedLedgerIndex, 0), items.length - 1);
      if (items[idx]) {
        this.selectCreditLedger(items[idx]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeLedgerDropdown();
    }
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

  closeLedgerDropdown(): void {
    this.isLedgerDropdownOpen = false;
    this.cdr.detectChanges();
  }

  selectCreditLedger(ledger: LedgerMaster, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.newVoucher.Credit_Ledger_Code = ledger.Ledger_Code;
    this.isLedgerDropdownOpen = false;
    this.ledgerSearchQuery = '';
    this.autoAllocateFifo = true;
    this.excessAdvanceAmount = 0;
    this.loadOpenBillsForSelectedLedger();
    this.cdr.detectChanges();
    this.focusElementById('receiptAmountInput', true);
  }

  onAmountEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const amt = Number(this.newVoucher.Amount || 0);
    if (amt > 0) {
      this.focusPaymentModeButton(this.newVoucher.Received_To);
    } else {
      this.focusElementById('receiptAmountInput');
    }
  }

  onPaymentModeKeyDown(event: KeyboardEvent): void {
    const modes: Array<'CASH' | 'UPI' | 'BANK'> = ['CASH', 'UPI', 'BANK'];
    const curIdx = Math.max(0, modes.indexOf(this.newVoucher.Received_To));

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      const nextMode = modes[(curIdx + 1) % modes.length];
      this.setReceivedMode(nextMode);
      this.cdr.detectChanges();
      this.focusPaymentModeButton(nextMode);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      const prevMode = modes[(curIdx - 1 + modes.length) % modes.length];
      this.setReceivedMode(prevMode);
      this.cdr.detectChanges();
      this.focusPaymentModeButton(prevMode);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (this.newVoucher.Received_To !== 'CASH') {
        this.focusElementById('receiptBankSelect');
      } else {
        this.focusElementById('receiptSaveBtn');
      }
    }
  }

  onBankSelectEnter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.focusElementById('receiptSaveBtn');
  }

  private focusPaymentModeButton(mode: 'CASH' | 'UPI' | 'BANK'): void {
    this.focusElementById(`receiptMode${mode}`);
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

  getSelectedLedgerDisplay(): string {
    if (!this.newVoucher.Credit_Ledger_Code) {
      return '-- Select Customer or Income Account --';
    }
    const found = this.creditLedgers.find(l => l.Ledger_Code === this.newVoucher.Credit_Ledger_Code);
    if (found) {
      const groupOrNature = found.Group_Name || found.Primary_Nature || 'Account';
      return `${found.Ledger_Name} (${groupOrNature})`;
    }
    return this.newVoucher.Credit_Ledger_Code;
  }

  get filteredCreditLedgers(): LedgerMaster[] {
    if (!this.ledgerSearchQuery || !this.ledgerSearchQuery.trim()) {
      return this.creditLedgers;
    }
    const q = this.ledgerSearchQuery.trim().toLowerCase();
    return this.creditLedgers.filter(l =>
      (l.Ledger_Name && l.Ledger_Name.toLowerCase().includes(q)) ||
      (l.Ledger_Code && l.Ledger_Code.toLowerCase().includes(q)) ||
      (l.Group_Name && l.Group_Name.toLowerCase().includes(q)) ||
      (l.Primary_Nature && l.Primary_Nature.toLowerCase().includes(q))
    );
  }

  setReceivedMode(mode: 'CASH' | 'UPI' | 'BANK'): void {
    this.newVoucher.Received_To = mode;
    if (mode !== 'CASH' && this.bankAccounts.length > 0) {
      const hasMatch = this.bankAccounts.some(b => b.Ledger_Code === this.newVoucher.Bank_Ledger_Code);
      if (!this.newVoucher.Bank_Ledger_Code || !hasMatch) {
        const defBank = this.bankAccounts.find(b => b.Is_Default) || this.bankAccounts[0];
        this.newVoucher.Bank_Ledger_Code = defBank.Ledger_Code;
      }
    }
  }

  getSelectedCreditLedger(): LedgerMaster | undefined {
    return this.creditLedgers.find(l => l.Ledger_Code === this.newVoucher.Credit_Ledger_Code);
  }

  getLedgerInitial(name?: string): string {
    const clean = String(name || '').trim();
    return clean ? clean.charAt(0).toUpperCase() : '?';
  }

  isLedgerReceivable(ledger?: LedgerMaster): boolean {
    if (!ledger) return false;
    const g = (ledger.Group_Code || '').toUpperCase();
    const n = (ledger.Primary_Nature || '').toUpperCase();
    return g === 'AG_DEBTORS' || n === 'ASSET';
  }

  isSelectedLedgerReceivable(): boolean {
    return this.isLedgerReceivable(this.getSelectedCreditLedger());
  }

  getLedgerBalanceValue(ledger?: LedgerMaster): number {
    return ledger ? (Number(ledger.Current_Balance) || 0) : 0;
  }

  getSelectedCreditLedgerName(): string {
    const found = this.getSelectedCreditLedger();
    return found ? found.Ledger_Name : (this.newVoucher.Credit_Ledger_Code || 'Select Account');
  }

  getSelectedCreditLedgerBalance(): number {
    return this.getLedgerBalanceValue(this.getSelectedCreditLedger());
  }

  getProjectedCreditLedgerBalance(): number {
    const current = this.getSelectedCreditLedgerBalance();
    const amt = Math.max(0, Number(this.newVoucher.Amount) || 0);
    if (this.isSelectedLedgerReceivable()) {
      return Number((current - amt).toFixed(2));
    }
    return Number((current + amt).toFixed(2));
  }

  clearForm(): void {
    this.currentBillPage = 1;
    this.openAddModal(false, true);
  }

  // ── Exact Integer-Paise Bill Allocation Engine ─────────────────────────────────
  private toPaise(val: any): number {
    return Math.round((Number(val) || 0) * 100);
  }

  private toRupees(paise: number): number {
    return Number((paise / 100).toFixed(2));
  }

  get selectedCustomerPhone(): string {
    const code = (this.newVoucher.Credit_Ledger_Code || '').toUpperCase();
    return this.customerInfoByLedger.get(code)?.phoneNo || this.newVoucher.Reference_No || '';
  }

  loadOpenBillsForSelectedLedger(): void {
    const ledgerCode = (this.newVoucher.Credit_Ledger_Code || '').trim();
    this.viewingBill = null;
    if (!ledgerCode || !this.isSelectedLedgerReceivable()) {
      this.openBills = [];
      this.currentBillPage = 1;
      this.availableAdvanceCredit = 0;
      this.excessAdvanceAmount = 0;
      return;
    }

    this.loadingOpenBills = true;
    this.currentBillPage = 1;
    this.cdr.detectChanges();

    this.accountingService.getCustomerOpenBills(undefined, ledgerCode).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loadingOpenBills = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const rawRows = Array.isArray(res?.data) ? res.data : [];
      let advCredit = 0;
      this.openBills = rawRows.map((r: any) => {
        const rowAdv = Number(getVal(r, 'Available_Advance_Credit') ?? 0);
        if (rowAdv > 0) advCredit = rowAdv;
        return {
          Customer_Code: getVal(r, 'Customer_Code') ?? null,
          Ledger_Code: String(getVal(r, 'Ledger_Code') ?? ledgerCode),
          Allocation_Type: String(getVal(r, 'Allocation_Type') ?? 'BILL'),
          Bill_Id: Number(getVal(r, 'Bill_Id') ?? 0),
          Bill_No: String(getVal(r, 'Bill_No') ?? ''),
          Sales_Journal_Id: Number(getVal(r, 'Sales_Journal_Id') ?? 0),
          Voucher_No: String(getVal(r, 'Voucher_No') ?? ''),
          Bill_Date: String(getVal(r, 'Bill_Date') ?? ''),
          Bill_Total_Amount: Number(getVal(r, 'Bill_Total_Amount') ?? 0),
          Original_Due_Amount: Number(getVal(r, 'Original_Due_Amount') ?? 0),
          Already_Paid_Amount: Number(getVal(r, 'Already_Paid_Amount') ?? 0),
          Balance_Due: Number(getVal(r, 'Balance_Due') ?? 0),
          Bill_Status: String(getVal(r, 'Bill_Status') ?? 'UNPAID'),
          Ledger_Current_Balance: Number(getVal(r, 'Ledger_Current_Balance') ?? 0),
          Available_Advance_Credit: rowAdv,
          enterAmount: 0
        };
      });
      this.availableAdvanceCredit = advCredit;

      if (this.autoAllocateFifo && (Number(this.newVoucher.Amount) || 0) > 0) {
        this.applyFifoAllocation();
      }
      this.cdr.detectChanges();
    });
  }

  onMainAmountChange(): void {
    // FIFO stays always active when user enters/edits the main receipt amount
    this.autoAllocateFifo = true;
    this.applyFifoAllocation();
  }

  applyFifoAllocation(): void {
    let remPaise = Math.max(0, this.toPaise(this.newVoucher.Amount));
    for (const b of this.openBills) {
      const balPaise = Math.max(0, this.toPaise(b.Balance_Due));
      const takePaise = Math.min(remPaise, balPaise);
      b.enterAmount = this.toRupees(takePaise);
      remPaise -= takePaise;
    }
    this.excessAdvanceAmount = remPaise > 0 ? this.toRupees(remPaise) : 0;
  }

  onBillEnterAmountChange(bill: OpenBillAllocationRow): void {
    this.autoAllocateFifo = false;
    let enteredPaise = Math.max(0, this.toPaise(bill.enterAmount));
    const maxPaise = Math.max(0, this.toPaise(bill.Balance_Due));
    if (enteredPaise > maxPaise) {
      enteredPaise = maxPaise;
    }
    bill.enterAmount = this.toRupees(enteredPaise);

    const sumPaise = this.openBills.reduce((s, b) => s + this.toPaise(b.enterAmount), 0);
    this.newVoucher.Amount = sumPaise > 0 ? this.toRupees(sumPaise) : null;
    this.excessAdvanceAmount = 0;
  }

  toggleBillFullPay(bill: OpenBillAllocationRow): void {
    this.autoAllocateFifo = false;
    const curPaise = this.toPaise(bill.enterAmount);
    if (curPaise > 0) {
      bill.enterAmount = 0;
    } else {
      bill.enterAmount = this.toRupees(this.toPaise(bill.Balance_Due));
    }
    const sumPaise = this.openBills.reduce((s, b) => s + this.toPaise(b.enterAmount), 0);
    this.newVoucher.Amount = sumPaise > 0 ? this.toRupees(sumPaise) : null;
    this.excessAdvanceAmount = 0;
  }

  get totalBillsBilledAmt(): number {
    return this.toRupees(this.openBills.reduce((s, b) => s + this.toPaise(b.Original_Due_Amount), 0));
  }

  get totalBillsPaidAmt(): number {
    return this.toRupees(this.openBills.reduce((s, b) => s + this.toPaise(b.Already_Paid_Amount), 0));
  }

  get totalBillsDueAmt(): number {
    return this.toRupees(this.openBills.reduce((s, b) => s + this.toPaise(b.Balance_Due), 0));
  }

  get totalEnteredAmt(): number {
    return this.toRupees(this.openBills.reduce((s, b) => s + this.toPaise(b.enterAmount), 0));
  }

  get totalBillPages(): number {
    return Math.max(1, Math.ceil(this.openBills.length / this.billPageSize));
  }

  get pagedOpenBills(): OpenBillAllocationRow[] {
    const safePage = Math.min(Math.max(1, this.currentBillPage), this.totalBillPages);
    const start = (safePage - 1) * this.billPageSize;
    return this.openBills.slice(start, start + this.billPageSize);
  }

  get billRangeStart(): number {
    if (this.openBills.length === 0) return 0;
    const safePage = Math.min(Math.max(1, this.currentBillPage), this.totalBillPages);
    return (safePage - 1) * this.billPageSize + 1;
  }

  get billRangeEnd(): number {
    const safePage = Math.min(Math.max(1, this.currentBillPage), this.totalBillPages);
    return Math.min(this.openBills.length, safePage * this.billPageSize);
  }

  setBillPage(page: number): void {
    const nextPage = Math.min(Math.max(1, page), this.totalBillPages);
    if (nextPage !== this.currentBillPage) {
      this.currentBillPage = nextPage;
      this.cdr.detectChanges();
    }
  }

  openBillItemsView(bill: OpenBillAllocationRow): void {
    const billId = Number(bill?.Bill_Id || 0);
    if (!billId || bill.Allocation_Type === 'OPENING_BAL') return;

    this.viewingBill = bill;
    if (this.billItemsCache[billId]) {
      this.loadingBillItems = false;
      this.cdr.detectChanges();
      return;
    }

    this.loadingBillItems = true;
    this.cdr.detectChanges();

    this.accountingService.getBillFullDetails(billId).pipe(
      timeout(8000),
      catchError(() => of({ status: false, data: null })),
      finalize(() => {
        this.loadingBillItems = false;
        this.cdr.detectChanges();
      })
    ).subscribe((res: any) => {
      const details = Array.isArray(res?.data?.details) ? res.data.details : [];
      this.billItemsCache[billId] = details.map((d: any) => ({
        Product_Name: String(getVal(d, 'Product_Name', 'product_Name', 'Item_Name') ?? ''),
        Variant_Name: getVal(d, 'Variant_Name', 'variant_Name') ?? null,
        Qty: Number(getVal(d, 'Qty', 'qty') ?? 0),
        Rate: Number(getVal(d, 'Rate', 'rate') ?? 0),
        Net_Amount: Number(getVal(d, 'Net_Amount', 'net_Amount', 'Amount', 'amount') ?? 0),
      }));
      this.cdr.detectChanges();
    });
  }

  closeBillItemsView(): void {
    this.viewingBill = null;
    this.loadingBillItems = false;
  }

  get viewingBillItems(): BillItemViewRow[] {
    const billId = Number(this.viewingBill?.Bill_Id || 0);
    return billId ? (this.billItemsCache[billId] || []) : [];
  }

  get viewingBillItemsTotal(): number {
    return this.toRupees(this.viewingBillItems.reduce((s, it) => s + this.toPaise(it.Net_Amount), 0));
  }

  get allocationSummaryText(): string {
    if (this.openBills.length === 0) return '';
    let closed = 0;
    let partial = 0;
    let remainingOpen = 0;
    let remainingDuePaise = 0;

    for (const b of this.openBills) {
      const dueP = this.toPaise(b.Balance_Due);
      const payP = this.toPaise(b.enterAmount);
      const leftP = Math.max(0, dueP - payP);
      if (leftP === 0) {
        closed++;
      } else {
        remainingDuePaise += leftP;
        if (payP > 0) partial++;
        else remainingOpen++;
      }
    }

    const parts: string[] = [];
    if (closed > 0) parts.push(`Closes ${closed} bill${closed > 1 ? 's' : ''}`);
    if (partial > 0) parts.push(`${partial} partial`);
    if (remainingOpen > 0) parts.push(`${remainingOpen} pending`);
    parts.push(`Balance left: ₹${this.toRupees(remainingDuePaise).toFixed(2)}`);
    return parts.join(' · ');
  }

  toggleNoteFields(): void {
    this.showNoteFields = !this.showNoteFields;
  }

  toggleAccountingEntry(): void {
    this.showAccountingEntry = !this.showAccountingEntry;
  }

  getDestinationSummaryLabel(): string {
    if (this.newVoucher.Received_To === 'CASH') return 'Added to cash drawer';
    if (this.newVoucher.Received_To === 'UPI') return 'Added to UPI / QR';
    return 'Added to bank account';
  }

  getDebitAccountBalance(): number | null {
    if (this.newVoucher.Received_To === 'CASH') {
      const cash = this.allLedgers.find(l => l.Ledger_Code === 'LED_CASH_MAIN');
      return cash ? (cash.Current_Balance || 0) : null;
    }
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.Bank_Ledger_Code);
    return b ? (b.Current_Balance || 0) : null;
  }

  getDebitLedgerPreview(): string {
    if (this.newVoucher.Received_To === 'CASH') {
      return 'Cash-in-Hand (Main Till)';
    }
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.Bank_Ledger_Code);
    return b ? `${b.Bank_Name} (${b.Bank_Code})` : 'Bank / UPI Settlement';
  }

  saveReceiptVoucher(): void {
    const amtPaise = this.toPaise(this.newVoucher.Amount);
    const amt = this.toRupees(amtPaise);
    if (!amt || amtPaise <= 0) {
      this.toastService.show('error', 'Please enter a valid receipt amount greater than ₹0');
      return;
    }

    if (!this.newVoucher.Credit_Ledger_Code) {
      this.toastService.show('error', 'Please select customer or account');
      return;
    }

    if (this.newVoucher.Received_To !== 'CASH' && !this.newVoucher.Bank_Ledger_Code) {
      this.toastService.show('error', 'Please select a receiving Bank Account');
      return;
    }

    let allocations: ReceiptAllocationItem[] | undefined = undefined;
    if (this.isSelectedLedgerReceivable() && this.openBills.length > 0) {
      const built: ReceiptAllocationItem[] = [];
      let sumAllocPaise = 0;

      for (const b of this.openBills) {
        const payPaise = this.toPaise(b.enterAmount);
        if (payPaise > 0) {
          sumAllocPaise += payPaise;
          built.push({
            Allocation_Type: b.Allocation_Type || 'BILL',
            Bill_Id: b.Bill_Id || null,
            Bill_No: b.Bill_No,
            Sales_Journal_Id: b.Sales_Journal_Id || null,
            Sales_Voucher_No: b.Voucher_No,
            Original_Due_Amount: this.toRupees(this.toPaise(b.Original_Due_Amount)),
            Allocated_Amount: this.toRupees(payPaise)
          });
        }
      }

      if (amtPaise > sumAllocPaise) {
        const advPaise = amtPaise - sumAllocPaise;
        sumAllocPaise += advPaise;
        built.push({
          Allocation_Type: 'ADVANCE',
          Bill_Id: null,
          Bill_No: 'ADVANCE',
          Sales_Journal_Id: null,
          Sales_Voucher_No: null,
          Original_Due_Amount: 0,
          Allocated_Amount: this.toRupees(advPaise)
        });
      }

      if (built.length > 0 && sumAllocPaise !== amtPaise) {
        this.toastService.show('error', 'Selected bill amounts must equal total Amount Received.');
        return;
      }

      if (built.length > 0) {
        allocations = built;
      }
    }

    const payload: ReceiptVoucherSaveRequest = {
      Voucher_Date: this.newVoucher.Voucher_Date,
      Branch_Code: this.activeBranchCode,
      Received_To: this.newVoucher.Received_To,
      Bank_Ledger_Code: this.newVoucher.Received_To !== 'CASH' ? this.newVoucher.Bank_Ledger_Code : null,
      Credit_Ledger_Code: this.newVoucher.Credit_Ledger_Code,
      Amount: amt,
      Narration: this.newVoucher.Narration || `Receipt: ${this.getSelectedCreditLedgerName()}`,
      Reference_No: this.newVoucher.Reference_No || undefined,
      Till_Code: this.activeTillCode,
      Shift_Code: this.activeShiftCode,
      Shift_Id: this.activeShiftId,
      User_Name: this.authService.currentUser?.UserName || 'ADMIN',
      Allocations: allocations
    };

    this.saving = true;
    this.accountingService.saveReceiptVoucher(payload).pipe(
      finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res.status) {
          this.toastService.show('success', `Receipt Voucher ${res.data?.voucherNo || ''} posted successfully!`);
          // Stay on Receipt Voucher entry page (do not redirect to Voucher List)
          this.newVoucher.Amount = null;
          this.newVoucher.Reference_No = '';
          this.newVoucher.Narration = '';
          this.excessAdvanceAmount = 0;
          this.viewingBill = null;
          this.billItemsCache = {};
          this.fetchNextVoucherNo();
          this.fetchVouchers();
          this.fetchCreditLedgers(false);
          this.fetchBankAccounts();
        } else {
          this.toastService.show('error', res.message || 'Failed to save receipt voucher');
        }
      },
      error: (err) => {
        this.toastService.show('error', err.message || 'Server error while saving receipt voucher');
      }
    });
  }
}
