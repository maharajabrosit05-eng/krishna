import { Component, OnInit, inject, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { AccountGroup, LedgerMaster, LedgerSaveRequest } from '../models/accounting.model';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

@Component({
  selector: 'app-ledger-master',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './ledger-master.component.html',
  styleUrls: ['./ledger-master.component.scss']
})
export class LedgerMasterComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private toastService = inject(ToastService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  loading: boolean = false;
  saving: boolean = false;

  ledgers: LedgerMaster[] = [];
  groups: AccountGroup[] = [];

  selectedGroup: string = 'ALL';
  selectedNature: string = 'ALL';
  isGroupDropdownOpen: boolean = false;
  groupSearchQuery: string = '';
  isNatureDropdownOpen: boolean = false;

  showModal: boolean = false;
  isEditMode: boolean = false;

  currentLedger: LedgerSaveRequest = {
    Ledger_Code: '',
    Ledger_Name: '',
    Group_Code: '',
    Opening_Balance: 0,
    Opening_Type: 'DR',
    Credit_Limit: 0
  };

  readonly columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', alignment: 'center', sortable: true, width: '45px' },
    // { key: 'Ledger_Code', label: 'LEDGER CODE', type: 'custom', alignment: 'left', sortable: true, width: '160px' },
    { key: 'Ledger_Name', label: 'LEDGER NAME', type: 'custom', alignment: 'left', sortable: true },
    { key: 'Group_Name', label: 'ACCOUNT GROUP', type: 'text', alignment: 'left', sortable: true },
    { key: 'Opening_Balance', label: 'OPENING BAL', type: 'custom', alignment: 'right', sortable: true, width: '130px' },
    { key: 'Current_Balance', label: 'CURRENT BAL', type: 'custom', alignment: 'right', sortable: true, width: '130px' },
    { key: 'Current_Type', label: 'TYPE', type: 'custom', alignment: 'center', sortable: true, width: '85px' }
  ];

  ngOnInit(): void {
    this.fetchGroups();
    this.fetchLedgers();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isGroupDropdownOpen = false;
    this.isNatureDropdownOpen = false;
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  fetchGroups(): void {
    this.accountingService.getAccountGroups().pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.groups = res.data.map((g: any) => ({
            Group_Code: String(g.Group_Code ?? g.group_Code ?? g.group_code ?? '').trim(),
            Group_Name: String(g.Group_Name ?? g.group_Name ?? g.group_name ?? '').trim(),
            Primary_Nature: String(g.Primary_Nature ?? g.primary_Nature ?? g.primary_nature ?? 'ASSET').trim().toUpperCase(),
            Parent_Group_Code: g.Parent_Group_Code ?? g.parent_Group_Code ?? g.parent_group_code ?? null,
            Is_System: Boolean(g.Is_System ?? g.is_System ?? g.is_system ?? false),
            Display_Order: Number(g.Display_Order ?? g.display_Order ?? g.display_order ?? 0),
            Is_Active: String(g.Is_Active ?? g.is_Active ?? g.is_active ?? 'A')
          }));
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.cdr.detectChanges();
      }
    });
  }

  fetchLedgers(): void {
    this.loading = true;
    this.cdr.detectChanges();
    const branch = this.accountingService.getStoredBranchCode();

    this.accountingService.getLedgers(branch).pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.ledgers = res.data.map((l: any) => ({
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
          }));
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  get tableRows(): (LedgerMaster & { sno: number })[] {
    let list = this.ledgers;

    if (this.selectedGroup !== 'ALL') {
      list = list.filter(l => l.Group_Code === this.selectedGroup);
    }

    if (this.selectedNature !== 'ALL') {
      list = list.filter(l => l.Primary_Nature === this.selectedNature);
    }

    return list.map((item, idx) => ({
      ...item,
      sno: idx + 1
    }));
  }

  get selectedGroupLabel(): string {
    if (this.selectedGroup === 'ALL') {
      return `All Account Groups (${this.ledgers.length})`;
    }
    const found = this.groups.find(g => g.Group_Code === this.selectedGroup);
    return found ? found.Group_Name : this.selectedGroup;
  }

  get selectedNatureLabel(): string {
    if (this.selectedNature === 'ALL') {
      return 'All Natures';
    }
    return this.selectedNature;
  }

  get filteredGroupOptions(): AccountGroup[] {
    if (!this.groupSearchQuery?.trim()) {
      return this.groups;
    }
    const q = this.groupSearchQuery.toLowerCase();
    return this.groups.filter(g =>
      g.Group_Name.toLowerCase().includes(q) ||
      g.Group_Code.toLowerCase().includes(q)
    );
  }

  toggleGroupDropdown(event: Event): void {
    event.stopPropagation();
    this.isGroupDropdownOpen = !this.isGroupDropdownOpen;
    if (this.isGroupDropdownOpen) {
      this.isNatureDropdownOpen = false;
      this.groupSearchQuery = '';
    }
  }

  toggleNatureDropdown(event: Event): void {
    event.stopPropagation();
    this.isNatureDropdownOpen = !this.isNatureDropdownOpen;
    if (this.isNatureDropdownOpen) {
      this.isGroupDropdownOpen = false;
    }
  }

  selectGroup(groupCode: string): void {
    this.selectedGroup = groupCode;
    this.isGroupDropdownOpen = false;
    this.cdr.detectChanges();
  }

  selectNature(nature: string): void {
    this.selectedNature = nature;
    this.isNatureDropdownOpen = false;
    this.cdr.detectChanges();
  }

  getEntityBadgeClass(type: string): string {
    switch (type?.toUpperCase()) {
      case 'TENDER': return 'bg-primary-subtle text-primary border border-primary-subtle';
      case 'CUSTOMER': return 'bg-info-subtle text-info border border-info-subtle';
      case 'SUPPLIER': return 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
      case 'EXPENSE': return 'bg-danger-subtle text-danger border border-danger-subtle';
      default: return 'bg-light text-secondary border';
    }
  }

  getNatureBadgeClass(nature: string): string {
    switch (nature?.toUpperCase()) {
      case 'ASSET': return 'bg-success-subtle text-success border border-success-subtle';
      case 'LIABILITY': return 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
      case 'INCOME': return 'bg-primary-subtle text-primary border border-primary-subtle';
      case 'EXPENSE': return 'bg-danger-subtle text-danger border border-danger-subtle';
      case 'EQUITY': return 'bg-purple-subtle text-purple border border-purple-subtle';
      default: return 'bg-light text-secondary border';
    }
  }

  readonly GROUP_PREFIX_MAP: Record<string, string> = {
    'AG_CASH': 'LED_CASH_',
    'AG_BANK': 'LED_BANK_',
    'AG_DEBTORS': 'LED_CUST_',
    'AG_STOCK': 'LED_STK_',
    'AG_TAX_IN': 'LED_TAXIN_',
    'AG_FIXED_ASSET': 'LED_FA_',
    'AG_DEPOSITS': 'LED_DEP_',
    'AG_CREDITORS': 'LED_SUPP_',
    'AG_TAX': 'LED_TAXOUT_',
    'AG_CUST_ADV': 'LED_CADV_',
    'AG_LOANS': 'LED_LOAN_',
    'AG_PROVISIONS': 'LED_PROV_',
    'AG_SALES': 'LED_REV_',
    'AG_DIR_INC': 'LED_INC_',
    'AG_COGS': 'LED_COGS_',
    'AG_DIR_EXP': 'LED_DEXP_',
    'AG_INDIR_EXP': 'LED_IEXP_',
    'AG_CAPITAL': 'LED_EQ_'
  };

  computeNextLedgerCode(groupCode: string): string {
    const prefix = this.GROUP_PREFIX_MAP[groupCode] || 'LED_GEN_';
    let maxNum = 0;

    for (const l of this.ledgers) {
      if (l.Ledger_Code && l.Ledger_Code.toUpperCase().startsWith(prefix.toUpperCase())) {
        const remainder = l.Ledger_Code.substring(prefix.length);
        const match = remainder.match(/^(\d+)$/);
        if (match) {
          const val = parseInt(match[1], 10);
          if (!isNaN(val) && val > maxNum) {
            maxNum = val;
          }
        }
      }
    }

    const nextNum = maxNum + 1;
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
  }

  onGroupChange(): void {
    if (!this.isEditMode && this.currentLedger.Group_Code) {
      this.currentLedger.Ledger_Code = this.computeNextLedgerCode(this.currentLedger.Group_Code);

      this.accountingService.getNextLedgerCode(this.currentLedger.Group_Code).pipe(
        timeout(3000),
        catchError(() => of(null))
      ).subscribe(res => {
        if (res && res.status && res.data && res.data.nextCode) {
          this.currentLedger.Ledger_Code = res.data.nextCode;
          this.cdr.detectChanges();
        }
      });
    }
  }

  openAddModal(): void {
    this.isEditMode = false;
    const defaultGroup = this.groups.length > 0 ? this.groups[0].Group_Code : 'AG_CASH';
    this.currentLedger = {
      Ledger_Code: this.computeNextLedgerCode(defaultGroup),
      Ledger_Name: '',
      Group_Code: defaultGroup,
      Branch_Code: this.accountingService.getStoredBranchCode(),
      Opening_Balance: 0,
      Opening_Type: 'DR',
      Credit_Limit: 0
    };
    this.showModal = true;
    this.onGroupChange();
  }

  openEditModal(ledger: LedgerMaster): void {
    this.isEditMode = true;
    this.currentLedger = {
      Ledger_Code: ledger.Ledger_Code,
      Ledger_Name: ledger.Ledger_Name,
      Group_Code: ledger.Group_Code,
      Branch_Code: ledger.Branch_Code || this.accountingService.getStoredBranchCode(),
      Opening_Balance: Number(ledger.Opening_Balance) || 0,
      Opening_Type: ledger.Opening_Type || 'DR',
      Credit_Limit: Number(ledger.Credit_Limit) || 0
    };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  saveLedger(): void {
    if (!this.currentLedger.Ledger_Code?.trim()) {
      this.toastService.show('error', 'Ledger Code is required');
      return;
    }
    if (!this.currentLedger.Ledger_Name?.trim()) {
      this.toastService.show('error', 'Ledger Name is required');
      return;
    }
    if (!this.currentLedger.Group_Code?.trim()) {
      this.toastService.show('error', 'Please select an Account Group');
      return;
    }

    this.saving = true;
    this.accountingService.saveLedger(this.currentLedger).subscribe({
      next: (res) => {
        this.saving = false;
        if (res.status) {
          this.toastService.show('success', res.message || 'Ledger saved successfully');
          this.closeModal();
          this.fetchLedgers();
        } else {
          this.toastService.show('error', res.message || 'Failed to save ledger');
        }
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', err.message || 'Server error saving ledger');
      }
    });
  }
}
