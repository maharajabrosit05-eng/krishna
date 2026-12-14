import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { CategoryService } from './category.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface CategoryRow {
  sno?: number;
  Category_Id?: string;
  Category_Code?: string;
  Category_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-category',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './category.component.html',
  styleUrls: ['./category.component.scss']
})
export class CategoryComponent implements OnInit, OnDestroy {
  categories: CategoryRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentCategory: CategoryRow = {};
  categoryToDelete: CategoryRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Category_Name', label: 'Category Name', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private categoryService: CategoryService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchCategories();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  fetchCategories(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.categoryService.getCategories()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.categories = (list || [])
            .sort((a: CategoryRow, b: CategoryRow) => (b.Category_Code || '').localeCompare(a.Category_Code || ''))
            .map((c: CategoryRow, index: number) => ({
              ...c,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Categories Error:', err);
          this.toastService.error('Category', 'Failed to load categories.');
          this.safeDetectChanges();
        }
      });
  }

  saveCategory(form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    const nameExists = this.categories.some(
      c => c.Category_Name?.toLowerCase().trim() === this.currentCategory.Category_Name?.toLowerCase().trim() && 
           c.Category_Code !== this.currentCategory.Category_Code
    );
    if (nameExists) {
      this.toastService.error('Category', 'Category already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentCategory,
        Updated_By: 'admin',
        Updated_On: now
      };
      
      const updatedItem = { ...payload };
      this.categories = this.categories.map(c => c.Category_Code === updatedItem.Category_Code ? updatedItem : c);
      this.safeDetectChanges();

      this.categoryService.updateCategory(payload.Category_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Category', 'updated');
            this.closeModal();
            this.fetchCategories(true);
          },
          error: () => {
            this.toastService.error('Category');
            this.fetchCategories();
          }
        });
    } else {
      let nextCodeInt = 1;
      if (this.categories.length > 0) {
        const ints = this.categories
          .map(c => {
            const code = c.Category_Code || '';
            const match = code.match(/\d+/);
            return match ? parseInt(match[0], 10) : 0;
          })
          .filter(val => !isNaN(val));
        if (ints.length > 0) {
          nextCodeInt = Math.max(...ints) + 1;
        }
      }
      const codeStr = 'C' + String(nextCodeInt).padStart(5, '0');

      const payload = {
        ...this.currentCategory,
        Category_Code: codeStr,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Category_Code: tempCode };

      this.categories = [optItem, ...this.categories].map((c: any, index: number) => ({
        ...c,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.categoryService.createCategory(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Category', 'created');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentCategory = { Is_Active: 'A' };
            this.fetchCategories(true);
          },
          error: () => {
            this.toastService.error('Category');
            this.fetchCategories();
          }
        });
    }
  }

  confirmDelete() {
    if (!this.categoryToDelete?.Category_Code) return;
    this.deleting = true;

    const targetCode = this.categoryToDelete.Category_Code;
    this.categories = this.categories.filter(c => c.Category_Code !== targetCode);
    this.safeDetectChanges();

    this.categoryService.deleteCategory(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchCategories(true);
        },
        error: (err) => {
          console.error('Delete Category Error:', err);
          this.toastService.error('Category', 'Failed to delete category.');
          this.fetchCategories();
        }
      });
  }

  openAddModal() {
    this.isEditMode = false;
    this.currentCategory = { Is_Active: 'A' };
    this.showModal = true;
  }

  openEditModal(category: any) {
    this.isEditMode = true;
    this.currentCategory = { ...category };
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentCategory = {};
  }

  openDeleteModal(category: any) {
    this.categoryToDelete = category;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.categoryToDelete = null;
  }

  toggleActiveState(event: any) {
    this.currentCategory.Is_Active = event.target.checked ? 'A' : 'N';
  }
}
