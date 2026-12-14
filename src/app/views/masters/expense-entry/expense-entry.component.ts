import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ExpenseEntryService } from './expense-entry.service';
import { BranchService } from '../branch/branch.service';
import { ExpenseService } from '../expense/expense.service';
import { CounterService } from '../counter/counter.service';
import { ShiftService } from '../shift/shift.service';
import { AuthService } from '../../../core/auth/auth.service';
import { TillShiftService } from '../../../core/services/till-shift.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface ExpenseEntryRow {
  sno?: number;
  Id?: string;
  Entry_Date?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Expense_Code?: string;
  Expense_Name?: string;
  Category_Name?: string;
  Amount?: string | number;
  Till_Code?: string;
  Counter_Name?: string;
  Shift_Id?: number | string;
  Shift_Code?: string;
  Shift_Name?: string;
  Payment_Mode?: string;
  Remark?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-expense-entry',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './expense-entry.component.html',
  styleUrls: ['./expense-entry.component.scss']
})
export class ExpenseEntryComponent implements OnInit, OnDestroy {
  private entryService = inject(ExpenseEntryService);
  private branchService = inject(BranchService);
  private expenseService = inject(ExpenseService);
  private counterService = inject(CounterService);
  private shiftService = inject(ShiftService);
  private authService = inject(AuthService);
  private tillShiftService = inject(TillShiftService);
  private toastService = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  // ===== STATE SIGNALS & FILTER STATE =====
  isAdmin: boolean = false;
  selectedBranchCode: string = 'ALL';
  selectedTill: string = 'ALL';
  selectedShiftCode: string = 'ALL';
  fromDate: string = '';
  toDate: string = '';
  entryDateStr: string = '';

  entries: ExpenseEntryRow[] = [];
  branches: any[] = [];
  counters: any[] = [];
  shifts: any[] = [];
  categories: any[] = [];

  // Modal Specific Selection
  modalBranchCode: string = '';
  modalTillCode: string = '';
  modalShiftCode: string = '';
  modalCounters: any[] = [];
  modalShifts: any[] = [];
  drawerCashAvailable: number | null = null;

  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentEntry: ExpenseEntryRow = {};
  entryToDelete: ExpenseEntryRow | null = null;

  private fetchSubscription?: Subscription;
  private masterSubscription?: Subscription;

  // Searchable Dropdown for Expense Category in Modal
  showCategoryDropdown: boolean = false;
  categorySearchQuery: string = '';
  filteredCategories: any[] = [];
  categoryActiveIndex: number = -1;
  selectedCategoryName: string = '';

  get totalAmount(): number {
    return this.entries.reduce((sum, e) => sum + (parseFloat(String(e.Amount || 0)) || 0), 0);
  }

  get totalAmountFormatted(): string {
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(this.totalAmount);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.custom-select-container')) {
      this.showCategoryDropdown = false;
    }
  }

  toggleCategoryDropdown(event: MouseEvent) {
    event.stopPropagation();
    this.showCategoryDropdown = !this.showCategoryDropdown;
    if (this.showCategoryDropdown) {
      this.categorySearchQuery = '';
      this.filteredCategories = [...this.categories];
      this.categoryActiveIndex = -1;
      setTimeout(() => {
        const input = document.querySelector('#categorySearch') as HTMLInputElement;
        if (input) input.focus();
      }, 50);
    }
  }

  filterCategories() {
    const q = this.categorySearchQuery.toLowerCase();
    this.filteredCategories = this.categories.filter(c => c.Expense_Name.toLowerCase().includes(q));
    this.categoryActiveIndex = -1;
  }

  selectCategory(c: any) {
    this.currentEntry.Expense_Code = c.Expense_Code;
    this.selectedCategoryName = c.Expense_Name;
    this.showCategoryDropdown = false;
  }

  handleCategoryKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (this.filteredCategories.length === 0) return;
      this.categoryActiveIndex = (this.categoryActiveIndex + 1) % this.filteredCategories.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.filteredCategories.length === 0) return;
      this.categoryActiveIndex = (this.categoryActiveIndex - 1 + this.filteredCategories.length) % this.filteredCategories.length;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (this.categoryActiveIndex >= 0 && this.categoryActiveIndex < this.filteredCategories.length) {
        this.selectCategory(this.filteredCategories[this.categoryActiveIndex]);
      }
    } else if (event.key === 'Escape') {
      this.showCategoryDropdown = false;
    }
  }

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Entry_Date', label: 'Entry Date', type: 'date', sortable: true },
    { key: 'Branch_Name', label: 'Branch', sortable: true },
    { key: 'Counter_Name', label: 'Counter / Till', sortable: true },
    { key: 'Shift_Name', label: 'Shift', sortable: true },
    { key: 'Expense_Name', label: 'Category', sortable: true },
    { key: 'Remark', label: 'Remarks / Description', sortable: false },
    { key: 'Amount', label: 'Amount (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  ngOnInit() {
    this.isAdmin = this.authService.isAdmin();

    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.fromDate = this.formatDate(firstDay);
    this.toDate = this.formatDate(today);

    if (this.isAdmin) {
      this.selectedBranchCode = localStorage.getItem('POS_Branch_Code') || 'ALL';
      this.selectedTill = 'ALL';
      this.selectedShiftCode = 'ALL';
    } else {
      this.selectedBranchCode = localStorage.getItem('POS_Branch_Code') || 'B00001';
      this.selectedTill = localStorage.getItem('Till_Code') || localStorage.getItem('selected_till_code') || 'C00001';
      this.selectedShiftCode = localStorage.getItem('active_shift_code') || localStorage.getItem('Selected_Shift_Code') || 'SH00001';
    }

    this.fetchMasterDataAndEntries();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
    this.masterSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    Promise.resolve().then(() => {
      this.cdr.detectChanges();
    });
  }

  // ===== FILTER CHANGE HANDLERS =====
  onBranchFilterChange() {
    this.loadCountersAndShiftsForFilter();
    this.fetchEntries();
  }

  onTillFilterChange() {
    this.fetchEntries();
  }

  onShiftFilterChange() {
    this.fetchEntries();
  }

  resetDateRange() {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    this.fromDate = this.formatDate(firstDay);
    this.toDate = this.formatDate(today);

    if (this.isAdmin) {
      this.selectedBranchCode = 'ALL';
      this.selectedTill = 'ALL';
      this.selectedShiftCode = 'ALL';
      this.loadCountersAndShiftsForFilter();
    }
    this.fetchEntries();
  }

  formatDate(date: Date): string {
    const d = new Date(date);
    let month = '' + (d.getMonth() + 1);
    let day = '' + d.getDate();
    const year = d.getFullYear();

    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;

    return [year, month, day].join('-');
  }

  // ===== API CALL SECTION =====
  fetchEntries(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }

    const branchToQuery = this.isAdmin ? this.selectedBranchCode : (localStorage.getItem('POS_Branch_Code') || this.selectedBranchCode);
    const tillToQuery = this.isAdmin ? this.selectedTill : (localStorage.getItem('Till_Code') || this.selectedTill);
    const shiftToQuery = this.isAdmin ? this.selectedShiftCode : (localStorage.getItem('active_shift_code') || this.selectedShiftCode);

    this.fetchSubscription = this.entryService.getExpenseEntries(
      this.fromDate,
      this.toDate,
      branchToQuery,
      tillToQuery,
      shiftToQuery
    )
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data.data || [];
          const deletedIds = JSON.parse(localStorage.getItem('deleted_expense_entries') || '[]');
          
          this.entries = (list || [])
            .filter((e: ExpenseEntryRow) => e.Is_Active !== 'D' && !deletedIds.includes(e.Id))
            .sort((a: ExpenseEntryRow, b: ExpenseEntryRow) => (parseInt(b.Id || '0', 10) || 0) - (parseInt(a.Id || '0', 10) || 0))
            .map((e: ExpenseEntryRow, index: number) => {
              const branchCode = e.Branch_Code || 'B00001';
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === branchCode);
              const matchingCategory = this.categories.find((c: any) => c.Expense_Code === e.Expense_Code);
              const categoryName = matchingCategory ? matchingCategory.Expense_Name : (e.Expense_Name || 'General');
              
              const isAuditValue = e.Created_By === 'admin' || e.Created_By === '1' || this.branches.some(b => b.Branch_Code === e.Created_By);
              const remark = e.Remark || (isAuditValue ? '' : (e.Created_By || ''));
              
              let rawDate = (e as any).ExpenseDate || e.Entry_Date || e.Created_On;
              if (rawDate && typeof rawDate === 'string' && rawDate.includes('/')) {
                const parts = rawDate.split('/');
                if (parts.length === 3) {
                  rawDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
                }
              }

              return {
                ...e,
                sno: index + 1,
                Entry_Date: rawDate,
                Branch_Code: branchCode,
                Branch_Name: matchingBranch ? matchingBranch.Branch_Name : (e.Branch_Name || 'Main Branch'),
                Counter_Name: e.Counter_Name || e.Till_Code || 'Main Counter',
                Shift_Name: e.Shift_Name || e.Shift_Code || 'Shift 1',
                Expense_Name: categoryName,
                Category_Name: categoryName,
                Is_Active: e.Is_Active || 'A',
                Remark: remark
              };
            });
          this.safeDetectChanges();
        },
        error: () => {
          this.toastService.error('Expense Transaction', 'Failed to fetch expense transactions.');
          this.safeDetectChanges();
        }
      });
  }

  fetchMasterDataAndEntries() {
    this.loading = true;
    this.masterSubscription = forkJoin({
      branches: this.branchService.getBranches(),
      expenses: this.expenseService.getExpenses()
    }).subscribe({
      next: (res) => {
        const branchList = res.branches?.data || [];
        this.branches = branchList.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');

        const expenseList = res.expenses?.data || [];
        this.categories = expenseList.filter((e: any) => e.Is_Active === 'Y' || e.Is_Active === 'A');
        this.filteredCategories = [...this.categories];

        this.loadCountersAndShiftsForFilter();
        this.fetchEntries();
      },
      error: (err) => {
        console.error('Failed to fetch master data:', err);
        this.toastService.error('Expense Entry', 'Failed to load master data.');
        this.loading = false;
        this.safeDetectChanges();
      }
    });
  }

  loadCountersAndShiftsForFilter() {
    const branch = this.selectedBranchCode && this.selectedBranchCode !== 'ALL' ? this.selectedBranchCode : '';
    
    this.counterService.getCounters(branch).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.counters = list.filter((c: any) => !branch || c.Branch_Code === branch);
        this.safeDetectChanges();
      },
      error: () => { this.counters = []; }
    });

    this.shiftService.getShifts(branch).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.shifts = list.filter((s: any) => s.Is_Active === 'Y' || s.Is_Active === 'A');
        this.safeDetectChanges();
      },
      error: () => { this.shifts = []; }
    });
  }

  // Load counters & shifts inside Modal when Branch changes
  onModalBranchChange() {
    const branch = this.modalBranchCode;
    this.counterService.getCounters(branch).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.modalCounters = list.filter((c: any) => !branch || c.Branch_Code === branch);
        if (this.modalCounters.length > 0 && !this.modalCounters.some(c => (c.Counter_Code || c.Till_Code) === this.modalTillCode)) {
          this.modalTillCode = this.modalCounters[0].Counter_Code || this.modalCounters[0].Till_Code;
        }
        this.refreshDrawerCashBalance();
        this.safeDetectChanges();
      }
    });

    this.shiftService.getShifts(branch).subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.modalShifts = list.filter((s: any) => s.Is_Active === 'Y' || s.Is_Active === 'A');
        if (this.modalShifts.length > 0 && !this.modalShifts.some(s => s.Shift_Code === this.modalShiftCode)) {
          this.modalShiftCode = this.modalShifts[0].Shift_Code;
        }
        this.safeDetectChanges();
      }
    });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS =====
  openAddModal() {
    this.isEditMode = false;
    this.entryDateStr = this.formatDate(new Date());

    if (this.isAdmin) {
      this.modalBranchCode = (this.selectedBranchCode !== 'ALL' && this.selectedBranchCode) ? this.selectedBranchCode : (this.branches[0]?.Branch_Code || 'B00001');
      this.modalTillCode = (this.selectedTill !== 'ALL' && this.selectedTill) ? this.selectedTill : (this.counters[0]?.Counter_Code || 'C00001');
      this.modalShiftCode = (this.selectedShiftCode !== 'ALL' && this.selectedShiftCode) ? this.selectedShiftCode : (this.shifts[0]?.Shift_Code || 'SH00001');
    } else {
      this.modalBranchCode = localStorage.getItem('POS_Branch_Code') || 'B00001';
      this.modalTillCode = localStorage.getItem('Till_Code') || localStorage.getItem('selected_till_code') || 'C00001';
      this.modalShiftCode = localStorage.getItem('active_shift_code') || localStorage.getItem('Selected_Shift_Code') || 'SH00001';
    }

    this.currentEntry = {
      Branch_Code: this.modalBranchCode,
      Till_Code: this.modalTillCode,
      Shift_Code: this.modalShiftCode,
      Expense_Code: '',
      Amount: undefined,
      Remark: ''
    };

    this.selectedCategoryName = '';
    this.onModalBranchChange();
    this.refreshDrawerCashBalance();
    this.showModal = true;
  }

  refreshDrawerCashBalance() {
    const activeShiftId = Number(localStorage.getItem('active_shift_id') || 0);
    this.tillShiftService.getCurrentShiftSummary(activeShiftId > 0 ? activeShiftId : undefined, this.modalBranchCode, this.modalTillCode).subscribe({
      next: (res: any) => {
        const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
        if (row && Number(row.Shift_Id || 0) > 0 && row.Shift_Status !== 'NO_ACTIVE_SHIFT') {
          this.drawerCashAvailable = Number(row.Expected_Cash ?? 0);
        } else {
          this.drawerCashAvailable = null;
        }
        this.safeDetectChanges();
      },
      error: () => {
        this.drawerCashAvailable = null;
      }
    });
  }

  openEditModal(entry: any) {
    this.isEditMode = true;
    this.modalBranchCode = entry.Branch_Code || 'B00001';
    this.modalTillCode = entry.Till_Code || 'C00001';
    this.modalShiftCode = entry.Shift_Code || 'SH00001';

    this.currentEntry = {
      ...entry,
      Branch_Code: this.modalBranchCode,
      Till_Code: this.modalTillCode,
      Shift_Code: this.modalShiftCode,
      Remark: entry.Remark || entry.Expense_Name || ''
    };
    
    const matchingCategory = this.categories.find(c => c.Expense_Code === entry.Expense_Code);
    this.selectedCategoryName = matchingCategory ? matchingCategory.Expense_Name : (entry.Expense_Name || '');

    if (entry.Created_On) {
      this.entryDateStr = this.formatDate(new Date(entry.Created_On));
    } else {
      this.entryDateStr = this.formatDate(new Date());
    }

    this.onModalBranchChange();
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentEntry = {};
    this.selectedCategoryName = '';
  }

  saveEntry(form?: any) {
    if (!this.isEditMode && this.drawerCashAvailable !== null && Number(this.currentEntry.Amount || 0) > this.drawerCashAvailable + 0.005) {
      this.toastService.error(
        'Insufficient Cash Drawer',
        `Only ₹${this.drawerCashAvailable.toFixed(2)} available in cash drawer. Cannot record ₹${Number(this.currentEntry.Amount || 0).toFixed(2)}.`
      );
      return;
    }

    this.saving = true;

    // Resolve Shift Id
    const activeShiftId = Number(localStorage.getItem('active_shift_id') || 0);
    const activeShiftCode = localStorage.getItem('active_shift_code') || 'SH00001';
    const shiftIdToSave = (this.modalShiftCode === activeShiftCode && activeShiftId > 0) ? activeShiftId : (this.currentEntry.Shift_Id || null);

    const payload: any = {
      ...this.currentEntry,
      Branch_Code: this.modalBranchCode,
      Till_Code: this.modalTillCode,
      Shift_Code: this.modalShiftCode,
      Shift_Id: shiftIdToSave,
      Expense_Name: this.selectedCategoryName || this.currentEntry.Expense_Name || '',
      Payment_Mode: 'CASH',
      Created_By: this.currentEntry.Remark || this.currentEntry.Created_By || (this.authService.session()?.UserName || 'admin'),
      Created_On: this.entryDateStr ? new Date(this.entryDateStr).toISOString() : new Date().toISOString(),
      Updated_By: this.authService.session()?.UserName || 'admin',
      Updated_On: new Date().toISOString(),
      Is_Active: 'A'
    };

    if (this.isEditMode) {
      this.entryService.updateExpenseEntry(payload.Id!, payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res) => {
            if (res && res.status === false) {
              this.toastService.error('Expense', res.message || 'Validation failed.');
            } else {
              this.toastService.success('Expense', 'Updated successfully');
              this.closeModal();
              this.fetchEntries(true);
            }
          },
          error: (err) => {
            const errMsg = err?.error?.message || err?.message || 'Failed to save expense entry.';
            this.toastService.error('Expense', errMsg);
          }
        });
    } else {
      this.entryService.createExpenseEntry(payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: (res) => {
            if (res && res.status === false) {
              this.toastService.error('Expense', res.message || 'Validation failed.');
            } else {
              this.toastService.success('Expense', 'Added successfully');
              this.closeModal();
              this.fetchEntries(true);
            }
          },
          error: (err) => {
            const errMsg = err?.error?.message || err?.message || 'Failed to save expense entry.';
            this.toastService.error('Expense', errMsg);
          }
        });
    }
  }

  openDeleteModal(entry: any) {
    this.entryToDelete = entry;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.entryToDelete = null;
  }

  confirmDelete() {
    if (!this.entryToDelete?.Id) return;
    this.deleting = true;

    const targetId = this.entryToDelete.Id;
    this.entryService.deleteExpenseEntry(targetId)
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
          this.fetchEntries(true);
        },
        error: () => {
          this.toastService.error('Expense entry', 'Failed to delete entry.');
        }
      });
  }
}