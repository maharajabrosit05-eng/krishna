import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ProductGroupService } from './product-group.service';
import { CategoryService } from '../category/category.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { ProductGroupRow } from './models/product-group.model';

@Component({
  selector: 'app-product-group',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent,
    FormKeyboardUxDirective,
    CommonPageHeaderComponent
  ],
  templateUrl: './product-group.component.html',
  styleUrls: ['./product-group.component.scss']
})
export class ProductGroupComponent implements OnInit, OnDestroy {
  groups: ProductGroupRow[] = [];
  categories: any[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentGroup: ProductGroupRow = {};
  groupToDelete: ProductGroupRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Group_Name', label: 'Group Name', sortable: true },
    { key: 'Category_Name', label: 'Category', sortable: true },
    { key: 'Display_Order', label: 'Display Order', sortable: true, alignment: 'center' },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private productGroupService: ProductGroupService,
    private categoryService: CategoryService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadInitialData();
  }

  ngOnDestroy(): void {
    if (this.fetchSubscription) {
      this.fetchSubscription.unsubscribe();
    }
  }

  loadInitialData(): void {
    this.loading = true;
    forkJoin({
      groups: this.productGroupService.getGroups(),
      categories: this.categoryService.getCategories()
    })
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          const rawGroups = res.groups?.data || [];
          this.groups = rawGroups.map((g: any, index: number) => ({
            ...g,
            sno: index + 1
          }));

          this.categories = (res.categories?.data || []).filter(
            (c: any) => c.Is_Active === 'A'
          );
        },
        error: (err) => {
          this.toastService.show('error', 'Failed to load Product Groups');
        }
      });
  }

  loadGroups(): void {
    this.loading = true;
    this.fetchSubscription = this.productGroupService
      .getGroups()
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          const raw = res?.data || [];
          this.groups = raw.map((g: any, index: number) => ({
            ...g,
            sno: index + 1
          }));
        },
        error: () => {
          this.toastService.show('error', 'Failed to load groups list');
        }
      });
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.currentGroup = {
      Group_Name: '',
      Category_Code: this.categories.length > 0 ? this.categories[0].Category_Code : '',
      Display_Order: 0,
      Is_Active: 'A'
    };
    this.showModal = true;
  }

  openEditModal(group: ProductGroupRow): void {
    this.isEditMode = true;
    this.currentGroup = { ...group };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
    this.currentGroup = {};
  }

  toggleActiveState(event: any): void {
    this.currentGroup.Is_Active = event.target.checked ? 'A' : 'D';
  }

  saveGroup(form: NgForm): void {
    if (form.invalid) {
      Object.keys(form.controls).forEach((k) => form.controls[k].markAsTouched());
      return;
    }

    this.saving = true;

    if (this.isEditMode) {
      this.productGroupService
        .updateGroup(this.currentGroup.Group_Code!, this.currentGroup)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.cdr.detectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            if (res.status) {
              this.toastService.show('success', res.message || 'Group updated successfully');
              this.closeModal();
              this.loadGroups();
            } else {
              this.toastService.show('error', res.message || 'Failed to update group');
            }
          },
          error: (err) => {
            this.toastService.show('error', err.error?.message || 'Server error while updating');
          }
        });
    } else {
      this.productGroupService
        .createGroup(this.currentGroup)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.cdr.detectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            if (res.status) {
              this.toastService.show('success', res.message || 'Group created successfully');
              this.closeModal();
              this.loadGroups();
            } else {
              this.toastService.show('error', res.message || 'Failed to create group');
            }
          },
          error: (err) => {
            this.toastService.show('error', err.error?.message || 'Server error while saving');
          }
        });
    }
  }

  openDeleteModal(group: ProductGroupRow): void {
    this.groupToDelete = group;
    this.showDeleteModal = true;
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.groupToDelete = null;
  }

  confirmDelete(): void {
    if (!this.groupToDelete?.Group_Code) return;

    this.deleting = true;
    this.productGroupService
      .deleteGroup(this.groupToDelete.Group_Code)
      .pipe(
        finalize(() => {
          this.deleting = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          if (res.status) {
            this.toastService.show('success', 'Group deleted successfully');
            this.closeDeleteModal();
            this.loadGroups();
          } else {
            this.toastService.show('error', res.message || 'Failed to delete group');
          }
        },
        error: () => {
          this.toastService.show('error', 'Server error while deleting group');
        }
      });
  }
}
