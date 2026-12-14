import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pre-order.component').then(m => m.PreOrderComponent),
    data: {
      title: 'Pre-Order Management'
    }
  }
];
