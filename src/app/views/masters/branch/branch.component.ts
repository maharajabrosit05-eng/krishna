import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { BranchService } from './branch.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { AppSettingsService } from '../../app-settings/app-settings.service';

export interface BranchRow {
  sno?: number;
  Branch_Id?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Phone_No?: string | null;
  Mobile_No?: string | null;
  Email?: string | null;
  Website?: string | null;
  Address?: string;
  Pin_Code?: string;
  Country_Name?: string;
  State_Name?: string;
  State_Code?: string;
  City?: string | null;
  GST_UIN?: string | null;
  Service_Tax_No?: string | null;
  PAN_No?: string | null;
  CIN_No?: string | null;
  FSSAI_No?: string | null;
  Header?: string | null;
  Footer?: string | null;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-branch',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './branch.component.html',
  styleUrls: ['./branch.component.scss']
})
export class BranchComponent implements OnInit, OnDestroy {
  branches: BranchRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentBranch: BranchRow = {};
  branchToDelete: BranchRow | null = null;
  private fetchSubscription?: Subscription;

  // Pincode lookup and tax toggle
  addTaxDetails: boolean = false;
  isPincodeAutoPopulated: boolean = false;
  isStateCodeAutoPopulated: boolean = false;
  pincodeErrorMessage: string = '';
  nameErrorMessage: string = '';
  districtRef: string = '';

  baseColumns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'City', label: 'City', sortable: true },
    { key: 'Mobile_No', label: 'Mobile No', sortable: false },
    { key: 'GST_UIN', label: 'GST No', sortable: false },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  optionalColumnsDef: { key: string; label: string; col: TableColumn }[] = [
    { key: 'Email', label: 'Email', col: { key: 'Email', label: 'Email', sortable: true } },
    { key: 'Phone_No', label: 'Phone', col: { key: 'Phone_No', label: 'Phone', sortable: true } },
    { key: 'Address', label: 'Address', col: { key: 'Address', label: 'Address', sortable: false } },
    { key: 'Pin_Code', label: 'Pin Code', col: { key: 'Pin_Code', label: 'Pin Code', sortable: true } },
    { key: 'State_Name', label: 'State', col: { key: 'State_Name', label: 'State', sortable: true } },
    { key: 'PAN_No', label: 'PAN No', col: { key: 'PAN_No', label: 'PAN No', sortable: true } },
    { key: 'FSSAI_No', label: 'FSSAI No', col: { key: 'FSSAI_No', label: 'FSSAI No', sortable: true } },
    { key: 'Service_Tax_No', label: 'Service Tax No', col: { key: 'Service_Tax_No', label: 'Service Tax No', sortable: true } },
    { key: 'CIN_No', label: 'CIN No', col: { key: 'CIN_No', label: 'CIN No', sortable: true } },
    { key: 'Header', label: 'Header', col: { key: 'Header', label: 'Header', sortable: false } },
    { key: 'Footer', label: 'Footer', col: { key: 'Footer', label: 'Footer', sortable: false } }
  ];

  activeOptionalColumnKeys: string[] = [];
  isColumnsDropdownOpen: boolean = false;
  columnsSearchQuery: string = '';

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'City', label: 'City', sortable: true },
    { key: 'Mobile_No', label: 'Mobile No', sortable: false },
    { key: 'GST_UIN', label: 'GST No', sortable: false },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  private readonly STORAGE_KEY = 'smartpos_branch_table_columns';

  @HostListener('document:click')
  onDocumentClick() {
    this.isColumnsDropdownOpen = false;
  }

  loadSavedColumnPreferences() {
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          this.activeOptionalColumnKeys = parsed;
        }
      }
    } catch (_) { }
    this.rebuildColumns();
  }

  saveColumnPreferences() {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.activeOptionalColumnKeys));
    } catch (_) { }
  }

  rebuildColumns() {
    const activeOpts = this.optionalColumnsDef
      .filter(o => this.activeOptionalColumnKeys.includes(o.key))
      .map(o => o.col);
    // Keep the Status column last: base columns (except the last one) + optional columns + Status
    const lastIndex = this.baseColumns.length - 1;
    this.columns = [...this.baseColumns.slice(0, lastIndex), ...activeOpts, this.baseColumns[lastIndex]];
    this.safeDetectChanges();
  }

  toggleColumnsDropdown(event: Event) {
    event.stopPropagation();
    this.isColumnsDropdownOpen = !this.isColumnsDropdownOpen;
  }

  toggleOptionalColumn(key: string) {
    if (this.activeOptionalColumnKeys.includes(key)) {
      this.activeOptionalColumnKeys = this.activeOptionalColumnKeys.filter(k => k !== key);
    } else {
      this.activeOptionalColumnKeys.push(key);
    }
    this.saveColumnPreferences();
    this.rebuildColumns();
  }

  isOptionalColumnActive(key: string): boolean {
    return this.activeOptionalColumnKeys.includes(key);
  }

  selectAllOptionalColumns() {
    this.activeOptionalColumnKeys = this.optionalColumnsDef.map(o => o.key);
    this.saveColumnPreferences();
    this.rebuildColumns();
  }

  resetColumnsToDefault() {
    this.activeOptionalColumnKeys = [];
    this.saveColumnPreferences();
    this.rebuildColumns();
  }

  get activeOptionalColumnsCount(): number {
    return this.activeOptionalColumnKeys.length;
  }

  get filteredOptionalColumns() {
    const q = (this.columnsSearchQuery || '').trim().toLowerCase();
    if (!q) return this.optionalColumnsDef;
    return this.optionalColumnsDef.filter(o => o.label.toLowerCase().includes(q));
  }

  constructor(
    private branchService: BranchService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private http: HttpClient,
    private appSettingsService: AppSettingsService
  ) { }

  ngOnInit() {
    this.loadSavedColumnPreferences();
    this.fetchBranches();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  // Safe change detection - does not interrupt the current render cycle
  private safeDetectChanges(): void {
    Promise.resolve().then(() => {
      this.cdr.detectChanges();
    });
  }

  onPincodeInput() {
    const pin = this.currentBranch.Pin_Code || '';
    const cleanPin = pin.replace(/\D/g, '');
    this.currentBranch.Pin_Code = cleanPin;

    if (cleanPin.length === 6) {
      this.lookupPincode(cleanPin);
    } else {
      this.pincodeErrorMessage = '';
      if (this.isPincodeAutoPopulated) {
        this.clearPincodeFields();
      }
    }
  }

  lookupPincode(pincode: string) {
    this.pincodeErrorMessage = '';
    this.safeDetectChanges();

    this.branchService.getPincodeDetails(pincode).subscribe({
      next: (res) => {
        if (res && res[0] && res[0].Status === 'Success' && res[0].PostOffice && res[0].PostOffice.length > 0) {
          const po = res[0].PostOffice[0];
          this.currentBranch.Country_Name = po.Country || '';
          this.currentBranch.State_Name = po.State || '';
          this.districtRef = po.District || '';
          this.isPincodeAutoPopulated = true;
          this.pincodeErrorMessage = '';

          if (po.State) {
            this.lookupStateCode(po.State);
          } else {
            this.isStateCodeAutoPopulated = false;
          }
        } else {
          this.clearPincodeFields();
          this.pincodeErrorMessage = 'Could not find location for this pincode.';
        }
        this.safeDetectChanges();
      },
      error: (err) => {
        this.clearPincodeFields();
        this.pincodeErrorMessage = 'Could not find location for this pincode.';
        this.safeDetectChanges();
      }
    });
  }

  lookupStateCode(stateName: string) {
    this.branchService.getStateCode(stateName).subscribe({
      next: (res) => {
        console.log('State Code API Response:', res);
        let code = '';
        if (res) {
          if (typeof res === 'string') {
            code = res;
          } else {
            let target = res;
            if (res.data !== undefined && res.data !== null) {
              if (typeof res.data === 'string') {
                code = res.data;
              } else if (typeof res.data === 'object') {
                target = res.data;
              }
            }

            if (!code && typeof target === 'object') {
              const keys = ['state_code', 'statecode', 'state_Code', 'stateCode', 'State_Code', 'StateCode', 'code'];
              for (const k of keys) {
                if (target[k] !== undefined && target[k] !== null) {
                  code = String(target[k]);
                  break;
                }
              }
              if (!code) {
                for (const key of Object.keys(target)) {
                  const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                  if (norm === 'statecode' || norm === 'code') {
                    if (target[key] !== undefined && target[key] !== null) {
                      code = String(target[key]);
                      break;
                    }
                  }
                }
              }
            }
          }
        }

        console.log('Extracted State Code:', code);

        if (code && String(code).trim()) {
          this.currentBranch.State_Code = String(code).trim();
          this.isStateCodeAutoPopulated = true;
        } else {
          this.isStateCodeAutoPopulated = false;
        }
        this.safeDetectChanges();
      },
      error: (err) => {
        console.error('State Code Lookup Error:', err);
        this.isStateCodeAutoPopulated = false;
        this.safeDetectChanges();
      }
    });
  }

  clearPincodeFields() {
    this.currentBranch.Country_Name = '';
    this.currentBranch.State_Name = '';
    this.currentBranch.State_Code = '';
    this.districtRef = '';
    this.isPincodeAutoPopulated = false;
    this.isStateCodeAutoPopulated = false;
  }

  onTaxToggleChange() {
    if (!this.addTaxDetails) {
      this.currentBranch.GST_UIN = '';
      this.currentBranch.Service_Tax_No = '';
      this.currentBranch.PAN_No = '';
      this.currentBranch.CIN_No = '';
    }
  }

  // ===== API CALL SECTION (list / get) =====
  fetchBranches(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.branchService.getBranches()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.branches = (list || [])
            .sort((a: BranchRow, b: BranchRow) => (parseInt(b.Branch_Id || '0', 10) || 0) - (parseInt(a.Branch_Id || '0', 10) || 0))
            .map((b: BranchRow, index: number) => ({
              ...b,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Branches Error:', err);
          this.toastService.error('Branch', 'Failed to load branches.');
          this.safeDetectChanges();
        }
      });
  }

  validateBranchName(): boolean {
    this.nameErrorMessage = '';
    const name = (this.currentBranch.Branch_Name || '').trim().toLowerCase();
    if (!name) return true; // the "required" message is handled by the form

    const exists = this.branches.some(
      b => (b.Branch_Name || '').trim().toLowerCase() === name &&
        b.Branch_Code !== this.currentBranch.Branch_Code
    );

    //     const exists = this.branches.some(
    //   b => (b.Branch_Name || '').trim().toLowerCase() === name &&
    //        b.Branch_Code !== this.currentBranch.Branch_Code &&
    //        b.Is_Active !== 'D'
    // );


    if (exists) {
      this.nameErrorMessage = 'Branch name already exists.';
      this.safeDetectChanges();
      return false;
    }
    this.safeDetectChanges();
    return true;
  }

  onPhoneInput(event: any) {
    const input = event.target;
    let val = input.value.replace(/[^0-9+\-()\s/]/g, '');
    if (val.length > 20) {
      val = val.substring(0, 20);
    }
    input.value = val;
    this.currentBranch.Phone_No = val;
  }

  onMobileInput(event: any) {
    const input = event.target;
    let val = input.value.replace(/[^0-9+\-()\s/]/g, '');
    if (val.length > 20) {
      val = val.substring(0, 20);
    }
    input.value = val;
    this.currentBranch.Mobile_No = val;
  }

  // ===== API CALL SECTION (create / update) =====
  saveBranch(form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    const cleanBranch = {
      ...this.currentBranch,
      Branch_Name: this.currentBranch.Branch_Name?.trim(),
      Phone_No: this.currentBranch.Phone_No?.trim() || null,
      Mobile_No: this.currentBranch.Mobile_No?.trim() || null,
      Email: this.currentBranch.Email?.trim() || null,
      Website: this.currentBranch.Website?.trim() || null,
      Address: this.currentBranch.Address?.trim(),
      Pin_Code: this.currentBranch.Pin_Code?.trim(),
      Country_Name: this.currentBranch.Country_Name?.trim(),
      State_Name: this.currentBranch.State_Name?.trim(),
      State_Code: this.currentBranch.State_Code?.trim(),
      City: this.currentBranch.City?.trim() || null,
      GST_UIN: this.addTaxDetails ? (this.currentBranch.GST_UIN?.trim() || null) : null,
      Service_Tax_No: this.addTaxDetails ? (this.currentBranch.Service_Tax_No?.trim() || null) : null,
      PAN_No: this.addTaxDetails ? (this.currentBranch.PAN_No?.trim() || null) : null,
      CIN_No: this.addTaxDetails ? (this.currentBranch.CIN_No?.trim() || null) : null,
      FSSAI_No: this.addTaxDetails ? (this.currentBranch.FSSAI_No?.trim() || null) : null,
      Header: this.currentBranch.Header?.trim() || null,
      Footer: this.currentBranch.Footer?.trim() || null
    };

    // Branch Name is the only mandatory field
    if (!cleanBranch.Branch_Name) {
      this.toastService.error('Branch', 'Branch Name is required.');
      this.saving = false;
      return;
    }

    // Duplicate Branch Name check (case-insensitive)
    if (!this.validateBranchName()) {
      this.toastService.error('Branch', this.nameErrorMessage);
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...cleanBranch,
        Updated_By: 'admin',
        Updated_On: now
      };
      const updatedItem = { ...payload };
      this.branches = this.branches.map(b => b.Branch_Code === updatedItem.Branch_Code ? updatedItem : b);
      this.safeDetectChanges();

      this.branchService.updateBranch(payload.Branch_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Branch', 'updated');
            this.closeModal();
            this.fetchBranches(true);
            // Refresh the receipt print cache in case Header / Footer changed
            this.appSettingsService.refreshBranchPrintCache(payload.Branch_Code!);
          },
          error: () => {
            this.toastService.error('Branch');
            this.fetchBranches();
          }
        });
    } else {
      const payload = {
        ...cleanBranch,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const tempId = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Branch_Code: tempCode, Branch_Id: tempId };

      this.branches = [optItem, ...this.branches].map((b: any, index: number) => ({
        ...b,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.branchService.createBranch(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Branch', 'created');
            if (form) {
              form.resetForm({ Is_Active: 'A' });
            }
            this.currentBranch = { Is_Active: 'A' };
            this.fetchBranches(true);
          },
          error: () => {
            this.toastService.error('Branch');
            this.fetchBranches();
          }
        });
    }
  }

  // ===== API CALL SECTION (deactivate) =====
  confirmDelete() {
    if (!this.branchToDelete?.Branch_Code) return;
    this.deleting = true;

    const targetCode = this.branchToDelete.Branch_Code;
    this.branches = this.branches.filter(b => b.Branch_Code !== targetCode);
    this.safeDetectChanges();

    const deactivationPayload = {
      ...this.branchToDelete,
      Is_Active: 'D',
      Updated_By: 'admin',
      Updated_On: new Date().toISOString()
    };

    this.branchService.deactivateBranch(deactivationPayload)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchBranches(true);
        },
        error: (err) => {
          console.error('Delete Branch Error:', err);
          this.toastService.error('Branch', 'Failed to deactivate branch.');
          this.fetchBranches();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.nameErrorMessage = '';
    this.currentBranch = { Is_Active: 'A' };
    this.addTaxDetails = false;
    this.isPincodeAutoPopulated = false;
    this.isStateCodeAutoPopulated = false;
    this.pincodeErrorMessage = '';
    this.districtRef = '';
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(branch: any) {
    this.isEditMode = true;
    this.nameErrorMessage = '';
    this.currentBranch = { ...branch };

    if (this.currentBranch.GST_UIN || this.currentBranch.Service_Tax_No ||
      this.currentBranch.PAN_No || this.currentBranch.CIN_No || this.currentBranch.FSSAI_No) {
      this.addTaxDetails = true;
    } else {
      this.addTaxDetails = false;
    }

    if (this.currentBranch.Pin_Code && this.currentBranch.Pin_Code.length === 6) {
      this.isPincodeAutoPopulated = true;
      if (this.currentBranch.State_Code) {
        this.isStateCodeAutoPopulated = true;
      }
      this.lookupPincode(this.currentBranch.Pin_Code);
    } else {
      this.isPincodeAutoPopulated = false;
      this.isStateCodeAutoPopulated = false;
      this.pincodeErrorMessage = '';
      this.districtRef = '';
    }

    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.nameErrorMessage = '';
    this.currentBranch = {};
    this.addTaxDetails = false;
    this.isPincodeAutoPopulated = false;
    this.isStateCodeAutoPopulated = false;
    this.pincodeErrorMessage = '';
    this.districtRef = '';
    this.safeDetectChanges();
  }

  openDeleteModal(branch: any) {
    this.branchToDelete = branch;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.branchToDelete = null;
  }

  toggleActiveState(event: any) {
    this.currentBranch.Is_Active = event.target.checked ? 'A' : 'D';
  }
}