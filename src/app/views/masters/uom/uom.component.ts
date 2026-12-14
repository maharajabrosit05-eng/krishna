import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { UomService } from './uom.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface UomRow {
  sno?: number;
  UOM_Id?: string;
  UOM_Code?: string;
  UOM_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-uom',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './uom.component.html',
  styleUrls: ['./uom.component.scss']
})

export class UomComponent implements OnInit, OnDestroy {
  UOMs: UomRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentUOM: UomRow = {};
  UOMToDelete: UomRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'UOM_Name', label: 'UOM Name', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private UOMService: UomService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchUOMs();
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
  fetchUOMs(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.UOMService.getuom()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data.data || [];
          this.UOMs = (list || [])
            .sort((a: UomRow, b: UomRow) => (parseInt(b.UOM_Id || '0', 10) || 0) - (parseInt(a.UOM_Id || '0', 10) || 0))
            .map((r: UomRow, index: number) => ({
              ...r,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: () => {
          this.toastService.error('UOM', 'Failed to load UOMs.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveUOM(form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name check (case-insensitive)
    const nameExists = this.UOMs.some(
      r => r.UOM_Name?.toLowerCase().trim() === this.currentUOM.UOM_Name?.toLowerCase().trim() && 
           r.UOM_Code !== this.currentUOM.UOM_Code
    );
    if (nameExists) {
      this.toastService.error('UOM', 'UOM name already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentUOM,
        Updated_By: 'admin',
        Updated_On: now
      };
      // Optimistic update
      const updatedItem = { ...payload };
      this.UOMs = this.UOMs.map(r => r.UOM_Code === updatedItem.UOM_Code ? updatedItem : r);
      this.safeDetectChanges();

      this.UOMService.updateuom(payload.UOM_Code!, payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: () => {
            this.toastService.success('UOM', 'updated');
            this.closeModal();          // ✅ FIX - modal close MUTHALLA
            this.fetchUOMs(true);      // ✅ FIX - fetch APPURAM
          },
          error: () => {
            this.toastService.error('UOM');
            this.fetchUOMs(); // Revert
          }
        });
    } else {
      const payload = {
        ...this.currentUOM,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };
      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const tempId = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, UOM_Code: tempCode, UOM_Id: tempId };
      this.UOMs = [optItem, ...this.UOMs].map((r: any, index: number) => ({
        ...r,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.UOMService.createuom(payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: () => {
            this.toastService.success('UOM', 'created');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentUOM = { Is_Active: 'A' };          // ✅ FIX - modal close MUTHALLA
            this.fetchUOMs(true);      // ✅ FIX - fetch APPURAM
          },
          error: () => {
            this.toastService.error('UOM');
            this.fetchUOMs(); // Revert
          }
        });
    }
  }

  // ===== API CALL SECTION (deactivate - soft delete via PUT, never DELETE) =====
  confirmDelete() {
    if (!this.UOMToDelete?.UOM_Code) return;
    this.deleting = true;

    // Optimistic update
    const targetCode = this.UOMToDelete.UOM_Code;
    this.UOMs = this.UOMs.filter(r => r.UOM_Code !== targetCode);
    this.safeDetectChanges();

    const deactivationPayload = {
      ...this.UOMToDelete,
      Is_Active: 'D',
      Updated_By: 'admin',
      Updated_On: new Date().toISOString()
    };

    this.UOMService.deactivateuom(deactivationPayload)
      .pipe(
        finalize(() => {
          this.deleting = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();      // ✅ FIX - modal close MUTHALLA
          this.fetchUOMs(true);        // ✅ FIX - fetch APPURAM
        },
        error: () => {
          this.toastService.error('UOM', 'Failed to deactivate UOM.');
          this.fetchUOMs(); // Revert
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentUOM = { Is_Active: 'A' };
    this.showModal = true;
  }

  openEditModal(UOM: any) {
    this.isEditMode = true;
    this.currentUOM = { ...UOM };
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentUOM = {};
  }

  openDeleteModal(UOM: any) {
    this.UOMToDelete = UOM;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.UOMToDelete = null;
  }

  // ===== TOGGLE HELPERS =====
  toggleActiveState(event: any) {
    this.currentUOM.Is_Active = event.target.checked ? 'A' : 'D';
  }
}