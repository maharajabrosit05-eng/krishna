import { Routes } from '@angular/router';

// ===== MASTERS LAZY-LOADED ROUTES =====
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./masters-hub/masters-hub.component').then(m => m.MastersHubComponent),
    data: { title: 'Masters Hub' }
  },
  {
    path: '',
    loadComponent: () => import('./masters-layout.component').then(m => m.MastersLayoutComponent),
    children: [
      {
        path: 'branch',
        loadComponent: () => import('./branch/branch.component').then(m => m.BranchComponent),
        data: { title: 'Branch Master' }
      },
      {
        path: 'role',
        loadComponent: () => import('./role/role.component').then(m => m.RoleComponent),
        data: { title: 'Role Master' }
      },
      {
        path: 'category',
        loadComponent: () => import('./category/category.component').then(m => m.CategoryComponent),
        data: { title: 'Category Master' }
      },
      // {
      //   path: 'product-group',
      //   loadComponent: () => import('./product-group/product-group.component').then(m => m.ProductGroupComponent),
      //   data: { title: 'Product Group Master' }
      // },
      {
        path: 'expense',
        loadComponent: () => import('./expense/expense.component').then(m => m.ExpenseComponent),
        data: { title: 'Expense Master' }
      },
      {
        path: 'expense-entry',
        redirectTo: '/accounting/payment-voucher',
        pathMatch: 'full'
      },
      {
        path: 'employee',
        loadComponent: () => import('./employee/employee.component').then(m => m.EmployeeComponent),
        data: { title: 'Employee Master' }
      },
      {
        path: 'hsn-gst',
        loadComponent: () => import('./hsn-gst/hsn-gst.component').then(m => m.HsnGstComponent),
        data: { title: 'HSN/GST Master' }
      },
      {
        path: 'uom',
        loadComponent: () => import('./uom/uom.component').then(m => m.UomComponent),
        data: { title: 'UOM Master' }
      },
      {
        path: 'customer',
        loadComponent: () => import('./customer/customer.component').then(m => m.CustomerComponent),
        data: { title: 'Customer Master' }
      },
      /* Bakery Mode: Kitchen, Cooking Notes & Floor Table Master routes commented out
      {
        path: 'kitchen',
        loadComponent: () => import('./kitchen/kitchen.component').then(m => m.KitchenComponent),
        data: { title: 'Kitchen Master' }
      },
      */
      {
        path: 'tender',
        loadComponent: () => import('./tender/tender.component').then(m => m.TenderComponent),
        data: { title: 'Tender Master' }
      },
      /*
      {
        path: 'cooking-notes',
        loadComponent: () => import('./cooking-notes/cooking-notes.component').then(m => m.CookingNotesComponent),
        data: { title: 'Cooking Notes Master' }
      },
      {
        path: 'floor-table',
        loadComponent: () => import('./floor-table/floor-table.component').then(m => m.FloorTableComponent),
        data: { title: 'Floor Table Master' }
      },
      */
      {
        path: 'variant',
        loadComponent: () => import('./variant/variant.component').then(m => m.VariantComponent),
        data: { title: 'Variant Master' }
      },
      {
        path: 'product',
        loadComponent: () => import('./product/product.component').then(m => m.ProductComponent),
        data: { title: 'Product Master' }
      },
      {
        path: 'counter',
        loadComponent: () => import('./counter/counter.component').then(m => m.CounterComponent),
        data: { title: 'Counter Master' }
      },
      {
        path: 'printer',
        loadComponent: () => import('./printer/printer.component').then(m => m.PrinterComponent),
        data: { title: 'Printer Master' }
      },
       {
        path: 'rate-update',
        loadComponent: () => import('./rate-update/rate-update.component').then(m => m.RateUpdateComponent),
        data: { title: 'Rate Update Master' }
      },
      {
        path: 'barcode-update',
        loadComponent: () => import('./barcode-update/barcode-update.component').then(m => m.BarcodeUpdateComponent),
        data: { title: 'Barcode & Short Name Update' }
      },
      {
        path: 'product-transfer',
        loadComponent: () => import('./product-transfer/product-transfer.component').then(m => m.ProductTransferComponent),
        data: { title: 'Product Transfer / Branch Mapping' }
      },
      {
        path: 'role-access',
        loadComponent: () => import('./role-access/role-access.component').then(m => m.RoleAccessComponent),
        data: { title: 'Role Access Control' }
      }
    ]
  }
];
