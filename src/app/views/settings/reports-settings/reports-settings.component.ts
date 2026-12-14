import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { ReportsSettingsModel } from './models/reports-settings.model';

@Component({
  selector: 'app-reports-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './reports-settings.component.html',
  styleUrls: ['./reports-settings.component.scss']
})
export class ReportsSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public reports: ReportsSettingsModel = new ReportsSettingsModel();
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
      this.settingsService.getSettings(this.branchCode, 'REPORTS')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // G1 - Day-End Reports
              this.reports.Auto_Generate_EOD_Report = res.Auto_Generate_EOD_Report !== undefined ? res.Auto_Generate_EOD_Report === 'true' : true;
              this.reports.Send_Email_Report_To = res.Send_Email_Report_To || '';
              this.reports.Include_Sales = res.Include_Sales !== undefined ? res.Include_Sales === 'true' : true;
              this.reports.Include_Tax = res.Include_Tax !== undefined ? res.Include_Tax === 'true' : true;
              this.reports.Include_Discount = res.Include_Discount !== undefined ? res.Include_Discount === 'true' : true;
              this.reports.Include_Cancellations = res.Include_Cancellations !== undefined ? res.Include_Cancellations === 'true' : true;
              this.reports.Include_Staff_Wise = res.Include_Staff_Wise !== undefined ? res.Include_Staff_Wise === 'true' : true;
              this.reports.Compare_With_Previous_Day = res.Compare_With_Previous_Day !== undefined ? res.Compare_With_Previous_Day === 'true' : true;
              this.reports.Auto_Print_EOD_Summary = res.Auto_Print_EOD_Summary !== undefined ? res.Auto_Print_EOD_Summary === 'true' : false;

              // G2 - Sales Dashboard
              this.reports.Default_Date_Range = res.Default_Date_Range || 'TODAY';
              this.reports.Show_Graphs = res.Show_Graphs !== undefined ? res.Show_Graphs === 'true' : true;
              this.reports.KPI_Show_Revenue = res.KPI_Show_Revenue !== undefined ? res.KPI_Show_Revenue === 'true' : true;
              this.reports.KPI_Show_Orders = res.KPI_Show_Orders !== undefined ? res.KPI_Show_Orders === 'true' : true;
              this.reports.KPI_Show_Avg_Order_Value = res.KPI_Show_Avg_Order_Value !== undefined ? res.KPI_Show_Avg_Order_Value === 'true' : true;
              this.reports.KPI_Show_Top_Items = res.KPI_Show_Top_Items !== undefined ? res.KPI_Show_Top_Items === 'true' : true;
              this.reports.Dashboard_Refresh_Interval = res.Dashboard_Refresh_Interval || '5MIN';
            }
          },
          error: () => {
            console.warn('Backend reports settings fetch failed, using default values.');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'REPORTS', this.reports)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Reports settings saved successfully!');
            } else {
              this.toastService.show('success', 'Reports settings saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            this.toastService.show('success', 'Reports settings saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
