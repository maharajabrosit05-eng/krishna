/**
 * Single Source of Truth: SmartPOS Complete Feature & Permission Catalog
 * Defines all Module Categories, Submodules, and Field/Action Items across SmartPOS.
 * Used by the Dynamic Two-Way Auto-Discovery Reconciler.
 */

export interface FeatureItem {
  fieldKey: string;
  displayName: string;
  description: string;
  displayOrder: number;
  mode: 'ALL' | 'WithKOT' | 'WithoutKOT';
  defaultAllowed: boolean;
  defaultRoles: string[]; // Roles that have this enabled by default
}

export interface FeatureModule {
  moduleKey: string;
  displayName: string;
  items: FeatureItem[];
}

export interface FeatureCategory {
  categoryKey: string;
  displayName: string;
  icon: string;
  modules: FeatureModule[];
}

export const SMARTPOS_FEATURE_CATALOG: FeatureCategory[] = [
  // =========================================================================
  // 0. SIDEBAR MENU ACCESS: Control Panel-la endha role-ku endha menu theriyanum
  // =========================================================================
  {
    categoryKey: 'MENU',
    displayName: 'Sidebar Menu Access',
    icon: '🧭',
    modules: [
      {
        moduleKey: 'SIDEBAR',
        displayName: 'Sidebar Menu Items',
        items: [
          {
            fieldKey: 'MENU_HOME',
            displayName: 'Home',
            description: 'Home page (branch details + POS / Classic select)',
            displayOrder: 1,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'CAPTAIN', 'WAITER']
          },
          {
            fieldKey: 'MENU_DASHBOARD',
            displayName: 'Dashboard',
            description: 'Dashboard menu',
            displayOrder: 2,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'MENU_POS',
            displayName: 'POS',
            description: 'POS (touch) billing screen',
            displayOrder: 3,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'CAPTAIN', 'WAITER']
          },
          {
            fieldKey: 'MENU_CLASSIC_VIEW',
            displayName: 'Classic View',
            description: 'Classic keyboard billing screen',
            displayOrder: 4,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'CAPTAIN', 'WAITER']
          },
          {
            fieldKey: 'MENU_MASTERS',
            displayName: 'Masters',
            description: 'Masters menu',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'MENU_ACCOUNTING',
            displayName: 'Accounting',
            description: 'Accounting menu',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'MENU_REPORTS',
            displayName: 'Reports',
            description: 'Reports menu',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'MENU_PRINT_DESIGN',
            displayName: 'Print & Design',
            description: 'Print & Design menu',
            displayOrder: 8,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'MENU_APP_SETTINGS',
            displayName: 'App Settings',
            description: 'App Settings menu',
            displayOrder: 9,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'MENU_CONTROL_PANEL',
            displayName: 'Control Panel',
            description: 'Control Panel menu',
            displayOrder: 10,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      }
    ]
  },

  // =========================================================================
  // 1. DASHBOARD & METRICS
  // =========================================================================
  {
    categoryKey: 'DASHBOARD',
    displayName: 'Dashboard & Metrics',
    icon: '📊',
    modules: [
      {
        moduleKey: 'METRICS',
        displayName: 'KPI Metric Summary Cards',
        items: [
          {
            fieldKey: 'METRIC_TODAYS_SALES',
            displayName: "Today's Sales",
            description: 'Total daily revenue counter',
            displayOrder: 1,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'METRIC_TOTAL_BILLS',
            displayName: 'Total Bills',
            description: 'Count of completed bills & orders',
            displayOrder: 2,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'METRIC_DINE_IN',
            displayName: 'Dine-In',
            description: 'Dine-in order count & percentage',
            displayOrder: 3,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'METRIC_TAKEAWAY',
            displayName: 'Takeaway',
            description: 'Takeaway parcel count & percentage',
            displayOrder: 4,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'METRIC_DIRECT_BILL',
            displayName: 'Direct Bill',
            description: 'Quick counter direct billing count',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          }
        ]
      },
      {
        moduleKey: 'CHARTS',
        displayName: 'Analytics & Visual Trends',
        items: [
          {
            fieldKey: 'CHART_SALES_OVERVIEW',
            displayName: 'Hourly Sales Trend',
            description: 'Hourly revenue trend graph',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      },
      {
        moduleKey: 'WIDGETS',
        displayName: 'Live Operational Widgets',
        items: [
          {
            fieldKey: 'WIDGET_TOP_SELLING',
            displayName: 'Top Selling Items',
            description: 'Top products ranking by volume',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      }
    ]
  },

  // =========================================================================
  // 2. MASTERS MANAGEMENT (COMPLETE 23 MASTERS)
  // =========================================================================
  {
    categoryKey: 'MASTERS',
    displayName: 'Masters Management',
    icon: '📦',
    modules: [
      {
        moduleKey: 'MENU_CATALOG',
        displayName: 'Products & Menu Setup',
        items: [
          {
            fieldKey: 'PRODUCT_MASTER',
            displayName: 'Product / Item Master',
            description: 'Manage menu items, rates, food types, and barcodes',
            displayOrder: 1,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'PRODUCT_CATEGORY',
            displayName: 'Category Master',
            description: 'Manage product categories and department groups',
            displayOrder: 2,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'VARIANT_MASTER',
            displayName: 'Variant Master',
            description: 'Manage portion sizes (Regular, Large) and item variants',
            displayOrder: 3,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'UOM_MASTER',
            displayName: 'Unit of Measure (UOM)',
            description: 'Manage measurement units (Nos, Pcs, Plate, Kg, Cup)',
            displayOrder: 4,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RATE_UPDATE',
            displayName: 'Rate & Price Update Master',
            description: 'Bulk update dine-in, takeaway, and delivery pricing',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'BARCODE_UPDATE',
            displayName: 'Barcode & Quick Key Update',
            description: 'Manage quick punch barcodes and cashier shortcut codes',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'PRODUCT_TRANSFER',
            displayName: 'Product Transfer & Mapping',
            description: 'Cross-branch product catalog mapping and syncing',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      },
      {
        moduleKey: 'FLOOR_KITCHEN',
        displayName: 'Floor & Kitchen Masters',
        items: [
          {
            fieldKey: 'FLOOR_TABLE',
            displayName: 'Floor & Table Master',
            description: 'Manage dining floors, table shapes, and seating capacities',
            displayOrder: 9,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'KITCHEN_MASTER',
            displayName: 'Kitchen Master',
            description: 'Manage kitchen preparation sections and KDS stations',
            displayOrder: 10,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'COOKING_NOTES',
            displayName: 'Cooking Instructions Master',
            description: 'Manage standard kitchen modifiers (Less Spicy, No Onion)',
            displayOrder: 11,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'PRINTER_MASTER',
            displayName: 'Hardware Printer Master',
            description: 'Manage thermal receipt and kitchen order hardware printers',
            displayOrder: 12,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      },
      {
        moduleKey: 'BUSINESS_ENTITIES',
        displayName: 'Business, Staff & POS Setup',
        items: [
          {
            fieldKey: 'CUSTOMER_MASTER',
            displayName: 'Customer Master',
            description: 'Manage customer profiles, address directory, and loyalty accounts',
            displayOrder: 13,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'EMPLOYEE_MASTER',
            displayName: 'Employee / Staff Master',
            description: 'Manage staff credentials, PINs, contact details, and role assignments',
            displayOrder: 14,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'BRANCH_MASTER',
            displayName: 'Branch / Outlet Master',
            description: 'Manage branch locations, phone numbers, and GSTIN registration',
            displayOrder: 15,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ROLE_MASTER',
            displayName: 'Role Master',
            description: 'Manage staff access roles and tier permissions',
            displayOrder: 16,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ROLE_ACCESS',
            displayName: 'Role Access Permissions Matrix',
            description: 'Granular role authorization and screen access controls',
            displayOrder: 17,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'TAX_MASTER',
            displayName: 'Tax & HSN-GST Master',
            description: 'Manage statutory HSN codes and GST slab definitions (0%, 5%, 12%, 18%)',
            displayOrder: 18,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'TENDER_MASTER',
            displayName: 'Tender / Payment Mode Master',
            description: 'Manage accepted payment methods (Cash, UPI, Cards, Credit)',
            displayOrder: 19,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'COUNTER_MASTER',
            displayName: 'Counter / Till Master',
            description: 'Manage physical billing workstations and cash drawer till codes',
            displayOrder: 20,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'EXPENSE_TYPE',
            displayName: 'Expense Category Master',
            description: 'Manage petty cash expenditure classifications',
            displayOrder: 22,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'EXPENSE_ENTRY',
            displayName: 'Petty Cash Expense Entry',
            description: 'Record counter expenses from current shift cash drawer',
            displayOrder: 23,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          }
        ]
      }
    ]
  },

  // =========================================================================
  // 3. POS ACTIONS & CASHIER CONTROLS
  // =========================================================================
  {
    categoryKey: 'POS',
    displayName: 'POS Billing Actions',
    icon: '⚡',
    modules: [
      {
        moduleKey: 'ORDER_ACTIONS',
        displayName: 'Billing & Cashier Controls',
        items: [
          {
            fieldKey: 'POS_TABLE_VIEW',
            displayName: 'Table View Toggle',
            description: 'Allow switching to visual floor table occupancy grid',
            displayOrder: 1,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'WAITER']
          },
          {
            fieldKey: 'ACTION_TAKE_KOT',
            displayName: 'Place in KOT Button',
            description: 'Send cart items to kitchen and print thermal KOT token',
            displayOrder: 2,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'WAITER']
          },
          {
            fieldKey: 'ACTION_DIRECT_SETTLE',
            displayName: 'Direct Bill & Settle Button',
            description: 'Bypass KOT and directly generate bill with immediate settlement',
            displayOrder: 3,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'ACTION_SPLIT_PAYMENT',
            displayName: 'Split Payment Modal',
            description: 'Allow multi-tender settlement (e.g. ₹500 Cash + ₹500 UPI)',
            displayOrder: 4,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'ACTION_DISCOUNT_APPLY',
            displayName: 'Apply Discounts Button',
            description: 'Allow applying percentage or flat rupee discounts to cart items or bill',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACTION_ITEM_VOID',
            displayName: 'Void / Cancel Items',
            description: 'Allow removing items from confirmed KOT order with audit trail',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACTION_HOLD_ORDER',
            displayName: 'Hold & Recall Orders',
            description: 'Temporarily park incomplete cart and recall another order',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'ACTION_BILL_REPRINT',
            displayName: 'Reprint Billed Receipts',
            description: 'Allow reprinting customer thermal invoices from order history',
            displayOrder: 8,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'BTN_ALL_ORDERS',
            displayName: 'All Orders History Button',
            description: 'View running orders, KOT items, and transaction logs',
            displayOrder: 9,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'CUSTOMER_SEARCH',
            displayName: 'Customer Tagging & Search',
            description: 'Search and link customer phone numbers for loyalty and credit ledger',
            displayOrder: 10,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'POS_MODERN_VIEW',
            displayName: 'Modern Grid POS View',
            description: 'Allow switching to visual item card layout',
            displayOrder: 11,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'POS_CLASSIC_VIEW',
            displayName: 'Classic Table-Row POS View',
            description: 'Allow switching to high-speed numeric tabular layout',
            displayOrder: 12,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'BTN_TAKEAWAY',
            displayName: 'Takeaway / Parcel Button',
            description: 'Direct takeaway / parcel fast order action button',
            displayOrder: 13,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'SWITCH_TABLE_VIEW_AFTER_ORDER',
            displayName: 'Auto-Switch Table View',
            description: 'Auto return to floor table occupancy grid after placing order',
            displayOrder: 14,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER', 'WAITER']
          }
        ]
      }
    ]
  },

  // =========================================================================
  // 4. REPORTS & INTELLIGENCE (COMPLETE 21 REPORTS)
  // =========================================================================
  {
    categoryKey: 'REPORTS',
    displayName: 'Reports & Audits',
    icon: '📈',
    modules: [
      {
        moduleKey: 'SALES_REPORTS',
        displayName: 'Sales & Revenue Reports',
        items: [
          {
            fieldKey: 'RPT_SALES_SUMMARY',
            displayName: 'Sales Summary',
            description: 'Daily revenue, tax collected, and payment mode totals',
            displayOrder: 1,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_BILL_WISE',
            displayName: 'Bill Wise Report',
            description: 'Itemized invoice history with customer details and cashiers',
            displayOrder: 2,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          // {
          //   fieldKey: 'RPT_EXECUTIVE_SALES_SUMMARY',
          //   displayName: 'Executive Sales Summary',
          //   description: 'High-level executive overview of revenue & collections',
          //   displayOrder: 3,
          //   mode: 'ALL',
          //   defaultAllowed: true,
          //   defaultRoles: ['ADMIN', 'MANAGER']
          // },
          {
            fieldKey: 'RPT_ITEM_WISE',
            displayName: 'Item Wise Report',
            description: 'Product quantity sold, rate, and total revenue breakdown',
            displayOrder: 4,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_CATEGORY_WISE',
            displayName: 'Category Wise Report',
            description: 'Departmental sales distribution across menu categories',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_DAY_SUMMARY',
            displayName: 'Day Summary Report',
            description: 'Cash drawer balance, opening till float, and shift closures',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'RPT_ORDER_TYPE',
            displayName: 'Order Type Report',
            description: 'Sales performance comparison of Dine-In, Takeaway, and Delivery',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_TOP_PRODUCTS',
            displayName: 'Top Products',
            description: 'Best performing menu items and low-velocity products',
            displayOrder: 8,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_PAYMENT_COLLECTION',
            displayName: 'Payment Collection',
            description: 'Reconciliation of Cash vs UPI vs Card banking collections',
            displayOrder: 9,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_PAYMENT_MODE_BREAKUP',
            displayName: 'Payment Mode Breakup',
            description: 'Cash, UPI, Card and Split breakdown',
            displayOrder: 10,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_GST_REPORT',
            displayName: 'GST Report',
            description: 'Tax summary with CGST, SGST and IGST',
            displayOrder: 11,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_CANCELLED_BILLS',
            displayName: 'Cancelled Bills',
            description: 'Audit log of voided orders, cancellation reasons, and staff IDs',
            displayOrder: 12,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      },
      {
        moduleKey: 'OPERATIONS_REPORTS',
        displayName: 'Operations & Kitchen Reports',
        items: [
          {
            fieldKey: 'RPT_KOT_PENDING',
            displayName: 'KOT Pending',
            description: 'Active kitchen orders waiting to be prepared',
            displayOrder: 13,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'RPT_KOT_STATUS',
            displayName: 'KOT Status',
            description: 'Kitchen order turnaround duration and preparation velocity',
            displayOrder: 14,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_HOURLY_TREND',
            displayName: 'Hourly Trend',
            description: 'Peak order hours and customer traffic trends',
            displayOrder: 15,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_TABLE_WISE_REVENUE',
            displayName: 'Table-wise Revenue',
            description: 'Revenue yield per table and dining occupancy duration',
            displayOrder: 16,
            mode: 'WithKOT',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      },
      {
        moduleKey: 'TAX_REPORTS',
        displayName: 'GST & Statutory Compliance',
        items: [
          {
            fieldKey: 'RPT_GST_MONTHLY',
            displayName: 'Monthly Sales GST Summary',
            description: 'Consolidated month-wise taxable turnover',
            displayOrder: 17,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_GST_INVOICE',
            displayName: 'Sales GST Invoice Report',
            description: 'B2B and B2C invoice register for filing',
            displayOrder: 18,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_GST_BREAKUP',
            displayName: 'Sales GST % Break Up Report',
            description: 'Tax slab breakdown (0%, 5%, 12%, 18%)',
            displayOrder: 19,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_GST_HSN',
            displayName: 'HSN Sales Details (GSTR-1)',
            description: 'HSN code summary for monthly GSTR-1 filing',
            displayOrder: 20,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'RPT_GST_TAX_SUMMARY',
            displayName: 'GST Tax Summary Report',
            description: 'Overall tax liability and compliance snapshot',
            displayOrder: 21,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      }
    ]
  },

  // =========================================================================
  // 5. ACCOUNTING & LEDGER (COMPLETE 14 SCREENS)
  // =========================================================================
  {
    categoryKey: 'ACCOUNTING',
    displayName: 'Accounting & Ledger',
    icon: '💰',
    modules: [
      {
        moduleKey: 'FINANCIAL_SETUP',
        displayName: 'Chart of Accounts & Ledgers',
        items: [
          {
            fieldKey: 'ACC_CHART_OF_ACCOUNTS',
            displayName: 'Chart of Accounts',
            description: 'Hierarchy of asset, liability, expense, and income accounts',
            displayOrder: 1,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ACC_LEDGER_MASTER',
            displayName: 'Ledger Accounts Master',
            description: 'Manage general ledger accounts and opening balances',
            displayOrder: 2,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACC_BANK_ACCOUNTS',
            displayName: 'Bank & UPI Accounts',
            description: 'Manage linked current bank accounts and settlement QR IDs',
            displayOrder: 3,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACC_TENDER_MAPPING',
            displayName: 'Tender to Ledger Mapping',
            description: 'Route POS tender collections into accounting ledgers',
            displayOrder: 4,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      },
      {
        moduleKey: 'VOUCHERS_REGISTERS',
        displayName: 'Vouchers & Daily Registers',
        items: [
          {
            fieldKey: 'ACC_DAY_BOOK',
            displayName: 'Day Book (Journal Register)',
            description: 'Real-time double-entry financial day book transactions',
            displayOrder: 5,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACC_PAYMENT_VOUCHER',
            displayName: 'Payment Vouchers',
            description: 'Record cash and bank disbursements to suppliers and parties',
            displayOrder: 6,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACC_RECEIPT_VOUCHER',
            displayName: 'Receipt Vouchers',
            description: 'Record credit receipts and bank inflows from customers',
            displayOrder: 7,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          },
          {
            fieldKey: 'ACC_CONTRA_VOUCHER',
            displayName: 'Contra Vouchers',
            description: 'Record cash deposits and withdrawals between bank and till',
            displayOrder: 8,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      },
      {
        moduleKey: 'PARTY_LEDGERS',
        displayName: 'Party Ledgers & Due Books',
        items: [
          {
            fieldKey: 'ACC_CUSTOMER_LEDGER',
            displayName: 'Customer Ledger & Due Receivables',
            description: 'Manage customer credit khata balances, advances, and dues',
            displayOrder: 9,
            mode: 'ALL',
            defaultAllowed: true,
            defaultRoles: ['ADMIN', 'MANAGER', 'CASHIER']
          },
          {
            fieldKey: 'ACC_SUPPLIER_LEDGER',
            displayName: 'Supplier Ledger & Payables',
            description: 'Manage vendor outstanding payables and invoice aging',
            displayOrder: 10,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN', 'MANAGER']
          }
        ]
      },
      {
        moduleKey: 'FINANCIAL_STATEMENTS',
        displayName: 'Financial Statements Suite',
        items: [
          {
            fieldKey: 'ACC_FINANCIAL_STATEMENTS',
            displayName: 'Financial Statements Suite',
            description: 'Comprehensive financial statements hub',
            displayOrder: 11,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ACC_TRIAL_BALANCE',
            displayName: 'Trial Balance',
            description: 'Consolidated debit and credit balances audit',
            displayOrder: 12,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ACC_PROFIT_LOSS',
            displayName: 'Profit & Loss Statement',
            description: 'Gross margin, operating expenses, and net profit report',
            displayOrder: 13,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          },
          {
            fieldKey: 'ACC_BALANCE_SHEET',
            displayName: 'Balance Sheet',
            description: 'Statement of assets, liabilities, and equity capital',
            displayOrder: 14,
            mode: 'ALL',
            defaultAllowed: false,
            defaultRoles: ['ADMIN']
          }
        ]
      }
    ]
  }
];

/**
 * Helper to flatten the entire catalog into a single flat array for backend reconciliation
 */
export function getFlatCatalogForReconciliation(roleName?: string): any[] {
  const flat: any[] = [];
  const r = (roleName || '').toUpperCase().trim();
  const isAdmin = r === 'ADMIN' || r === 'OWNER';
  for (const cat of SMARTPOS_FEATURE_CATALOG) {
    for (const mod of cat.modules) {
      for (const item of mod.items) {
        flat.push({
          Category_Key: cat.categoryKey,
          Module_Key: mod.moduleKey,
          Field_Key: item.fieldKey,
          Display_Name: item.displayName,
          Description: item.description,
          Display_Order: item.displayOrder,
          Mode: item.mode,
          // Pudhu item DB-la serumbodhu role-ku etha default (eg: Accounting menu cashier-ku OFF)
          Default_Allowed: (r
            ? (isAdmin || (item.defaultRoles ? item.defaultRoles.includes(r) : item.defaultAllowed))
            : item.defaultAllowed) ? 1 : 0
        });
      }
    }
  }
  return flat;
}
