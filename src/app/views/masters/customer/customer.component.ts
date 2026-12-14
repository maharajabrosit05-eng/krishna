import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { CustomerService } from './customer.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { CustomerModel } from '../../../shared/models/customer.model';
import { CustomerFormModalComponent } from '../../../shared/components/customer-form-modal/customer-form-modal.component';
import { CustomerOptionalColumnDef } from './models/customer-columns.model';

export type CustomerRow = CustomerModel;

@Component({
  selector: 'app-customer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent,
    CommonPageHeaderComponent,
    CustomerFormModalComponent
  ],
  templateUrl: './customer.component.html',
  styleUrls: ['./customer.component.scss']
})
export class CustomerComponent implements OnInit, OnDestroy {
  customers: CustomerRow[] = [];
  allCustomers: CustomerRow[] = [];
  loading: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentCustomer: CustomerRow = {};
  customerToDelete: CustomerRow | null = null;
  searchNameText: string = '';
  searchPhoneText: string = '';
  private fetchSubscription?: Subscription;

  // ── Columns Configuration & Customization (Matching Image 2) ─────────────
  readonly baseColumns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '45px', alignment: 'center' },
    { key: 'Customer_Name', label: 'CUSTOMER NAME', sortable: true, alignment: 'left' },
    { key: 'Phone_No', label: 'PHONE NUMBER', sortable: false, alignment: 'left' }
  ];

  readonly statusColumn: TableColumn = {
    key: 'Is_Active',
    label: 'STATUS',
    type: 'badge',
    sortable: true,
    alignment: 'center',
    width: '100px'
  };

  readonly optionalColumnsDef: CustomerOptionalColumnDef[] = [
    {
      key: 'Email',
      label: 'Email Address',
      col: { key: 'Email', label: 'EMAIL', sortable: false }
    },
    {
      key: 'GSTIN_No',
      label: 'GSTIN Number',
      col: { key: 'GSTIN_No', label: 'GSTIN', sortable: false }
    },
    {
      key: 'PAN_No',
      label: 'PAN Number',
      col: { key: 'PAN_No', label: 'PAN', sortable: false }
    },
    {
      key: 'Credit_Limit',
      label: 'Credit Limit (₹)',
      col: { key: 'Credit_Limit', label: 'CREDIT LIMIT', type: 'number', sortable: true, alignment: 'right' }
    },
    {
      key: 'Opening_Balance_To_Collect',
      label: 'Opening Balance (Collect)',
      col: { key: 'Opening_Balance_To_Collect', label: 'TO COLLECT', type: 'number', sortable: true, alignment: 'right' }
    },
    {
      key: 'Opening_Balance_To_Pay',
      label: 'Opening Balance (Pay)',
      col: { key: 'Opening_Balance_To_Pay', label: 'TO PAY', type: 'number', sortable: true, alignment: 'right' }
    },
    {
      key: 'Payment_Term_Days',
      label: 'Payment Terms (Days)',
      col: { key: 'Payment_Term_Days', label: 'TERMS (DAYS)', sortable: true, alignment: 'center' }
    },
    {
      key: 'Is_B2B',
      label: 'B2B Customer',
      col: { key: 'Is_B2B', label: 'B2B', sortable: true, alignment: 'center' }
    },
    {
      key: 'Address',
      label: 'Billing Address',
      col: { key: 'Address', label: 'ADDRESS', sortable: false }
    },
    {
      key: 'Billing_City',
      label: 'City',
      col: { key: 'Billing_City', label: 'CITY', sortable: true }
    },
    {
      key: 'Billing_State',
      label: 'State',
      col: { key: 'Billing_State', label: 'STATE', sortable: true }
    },
    {
      key: 'Billing_Pincode',
      label: 'Pincode',
      col: { key: 'Billing_Pincode', label: 'PINCODE', sortable: false }
    },
    {
      key: 'Delivery_Address',
      label: 'Delivery Address',
      col: { key: 'Delivery_Address', label: 'DELIVERY ADDRESS', sortable: false }
    },
    {
      key: 'Contact_Person_Name',
      label: 'Contact Person',
      col: { key: 'Contact_Person_Name', label: 'CONTACT PERSON', sortable: false }
    },
    {
      key: 'Contact_Phone',
      label: 'Contact Alt Phone',
      col: { key: 'Contact_Phone', label: 'ALT PHONE', sortable: false }
    },
    {
      key: 'Remarks',
      label: 'Remarks',
      col: { key: 'Remarks', label: 'REMARKS', sortable: false }
    },
    {
      key: 'DOB',
      label: 'Date of Birth / Anniversary',
      col: { key: 'DOB', label: 'DOB', sortable: true, alignment: 'center' }
    },
    {
      key: 'FSSAI_No',
      label: 'FSSAI License No',
      col: { key: 'FSSAI_No', label: 'FSSAI', sortable: true }
    }
  ];

  isColumnsDropdownOpen: boolean = false;
  columnsSearchQuery: string = '';
  activeOptionalColumnKeys: string[] = ['Email', 'GSTIN_No', 'Credit_Limit'];

  columns: TableColumn[] = [];

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isColumnsDropdownOpen = false;
  }

  constructor(
    private customerService: CustomerService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.loadSavedColumns();
    this.fetchCustomers();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  // ── Columns Customization Dropdown Methods ─────────────────────────────────
  get activeOptionalColumnsCount(): number {
    return this.activeOptionalColumnKeys.length;
  }

  get filteredOptionalColumns(): CustomerOptionalColumnDef[] {
    const q = (this.columnsSearchQuery || '').trim().toLowerCase();
    if (!q) return this.optionalColumnsDef;
    return this.optionalColumnsDef.filter(o =>
      o.label.toLowerCase().includes(q) || o.key.toLowerCase().includes(q)
    );
  }

  isOptionalColumnActive(key: string): boolean {
    return this.activeOptionalColumnKeys.includes(key);
  }

  toggleColumnsDropdown(event: Event): void {
    event.stopPropagation();
    this.isColumnsDropdownOpen = !this.isColumnsDropdownOpen;
    this.columnsSearchQuery = '';
  }

  toggleOptionalColumn(key: string): void {
    if (this.activeOptionalColumnKeys.includes(key)) {
      this.activeOptionalColumnKeys = this.activeOptionalColumnKeys.filter(k => k !== key);
    } else {
      this.activeOptionalColumnKeys = [...this.activeOptionalColumnKeys, key];
    }
    this.saveAndApplyColumns();
  }

  selectAllOptionalColumns(): void {
    this.activeOptionalColumnKeys = this.optionalColumnsDef.map(o => o.key);
    this.saveAndApplyColumns();
  }

  resetColumnsToDefault(): void {
    this.activeOptionalColumnKeys = ['Email', 'GSTIN_No', 'Credit_Limit'];
    this.saveAndApplyColumns();
  }

  private saveAndApplyColumns(): void {
    try {
      localStorage.setItem('smartpos_customer_visible_columns', JSON.stringify(this.activeOptionalColumnKeys));
    } catch (e) {
      console.warn('Could not save customer column preferences', e);
    }
    this.buildActiveColumns();
  }

  loadSavedColumns(): void {
    try {
      const saved = localStorage.getItem('smartpos_customer_visible_columns');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validKeys = this.optionalColumnsDef.map(o => o.key);
          this.activeOptionalColumnKeys = parsed.filter(k => validKeys.includes(k));
        }
      }
    } catch (e) {
      console.warn('Could not load saved customer columns', e);
    }
    this.buildActiveColumns();
  }

  private buildActiveColumns(): void {
    const activeCols = this.optionalColumnsDef
      .filter(o => this.activeOptionalColumnKeys.includes(o.key))
      .map(o => o.col);

    this.columns = [...this.baseColumns, ...activeCols, this.statusColumn];
    this.safeDetectChanges();
  }

  // ===== API CALL SECTION (list) =====
  fetchCustomers(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.customerService.getCustomers()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          const activeCustomers = (list || [])
            .sort((a: CustomerRow, b: CustomerRow) => (b.Customer_Code || '').localeCompare(a.Customer_Code || ''))
            .map((c: CustomerRow, index: number) => ({
              ...c,
              sno: index + 1
            }));
          this.allCustomers = [...activeCustomers];

          if (this.searchNameText && this.searchNameText.trim()) {
            this.searchByName(this.searchNameText.trim());
          } else {
            this.customers = [...activeCustomers];
          }
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Customers Error:', err);
          this.toastService.error('Customer', 'Failed to load customers.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== SEARCH LOGIC =====
  searchByName(name: string) {
    const term = name.toLowerCase().trim();
    if (!term) {
      this.customers = [...this.allCustomers];
    } else {
      this.customers = this.allCustomers
        .filter((c: CustomerRow) => (c.Customer_Name || '').toLowerCase().includes(term))
        .map((c: CustomerRow, index: number) => ({
          ...c,
          sno: index + 1
        }));
    }
    this.safeDetectChanges();
  }

  searchByPhone(phoneNo: string) {
    const phone = phoneNo.trim();
    if (!phone) {
      this.clearSearch();
      return;
    }
    this.loading = true;
    this.customerService.getCustomerByPhone(phone)
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          let list: any[] = [];
          if (res && res.data) {
            if (Array.isArray(res.data)) {
              list = res.data;
            } else {
              list = [res.data];
            }
          } else if (res) {
            if (Array.isArray(res)) {
              list = res;
            } else if (res.Customer_Code) {
              list = [res];
            }
          }

          this.customers = list
            .map((c: CustomerRow, index: number) => ({
              ...c,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Phone Search Error:', err);
          this.toastService.error('Customer', 'Failed to search by phone.');
          this.safeDetectChanges();
        }
      });
  }

  onSearch() {
    if (this.searchPhoneText && this.searchPhoneText.trim()) {
      this.searchByPhone(this.searchPhoneText.trim());
    } else if (this.searchNameText && this.searchNameText.trim()) {
      this.searchByName(this.searchNameText.trim());
    } else {
      this.clearSearch();
    }
  }

  onSearchName() {
    if (this.searchNameText && this.searchNameText.trim()) {
      this.searchByName(this.searchNameText.trim());
    } else {
      this.clearSearch();
    }
  }

  onSearchPhone() {
    if (this.searchPhoneText && this.searchPhoneText.trim()) {
      this.searchByPhone(this.searchPhoneText.trim());
    } else {
      this.clearSearch();
    }
  }

  clearSearch() {
    this.searchNameText = '';
    this.searchPhoneText = '';
    this.customers = [...this.allCustomers];
    this.safeDetectChanges();
  }

  onPhoneSearchInput(event: any) {
    const input = event.target;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) {
      val = val.substring(0, 10);
    }
    input.value = val;
    this.searchPhoneText = val;
    if (!val && !this.searchNameText) {
      this.clearSearch();
    }
  }

  onNameSearchInput(event: any) {
    const val = event.target.value;
    this.searchNameText = val;
    this.searchByName(val);
  }

  // ===== MODAL OPEN/CLOSE & SAVE HANDLERS =====
  openAddModal() {
    this.isEditMode = false;
    this.currentCustomer = { Is_Active: 'A' };
    this.showModal = true;
  }

  openEditModal(customer: any) {
    this.isEditMode = true;
    this.currentCustomer = { ...customer };
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.currentCustomer = {};
  }

  onCustomerSaved(savedCustomer: CustomerModel) {
    this.closeModal();
    this.fetchCustomers(true);
  }

  // ===== API CALL SECTION (delete) =====
  openDeleteModal(customer: any) {
    this.customerToDelete = customer;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.customerToDelete = null;
  }

  confirmDelete() {
    if (!this.customerToDelete?.Customer_Code) return;
    this.deleting = true;

    const targetCode = this.customerToDelete.Customer_Code;
    this.customers = this.customers.filter(c => c.Customer_Code !== targetCode);
    this.allCustomers = this.allCustomers.filter(c => c.Customer_Code !== targetCode);
    this.safeDetectChanges();

    this.customerService.deleteCustomer(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchCustomers(true);
        },
        error: (err) => {
          console.error('Delete Customer Error:', err);
          this.toastService.error('Customer', 'Failed to delete customer.');
          this.fetchCustomers();
        }
      });
  }
}
