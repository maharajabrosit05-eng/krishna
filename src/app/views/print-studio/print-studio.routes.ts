import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./print-studio.component').then(m => m.PrintStudioComponent),
    data: { title: 'Print & Design Studio' }
  }
];

