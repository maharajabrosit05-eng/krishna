import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { OrderSettingsModel } from './models/order-settings.model';

@Component({
  selector: 'app-order-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './order-settings.component.html',
  styleUrls: ['./order-settings.component.scss']
})
export class OrderSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public orderSettings: OrderSettingsModel = new OrderSettingsModel();
  private subs: Subscription[] = [];

  constructor(
    private settingsService: BranchSettingsService,
    private cdr: ChangeDetectorRef,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    const sessionData = JSON.parse(localStorage.getItem('Login_Details') || '{}');
    this.branchCode = sessionData?.Branch_Code || '';
    this.branchName = sessionData?.Branch_Name || 'Vadapazhani';
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  loadData(): void {
    this.loading = true;
    this.subs.push(
      this.settingsService.getSettings(this.branchCode, 'ORDER')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              this.orderSettings.KOT_Mandatory = res.KOT_Mandatory !== undefined ? res.KOT_Mandatory === 'true' : false;
              this.orderSettings.Guest_Count_Required = res.Guest_Count_Required !== undefined ? res.Guest_Count_Required === 'true' : true;
              this.orderSettings.Default_Order_Type = res.Default_Order_Type || 'Dine In';
              this.orderSettings.Allow_Modification_After_KOT = res.Allow_Modification_After_KOT !== undefined ? res.Allow_Modification_After_KOT === 'true' : true;
            }
          },
          error: () => {
            this.toastService.show('error', 'Failed to load order settings');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'ORDER', this.orderSettings)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Order settings saved successfully!');
            } else {
              this.toastService.show('error', res?.message || 'Failed to save settings');
            }
          },
          error: () => {
            this.toastService.show('error', 'Network error saving settings');
          }
        })
    );
  }
}
