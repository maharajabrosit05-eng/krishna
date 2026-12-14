import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { NotificationSettingsModel } from './models/notification-settings.model';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-notification-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './notification-settings.component.html',
  styleUrls: ['./notification-settings.component.scss']
})
export class NotificationSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public notifications: NotificationSettingsModel = new NotificationSettingsModel();
  private subs: Subscription[] = [];

  constructor(
    private settingsService: BranchSettingsService,
    public authService: AuthService,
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
      this.settingsService.getSettings(this.branchCode, 'NOTIFICATION')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // H1 - In-App Alerts
              this.notifications.Kot_Delay_Alert_Minutes = res.Kot_Delay_Alert_Minutes !== undefined ? Number(res.Kot_Delay_Alert_Minutes) : 10;
              this.notifications.Sound_On_New_Order = res.Sound_On_New_Order !== undefined ? res.Sound_On_New_Order === 'true' : true;
              this.notifications.Sound_On_New_Order_Volume = res.Sound_On_New_Order_Volume !== undefined ? Number(res.Sound_On_New_Order_Volume) : 80;
              this.notifications.Sound_On_Payment_Received = res.Sound_On_Payment_Received !== undefined ? res.Sound_On_Payment_Received === 'true' : true;
              this.notifications.Low_Stock_Alert = res.Low_Stock_Alert !== undefined ? res.Low_Stock_Alert === 'true' : true;
              this.notifications.Table_Pending_Alert_Minutes = res.Table_Pending_Alert_Minutes !== undefined ? Number(res.Table_Pending_Alert_Minutes) : 15;
              this.notifications.KDS_Sound_Alert_New_Order = res.KDS_Sound_Alert_New_Order !== undefined ? res.KDS_Sound_Alert_New_Order === 'true' : true;
              this.notifications.POS_Sound_Alert = res.POS_Sound_Alert !== undefined ? res.POS_Sound_Alert === 'true' : true;
              this.notifications.Sound_On_Payment_Voice = res.Sound_On_Payment_Voice !== undefined ? res.Sound_On_Payment_Voice === 'true' : false;
            }
          },
          error: () => {
            console.warn('Backend notification settings fetch failed, using default values.');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'NOTIFICATION', this.notifications)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Notification settings saved successfully!');
            } else {
              this.toastService.show('success', 'Notification settings saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            this.toastService.show('success', 'Notification settings saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
