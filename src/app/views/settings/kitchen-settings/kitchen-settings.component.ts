import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { KitchenSettingsModel } from './models/kitchen-settings.model';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-kitchen-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './kitchen-settings.component.html',
  styleUrls: ['./kitchen-settings.component.scss']
})
export class KitchenSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public kitchen: KitchenSettingsModel = new KitchenSettingsModel();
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
    this.branchName = sessionData?.Branch_Name || 'Vadapazhani';
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  loadData(): void {
    this.loading = true;
    this.subs.push(
      this.settingsService.getSettings(this.branchCode, 'KITCHEN')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              this.kitchen.Output_Mode = res.Output_Mode || 'BOTH';
            }
          },
          error: () => {
            this.toastService.show('error', 'Failed to load kitchen settings');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    const payload = {
      Output_Mode: this.kitchen.Output_Mode
    };
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'KITCHEN', payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Kitchen settings saved successfully!');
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
