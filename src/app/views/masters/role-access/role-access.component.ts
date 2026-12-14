import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RoleAccessService } from './role-access.service';
import { ToastService } from '../../../shared/services/toast.service';
import { AuthService } from '../../../core/auth/auth.service';
import { RolePermissionItem } from './models/role-access.model';
import { BranchSettingsService } from '../../settings/branch-settings.service';
import { FeatureAccessService } from '../../../core/services/feature-access.service';

@Component({
    selector: 'app-role-access',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './role-access.component.html',
    styleUrls: ['./role-access.component.scss']
})
export class RoleAccessComponent implements OnInit, OnDestroy {
    private roleAccessService = inject(RoleAccessService);
    private toastService = inject(ToastService);
    private authService = inject(AuthService);
    private router = inject(Router);
    private cdr = inject(ChangeDetectorRef);
    private branchSettingsService = inject(BranchSettingsService);
    private featureAccessService = inject(FeatureAccessService);

    get isBakery(): boolean {
        return this.branchSettingsService.isBakeryMode();
    }

    roles: string[] = ['MANAGER', 'CASHIER', 'WAITER'];
    selectedRole: string = 'CASHIER';
    loading: boolean = false;
    saving: boolean = false;
    hasUnsavedChanges: boolean = false;
    lastSavedText: string = 'All changes auto-saved';
    private autoSaveTimer: any = null;

    permissions: RolePermissionItem[] = [];

    // Grouped Categories
    categoryKeys = [
        { key: 'DASHBOARD', title: '📊 Executive Dashboard', desc: 'Main revenue metrics and graphical charts' },
        { key: 'POS', title: '🛒 POS Billing Views & Actions', desc: 'Modern/Classic views, KOT taking, direct settlements, discounts & voids' },
        { key: 'MASTERS', title: '📦 Masters Access (Each Master Level)', desc: 'Product, Rate Update, Barcode, Table, Staff and Hardware masters' },
        { key: 'REPORTS', title: '📑 Reports Access (Each Report Level)', desc: 'Sales, Category, Item Sales, Shift Summary and Tax reports' },
        { key: 'SETTINGS', title: '⚙️ App Settings & Field-Level Access', desc: 'Receipt layout, Operations flags, Kitchen printers, and Theme settings' }
    ];

    ngOnInit(): void {
        // Strict Admin Protection: If not admin, bounce to /pos
        if (!this.authService.isAdmin()) {
            this.toastService.show('error', 'Unauthorized: Only Admin can manage Role Access Control.');
            this.router.navigate(['/pos']);
            return;
        }

        this.permissions = [];
        this.loadRoles();
        this.loadPermissions(this.selectedRole);
    }

    ngOnDestroy(): void {
        if (this.autoSaveTimer) {
            clearTimeout(this.autoSaveTimer);
        }
        if (this.hasUnsavedChanges) {
            this.executeAutoSave();
        }
    }

    loadRoles(): void {
        this.roleAccessService.getRoles().subscribe({
            next: (res: any) => {
                if (res?.status && res?.data?.length > 0) {
                    // ADMIN is the superuser — do not allow editing ADMIN permissions
                    this.roles = res.data.filter((r: string) => 
                        r.toUpperCase().trim() !== 'ADMIN' && r.toUpperCase().trim() !== 'CAPTAIN'
                    );
                }
                this.cdr.detectChanges();
            },
            error: () => {
                this.cdr.detectChanges();
            }
        });
    }

    selectRole(role: string): void {
        if (this.hasUnsavedChanges) {
            this.executeAutoSave(() => {
                this.switchRoleDirect(role);
            });
        } else {
            this.switchRoleDirect(role);
        }
    }

    private switchRoleDirect(role: string): void {
        this.selectedRole = role;
        this.permissions = [];
        this.loadPermissions(role);
    }

    loadPermissions(role: string): void {
        this.loading = true;
        this.cdr.detectChanges();

        this.roleAccessService.getPermissions(role).subscribe({
            next: (res: any) => {
                this.loading = false;
                if (res?.status && Array.isArray(res?.data)) {
                    this.permissions = res.data.map((item: any) => this.normalizePermission(item, role));

                    // Ensure TABLE_VIEW item exists in permissions list
                    const hasTableView = this.permissions.some(p => {
                        const mod = (p.Module_Key || '').toUpperCase();
                        const fld = (p.Field_Key || '').toUpperCase();
                        return mod === 'TABLE_VIEW' || fld === 'TABLE_VIEW';
                    });
                    if (!hasTableView) {
                        this.permissions.push({
                            Permission_Id: 0,
                            Role_Name: role,
                            Category_Key: 'POS',
                            Module_Key: 'POS_ACTIONS',
                            Field_Key: 'TABLE_VIEW',
                            Display_Name: 'Table View (Dine In Tables)',
                            Description: 'Enable dining table selection in counter mode',
                            Is_Allowed: false,
                            Display_Order: 9
                        });
                    }
                } else {
                    this.permissions = [];
                }
                this.hasUnsavedChanges = false;
                this.cdr.detectChanges();
            },
            error: () => {
                this.loading = false;
                this.permissions = [];
                this.hasUnsavedChanges = false;
                this.toastService.show('error', `Backend API connect aagavillai. Backend server-ai restart seiyavum.`);
                this.cdr.detectChanges();
            }
        });
    }

    private normalizePermission(raw: any, fallbackRole: string): RolePermissionItem {
        const get = (key: string, def: any = '') => {
            if (!raw) return def;
            const foundKey = Object.keys(raw).find(k => k.toLowerCase() === key.toLowerCase());
            return foundKey && raw[foundKey] !== undefined && raw[foundKey] !== null ? raw[foundKey] : def;
        };

        return {
            Permission_Id: Number(get('Permission_Id', 0)),
            Role_Name: get('Role_Name', fallbackRole),
            Category_Key: String(get('Category_Key', '')).toUpperCase().trim(),
            Module_Key: String(get('Module_Key', '')).toUpperCase().trim(),
            Field_Key: String(get('Field_Key', 'ACCESS')).toUpperCase().trim(),
            Display_Name: get('Display_Name', ''),
            Description: get('Description', ''),
            Is_Allowed: Boolean(get('Is_Allowed', false)),
            Display_Order: Number(get('Display_Order', 0)),
            Mode: String(get('Mode', 'ALL')).trim()
        };
    }

    getItemsByCategory(catKey: string): RolePermissionItem[] {
        const isBakery = this.branchSettingsService.isBakeryMode();
        return this.permissions.filter(p => {
            if ((p.Category_Key || '').toUpperCase().trim() !== catKey.toUpperCase().trim()) {
                return false;
            }
            // If in Bakery / Quick-serve mode, auto-hide all WithKOT items so Admin sees only Bakery-relevant fields
            if (isBakery && (p.Mode?.toUpperCase() === 'WITHKOT' || this.featureAccessService.isWithKotFeature(p.Module_Key))) {
                return false;
            }
            return true;
        });
    }

    onToggleItem(): void {
        this.hasUnsavedChanges = true;
        this.triggerDebouncedAutoSave();
        this.cdr.detectChanges();
    }

    setAllCategory(catKey: string, allowed: boolean): void {
        this.permissions.forEach(p => {
            if ((p.Category_Key || '').toUpperCase().trim() === catKey.toUpperCase().trim()) {
                p.Is_Allowed = allowed;
            }
        });
        this.hasUnsavedChanges = true;
        this.triggerDebouncedAutoSave();
        this.cdr.detectChanges();
    }

    setAllGlobal(allowed: boolean): void {
        this.permissions.forEach(p => p.Is_Allowed = allowed);
        this.hasUnsavedChanges = true;
        this.triggerDebouncedAutoSave();
        this.cdr.detectChanges();
    }

    private triggerDebouncedAutoSave(): void {
        if (this.autoSaveTimer) {
            clearTimeout(this.autoSaveTimer);
        }
        this.autoSaveTimer = setTimeout(() => {
            this.executeAutoSave();
        }, 600);
    }

    private executeAutoSave(onComplete?: () => void): void {
        if (!this.hasUnsavedChanges) {
            if (onComplete) onComplete();
            return;
        }

        const payload = {
            Role_Name: this.selectedRole,
            Updated_By: this.authService.userName || 'ADMIN',
            Permissions: this.permissions
        };

        this.roleAccessService.savePermissions(payload).subscribe({
            next: (res: any) => {
                if (res?.status) {
                    this.hasUnsavedChanges = false;
                    this.authService.loadRolePermissions(this.selectedRole);
                }
                this.cdr.detectChanges();
                if (onComplete) onComplete();
            },
            error: () => {
                if (onComplete) onComplete();
            }
        });
    }

    saveChanges(): void {
        this.saving = true;
        this.cdr.detectChanges();

        const payload = {
            Role_Name: this.selectedRole,
            Updated_By: this.authService.userName || 'ADMIN',
            Permissions: this.permissions
        };

        this.roleAccessService.savePermissions(payload).subscribe({
            next: (res: any) => {
                this.saving = false;
                this.hasUnsavedChanges = false;
                if (res?.status) {
                    this.authService.loadRolePermissions(this.selectedRole);
                    this.toastService.show('success', `Permissions for ${this.selectedRole} saved successfully!`);
                } else {
                    this.toastService.show('error', res?.message || 'Failed to save permissions.');
                }
                this.cdr.detectChanges();
            },
            error: (err: any) => {
                this.saving = false;
                this.toastService.show('error', err?.error?.message || 'Error saving permissions to database.');
                this.cdr.detectChanges();
            }
        });
    }

    goBack(): void {
        if (this.hasUnsavedChanges) {
            this.executeAutoSave(() => {
                this.router.navigate(['/masters']);
            });
        } else {
            this.router.navigate(['/masters']);
        }
    }
}
