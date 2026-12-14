import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { CounterService } from './counter.service';
import { BranchService } from '../branch/branch.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface CounterRow {
  sno?: number;
  Counter_Id?: string;
  Counter_Code?: string;
  Counter_Name?: string;
  Branch_Code?: string;
  Counter_Type?: string;
  Location_Name?: string;
  Printer_Name?: string;
  Printer_IP?: string;
  Device_Name?: string;
  Device_Id?: string;
  Is_Default?: string;
  Is_Default_Text?: string;
  Is_Active?: string;
  Remarks?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-counter',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './counter.component.html',
  styleUrls: ['./counter.component.scss']
})
export class CounterComponent implements OnInit, OnDestroy {
  counters: CounterRow[] = [];
  branches: any[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentCounter: CounterRow = {};
  counterToDelete: CounterRow | null = null;
  nameErrorMessage: string = '';
  private fetchSubscription?: Subscription;

  // datatable columns
  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Counter_Name', label: 'Counter Name', sortable: true },
    // { key: 'Counter_Type', label: 'Counter Type', sortable: true },
    // { key: 'Location_Name', label: 'Location Name', sortable: true },
    // { key: 'Printer_Name', label: 'Printer Name', sortable: true },
    // { key: 'Printer_IP', label: 'Printer IP', sortable: true },
    // { key: 'Device_Name', label: 'Device Name', sortable: true },
    // { key: 'Is_Default', label: 'Is Default', sortable: true },
    // { key: 'Is_Default_Text', label: 'Default Text', sortable: true },
    { key: 'Remarks', label: 'Remarks', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private counterService: CounterService,
    private branchService: BranchService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  selectedFilterBranch: string = localStorage.getItem('Branch_Code') || 'B00001';

  ngOnInit() {
    this.fetchCounters();
    this.fetchBranches();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  onFilterBranchChange(): void {
    this.fetchCounters();
  }

  // ===== API CALL SECTION (list) =====
  fetchCounters(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.counterService.getCounters(this.selectedFilterBranch)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          const list = res?.data || [];
          this.counters = (list || [])
            .sort((a: CounterRow, b: CounterRow) => (b.Counter_Code || '').localeCompare(a.Counter_Code || ''))
            .map((c: CounterRow, index: number) => ({
              ...c,
              sno: index + 1,
              Is_Default_Text: c.Is_Default === 'Y' ? 'Yes' : 'No'
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Counters Error:', err);
          this.toastService.error('Counter', 'Failed to load counters.');
          this.safeDetectChanges();
        }
      });
  }

  fetchBranches() {
    this.branchService.getBranches().subscribe({
      next: (res) => {
        this.branches = (res?.data || []).filter((b: any) => b.Is_Active === 'A' || b.Is_Active === 'Y');
        this.safeDetectChanges();
      },
      error: (err) => {
        console.error('Fetch Branches Error:', err);
      }
    });
  }

  onBranchChange(branchCode: any) {
    if (!branchCode) return;
    const selectedBranch = this.branches.find(b => b.Branch_Code === branchCode);
    if (selectedBranch) {
      this.currentCounter.Location_Name = selectedBranch.Branch_Name;
      this.safeDetectChanges();
    }
  }

  // ===== COUNTER NAME DUPLICATE VALIDATION =====
  validateCounterName(): boolean {
    this.nameErrorMessage = '';
    const name = (this.currentCounter.Counter_Name || '').trim().toLowerCase();
    if (!name) return true; // the "required" message is handled by the form

    const exists = this.counters.some(
      c => (c.Counter_Name || '').trim().toLowerCase() === name &&
        c.Counter_Code !== this.currentCounter.Counter_Code
    );
    if (exists) {
      this.nameErrorMessage = 'Counter name already exists.';
      this.safeDetectChanges();
      return false;
    }
    this.safeDetectChanges();
    return true;
  }

  // ===== API CALL SECTION (create / update) =====
  saveCounter(form?: any) {
    if (!this.currentCounter.Counter_Name?.trim()) {
      this.toastService.error('Counter', 'Counter name is required.');
      return;
    }
    if (!this.currentCounter.Branch_Code) {
      this.toastService.error('Counter', 'Branch is required.');
      return;
    }
    if (!this.currentCounter.Counter_Type) {
      this.toastService.error('Counter', 'Counter type is required.');
      return;
    }

    // Duplicate Counter Name check (case-insensitive)
    if (!this.validateCounterName()) {
      this.toastService.error('Counter', this.nameErrorMessage);
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    if (this.isEditMode) {
      const payload = {
        ...this.currentCounter,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const updatedItem = {
        ...payload,
        Is_Default_Text: payload.Is_Default === 'Y' ? 'Yes' : 'No'
      };
      this.counters = this.counters.map(c => c.Counter_Code === updatedItem.Counter_Code ? updatedItem : c);
      this.safeDetectChanges();

      this.counterService.updateCounter(payload.Counter_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Counter', 'Updated successfully.');
            this.closeModal();
            this.fetchCounters(true);
          },
          error: (err) => {
            console.error('Update Counter Error:', err);
            this.toastService.error('Counter', 'Failed to update counter.');
            this.fetchCounters();
          }
        });
    } else {
      const payload = {
        ...this.currentCounter,
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = {
        ...payload,
        Counter_Code: tempCode,
        Is_Default_Text: payload.Is_Default === 'Y' ? 'Yes' : 'No'
      };
      this.counters = [optItem, ...this.counters].map((c: any, index: number) => ({
        ...c,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.counterService.createCounter(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Counter', 'Created successfully.');
            if (form) {
              form.resetForm({ Is_Active: 'A', Is_Default: 'N', Counter_Type: 'ALL' });
            }
            this.currentCounter = { Is_Active: 'A', Is_Default: 'N', Counter_Type: 'ALL' };
            this.nameErrorMessage = '';
            this.fetchCounters(true);
          },
          error: (err) => {
            console.error('Create Counter Error:', err);
            this.toastService.error('Counter', 'Failed to create counter.');
            this.fetchCounters();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.counterToDelete?.Counter_Code) return;
    this.deleting = true;

    const targetCode = this.counterToDelete.Counter_Code;
    this.counters = this.counters.filter(c => c.Counter_Code !== targetCode);
    this.safeDetectChanges();

    this.counterService.deleteCounter(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchCounters(true);
        },
        error: (err) => {
          console.error('Delete Counter Error:', err);
          this.toastService.error('Counter', 'Failed to delete counter.');
          this.fetchCounters();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.nameErrorMessage = '';
    const defaultBranch = this.selectedFilterBranch !== 'ALL' ? this.selectedFilterBranch : (this.branches[0]?.Branch_Code || 'B00001');
    const selectedBranch = this.branches.find(b => b.Branch_Code === defaultBranch);
    this.currentCounter = { 
      Is_Active: 'A', 
      Is_Default: 'N', 
      Counter_Type: 'ALL',
      Branch_Code: defaultBranch,
      Location_Name: selectedBranch?.Branch_Name || ''
    };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(counter: any) {
    this.isEditMode = true;
    this.nameErrorMessage = '';
    this.currentCounter = { ...counter };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.nameErrorMessage = '';
    this.currentCounter = {};
    this.safeDetectChanges();
  }

  openDeleteModal(counter: any) {
    this.counterToDelete = counter;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.counterToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentCounter.Is_Active = event.target.checked ? 'A' : 'D';
  }

  toggleDefaultState(event: any) {
    this.currentCounter.Is_Default = event.target.checked ? 'Y' : 'N';
  }
}