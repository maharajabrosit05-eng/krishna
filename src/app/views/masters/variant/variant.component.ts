import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { VariantService } from './variant.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface VariantRow {
  sno?: number;
  Variant_Id?: string;
  Variant_Code?: string;
  Variant_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-variant',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './variant.component.html',
  styleUrls: ['./variant.component.scss']
})
export class VariantComponent implements OnInit, OnDestroy {
  variants: VariantRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentVariant: VariantRow = {};
  variantToDelete: VariantRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', alignment: 'center', sortable: true, width: '50px' },
    { key: 'Variant_Name', label: 'Variant Name', alignment: 'left', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', alignment: 'center', sortable: true }
  ];

  constructor(
    private variantService: VariantService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.fetchData();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  // ===== API CALL SECTION (list load) =====
  fetchData() {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription = this.variantService.getVariants()
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          const list = res?.data || [];
          this.variants = list
            .sort((a: VariantRow, b: VariantRow) => (b.Variant_Code || '').localeCompare(a.Variant_Code || ''))
            .map((v: VariantRow, index: number) => ({
              ...v,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Variants Error:', err);
          this.toastService.error('Variant', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  fetchVariants(silent: boolean = false) {
    if (!silent) {
      this.loading = true;
    }
    this.variantService.getVariants()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          const list = res?.data || [];
          this.variants = list
            .sort((a: VariantRow, b: VariantRow) => (b.Variant_Code || '').localeCompare(a.Variant_Code || ''))
            .map((v: VariantRow, index: number) => ({
              ...v,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Variants Error:', err);
          this.toastService.error('Variant', 'Failed to refresh data.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveVariant(form?: any) {
    if (!this.currentVariant.Variant_Name?.trim()) {
      this.toastService.error('Variant', 'Variant name is required.');
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Check (case-insensitive check for Variant Name)
    const nameExists = this.variants.some(
      v => v.Variant_Name?.toLowerCase().trim() === this.currentVariant.Variant_Name?.toLowerCase().trim() &&
           v.Variant_Code !== this.currentVariant.Variant_Code
    );
    if (nameExists) {
      this.toastService.error('Variant', 'Variant name already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentVariant,
        Updated_By: 'admin',
        Updated_On: now
      };
      
      // Optimistic update
      const updatedItem = { ...payload };
      this.variants = this.variants.map(v => v.Variant_Code === updatedItem.Variant_Code ? updatedItem : v);
      this.safeDetectChanges();

      this.variantService.updateVariant(payload.Variant_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Variant', 'Updated successfully.');
            this.closeModal();
            this.fetchVariants(true);
          },
          error: (err) => {
            console.error('Update Variant Error:', err);
            this.toastService.error('Variant', 'Failed to update variant.');
            this.fetchVariants();
          }
        });
    } else {
      const payload = {
        ...this.currentVariant,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Variant_Code: tempCode };
      this.variants = [optItem, ...this.variants].map((v: any, index: number) => ({
        ...v,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.variantService.createVariant(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Variant', 'Created successfully.');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentVariant = { Is_Active: 'A' };
            this.fetchVariants(true);
          },
          error: (err) => {
            console.error('Create Variant Error:', err);
            this.toastService.error('Variant', 'Failed to create variant.');
            this.fetchVariants();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.variantToDelete?.Variant_Code) return;
    this.deleting = true;

    const targetCode = this.variantToDelete.Variant_Code;
    this.variants = this.variants.filter(v => v.Variant_Code !== targetCode);
    this.safeDetectChanges();

    this.variantService.deleteVariant(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchVariants(true);
        },
        error: (err) => {
          console.error('Delete Variant Error:', err);
          this.toastService.error('Variant', 'Failed to delete variant.');
          this.fetchVariants();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentVariant = { Is_Active: 'A', Variant_Name: '' };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(variant: any) {
    this.isEditMode = true;
    this.currentVariant = { ...variant };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentVariant = {};
    this.safeDetectChanges();
  }

  openDeleteModal(variant: any) {
    this.variantToDelete = variant;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.variantToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentVariant.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
