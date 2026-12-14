import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { AccountGroup, LedgerMaster } from '../models/accounting.model';

export interface NatureOption {
  key: string;
  label: string;
}

@Component({
  selector: 'app-chart-of-accounts',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chart-of-accounts.component.html',
  styleUrls: ['./chart-of-accounts.component.scss']
})
export class ChartOfAccountsComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  loading: boolean = false;
  selectedNature: string = 'ALL';
  searchQuery: string = '';

  readonly natures: NatureOption[] = [
    { key: 'ALL', label: 'All' },
    { key: 'ASSET', label: 'Asset' },
    { key: 'LIABILITY', label: 'Liability' },
    { key: 'EQUITY', label: 'Equity' },
    { key: 'INCOME', label: 'Income' },
    { key: 'EXPENSE', label: 'Expense' }
  ];

  groups: AccountGroup[] = [];
  allLedgers: LedgerMaster[] = [];
  expandedGroups: { [groupCode: string]: boolean } = {};
  groupItemLimits: { [groupCode: string]: number } = {};
  readonly DEFAULT_ITEM_LIMIT = 9;

  totalDebit: number = 0;
  totalCredit: number = 0;
  totalLedgersCount: number = 0;

  ngOnInit(): void {
    this.fetchData();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  goToLedgers(): void {
    this.router.navigate(['/accounting/ledger-master']);
  }

  filterByNature(nature: string): void {
    this.selectedNature = nature;
  }

  toggleGroup(groupCode: string): void {
    this.expandedGroups[groupCode] = !this.expandedGroups[groupCode];
  }

  expandAll(): void {
    this.groups.forEach(g => this.expandedGroups[g.Group_Code] = true);
  }

  collapseAll(): void {
    this.groups.forEach(g => this.expandedGroups[g.Group_Code] = false);
  }

  getVisibleLedgers(group: AccountGroup): LedgerMaster[] {
    if (!group.ledgers) return [];
    const limit = this.groupItemLimits[group.Group_Code] || this.DEFAULT_ITEM_LIMIT;
    return group.ledgers.slice(0, limit);
  }

  hasMoreLedgers(group: AccountGroup): boolean {
    if (!group.ledgers) return false;
    const limit = this.groupItemLimits[group.Group_Code] || this.DEFAULT_ITEM_LIMIT;
    return group.ledgers.length > limit;
  }

  getRemainingCount(group: AccountGroup): number {
    if (!group.ledgers) return 0;
    const limit = this.groupItemLimits[group.Group_Code] || this.DEFAULT_ITEM_LIMIT;
    return Math.max(0, group.ledgers.length - limit);
  }

  showAllLedgersForGroup(groupCode: string): void {
    this.groupItemLimits[groupCode] = 999999;
  }

  formatBalance(val: number | undefined | null): string {
    const n = Number(val || 0);
    return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  getNatureLabel(nature: string): string {
    const map: Record<string, string> = {
      'ASSET': 'Asset',
      'LIABILITY': 'Liability',
      'EQUITY': 'Equity',
      'INCOME': 'Income',
      'EXPENSE': 'Expense'
    };
    return map[nature?.toUpperCase()] || nature || 'Asset';
  }

  getEntityLabel(entity: string): string {
    const map: Record<string, string> = {
      'TENDER': 'Tender',
      'CUSTOMER': 'Customer',
      'SUPPLIER': 'Supplier',
      'EXPENSE': 'Expense'
    };
    return map[entity?.toUpperCase()] || entity;
  }

  getTypeLabel(type: string): string {
    if (!type) return 'Dr';
    const u = type.toUpperCase();
    return u === 'CR' ? 'Cr' : 'Dr';
  }

  fetchData(): void {
    this.loading = true;
    this.cdr.detectChanges();
    const branch = this.accountingService.getStoredBranchCode();

    forkJoin({
      groupRes: this.accountingService.getAccountGroups().pipe(
        timeout(6000),
        catchError(() => of({ status: false, data: [] }))
      ),
      ledgerRes: this.accountingService.getLedgers(branch).pipe(
        timeout(6000),
        catchError(() => of({ status: false, data: [] }))
      )
    }).pipe(
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: ({ groupRes, ledgerRes }) => {
        if (groupRes && groupRes.status && Array.isArray(groupRes.data)) {
          this.groups = groupRes.data.map((g: any) => this.normalizeGroup(g));
          // Start with all groups collapsed by default on open
          this.expandedGroups = {};
          this.groups.forEach(g => {
            if (g && g.Group_Code) {
              this.expandedGroups[g.Group_Code] = false;
            }
          });
        }
        if (ledgerRes && ledgerRes.status && Array.isArray(ledgerRes.data)) {
          this.allLedgers = ledgerRes.data.map((l: any) => this.normalizeLedger(l));
          this.totalLedgersCount = this.allLedgers.length;
        }
        this.attachLedgersToGroups();
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private normalizeGroup(g: any): AccountGroup {
    return {
      Group_Code: String(g.Group_Code ?? g.group_Code ?? g.group_code ?? '').trim(),
      Group_Name: String(g.Group_Name ?? g.group_Name ?? g.group_name ?? '').trim(),
      Primary_Nature: String(g.Primary_Nature ?? g.primary_Nature ?? g.primary_nature ?? 'ASSET').trim().toUpperCase(),
      Parent_Group_Code: g.Parent_Group_Code ?? g.parent_Group_Code ?? g.parent_group_code ?? null,
      Is_System: Boolean(g.Is_System ?? g.is_System ?? g.is_system ?? false),
      Display_Order: Number(g.Display_Order ?? g.display_Order ?? g.display_order ?? 0),
      Is_Active: String(g.Is_Active ?? g.is_Active ?? g.is_active ?? 'A'),
      ledgers: [],
      totalBalance: 0
    };
  }

  private normalizeLedger(l: any): LedgerMaster {
    return {
      Ledger_Id: Number(l.Ledger_Id ?? l.ledger_Id ?? l.ledger_id ?? 0),
      Ledger_Code: String(l.Ledger_Code ?? l.ledger_Code ?? l.ledger_code ?? '').trim(),
      Ledger_Name: String(l.Ledger_Name ?? l.ledger_Name ?? l.ledger_name ?? '').trim(),
      Group_Code: String(l.Group_Code ?? l.group_Code ?? l.group_code ?? '').trim(),
      Group_Name: String(l.Group_Name ?? l.group_Name ?? l.group_name ?? '').trim(),
      Primary_Nature: String(l.Primary_Nature ?? l.primary_Nature ?? l.primary_nature ?? 'ASSET').trim().toUpperCase(),
      Branch_Code: l.Branch_Code ?? l.branch_Code ?? l.branch_code ?? null,
      Opening_Balance: Number(l.Opening_Balance ?? l.opening_Balance ?? l.opening_balance ?? 0),
      Opening_Type: (l.Opening_Type ?? l.opening_Type ?? l.opening_type ?? 'DR').toString().trim().toUpperCase() as 'DR' | 'CR',
      Current_Balance: Number(l.Current_Balance ?? l.current_Balance ?? l.current_balance ?? 0),
      Current_Type: (l.Current_Type ?? l.current_Type ?? l.current_type ?? 'DR').toString().trim().toUpperCase() as 'DR' | 'CR',
      Is_System: Boolean(l.Is_System ?? l.is_System ?? l.is_system ?? false),
      Linked_Entity_Type: l.Linked_Entity_Type ?? l.linked_Entity_Type ?? l.linked_entity_type ?? null,
      Linked_Entity_Code: l.Linked_Entity_Code ?? l.linked_Entity_Code ?? l.linked_entity_code ?? null,
      Credit_Limit: Number(l.Credit_Limit ?? l.credit_Limit ?? l.credit_limit ?? 0),
      Is_Active: String(l.Is_Active ?? l.is_Active ?? l.is_active ?? 'A')
    };
  }

  private attachLedgersToGroups(): void {
    this.totalDebit = 0;
    this.totalCredit = 0;

    this.groups.forEach(g => {
      const gCode = (g.Group_Code || '').trim().toUpperCase();
      g.ledgers = this.allLedgers.filter(l => (l.Group_Code || '').trim().toUpperCase() === gCode);
      let groupTotal = 0;
      g.ledgers.forEach(l => {
        const bal = Number(l.Current_Balance) || 0;
        groupTotal += bal;
        if (l.Current_Type === 'DR') {
          this.totalDebit += bal;
        } else {
          this.totalCredit += bal;
        }
      });
      g.totalBalance = groupTotal;
    });
  }

  get filteredGroups(): AccountGroup[] {
    let list = this.groups;

    if (this.selectedNature !== 'ALL') {
      list = list.filter(g => g.Primary_Nature === this.selectedNature);
    }

    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase();
      list = list.filter(g =>
        g.Group_Name.toLowerCase().includes(q) ||
        g.Group_Code.toLowerCase().includes(q) ||
        (g.ledgers && g.ledgers.some(l => l.Ledger_Name.toLowerCase().includes(q) || l.Ledger_Code.toLowerCase().includes(q)))
      );
    }

    return list;
  }
}
