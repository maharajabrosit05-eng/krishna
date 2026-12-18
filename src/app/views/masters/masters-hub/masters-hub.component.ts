import { Component, OnInit, inject, ElementRef, ViewChild, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { FeatureAccessService } from '../../../core/services/feature-access.service';
import { MasterItem, MasterSection } from './models/masters-hub.model';

export interface CategoryTab {
  tag: string;
  label: string;
}

@Component({
  selector: 'app-masters-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './masters-hub.component.html',
  styleUrl: './masters-hub.component.scss'
})
export class MastersHubComponent implements OnInit {
  public authService = inject(AuthService);
  private featureAccessService = inject(FeatureAccessService);
  private router = inject(Router);

  @ViewChild('searchInput') searchInputRef!: ElementRef<HTMLInputElement>;

  searchQuery = '';
  activeCategory = 'all';
  toastMessage: string | null = null;
  private toastTimeout: any;

  categories: CategoryTab[] = [
    { tag: 'all', label: 'All' },
    { tag: 'catalog', label: 'Catalog' },
    { tag: 'people', label: 'People' },
    { tag: 'operations', label: 'Operations' },
    { tag: 'organization', label: 'Organization' },
    { tag: 'transactions', label: 'Transactions' }
  ];

  sections: MasterSection[] = [];

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
      event.preventDefault();
      this.searchInputRef?.nativeElement?.focus();
      this.searchInputRef?.nativeElement?.select();
    }
  }

  ngOnInit(): void {
    this.initSections();
  }

  private initSections(): void {
    this.sections = [
      {
        number: 1,
        title: 'Catalog & Pricing',
        subtitle: 'What you sell and how it is priced',
        code: 'catalog-pricing',
        categoryTag: 'catalog',
        items: [
          { id: 'category', name: 'CATEGORIES', description: 'Organise products into sections', url: '/masters/category', active: true, permKey: 'PRODUCT_CATEGORY', searchKeywords: 'category categories menu food section' },
          // { id: 'product-group', name: 'Product Groups', description: 'Group related products', url: '/masters/product-group', active: true, permKey: 'PRODUCT_GROUP', searchKeywords: 'group groups product classification' },
          { id: 'uom', name: 'UNITS OF MASTER', description: 'kg, litre, piece and more', url: '/masters/uom', active: true, permKey: 'UOM_MASTER', searchKeywords: 'uom unit measure kg litre piece gram ml' },
          { id: 'hsn-gst', name: 'HSN & GST TAX', description: 'Tax codes and rates', url: '/masters/hsn-gst', active: true, permKey: 'TAX_MASTER', searchKeywords: 'tax hsn gst rate percentage cgst sgst igst' },
          { id: 'variant', name: 'VARIANTS', description: 'Sizes, flavours, options', url: '/masters/variant', active: true, permKey: 'VARIANT_MASTER', searchKeywords: 'variant size portion flavor flavour half full' },
          { id: 'product', name: 'PRODUCTS', description: 'Items on your menu or shelf', url: '/masters/product', active: true, permKey: 'PRODUCT_MASTER', searchKeywords: 'product items item food dish menu' },
         
          { id: 'barcode-update', name: 'BARCODE & SHORT NAMES', description: 'Scan codes and quick names', url: '/masters/barcode-update', active: true, permKey: 'BARCODE_UPDATE', searchKeywords: 'barcode scanner short name code sku' },
          { id: 'rate-update', name: 'RATE & PRICE UPDATE', description: 'Change prices in bulk', url: '/masters/rate-update', active: true, permKey: 'RATE_UPDATE', searchKeywords: 'rate price update bulk change sale cost' },
          { id: 'product-transfer', name: 'BRANCH MAPPING', description: 'Choose products per branch', url: '/masters/product-transfer', active: true, permKey: 'PRODUCT_TRANSFER', searchKeywords: 'branch mapping transfer product branch store' }
        ]
      },

      {
        number: 2,
        title: 'People & Accounts',
        subtitle: 'Who you buy from, sell to and employ',
        code: 'people-accounts',
        categoryTag: 'people',
        items: [

          { id: 'supplier', name: 'SUPPLIERS', description: 'Vendors you purchase from', url: '/inventory/supplier', active: true, permKey: 'SUPPLIER_MASTER', searchKeywords: 'supplier vendor purchase party seller' },
           { id: 'customer', name: 'CUSTOMER MASTER', description: 'Regular and walk-in customers', url: '/masters/customer', active: true, permKey: 'CUSTOMER_MASTER', searchKeywords: 'customer client guest credit phone mobile' },

        
          { id: 'expense', name: 'EXPENSE TYPES', description: 'Heads for expense entries', url: '/masters/expense', active: true, permKey: 'EXPENSE_TYPE', searchKeywords: 'expense category spending cost type head' }
        ]
      },
      {
        number: 3,
        title: 'Store & Hardware Operations',
        subtitle: 'Counters and receipt printers',
        code: 'restaurant-operations',
        categoryTag: 'operations',
        items: [
          /* Bakery Mode: Floors & Tables, Kitchens, Cooking Notes commented out
          { id: 'floor-table', name: 'Floors & Tables', description: 'Dining layout', url: '/masters/floor-table', active: true, permKey: 'FLOOR_TABLE', searchKeywords: 'table floor dining layout area ac non-ac room section' },
          { id: 'kitchen', name: 'Kitchens', description: 'Kitchen stations', url: '/masters/kitchen', active: true, permKey: 'KITCHEN_MASTER', searchKeywords: 'kitchen station cook chef bar grill tandoor pantry' },
          */

          /*
          { id: 'cooking-notes', name: 'Cooking Notes & Modifiers', description: 'Add-ons and instructions', url: '/masters/cooking-notes', active: true, permKey: 'COOKING_NOTES', searchKeywords: 'notes modifier instruction less spicy no sugar add-on topping' },
          */
          { id: 'printer', name: 'PRINTER MASTER', description: 'Receipt printer setup', url: '/masters/printer', active: true, permKey: 'PRINTER_MASTER', searchKeywords: 'printer receipt thermal network usb serial' }
        ]
      },

       {
        number: 4,
        title: 'Organization',
        subtitle: 'Branches and how you get paid',
        code: 'organization',
        categoryTag: 'organization',
        items: [
          { id: 'branch', name: 'BRANCH MASTER', description: 'Outlets and locations', url: '/masters/branch', active: true, permKey: 'BRANCH_MASTER', searchKeywords: 'branch outlet store location restaurant company franchise' },
          { id: 'counter', name: 'COUNTER MASTER', description: 'Billing counters', url: '/masters/counter', active: true, permKey: 'COUNTER_MASTER', searchKeywords: 'counter till pos register billing desk drawer' },
           { id: 'role', name: 'ROLES & ACCESS', description: 'Roles and what each can do', url: '/masters/role', active: true, permKey: 'ROLE_MASTER', searchKeywords: 'role roles access permission permissions security control rights' },
          { id: 'employee', name: 'EMPLOYEE MASTER', description: 'Staff records', url: '/masters/employee', active: true, permKey: 'EMPLOYEE_MASTER', searchKeywords: 'employee staff waiter cashier chef captain' },
         
         { id: 'tender', name: 'TENDER MASTER', description: 'Cash, card, UPI and others', url: '/masters/tender', active: true, permKey: 'TENDER_MASTER', searchKeywords: 'tender payment cash card upi gpay paytm wallet bank settlement' },
       
       
       
        ]
      },
     
      {
        number: 5,
        title: 'Transactions',
        subtitle: 'Daily entries, not setup data',
        code: 'transactions',
        categoryTag: 'transactions',
        items: [
          { id: 'purchase', name: 'PURCHASE INWARD (GRN)', description: 'Record goods received', url: '/inventory/purchase', active: true, permKey: 'PURCHASE_INVOICE', searchKeywords: 'purchase grn inward invoice goods stock raw material vendor bill' },
          { id: 'expense-entry', name: 'EXPENSE ENTRY & VOUCHERS', description: 'Record spending', url: '/masters/expense-entry', active: true, permKey: 'EXPENSE_ENTRY', searchKeywords: 'expense voucher cash out spending entry payment daily' }
        ]
      }
    ];
  }

  setCategory(tag: string): void {
    this.activeCategory = tag;
  }

  get visibleSections(): MasterSection[] {
    const q = this.searchQuery.toLowerCase().trim();
    const isAdmin = this.authService.isAdmin();

    return this.sections
      .filter(sec => {
        if (q) return true; // Global search across all categories
        if (this.activeCategory === 'all') return true;
        return sec.categoryTag === this.activeCategory;
      })
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          if (item.id === 'role-access' && !isAdmin) {
            return false;
          }
          if (item.id === 'counter' && !this.featureAccessService.canAccessMaster('COUNTER_MASTER')) {
            return false;
          }
          if (item.permKey && !this.featureAccessService.canAccessMaster(item.permKey)) {
            return false;
          }
          if (!q) return true;
          return (
            item.name.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            (item.searchKeywords && item.searchKeywords.toLowerCase().includes(q)) ||
            sec.title.toLowerCase().includes(q)
          );
        });

        return {
          ...sec,
          items: filteredItems
        };
      })
      .filter(sec => sec.items.length > 0);
  }

  get totalModulesCount(): number {
    return this.visibleSections.reduce((sum, sec) => sum + sec.items.length, 0);
  }

  goBack(): void {
    if (this.authService.isAdmin()) {
      this.router.navigate(['/dashboard']);
    } else {
      this.router.navigate(['/pos']);
    }
  }

  navigateTo(url: string, active: boolean, name: string): void {
    if (!active) {
      this.showToast(`${name} is currently inactive.`);
      return;
    }
    this.router.navigate([url]);
  }

  showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toastMessage = null;
    }, 3000);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchInputRef?.nativeElement?.focus();
  }

  /** Card icon tile-ku 2 ezhuthu: "HSN & GST TAX" -> "HG", "PRODUCTS" -> "PR" */
  itemInitials(name: string): string {
    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !['OF', 'AND', 'THE'].includes(w.toUpperCase()));
    if (words.length === 0) return '•';
    if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }
}
