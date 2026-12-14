import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { timeout, catchError, finalize } from 'rxjs/operators';
import { AccountingService } from '../accounting.service';
import { TenderMapping, LedgerMaster } from '../models/accounting.model';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { ToastService } from '../../../shared/services/toast.service';

@Component({
  selector: 'app-tender-mapping',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent],
  templateUrl: './tender-mapping.component.html',
  styleUrls: ['./tender-mapping.component.scss']
})
export class TenderMappingComponent implements OnInit {
  private accountingService = inject(AccountingService);
  private toastService = inject(ToastService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  loading: boolean = false;
  updating: { [tenderCode: string]: boolean } = {};

  tenderMappings: TenderMapping[] = [];
  availableLedgers: LedgerMaster[] = [];

  ngOnInit(): void {
    this.fetchLedgers();
    this.fetchTenderMappings();
  }

  goBack(): void {
    this.router.navigate(['/accounting']);
  }

  fetchLedgers(): void {
    const branch = this.accountingService.getStoredBranchCode();
    this.accountingService.getLedgers(branch).pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] }))
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.availableLedgers = res.data.map((l: any) => ({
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
        this.cdr.detectChanges();
      },
      error: () => {
        this.cdr.detectChanges();
      }
    });
  }

  fetchTenderMappings(): void {
    this.loading = true;
    this.cdr.detectChanges();

    this.accountingService.getTenderMapping().pipe(
      timeout(6000),
      catchError(() => of({ status: false, data: [] })),
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    ).subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.tenderMappings = res.data.map((t: any) => ({
            Tender_Code: String(t.Tender_Code ?? t.tender_Code ?? t.tender_code ?? '').trim(),
            Tender_Name: String(t.Tender_Name ?? t.tender_Name ?? t.tender_name ?? '').trim(),
            Display_Order: Number(t.Display_Order ?? t.display_Order ?? t.display_order ?? 0),
            Is_Active: String(t.Is_Active ?? t.is_Active ?? t.is_active ?? 'A'),
            Ledger_Code: t.Ledger_Code ?? t.ledger_Code ?? t.ledger_code ?? null,
            Ledger_Name: t.Ledger_Name ?? t.ledger_Name ?? t.ledger_name ?? null,
            Group_Code: t.Group_Code ?? t.group_Code ?? t.group_code ?? null,
            Group_Name: t.Group_Name ?? t.group_Name ?? t.group_name ?? null,
            Primary_Nature: t.Primary_Nature ?? t.primary_Nature ?? t.primary_nature ?? null
          }));
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load tender mappings');
        this.cdr.detectChanges();
      }
    });
  }

  onLedgerChange(tender: TenderMapping, newLedgerCode: string): void {
    if (!newLedgerCode) return;

    this.updating[tender.Tender_Code] = true;
    this.accountingService.updateTenderMapping({
      Tender_Code: tender.Tender_Code,
      Ledger_Code: newLedgerCode
    }).subscribe({
      next: (res) => {
        this.updating[tender.Tender_Code] = false;
        if (res.status) {
          this.toastService.show('success', `Mapped ${tender.Tender_Name} to ${newLedgerCode}`);
          tender.Ledger_Code = newLedgerCode;
          const matched = this.availableLedgers.find(l => l.Ledger_Code === newLedgerCode);
          if (matched) {
            tender.Ledger_Name = matched.Ledger_Name;
            tender.Group_Name = matched.Group_Name;
            tender.Primary_Nature = matched.Primary_Nature;
          }
        } else {
          this.toastService.show('error', res.message || 'Failed to update mapping');
        }
      },
      error: (err) => {
        this.updating[tender.Tender_Code] = false;
        this.toastService.show('error', err.message || 'Server error updating mapping');
      }
    });
  }
}
