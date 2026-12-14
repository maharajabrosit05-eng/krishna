import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { BankAccount, DayBookRow, ContraVoucherSaveRequest } from '../models/accounting.model';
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

export interface ContraVoucherRow {
  sno?: number;
  Journal_Id?: number;
  Voucher_No: string;
  Voucher_Date: string;
  Branch_Code?: string;
  Till_Code?: string;
  Shift_Code?: string;
  Contra_Type: string;
  From_Account: string;
  To_Account: string;
  Amount: number;
  Reference_No?: string;
  Narration?: string;
  Created_By?: string;
  Created_On?: string;
}

@Component({
  selector: 'app-contra-voucher',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './contra-voucher.component.html',
  styleUrls: ['./contra-voucher.component.scss']
})
export class ContraVoucherComponent implements OnInit, OnDestroy {
  private accountingService = inject(AccountingService);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  private tillShiftService = inject(TillShiftService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  loading: boolean = false;
  saving: boolean = false;
  showModal: boolean = false;

  vouchers: ContraVoucherRow[] = [];
  bankAccounts: BankAccount[] = [];

  // Custom Searchable Dropdown state for From and To Bank selectors
  isFromBankDropdownOpen: boolean = false;
  fromBankSearchQuery: string = '';
  highlightedFromBankIndex: number = 0;

  isToBankDropdownOpen: boolean = false;
  toBankSearchQuery: string = '';
  highlightedToBankIndex: number = 0;

  fromDate: string = this.getTodayDate();
  toDate: string = this.getTodayDate();
  searchQuery: string = '';

  activeBranchCode: string = '';
  activeBranchName: string = '';
  activeTillCode: string = 'C00001';
  activeShiftCode: string = 'SH00001';
  activeShiftId: number | null = null;

  newVoucher: {
    Voucher_Date: string;
    Next_Voucher_No: string;
    Contra_Type: 'CASH_TO_BANK' | 'BANK_TO_CASH' | 'BANK_TO_BANK';
    From_Ledger_Code: string;
    To_Ledger_Code: string;
    Amount: number | null;
    Reference_No: string;
    Narration: string;
  } = {
    Voucher_Date: this.getTodayDate(),
    Next_Voucher_No: 'CV-AUTO',
    Contra_Type: 'CASH_TO_BANK',
    From_Ledger_Code: 'LED_CASH_MAIN',
    To_Ledger_Code: '',
    Amount: null,
    Reference_No: '',
    Narration: ''
  };

  ngOnInit(): void {
    this.resolveActiveBranchAndShift();
    this.fetchBankAccounts();
    this.fetchVouchers();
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
    this.activeBranchCode = currentUser?.BranchCode || this.accountingService.getStoredBranchCode() || 'BR0001';
    this.activeBranchName = currentUser?.BranchName || 'Main Branch';

    this.activeShiftCode = localStorage.getItem('active_shift_code') || 'SH00001';
    this.activeTillCode  = localStorage.getItem('active_till_code')  || 'C00001';
    const sId = localStorage.getItem('active_shift_id');
    if (sId && !isNaN(Number(sId))) this.activeShiftId = Number(sId);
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
          if (this.bankAccounts.length > 0 && !this.newVoucher.To_Ledger_Code && this.newVoucher.Contra_Type === 'CASH_TO_BANK') {
            this.newVoucher.To_Ledger_Code = this.bankAccounts[0].Ledger_Code;
          }
        }
        this.cdr.detectChanges();
      }
    });
  }

  fetchVouchers(): void {
    this.loading = true;
    this.cdr.detectChanges();

    this.accountingService.getDayBook(this.fromDate, this.toDate, 'ALL', 'CONTRA').pipe(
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
          
          const groupedMap = new Map<number, { toAcc: string; fromAcc: string; row: DayBookRow }>();
          for (const r of rawRows) {
            if (!groupedMap.has(r.Journal_Id)) {
              groupedMap.set(r.Journal_Id, {
                toAcc: r.Debit_Amount > 0 ? (r.Ledger_Name || r.Ledger_Code) : '',
                fromAcc: r.Credit_Amount > 0 ? (r.Ledger_Name || r.Ledger_Code) : '',
                row: r
              });
            } else {
              const item = groupedMap.get(r.Journal_Id)!;
              if (r.Debit_Amount > 0 && !item.toAcc) item.toAcc = r.Ledger_Name || r.Ledger_Code;
              if (r.Credit_Amount > 0 && !item.fromAcc) item.fromAcc = r.Ledger_Name || r.Ledger_Code;
            }
          }

          this.vouchers = Array.from(groupedMap.values()).map((item, idx) => ({
            sno: idx + 1,
            Journal_Id: item.row.Journal_Id,
            Voucher_No: item.row.Voucher_No,
            Voucher_Date: item.row.Voucher_Date,
            Branch_Code: item.row.Branch_Code || '',
            Till_Code: item.row.Till_Code || '',
            Shift_Code: item.row.Shift_Code || '',
            Contra_Type: item.row.Reference_Type || 'CONTRA_TRANSFER',
            From_Account: item.fromAcc || 'Cash / Bank',
            To_Account: item.toAcc || 'Cash / Bank',
            Amount: item.row.Total_Debit || item.row.Total_Credit || 0,
            Reference_No: item.row.Reference_No || '',
            Narration: item.row.Narration || '',
            Created_By: item.row.Created_By || '',
            Created_On: item.row.Created_On || ''
          }));
        } else {
          this.vouchers = [];
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load contra vouchers');
        this.cdr.detectChanges();
      }
    });
  }

  get filteredVouchers(): ContraVoucherRow[] {
    if (!this.searchQuery.trim()) return this.vouchers;
    const q = this.searchQuery.toLowerCase();
    return this.vouchers.filter(v =>
      v.Voucher_No.toLowerCase().includes(q) ||
      v.From_Account.toLowerCase().includes(q) ||
      v.To_Account.toLowerCase().includes(q) ||
      (v.Reference_No && v.Reference_No.toLowerCase().includes(q)) ||
      (v.Narration && v.Narration.toLowerCase().includes(q))
    );
  }

  get totalContraAmount(): number {
    return this.filteredVouchers.reduce((sum, v) => sum + (v.Amount || 0), 0);
  }

  openAddModal(): void {
    this.isFromBankDropdownOpen = false;
    this.fromBankSearchQuery = '';
    this.isToBankDropdownOpen = false;
    this.toBankSearchQuery = '';
    this.newVoucher = {
      Voucher_Date: this.getTodayDate(),
      Next_Voucher_No: 'Generating...',
      Contra_Type: 'CASH_TO_BANK',
      From_Ledger_Code: 'LED_CASH_MAIN',
      To_Ledger_Code: this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : '',
      Amount: null,
      Reference_No: '',
      Narration: ''
    };

    this.showModal = true;
    this.fetchNextVoucherNo();
  }

  fetchNextVoucherNo(): void {
    this.accountingService.getNextVoucherNo('CONTRA', this.newVoucher.Voucher_Date, this.activeBranchCode).pipe(
      timeout(4000),
      catchError(() => of({ status: false, data: { nextVoucherNo: 'CV/1/BI/26-27' } }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && res.data && res.data.nextVoucherNo) {
          this.newVoucher.Next_Voucher_No = res.data.nextVoucherNo;
        } else {
          this.newVoucher.Next_Voucher_No = 'CV/1/BI/26-27';
        }
        this.cdr.detectChanges();
      }
    });
  }

  closeModal(): void {
    this.isFromBankDropdownOpen = false;
    this.fromBankSearchQuery = '';
    this.isToBankDropdownOpen = false;
    this.toBankSearchQuery = '';
    this.showModal = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.isFromBankDropdownOpen && !target.closest('.from-bank-dropdown')) {
      this.isFromBankDropdownOpen = false;
    }
    if (this.isToBankDropdownOpen && !target.closest('.to-bank-dropdown')) {
      this.isToBankDropdownOpen = false;
    }
    this.cdr.detectChanges();
  }

  toggleFromBankDropdown(event?: Event): void {
    if (event) event.stopPropagation();
    this.isToBankDropdownOpen = false;
    this.isFromBankDropdownOpen = !this.isFromBankDropdownOpen;
    if (this.isFromBankDropdownOpen) {
      this.fromBankSearchQuery = '';
      const selectedIdx = this.filteredFromBanks.findIndex(b => b.Ledger_Code === this.newVoucher.From_Ledger_Code);
      this.highlightedFromBankIndex = selectedIdx >= 0 ? selectedIdx : 0;
      setTimeout(() => {
        const el = document.getElementById('fromBankSearchInput');
        if (el) el.focus();
        this.scrollHighlightedItem('fromBankOptionsList');
      }, 50);
    }
    this.cdr.detectChanges();
  }

  closeFromBankDropdown(): void {
    this.isFromBankDropdownOpen = false;
    this.cdr.detectChanges();
  }

  selectFromBank(b: BankAccount, event?: Event): void {
    if (event) event.stopPropagation();
    this.newVoucher.From_Ledger_Code = b.Ledger_Code;
    this.isFromBankDropdownOpen = false;
    this.fromBankSearchQuery = '';
    this.cdr.detectChanges();
  }

  onFromBankKeyDown(event: KeyboardEvent): void {
    if (!this.isFromBankDropdownOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        event.preventDefault();
        this.toggleFromBankDropdown(event);
      }
      return;
    }

    const items = this.filteredFromBanks;
    if (items.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.highlightedFromBankIndex = (this.highlightedFromBankIndex + 1) % items.length;
      this.scrollHighlightedItem('fromBankOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlightedFromBankIndex = (this.highlightedFromBankIndex - 1 + items.length) % items.length;
      this.scrollHighlightedItem('fromBankOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (items[this.highlightedFromBankIndex]) {
        this.selectFromBank(items[this.highlightedFromBankIndex]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeFromBankDropdown();
    }
  }

  get filteredFromBanks(): BankAccount[] {
    if (!this.fromBankSearchQuery || !this.fromBankSearchQuery.trim()) {
      return this.bankAccounts;
    }
    const q = this.fromBankSearchQuery.trim().toLowerCase();
    return this.bankAccounts.filter(b =>
      (b.Bank_Name && b.Bank_Name.toLowerCase().includes(q)) ||
      (b.Account_Number && b.Account_Number.toLowerCase().includes(q)) ||
      (b.Branch_Name && b.Branch_Name.toLowerCase().includes(q))
    );
  }

  getSelectedFromBankDisplay(): string {
    if (!this.newVoucher.From_Ledger_Code) return '-- Select Source Bank Account --';
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.From_Ledger_Code);
    return b ? `${b.Bank_Name} (A/c: ${b.Account_Number})` : this.newVoucher.From_Ledger_Code;
  }

  toggleToBankDropdown(event?: Event): void {
    if (event) event.stopPropagation();
    this.isFromBankDropdownOpen = false;
    this.isToBankDropdownOpen = !this.isToBankDropdownOpen;
    if (this.isToBankDropdownOpen) {
      this.toBankSearchQuery = '';
      const selectedIdx = this.filteredToBanks.findIndex(b => b.Ledger_Code === this.newVoucher.To_Ledger_Code);
      this.highlightedToBankIndex = selectedIdx >= 0 ? selectedIdx : 0;
      setTimeout(() => {
        const el = document.getElementById('toBankSearchInput');
        if (el) el.focus();
        this.scrollHighlightedItem('toBankOptionsList');
      }, 50);
    }
    this.cdr.detectChanges();
  }

  closeToBankDropdown(): void {
    this.isToBankDropdownOpen = false;
    this.cdr.detectChanges();
  }

  selectToBank(b: BankAccount, event?: Event): void {
    if (event) event.stopPropagation();
    this.newVoucher.To_Ledger_Code = b.Ledger_Code;
    this.isToBankDropdownOpen = false;
    this.toBankSearchQuery = '';
    this.cdr.detectChanges();
  }

  onToBankKeyDown(event: KeyboardEvent): void {
    if (!this.isToBankDropdownOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        event.preventDefault();
        this.toggleToBankDropdown(event);
      }
      return;
    }

    const items = this.filteredToBanks;
    if (items.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.highlightedToBankIndex = (this.highlightedToBankIndex + 1) % items.length;
      this.scrollHighlightedItem('toBankOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlightedToBankIndex = (this.highlightedToBankIndex - 1 + items.length) % items.length;
      this.scrollHighlightedItem('toBankOptionsList');
      this.cdr.detectChanges();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (items[this.highlightedToBankIndex]) {
        this.selectToBank(items[this.highlightedToBankIndex]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeToBankDropdown();
    }
  }

  get filteredToBanks(): BankAccount[] {
    if (!this.toBankSearchQuery || !this.toBankSearchQuery.trim()) {
      return this.bankAccounts;
    }
    const q = this.toBankSearchQuery.trim().toLowerCase();
    return this.bankAccounts.filter(b =>
      (b.Bank_Name && b.Bank_Name.toLowerCase().includes(q)) ||
      (b.Account_Number && b.Account_Number.toLowerCase().includes(q)) ||
      (b.Branch_Name && b.Branch_Name.toLowerCase().includes(q))
    );
  }

  getSelectedToBankDisplay(): string {
    if (!this.newVoucher.To_Ledger_Code) return '-- Select Destination Bank Account --';
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.To_Ledger_Code);
    return b ? `${b.Bank_Name} (A/c: ${b.Account_Number})` : this.newVoucher.To_Ledger_Code;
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

  setContraType(type: 'CASH_TO_BANK' | 'BANK_TO_CASH' | 'BANK_TO_BANK'): void {
    this.newVoucher.Contra_Type = type;
    if (type === 'CASH_TO_BANK') {
      this.newVoucher.From_Ledger_Code = 'LED_CASH_MAIN';
      this.newVoucher.To_Ledger_Code = this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : '';
    } else if (type === 'BANK_TO_CASH') {
      this.newVoucher.From_Ledger_Code = this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : '';
      this.newVoucher.To_Ledger_Code = 'LED_CASH_MAIN';
    } else {
      this.newVoucher.From_Ledger_Code = this.bankAccounts.length > 0 ? this.bankAccounts[0].Ledger_Code : '';
      this.newVoucher.To_Ledger_Code = this.bankAccounts.length > 1 ? this.bankAccounts[1].Ledger_Code : '';
    }
  }

  getAccountDisplayName(code: string): string {
    if (code === 'LED_CASH_MAIN') return 'Cash-in-Hand (Main Till)';
    const b = this.bankAccounts.find(x => x.Ledger_Code === code);
    return b ? `${b.Bank_Name} (${b.Account_Number})` : (code || 'Select Account');
  }

  getDebitLedgerPreview(): string {
    if (this.newVoucher.To_Ledger_Code === 'LED_CASH_MAIN') return 'Cash-in-Hand (Main Till)';
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.To_Ledger_Code);
    return b ? `${b.Bank_Name} (${b.Bank_Code || b.Account_Number})` : (this.newVoucher.To_Ledger_Code || 'Destination Account');
  }

  getCreditLedgerPreview(): string {
    if (this.newVoucher.From_Ledger_Code === 'LED_CASH_MAIN') return 'Cash-in-Hand (Main Till)';
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.From_Ledger_Code);
    return b ? `${b.Bank_Name} (${b.Bank_Code || b.Account_Number})` : (this.newVoucher.From_Ledger_Code || 'Source Account');
  }

  getFromAccountBalance(): number | null {
    if (this.newVoucher.From_Ledger_Code === 'LED_CASH_MAIN') return null;
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.From_Ledger_Code);
    return b ? (b.Current_Balance || 0) : null;
  }

  getToAccountBalance(): number | null {
    if (this.newVoucher.To_Ledger_Code === 'LED_CASH_MAIN') return null;
    const b = this.bankAccounts.find(x => x.Ledger_Code === this.newVoucher.To_Ledger_Code);
    return b ? (b.Current_Balance || 0) : null;
  }

  saveContraVoucher(): void {
    const amt = Number(this.newVoucher.Amount);
    if (!amt || amt <= 0) {
      this.toastService.show('error', 'Please enter a valid transfer amount greater than ₹0');
      return;
    }

    if (!this.newVoucher.From_Ledger_Code) {
      this.toastService.show('error', 'Please select source (From) account');
      return;
    }

    if (!this.newVoucher.To_Ledger_Code) {
      this.toastService.show('error', 'Please select destination (To) account');
      return;
    }

    if (this.newVoucher.From_Ledger_Code.trim().toLowerCase() === this.newVoucher.To_Ledger_Code.trim().toLowerCase()) {
      this.toastService.show('error', 'Source and Destination accounts cannot be the same!');
      return;
    }

    const payload: ContraVoucherSaveRequest = {
      Voucher_Date: this.newVoucher.Voucher_Date,
      Branch_Code: this.activeBranchCode,
      Contra_Type: this.newVoucher.Contra_Type,
      From_Ledger_Code: this.newVoucher.From_Ledger_Code,
      To_Ledger_Code: this.newVoucher.To_Ledger_Code,
      Amount: amt,
      Narration: this.newVoucher.Narration || `Contra Transfer: ${this.getAccountDisplayName(this.newVoucher.From_Ledger_Code)} to ${this.getAccountDisplayName(this.newVoucher.To_Ledger_Code)}`,
      Reference_No: this.newVoucher.Reference_No || undefined,
      Till_Code: this.activeTillCode,
      Shift_Code: this.activeShiftCode,
      Shift_Id: this.activeShiftId,
      User_Name: this.authService.currentUser?.UserName || 'ADMIN'
    };

    this.saving = true;
    this.accountingService.saveContraVoucher(payload).pipe(
      finalize(() => {
        this.saving = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res.status) {
          this.toastService.show('success', `Contra Voucher ${res.data?.voucherNo || ''} posted successfully!`);
          this.closeModal();
          this.fetchVouchers();
        } else {
          this.toastService.show('error', res.message || 'Failed to save contra voucher');
        }
      },
      error: (err) => {
        this.toastService.show('error', err.message || 'Server error while saving contra voucher');
      }
    });
  }
}
