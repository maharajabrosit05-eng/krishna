import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { TokenPrintSettingModel } from './models/token-print-setting.model';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-token-print-setting',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './token-print-setting.component.html',
  styleUrls: ['./token-print-setting.component.scss']
})
export class TokenPrintSettingComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public tokens: TokenPrintSettingModel = new TokenPrintSettingModel();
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
      this.settingsService.getSettings(this.branchCode, 'PAYMENT')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              this.tokens.Token_Field = res.Token_Field !== undefined ? res.Token_Field === 'true' : false;
              this.tokens.Individual_Token = res.Individual_Token !== undefined ? res.Individual_Token === 'true' : false;
              this.tokens.Token_Include_Bill = false;
              this.tokens.DirectBill_Header_Text = res.DirectBill_Header_Text || '';
              this.tokens.DirectBill_Footer_Text = res.DirectBill_Footer_Text || '';
            }
          },
          error: () => {
            this.toastService.show('error', 'Failed to load token print settings');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'PAYMENT', this.tokens)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Token print settings saved successfully!');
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
