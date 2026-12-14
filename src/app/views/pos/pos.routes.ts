import { Routes } from '@angular/router';
import { authGuard } from '../../core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pos.component').then(m => m.PosComponent),
    canActivate: [authGuard],
    data: { title: 'POS Billing', viewMode: 'modern' }
  },
  {
    path: 'classic',
    loadComponent: () => import('./pos.component').then(m => m.PosComponent),
    canActivate: [authGuard],
    data: { title: 'Classic POS Billing', viewMode: 'classic' }
  }
];

