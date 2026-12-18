import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, catchError, of, switchMap, map, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface UserPermissions {
  LandingRoute: string;
  AllowedRoutes: string[];
  CanAccessMasters: boolean;
  CanAccessReports: boolean;
  CanAccessSettings: boolean;
  CanAccessDashboard?: boolean;
  CanSettleBill?: boolean;
}

export interface UserSession {
  UserNo: string;
  UserName: string;
  EmployeeName: string;
  RoleName: string;
  BranchCode: string;
  BranchName?: string;
  SessionId: number;
  LoginTime: string;
  DeviceType?: string;
  Permissions: UserPermissions;
}

export interface ShiftStats {
  UserCode: string;
  LoginTime: string;
  CurrentTime: string;
  DurationMinutes: number;
  DurationText: string;
  TotalKots: number;
  TotalItemsQty: number;
  TotalKotAmount: number;
  TotalBills: number;
  CashAmount: number;
  UpiAmount: number;
  SplitAmount: number;
  CardAmount: number;
  TotalBilledAmount: number;
  TenderBreakdown?: {
    Tender_Code: string;
    Tender_Name: string;
    Total_Amount: number;
    Bills_Count: number;
  }[];
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private readonly STORAGE_KEY = 'SMARTPOS_AUTH_SESSION';
  private readonly LEGACY_KEY = 'Login_Details';

  // Reactive Session State
  private sessionSignal = signal<UserSession | null>(this.loadSessionFromStorage());
  readonly session = this.sessionSignal.asReadonly();
  readonly isAuthenticated = computed(() => !!this.sessionSignal());

  private readonly PERMS_KEY = 'SMARTPOS_ROLE_PERMS';

  // Dynamic Permissions Store from DB (Instant Sync from Local Storage)
  private activePermsSignal = signal<Set<string>>(this.loadPermsFromStorage());
  readonly activePermissions = this.activePermsSignal.asReadonly();

  constructor() {
    // Initial Load Permissions for logged in user
    if (this.sessionSignal()?.RoleName) {
      this.loadRolePermissions(this.sessionSignal()!.RoleName);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        const sess = this.loadSessionFromStorage();
        if (sess && sess.SessionId > 0) {
          const payload = JSON.stringify({ SessionId: sess.SessionId, UserCode: sess.UserNo });
          const blob = new Blob([payload], { type: 'application/json' });
          navigator.sendBeacon(`${environment.apiBaseUrl}/api/Logout`, blob);
        }
      });
    }
  }

  // 4 Roles Helper Signals
  readonly isAdmin = computed(() => {
    const role = (this.sessionSignal()?.RoleName || '').toUpperCase();
    return role.includes('ADMIN') || role.includes('OWNER');
  });

  readonly isManager = computed(() => {
    const role = (this.sessionSignal()?.RoleName || '').toUpperCase();
    return role.includes('MANAGER') || this.isAdmin();
  });

  readonly isCashier = computed(() => {
    const role = (this.sessionSignal()?.RoleName || '').toUpperCase();
    return role.includes('CASHIER');
  });

  readonly isWaiter = computed(() => {
    const role = (this.sessionSignal()?.RoleName || '').toUpperCase();
    return role.includes('WAITER');
  });

  // ── Canonical Equivalence Groups for 100% Robust DB-to-UI Permission Matching ──
  private readonly PERMISSION_GROUPS: string[][] = [
    // 1. POS Screen Action Buttons & Features (Exact 13 Fields)
    ['BTN_PLACE_IN_KOT', 'POS_PLACE_IN_KOT', 'PLACE_IN_KOT', 'KOT_ORDER', 'TAKE_KOT', 'ACTION_TAKE_KOT'],
    ['BTN_PAY', 'POS_PAY', 'PAY_BUTTON', 'PAY', 'ACTION_SPLIT_PAYMENT', 'SPLIT_PAYMENT', 'SPLIT_PAY'],
    ['BTN_TAKEAWAY', 'POS_TAKEAWAY', 'TAKEAWAY_BUTTON', 'TAKEAWAY', 'KOT_PRINT'],
    ['BTN_DIRECT_BILL', 'POS_DIRECT_BILL', 'DIRECT_BILL', 'DIRECT_BILLING', 'ACTION_DIRECT_SETTLE', 'DIRECT_SETTLE'],
    ['BTN_HOLD_UNHOLD', 'POS_HOLD_UNHOLD', 'HOLD_UNHOLD', 'HOLD_RECALL', 'HOLD_ORDER', 'ACTION_HOLD_ORDER', 'HOLD_ORDERS'],
    ['BTN_PRINT', 'POS_PRINT', 'PRINT_BUTTON', 'PRINT', 'PRINT_RECEIPT_SETTINGS'],
    ['BTN_SETTINGS', 'POS_SETTINGS', 'SETTINGS_BUTTON', 'SETTINGS', 'APP_SETTINGS'],
    ['BTN_DISCOUNT', 'POS_DISCOUNT', 'DISCOUNT_BUTTON', 'DISCOUNT', 'APPLY_DISCOUNT', 'ACTION_DISCOUNT_APPLY', 'DISCOUNTS'],
    ['BTN_ALL_ORDERS', 'POS_ALL_ORDERS', 'ALL_ORDERS_BUTTON', 'ALL_ORDERS', 'ORDERS_LIST'],
    ['BTN_CUSTOMER', 'POS_CUSTOMER', 'CUSTOMER_BUTTON', 'CUSTOMER', 'SELECT_CUSTOMER', 'ADD_CUSTOMER'],
    ['BTN_TABLE', 'POS_TABLE', 'TABLE_BUTTON', 'POS_TABLE_SELECTION', 'TABLE_SELECTION'],
    ['POS_SWITCH_TABLE_VIEW_AFTER_ORDER', 'SWITCH_TABLE_VIEW_AFTER_ORDER', 'SWITCH_TABLE_VIEW', 'SWITCH_TABLE_VIEW_AFTER_ORDER_PLACE', 'TABLE_VIEW', 'POS_TABLE_VIEW', 'TABLE_MANAGEMENT'],
    ['BTN_BILLED_RECEIPT_REPRINT', 'POS_BILLED_RECEIPT_REPRINT', 'BILLED_RECEIPT_REPRINT', 'REPRINT', 'REPRINT_BILL', 'ACTION_BILL_REPRINT', 'RECEIPT_REPRINT'],
    ['BTN_POS_MODERN_VIEW', 'POS_MODERN_VIEW', 'POS_VIEW_MODERN', 'MODERN_POS', 'POS_MODERN', 'MODERN_VIEW', 'POS_VIEW'],
    ['BTN_CLASSIC_VIEW', 'POS_CLASSIC_VIEW', 'CLASSIC_POS', 'POS_CLASSIC', 'CLASSIC_VIEW', 'POS_VIEW_OLD'],
    ['VOID_CANCEL_ITEM', 'CANCEL_VOID', 'ACTION_ITEM_VOID', 'VOID_ITEM', 'ITEM_VOID', 'ACTION_VOID_ITEM', 'VOID_ITEMS', 'VOID_CANCEL_ITEMS'],
    ['CANCEL_REFUND', 'ACTION_BILL_CANCEL', 'CANCEL_BILL', 'REFUND_BILL', 'ACTION_REFUND', 'CANCEL_ORDERS', 'CANCEL_ORDER', 'ACTION_CANCEL_ORDER'],

    // 2. Dashboard Metrics & Widgets
    ['METRIC_TODAYS_SALES', 'TODAYS_SALES', 'TODAY_SALES', 'METRIC_TODAY_SALES', 'TODAY_SALES_METRIC'],
    ['METRIC_TOTAL_BILLS', 'METRIC_TOTAL_ORDERS', 'TOTAL_BILLS', 'TOTAL_ORDERS', 'TOTAL_ORDERS_METRIC'],
    ['METRIC_CUSTOMERS', 'METRIC_TOTAL_CUSTOMERS', 'TOTAL_CUSTOMERS', 'CUSTOMERS_METRIC', 'TOTAL_CUSTOMERS_METRIC'],
    ['METRIC_NET_MARGIN', 'METRIC_PROFIT_MARGIN', 'METRIC_PROFIT', 'NET_MARGIN', 'NET_MARGIN_PROFIT'],
    ['METRIC_AVG_BILL', 'METRIC_AVERAGE_BILL', 'METRIC_AVG_TICKET', 'AVERAGE_BILL_VALUE', 'AVG_BILL_VALUE'],
    ['CHART_SALES_OVERVIEW', 'CHART_HOURLY_SALES', 'CHART_HOURLY', 'HOURLY_SALES_CHART', 'SALES_OVERVIEW'],
    ['CHART_PAYMENT_MODES', 'CHART_PAYMENT_DISTRIBUTION', 'PAYMENT_MODE_SPLIT', 'PAYMENT_COLLECTION'],
    ['CHART_ORDER_TYPE', 'CHART_ORDER_TYPE_DISTRIBUTION', 'ORDER_TYPE_DISTRIBUTION', 'SALES_BY_ORDER_TYPE'],
    ['WIDGET_RECENT_TRANSACTIONS', 'WIDGET_AUDIT_LOGS', 'WIDGET_RECENT_ACTIVITIES', 'RECENT_AUDIT_ACTIVITIES', 'RECENT_TRANSACTIONS'],
    ['WIDGET_TOP_SELLING', 'TOP_SELLING_ITEMS', 'WIDGET_TOP_SELLING_ITEMS'],
    ['METRIC_TOTAL_KOTS', 'TOTAL_KOTS', 'TOTAL_KOTS_METRIC'],
    ['METRIC_OCCUPIED_TABLES', 'OCCUPIED_TABLES', 'OCCUPIED_TABLES_METRIC'],
    ['METRIC_PENDING_KOTS', 'PENDING_KOTS', 'PENDING_KOTS_METRIC'],
    ['WIDGET_LIVE_KOT_TRACKER', 'LIVE_KOT_TRACKER', 'LIVE_KOT_STATUS'],
    ['WIDGET_TABLE_OCCUPANCY', 'TABLE_OCCUPANCY', 'TABLE_OCCUPANCY_GRID'],
    ['QA_NEW_KOT', 'NEW_KOT'],
    ['QA_DIRECT_BILL', 'NEW_BILL'],
    ['QA_SPLIT_SETTLE', 'SPLIT_SETTLE'],
    ['QA_HOLD_ORDERS', 'HOLD_ORDERS_QA'],

    // 3. Masters Access Control (Exact 20 Masters)
    ['BRANCH_MASTER', 'BRANCH', 'BRANCHES', 'OUTLET_MASTER'],
    ['ROLE_MASTER', 'ROLE', 'ROLES', 'USER_ROLES'],
    ['PRODUCT_CATEGORY', 'CATEGORY_MASTER', 'CATEGORY', 'CATEGORIES'],
    ['PRODUCT_GROUP', 'PRODUCT_GROUP_MASTER', 'GROUPS', 'ITEM_GROUPS'],
    ['PRODUCT_MASTER', 'PRODUCTS_MASTER', 'PRODUCT', 'PRODUCTS', 'ITEMS_MASTER', 'ITEMS'],
    ['VARIANT_MASTER', 'VARIANTS_MASTER', 'VARIANT', 'VARIANTS'],
    ['UOM_MASTER', 'UOM', 'UNITS_MASTER', 'UNITS'],
    ['TAX_MASTER', 'HSN_GST_MASTER', 'HSN_MASTER', 'GST_MASTER', 'HSN_GST'],
    ['COOKING_NOTES', 'COOKING_NOTES_MASTER', 'COOKING_INSTRUCTIONS'],
    ['KITCHEN_MASTER', 'KITCHEN', 'KITCHENS', 'KITCHEN_SECTION'],
    ['FLOOR_TABLE', 'FLOOR_TABLES_MASTER', 'FLOOR_TABLE_MASTER', 'TABLE_MASTER', 'FLOOR_TABLES'],
    ['CUSTOMER_MASTER', 'CUSTOMERS_MASTER', 'CUSTOMER', 'CUSTOMERS'],
    ['EMPLOYEE_MASTER', 'EMPLOYEES_MASTER', 'EMPLOYEE', 'EMPLOYEES', 'STAFF_MASTER'],
    ['EXPENSE_TYPE', 'EXPENSE_TYPES_MASTER', 'EXPENSE_TYPE_MASTER', 'EXPENSE_CATEGORIES'],
    ['EXPENSE_ENTRY', 'EXPENSE_ENTRY_MASTER', 'EXPENSES', 'EXPENSE_ENTRIES'],
    ['TENDER_MASTER', 'TENDER', 'TENDERS', 'PAYMENT_MODES'],
    ['COUNTER_MASTER', 'COUNTER', 'COUNTERS', 'TERMINALS'],
    ['PRINTER_MASTER', 'PRINTER', 'PRINTERS', 'HARDWARE_PRINTERS'],
    ['RATE_UPDATE', 'RATE_UPDATE_MASTER', 'PRICE_UPDATE'],
    ['BARCODE_UPDATE', 'BARCODE_SHORT_NAME_MASTER', 'BARCODE_UPDATE_MASTER', 'BARCODE_SHORT_NAME'],
    ['PRODUCT_TRANSFER', 'PRODUCT_TRANSFER_MASTER', 'PRODUCT-TRANSFER'],
    ['ROLE_ACCESS', 'ROLE_ACCESS_CONTROL', 'ROLE_PERMISSIONS', 'ROLE_ACCESS_MASTER', 'ROLE-ACCESS'],

    // 4. Reports Access Control (Exact 21 Reports)
    ['RPT_BILL_WISE', 'BILL_WISE', 'BILL_WISE_REPORT', 'BILL-WISE'],
    ['RPT_SALES_SUMMARY', 'SALES_SUMMARY', 'SALES_SUMMARY_REPORT', 'SALES-SUMMARY'],
    ['RPT_EXECUTIVE_SALES_SUMMARY', 'EXECUTIVE_SALES_SUMMARY', 'EXECUTIVE_SUMMARY', 'EXECUTIVE-SUMMARY'],
    ['RPT_ITEM_WISE', 'ITEM_WISE', 'ITEM_WISE_REPORT', 'ITEM-WISE'],
    ['RPT_CATEGORY_WISE', 'CATEGORY_WISE', 'CATEGORY_WISE_REPORT', 'CATEGORY-WISE'],
    ['RPT_DAY_SUMMARY', 'DAY_SUMMARY', 'DAY_SUMMARY_REPORT', 'DAY-SUMMARY'],
    ['RPT_ORDER_TYPE', 'ORDER_TYPE', 'ORDER_TYPE_REPORT', 'ORDER-TYPE'],
    ['RPT_TOP_PRODUCTS', 'TOP_PRODUCTS', 'TOP_PRODUCTS_REPORT', 'TOP-PRODUCTS'],
    ['RPT_PAYMENT_COLLECTION', 'PAYMENT_COLLECTION', 'COLLECTION', 'COLLECTION_REPORT'],
    ['RPT_PAYMENT_MODE_BREAKUP', 'PAYMENT_MODE_BREAKUP', 'MODE_BREAKUP', 'MODE-BREAKUP'],
    ['RPT_GST_REPORT', 'GST_REPORT', 'GST', 'TAX_REPORT'],
    ['RPT_CANCELLED_BILLS', 'CANCELLED_BILLS', 'CANCELLED_BILLS_REPORT', 'CANCELLED-BILLS'],
    ['RPT_KOT_PENDING', 'KOT_PENDING', 'KOT_PENDING_REPORT', 'KOT-PENDING'],
    ['RPT_KOT_STATUS', 'KOT_STATUS', 'KOT_STATUS_REPORT', 'KOT-STATUS'],
    ['RPT_HOURLY_TREND', 'HOURLY_TREND', 'HOURLY_TREND_REPORT', 'HOURLY-TREND'],
    ['RPT_TABLE_WISE_REVENUE', 'TABLE_WISE_REVENUE', 'TABLE_REVENUE', 'TABLE_REVENUE_REPORT', 'TABLE-REVENUE'],
    ['RPT_GST_MONTHLY', 'GST_MONTHLY', 'GST-MONTHLY', 'MONTHLY_GST_SUMMARY'],
    ['RPT_GST_INVOICE', 'GST_INVOICE', 'GST-INVOICE', 'SALES_GST_INVOICE'],
    ['RPT_GST_BREAKUP', 'GST_BREAKUP', 'GST-BREAKUP', 'SALES_GST_BREAKUP'],
    ['RPT_GST_HSN', 'GST_HSN', 'GST-HSN', 'HSN_SALES_DETAILS'],
    ['RPT_GST_TAX_SUMMARY', 'GST_TAX_SUMMARY', 'GST-TAX-SUMMARY'],

    // 5. Accounting & Ledger Access Control (Exact 14 Screens)
    ['ACC_CHART_OF_ACCOUNTS', 'CHART_OF_ACCOUNTS', 'CHART-OF-ACCOUNTS'],
    ['ACC_LEDGER_MASTER', 'LEDGER_MASTER', 'LEDGER-MASTER'],
    ['ACC_BANK_ACCOUNTS', 'BANK_ACCOUNTS', 'BANK-ACCOUNTS'],
    ['ACC_TENDER_MAPPING', 'TENDER_MAPPING', 'TENDER-MAPPING'],
    ['ACC_DAY_BOOK', 'DAY_BOOK', 'DAY-BOOK'],
    ['ACC_PAYMENT_VOUCHER', 'PAYMENT_VOUCHER', 'PAYMENT-VOUCHER'],
    ['ACC_RECEIPT_VOUCHER', 'RECEIPT_VOUCHER', 'RECEIPT-VOUCHER'],
    ['ACC_CONTRA_VOUCHER', 'CONTRA_VOUCHER', 'CONTRA-VOUCHER'],
    ['ACC_CUSTOMER_LEDGER', 'CUSTOMER_LEDGER', 'CUSTOMER-LEDGER', 'CUSTOMER_KHATA'],
    ['ACC_SUPPLIER_LEDGER', 'SUPPLIER_LEDGER', 'SUPPLIER-LEDGER'],
    ['ACC_FINANCIAL_STATEMENTS', 'FINANCIAL_STATEMENTS', 'FINANCIAL-STATEMENTS'],
    ['ACC_TRIAL_BALANCE', 'TRIAL_BALANCE', 'TRIAL-BALANCE'],
    ['ACC_PROFIT_LOSS', 'PROFIT_LOSS', 'PROFIT-LOSS', 'PL_STATEMENT'],
    ['ACC_BALANCE_SHEET', 'BALANCE_SHEET', 'BALANCE-SHEET'],

    // 5. Settings Access Control (Exact 18 Settings Fields)
    ['SETTING_ROUND_OFF_MODE', 'ROUND_OFF_MODE', 'ROUND_OFF'],
    ['SETTING_MIN_ORDER_VALUE', 'MINIMUM_ORDER_VALUE', 'MIN_ORDER_VALUE'],
    ['SETTING_MAX_CASHIER_DISCOUNT', 'MAX_CASHIER_DISCOUNT', 'MAX_DISCOUNT_PCT'],
    ['SETTING_AUTO_DISCOUNT_AFTER', 'AUTO_APPLY_DISCOUNT_AFTER', 'AUTO_DISCOUNT_AFTER_AMOUNT', 'AUTO_DISCOUNT_AFTER'],
    ['SETTING_AUTO_DISCOUNT_PCT', 'AUTO_APPLY_DISCOUNT_PCT', 'AUTO_DISCOUNT_PCT'],
    ['SETTING_RECEIPT_TEMPLATE', 'RECEIPT_TEMPLATE', 'RECEIPT_LAYOUT'],
    ['SETTING_RECEIPT_PRINTER_SETTING', 'RECEIPT_PRINTER_SETTING', 'RECEIPT_PRINTER'],
    ['SETTING_KOT_PRINTER_SETTING', 'KOT_PRINTER_SETTING', 'KOT_PRINTER'],
    ['SETTING_KITCHEN_CONFIG', 'KITCHEN_CONFIG_SETTING', 'KITCHEN_SETTINGS', 'KITCHEN_CONFIG', 'KITCHEN-SETTINGS'],
    ['SETTING_PAYMENT_TOKEN', 'TOKEN_SETTING', 'PAYMENT_SETTINGS', 'TOKEN_SETTINGS', 'PAYMENT-SETTINGS', 'TOKEN_FIELD', 'INDIVIDUAL_TOKEN'],
    ['SETTING_ENABLE_KEYBOARD_SHORTCUTS', 'ENABLE_BILLING_KEYBOARD_SHORTCUTS', 'KEYBOARD_SHORTCUTS', 'ENABLE_KEYBOARD_SHORTCUTS'],
    ['SETTING_ENABLE_AMOUNT_RECEIVED_POPUP', 'ENABLE_CASH_GIVEN_AMOUNT_RECEIVED_POPUP', 'AMOUNT_RECEIVED_POPUP', 'ENABLE_AMOUNT_RECEIVED_POPUP'],
    ['SETTING_SIDEBAR_CART_WIDTH', 'SIDEBAR_CART_WIDTH', 'CART_WIDTH'],
    ['SETTING_KOT_DISPATCH_MODE', 'KOT_DISPATCH_MODE', 'PRINT_MODE_KOT'],
    ['SETTING_CUSTOMER_RECEIPT_PRINT_MODE', 'CUSTOMER_RECEIPT_PRINT_MODE', 'PRINT_MODE_RECEIPT'],
    ['SETTING_SOUND_ALERT_PAYMENT', 'ENABLE_SOUND_ALERT_ON_PAYMENTS', 'SOUND_ALERT_PAYMENT', 'SOUND_ON_PAYMENT_RECEIVED'],
    ['SETTING_SOUND_ALERT_VOICE', 'ENABLE_SOUND_ALERT_ON_PAYMENT_VOICE', 'SOUND_ALERT_VOICE', 'SOUND_ON_PAYMENT_VOICE'],
    ['SETTING_SOUND_ALERT_KDS_TO_POS', 'SOUND_ALERT_ON_KDS_TO_POS_SCREEN', 'SOUND_ALERT_KDS', 'POS_SOUND_ALERT', 'KDS_SOUND_ALERT']
  ];

  // ── Dynamic DB Permission Check Helpers with Precise Token Matching ──
  hasPermission(moduleKey: string): boolean {
    if (this.isAdmin()) return true; // Admin has permanent 100% full access
    const search = (moduleKey || '').toUpperCase().trim();
    if (!search) return true;

    // Void and Cancel Item are always accessible to Cashier & Manager
    if (search === 'VOID_CANCEL_ITEM' || search === 'CANCEL_BILL' || search === 'CANCEL_REFUND') {
      if (this.isCashier() || this.isManager()) return true;
    }

    const active = this.activePermsSignal();

    // Direct match check (exact token, or category.module.field)
    if (active.has(search)) return true;

    // Expand search keys using canonical equivalence groups
    const matchedGroup = this.PERMISSION_GROUPS.find(grp => grp.includes(search));
    const searchKeys = matchedGroup ? matchedGroup : [search];

    for (const key of active) {
      const parts = key.toUpperCase().split('.');
      for (const sk of searchKeys) {
        if (parts.includes(sk) || key.toUpperCase().trim() === sk) {
          return true;
        }
      }
    }
    return false;
  }

  canAccessCategory(catKey: string): boolean {
    if (this.isAdmin()) return true;
    const active = this.activePermsSignal();
    const search = catKey.toUpperCase().trim();
    for (const key of active) {
      const parts = key.toUpperCase().split('.');
      if (parts[0] === search || key.startsWith(`${search}.`)) return true;
    }
    return false;
  }

  /**
   * Control Panel -> "Sidebar Menu Access".
   *  true / false : indha role-ku menu settings save aagi irukku
   *  null         : innum set pannala (pazhaya permission logic use aagum)
   */
  menuAccess(menuKey: string): boolean | null {
    if (this.isAdmin()) return true;
    if (!this.canAccessCategory('MENU')) return null;
    return this.hasPermission(menuKey);
  }

  loadRolePermissions(roleName: string): void {
    this.fetchRolePermissions$(roleName).subscribe();
  }

  /** Role permissions load panni signal + localStorage-la vekkum. Mudinjadhum emit aagum (error-laiyum). */
  private fetchRolePermissions$(roleName: string): Observable<boolean> {
    if (!roleName || this.isAdmin()) return of(true);
    return this.http.get<any>(`${environment.apiBaseUrl}/api/roleaccess/GetUserActivePermissions`, {
      params: { roleName: roleName.toUpperCase().trim() }
    }).pipe(
      timeout(10000),
      map((res: any) => {
        if (res?.status && Array.isArray(res?.activePermissions)) {
          try {
            localStorage.setItem(this.PERMS_KEY, JSON.stringify(res.activePermissions));
          } catch (e) {}
          this.activePermsSignal.set(new Set<string>(res.activePermissions));
          return true;
        }
        return false;
      }),
      catchError(() => of(false))
    );
  }

  // Current user synchronous getters
  get currentUser(): UserSession | null { return this.sessionSignal(); }
  get userCode(): string { return this.sessionSignal()?.UserNo || ''; }
  get userName(): string { return this.sessionSignal()?.EmployeeName || this.sessionSignal()?.UserName || 'Staff'; }
  get userRole(): string { return this.sessionSignal()?.RoleName || 'CASHIER'; }
  get branchCode(): string { return this.sessionSignal()?.BranchCode || ''; }
  get sessionId(): number { return this.sessionSignal()?.SessionId || 0; }
  get loginTime(): string { return this.sessionSignal()?.LoginTime || ''; }

  login(payload: { UserName: string; Password: string; Branch_Code?: string; DeviceType?: string }): Observable<any> {
    return this.http.post<any>(`${environment.apiBaseUrl}/api/Login`, payload).pipe(
      switchMap((res) => {
        const isSuccess = res?.status ?? res?.Status ?? false;
        const rawUser = res?.user || res?.data?.user;

        if (isSuccess && rawUser) {
          const roleName = (rawUser.RoleName || rawUser.roleName || rawUser.Role || 'CASHIER').toUpperCase();
          const session: UserSession = {
            UserNo: rawUser.UserNo || rawUser.userNo || rawUser.Employee_Code || '',
            UserName: rawUser.UserName || rawUser.userName || '',
            EmployeeName: rawUser.EmployeeName || rawUser.employeeName || rawUser.UserName || 'Staff',
            RoleName: roleName,
            BranchCode: rawUser.BranchCode || rawUser.branchCode || rawUser.Branch_Code || '',
            BranchName: rawUser.BranchName || rawUser.branchName || 'Main Branch',
            SessionId: Number(rawUser.SessionId || rawUser.sessionId || Date.now()),
            LoginTime: rawUser.LoginTime || rawUser.loginTime || new Date().toISOString(),
            DeviceType: payload.DeviceType || 'DESKTOP_POS',
            Permissions: {
              LandingRoute: roleName.includes('WAITER') ? '/pos' : '/dashboard',
              AllowedRoutes: roleName.includes('WAITER') ? ['/pos'] : ['*'],
              CanAccessMasters: !roleName.includes('WAITER'),
              CanAccessReports: !roleName.includes('WAITER'),
              CanAccessSettings: !roleName.includes('WAITER')
            }
          };

          // Pazhaya user-oda permissions clear; pudhu role permissions load aana PIRAGU thaan
          // login response emit aagum. Illana cashier-ku guard permission illa-nu login page-kke
          // thirumbi anuppidum (4-5 click panna vendiyirundhudhu).
          this.activePermsSignal.set(new Set<string>());
          try { localStorage.removeItem(this.PERMS_KEY); } catch (e) {}
          this.saveSession(session);
          return this.fetchRolePermissions$(roleName).pipe(map(() => res));
        }
        return of(res);
      })
    );
  }

  logout(): Observable<any> {
    const sess = this.sessionSignal();
    const payload = { SessionId: sess?.SessionId || 0, UserCode: sess?.UserNo || '' };

    return this.http.post<any>(`${environment.apiBaseUrl}/api/Logout`, payload).pipe(
      catchError(() => of({ status: true })),
      tap(() => {
        this.clearSession();
        this.router.navigate(['/login']);
      })
    );
  }

  getShiftSummary(): Observable<any> {
    const sess = this.sessionSignal();
    const sessionId = sess?.SessionId || 0;
    const userCode = sess?.UserNo || '';
    const fromTime = sess?.LoginTime || '';

    return this.http.get<any>(`${environment.apiBaseUrl}/api/ShiftSummary`, {
      params: {
        sessionId: sessionId.toString(),
        userCode: userCode,
        fromTime: fromTime
      }
    });
  }

  private saveSession(session: UserSession): void {
    this.sessionSignal.set(session);
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(session));
      const legacyUser = {
        Employee_Code: session.UserNo,
        Employee_Name: session.EmployeeName,
        Role: session.RoleName,
        Login_Id: session.UserName,
        Branch_Code: session.BranchCode,
        Branch_Name: session.BranchName || 'Main Branch',
        Is_Active: 'A'
      };
      localStorage.setItem(this.LEGACY_KEY, JSON.stringify(legacyUser));
    } catch (e) {
      console.error('[AuthService] Error writing session to localStorage:', e);
    }
  }

  private loadSessionFromStorage(): UserSession | null {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) return JSON.parse(raw);

      // Robust fallback to legacy Login_Details key
      const legacyRaw = localStorage.getItem(this.LEGACY_KEY);
      if (legacyRaw) {
        const p = JSON.parse(legacyRaw);
        const role = (p.Role || p.Role_Name || p.RoleName || p.Designation || 'CASHIER').toUpperCase();
        return {
          UserNo: p.UserNo || p.userNo || p.Employee_Code || p.Login_Id || '',
          UserName: p.UserName || p.userName || '',
          EmployeeName: p.Employee_Name || p.EmployeeName || p.UserName || 'Staff',
          RoleName: role,
          BranchCode: p.Branch_Code || p.BranchCode || '',
          BranchName: p.Branch_Name || p.BranchName || 'Main Branch',
          SessionId: Number(p.SessionId || Date.now()),
          LoginTime: p.LoginTime || new Date().toISOString(),
          DeviceType: 'DESKTOP_POS',
          Permissions: {
            LandingRoute: '/pos',
            AllowedRoutes: ['/pos'],
            CanAccessMasters: false,
            CanAccessReports: false,
            CanAccessSettings: false
          }
        };
      }
    } catch (e) {
      console.error('[AuthService] Error loading session:', e);
    }
    return null;
  }

  private loadPermsFromStorage(): Set<string> {
    try {
      const raw = localStorage.getItem(this.PERMS_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return new Set<string>(arr);
        }
      }
    } catch (e) {
      console.error('[AuthService] Error loading perms:', e);
    }
    return new Set<string>();
  }

  private clearSession(): void {
    this.sessionSignal.set(null);
    this.activePermsSignal.set(new Set<string>());
    try {
      localStorage.removeItem(this.STORAGE_KEY);
      localStorage.removeItem(this.LEGACY_KEY);
      localStorage.removeItem(this.PERMS_KEY);
      localStorage.removeItem('POS_HELD_ORDERS');
      // Logout panna shift close aagaathu - counter (Till_Code/Till_Name) indha system-la ninaivu vechukkurom,
      // thirumba login panna adhe counter shift auto-resume aagum. Shift close = manual "Close Shift" mattum.
      // localStorage.removeItem('Till_Code');
      // localStorage.removeItem('Till_Name');
      // localStorage.removeItem('till_code');
      localStorage.removeItem('Shift_Code');
      localStorage.removeItem('active_shift_code');
      localStorage.removeItem('active_shift_id');
      localStorage.removeItem('till_shift_session_token');
      localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
      sessionStorage.removeItem('pos_session_token');
    } catch (e) {}
  }
}
