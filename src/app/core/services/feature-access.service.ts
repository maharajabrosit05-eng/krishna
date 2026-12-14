import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { BranchSettingsService } from '../../views/settings/branch-settings.service';

@Injectable({
  providedIn: 'root'
})
export class FeatureAccessService {
  private authService = inject(AuthService);
  private branchSettingsService = inject(BranchSettingsService);

  /**
   * Set of known features that require WithKOT (Restaurant / Dine-in) mode.
   * If the branch is in Bakery / WithoutKOT mode, these features are hidden.
   */
  private readonly withKotKeys = new Set<string>([
    'KITCHEN_MASTER',
    'FLOOR_TABLE',
    'FLOOR_TABLES',
    'TABLE_MASTER',
    'KITCHEN_CONFIG',
    'KITCHEN_SETTINGS',
    'KOT_PRINTER_SETTING',
    'METRIC_TOTAL_KOTS',
    'QA_NEW_KOT',
    'KOT_PENDING_REPORT',
    'KOT_STATUS_REPORT',
    'TABLE_REVENUE_REPORT',
    'POS_TABLE_SELECTION',
    'ACTION_TAKE_KOT',
    'ACTION_KOT_REPRINT',
    'FIELD_TABLE_MANAGEMENT',
    'FIELD_SERVICE_CHARGE',
    'RECIPE_BOM_MASTER',
    'kot-pending',
    'kot-status',
    'table-revenue'
  ]);

  /**
   * Core permission + mode validator.
   * @param moduleKey Module key / identifier
   * @param explicitMode Optional mode override ('ALL', 'WithKOT', 'WithoutKOT')
   */
  isFeatureAllowed(moduleKey: string, explicitMode?: string): boolean {
    if (!moduleKey) return true;

    const normalizedKey = moduleKey.toUpperCase().trim();
    const isBakery = this.branchSettingsService.isBakeryMode();
    const isTablesEnabled = this.branchSettingsService.isTableManagementEnabled();

    // 1. Mode Check: If WithKOT only, and branch is Bakery without tables, block access
    const isWithKot = explicitMode?.toUpperCase() === 'WITHKOT' || this.withKotKeys.has(normalizedKey) || this.withKotKeys.has(moduleKey);
    if (isWithKot && isBakery) {
      // Exception: If table management is specifically enabled in bakery, allow table features
      if ((normalizedKey === 'FLOOR_TABLE' || normalizedKey === 'TABLE_OCCUPANCY' || normalizedKey === 'POS_TABLE_SELECTION') && isTablesEnabled) {
        // Allow table features
      } else {
        return false;
      }
    }

    // 2. Counter & Shift Session Check: If disabled in settings, hide Counter & Shift masters regardless of role
    const isCounterShiftEnabled = this.branchSettingsService.isCounterShiftSessionEnabled();
    if (!isCounterShiftEnabled) {
      if (
        normalizedKey === 'COUNTER_MASTER' ||
        normalizedKey === 'SHIFT_MASTER' ||
        normalizedKey === 'COUNTER' ||
        normalizedKey === 'SHIFT' ||
        normalizedKey === 'TILL_MASTER'
      ) {
        return false;
      }
    }

    // 3. Role Check: Admin has access to all mode-compatible features
    if (this.authService.isAdmin()) {
      return true;
    }

    // 4. Granular Role Permission Check from DB
    return this.authService.hasPermission(normalizedKey);
  }

  /**
   * Helper for checking Dashboard Widgets
   */
  canShowWidget(widgetKey: string): boolean {
    return this.isFeatureAllowed(widgetKey);
  }

  /**
   * Helper for checking Masters
   */
  canAccessMaster(masterKey: string): boolean {
    return this.isFeatureAllowed(masterKey);
  }

  /**
   * Helper for checking Reports
   */
  canAccessReport(reportKey: string): boolean {
    if (reportKey === 'sales-trim') {
      return true;
    }
    return this.isFeatureAllowed(reportKey);
  }

  private readonly settingSectionFieldsMap: Record<string, string[]> = {
    'billing-settings': [
      'SETTING_ROUND_OFF_MODE',
      'SETTING_MIN_ORDER_VALUE',
      'SETTING_MAX_CASHIER_DISCOUNT',
      'SETTING_AUTO_DISCOUNT_AFTER',
      'SETTING_AUTO_DISCOUNT_PCT'
    ],
    'print-receipt-settings': [
      'SETTING_RECEIPT_TEMPLATE',
      'SETTING_RECEIPT_PRINTER_SETTING',
      'SETTING_KOT_PRINTER_SETTING',
      'SETTING_PAYMENT_TOKEN'
    ],
    'kitchen-settings': [
      'SETTING_KITCHEN_CONFIG'
    ],
    'payment-settings': [
      'SETTING_PAYMENT_TOKEN'
    ],
    'token-print-setting': [
      'SETTING_PAYMENT_TOKEN'
    ],
    'display-settings': [
      'SETTING_ENABLE_KEYBOARD_SHORTCUTS',
      'SETTING_ENABLE_AMOUNT_RECEIVED_POPUP',
      'SETTING_SIDEBAR_CART_WIDTH',
      'SETTING_CUSTOMER_RECEIPT_PRINT_MODE'
    ]
  };

  /**
   * Helper for checking Settings sections
   */
  canAccessSetting(settingKey: string): boolean {
    if (this.authService.isAdmin()) return true;
    const norm = (settingKey || '').toLowerCase().trim();
    const fields = this.settingSectionFieldsMap[norm];
    if (fields && fields.length > 0) {
      // Allowed if ANY field in this section is allowed for this role
      return fields.some(f => this.authService.hasPermission(f));
    }
    return this.isFeatureAllowed(settingKey);
  }

  /**
   * Helper to check if a feature is WithKOT specific
   */
  isWithKotFeature(key: string): boolean {
    const norm = (key || '').toUpperCase().trim();
    return this.withKotKeys.has(norm) || this.withKotKeys.has(key);
  }
}
