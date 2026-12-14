import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    redirectTo: '/control-panel',
    pathMatch: 'full'
  },
  {
    path: 'hub',
    loadComponent: () => import('./settings-hub/settings-hub.component').then(m => m.SettingsHubComponent),
    data: { title: 'Settings' }
  },
  {
    path: 'billing-settings',
    loadComponent: () => import('./billing-settings/billing-settings.component').then(m => m.BillingSettingsComponent),
    data: { title: 'Billing & Tax Settings' }
  },
  {
    path: 'token-print-setting',
    loadComponent: () => import('./token-print-setting/token-print-setting.component').then(m => m.TokenPrintSettingComponent),
    data: { title: 'Token Print Setting' }
  },
  {
    path: 'payment-settings',
    loadComponent: () => import('./token-print-setting/token-print-setting.component').then(m => m.TokenPrintSettingComponent),
    data: { title: 'Token Print Setting' }
  },
  {
    path: 'display-settings',
    loadComponent: () => import('./display-settings/display-settings.component').then(m => m.DisplaySettingsComponent),
    data: { title: 'Display Settings' }
  },
  // Commented out Print & Receipt Settings page route
  // {
  //   path: 'print-receipt-settings',
  //   loadComponent: () => import('./print-receipt-settings/print-receipt-settings.component').then(m => m.PrintReceiptSettingsComponent),
  //   data: { title: 'Print & Receipt Settings' }
  // },
  {
    path: 'receipt-template',
    redirectTo: '/print-studio',
    pathMatch: 'full'
  },
  {
    path: 'receipt-printer-setting',
    loadComponent: () => import('./receipt-printer-setting/receipt-printer-setting.component').then(m => m.ReceiptPrinterSettingComponent),
    data: { title: 'Receipt Printer Setting' }
  },
  /* Bakery Mode: KOT Printer Setting route commented out
  {
    path: 'kot-printer-setting',
    loadComponent: () => import('./kot-printer-setting/kot-printer-setting.component').then(m => m.KOTPrinterSettingComponent),
    data: { title: 'KOT Printer Setting' }
  },
  */
  {
    path: 'print-studio',
    loadComponent: () => import('../print-studio/print-studio.component').then(m => m.PrintStudioComponent),
    data: { title: 'Print & Design Studio' }
  }
];
