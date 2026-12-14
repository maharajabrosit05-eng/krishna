import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';

import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class BranchSettingsService {
  private baseUrl: string;

  constructor(private http: HttpClient) {
    this.baseUrl = `${environment.apiBaseUrl}/api`;
  }

  /**
   * Fetch all settings for a branch under a specific category.
   * Falls back to localStorage if API fails (e.g., 404).
   */
  getSettings(branchCode: string, category: string): Observable<any> {
    const localKey = `smart_pos_settings_${branchCode}_${category}`;
    return this.http.get(`${this.baseUrl}/branchsettings/${branchCode}/${category}`).pipe(
      map((res: any) => {
        // If API returns structure correctly, cache it
        if (res && res.status) {
          localStorage.setItem(localKey, JSON.stringify(res.data || {}));
          return res.data;
        }
        throw new Error('Invalid API response structure');
      }),
      catchError(() => {
        // API failed (e.g. 404 since it's not implemented on backend yet)
        // Load fallback settings from localStorage
        const localData = localStorage.getItem(localKey);
        return of(localData ? JSON.parse(localData) : {});
      })
    );
  }

  /**
   * Helper to retrieve logged-in employee code or user code for auditing
   */
  getLoggedInEmployeeCode(): string {
    try {
      const sess = localStorage.getItem('SMARTPOS_AUTH_SESSION');
      if (sess) {
        const parsed = JSON.parse(sess);
        const code = parsed.UserNo || parsed.Employee_Code || parsed.UserName;
        if (code) return String(code);
      }
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const parsed = JSON.parse(login);
        const code = parsed.Employee_Code || parsed.UserNo || parsed.Login_Id || parsed.UserName;
        if (code) return String(code);
      }
    } catch (e) { }
    return 'Admin';
  }

  /**
   * Save settings for a branch under a specific category.
   * Saves to localStorage cache first, then attempts API call.
   */
  saveSettings(branchCode: string, category: string, settings: any): Observable<any> {
    const localKey = `smart_pos_settings_${branchCode}_${category}`;
    // Always save to localStorage immediately for instant local UI update/testing
    localStorage.setItem(localKey, JSON.stringify(settings));

    if (category === 'BILLING' && settings) {
      localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
      if (settings.Enable_Grams_Popup !== undefined) {
        localStorage.setItem('smart_pos_enable_grams_popup', String(settings.Enable_Grams_Popup));
      }
      if (settings.Enable_Billing_Sound !== undefined) {
        localStorage.setItem('smart_pos_enable_billing_sound', String(settings.Enable_Billing_Sound));
      }
    }

    // Convert all values to strings before sending to API
    // This prevents .NET model binding errors (boolean/number → string mismatch)
    const stringifiedSettings: Record<string, string> = {};
    Object.keys(settings).forEach(key => {
      const val = (settings as any)[key];
      stringifiedSettings[key] = val === null || val === undefined ? '' : String(val);
    });

    const empCode = this.getLoggedInEmployeeCode();
    const saveUrl = `${this.baseUrl}/branchsettings/${branchCode}/${category}?employeeCode=${encodeURIComponent(empCode)}&updatedBy=${encodeURIComponent(empCode)}`;

    return this.http.post(saveUrl, {
      settings: stringifiedSettings,
      employeeCode: empCode,
      updatedBy: empCode,
      userCode: empCode,
      Employee_Code: empCode,
      Updated_By: empCode
    }, {
      headers: {
        'X-Employee-Code': empCode,
        'Employee-Code': empCode
      }
    }).pipe(
      catchError(() => {
        // If API fails, return mock success because localStorage has saved it successfully
        return of({ status: true, message: 'Settings saved locally (fallback mode)' });
      })
    );
  }

  /**
   * Helper to update and persist a single setting field without overwriting other cached fields.
   */
  updateSingleSetting(branchCode: string, category: string, key: string, value: any): Observable<any> {
    const localKey = `smart_pos_settings_${branchCode}_${category}`;
    let currentSettings: any = {};
    try {
      const dataStr = localStorage.getItem(localKey);
      if (dataStr) currentSettings = JSON.parse(dataStr);
    } catch (e) { }
    currentSettings[key] = value;
    return this.saveSettings(branchCode, category, currentSettings);
  }

  /**
   * Utility helper to read a single setting value synchronously from localStorage cache.
   * Useful in calculations like calcServiceCharge() where async loading isn't ideal.
   */
  getSettingValue(branchCode: string, category: string, key: string, defaultValue: any): any {
    const localKey = `smart_pos_settings_${branchCode}_${category}`;
    try {
      const dataStr = localStorage.getItem(localKey);
      if (dataStr) {
        const data = JSON.parse(dataStr);
        if (data) {
          const targetKeyLower = key.toLowerCase();
          const foundKey = Object.keys(data).find(k => k.toLowerCase() === targetKeyLower);
          if (foundKey !== undefined && data[foundKey] !== undefined && data[foundKey] !== null) {
            return data[foundKey];
          }
        }
      }
    } catch (e) {
      console.error('Error parsing settings from cache:', e);
    }
    return defaultValue;
  }

  private selectedSettingsBranchCode: string = '';
  private selectedSettingsBranchName: string = '';

  getSelectedSettingsBranchCode(): string {
    if (this.selectedSettingsBranchCode) return this.selectedSettingsBranchCode;
    const stored = localStorage.getItem('smart_pos_settings_selected_branch');
    if (stored) {
      this.selectedSettingsBranchCode = stored;
      return stored;
    }
    return this.getActiveBranchCode();
  }

  getSelectedSettingsBranchName(): string {
    if (this.selectedSettingsBranchName) return this.selectedSettingsBranchName;
    const stored = localStorage.getItem('smart_pos_settings_selected_branch_name');
    if (stored) {
      this.selectedSettingsBranchName = stored;
      return stored;
    }
    try {
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const parsed = JSON.parse(login);
        return parsed.Branch_Name || '';
      }
    } catch (e) { }
    return '';
  }

  setSelectedSettingsBranch(code: string, name?: string): void {
    this.selectedSettingsBranchCode = code;
    localStorage.setItem('smart_pos_settings_selected_branch', code);
    if (name) {
      this.selectedSettingsBranchName = name;
      localStorage.setItem('smart_pos_settings_selected_branch_name', name);
    }
  }

  getActiveBranchCode(): string {
    try {
      const sess = localStorage.getItem('SMARTPOS_AUTH_SESSION');
      if (sess) {
        const parsed = JSON.parse(sess);
        if (parsed.BranchCode) return parsed.BranchCode;
      }
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const parsed = JSON.parse(login);
        return parsed.Branch_Code || '';
      }
    } catch (e) { }
    return '';
  }

  /**
   * Returns true if outlet is configured as Bakery / Counter Mode (No KOT)
   */
  isBakeryMode(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const mode = this.getSettingValue(code, 'BILLING', 'Business_Type', 'RESTAURANT');
    return String(mode).toUpperCase().trim() === 'BAKERY_COUNTER';
  }

  /**
   * Returns true if Dining Tables are enabled for this outlet
   */
  isTableManagementEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const explicitLocal = localStorage.getItem(`smart_pos_enable_table_management_${code}`);
    if (explicitLocal !== null) {
      return explicitLocal === 'true';
    }
    const val = this.getSettingValue(code, 'BILLING', 'Enable_Table_Management', undefined);
    if (val !== undefined && val !== null) {
      return val === true || val === 'true' || val === '1';
    }
    if (!this.isBakeryMode(code)) {
      return true; // Restaurants default to enabled
    }
    return false;
  }

  /**
   * Returns the list of enabled Table View Density models ('COMPACT' | 'SEAT_PILLS' | 'QUICK_GRID' | 'STANDARD').
   * Guarantees at least one model is returned (defaults to all 4 if unset).
   */
  getAllowedTableModels(branchCode?: string): ('COMPACT' | 'SEAT_PILLS' | 'QUICK_GRID' | 'STANDARD')[] {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const rawLocal = localStorage.getItem(`smart_pos_table_models_${code}`) || localStorage.getItem('smart_pos_table_models_allowed');
    if (rawLocal) {
      const list = rawLocal.split(',').map(s => s.trim() as any).filter(s => !!s);
      if (list.length > 0) return list;
    }
    const raw = this.getSettingValue(code, 'BILLING', 'Table_Models_Allowed', null);
    if (raw && typeof raw === 'string') {
      const list = raw.split(',').map(s => s.trim() as any).filter(s => !!s);
      if (list.length > 0) return list;
    }
    return ['COMPACT', 'SEAT_PILLS', 'QUICK_GRID', 'STANDARD'];
  }

  /**
   * Checks if a specific Table View Density model is allowed for this branch
   */
  isTableModelAllowed(model: 'COMPACT' | 'SEAT_PILLS' | 'QUICK_GRID' | 'STANDARD', branchCode?: string): boolean {
    const allowed = this.getAllowedTableModels(branchCode);
    return allowed.includes(model);
  }

  /**
   * Returns true if product images are enabled to display on POS item cards (Modern View).
   * Defaults to false (if not explicitly enabled).
   */
  isShowProductImagesEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const val = this.getSettingValue(code, 'BILLING', 'Show_Product_Images', false);
    return val === true || val === 'true' || val === '1';
  }

  /**
   * Returns true if product images are enabled to display on Classic POS View order table.
   * Defaults to false (if not explicitly enabled).
   */
  isShowProductImagesClassicEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const val = this.getSettingValue(code, 'BILLING', 'Show_Product_Images_Classic', false);
    return val === true || val === 'true' || val === '1';
  }

  /**
   * Returns true if Modern POS view is enabled. Defaults to true.
   */
  isModernPosEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const val = this.getSettingValue(code, 'BILLING', 'Enable_Modern_POS', null);
    if (val !== null && val !== undefined) {
      return val === true || val === 'true' || val === '1';
    }
    return true;
  }

  /**
   * Returns true if Classic POS view is enabled. Defaults to true.
   */
  isClassicPosEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    const val = this.getSettingValue(code, 'BILLING', 'Enable_Classic_POS', null);
    if (val !== null && val !== undefined) {
      return val === true || val === 'true' || val === '1';
    }
    return true;
  }

  /**
   * Counter & Shift login session enforcement is ALWAYS active.
   * Bypassing via Direct Counter (C0000 / SH0000) is permanently disabled.
   */
  isCounterShiftSessionEnabled(_branchCode?: string): boolean {
    try {
      localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
    } catch (e) {}
    return true;
  }

  /**
   * Returns true if Grams / Weight Quantity Popup is enabled for KG items.
   * Defaults to false (if not explicitly enabled).
   */
  isGramsPopupEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    if (code) {
      const val = this.getSettingValue(code, 'BILLING', 'Enable_Grams_Popup', null);
      if (val !== null && val !== undefined) {
        return val === true || val === 'true' || val === '1' || val === 1;
      }
    }
    const globalVal = localStorage.getItem('smart_pos_enable_grams_popup');
    if (globalVal !== null && globalVal !== undefined) {
      return globalVal === 'true' || globalVal === '1';
    }
    return true; // Default: true for all KG/Gram items unless explicitly disabled in control panel
  }

  /**
   * Returns true if billing sound chime is enabled on order payment/bill completion.
   * Defaults to true (standard audible confirmation).
   */
  isBillingSoundEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    if (code) {
      const val = this.getSettingValue(code, 'BILLING', 'Enable_Billing_Sound', null);
      if (val !== null && val !== undefined) {
        return val === true || val === 'true' || val === '1' || val === 1;
      }
    }
    const globalVal = localStorage.getItem('smart_pos_enable_billing_sound');
    if (globalVal !== null && globalVal !== undefined) {
      return globalVal === 'true' || globalVal === '1';
    }
    return true; // Default enabled
  }

  /**
   * Returns true if low stock badges and out-of-stock prevention are enabled.
   * If false: stock badges (red dot, yellow count) are hidden on product cards,
   * and billing is allowed freely without blocking (recording into negative stock).
   * Defaults to false (unrestricted billing without badges unless explicitly turned ON).
   */
  isLowStockBadgeEnabled(branchCode?: string): boolean {
    const code = branchCode || this.getSelectedSettingsBranchCode() || this.getActiveBranchCode();
    if (code) {
      const val = this.getSettingValue(code, 'BILLING', 'Enable_Low_Stock_Badge', null);
      if (val !== null && val !== undefined) {
        return val === true || val === 'true' || val === '1' || val === 1;
      }
    }
    const globalVal = localStorage.getItem('smart_pos_enable_low_stock_badge');
    if (globalVal !== null && globalVal !== undefined) {
      return globalVal === 'true' || globalVal === '1';
    }
    return false; // Default: OFF (no badge, allow billing / negative stock)
  }
}

