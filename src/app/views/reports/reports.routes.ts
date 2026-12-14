import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./reports-hub/reports-hub.component').then(m => m.ReportsHubComponent),
    data: { title: 'Reports Hub' }
  },
  {
    path: ':category',
    loadComponent: () => import('./report-subcategories/report-subcategories.component').then(m => m.ReportSubcategoriesComponent),
    data: { title: 'View Reports List' }
  },
  {
    path: ':category/:subcategoryId',
    loadComponent: () => import('./report-category/report-category.component').then(m => m.ReportCategoryComponent),
    data: { title: 'View Report' }
  }
];
