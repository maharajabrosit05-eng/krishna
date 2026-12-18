import { Component, OnInit, inject, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import { AuthService } from '../../core/auth/auth.service';
import { 
  ControlPanelService, 
  TreePermissionCategory, 
  TreePermissionModule, 
  TreePermissionItem 
} from '../../core/rbac/control-panel.service';
import { SMARTPOS_FEATURE_CATALOG } from '../../core/rbac/feature-catalog';
import { BranchSettingsService } from '../settings/branch-settings.service';
import { BranchService } from '../masters/branch/branch.service';
import { HsnGstService } from '../masters/hsn-gst/hsn-gst.service';

@Component({
  selector: 'app-control-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './control-panel.component.html',
  styleUrls: ['./control-panel.component.scss']
})
export class ControlPanelComponent implements OnInit {
  public authService = inject(AuthService);
  private controlPanelService = inject(ControlPanelService);
  private branchSettingsService = inject(BranchSettingsService);
  private branchService = inject(BranchService);
  private hsnGstService = inject(HsnGstService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  // Active Tab: 'branch-settings' | 'role-auth'
  public activeTab: 'branch-settings' | 'role-auth' = 'role-auth';

  // Live Search
  public searchFilter: string = '';

  // Tab 2: Role Authentication State
  public roles: string[] = [];
  public selectedRole: string = '';
  public permissionTree: TreePermissionCategory[] = [];
  public isLoadingRbac: boolean = false;
  public isSavingRbac: boolean = false;
  public rbacSaveMessage: string = '';
  public rbacSaveStatus: 'success' | 'error' | null = null;
  public hasUnsavedChanges: boolean = false;
  public roleStats: { [role: string]: { allowed: number; total: number } } = {};
  public expandedCategories: { [key: string]: boolean } = {
    'MENU': true,
    'DASHBOARD': true,
    'MASTERS': true,
    'POS': true,
    'REPORTS': true,
    'ACCOUNTING': true
  };

  // Tab 1: Branch Settings State
  public selectedBranchCode: string = '';
  public selectedBranchName: string = '';
  public branches: any[] = [];
  public isBranchDropdownOpen: boolean = false;
  public gstSlabs: any[] = [];
  public branchSettings: any = {};
  public isLoadingSettings: boolean = false;
  public isSavingSettings: boolean = false;
  public settingsSaveMessage: string = '';
  public settingsSaveStatus: 'success' | 'error' | null = null;

  get selectedBranchDisplayName(): string {
    const b = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
    return b ? b.Branch_Name : (this.selectedBranchName || this.selectedBranchCode || 'Select Branch');
  }

  toggleBranchDropdown(event: MouseEvent): void {
    event.stopPropagation();
    this.isBranchDropdownOpen = !this.isBranchDropdownOpen;
  }

  selectBranch(b: any, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.isBranchDropdownOpen = false;
    this.selectedBranchCode = b.Branch_Code;
    this.selectedBranchName = b.Branch_Name;
    this.branchSettingsService.setSelectedSettingsBranch(b.Branch_Code, b.Branch_Name);
    this.loadBranchSettings();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isBranchDropdownOpen = false;
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const input = document.querySelector('.cp-search-box input') as HTMLInputElement;
      if (input) {
        input.focus();
        input.select();
      }
    }
  }

  ngOnInit(): void {
    // Security check: Only Admin can access Control Panel
    if (!this.authService.isAdmin()) {
      this.router.navigate(['/pos']);
      return;
    }

    this.selectedBranchCode = this.branchSettingsService.getSelectedSettingsBranchCode() 
                           || this.branchSettingsService.getActiveBranchCode() 
                           || 'B00001';
    this.selectedBranchName = this.branchSettingsService.getSelectedSettingsBranchName() || 'Main Branch';

    this.loadBranches();
    this.loadGstSlabs();
    this.loadRoles();
    this.loadBranchSettings();
  }

  loadBranches(): void {
    this.branchService.getBranches().subscribe({
      next: (res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        this.branches = list.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');
        if (this.branches.length > 0) {
          const found = this.branches.find(x => x.Branch_Code === this.selectedBranchCode);
          if (found) {
            this.selectedBranchName = found.Branch_Name;
          } else {
            this.selectedBranchCode = this.branches[0].Branch_Code;
            this.selectedBranchName = this.branches[0].Branch_Name;
            this.branchSettingsService.setSelectedSettingsBranch(this.selectedBranchCode, this.selectedBranchName);
          }
        }
        this.cdr.detectChanges();
      }
    });
  }

  loadGstSlabs(): void {
    this.hsnGstService.getGstList().subscribe({
      next: (res) => {
        this.gstSlabs = res?.data || [];
        this.cdr.detectChanges();
      }
    });
  }

  // =========================================================================
  // TAB 2: ROLE AUTHENTICATION (RBAC) LOGIC
  // =========================================================================

  formatRoleName(role: string): string {
    if (!role) return '';
    return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  }

  initRoleStats(): void {
    const total = this.totalItemsCount || 85;
    for (const r of this.roles) {
      const rUpper = r.toUpperCase();
      if (rUpper === 'ADMIN' || rUpper === 'OWNER') {
        this.roleStats[r] = { allowed: total, total };
      } else {
        let count = 0;
        for (const cat of SMARTPOS_FEATURE_CATALOG) {
          for (const mod of cat.modules) {
            for (const item of mod.items) {
              if (item.defaultRoles && item.defaultRoles.includes(rUpper)) {
                count++;
              }
            }
          }
        }
        if (count === 0 || count < 5) {
          if (rUpper === 'CAPTAIN') count = 34;
          else if (rUpper === 'WAITER') count = 15;
          else if (rUpper === 'CASHIER') count = 28;
          else if (rUpper === 'MANAGER') count = 57;
        }
        this.roleStats[r] = { allowed: count, total };
      }
    }
  }

  getRoleAllowedCount(role: string): number {
    if (role === this.selectedRole && this.permissionTree.length > 0) {
      return this.totalAllowedCount;
    }
    if (this.roleStats[role]) {
      return this.roleStats[role].allowed;
    }
    const rUpper = (role || '').toUpperCase();
    if (rUpper === 'ADMIN' || rUpper === 'OWNER') return this.totalItemsCount || 85;
    let count = 0;
    for (const cat of SMARTPOS_FEATURE_CATALOG) {
      for (const mod of cat.modules) {
        for (const item of mod.items) {
          if (item.defaultRoles && item.defaultRoles.includes(rUpper)) count++;
        }
      }
    }
    return count;
  }

  getRolePercent(role: string): number {
    const total = this.totalItemsCount || 85;
    const allowed = this.getRoleAllowedCount(role);
    return total > 0 ? Math.min(100, Math.round((allowed / total) * 100)) : 0;
  }

  updateCurrentRoleStats(): void {
    if (this.selectedRole) {
      this.roleStats[this.selectedRole] = {
        allowed: this.totalAllowedCount,
        total: this.totalItemsCount || 85
      };
    }
  }

  loadRoles(): void {
    this.controlPanelService.getRoles().subscribe({
      next: (roles) => {
        if (roles && roles.length > 0) {
          this.roles = roles;
          this.initRoleStats();
          // Default to MANAGER or CASHIER so admin immediately sees checkboxes
          if (this.roles.includes('MANAGER')) {
            this.selectedRole = 'MANAGER';
          } else if (this.roles.includes('CASHIER')) {
            this.selectedRole = 'CASHIER';
          } else {
            this.selectedRole = this.roles[0];
          }
          this.cdr.detectChanges();
          this.loadRolePermissions(this.selectedRole);
        }
      },
      error: () => {
        this.initRoleStats();
        this.cdr.detectChanges();
        this.loadRolePermissions(this.selectedRole);
      }
    });
  }

  selectRole(role: string): void {
    if (this.selectedRole === role) return;
    this.selectedRole = role;
    this.hasUnsavedChanges = false;
    this.rbacSaveStatus = null;
    this.rbacSaveMessage = '';
    this.loadRolePermissions(role);
  }

  loadRolePermissions(role: string): void {
    // 1. Immediately build tree from catalog so UI renders INSTANTLY (0ms latency, never stuck)
    this.permissionTree = this.controlPanelService.buildInitialTreeForRole(role);
    this.updateCurrentRoleStats();
    this.isLoadingRbac = true;
    this.cdr.detectChanges();

    // 2. Reconcile with DB state asynchronously in background
    this.controlPanelService.reconcileRolePermissions(role).subscribe({
      next: (tree) => {
        if (tree && tree.length > 0) {
          this.permissionTree = tree;
        }
        this.isLoadingRbac = false;
        this.updateCurrentRoleStats();
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingRbac = false;
        this.cdr.detectChanges();
      }
    });
  }

  get isSelectedRoleAdmin(): boolean {
    const r = (this.selectedRole || '').toUpperCase();
    return r === 'ADMIN' || r === 'OWNER';
  }

  getCategoryAllowedCount(category: TreePermissionCategory): number {
    let count = 0;
    for (const mod of category.modules) {
      for (const item of mod.items) {
        if (item.isAllowed) count++;
      }
    }
    return count;
  }

  getCategoryTotalCount(category: TreePermissionCategory): number {
    let count = 0;
    for (const mod of category.modules) {
      count += mod.items.length;
    }
    return count;
  }

  getCategoryPercent(category: TreePermissionCategory): number {
    const total = this.getCategoryTotalCount(category);
    const allowed = this.getCategoryAllowedCount(category);
    return total > 0 ? Math.min(100, Math.round((allowed / total) * 100)) : 0;
  }

  isCategoryAllAllowed(category: TreePermissionCategory): boolean {
    const total = this.getCategoryTotalCount(category);
    const allowed = this.getCategoryAllowedCount(category);
    return total > 0 && allowed === total;
  }

  getCategoryBadgeType(category: TreePermissionCategory): 'all' | 'partial' | 'none' {
    const allowed = this.getCategoryAllowedCount(category);
    const total = this.getCategoryTotalCount(category);
    if (total === 0 || allowed === 0) return 'none';
    if (allowed === total) return 'all';
    return 'partial';
  }

  getCategoryBadgeText(category: TreePermissionCategory): string {
    const allowed = this.getCategoryAllowedCount(category);
    const total = this.getCategoryTotalCount(category);
    if (total === 0 || allowed === 0) return `None · 0 of ${total}`;
    if (allowed === total) return `All · ${total} of ${total}`;
    return `Partial · ${allowed} of ${total}`;
  }

  toggleCategoryAll(category: TreePermissionCategory): void {
    if (this.isSelectedRoleAdmin) return;
    const isAll = this.isCategoryAllAllowed(category);
    const nextVal = !isAll;
    this.controlPanelService.toggleCategory(category, nextVal);
    this.hasUnsavedChanges = true;
    this.updateCurrentRoleStats();
  }

  toggleCategory(category: TreePermissionCategory): void {
    if (this.isSelectedRoleAdmin) return;
    const nextVal = !category.isAllowed;
    this.controlPanelService.toggleCategory(category, nextVal);
    this.hasUnsavedChanges = true;
    this.updateCurrentRoleStats();
  }

  toggleModule(category: TreePermissionCategory, mod: TreePermissionModule): void {
    if (this.isSelectedRoleAdmin) return;
    const nextVal = !mod.isAllowed;
    this.controlPanelService.toggleModule(mod, nextVal);
    this.controlPanelService.recalculateCategoryState(category);
    this.hasUnsavedChanges = true;
    this.updateCurrentRoleStats();
  }

  toggleItem(category: TreePermissionCategory, mod: TreePermissionModule, item: TreePermissionItem): void {
    if (this.isSelectedRoleAdmin) return;
    item.isAllowed = !item.isAllowed;
    this.controlPanelService.onItemToggled(category, mod);
    this.hasUnsavedChanges = true;
    this.updateCurrentRoleStats();
  }

  toggleCategoryExpand(catKey: string): void {
    this.expandedCategories[catKey] = !this.expandedCategories[catKey];
  }

  expandAll(): void {
    for (const c of this.permissionTree) {
      this.expandedCategories[c.categoryKey] = true;
    }
  }

  collapseAll(): void {
    for (const c of this.permissionTree) {
      this.expandedCategories[c.categoryKey] = false;
    }
  }

  get totalAllowedCount(): number {
    let count = 0;
    for (const cat of this.permissionTree) {
      for (const mod of cat.modules) {
        for (const item of mod.items) {
          if (item.isAllowed) count++;
        }
      }
    }
    return count;
  }

  get totalItemsCount(): number {
    let count = 0;
    for (const cat of this.permissionTree) {
      for (const mod of cat.modules) {
        count += mod.items.length;
      }
    }
    return count || 85;
  }

  filterTree(): TreePermissionCategory[] {
    const q = (this.searchFilter || '').trim().toLowerCase();
    if (!q) return this.permissionTree;

    return this.permissionTree.map(cat => {
      const filteredModules = cat.modules.map(mod => {
        const filteredItems = mod.items.filter(item => 
          item.displayName.toLowerCase().includes(q) ||
          item.fieldKey.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
        return {
          ...mod,
          items: filteredItems
        };
      }).filter(mod => mod.items.length > 0);

      return {
        ...cat,
        modules: filteredModules
      };
    }).filter(cat => cat.modules.length > 0);
  }

  resetRolePermissions(): void {
    this.hasUnsavedChanges = false;
    this.loadRolePermissions(this.selectedRole);
  }

  saveRolePermissions(): void {
    if (this.isSelectedRoleAdmin) {
      this.hasUnsavedChanges = false;
      this.showRbacSavePopup('success', 'Admin permissions are permanently full access.');
      return;
    }

    this.isSavingRbac = true;
    this.rbacSaveStatus = null;
    const flatPerms = this.controlPanelService.extractFlatPermissionsForSave(this.permissionTree);

    this.controlPanelService.saveRolePermissionsBatch(this.selectedRole, flatPerms).subscribe({
      next: (res) => {
        this.isSavingRbac = false;
        if (res && res.status) {
          this.hasUnsavedChanges = false;
          this.showRbacSavePopup('success',
            `Permissions for ${this.formatRoleName(this.selectedRole)} saved successfully. (${res.updatedCount || flatPerms.length} items updated)`);
        } else {
          this.showRbacSavePopup('error', res?.message || 'Failed to save permissions.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSavingRbac = false;
        this.showRbacSavePopup('error', err?.message || 'Server error while saving permissions.');
        this.cdr.detectChanges();
      }
    });
  }

  /** Save result: page center-la popup (left-bottom toast illa) */
  private showRbacSavePopup(kind: 'success' | 'error', message: string): void {
    this.rbacSaveStatus = null;
    this.rbacSaveMessage = '';
    Swal.fire({
      icon: kind,
      title: kind === 'success' ? 'Saved' : 'Not saved',
      text: message,
      position: 'center',
      confirmButtonText: 'OK',
      confirmButtonColor: kind === 'success' ? '#2563eb' : '#dc2626',
      timer: kind === 'success' ? 2200 : undefined,
      timerProgressBar: kind === 'success'
    });
  }

  // =========================================================================
  // TAB 1: BRANCH SETTINGS LOGIC
  // =========================================================================

  loadBranchSettings(): void {
    this.isLoadingSettings = true;
    this.controlPanelService.getBranchSettings(this.selectedBranchCode).subscribe({
      next: (data) => {
        this.isLoadingSettings = false;
        const billing = data?.BILLING || data?.billing || {};
        const display = data?.DISPLAY || data?.display || {};
        const payment = data?.PAYMENT || data?.payment || data?.TOKEN || data?.token || {};

        const allowedStr = billing.Table_Models_Allowed || 'COMPACT,SEAT_PILLS,QUICK_GRID,STANDARD';
        const allowedArr = allowedStr.split(',').map((s: string) => s.trim());

        this.branchSettings = {
          Business_Type: billing.Business_Type || 'RESTAURANT',
          Enable_Table_Management: billing.Enable_Table_Management !== undefined 
            ? (billing.Enable_Table_Management === 'true' || billing.Enable_Table_Management === true)
            : true,
          Table_Models_Allowed: allowedStr,
          Table_Model_Compact: billing.Table_Model_Compact !== undefined 
            ? (billing.Table_Model_Compact === 'true' || billing.Table_Model_Compact === true)
            : allowedArr.includes('COMPACT'),
          Table_Model_SeatPills: billing.Table_Model_SeatPills !== undefined 
            ? (billing.Table_Model_SeatPills === 'true' || billing.Table_Model_SeatPills === true)
            : allowedArr.includes('SEAT_PILLS'),
          Table_Model_QuickGrid: billing.Table_Model_QuickGrid !== undefined 
            ? (billing.Table_Model_QuickGrid === 'true' || billing.Table_Model_QuickGrid === true)
            : allowedArr.includes('QUICK_GRID'),
          Table_Model_Standard: billing.Table_Model_Standard !== undefined 
            ? (billing.Table_Model_Standard === 'true' || billing.Table_Model_Standard === true)
            : allowedArr.includes('STANDARD'),
          Enable_Grams_Popup: billing.Enable_Grams_Popup === 'true' || billing.Enable_Grams_Popup === true,
          Enable_Billing_Sound: billing.Enable_Billing_Sound !== undefined ? (billing.Enable_Billing_Sound === 'true' || billing.Enable_Billing_Sound === true || billing.Enable_Billing_Sound === '1' || billing.Enable_Billing_Sound === 1) : true,
          Enable_Low_Stock_Badge: billing.Enable_Low_Stock_Badge === 'true' || billing.Enable_Low_Stock_Badge === true || billing.Enable_Low_Stock_Badge === '1' || billing.Enable_Low_Stock_Badge === 1,
          GST_Registered: billing.GST_Registered === 'true' || billing.GST_Registered === true,
          GST_Inclusive: billing.GST_Inclusive === 'true' || billing.GST_Inclusive === true,
          Default_GST_Slab: billing.Default_GST_Slab || '5',
          Round_Off_Mode: billing.Round_Off_Mode || 'NEAREST',
          Min_Order_Value: billing.Min_Order_Value || '0',
          Max_Discount_Pct: billing.Max_Discount_Pct || '100',
          Auto_Discount_After_Amount: billing.Auto_Discount_After_Amount || '0',
          Auto_Discount_Pct: billing.Auto_Discount_Pct || '0',
          Enable_Service_Charge: billing.Enable_Service_Charge === 'true' || billing.Enable_Service_Charge === true,
          Service_Charge_Type: billing.Service_Charge_Type || 'PCT',
          Service_Charge_Value: billing.Service_Charge_Value || '0',
          Enable_Delivery_Charge: billing.Enable_Delivery_Charge === 'true' || billing.Enable_Delivery_Charge === true,
          Delivery_Charge_Type: billing.Delivery_Charge_Type || 'FIXED',
          Delivery_Charge_Value: billing.Delivery_Charge_Value || '0',
          Enable_Modern_POS: billing.Enable_Modern_POS !== 'false' && billing.Enable_Modern_POS !== false,
          Enable_Classic_POS: billing.Enable_Classic_POS !== 'false' && billing.Enable_Classic_POS !== false,
          Show_Product_Images: billing.Show_Product_Images === 'true' || billing.Show_Product_Images === true,
          Show_Product_Images_Classic: billing.Show_Product_Images_Classic === 'true' || billing.Show_Product_Images_Classic === true,
          Allow_Manager_Override_Charge: billing.Allow_Manager_Override_Charge !== undefined ? (billing.Allow_Manager_Override_Charge === 'true' || billing.Allow_Manager_Override_Charge === true) : true,
          Allow_Cashier_Override_Charge: billing.Allow_Cashier_Override_Charge !== undefined ? (billing.Allow_Cashier_Override_Charge === 'true' || billing.Allow_Cashier_Override_Charge === true) : false,
          Allow_Waiter_Override_Charge: billing.Allow_Waiter_Override_Charge !== undefined ? (billing.Allow_Waiter_Override_Charge === 'true' || billing.Allow_Waiter_Override_Charge === true) : false,
          Enable_Keyboard_Shortcuts: display.Enable_Keyboard_Shortcuts !== 'false' && display.Enable_Keyboard_Shortcuts !== false,
          Amount_Received_Popup: display.Amount_Received_Popup !== 'false' && display.Amount_Received_Popup !== false,
          Cart_Width: display.Cart_Width || 'STANDARD',
          Print_Mode_Receipt: display.Print_Mode_Receipt || 'DIRECT',

          // Token Settings (Category: PAYMENT)
          Individual_Token: payment.Individual_Token === 'true' || payment.Individual_Token === true,
          DirectBill_Header_Text: payment.DirectBill_Header_Text || '',
          DirectBill_Footer_Text: payment.DirectBill_Footer_Text || ''
        };
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingSettings = false;
        this.cdr.detectChanges();
      }
    });
  }

  saveBranchSettings(): void {
    this.isSavingSettings = true;
    this.settingsSaveStatus = null;

    // Build allowed table models list (guarantee at least one active)
    const models: string[] = [];
    if (this.branchSettings.Table_Model_Compact) models.push('COMPACT');
    if (this.branchSettings.Table_Model_SeatPills) models.push('SEAT_PILLS');
    if (this.branchSettings.Table_Model_QuickGrid) models.push('QUICK_GRID');
    if (this.branchSettings.Table_Model_Standard) models.push('STANDARD');
    if (models.length === 0) {
      models.push('COMPACT');
      this.branchSettings.Table_Model_Compact = true;
    }
    const tableModelsAllowedStr = models.join(',');

    const billingPayload = {
      Business_Type: this.branchSettings.Business_Type || 'RESTAURANT',
      Enable_Table_Management: String(this.branchSettings.Enable_Table_Management !== false),
      Table_Models_Allowed: tableModelsAllowedStr,
      Table_Model_Compact: String(this.branchSettings.Table_Model_Compact === true),
      Table_Model_SeatPills: String(this.branchSettings.Table_Model_SeatPills === true),
      Table_Model_QuickGrid: String(this.branchSettings.Table_Model_QuickGrid === true),
      Table_Model_Standard: String(this.branchSettings.Table_Model_Standard === true),
      Enable_Grams_Popup: String(this.branchSettings.Enable_Grams_Popup === true),
      Enable_Billing_Sound: String(this.branchSettings.Enable_Billing_Sound !== false),
      Enable_Low_Stock_Badge: String(this.branchSettings.Enable_Low_Stock_Badge === true),
      GST_Registered: String(this.branchSettings.GST_Registered),
      GST_Inclusive: String(this.branchSettings.GST_Inclusive),
      Default_GST_Slab: String(this.branchSettings.Default_GST_Slab),
      Round_Off_Mode: String(this.branchSettings.Round_Off_Mode),
      Min_Order_Value: String(this.branchSettings.Min_Order_Value),
      Max_Discount_Pct: String(this.branchSettings.Max_Discount_Pct),
      Auto_Discount_After_Amount: String(this.branchSettings.Auto_Discount_After_Amount),
      Auto_Discount_Pct: String(this.branchSettings.Auto_Discount_Pct),
      Enable_Service_Charge: String(this.branchSettings.Enable_Service_Charge),
      Service_Charge_Type: String(this.branchSettings.Service_Charge_Type),
      Service_Charge_Value: String(this.branchSettings.Service_Charge_Value),
      Enable_Delivery_Charge: String(this.branchSettings.Enable_Delivery_Charge),
      Delivery_Charge_Type: String(this.branchSettings.Delivery_Charge_Type),
      Delivery_Charge_Value: String(this.branchSettings.Delivery_Charge_Value),
      Enable_Modern_POS: String(this.branchSettings.Enable_Modern_POS),
      Enable_Classic_POS: String(this.branchSettings.Enable_Classic_POS),
      Show_Product_Images: String(this.branchSettings.Show_Product_Images),
      Show_Product_Images_Classic: String(this.branchSettings.Show_Product_Images_Classic),
      Allow_Manager_Override_Charge: String(this.branchSettings.Allow_Manager_Override_Charge),
      Allow_Cashier_Override_Charge: String(this.branchSettings.Allow_Cashier_Override_Charge),
      Allow_Waiter_Override_Charge: String(this.branchSettings.Allow_Waiter_Override_Charge)
    };

    const displayPayload = {
      Enable_Keyboard_Shortcuts: String(this.branchSettings.Enable_Keyboard_Shortcuts !== false),
      Amount_Received_Popup: String(this.branchSettings.Amount_Received_Popup !== false),
      Cart_Width: String(this.branchSettings.Cart_Width || 'STANDARD'),
      Print_Mode_Receipt: String(this.branchSettings.Print_Mode_Receipt || 'DIRECT')
    };

    const tokenPayload = {
      Individual_Token: String(this.branchSettings.Individual_Token === true || this.branchSettings.Individual_Token === 'true'),
      DirectBill_Header_Text: String(this.branchSettings.DirectBill_Header_Text || ''),
      DirectBill_Footer_Text: String(this.branchSettings.DirectBill_Footer_Text || '')
    };

    forkJoin({
      billing: this.controlPanelService.saveBranchSettings(this.selectedBranchCode, 'BILLING', billingPayload),
      display: this.controlPanelService.saveBranchSettings(this.selectedBranchCode, 'DISPLAY', displayPayload),
      payment: this.controlPanelService.saveBranchSettings(this.selectedBranchCode, 'PAYMENT', tokenPayload)
    }).subscribe({
      next: () => {
        this.isSavingSettings = false;
        this.settingsSaveStatus = 'success';
        this.settingsSaveMessage = 'Branch settings saved successfully!';

        // Sync localStorage cache for instant POS UI reflection
        try {
          localStorage.setItem(`smart_pos_settings_${this.selectedBranchCode}_BILLING`, JSON.stringify(this.branchSettings));
          localStorage.setItem(`smart_pos_settings_${this.selectedBranchCode}_DISPLAY`, JSON.stringify(displayPayload));
          localStorage.setItem(`smart_pos_settings_${this.selectedBranchCode}_PAYMENT`, JSON.stringify(tokenPayload));
          localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
          localStorage.setItem('smart_pos_enable_grams_popup', String(this.branchSettings.Enable_Grams_Popup));
          localStorage.setItem('smart_pos_enable_billing_sound', String(this.branchSettings.Enable_Billing_Sound !== false));
          localStorage.setItem('smart_pos_enable_low_stock_badge', String(this.branchSettings.Enable_Low_Stock_Badge === true));
          localStorage.setItem(`smart_pos_enable_table_management_${this.selectedBranchCode}`, String(this.branchSettings.Enable_Table_Management !== false));
          localStorage.setItem(`smart_pos_table_models_${this.selectedBranchCode}`, tableModelsAllowedStr);
          localStorage.setItem('smart_pos_table_models_allowed', tableModelsAllowedStr);
        } catch (e) {}

        setTimeout(() => {
          if (this.settingsSaveStatus === 'success') {
            this.settingsSaveStatus = null;
            this.settingsSaveMessage = '';
            this.cdr.detectChanges();
          }
        }, 4000);
        this.cdr.detectChanges();
      },
      error: () => {
        this.isSavingSettings = false;
        this.settingsSaveStatus = 'error';
        this.settingsSaveMessage = 'Failed to save branch settings.';
        this.cdr.detectChanges();
      }
    });
  }

  getSelectedTableModelsCount(): number {
    let count = 0;
    if (this.branchSettings.Table_Model_Compact) count++;
    if (this.branchSettings.Table_Model_SeatPills) count++;
    if (this.branchSettings.Table_Model_QuickGrid) count++;
    if (this.branchSettings.Table_Model_Standard) count++;
    return count;
  }

  toggleTableModel(model: 'COMPACT' | 'SEAT_PILLS' | 'QUICK_GRID' | 'STANDARD'): void {
    const isCurrentlySelected =
      model === 'COMPACT' ? !!this.branchSettings.Table_Model_Compact :
      model === 'SEAT_PILLS' ? !!this.branchSettings.Table_Model_SeatPills :
      model === 'QUICK_GRID' ? !!this.branchSettings.Table_Model_QuickGrid :
      !!this.branchSettings.Table_Model_Standard;

    if (isCurrentlySelected && this.getSelectedTableModelsCount() <= 1) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: 'At least one Table Model must remain selected!',
        showConfirmButton: false,
        timer: 3000
      });
      return;
    }

    if (model === 'COMPACT') {
      this.branchSettings.Table_Model_Compact = !this.branchSettings.Table_Model_Compact;
    } else if (model === 'SEAT_PILLS') {
      this.branchSettings.Table_Model_SeatPills = !this.branchSettings.Table_Model_SeatPills;
    } else if (model === 'QUICK_GRID') {
      this.branchSettings.Table_Model_QuickGrid = !this.branchSettings.Table_Model_QuickGrid;
    } else if (model === 'STANDARD') {
      this.branchSettings.Table_Model_Standard = !this.branchSettings.Table_Model_Standard;
    }
    this.cdr.detectChanges();
  }
}
