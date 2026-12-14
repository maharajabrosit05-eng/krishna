import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ExpenseService } from './expense.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface ExpenseRow {
  sno?: number;
  Id?: string;
  Expense_Code?: string;
  Expense_Name?: string;
  Expense_Type?: string;
  Ledger_Code?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-expense',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './expense.component.html',
  styleUrls: ['./expense.component.scss']
})
export class ExpenseComponent implements OnInit, OnDestroy {
  // ===== STATE SIGNALS SECTION =====
  expenses: ExpenseRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentExpense: ExpenseRow = {};
  expenseToDelete: ExpenseRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Expense_Name', label: 'Expense Name', sortable: true },
    { key: 'Expense_Type', label: 'Category Type', sortable: true, alignment: 'center' },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private expenseService: ExpenseService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchExpenses();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    Promise.resolve().then(() => {
      this.cdr.detectChanges();
    });
  }

  // ===== API CALL SECTION (list / get) =====
  fetchExpenses(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.expenseService.getExpenses()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data.data || [];
          this.expenses = (list || [])
            .sort((a: ExpenseRow, b: ExpenseRow) => (parseInt(b.Id || '0', 10) || 0) - (parseInt(a.Id || '0', 10) || 0))
            .map((e: ExpenseRow, index: number) => ({
              ...e,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: () => {
          this.toastService.error('Expense', 'Failed to load expenses.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveExpense(form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name check (case-insensitive, trimmed)
    const nameExists = this.expenses.some(
      e => e.Expense_Name?.toLowerCase().trim() === this.currentExpense.Expense_Name?.toLowerCase().trim() && 
           e.Expense_Code !== this.currentExpense.Expense_Code
    );
    if (nameExists) {
      this.toastService.error('Expense', 'Expense already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentExpense,
        Updated_By: 'admin',
        Updated_On: now
      };
      // Optimistic update
      const updatedItem = { ...payload };
      this.expenses = this.expenses.map(e => e.Expense_Code === updatedItem.Expense_Code ? updatedItem : e);
      this.safeDetectChanges();

      this.expenseService.updateExpense(payload.Expense_Code!, payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            if (res && res.status === false) {
              this.toastService.show('error', res.message || 'Failed to update Expense.');
              this.fetchExpenses();
              return;
            }
            this.toastService.success('Expense', 'updated');
            this.closeModal();
            this.fetchExpenses(true); // Silent background sync
          },
          error: () => {
            this.toastService.error('Expense');
            this.fetchExpenses(); // Revert
          }
        });
    } else {
      // Generate next expense code based on existing entries
      let nextCodeInt = 1;
      if (this.expenses.length > 0) {
        const ints = this.expenses
          .map(e => {
            const code = e.Expense_Code || '';
            const match = code.match(/\d+/);
            return match ? parseInt(match[0], 10) : 0;
          })
          .filter(val => !isNaN(val));
        if (ints.length > 0) {
          nextCodeInt = Math.max(...ints) + 1;
        }
      }
      const codeStr = 'EX' + String(nextCodeInt).padStart(5, '0');

      const payload = {
        ...this.currentExpense,
        Expense_Code: codeStr,
        Expense_Code_Int: String(nextCodeInt),
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempId = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Id: tempId };
      this.expenses = [optItem, ...this.expenses].map((e: any, index: number) => ({
        ...e,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.expenseService.createExpense(payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            if (res && res.status === false) {
              this.toastService.show('error', res.message || 'Failed to create Expense.');
              this.fetchExpenses();
              return;
            }
            this.toastService.success('Expense', 'created');
            if (form) {
              form.resetForm({ Is_Active: 'A', Expense_Type: 'INDIRECT' });
            }
            this.currentExpense = { Is_Active: 'A', Expense_Type: 'INDIRECT' };
            this.fetchExpenses(true); // Silent background sync
          },
          error: () => {
            this.toastService.error('Expense');
            this.fetchExpenses(); // Revert
          }
        });
    }
  }

  // ===== API CALL SECTION (deactivate - soft delete via PUT, never DELETE) =====
  confirmDelete() {
    if (!this.expenseToDelete?.Expense_Code) return;
    this.deleting = true;

    // Optimistic update
    const targetCode = this.expenseToDelete.Expense_Code;
    this.expenses = this.expenses.filter(e => e.Expense_Code !== targetCode);
    this.safeDetectChanges();

    const deactivationPayload = {
      ...this.expenseToDelete,
      Is_Active: 'D',
      Updated_By: 'admin',
      Updated_On: new Date().toISOString()
    };

    this.expenseService.deactivateExpense(deactivationPayload)
      .pipe(
        finalize(() => {
          this.deleting = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchExpenses(true); // Silent background sync
        },
        error: () => {
          this.toastService.error('Expense Category', 'Failed to deactivate category.');
          this.fetchExpenses(); // Revert
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentExpense = { Is_Active: 'A', Expense_Type: 'INDIRECT' };
    this.showModal = true;
  }

  openEditModal(expense: any) {
    this.isEditMode = true;
    this.currentExpense = { Expense_Type: 'INDIRECT', ...expense };
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentExpense = {};
  }

  openDeleteModal(expense: any) {
    this.expenseToDelete = expense;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.expenseToDelete = null;
  }

  // ===== TOGGLE HELPERS =====
  toggleActiveState(event: any) {
    this.currentExpense.Is_Active = event.target.checked ? 'A' : 'N';   // ✅ FIX - 'Y' → 'A'
  }
}