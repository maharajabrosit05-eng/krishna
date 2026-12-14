import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { TenderService } from './tender.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface TenderRow {
  sno?: number;
  Tender_Id?: string;
  Tender_Code?: string;
  Tender_Name?: string;
  Display_Order?: number | string | null;
  Ledger_Code?: string;
  Account_Type?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-tender',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './tender.component.html',
  styleUrls: ['./tender.component.scss']
})
export class TenderComponent implements OnInit, OnDestroy {
  tenders: TenderRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;
  savingOrders: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentTender: TenderRow = {};
  tenderToDelete: TenderRow | null = null;
  private fetchSubscription?: Subscription;

  // Datatable columns - Tender_Code is omitted per user request / convention
  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Tender_Name', label: 'Tender Name', sortable: true },
    { key: 'Display_Order', label: 'Display Order', type: 'custom', alignment: 'center', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'custom', alignment: 'center', sortable: true }
  ];

  constructor(
    private tenderService: TenderService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.fetchTenders();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  // ===== API CALL SECTION (list) =====
  fetchTenders(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.tenderService.getTenders()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.tenders = (list || [])
            .sort((a: TenderRow, b: TenderRow) => {
              const orderA = a.Display_Order != null && a.Display_Order !== ('' as any) ? Number(a.Display_Order) : 999999;
              const orderB = b.Display_Order != null && b.Display_Order !== ('' as any) ? Number(b.Display_Order) : 999999;
              if (orderA !== orderB) {
                return orderA - orderB;
              }
              return (a.Tender_Code || '').localeCompare(b.Tender_Code || '');
            })
            .map((t: TenderRow, index: number) => ({
              ...t,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Tenders Error:', err);
          this.toastService.error('Tender', 'Failed to load tenders.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveTender(form?: any) {
    if (!this.currentTender.Tender_Name?.trim()) {
      this.toastService.error('Tender', 'Tender name is required.');
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name check (case-insensitive)
    const nameExists = this.tenders.some(
      t => t.Tender_Name?.toLowerCase().trim() === this.currentTender.Tender_Name?.toLowerCase().trim() && 
           t.Tender_Code !== this.currentTender.Tender_Code
    );
    if (nameExists) {
      this.toastService.error('Tender', 'Tender name already exists.');
      this.saving = false;
      return;
    }

    const displayOrderVal = this.currentTender.Display_Order != null && this.currentTender.Display_Order !== ('' as any)
      ? Number(this.currentTender.Display_Order)
      : null;

    if (this.isEditMode) {
      const payload = {
        ...this.currentTender,
        Display_Order: displayOrderVal,
        Updated_By: 'admin',
        Updated_On: now
      };
      
      // Optimistic update
      const updatedItem = { ...payload };
      this.tenders = this.tenders.map(t => t.Tender_Code === updatedItem.Tender_Code ? updatedItem : t);
      this.safeDetectChanges();

      this.tenderService.updateTender(payload.Tender_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Tender', 'Updated successfully.');
            this.closeModal();
            this.fetchTenders(true);
          },
          error: (err) => {
            console.error('Update Tender Error:', err);
            this.toastService.error('Tender', 'Failed to update tender.');
            this.fetchTenders();
          }
        });
    } else {
      const payload = {
        ...this.currentTender,
        Display_Order: displayOrderVal,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Tender_Code: tempCode };
      this.tenders = [optItem, ...this.tenders].map((t: any, index: number) => ({
        ...t,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.tenderService.createTender(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Tender', 'Created successfully.');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentTender = { Is_Active: 'A' };
            this.fetchTenders(true);
          },
          error: (err) => {
            console.error('Create Tender Error:', err);
            this.toastService.error('Tender', 'Failed to create tender.');
            this.fetchTenders();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.tenderToDelete?.Tender_Code) return;
    this.deleting = true;

    const targetCode = this.tenderToDelete.Tender_Code;
    this.tenders = this.tenders.filter(t => t.Tender_Code !== targetCode);
    this.safeDetectChanges();

    this.tenderService.deleteTender(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchTenders(true);
        },
        error: (err) => {
          console.error('Delete Tender Error:', err);
          this.toastService.error('Tender', 'Failed to delete tender.');
          this.fetchTenders();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentTender = { Is_Active: 'A', Account_Type: 'RECEIVABLE' };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(tender: any) {
    this.isEditMode = true;
    const upperName = String(tender?.Tender_Name || '').trim().toUpperCase();
    const lc = String(tender?.Ledger_Code || '').trim().toUpperCase();
    let inferredType = 'RECEIVABLE';
    if (lc === 'LED_CASH_MAIN' || upperName === 'CASH') inferredType = 'CASH';
    else if (lc === 'LED_BANK_MAIN' || upperName === 'UPI' || upperName.includes('CARD')) inferredType = 'BANK';
    else if (upperName === 'DUE' || upperName === 'CREDIT') inferredType = 'DUE';
    this.currentTender = { ...tender, Account_Type: tender?.Account_Type || inferredType };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentTender = {};
    this.safeDetectChanges();
  }

  openDeleteModal(tender: any) {
    this.tenderToDelete = tender;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.tenderToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentTender.Is_Active = event.target.checked ? 'A' : 'D';
  }

  // ===== BATCH UPDATE ALL DISPLAY ORDERS =====
  updateAllDisplayOrders() {
    this.savingOrders = true;
    const now = new Date().toISOString();

    const updateObservables = this.tenders.map(tender => {
      const orderVal = tender.Display_Order != null && tender.Display_Order !== ('' as any)
        ? Number(tender.Display_Order)
        : null;

      const payload = {
        Tender_Code: tender.Tender_Code,
        Tender_Name: tender.Tender_Name,
        Display_Order: orderVal,
        Is_Active: tender.Is_Active || 'A',
        Updated_By: 'admin',
        Updated_On: now
      };
      return this.tenderService.updateTender(tender.Tender_Code!, payload);
    });

    if (updateObservables.length === 0) {
      this.savingOrders = false;
      return;
    }

    forkJoin(updateObservables)
      .pipe(finalize(() => {
        this.savingOrders = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.success('Tender', 'Display orders updated successfully.');
          this.fetchTenders(true);
        },
        error: (err) => {
          console.error('Update All Orders Error:', err);
          this.toastService.error('Tender', 'Failed to update display orders.');
          this.fetchTenders();
        }
      });
  }

  // ===== INLINE ROW STATUS TOGGLE (A / D) =====
  onRowStatusToggle(row: TenderRow, event: any) {
    const isChecked = event?.target?.checked;
    const newStatus = isChecked ? 'A' : 'D';
    const previousStatus = row.Is_Active;

    row.Is_Active = newStatus;
    const now = new Date().toISOString();

    const payload = {
      Tender_Code: row.Tender_Code,
      Tender_Name: row.Tender_Name,
      Display_Order: row.Display_Order != null && row.Display_Order !== ('' as any) ? Number(row.Display_Order) : null,
      Is_Active: newStatus,
      Updated_By: 'admin',
      Updated_On: now
    };

    this.tenderService.updateTender(row.Tender_Code!, payload)
      .subscribe({
        next: () => {
          this.toastService.success(
            'Tender', 
            `${row.Tender_Name} ${newStatus === 'A' ? 'Activated' : 'Deactivated'} successfully.`
          );
        },
        error: (err) => {
          console.error('Update Status Error:', err);
          row.Is_Active = previousStatus;
          if (event?.target) {
            event.target.checked = previousStatus === 'A';
          }
          this.toastService.error('Tender', 'Failed to update status.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== INLINE ROW DISPLAY ORDER AUTO-UPDATE (ENTER / BLUR) =====
  private originalOrders: { [code: string]: number | null } = {};

  onDisplayOrderFocus(row: TenderRow, event: any) {
    const code = row.Tender_Code || '';
    const currentVal = row.Display_Order != null && row.Display_Order !== ('' as any)
      ? Number(row.Display_Order)
      : null;
    this.originalOrders[code] = currentVal;
    event?.target?.select();
  }

  onDisplayOrderBlurOrEnter(row: TenderRow) {
    const code = row.Tender_Code || '';
    const orderVal = row.Display_Order != null && row.Display_Order !== ('' as any)
      ? Number(row.Display_Order)
      : null;

    // Only make API call if value actually changed
    if (this.originalOrders[code] === orderVal) {
      return;
    }

    this.originalOrders[code] = orderVal;
    const now = new Date().toISOString();

    const payload = {
      Tender_Code: row.Tender_Code,
      Tender_Name: row.Tender_Name,
      Display_Order: orderVal,
      Is_Active: row.Is_Active || 'A',
      Updated_By: 'admin',
      Updated_On: now
    };

    this.tenderService.updateTender(row.Tender_Code!, payload)
      .subscribe({
        next: () => {
          this.toastService.success('Tender', `Display order updated for ${row.Tender_Name}.`);
        },
        error: (err) => {
          console.error('Update Display Order Error:', err);
          this.toastService.error('Tender', 'Failed to update display order.');
          this.safeDetectChanges();
        }
      });
  }

  onDisplayOrderEnterKey(row: TenderRow, event: any) {
    (event?.target as HTMLElement)?.blur();
    this.onDisplayOrderBlurOrEnter(row);
  }
}
