import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { RoleService } from './role.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface RoleRow {
  sno?: number;
  Role_Id?: string;
  Role_Code?: string;
  Role_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-role',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './role.component.html',
  styleUrls: ['./role.component.scss']
})
export class RoleComponent implements OnInit, OnDestroy {
  roles: RoleRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentRole: RoleRow = {};
  roleToDelete: RoleRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Role_Name', label: 'Role Name', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private roleService: RoleService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchRoles();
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
  fetchRoles(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.roleService.getRoles()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data.data || [];
          this.roles = (list || [])
            .sort((a: RoleRow, b: RoleRow) => (parseInt(b.Role_Id || '0', 10) || 0) - (parseInt(a.Role_Id || '0', 10) || 0))
            .map((r: RoleRow, index: number) => ({
              ...r,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: () => {
          this.toastService.error('Role', 'Failed to load roles.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveRole(form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name check (case-insensitive)
    const nameExists = this.roles.some(
      r => r.Role_Name?.toLowerCase().trim() === this.currentRole.Role_Name?.toLowerCase().trim() && 
           r.Role_Code !== this.currentRole.Role_Code
    );
    if (nameExists) {
      this.toastService.error('Role', 'Role name already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentRole,
        Updated_By: 'admin',
        Updated_On: now
      };
      // Optimistic update
      const updatedItem = { ...payload };
      this.roles = this.roles.map(r => r.Role_Code === updatedItem.Role_Code ? updatedItem : r);
      this.safeDetectChanges();

      this.roleService.updateRole(payload.Role_Code!, payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: () => {
            this.toastService.success('Role', 'updated');
            this.closeModal();          // ✅ FIX - modal close MUTHALLA
            this.fetchRoles(true);      // ✅ FIX - fetch APPURAM
          },
          error: () => {
            this.toastService.error('Role');
            this.fetchRoles(); // Revert
          }
        });
    } else {
      const payload = {
        ...this.currentRole,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };
      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const tempId = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Role_Code: tempCode, Role_Id: tempId };
      this.roles = [optItem, ...this.roles].map((r: any, index: number) => ({
        ...r,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.roleService.createRole(payload)
        .pipe(
          finalize(() => {
            this.saving = false;
            this.safeDetectChanges();
          })
        )
        .subscribe({
          next: () => {
            this.toastService.success('Role', 'created');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentRole = { Is_Active: 'A' };          // ✅ FIX - modal close MUTHALLA
            this.fetchRoles(true);      // ✅ FIX - fetch APPURAM
          },
          error: () => {
            this.toastService.error('Role');
            this.fetchRoles(); // Revert
          }
        });
    }
  }

  // ===== API CALL SECTION (deactivate - soft delete via PUT, never DELETE) =====
  confirmDelete() {
    if (!this.roleToDelete?.Role_Code) return;
    this.deleting = true;

    // Optimistic update
    const targetCode = this.roleToDelete.Role_Code;
    this.roles = this.roles.filter(r => r.Role_Code !== targetCode);
    this.safeDetectChanges();

    const deactivationPayload = {
      ...this.roleToDelete,
      Is_Active: 'D',
      Updated_By: 'admin',
      Updated_On: new Date().toISOString()
    };

    this.roleService.deactivateRole(deactivationPayload)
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
          this.fetchRoles(true);        // ✅ FIX - fetch APPURAM
        },
        error: () => {
          this.toastService.error('Role', 'Failed to deactivate role.');
          this.fetchRoles(); // Revert
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentRole = { Is_Active: 'A' };
    this.showModal = true;
  }

  openEditModal(role: any) {
    this.isEditMode = true;
    this.currentRole = { ...role };
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentRole = {};
  }

  openDeleteModal(role: any) {
    this.roleToDelete = role;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.roleToDelete = null;
  }

  // ===== TOGGLE HELPERS =====
  toggleActiveState(event: any) {
    this.currentRole.Is_Active = event.target.checked ? 'A' : 'D';
  }
}