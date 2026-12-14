import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchSettingsService } from '../branch-settings.service';
import { ToastService } from '../../../shared/services/toast.service';
import { BillingSettingsModel } from './models/billing-settings.model';
import { HsnGstService } from '../../masters/hsn-gst/hsn-gst.service';
import { AuthService } from '../../../core/auth/auth.service';
import { BranchService } from '../../masters/branch/branch.service';
import { ProductService } from '../../masters/product/product.service';

@Component({
  selector: 'app-billing-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './billing-settings.component.html',
  styleUrls: ['./billing-settings.component.scss']
})
export class BillingSettingsComponent implements OnInit, OnDestroy {
  public branchCode: string = '';
  public branchName: string = '';
  public branches: any[] = [];
  public isBranchDropdownOpen: boolean = false;
  public loading: boolean = false;
  public saving: boolean = false;
  public gstSlabs: any[] = [];
  public storageUsage: any = null;
  public storageLoading: boolean = false;

  public billing: BillingSettingsModel = new BillingSettingsModel();
  private subs: Subscription[] = [];

  private branchService = inject(BranchService);
  private productService = inject(ProductService);

  get selectedBranchDisplayName(): string {
    const b = this.branches.find(x => x.Branch_Code === this.branchCode);
    return b ? b.Branch_Name : (this.branchName || 'Select Branch');
  }

  toggleBranchDropdown(event: MouseEvent): void {
    event.stopPropagation();
    this.isBranchDropdownOpen = !this.isBranchDropdownOpen;
  }

  selectBranch(b: any, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.isBranchDropdownOpen = false;
    this.branchCode = b.Branch_Code;
    this.branchName = b.Branch_Name;
    this.settingsService.setSelectedSettingsBranch(b.Branch_Code, b.Branch_Name);
    this.loadData();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isBranchDropdownOpen = false;
  }

  constructor(
    private settingsService: BranchSettingsService,
    private hsnGstService: HsnGstService,
    public authService: AuthService,
    private cdr: ChangeDetectorRef,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    const sessionData = JSON.parse(localStorage.getItem('Login_Details') || '{}');
    const fallbackCode = sessionData?.Branch_Code || '';
    const fallbackName = sessionData?.Branch_Name || 'Main Branch';

    this.branchCode = this.settingsService.getSelectedSettingsBranchCode() || fallbackCode;
    this.branchName = this.settingsService.getSelectedSettingsBranchName() || fallbackName;

    if (this.authService.isAdmin()) {
      this.branchService.getBranches().subscribe({
        next: (res: any) => {
          const list = res?.data || (Array.isArray(res) ? res : []);
          this.branches = list.filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');
          if (this.branches.length > 0 && !this.branchCode) {
            this.branchCode = this.branches[0].Branch_Code;
            this.branchName = this.branches[0].Branch_Name;
            this.settingsService.setSelectedSettingsBranch(this.branchCode, this.branchName);
            this.loadData();
          }
        }
      });
    }

    this.loadGstSlabs();
    this.loadStorageUsage();
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  loadStorageUsage(): void {
    this.storageLoading = true;
    this.subs.push(
      this.productService.getStorageUsage().subscribe({
        next: (res: any) => {
          this.storageLoading = false;
          let resObj = res;
          if (typeof res === 'string') {
            try { resObj = JSON.parse(res); } catch (_) {}
          }
          if (resObj && (resObj.status || resObj.allocatedLimitMB !== undefined)) {
            this.storageUsage = resObj;
          }
          this.cdr.markForCheck();
        },
        error: () => {
          this.storageLoading = false;
          this.cdr.markForCheck();
        }
      })
    );
  }

  loadGstSlabs(): void {
    this.subs.push(
      this.hsnGstService.getGstList().subscribe({
        next: (res) => {
          this.gstSlabs = res?.data || [];
          this.cdr.markForCheck();
        },
        error: () => {
          this.toastService.show('error', 'Failed to load GST slabs from master');
        }
      })
    );
  }

  loadData(): void {
    this.loading = true;
    this.loadStorageUsage();
    this.subs.push(
      this.settingsService.getSettings(this.branchCode, 'BILLING')
        .pipe(finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res) {
              // Section 0 — Business Operating Mode
              this.billing.Business_Type = res.Business_Type || 'RESTAURANT';
              this.billing.Enable_Table_Management = res.Enable_Table_Management !== undefined ? (res.Enable_Table_Management === 'true' || res.Enable_Table_Management === true) : false;
              this.billing.Show_Product_Images = res.Show_Product_Images !== undefined ? (res.Show_Product_Images === 'true' || res.Show_Product_Images === true) : false;
              this.billing.Show_Product_Images_Classic = res.Show_Product_Images_Classic !== undefined ? (res.Show_Product_Images_Classic === 'true' || res.Show_Product_Images_Classic === true) : false;
              this.billing.Enable_Modern_POS = res.Enable_Modern_POS !== undefined ? (res.Enable_Modern_POS === 'true' || res.Enable_Modern_POS === true) : true;
              this.billing.Enable_Classic_POS = res.Enable_Classic_POS !== undefined ? (res.Enable_Classic_POS === 'true' || res.Enable_Classic_POS === true) : true;
              this.billing.Enable_Grams_Popup = res.Enable_Grams_Popup !== undefined ? (res.Enable_Grams_Popup === 'true' || res.Enable_Grams_Popup === true || res.Enable_Grams_Popup === '1' || res.Enable_Grams_Popup === 1) : false;
              this.billing.Enable_Billing_Sound = res.Enable_Billing_Sound !== undefined ? (res.Enable_Billing_Sound === 'true' || res.Enable_Billing_Sound === true || res.Enable_Billing_Sound === '1' || res.Enable_Billing_Sound === 1) : true;
              this.billing.Enable_Low_Stock_Badge = res.Enable_Low_Stock_Badge !== undefined ? (res.Enable_Low_Stock_Badge === 'true' || res.Enable_Low_Stock_Badge === true || res.Enable_Low_Stock_Badge === '1' || res.Enable_Low_Stock_Badge === 1) : false;

              // Section 1 — GST / Tax Settings
              this.billing.GST_Registered = res.GST_Registered !== undefined ? (res.GST_Registered === 'true' || res.GST_Registered === true) : false;
              this.billing.GSTIN_Number = res.GSTIN_Number || '';
              this.billing.GST_Inclusive = res.GST_Inclusive !== undefined ? (res.GST_Inclusive === 'true' || res.GST_Inclusive === true) : false;
              
              this.billing.Enable_Service_Charge = res.Enable_Service_Charge !== undefined ? (res.Enable_Service_Charge === 'true' || res.Enable_Service_Charge === true) : false;
              this.billing.Service_Charge_Type = (res.Service_Charge_Type as 'PCT' | 'FIXED') || 'PCT';
              this.billing.Service_Charge_Value = res.Service_Charge_Value !== undefined ? Number(res.Service_Charge_Value) : (res.Service_Charge_Pct !== undefined ? Number(res.Service_Charge_Pct) : 0);
              this.billing.Service_Charge_Pct = this.billing.Service_Charge_Value;

              this.billing.Enable_Delivery_Charge = res.Enable_Delivery_Charge !== undefined ? (res.Enable_Delivery_Charge === 'true' || res.Enable_Delivery_Charge === true) : false;
              this.billing.Delivery_Charge_Type = (res.Delivery_Charge_Type as 'PCT' | 'FIXED') || 'FIXED';
              this.billing.Delivery_Charge_Value = res.Delivery_Charge_Value !== undefined ? Number(res.Delivery_Charge_Value) : 0;

              this.billing.Allow_Manager_Override_Charge = res.Allow_Manager_Override_Charge !== undefined ? (res.Allow_Manager_Override_Charge === 'true' || res.Allow_Manager_Override_Charge === true) : true;
              this.billing.Allow_Cashier_Override_Charge = res.Allow_Cashier_Override_Charge !== undefined ? (res.Allow_Cashier_Override_Charge === 'true' || res.Allow_Cashier_Override_Charge === true) : false;
              this.billing.Allow_Waiter_Override_Charge = res.Allow_Waiter_Override_Charge !== undefined ? (res.Allow_Waiter_Override_Charge === 'true' || res.Allow_Waiter_Override_Charge === true) : false;

              this.billing.Default_GST_Slab = res.Default_GST_Slab !== undefined ? Number(res.Default_GST_Slab) : 5;
              this.billing.Per_Category_GST_Override = res.Per_Category_GST_Override !== undefined ? (res.Per_Category_GST_Override === 'true' || res.Per_Category_GST_Override === true) : false;
              // Section 2 — Billing Rules
              this.billing.Round_Off_Mode = res.Round_Off_Mode || 'NEAREST';
              this.billing.Min_Order_Value = res.Min_Order_Value !== undefined ? Number(res.Min_Order_Value) : 0;
              this.billing.Max_Discount_Pct = res.Max_Discount_Pct !== undefined ? Number(res.Max_Discount_Pct) : 100;
              this.billing.Auto_Discount_After_Amount = res.Auto_Discount_After_Amount !== undefined ? Number(res.Auto_Discount_After_Amount) : 0;
              this.billing.Auto_Discount_Pct = res.Auto_Discount_Pct !== undefined ? Number(res.Auto_Discount_Pct) : 0;
            }
          },
          error: () => {
            this.toastService.show('error', 'Failed to load business configuration');
          }
        })
    );
  }

  save(): void {
    this.saving = true;
    this.billing.Service_Charge_Pct = this.billing.Service_Charge_Value;

    this.subs.push(
      this.settingsService.saveSettings(this.branchCode, 'BILLING', this.billing)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }))
        .subscribe({
          next: (res) => {
            if (res && res.status) {
              this.toastService.show('success', 'Business configuration saved successfully!');
            } else {
              this.toastService.show('error', res?.message || 'Failed to save configuration');
            }
          },
          error: () => {
            this.toastService.show('error', 'Network error saving configuration');
          }
        })
    );
  }
}
