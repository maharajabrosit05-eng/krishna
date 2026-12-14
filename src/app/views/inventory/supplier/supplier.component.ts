import { Component, OnInit, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { SupplierService } from './supplier.service';
import { SupplierModel, StateItemModel } from './models/supplier.model';

@Component({
  selector: 'app-supplier',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './supplier.component.html',
  styleUrls: ['./supplier.component.scss']
})
export class SupplierComponent implements OnInit {
  suppliers: SupplierModel[] = [];
  states: StateItemModel[] = [];
  loading = false;
  saving = false;
  deleting = false;

  showModal = false;
  showDeleteModal = false;
  isEditMode = false;

  currentSupplier: SupplierModel = this.getEmptySupplier();
  supplierToDelete?: SupplierModel;

  
  baseColumns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Account_Name', label: 'Supplier Name', sortable: true },
    { key: 'Contact_Person', label: 'Contact Person', sortable: true },
    { key: 'Mobile_No', label: 'Mobile No', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  optionalColumnsDef: { key: string; label: string; col: TableColumn }[] = [
    { key: 'City', label: 'City', col: { key: 'City', label: 'City', sortable: true } },
    { key: 'State_Name', label: 'State', col: { key: 'State_Name', label: 'State', sortable: true } },
    { key: 'GST_No', label: 'GST No', col: { key: 'GST_No', label: 'GST No', sortable: true } },
    { key: 'Company_Short_Name', label: 'Short Name', col: { key: 'Company_Short_Name', label: 'Short Name', sortable: true } },
    { key: 'Email_Id', label: 'Email', col: { key: 'Email_Id', label: 'Email', sortable: true } },
    { key: 'Contact_Phone', label: 'Phone', col: { key: 'Contact_Phone', label: 'Phone', sortable: true } },
    { key: 'Designation', label: 'Designation', col: { key: 'Designation', label: 'Designation', sortable: true } },
    { key: 'Address', label: 'Address', col: { key: 'Address', label: 'Address', sortable: false } },
    { key: 'Pin_Code', label: 'Pin Code', col: { key: 'Pin_Code', label: 'Pin Code', sortable: true } },
    { key: 'PAN_No', label: 'PAN No', col: { key: 'PAN_No', label: 'PAN No', sortable: true } },
    { key: 'CIN_No', label: 'CIN No', col: { key: 'CIN_No', label: 'CIN No', sortable: true } },
    { key: 'Opening_Balance_To_Pay', label: 'To Pay (₹)', col: { key: 'Opening_Balance_To_Pay', label: 'To Pay (₹)', type: 'number', sortable: true, alignment: 'right' } },
    { key: 'Payment_Term_Days', label: 'Credit Terms', col: { key: 'Payment_Term_Days', label: 'Credit (Days)', type: 'number', sortable: true, alignment: 'center' } },
    { key: 'Credit_Limit', label: 'Credit Limit (₹)', col: { key: 'Credit_Limit', label: 'Credit Limit (₹)', type: 'number', sortable: true, alignment: 'right' } },
    { key: 'Bank_Name', label: 'Bank Name', col: { key: 'Bank_Name', label: 'Bank Name', sortable: true } },
    { key: 'Account_Number', label: 'Account No', col: { key: 'Account_Number', label: 'Account No', sortable: true } },
    { key: 'IFSC_Code', label: 'IFSC Code', col: { key: 'IFSC_Code', label: 'IFSC Code', sortable: true } },
    { key: 'GST_Treatment', label: 'GST Treatment', col: { key: 'GST_Treatment', label: 'GST Treatment', sortable: true } },
    { key: 'FSSAI_No', label: 'FSSAI No', col: { key: 'FSSAI_No', label: 'FSSAI No', sortable: true } }
  ];

  readonly gstTreatments: string[] = [
    'Registred Business - Regular',
    'Registred Business - Composition',
    'Unregistered Business',
    'Overseas Business',
    'Deemed Export'
  ];

  readonly paymentModes: string[] = ['BANK TRANSFER', 'CHEQUE', 'UPI', 'CASH'];

  activeOptionalColumnKeys: string[] = ['City', 'State_Name', 'GST_No'];
  isColumnsDropdownOpen: boolean = false;
  columnsSearchQuery: string = '';

  columns: TableColumn[] = [];

  private readonly STORAGE_KEY = 'smartpos_supplier_table_columns';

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
    } catch (_) {}
    this.rebuildColumns();
  }

  saveColumnPreferences() {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.activeOptionalColumnKeys));
    } catch (_) {}
  }

  rebuildColumns() {
    const activeOpts = this.optionalColumnsDef
      .filter(o => this.activeOptionalColumnKeys.includes(o.key))
      .map(o => o.col);
    this.columns = [...this.baseColumns.slice(0, 4), ...activeOpts, this.baseColumns[4]];
    this.cdr.detectChanges();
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
    this.activeOptionalColumnKeys = ['City', 'State_Name', 'GST_No'];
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
    private supplierService: SupplierService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadSavedColumnPreferences();
    this.loadStates();
    this.loadSuppliers();
  }

  loadStates(): void {
    this.supplierService.getStates().subscribe({
      next: (res) => {
        if (res && res.status && Array.isArray(res.data)) {
          this.states = res.data;
        }
        this.cdr.detectChanges();
      },
      error: () => {
        // Fallback default state
        this.states = [
          { State_Code: '33', State_Name: 'TAMIL NADU' },
          { State_Code: '32', State_Name: 'KERALA' },
          { State_Code: '29', State_Name: 'KARNATAKA' },
          { State_Code: '37', State_Name: 'ANDHRA PRADESH' }
        ];
        this.cdr.detectChanges();
      }
    });
  }

  getEmptySupplier(): SupplierModel {
    return {
      Supplier_Code: '',
      Account_Name: '',
      Company_Short_Name: '',
      Contact_Person: '',
      Contact_Phone: '',
      Designation: '',
      Mobile_No: '',
      Email_Id: '',
      Website: '',
      Address: '',
      City: '',
      Pin_Code: '',
      State_Name: 'TAMIL NADU',
      State_Code: '33',
      GST_No: '',
      PAN_No: '',
      CIN_No: '',
      GST_Treatment: 'Registred Business - Regular',
      FSSAI_No: '',
      Bank_Name: '',
      Account_Number: '',
      IFSC_Code: '',
      Branch_Name: '',
      Account_Holder_Name: '',
      Opening_Balance_To_Pay: 0,
      Opening_Balance_To_Collect: 0,
      Payment_Term_Days: 0,
      Credit_Limit: 0,
      Preferred_Payment_Mode: 'BANK TRANSFER',
      Dispatch_Address: '',
      Dispatch_City: '',
      Dispatch_State: 'TAMIL NADU',
      Dispatch_Pincode: '',
      Is_Same_As_Billing: 'Y',
      Is_Active: 'A'
    };
  }

  loadSuppliers(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.supplierService.getSuppliers('A').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          this.suppliers = (res.data || []).map((row: any, idx: number) => ({
            ...this.mapToModel(row),
            sno: idx + 1
          }));
        } else {
          this.suppliers = [];
          if (res && res.message) {
            this.toastService.show('error', res.message);
          }
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load suppliers: ' + (err.message || 'Server error'));
        this.cdr.detectChanges();
      }
    });
  }

  mapToModel(row: any): SupplierModel {
    if (!row) return this.getEmptySupplier();
    const get = (key: string) => {
      if (row[key] !== undefined && row[key] !== null) return row[key];
      const target = key.toLowerCase();
      const found = Object.keys(row).find(k => k.toLowerCase() === target);
      return (found && row[found] !== undefined && row[found] !== null) ? row[found] : '';
    };

    const accountName = get('Account_Name') || get('Supplier_Name') || '';
    const mobile = get('Mobile_No') || get('Phone') || '';
    const gst = get('GST_No') || get('GSTIN') || '';
    const email = get('Email_Id') || get('Email') || '';
    const stateName = get('State_Name') || get('State') || 'TAMIL NADU';

    return {
      Supplier_Id: get('Supplier_Id') ? Number(get('Supplier_Id')) : 0,
      Supplier_Code: get('Supplier_Code') || '',
      Account_Name: accountName,
      Company_Short_Name: get('Company_Short_Name') || '',
      Contact_Person: get('Contact_Person') || '',
      Contact_Phone: get('Contact_Phone') || '',
      Designation: get('Designation') || '',
      Mobile_No: mobile,
      Email_Id: email,
      Website: get('Website') || '',
      Address: get('Address') || '',
      City: get('City') || '',
      Pin_Code: get('Pin_Code') || '',
      State_Name: stateName,
      State_Code: get('State_Code') || '33',
      GST_No: gst,
      PAN_No: get('PAN_No') || '',
      CIN_No: get('CIN_No') || '',
      GST_Treatment: get('GST_Treatment') || 'Registred Business - Regular',
      FSSAI_No: get('FSSAI_No') || '',
      // Banking
      Bank_Name: get('Bank_Name') || '',
      Account_Number: get('Account_Number') || '',
      IFSC_Code: get('IFSC_Code') || '',
      Branch_Name: get('Branch_Name') || '',
      Account_Holder_Name: get('Account_Holder_Name') || '',
      // Financial
      Opening_Balance_To_Pay: get('Opening_Balance_To_Pay') ? Number(get('Opening_Balance_To_Pay')) : 0,
      Opening_Balance_To_Collect: get('Opening_Balance_To_Collect') ? Number(get('Opening_Balance_To_Collect')) : 0,
      Payment_Term_Days: get('Payment_Term_Days') ? Number(get('Payment_Term_Days')) : 0,
      Credit_Limit: get('Credit_Limit') ? Number(get('Credit_Limit')) : 0,
      Preferred_Payment_Mode: get('Preferred_Payment_Mode') || 'BANK TRANSFER',
      // Dispatch
      Dispatch_Address: get('Dispatch_Address') || '',
      Dispatch_City: get('Dispatch_City') || '',
      Dispatch_State: get('Dispatch_State') || 'TAMIL NADU',
      Dispatch_Pincode: get('Dispatch_Pincode') || '',
      Is_Same_As_Billing: get('Is_Same_As_Billing') || 'Y',
      Is_Active: get('Is_Active') || 'A',
      // Aliases
      Supplier_Name: accountName,
      Phone: mobile,
      GSTIN: gst,
      Email: email,
      State: stateName
    };
  }

  toggleSameAsBilling(event: any): void {
    this.currentSupplier.Is_Same_As_Billing = event.target.checked ? 'Y' : 'N';
    if (this.currentSupplier.Is_Same_As_Billing === 'Y') {
      this.syncBillingToDispatch();
    }
  }

  syncBillingToDispatch(): void {
    if (this.currentSupplier.Is_Same_As_Billing === 'Y') {
      this.currentSupplier.Dispatch_Address = this.currentSupplier.Address;
      this.currentSupplier.Dispatch_City = this.currentSupplier.City;
      this.currentSupplier.Dispatch_State = this.currentSupplier.State_Name;
      this.currentSupplier.Dispatch_Pincode = this.currentSupplier.Pin_Code;
    }
  }

  onStateChange(): void {
    if (!this.currentSupplier.State_Name) return;
    const selected = this.states.find(s => s.State_Name.toUpperCase() === this.currentSupplier.State_Name?.toUpperCase());
    if (selected) {
      this.currentSupplier.State_Code = selected.State_Code;
    }
  }

  onGstInput(): void {
    if (this.currentSupplier.GST_No) {
      this.currentSupplier.GST_No = this.currentSupplier.GST_No.toUpperCase().trim();
      if (this.currentSupplier.GST_No.length === 15 && (!this.currentSupplier.PAN_No || this.currentSupplier.PAN_No.trim() === '')) {
        // Auto-extract PAN (chars 3 to 12)
        this.currentSupplier.PAN_No = this.currentSupplier.GST_No.substring(2, 12);
      }
      if (this.currentSupplier.GST_No.length >= 2 && (!this.currentSupplier.State_Code || this.currentSupplier.State_Code.trim() === '')) {
        const gstStateCode = this.currentSupplier.GST_No.substring(0, 2);
        const matchState = this.states.find(s => s.State_Code === gstStateCode);
        if (matchState) {
          this.currentSupplier.State_Code = matchState.State_Code;
          this.currentSupplier.State_Name = matchState.State_Name;
        }
      }
    }
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.currentSupplier = this.getEmptySupplier();
    this.showModal = true;
    this.cdr.detectChanges();
  }

  openEditModal(row: any): void {
    this.isEditMode = true;
    this.currentSupplier = this.mapToModel(row);
    this.showModal = true;
    this.cdr.detectChanges();
  }

  closeModal(): void {
    this.showModal = false;
    this.currentSupplier = this.getEmptySupplier();
    this.cdr.detectChanges();
  }

  saveSupplier(form: NgForm): void {
    const accName = (this.currentSupplier.Account_Name || this.currentSupplier.Supplier_Name || '').trim();
    if (form.invalid || !accName) {
      this.toastService.show('error', 'Please fill in all required fields (Account Name is required).');
      return;
    }

    this.currentSupplier.Account_Name = accName;
    this.currentSupplier.Supplier_Name = accName;
    this.saving = true;
    this.cdr.detectChanges();

    this.supplierService.saveSupplier(this.currentSupplier).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Supplier saved successfully.');
          this.closeModal();
          this.loadSuppliers();
        } else {
          this.toastService.show('error', res.message || 'Error saving supplier.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', 'Server error while saving supplier: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  openDeleteModal(row: any): void {
    this.supplierToDelete = this.mapToModel(row);
    this.showDeleteModal = true;
    this.cdr.detectChanges();
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.supplierToDelete = undefined;
  }

  confirmDelete(): void {
    if (!this.supplierToDelete?.Supplier_Code) return;

    this.deleting = true;
    this.cdr.detectChanges();
    this.supplierService.deleteSupplier(this.supplierToDelete.Supplier_Code).subscribe({
      next: (res) => {
        this.deleting = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Supplier deleted successfully.');
          this.closeDeleteModal();
          this.loadSuppliers();
        } else {
          this.toastService.show('error', res.message || 'Failed to delete supplier.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deleting = false;
        this.toastService.show('error', 'Server error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  toggleActiveState(event: any): void {
    this.currentSupplier.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
