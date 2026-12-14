import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { BankAccount, BankAccountSaveRequest, LedgerMaster } from '../models/accounting.model';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { ToastService } from '../../../shared/services/toast.service';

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

@Component({
  selector: 'app-bank-accounts',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent],
  templateUrl: './bank-accounts.component.html',
  styleUrls: ['./bank-accounts.component.scss']
})
export class BankAccountsComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private toastService = inject(ToastService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  loading: boolean = false;
  saving: boolean = false;

  bankAccounts: BankAccount[] = [];
  bankLedgers: LedgerMaster[] = [];
  searchQuery: string = '';

  showModal: boolean = false;
  isEditMode: boolean = false;

  currentBank: BankAccountSaveRequest = {
    Bank_Code: '',
    Bank_Name: '',
    Account_Number: '',
    IFSC_Code: '',
    Branch_Name: '',
    Ledger_Code: '',
    Opening_Balance: 0,
    Is_Default: false
  };

  ngOnInit(): void {
    this.fetchBankLedgers();
    this.fetchBankAccounts();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  fetchBankLedgers(): void {
    const branch = this.accountingService.getStoredBranchCode();
    this.accountingService.getLedgers(branch, 'AG_BANK').pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.bankLedgers = res.data.map((l: any) => ({
            Ledger_Id: Number(l.Ledger_Id ?? l.ledger_Id ?? l.ledger_id ?? 0),
            Ledger_Code: String(l.Ledger_Code ?? l.ledger_Code ?? l.ledger_code ?? '').trim(),
            Ledger_Name: String(l.Ledger_Name ?? l.ledger_Name ?? l.ledger_name ?? '').trim(),
            Group_Code: String(l.Group_Code ?? l.group_Code ?? l.group_code ?? '').trim(),
            Group_Name: String(l.Group_Name ?? l.group_Name ?? l.group_name ?? '').trim(),
            Primary_Nature: String(l.Primary_Nature ?? l.primary_Nature ?? l.primary_nature ?? 'ASSET').trim().toUpperCase(),
            Branch_Code: l.Branch_Code ?? l.branch_Code ?? l.branch_code ?? null,
            Opening_Balance: Number(l.Opening_Balance ?? l.opening_Balance ?? l.opening_balance ?? 0),
            Opening_Type: (l.Opening_Type ?? l.opening_Type ?? l.opening_type ?? 'DR').toString().trim().toUpperCase() as 'DR' | 'CR',
            Current_Balance: Number(l.Current_Balance ?? l.current_Balance ?? l.current_balance ?? 0),
            Current_Type: (l.Current_Type ?? l.current_Type ?? l.current_type ?? 'DR').toString().trim().toUpperCase() as 'DR' | 'CR',
            Is_System: Boolean(l.Is_System ?? l.is_System ?? l.is_system ?? false),
            Linked_Entity_Type: l.Linked_Entity_Type ?? l.linked_Entity_Type ?? l.linked_entity_type ?? null,
            Linked_Entity_Code: l.Linked_Entity_Code ?? l.linked_Entity_Code ?? l.linked_entity_code ?? null,
            Credit_Limit: Number(l.Credit_Limit ?? l.credit_Limit ?? l.credit_limit ?? 0),
            Is_Active: String(l.Is_Active ?? l.is_Active ?? l.is_active ?? 'A')
          }));
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.cdr.detectChanges();
      }
    });
  }

  fetchBankAccounts(): void {
    this.loading = true;
    this.cdr.detectChanges();
    const branch = this.accountingService.getStoredBranchCode();

    this.accountingService.getBankAccounts(branch).pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.bankAccounts = res.data.map((b: any) => ({
            Bank_Id: Number(getVal(b, 'Bank_Id', 'bankId', 'bank_id') ?? 0),
            Bank_Code: String(getVal(b, 'Bank_Code', 'bankCode', 'bank_code') ?? '').trim(),
            Bank_Name: String(getVal(b, 'Bank_Name', 'bankName', 'bank_name') ?? '').trim(),
            Account_Number: String(getVal(b, 'Account_Number', 'accountNumber', 'account_number') ?? '').trim(),
            IFSC_Code: getVal(b, 'IFSC_Code', 'ifscCode', 'ifsc_code'),
            Branch_Name: getVal(b, 'Branch_Name', 'branchName', 'branch_name'),
            Ledger_Code: String(getVal(b, 'Ledger_Code', 'ledgerCode', 'ledger_code') ?? '').trim(),
            Ledger_Name: getVal(b, 'Ledger_Name', 'ledgerName', 'ledger_name'),
            Opening_Balance: Number(getVal(b, 'Opening_Balance', 'openingBalance', 'opening_balance') ?? 0),
            Current_Balance: Number(getVal(b, 'Current_Balance', 'currentBalance', 'current_balance') ?? 0),
            Is_Default: Boolean(getVal(b, 'Is_Default', 'isDefault', 'is_default') ?? false),
            Is_Active: String(getVal(b, 'Is_Active', 'isActive', 'is_active') ?? 'A'),
            Branch_Code: getVal(b, 'Branch_Code', 'branchCode', 'branch_code')
          }));
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load bank accounts');
        this.cdr.detectChanges();
      }
    });
  }

  get filteredBankAccounts(): BankAccount[] {
    if (!this.searchQuery.trim()) {
      return this.bankAccounts;
    }
    const q = this.searchQuery.toLowerCase();
    return this.bankAccounts.filter(b =>
      b.Bank_Name.toLowerCase().includes(q) ||
      b.Bank_Code.toLowerCase().includes(q) ||
      b.Account_Number.toLowerCase().includes(q) ||
      (b.IFSC_Code && b.IFSC_Code.toLowerCase().includes(q))
    );
  }

  computeNextBankCode(): string {
    const prefix = 'BNK';
    let maxNum = 0;

    for (const b of this.bankAccounts) {
      const code = (b.Bank_Code || '').trim().toUpperCase();
      if (!code) continue;

      const match = code.match(/^(?:BNK|BANK)[_-]?(\d+)$/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (!isNaN(val) && val > maxNum) {
          maxNum = val;
        }
      } else {
        const numMatch = code.match(/(\d+)$/);
        if (numMatch) {
          const val = parseInt(numMatch[1], 10);
          if (!isNaN(val) && val > maxNum) {
            maxNum = val;
          }
        }
      }
    }

    const nextNum = Math.max(maxNum, this.bankAccounts.length) + 1;
    return `${prefix}${String(nextNum).padStart(2, '0')}`;
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.currentBank = {
      Bank_Code: this.computeNextBankCode(),
      Bank_Name: '',
      Account_Number: '',
      IFSC_Code: '',
      Branch_Name: '',
      Ledger_Code: this.bankLedgers.length > 0 ? this.bankLedgers[0].Ledger_Code : 'LED_BANK_MAIN',
      Opening_Balance: 0,
      Is_Default: this.bankAccounts.length === 0,
      Branch_Code: this.accountingService.getStoredBranchCode()
    };
    this.showModal = true;
  }

  openEditModal(bank: BankAccount): void {
    this.isEditMode = true;
    this.currentBank = {
      Bank_Code: bank.Bank_Code,
      Bank_Name: bank.Bank_Name,
      Account_Number: bank.Account_Number,
      IFSC_Code: bank.IFSC_Code || '',
      Branch_Name: bank.Branch_Name || '',
      Ledger_Code: bank.Ledger_Code,
      Opening_Balance: Number(bank.Opening_Balance) || 0,
      Is_Default: Boolean(bank.Is_Default),
      Branch_Code: bank.Branch_Code || this.accountingService.getStoredBranchCode()
    };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  saveBankAccount(): void {
    if (!this.currentBank.Bank_Code?.trim()) {
      this.toastService.show('error', 'Bank Code is required');
      return;
    }
    if (!this.currentBank.Bank_Name?.trim()) {
      this.toastService.show('error', 'Bank Name is required');
      return;
    }
    if (!this.currentBank.Account_Number?.trim()) {
      this.toastService.show('error', 'Account Number is required');
      return;
    }
    if (!this.currentBank.Ledger_Code?.trim()) {
      this.toastService.show('error', 'Please select a linked Accounting Ledger');
      return;
    }

    this.saving = true;
    this.accountingService.saveBankAccount(this.currentBank).subscribe({
      next: (res) => {
        this.saving = false;
        if (res.status) {
          this.toastService.show('success', res.message || 'Bank account saved successfully');
          this.closeModal();
          this.fetchBankAccounts();
        } else {
          this.toastService.show('error', res.message || 'Failed to save bank account');
        }
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', err.message || 'Server error saving bank account');
      }
    });
  }
}
