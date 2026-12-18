import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full'
  },
  {
    path: '',
    loadComponent: () => import('./layout').then(m => m.DefaultLayoutComponent),
    canActivate: [authGuard],
    data: {
      title: 'Home'
    },
    children: [
      {
        // Login aanadhum varra Home (sidebar layout-kulla): branch details + POS / Classic view select
        path: 'home',
        loadComponent: () => import('./views/home/home.component').then(m => m.HomeComponent),
        data: { title: 'Home' }
      },
      {
        path: 'dashboard',
        loadChildren: () => import('./views/dashboard/routes').then((m) => m.routes)
      },
      {
        path: 'masters',
        loadChildren: () => import('./views/masters/masters.routes').then((m) => m.routes)
      },
      {
        path: 'inventory',
        loadChildren: () => import('./views/inventory/inventory.routes').then((m) => m.routes)
      },
      {
        path: 'settings',
        loadChildren: () => import('./views/settings/settings.routes').then((m) => m.routes)
      },
      {
        path: 'print-studio',
        loadChildren: () => import('./views/print-studio/print-studio.routes').then((m) => m.routes)
      },
      {
        path: 'control-panel',
        loadChildren: () => import('./views/control-panel/control-panel.routes').then((m) => m.routes)
      },
      {
        path: 'reports',
        loadChildren: () => import('./views/reports/reports.routes').then((m) => m.routes)
      },
      {
        path: 'accounting',
        loadChildren: () => import('./views/accounting/accounting.routes').then((m) => m.routes)
      },
      {
        path: 'pre-order',
        loadChildren: () => import('./views/pre-order/pre-order.routes').then((m) => m.routes)
      },
      {
        path: 'app-settings',
        loadChildren: () => import('./views/app-settings/app-settings.routes').then((m) => m.routes)
      }
    ]
  },
  {
    path: '404',
    loadComponent: () => import('./views/pages/page404/page404.component').then(m => m.Page404Component),
    data: {
      title: 'Page 404'
    }
  },
  {
    path: '500',
    loadComponent: () => import('./views/pages/page500/page500.component').then(m => m.Page500Component),
    data: {
      title: 'Page 500'
    }
  },
  {
    path: 'login',
    loadComponent: () => import('./views/pages/login/login.component').then(m => m.LoginComponent),
    data: {
      title: 'Login Page'
    }
  },
  {
    path: 'register',
    loadComponent: () => import('./views/pages/register/register.component').then(m => m.RegisterComponent),
    data: {
      title: 'Register Page'
    }
  },
  {
    path: 'pos',
    loadChildren: () => import('./views/pos/pos.routes').then((m) => m.routes),
    canActivate: [authGuard],
    data: { title: 'POS Billing' }
  },
  /* Bakery Mode: Kitchen Display System route commented out
  {
    path: 'settings/kds-display',
    loadComponent: () => import('./views/settings/kds-display/kds-display.component').then(m => m.KdsDisplayComponent),
    canActivate: [authGuard],
    data: { title: 'Kitchen Display System' }
  },
  */
  { path: '**', redirectTo: 'home' }
];

