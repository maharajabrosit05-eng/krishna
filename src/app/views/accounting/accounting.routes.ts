import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./accounting-hub/accounting-hub.component').then(m => m.AccountingHubComponent),
    data: { title: 'Accounting Hub' }
  },
  {
    path: 'chart-of-accounts',
    loadComponent: () => import('./chart-of-accounts/chart-of-accounts.component').then(m => m.ChartOfAccountsComponent),
    data: { title: 'Chart of Accounts' }
  },
  {
    path: 'ledger-master',
    loadComponent: () => import('./ledger-master/ledger-master.component').then(m => m.LedgerMasterComponent),
    data: { title: 'Ledger Accounts Master' }
  },
  {
    path: 'bank-accounts',
    loadComponent: () => import('./bank-accounts/bank-accounts.component').then(m => m.BankAccountsComponent),
    data: { title: 'Bank & UPI Accounts' }
  },
  {
    path: 'tender-mapping',
    loadComponent: () => import('./tender-mapping/tender-mapping.component').then(m => m.TenderMappingComponent),
    data: { title: 'Tender to Ledger Mapping' }
  },
  {
    path: 'payment-voucher',
    loadComponent: () => import('./payment-voucher/payment-voucher.component').then(m => m.PaymentVoucherComponent),
    data: { title: 'Payment Vouchers (Expense Entry)' }
  },
  {
    path: 'receipt-voucher',
    loadComponent: () => import('./receipt-voucher/receipt-voucher.component').then(m => m.ReceiptVoucherComponent),
    data: { title: 'Receipt Vouchers (Collections & Advances)' }
  },
  {
    path: 'contra-voucher',
    loadComponent: () => import('./contra-voucher/contra-voucher.component').then(m => m.ContraVoucherComponent),
    data: { title: 'Contra Vouchers (Cash & Bank Transfers)' }
  },
  {
    path: 'day-book',
    loadComponent: () => import('./day-book/day-book.component').then(m => m.DayBookComponent),
    data: { title: 'Day Book (Journal Register)' }
  },
  {
    path: 'customer-ledger',
    loadComponent: () => import('./customer-ledger/customer-ledger.component').then(m => m.CustomerLedgerComponent),
    data: { title: 'Customer Ledger & Due Receivables' }
  },
  {
    path: 'supplier-ledger',
    loadComponent: () => import('./supplier-ledger/supplier-ledger.component').then(m => m.SupplierLedgerComponent),
    data: { title: 'Supplier Ledger & Payables' }
  },
  {
    path: 'financial-statements',
    loadComponent: () => import('./financial-statements/financial-statements.component').then(m => m.FinancialStatementsComponent),
    data: { title: 'Financial Statements Suite' }
  },
  {
    path: 'trial-balance',
    loadComponent: () => import('./financial-statements/financial-statements.component').then(m => m.FinancialStatementsComponent),
    data: { title: 'Trial Balance', tab: 'tb' }
  },
  {
    path: 'profit-loss',
    loadComponent: () => import('./financial-statements/financial-statements.component').then(m => m.FinancialStatementsComponent),
    data: { title: 'Profit & Loss Statement', tab: 'pl' }
  },
  {
    path: 'balance-sheet',
    loadComponent: () => import('./financial-statements/financial-statements.component').then(m => m.FinancialStatementsComponent),
    data: { title: 'Balance Sheet', tab: 'bs' }
  },
  {
    path: 'customer-khata',
    redirectTo: 'customer-ledger',
    pathMatch: 'full'
  }
];
