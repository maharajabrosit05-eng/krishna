import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { KitchenService } from './kitchen.service';
import { BranchService } from '../branch/branch.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface KitchenRow {
  sno?: number;
  Kitchen_Id?: string;
  Kitchen_Code?: string;
  Kitchen_Name?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-kitchen',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './kitchen.component.html',
  styleUrls: ['./kitchen.component.scss']
})
export class KitchenComponent implements OnInit, OnDestroy {
  kitchens: KitchenRow[] = [];
  branches: any[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentKitchen: KitchenRow = {};
  kitchenToDelete: KitchenRow | null = null;
  selectedFilterBranch: string = localStorage.getItem('Branch_Code') || 'B00001';
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'Kitchen_Name', label: 'Kitchen Name', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private kitchenService: KitchenService,
    private branchService: BranchService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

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

  onFilterBranchChange(): void {
    this.fetchKitchens();
  }

  // ===== API CALL SECTION (list & branches) =====
  fetchData() {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription = forkJoin({
      kitchens: this.kitchenService.getKitchens(this.selectedFilterBranch),
      branches: this.branchService.getBranches()
    })
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          this.branches = (res.branches?.data || []).filter((b: any) => b.Is_Active === 'A' || b.Is_Active === 'Y');
          const list = res.kitchens?.data || [];
          this.kitchens = (list || [])
            .sort((a: KitchenRow, b: KitchenRow) => (b.Kitchen_Code || '').localeCompare(a.Kitchen_Code || ''))
            .map((k: KitchenRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === k.Branch_Code);
              return {
                ...k,
                Branch_Name: k.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Kitchens Error:', err);
          this.toastService.error('Kitchen', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  fetchKitchens(silent: boolean = false) {
    if (!silent) {
      this.loading = true;
    }
    this.kitchenService.getKitchens(this.selectedFilterBranch)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.kitchens = (list || [])
            .sort((a: KitchenRow, b: KitchenRow) => (b.Kitchen_Code || '').localeCompare(a.Kitchen_Code || ''))
            .map((k: KitchenRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === k.Branch_Code);
              return {
                ...k,
                Branch_Name: k.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Kitchens Error:', err);
          this.toastService.error('Kitchen', 'Failed to load kitchens.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveKitchen(form?: any) {
    if (!this.currentKitchen.Branch_Code) {
      this.toastService.error('Kitchen', 'Branch selection is required.');
      return;
    }
    if (!this.currentKitchen.Kitchen_Name?.trim()) {
      this.toastService.error('Kitchen', 'Kitchen name is required.');
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name check inside same branch (case-insensitive)
    const nameExists = this.kitchens.some(
      k => k.Branch_Code === this.currentKitchen.Branch_Code &&
        k.Kitchen_Name?.toLowerCase().trim() === this.currentKitchen.Kitchen_Name?.toLowerCase().trim() &&
        k.Kitchen_Code !== this.currentKitchen.Kitchen_Code
    );
    if (nameExists) {
      this.toastService.error('Kitchen', 'Kitchen name already exists for this branch.');
      this.saving = false;
      return;
    }

    const selectedBranch = this.branches.find(b => b.Branch_Code === this.currentKitchen.Branch_Code);
    const branchNameStr = selectedBranch?.Branch_Name || '';

    if (this.isEditMode) {
      const payload = {
        ...this.currentKitchen,
        Branch_Name: branchNameStr,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const updatedItem = { ...payload };
      this.kitchens = this.kitchens.map(k => k.Kitchen_Code === updatedItem.Kitchen_Code ? updatedItem : k);
      this.safeDetectChanges();

      this.kitchenService.updateKitchen(payload.Kitchen_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Kitchen', 'Updated successfully.');
            this.closeModal();
            this.fetchKitchens(true);
          },
          error: (err) => {
            console.error('Update Kitchen Error:', err);
            this.toastService.error('Kitchen', 'Failed to update kitchen.');
            this.fetchKitchens();
          }
        });
    } else {
      const payload = {
        ...this.currentKitchen,
        Branch_Name: branchNameStr,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Kitchen_Code: tempCode };
      this.kitchens = [optItem, ...this.kitchens].map((k: any, index: number) => ({
        ...k,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.kitchenService.createKitchen(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Kitchen', 'Created successfully.');
            if (form) {
              form.resetForm({ Is_Active: 'A', Branch_Code: '' });
            }
            this.currentKitchen = { Is_Active: 'A', Branch_Code: '' };
            this.fetchKitchens(true);
          },
          error: (err) => {
            console.error('Create Kitchen Error:', err);
            this.toastService.error('Kitchen', 'Failed to create kitchen.');
            this.fetchKitchens();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.kitchenToDelete?.Kitchen_Code) return;
    this.deleting = true;

    const targetCode = this.kitchenToDelete.Kitchen_Code;
    this.kitchens = this.kitchens.filter(k => k.Kitchen_Code !== targetCode);
    this.safeDetectChanges();

    this.kitchenService.deleteKitchen(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchKitchens(true);
        },
        error: (err) => {
          console.error('Delete Kitchen Error:', err);
          this.toastService.error('Kitchen', 'Failed to delete kitchen.');
          this.fetchKitchens();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    const defaultBranch = this.selectedFilterBranch !== 'ALL' ? this.selectedFilterBranch : (this.branches[0]?.Branch_Code || 'B00001');
    this.currentKitchen = { Is_Active: 'A', Branch_Code: defaultBranch };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(kitchen: any) {
    this.isEditMode = true;
    this.currentKitchen = { ...kitchen };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentKitchen = {};
    this.safeDetectChanges();
  }

  openDeleteModal(kitchen: any) {
    this.kitchenToDelete = kitchen;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.kitchenToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentKitchen.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
