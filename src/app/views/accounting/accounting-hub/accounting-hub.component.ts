import { Component, OnInit, inject, ElementRef, ViewChild, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { AccountingService } from '../accounting.service';
import { AccountingCardItem, AccountingSection, AccountingCategoryTab } from './models/accounting-hub.model';

@Component({
  selector: 'app-accounting-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './accounting-hub.component.html',
  styleUrls: ['./accounting-hub.component.scss']
})
export class AccountingHubComponent implements OnInit {
  public authService = inject(AuthService);
  private accountingService = inject(AccountingService);
  private router = inject(Router);

  @ViewChild('searchInput') searchInputRef!: ElementRef<HTMLInputElement>;

  searchQuery = '';
  activeCategory = 'all';
  toastMessage: string | null = null;
  private toastTimeout: any;

  categories: AccountingCategoryTab[] = [
    { tag: 'all', label: 'All' },
    { tag: 'masters', label: 'Foundation & Ledgers' },
    { tag: 'vouchers', label: 'Voucher Entries' },
    { tag: 'ledger-reports', label: 'Accounts Reports' }
    // { tag: 'reports', label: 'Financial Statements' }
  ];

  sections: AccountingSection[] = [];

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
      event.preventDefault();
      this.searchInputRef?.nativeElement?.focus();
      this.searchInputRef?.nativeElement?.select();
    }
  }

  ngOnInit(): void {
    this.initSections();
  }

  private initSections(): void {
    this.sections = [
      {
        number: 1,
        title: 'Foundation & Master Ledgers',
        subtitle: 'Chart of accounts, ledgers, banks and mappings',
        code: 'masters',
        categoryTag: 'masters',
        items: [
          {
            id: 'coa',
            name: 'Chart of Accounts (COA)',
            description: 'Classification and hierarchical account tree',
            url: '/accounting/chart-of-accounts',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'chart of accounts coa account tree groups heads asset liability income expense'
          },
          {
            id: 'ledgers',
            name: 'Ledger Master',
            description: 'General, customer, vendor and party ledgers',
            url: '/accounting/ledger-master',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'ledger master accounts party customer vendor supplier balance opening'
          },
          {
            id: 'banks',
            name: 'Bank & UPI Accounts',
            description: 'Bank accounts, QR codes, UPI IDs and cards',
            url: '/accounting/bank-accounts',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'bank account upi qr code ifsc branch payment card'
          },
          {
            id: 'tender-map',
            name: 'Tender-to-Ledger Mapping',
            description: 'Map POS payment modes to accounting ledgers',
            url: '/accounting/tender-mapping',
            badge: 'AUTO-POST',
            badgeType: 'active',
            active: true,
            searchKeywords: 'tender mapping payment mode settlement cash card upi auto post'
          }
        ]
      },
      {
        number: 2,
        title: 'Voucher Entries',
        subtitle: 'Create and record daily payment and receipt vouchers',
        code: 'vouchers',
        categoryTag: 'vouchers',
        items: [
          {
            id: 'payment-voucher',
            name: 'Expense Entry',
            description: 'Record daily operational and store expenses',
            url: '/accounting/payment-voucher',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'expense entry payment voucher spend cash out daily expense operational'
          },
          {
            id: 'receipt-voucher',
            name: 'Receipt Voucher',
            description: 'Record incoming customer payments and receipts',
            url: '/accounting/receipt-voucher',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'receipt voucher money in customer payment due collection deposit'
          }
          /* ,{
            id: 'contra-voucher',
            name: 'Contra Voucher',
            description: 'Bank deposits, withdrawals & cash transfers',
            url: '/accounting/contra-voucher',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'contra voucher bank deposit cash withdrawal transfer inter account'
          } */
        ]
      },
      {
        number: 3,
        title: 'Accounts & Ledger Reports',
        subtitle: 'View day book, customer receivables and supplier payables',
        code: 'ledger-reports',
        categoryTag: 'ledger-reports',
        items: [
          {
            id: 'day-book',
            name: 'Day Book (Journal)',
            description: 'Chronological journal voucher entries and logs',
            url: '/accounting/day-book',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'day book journal entry daily transactions debit credit voucher'
          },
          {
            id: 'customer-ledger',
            name: 'Customer Ledger (Due Receivables)',
            description: 'Party statements, dues and receivables history',
            url: '/accounting/customer-ledger',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'customer ledger due receivables outstanding credit customer statement'
          },
          {
            id: 'supplier-ledger',
            name: 'Supplier Ledger (Payables)',
            description: 'Vendor bills, purchase dues and payment ledger',
            url: '/accounting/supplier-ledger',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'supplier ledger vendor payables purchase invoice dues balance'
          }
        ]
      }
      /* ,{
        number: 3,
        title: 'Financial Statements & Reports',
        subtitle: 'Trial balance, profit & loss and balance sheet',
        code: 'reports',
        categoryTag: 'reports',
        items: [
          {
            id: 'trial-balance',
            name: 'Trial Balance',
            description: 'Comprehensive summary of debit & credit balances',
            url: '/accounting/trial-balance',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'trial balance debit credit statement audit balances'
          },
          {
            id: 'profit-loss',
            name: 'Profit & Loss Statement',
            description: 'Revenue, direct & indirect expenses and net profit',
            url: '/accounting/profit-loss',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'profit loss p&l income revenue expense net profit gross'
          },
          {
            id: 'balance-sheet',
            name: 'Balance Sheet',
            description: 'Assets, liabilities and owner capital statement',
            url: '/accounting/balance-sheet',
            badge: 'ACTIVE',
            badgeType: 'active',
            active: true,
            searchKeywords: 'balance sheet assets liabilities capital equity financial status'
          },
          {
            id: 'day-close',
            name: 'Day Close & Settlement',
            description: 'Daily cash handover and audit reconciliation',
            url: '',
            badge: 'PHASE 5',
            badgeType: 'upcoming',
            active: false,
            searchKeywords: 'day close settlement cash drawer shift audit reconciliation handover'
          }
        ]
      } */
    ];
  }

  setCategory(tag: string): void {
    this.activeCategory = tag;
  }

  get visibleSections(): AccountingSection[] {
    const q = this.searchQuery.toLowerCase().trim();

    return this.sections
      .filter(sec => {
        if (q) return true; // Global search across all categories
        if (this.activeCategory === 'all') return true;
        return sec.categoryTag === this.activeCategory;
      })
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          if (!q) return true;
          return (
            item.name.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            (item.searchKeywords && item.searchKeywords.toLowerCase().includes(q)) ||
            sec.title.toLowerCase().includes(q)
          );
        });

        return {
          ...sec,
          items: filteredItems
        };
      })
      .filter(sec => sec.items.length > 0);
  }

  get totalModulesCount(): number {
    return this.visibleSections.reduce((sum, sec) => sum + sec.items.length, 0);
  }

  goBack(): void {
    if (this.authService.isAdmin()) {
      this.router.navigate(['/dashboard']);
    } else {
      this.router.navigate(['/pos']);
    }
  }

  navigateTo(url: string, active: boolean, name: string): void {
    if (!active || !url) {
      this.showToast(`${name} will be active in next phase.`);
      return;
    }
    this.router.navigate([url]);
  }

  showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toastMessage = null;
    }, 2800);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchInputRef?.nativeElement?.focus();
  }

  /** Card icon tile-ku 2 ezhuthu: "CHART OF ACCOUNTS" -> "CA" */
  itemInitials(name: string): string {
    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !['OF', 'AND', 'THE', '&'].includes(w.toUpperCase()));
    if (words.length === 0) return '•';
    if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }
}
