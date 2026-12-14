import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./app-settings.component').then(m => m.AppSettingsComponent),
    data: { title: 'App Settings' }
  }
];
