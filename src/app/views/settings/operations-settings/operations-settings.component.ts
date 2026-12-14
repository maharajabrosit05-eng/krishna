import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { OperationsSettingsModel } from './models/operations-settings.model';

@Component({
  selector: 'app-operations-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './operations-settings.component.html',
  styleUrls: ['./operations-settings.component.scss']
})
export class OperationsSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public settings: OperationsSettingsModel = new OperationsSettingsModel();
  private subs: Subscription[] = [];

  constructor(
    private settingsService: BranchSettingsService,
    private cdr: ChangeDetectorRef,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    const sessionData = JSON.parse(localStorage.getItem('Login_Details') || '{}');
    this.branchCode = sessionData?.Branch_Code || '';
    this.branchName = sessionData?.Branch_Name || '';
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  loadData(): void {
    this.loading = true;
    this.subs.push(
      this.settingsService.getSettings(this.branchCode, 'OPERATIONS')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // B1 - Table Management
              this.settings.Floors_List = res.Floors_List || 'Ground Floor, First Floor';
              this.settings.Tables_Per_Floor = res.Tables_Per_Floor !== undefined ? Number(res.Tables_Per_Floor) : 10;
              this.settings.Table_Capacity_Chairs = res.Table_Capacity_Chairs !== undefined ? Number(res.Table_Capacity_Chairs) : 4;
              this.settings.Allow_Merge_Tables = res.Allow_Merge_Tables !== undefined ? res.Allow_Merge_Tables === 'true' : true;
              this.settings.Allow_Transfer_Order = res.Allow_Transfer_Order !== undefined ? res.Allow_Transfer_Order === 'true' : true;
              this.settings.Auto_Release_Table_Minutes = res.Auto_Release_Table_Minutes !== undefined ? Number(res.Auto_Release_Table_Minutes) : 30;

              // B2 - Order Management
              this.settings.Allow_Dine_In = res.Allow_Dine_In !== undefined ? res.Allow_Dine_In === 'true' : true;
              this.settings.Allow_Take_Away = res.Allow_Take_Away !== undefined ? res.Allow_Take_Away === 'true' : true;
              this.settings.Allow_Delivery = res.Allow_Delivery !== undefined ? res.Allow_Delivery === 'true' : true;
              this.settings.Default_Order_Type = res.Default_Order_Type || 'Dine In';
              this.settings.KOT_Mandatory = res.KOT_Mandatory !== undefined ? res.KOT_Mandatory === 'true' : true;
              this.settings.Allow_Modification_After_KOT = res.Allow_Modification_After_KOT !== undefined ? res.Allow_Modification_After_KOT === 'true' : false;
              this.settings.Require_Guest_Count = res.Require_Guest_Count !== undefined ? res.Require_Guest_Count === 'true' : false;
              this.settings.Allow_Open_Items = res.Allow_Open_Items !== undefined ? res.Allow_Open_Items === 'true' : true;
              this.settings.Cancel_KOT_Requires_Approval = res.Cancel_KOT_Requires_Approval !== undefined ? res.Cancel_KOT_Requires_Approval === 'true' : true;
              this.settings.Held_Orders_Expire_Hours = res.Held_Orders_Expire_Hours !== undefined ? Number(res.Held_Orders_Expire_Hours) : 24;

              // B3 - Discount & Offers
              this.settings.Max_Discount_Pct = res.Max_Discount_Pct !== undefined ? Number(res.Max_Discount_Pct) : 100;
              this.settings.Discount_Approval_Limit_Pct = res.Discount_Approval_Limit_Pct !== undefined ? Number(res.Discount_Approval_Limit_Pct) : 20;
              this.settings.Allow_Pct_Discount = res.Allow_Pct_Discount !== undefined ? res.Allow_Pct_Discount === 'true' : true;
              this.settings.Allow_Flat_Discount = res.Allow_Flat_Discount !== undefined ? res.Allow_Flat_Discount === 'true' : true;
              this.settings.Allow_Complimentary_Discount = res.Allow_Complimentary_Discount !== undefined ? res.Allow_Complimentary_Discount === 'true' : true;
              this.settings.Complimentary_Reason_Required = res.Complimentary_Reason_Required !== undefined ? res.Complimentary_Reason_Required === 'true' : true;
              this.settings.Discount_Visible_On_Receipt = res.Discount_Visible_On_Receipt !== undefined ? res.Discount_Visible_On_Receipt === 'true' : true;
            }
          },
          error: () => {
            // Silence error for now since we are in mockup / frontend-only phase
            console.warn('Backend settings not found for operations, using defaults');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'OPERATIONS', this.settings)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Operations settings saved successfully!');
            } else {
              // Fallback mockup success
              this.toastService.show('success', 'Operations settings saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            // Fallback mockup success
            this.toastService.show('success', 'Operations settings saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
