import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { RawMaterialService } from './raw-material.service';
import { RawMaterialModel } from './models/raw-material.model';
import { UomService } from '../../masters/uom/uom.service';
import { CategoryService } from '../../masters/category/category.service';

import { RawCategoryService } from '../raw-category/raw-category.service';

@Component({
  selector: 'app-raw-material',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './raw-material.component.html',
  styleUrls: ['./raw-material.component.scss']
})
export class RawMaterialComponent implements OnInit {
  allItems: RawMaterialModel[] = [];
  items: RawMaterialModel[] = [];
  uomList: any[] = [];
  categoryList: any[] = [];
  selectedCategoryFilter: string = 'ALL';

  loading = false;
  saving = false;
  deleting = false;

  showModal = false;
  showDeleteModal = false;
  isEditMode = false;

  currentItem: RawMaterialModel = this.getEmptyItem();
  itemToDelete?: RawMaterialModel;

  columns: TableColumn[] = [
    //{ key: 'Item_Code', label: 'Item Code', sortable: true },
    { key: 'Item_Name', label: 'Item Name', sortable: true },
    { key: 'UOM_Name', label: 'Base Unit', sortable: true },
    { key: 'Category_Name', label: 'Category', sortable: true },
    { key: 'Cost_Price', label: 'Cost Price (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Min_Stock_Alert', label: 'Min Alert Qty', type: 'number', alignment: 'right', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true }
  ];

  constructor(
    private rawMaterialService: RawMaterialService,
    private rawCategoryService: RawCategoryService,
    private uomService: UomService,
    private categoryService: CategoryService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadItems();
    this.loadDropdowns();
  }

  getEmptyItem(): RawMaterialModel {
    return {
      Item_Code: '',
      Item_Name: '',
      Category_Code: '',
      UOM_Code: '',
      Cost_Price: 0,
      Min_Stock_Alert: 5,
      Is_Active: 'A'
    };
  }

  loadDropdowns(): void {
    const getVal = (obj: any, key: string) => {
      if (!obj) return '';
      if (obj[key] !== undefined && obj[key] !== null) return obj[key];
      const target = key.toLowerCase();
      const found = Object.keys(obj).find(k => k.toLowerCase() === target);
      return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
    };

    this.uomService.getuom().subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        this.uomList = rawList.map((u: any) => ({
          UOM_Code: getVal(u, 'UOM_Code'),
          UOM_Name: getVal(u, 'UOM_Name')
        }));
        this.cdr.detectChanges();
      },
      error: () => {}
    });

    // Try Raw Category Service first
    this.rawCategoryService.getRawCategories('A').subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        if (rawList.length > 0) {
          this.categoryList = rawList.map((c: any) => ({
            Category_Code: getVal(c, 'Category_Code'),
            Category_Name: getVal(c, 'Category_Name')
          }));
          this.cdr.detectChanges();
        } else {
          this.loadFallbackCategories();
        }
      },
      error: () => {
        this.loadFallbackCategories();
      }
    });
  }

  private loadFallbackCategories(): void {
    const getVal = (obj: any, key: string) => {
      if (!obj) return '';
      if (obj[key] !== undefined && obj[key] !== null) return obj[key];
      const target = key.toLowerCase();
      const found = Object.keys(obj).find(k => k.toLowerCase() === target);
      return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
    };

    this.categoryService.getCategories().subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        this.categoryList = rawList.map((c: any) => ({
          Category_Code: getVal(c, 'Category_Code'),
          Category_Name: getVal(c, 'Category_Name')
        }));
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  loadItems(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.rawMaterialService.getItems('A').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          this.allItems = res.data || [];
          this.filterByCategory();
        } else {
          this.allItems = [];
          this.items = [];
          if (res && res.message) {
            this.toastService.show('error', res.message);
          }
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load raw materials: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  filterByCategory(): void {
    if (this.selectedCategoryFilter === 'ALL') {
      this.items = [...this.allItems];
    } else {
      this.items = this.allItems.filter((item: any) => {
        const catCode = item.Category_Code || item.category_Code || '';
        return catCode === this.selectedCategoryFilter;
      });
    }
    this.cdr.detectChanges();
  }

  mapToModel(row: any): RawMaterialModel {
    if (!row) return this.getEmptyItem();
    const get = (key: string) => {
      if (row[key] !== undefined && row[key] !== null) return row[key];
      const target = key.toLowerCase();
      const found = Object.keys(row).find(k => k.toLowerCase() === target);
      return (found && row[found] !== undefined && row[found] !== null) ? row[found] : '';
    };

    return {
      Item_Code: get('Item_Code') || '',
      Item_Name: get('Item_Name') || '',
      Category_Code: get('Category_Code') || '',
      UOM_Code: get('UOM_Code') || '',
      Cost_Price: Number(get('Cost_Price')) || 0,
      Min_Stock_Alert: Number(get('Min_Stock_Alert')) || 5,
      Is_Active: get('Is_Active') || 'A'
    };
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.currentItem = this.getEmptyItem();
    if (this.uomList.length > 0) {
      this.currentItem.UOM_Code = this.uomList[0].UOM_Code || this.uomList[0].uom_Code;
    }
    this.showModal = true;
    this.cdr.detectChanges();
  }

  openEditModal(row: any): void {
    this.isEditMode = true;
    this.currentItem = this.mapToModel(row);
    this.showModal = true;
    this.cdr.detectChanges();
  }

  closeModal(): void {
    this.showModal = false;
    this.currentItem = this.getEmptyItem();
    this.cdr.detectChanges();
  }

  saveItem(form: NgForm): void {
    if (form.invalid) {
      this.toastService.show('error', 'Please enter all mandatory fields.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.rawMaterialService.saveItem(this.currentItem).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Raw Material saved successfully.');
          this.closeModal();
          this.loadItems();
        } else {
          this.toastService.show('error', res.message || 'Error saving raw material.');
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
    this.itemToDelete = this.mapToModel(row);
    this.showDeleteModal = true;
    this.cdr.detectChanges();
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.itemToDelete = undefined;
  }

  confirmDelete(): void {
    if (!this.itemToDelete?.Item_Code) return;

    this.deleting = true;
    this.cdr.detectChanges();
    this.rawMaterialService.deleteItem(this.itemToDelete.Item_Code).subscribe({
      next: (res) => {
        this.deleting = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Raw Material deleted successfully.');
          this.closeDeleteModal();
          this.loadItems();
        } else {
          this.toastService.show('error', res.message || 'Failed to delete item.');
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

  toggleActiveState(event: any): void {
    this.currentItem.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
