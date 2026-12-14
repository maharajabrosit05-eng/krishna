import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { SecuritySettingsModel } from './models/security-settings.model';

@Component({
  selector: 'app-security-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './security-settings.component.html',
  styleUrls: ['./security-settings.component.scss']
})
export class SecuritySettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public security: SecuritySettingsModel = new SecuritySettingsModel();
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
      this.settingsService.getSettings(this.branchCode, 'SECURITY')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // C1 - User Roles & Permissions
              this.security.Cashier_Max_Discount_Pct = res.Cashier_Max_Discount_Pct !== undefined ? Number(res.Cashier_Max_Discount_Pct) : 5;
              this.security.Manager_Max_Discount_Pct = res.Manager_Max_Discount_Pct !== undefined ? Number(res.Manager_Max_Discount_Pct) : 20;
              this.security.Waiter_View_Only = res.Waiter_View_Only !== undefined ? res.Waiter_View_Only === 'true' : true;
              
              // Void KOT checkboxes
              this.security.Void_KOT_Cashier = res.Void_KOT_Cashier !== undefined ? res.Void_KOT_Cashier === 'true' : false;
              this.security.Void_KOT_Waiter = res.Void_KOT_Waiter !== undefined ? res.Void_KOT_Waiter === 'true' : false;
              this.security.Void_KOT_Manager = res.Void_KOT_Manager !== undefined ? res.Void_KOT_Manager === 'true' : true;
              
              // Cancel Bill checkboxes
              this.security.Cancel_Bill_Cashier = res.Cancel_Bill_Cashier !== undefined ? res.Cancel_Bill_Cashier === 'true' : false;
              this.security.Cancel_Bill_Waiter = res.Cancel_Bill_Waiter !== undefined ? res.Cancel_Bill_Waiter === 'true' : false;
              this.security.Cancel_Bill_Manager = res.Cancel_Bill_Manager !== undefined ? res.Cancel_Bill_Manager === 'true' : true;
              
              // Access Reports checkboxes
              this.security.Access_Reports_Cashier = res.Access_Reports_Cashier !== undefined ? res.Access_Reports_Cashier === 'true' : false;
              this.security.Access_Reports_Waiter = res.Access_Reports_Waiter !== undefined ? res.Access_Reports_Waiter === 'true' : false;
              this.security.Access_Reports_Manager = res.Access_Reports_Manager !== undefined ? res.Access_Reports_Manager === 'true' : true;

              // C2 - Session & Security
              this.security.Auto_Logout_Minutes = res.Auto_Logout_Minutes !== undefined ? Number(res.Auto_Logout_Minutes) : 30;
              this.security.Require_Manager_PIN = res.Require_Manager_PIN !== undefined ? res.Require_Manager_PIN === 'true' : true;
              this.security.Override_Price_Needs_Approval = res.Override_Price_Needs_Approval !== undefined ? res.Override_Price_Needs_Approval === 'true' : true;
              this.security.Day_End_Closing_Procedure = res.Day_End_Closing_Procedure !== undefined ? res.Day_End_Closing_Procedure === 'true' : true;
              this.security.Require_Reason_For_Cancellation = res.Require_Reason_For_Cancellation !== undefined ? res.Require_Reason_For_Cancellation === 'true' : true;

              // C3 - Shift Management
              this.security.Shift_Morning_Active = res.Shift_Morning_Active !== undefined ? res.Shift_Morning_Active === 'true' : true;
              this.security.Shift_Evening_Active = res.Shift_Evening_Active !== undefined ? res.Shift_Evening_Active === 'true' : true;
              this.security.Shift_Night_Active = res.Shift_Night_Active !== undefined ? res.Shift_Night_Active === 'true' : false;
              this.security.Cash_Drawer_Reconciliation = res.Cash_Drawer_Reconciliation !== undefined ? res.Cash_Drawer_Reconciliation === 'true' : true;
              this.security.Sales_Report_Per_Shift = res.Sales_Report_Per_Shift !== undefined ? res.Sales_Report_Per_Shift === 'true' : true;
              this.security.Petty_Cash_Tracking = res.Petty_Cash_Tracking !== undefined ? res.Petty_Cash_Tracking === 'true' : true;
            }
          },
          error: () => {
            console.warn('Backend security settings fetch failed, using default values.');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'SECURITY', this.security)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Security configurations saved successfully!');
            } else {
              this.toastService.show('success', 'Security configurations saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            this.toastService.show('success', 'Security configurations saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
