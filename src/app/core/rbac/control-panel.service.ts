import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, of, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { 
  SMARTPOS_FEATURE_CATALOG, 
  FeatureCategory, 
  getFlatCatalogForReconciliation 
} from './feature-catalog';

export interface TreePermissionItem {
  fieldKey: string;
  displayName: string;
  description: string;
  displayOrder: number;
  mode: string;
  isAllowed: boolean;
}

export interface TreePermissionModule {
  moduleKey: string;
  displayName: string;
  isAllowed: boolean;
  indeterminate: boolean;
  items: TreePermissionItem[];
}

export interface TreePermissionCategory {
  categoryKey: string;
  displayName: string;
  icon: string;
  isAllowed: boolean;
  indeterminate: boolean;
  modules: TreePermissionModule[];
}

@Injectable({
  providedIn: 'root'
})
export class ControlPanelService {
  private http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/controlpanel`;

  // =========================================================================
  // API CLIENT METHODS
  // =========================================================================

  /**
   * Fetch distinct active user roles
   */
  getRoles(): Observable<string[]> {
    return this.http.get<{ status: boolean; data: string[] }>(`${this.baseUrl}/roles`).pipe(
      map(res => (res && res.status && Array.isArray(res.data)) ? res.data : []),
      catchError(() => of([]))
    );
  }

  /**
   * Reconcile permissions for a role using the latest Code Feature Catalog
   */
  reconcileRolePermissions(roleName: string): Observable<TreePermissionCategory[]> {
    const catalogPayload = JSON.stringify(getFlatCatalogForReconciliation(roleName));
    
    return this.http.post<any>(`${this.baseUrl}/rbac/reconcile`, {
      roleName: roleName.toUpperCase().trim(),
      catalogJson: catalogPayload,
      updatedBy: 'Admin'
    }).pipe(
      map(res => {
        if (res && res.status && Array.isArray(res.data)) {
          return this.buildHierarchicalTree(res.data);
        }
        return this.buildHierarchicalTree([]);
      }),
      catchError(() => of(this.buildHierarchicalTree([])))
    );
  }

  /**
   * Bulk save permissions for a role in a single atomic transaction
   */
  saveRolePermissionsBatch(roleName: string, permissions: { Field_Key: string; Is_Allowed: boolean }[]): Observable<any> {
    const payload = JSON.stringify(permissions);
    return this.http.post<any>(`${this.baseUrl}/rbac/save-batch`, {
      roleName: roleName.toUpperCase().trim(),
      permissionsJson: payload,
      updatedBy: 'Admin'
    });
  }

  /**
   * Get all active branch settings (BILLING & DISPLAY)
   */
  getBranchSettings(branchCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/branch-settings/${branchCode}`).pipe(
      map(res => (res && res.status) ? res.data : {}),
      catchError(() => of({}))
    );
  }

  /**
   * Batch save branch settings
   */
  saveBranchSettings(branchCode: string, category: string, settings: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/branch-settings/${branchCode}`, {
      category: category.toUpperCase().trim(),
      settings,
      updatedBy: 'Admin'
    });
  }

  // =========================================================================
  // TREE CONSTRUCTION & TRI-STATE DSA ALGORITHMS
  // =========================================================================

  /**
   * Builds immediate default permission tree for a role directly from code catalog
   * Ensures instant 0ms initial render without waiting for server network
   */
  buildInitialTreeForRole(roleName: string): TreePermissionCategory[] {
    const rUpper = (roleName || '').toUpperCase().trim();
    const isAdmin = rUpper === 'ADMIN' || rUpper === 'OWNER';
    const tree: TreePermissionCategory[] = [];

    for (const cat of SMARTPOS_FEATURE_CATALOG) {
      const catNode: TreePermissionCategory = {
        categoryKey: cat.categoryKey,
        displayName: cat.displayName,
        icon: cat.icon,
        isAllowed: false,
        indeterminate: false,
        modules: []
      };

      for (const mod of cat.modules) {
        const modNode: TreePermissionModule = {
          moduleKey: mod.moduleKey,
          displayName: mod.displayName,
          isAllowed: false,
          indeterminate: false,
          items: []
        };

        for (const item of mod.items) {
          const isAllowed = isAdmin ? true : (item.defaultRoles ? item.defaultRoles.includes(rUpper) : item.defaultAllowed);
          modNode.items.push({
            fieldKey: item.fieldKey,
            displayName: item.displayName,
            description: item.description,
            displayOrder: item.displayOrder,
            mode: item.mode,
            isAllowed
          });
        }

        this.recalculateModuleState(modNode);
        catNode.modules.push(modNode);
      }

      this.recalculateCategoryState(catNode);
      tree.push(catNode);
    }

    return tree;
  }

  /**
   * Builds the N-Ary Permission Tree from DB flat records combined with the Code Catalog
   */
  buildHierarchicalTree(dbRecords: any[]): TreePermissionCategory[] {
    // 1. Create O(1) Lookup Map from DB state
    const dbMap = new Map<string, boolean>();
    for (const r of dbRecords) {
      const k = (r.Field_Key || '').toUpperCase().trim();
      if (k) {
        dbMap.set(k, !!r.Is_Allowed);
      }
    }

    // 2. Project Catalog into Tree with DB Is_Allowed values
    const tree: TreePermissionCategory[] = [];

    for (const cat of SMARTPOS_FEATURE_CATALOG) {
      const catNode: TreePermissionCategory = {
        categoryKey: cat.categoryKey,
        displayName: cat.displayName,
        icon: cat.icon,
        isAllowed: false,
        indeterminate: false,
        modules: []
      };

      for (const mod of cat.modules) {
        const modNode: TreePermissionModule = {
          moduleKey: mod.moduleKey,
          displayName: mod.displayName,
          isAllowed: false,
          indeterminate: false,
          items: []
        };

        for (const item of mod.items) {
          const keyUpper = item.fieldKey.toUpperCase().trim();
          // If in DB, use DB value; else default
          const isAllowed = dbMap.has(keyUpper) ? dbMap.get(keyUpper)! : item.defaultAllowed;

          modNode.items.push({
            fieldKey: item.fieldKey,
            displayName: item.displayName,
            description: item.description,
            displayOrder: item.displayOrder,
            mode: item.mode,
            isAllowed
          });
        }

        // Compute Tri-State for Module
        this.recalculateModuleState(modNode);
        catNode.modules.push(modNode);
      }

      // Compute Tri-State for Category
      this.recalculateCategoryState(catNode);
      tree.push(catNode);
    }

    return tree;
  }

  /**
   * Top-Down Cascade: Toggling a Category toggles all its modules & child items
   */
  toggleCategory(category: TreePermissionCategory, newValue: boolean): void {
    category.isAllowed = newValue;
    category.indeterminate = false;
    for (const mod of category.modules) {
      this.toggleModule(mod, newValue, false);
    }
    this.recalculateCategoryState(category);
  }

  /**
   * Top-Down Cascade: Toggling a Module toggles all its child items
   */
  toggleModule(mod: TreePermissionModule, newValue: boolean, recalculateParent: boolean = true): void {
    mod.isAllowed = newValue;
    mod.indeterminate = false;
    for (const item of mod.items) {
      item.isAllowed = newValue;
    }
  }

  /**
   * Bottom-Up Rollup: Toggling a single child item recomputes its parent Module & Category states
   */
  onItemToggled(category: TreePermissionCategory, mod: TreePermissionModule): void {
    this.recalculateModuleState(mod);
    this.recalculateCategoryState(category);
  }

  /**
   * Bottom-Up Rollup: Recalculates Module state (Checked, Unchecked, Indeterminate dash)
   */
  recalculateModuleState(mod: TreePermissionModule): void {
    const total = mod.items.length;
    if (total === 0) {
      mod.isAllowed = false;
      mod.indeterminate = false;
      return;
    }
    const allowedCount = mod.items.filter(i => i.isAllowed).length;
    if (allowedCount === total) {
      mod.isAllowed = true;
      mod.indeterminate = false;
    } else if (allowedCount === 0) {
      mod.isAllowed = false;
      mod.indeterminate = false;
    } else {
      mod.isAllowed = false;
      mod.indeterminate = true; // Shows dash (-)
    }
  }

  /**
   * Bottom-Up Rollup: Recalculates Category state (Checked, Unchecked, Indeterminate dash)
   */
  recalculateCategoryState(category: TreePermissionCategory): void {
    const allItems: TreePermissionItem[] = [];
    for (const m of category.modules) {
      allItems.push(...m.items);
    }
    const total = allItems.length;
    if (total === 0) {
      category.isAllowed = false;
      category.indeterminate = false;
      return;
    }
    const allowedCount = allItems.filter(i => i.isAllowed).length;
    if (allowedCount === total) {
      category.isAllowed = true;
      category.indeterminate = false;
    } else if (allowedCount === 0) {
      category.isAllowed = false;
      category.indeterminate = false;
    } else {
      category.isAllowed = false;
      category.indeterminate = true; // Shows dash (-)
    }
  }

  /**
   * Flatten the entire tree into a flat array of { Field_Key, Is_Allowed } ready for atomic batch save
   */
  extractFlatPermissionsForSave(tree: TreePermissionCategory[]): { Field_Key: string; Is_Allowed: boolean }[] {
    const list: { Field_Key: string; Is_Allowed: boolean }[] = [];
    for (const cat of tree) {
      for (const mod of cat.modules) {
        for (const item of mod.items) {
          list.push({
            Field_Key: item.fieldKey,
            Is_Allowed: item.isAllowed
          });
        }
      }
    }
    return list;
  }
}
