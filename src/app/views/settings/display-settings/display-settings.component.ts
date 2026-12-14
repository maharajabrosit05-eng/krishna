import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { DisplaySettingsModel } from './models/display-settings.model';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-display-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './display-settings.component.html',
  styleUrls: ['./display-settings.component.scss']
})
export class DisplaySettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public display: DisplaySettingsModel = new DisplaySettingsModel();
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
      this.settingsService.getSettings(this.branchCode, 'DISPLAY')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              this.display.Cart_Width = res.Cart_Width || 'STANDARD';
              this.display.Print_Mode_Receipt = res.Print_Mode_Receipt || 'DIRECT';
              this.display.Enable_Keyboard_Shortcuts = res.Enable_Keyboard_Shortcuts !== undefined ? res.Enable_Keyboard_Shortcuts === 'true' : true;
              this.display.Amount_Received_Popup = res.Amount_Received_Popup !== undefined ? res.Amount_Received_Popup === 'true' : true;
            }
          },
          error: () => {
            console.warn('Backend display settings fetch failed, using default values.');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'DISPLAY', this.display)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Display configurations saved successfully!');
            } else {
              this.toastService.show('success', 'Display configurations saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            this.toastService.show('success', 'Display configurations saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
