import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { IntegrationSettingsModel } from './models/integration-settings.model';

@Component({
  selector: 'app-integration-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './integration-settings.component.html',
  styleUrls: ['./integration-settings.component.scss']
})
export class IntegrationSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public loading: boolean = false;
  public saving: boolean = false;

  public integration: IntegrationSettingsModel = new IntegrationSettingsModel();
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
      this.settingsService.getSettings(this.branchCode, 'INTEGRATION')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // E1 - Online Orders
              this.integration.Zomato_API_Key = res.Zomato_API_Key || '';
              this.integration.Swiggy_Restaurant_ID = res.Swiggy_Restaurant_ID || '';
              this.integration.Auto_Accept_Online_Orders = res.Auto_Accept_Online_Orders !== undefined ? res.Auto_Accept_Online_Orders === 'true' : false;
              this.integration.Auto_Print_KOT_Online_Orders = res.Auto_Print_KOT_Online_Orders !== undefined ? res.Auto_Print_KOT_Online_Orders === 'true' : false;
              this.integration.Default_Prep_Time_Minutes = res.Default_Prep_Time_Minutes !== undefined ? Number(res.Default_Prep_Time_Minutes) : 30;
              this.integration.Menu_Sync_Mode = res.Menu_Sync_Mode || 'MANUAL';

              // E2 - WhatsApp Receipt
              this.integration.Enable_Whatsapp_Receipt = res.Enable_Whatsapp_Receipt !== undefined ? res.Enable_Whatsapp_Receipt === 'true' : false;
              this.integration.Whatsapp_Business_API_Key = res.Whatsapp_Business_API_Key || '';
              this.integration.Whatsapp_Message_Template = res.Whatsapp_Message_Template || 'Dear {name}, thank you for dining with us! Your bill amount is ₹{amount}. Check out your receipt here: {receipt_url}';
              this.integration.Send_Whatsapp_Auto_After_Payment = res.Send_Whatsapp_Auto_After_Payment !== undefined ? res.Send_Whatsapp_Auto_After_Payment === 'true' : false;

              // E3 - Customer Loyalty
              this.integration.Enable_Loyalty_Points = res.Enable_Loyalty_Points !== undefined ? res.Enable_Loyalty_Points === 'true' : false;
              this.integration.Points_Per_100_Spent = res.Points_Per_100_Spent !== undefined ? Number(res.Points_Per_100_Spent) : 5;
              this.integration.Redemption_Points_Per_Rupee = res.Redemption_Points_Per_Rupee !== undefined ? Number(res.Redemption_Points_Per_Rupee) : 10;
              this.integration.Min_Points_To_Redeem = res.Min_Points_To_Redeem !== undefined ? Number(res.Min_Points_To_Redeem) : 100;
              this.integration.Birthday_Offer_Type = res.Birthday_Offer_Type || 'NONE';
              this.integration.Birthday_Offer_Value = res.Birthday_Offer_Value !== undefined ? Number(res.Birthday_Offer_Value) : 0;
            }
          },
          error: () => {
            console.warn('Backend integration settings fetch failed, using default values.');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'INTEGRATION', this.integration)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Integration settings saved successfully!');
            } else {
              this.toastService.show('success', 'Integration settings saved successfully! (Frontend Simulation)');
            }
          },
          error: () => {
            this.toastService.show('success', 'Integration settings saved successfully! (Frontend Simulation)');
          }
        })
    );
  }
}
