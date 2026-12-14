import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { CustomerModel } from '../../models/customer.model';
import { CustomerService } from '../../../views/masters/customer/customer.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-customer-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customer-form-modal.component.html',
  styleUrls: ['./customer-form-modal.component.scss']
})
export class CustomerFormModalComponent implements OnInit, OnChanges {
  @Input() show: boolean = false;
  @Input() isEditMode: boolean = false;
  @Input() customerData: CustomerModel | null = null;
  @Input() allCustomers: CustomerModel[] = [];

  @Output() close = new EventEmitter<void>();
  @Output() saved = new EventEmitter<CustomerModel>();

  saving: boolean = false;

  // Accordion toggle states
  isPaymentDetailsOpen: boolean = true;
  isCommunicationDetailsOpen: boolean = true;
  isContactDetailsOpen: boolean = true;

  // Current Working Customer Object
  formCustomer: CustomerModel = this.getFreshCustomer();

  // Dropdown options
  statesList: string[] = [
    'ANDAMAN & NICOBAR ISLANDS', 'ANDHRA PRADESH', 'ARUNACHAL PRADESH', 'ASSAM', 'BIHAR',
    'CHANDIGARH', 'CHHATTISGARH', 'DADRA & NAGAR HAVELI', 'DAMAN & DIU', 'DELHI', 'GOA',
    'GUJARAT', 'HARYANA', 'HIMACHAL PRADESH', 'JAMMU & KASHMIR', 'JHARKHAND', 'KARNATAKA',
    'KERALA', 'LADAKH', 'LAKSHADWEEP', 'MADHYA PRADESH', 'MAHARASHTRA', 'MANIPUR', 'MEGHALAYA',
    'MIZORAM', 'NAGALAND', 'ODISHA', 'PUDUCHERRY', 'PUNJAB', 'RAJASTHAN', 'SIKKIM',
    'TAMIL NADU', 'TELANGANA', 'TRIPURA', 'UTTAR PRADESH', 'UTTARAKHAND', 'WEST BENGAL'
  ];

  gstTypes: string[] = [
    'Unregistered Business',
    'Registered Business - Regular',
    'Composition Scheme',
    'Consumer'
  ];

  currenciesList: string[] = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'SGD'];

  paymentModes: string[] = ['Cash', 'UPI', 'Bank Transfer', 'Credit', 'Cheque', 'Card'];

  countriesList: string[] = ['India', 'United Arab Emirates', 'United States', 'Singapore', 'Saudi Arabia', 'Qatar', 'Malaysia', 'United Kingdom'];

  constructor(
    private customerService: CustomerService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.initForm();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['show'] && this.show) {
      this.initForm();
    }
  }

  private getFreshCustomer(): CustomerModel {
    return {
      Customer_Name: '',
      Phone_No: '',
      Email: '',
      Website: '',
      Is_B2B: 'N',

      GST_State: 'TAMIL NADU',
      GST_Type: 'Unregistered Business',
      GSTIN_No: '',
      PAN_No: '',
      CIN_No: '',

      Opening_Balance_To_Pay: 0,
      Opening_Balance_To_Collect: 0,
      Payment_Term_Days: 0,
      Credit_Limit: 0,
      Currency: 'INR',
      Bank_Name: '',
      Preferred_Payment_Mode: '',
      Account_Number: '',
      IFSC_Code: '',

      Address: '',
      Billing_Area: '',
      Billing_Country: 'India',
      Billing_State: 'TAMIL NADU',
      Billing_City: '',
      Billing_Pincode: '',
      Billing_Phone: '',

      Delivery_Address: '',
      Delivery_Area: '',
      Delivery_Country: 'India',
      Delivery_State: 'TAMIL NADU',
      Delivery_City: '',
      Delivery_Pincode: '',
      Delivery_Phone: '',
      Is_Same_As_Billing: 'N',

      Contact_Person_Name: '',
      Contact_Phone: '',
      Contact_Designation: '',
      Contact_Department: '',
      Contact_Landline: '',
      Contact_Email: '',
      Remarks: '',

      Is_Active: 'A'
    };
  }

  initForm(): void {
    if (this.isEditMode && this.customerData) {
      this.formCustomer = {
        ...this.getFreshCustomer(),
        ...this.customerData,
        // Fallback for Address
        Address: this.customerData.Address || this.customerData.Billing_Address || '',
        Is_B2B: this.customerData.Is_B2B || 'N',
        Is_Same_As_Billing: this.customerData.Is_Same_As_Billing || 'N',
        GST_State: this.customerData.GST_State || 'TAMIL NADU',
        GST_Type: this.customerData.GST_Type || 'Unregistered Business',
        Currency: this.customerData.Currency || 'INR',
        Billing_Country: this.customerData.Billing_Country || 'India',
        Billing_State: this.customerData.Billing_State || 'TAMIL NADU',
        Delivery_Country: this.customerData.Delivery_Country || 'India',
        Delivery_State: this.customerData.Delivery_State || 'TAMIL NADU',
      };
    } else if (this.customerData) {
      // Pre-filled search query from POS or other caller
      this.formCustomer = {
        ...this.getFreshCustomer(),
        ...this.customerData
      };
    } else {
      this.formCustomer = this.getFreshCustomer();
    }
  }

  // Mobile input formatting (max 10 digits numeric)
  onMobileInput(event: any): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    input.value = val;
    this.formCustomer.Phone_No = val;
    if (this.formCustomer.Is_Same_As_Billing === 'Y') {
      this.formCustomer.Delivery_Phone = val;
    }
  }

  // Billing address phone sync
  onBillingPhoneInput(event: any): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    input.value = val;
    this.formCustomer.Billing_Phone = val;
    if (this.formCustomer.Is_Same_As_Billing === 'Y') {
      this.formCustomer.Delivery_Phone = val;
    }
  }

  // Delivery phone input
  onDeliveryPhoneInput(event: any): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    input.value = val;
    this.formCustomer.Delivery_Phone = val;
  }

  // Contact person phone input
  onContactPhoneInput(event: any): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 10) val = val.substring(0, 10);
    input.value = val;
    this.formCustomer.Contact_Phone = val;
  }

  // B2B Toggle change
  toggleB2B(event: any): void {
    this.formCustomer.Is_B2B = event.target.checked ? 'Y' : 'N';
    if (this.formCustomer.Is_B2B === 'Y' && this.formCustomer.GST_Type === 'Unregistered Business') {
      this.formCustomer.GST_Type = 'Registered Business - Regular';
    }
  }

  // Same as Billing Address toggle
  toggleSameAsBilling(event: any): void {
    const checked = event.target.checked;
    this.formCustomer.Is_Same_As_Billing = checked ? 'Y' : 'N';
    if (checked) {
      this.syncDeliveryAddressFromBilling();
    }
  }

  syncDeliveryAddressFromBilling(): void {
    if (this.formCustomer.Is_Same_As_Billing === 'Y') {
      this.formCustomer.Delivery_Address = this.formCustomer.Address || '';
      this.formCustomer.Delivery_Area = this.formCustomer.Billing_Area || '';
      this.formCustomer.Delivery_Country = this.formCustomer.Billing_Country || 'India';
      this.formCustomer.Delivery_State = this.formCustomer.Billing_State || 'TAMIL NADU';
      this.formCustomer.Delivery_City = this.formCustomer.Billing_City || '';
      this.formCustomer.Delivery_Pincode = this.formCustomer.Billing_Pincode || '';
      this.formCustomer.Delivery_Phone = this.formCustomer.Billing_Phone || this.formCustomer.Phone_No || '';
    }
  }

  onBillingAddressChange(): void {
    if (this.formCustomer.Is_Same_As_Billing === 'Y') {
      this.syncDeliveryAddressFromBilling();
    }
  }

  onClose(): void {
    if (this.saving) return;
    this.close.emit();
  }

  onSave(form?: any): void {
    const name = (this.formCustomer.Customer_Name || '').trim();
    const phone = (this.formCustomer.Phone_No || '').trim();

    if (!name) {
      this.toastService.error('Customer', 'Customer Name is required.');
      return;
    }

    if (!phone) {
      this.toastService.error('Customer', 'Mobile Number is required.');
      return;
    }

    if (phone.length !== 10) {
      this.toastService.error('Customer', 'Mobile number must contain exactly 10 digits.');
      return;
    }

    // Check duplicate phone
    const targetCode = this.formCustomer.Customer_Code;
    const phoneExists = this.allCustomers.some(
      c => c.Phone_No && c.Phone_No.trim() === phone && c.Customer_Code !== targetCode
    );
    if (phoneExists) {
      this.toastService.error('Customer', 'Phone number already exists in master.');
      return;
    }

    if (this.formCustomer.Is_Same_As_Billing === 'Y') {
      this.syncDeliveryAddressFromBilling();
    }

    this.saving = true;
    const now = new Date().toISOString();

    if (this.isEditMode && this.formCustomer.Customer_Code) {
      const payload: CustomerModel = {
        ...this.formCustomer,
        Customer_Name: name.toUpperCase(),
        Phone_No: phone,
        Updated_By: 'admin',
        Updated_On: now
      };

      this.customerService.updateCustomer(payload.Customer_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.detectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Customer', 'Updated successfully.');
            this.saved.emit(payload);
            this.onClose();
          },
          error: (err) => {
            console.error('Update Customer Error:', err);
            this.toastService.error('Customer', 'Failed to update customer.');
          }
        });
    } else {
      const payload: CustomerModel = {
        ...this.formCustomer,
        Customer_Name: name.toUpperCase(),
        Phone_No: phone,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      this.customerService.createCustomer(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.cdr.detectChanges();
        }))
        .subscribe({
          next: (res: any) => {
            this.toastService.success('Customer', 'Saved successfully.');
            const createdCode = res?.customer_code || payload.Customer_Code;
            const completeCustomer = { ...payload, Customer_Code: createdCode };
            this.saved.emit(completeCustomer);
            this.onClose();
          },
          error: (err) => {
            console.error('Create Customer Error:', err);
            this.toastService.error('Customer', 'Failed to create customer.');
          }
        });
    }
  }
}
