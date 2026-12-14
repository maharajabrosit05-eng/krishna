import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { RestaurantProfileModel } from './models/restaurant-profile.model';

@Component({
  selector: 'app-restaurant-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './restaurant-profile.component.html',
  styleUrls: ['./restaurant-profile.component.scss']
})
export class RestaurantProfileComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public profile: RestaurantProfileModel = new RestaurantProfileModel();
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
      this.settingsService.getSettings(this.branchCode, 'PROFILE')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              this.profile.Restaurant_Name = res.Restaurant_Name || '';
              this.profile.Address_Line1 = res.Address_Line1 || '';
              this.profile.Address_Line2 = res.Address_Line2 || '';
              this.profile.City = res.City || '';
              this.profile.Phone = res.Phone || '';
              this.profile.Email = res.Email || '';
              this.profile.GSTIN = res.GSTIN || '';
              this.profile.Logo_Url = res.Logo_Url || '';
            }
          },
          error: () => {
            this.toastService.show('error', 'Failed to load profile settings from server');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'PROFILE', this.profile)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Restaurant profile saved successfully!');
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
