import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { RawCategoryService } from './raw-category.service';
import { RawCategoryModel, RawCategorySaveRequest } from './models/raw-category.model';

@Component({
  selector: 'app-raw-category',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './raw-category.component.html',
  styleUrls: ['./raw-category.component.scss']
})
export class RawCategoryComponent implements OnInit {
  categories: RawCategoryModel[] = [];
  loading = false;
  saving = false;
  deleting = false;

  showModal = false;
  isEditMode = false;
  currentCategory: RawCategorySaveRequest = this.getEmptyCategory();

  showDeleteModal = false;
  categoryToDelete?: RawCategoryModel;

  columns: TableColumn[] = [
    //{ key: 'Category_Code', label: 'Code', sortable: true },
    { key: 'Category_Name', label: 'Category Name', sortable: true },
    { key: 'Description', label: 'Description', sortable: true },
    { key: 'Item_Count', label: 'Linked Items', type: 'number', alignment: 'center', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true }
  ];

  constructor(
    private rawCategoryService: RawCategoryService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadCategories();
  }

  getEmptyCategory(): RawCategorySaveRequest {
    return {
      Category_Code: '',
      Category_Name: '',
      Description: '',
      Is_Active: 'A',
      Created_By: 'Admin'
    };
  }

  loadCategories(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.rawCategoryService.getRawCategories('ALL').subscribe({
      next: (res) => {
        this.loading = false;
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        const getVal = (obj: any, key: string) => {
          if (!obj) return '';
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const target = key.toLowerCase();
          const found = Object.keys(obj).find(k => k.toLowerCase() === target);
          return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
        };

        this.categories = rawList.map((c: any) => ({
          Category_Code: getVal(c, 'Category_Code'),
          Category_Name: getVal(c, 'Category_Name'),
          Description: getVal(c, 'Description'),
          Is_Active: getVal(c, 'Is_Active') || 'A',
          Created_By: getVal(c, 'Created_By'),
          Created_On: getVal(c, 'Created_On'),
          Updated_By: getVal(c, 'Updated_By'),
          Updated_On: getVal(c, 'Updated_On'),
          Item_Count: Number(getVal(c, 'Item_Count')) || 0
        }));
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load raw material categories: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  mapToModel(row: any): RawCategorySaveRequest {
    if (!row) return this.getEmptyCategory();
    const getVal = (obj: any, key: string) => {
      if (!obj) return '';
      if (obj[key] !== undefined && obj[key] !== null) return obj[key];
      const target = key.toLowerCase();
      const found = Object.keys(obj).find(k => k.toLowerCase() === target);
      return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
    };

    return {
      Category_Code: getVal(row, 'Category_Code'),
      Category_Name: getVal(row, 'Category_Name'),
      Description: getVal(row, 'Description'),
      Is_Active: getVal(row, 'Is_Active') || 'A',
      Updated_By: 'Admin'
    };
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.currentCategory = this.getEmptyCategory();
    this.showModal = true;
    this.cdr.detectChanges();
  }

  openEditModal(row: any): void {
    this.isEditMode = true;
    this.currentCategory = this.mapToModel(row);
    this.showModal = true;
    this.cdr.detectChanges();
  }

  closeModal(): void {
    this.showModal = false;
    this.currentCategory = this.getEmptyCategory();
    this.cdr.detectChanges();
  }

  saveCategory(form: NgForm): void {
    if (form.invalid) {
      this.toastService.show('error', 'Please enter Category Name.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.rawCategoryService.saveRawCategory(this.currentCategory).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Category saved successfully.');
          this.closeModal();
          this.loadCategories();
        } else {
          this.toastService.show('error', (res && res.message) || 'Error saving category.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', 'Server error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  openDeleteModal(row: any): void {
    const mapped = this.mapToModel(row);
    this.categoryToDelete = {
      Category_Code: mapped.Category_Code || '',
      Category_Name: mapped.Category_Name || '',
      Description: mapped.Description || '',
      Is_Active: mapped.Is_Active || 'A'
    };
    this.showDeleteModal = true;
    this.cdr.detectChanges();
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.categoryToDelete = undefined;
    this.cdr.detectChanges();
  }

  confirmDelete(): void {
    if (!this.categoryToDelete?.Category_Code) return;

    this.deleting = true;
    this.cdr.detectChanges();
    this.rawCategoryService.deleteRawCategory(this.categoryToDelete.Category_Code).subscribe({
      next: (res) => {
        this.deleting = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Category deleted successfully.');
          this.closeDeleteModal();
          this.loadCategories();
        } else {
          this.toastService.show('error', (res && res.message) || 'Failed to delete category.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deleting = false;
        this.toastService.show('error', 'Server error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }
}
