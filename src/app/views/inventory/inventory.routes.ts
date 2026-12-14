import { Routes } from '@angular/router';

// ===== INVENTORY LAZY-LOADED ROUTES =====
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./inventory-hub/inventory-hub.component').then(m => m.InventoryHubComponent),
    data: { title: 'Inventory Hub' }
  },
  {
    path: '',
    loadComponent: () => import('./inventory-layout.component').then(m => m.InventoryLayoutComponent),
    children: [
      {
        path: 'supplier',
        loadComponent: () => import('./supplier/supplier.component').then(m => m.SupplierComponent),
        data: { title: 'Supplier Master' }
      },
      {
        path: 'raw-material',
        loadComponent: () => import('./raw-material/raw-material.component').then(m => m.RawMaterialComponent),
        data: { title: 'Raw Materials Master' }
      },
      {
        path: 'raw-category',
        loadComponent: () => import('./raw-category/raw-category.component').then(m => m.RawCategoryComponent),
        data: { title: 'Raw Material Categories' }
      },
      {
        path: 'purchase',
        loadComponent: () => import('./purchase/purchase.component').then(m => m.PurchaseComponent),
        data: { title: 'Purchase Inward (GRN)' }
      },
      {
        path: 'recipe',
        loadComponent: () => import('./recipe/recipe.component').then(m => m.RecipeComponent),
        data: { title: 'Recipe (BOM)' }
      },
      {
        path: 'production',
        loadComponent: () => import('./production/production.component').then(m => m.ProductionComponent),
        data: { title: 'Production Batch Entry' }
      },
      {
        path: 'wastage',
        loadComponent: () => import('./wastage/wastage.component').then(m => m.WastageComponent),
        data: { title: 'Wastage Entry' }
      },
      {
        path: 'adjustment',
        loadComponent: () => import('./adjustment/adjustment.component').then(m => m.StockAdjustmentComponent),
        data: { title: 'Stock Adjustment' }
      },
      {
        path: 'stock-ledger',
        loadComponent: () => import('./stock-ledger/stock-ledger.component').then(m => m.StockLedgerComponent),
        data: { title: 'Live Stock Ledger' }
      },
      {
        path: 'alerts',
        loadComponent: () => import('./alerts/alerts.component').then(m => m.AlertsComponent),
        data: { title: 'Low Stock Alerts' }
      },
      {
        path: 'valuation',
        loadComponent: () => import('./valuation/valuation.component').then(m => m.ValuationComponent),
        data: { title: 'Stock Valuation' }
      }
    ]
  }
];
