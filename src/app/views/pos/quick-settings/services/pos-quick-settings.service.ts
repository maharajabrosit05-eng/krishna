import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, tap, timeout } from 'rxjs/operators';
import { environment } from '../../../../../environments/environment';
import {
  PosScreenSettingItem,
  MODERN_POS_DEFAULT_SETTINGS,
  CLASSIC_POS_DEFAULT_SETTINGS
} from '../models/pos-quick-settings.model';

// Exact 11 Classic POS setting keys allowed (Header controls permanently active in header)
export const EXACT_ALLOWED_POS_SETTING_KEYS = new Set<string>([
  'CLASSIC_SHOW_ENTRY_SPECIAL_NOTE',
  'CLASSIC_SHOW_ENTRY_PRICE',
  'CLASSIC_SHOW_ENTRY_DISCOUNT',
  'CLASSIC_DEFAULT_FOCUS_FIELD',
  'CLASSIC_ENTER_FOCUS_SPECIAL_NOTE',
  'CLASSIC_ENTER_FOCUS_QTY',
  'CLASSIC_ENTER_FOCUS_PRICE',
  'CLASSIC_ENTER_FOCUS_DISCOUNT',
  'CLASSIC_SHOW_COL_SPECIAL_NOTE',
  'CLASSIC_SHOW_COL_GST',
  'CLASSIC_SHOW_COL_DISCOUNT',
  'CLASSIC_ALLOW_RATE_CHANGE',
  'CLASSIC_FOCUS_BARCODE_KEY'
]);

@Injectable({
  providedIn: 'root'
})
export class PosQuickSettingsService {
  private readonly baseUrl = environment.apiBaseUrl || '';

  // Local storage keys
  private readonly STORAGE_KEY_MODERN = 'smartpos_pos_quick_settings_modern';
  private readonly STORAGE_KEY_CLASSIC = 'smartpos_pos_quick_settings_classic';

  // Reactive state subjects
  private modernSettings$ = new BehaviorSubject<Record<string, string>>({});
  private classicSettings$ = new BehaviorSubject<Record<string, string>>({});

  constructor(private http: HttpClient) {
    try {
      this.modernSettings$.next(this.loadInitialSettings('modern'));
      this.classicSettings$.next(this.loadInitialSettings('classic'));
    } catch (e) {
      console.warn('[PosQuickSettingsService] Error loading settings in constructor:', e);
    }
  }

  /**
   * Load initial settings from localStorage or fallback to defaults (strictly pruned to exact 15 keys)
   */
  private loadInitialSettings(mode: 'modern' | 'classic'): Record<string, string> {
    const key = mode === 'modern' ? this.STORAGE_KEY_MODERN : this.STORAGE_KEY_CLASSIC;
    const defaults = mode === 'modern' ? MODERN_POS_DEFAULT_SETTINGS : CLASSIC_POS_DEFAULT_SETTINGS;

    const record: Record<string, string> = {};
    if (Array.isArray(defaults)) {
      defaults.forEach(d => {
        if (d && EXACT_ALLOWED_POS_SETTING_KEYS.has(d.settingKey)) {
          record[d.settingKey] = d.settingValue;
        }
      });
    }

    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach(k => {
            if (EXACT_ALLOWED_POS_SETTING_KEYS.has(k)) {
              record[k] = String(parsed[k]);
            }
          });
        }
      }
      localStorage.setItem(key, JSON.stringify(record));
    } catch (e) {
      console.warn(`[PosQuickSettingsService] Failed to read ${key} from storage:`, e);
    }

    return record;
  }

  /**
   * Synchronously return settings from memory/localStorage for instant 0ms rendering
   */
  getSettingsSync(mode: 'modern' | 'classic'): PosScreenSettingItem[] {
    const defaults = mode === 'modern' ? MODERN_POS_DEFAULT_SETTINGS : CLASSIC_POS_DEFAULT_SETTINGS;
    const currentValues = mode === 'modern' ? this.modernSettings$.value : this.classicSettings$.value;
    return this.mergeWithCurrent(defaults, currentValues);
  }

  /**
   * Get Settings List (strictly filtered to the exact 11 keys, with 2s timeout)
   */
  getSettingsList(mode: 'modern' | 'classic', branchCode: string = 'DEFAULT'): Observable<PosScreenSettingItem[]> {
    const defaults = mode === 'modern' ? MODERN_POS_DEFAULT_SETTINGS : CLASSIC_POS_DEFAULT_SETTINGS;
    const currentValues = mode === 'modern' ? this.modernSettings$.value : this.classicSettings$.value;

    const url = `${this.baseUrl}/api/possettings/list/${branchCode || 'DEFAULT'}/${mode.toUpperCase()}`;

    return this.http.get<{ status: boolean; data?: any[] }>(url).pipe(
      timeout(2000),
      map(res => {
        if (res && res.status && Array.isArray(res.data) && res.data.length > 0) {
          const filtered = res.data.filter(item => {
            const k = item.Setting_Key || item.settingKey;
            return EXACT_ALLOWED_POS_SETTING_KEYS.has(k);
          });
          if (filtered.length > 0) {
            // Update in-memory reactive state and localStorage with latest server values
            const serverMap: Record<string, string> = {};
            filtered.forEach(item => {
              const k = item.Setting_Key || item.settingKey;
              const v = item.Setting_Value !== undefined ? String(item.Setting_Value) : '';
              serverMap[k] = v;
            });
            if (mode === 'classic') {
              const merged = { ...this.classicSettings$.value, ...serverMap };
              this.classicSettings$.next(merged);
              try { localStorage.setItem(this.STORAGE_KEY_CLASSIC, JSON.stringify(merged)); } catch (e) {}
            } else {
              const merged = { ...this.modernSettings$.value, ...serverMap };
              this.modernSettings$.next(merged);
              try { localStorage.setItem(this.STORAGE_KEY_MODERN, JSON.stringify(merged)); } catch (e) {}
            }

            const mapped = filtered.map(item => ({
              settingKey: item.Setting_Key || item.settingKey,
              settingValue: item.Setting_Value !== undefined ? String(item.Setting_Value) : (currentValues[item.Setting_Key] || ''),
              dataType: item.Data_Type || 'STRING',
              category: item.Category || 'FAST_ENTRY',
              displayLabel: item.Display_Label || item.Setting_Key,
              description: item.Description,
              options: item.Options_Json ? this.safeParseJson(item.Options_Json) : undefined,
              sortOrder: item.Sort_Order || 0,
              minSaaSTier: item.Min_SaaS_Tier || 'FREE',
              allowedRoles: item.Allowed_Roles || 'ADMIN,MANAGER,CASHIER,WAITER',
              isTierAccessible: item.Is_Tier_Accessible !== undefined ? Boolean(item.Is_Tier_Accessible) : true,
              canModify: item.Can_Modify !== undefined ? Boolean(item.Can_Modify) : true
            })) as PosScreenSettingItem[];
            // Server-la innum illadha pudhu settings (eg: rate change) default list-la irundhu serkkum
            const merged = (mode === 'modern' ? this.modernSettings$.value : this.classicSettings$.value);
            const missing = (Array.isArray(defaults) ? defaults : [])
              .filter(d => !mapped.some(m => m.settingKey === d.settingKey))
              .map(d => ({ ...d, settingValue: merged[d.settingKey] !== undefined ? merged[d.settingKey] : d.settingValue }));
            return [...mapped, ...missing];
          }
        }
        return this.mergeWithCurrent(defaults, currentValues);
      }),
      catchError(() => {
        return of(this.mergeWithCurrent(defaults, currentValues));
      })
    );
  }

  /**
   * Proactively refresh settings from the API into state and localStorage on POS load
   */
  refreshSettingsFromApi(branchCode: string = 'DEFAULT'): Observable<boolean> {
    return this.getSettingsList('classic', branchCode).pipe(
      map(() => true),
      catchError(() => of(false))
    );
  }

  private mergeWithCurrent(defaults: PosScreenSettingItem[], current: Record<string, string>): PosScreenSettingItem[] {
    return defaults
      .filter(d => EXACT_ALLOWED_POS_SETTING_KEYS.has(d.settingKey))
      .map(d => ({
        ...d,
        settingValue: current[d.settingKey] !== undefined ? current[d.settingKey] : d.settingValue,
        isTierAccessible: true,
        canModify: true
      }));
  }

  private safeParseJson(jsonStr: string): any[] | undefined {
    try {
      const parsed = JSON.parse(jsonStr);
      return Array.isArray(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Save settings for a mode (Local storage + Sync to Backend)
   */
  saveSettings(
    mode: 'modern' | 'classic',
    settings: Record<string, string>,
    branchCode: string = 'DEFAULT',
    updatedBy: string = 'Admin'
  ): Observable<boolean> {
    // 1. Instantly update in-memory state & localStorage
    const storageKey = mode === 'modern' ? this.STORAGE_KEY_MODERN : this.STORAGE_KEY_CLASSIC;
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch (e) {
      console.warn(`[PosQuickSettingsService] Storage write failed:`, e);
    }

    if (mode === 'modern') {
      this.modernSettings$.next({ ...settings });
      // Cross-sync common settings to classic
      const curClassic = { ...this.classicSettings$.value };
      let changed = false;
      Object.keys(settings).forEach(k => {
        if (k.startsWith('COMMON_') && curClassic[k] !== settings[k]) {
          curClassic[k] = settings[k];
          changed = true;
        }
      });
      if (changed) {
        try { localStorage.setItem(this.STORAGE_KEY_CLASSIC, JSON.stringify(curClassic)); } catch (e) {}
        this.classicSettings$.next(curClassic);
      }
    } else {
      this.classicSettings$.next({ ...settings });
      // Cross-sync common settings to modern
      const curModern = { ...this.modernSettings$.value };
      let changed = false;
      Object.keys(settings).forEach(k => {
        if (k.startsWith('COMMON_') && curModern[k] !== settings[k]) {
          curModern[k] = settings[k];
          changed = true;
        }
      });
      if (changed) {
        try { localStorage.setItem(this.STORAGE_KEY_MODERN, JSON.stringify(curModern)); } catch (e) {}
        this.modernSettings$.next(curModern);
      }
    }

    // 2. Sync to Backend API (Silent fallback if endpoint offline)
    const url = `${this.baseUrl}/api/possettings/${branchCode || 'DEFAULT'}/${mode.toUpperCase()}`;
    return this.http.post<{ status: boolean }>(url, {
      settings,
      updatedBy
    }).pipe(
      map(res => !!(res && res.status)),
      catchError(() => of(true)) // Ensure UI continues seamlessly
    );
  }

  /**
   * Reset settings to factory defaults
   */
  resetToDefaults(mode: 'modern' | 'classic'): Record<string, string> {
    const defaults = mode === 'modern' ? MODERN_POS_DEFAULT_SETTINGS : CLASSIC_POS_DEFAULT_SETTINGS;
    const resetRecord: Record<string, string> = {};
    defaults.forEach(d => {
      resetRecord[d.settingKey] = d.settingValue;
    });

    const storageKey = mode === 'modern' ? this.STORAGE_KEY_MODERN : this.STORAGE_KEY_CLASSIC;
    try {
      localStorage.setItem(storageKey, JSON.stringify(resetRecord));
    } catch (e) {
      console.warn(e);
    }

    if (mode === 'modern') {
      this.modernSettings$.next(resetRecord);
    } else {
      this.classicSettings$.next(resetRecord);
    }

    return resetRecord;
  }

  // ── Synchronous Instant Access Helpers for Billing Engine ──────────────────
  getModernSetting(key: string, defaultValue: string = ''): string {
    const val = this.modernSettings$.value[key];
    return val !== undefined ? val : defaultValue;
  }

  getClassicSetting(key: string, defaultValue: string = ''): string {
    const val = this.classicSettings$.value[key];
    return val !== undefined ? val : defaultValue;
  }

  // ── SCENARIO 1: Fast Entry Visibility Helpers ──
  showEntrySpecialNote(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_ENTRY_SPECIAL_NOTE', 'true') === 'true';
  }

  showEntryPrice(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_ENTRY_PRICE', 'true') === 'true';
  }

  showEntryDiscount(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_ENTRY_DISCOUNT', 'true') === 'true';
  }

  // ── SCENARIO 2: Default Initial Focus Helper ──
  defaultFocusField(): 'BARCODE' | 'PRODUCT_NAME' {
    const val = this.getClassicSetting('CLASSIC_DEFAULT_FOCUS_FIELD', 'BARCODE');
    return val === 'PRODUCT_NAME' ? 'PRODUCT_NAME' : 'BARCODE';
  }

  /** Classic view: indha key press panna Barcode box-ku focus ('NONE' = off) */
  focusBarcodeKey(): string {
    return (this.getClassicSetting('CLASSIC_FOCUS_BARCODE_KEY', 'F10') || 'F10').toUpperCase().trim();
  }

  // ── SCENARIO 3: Enter Key Sequential Focus Helpers ──
  enterFocusSpecialNote(): boolean {
    return this.getClassicSetting('CLASSIC_ENTER_FOCUS_SPECIAL_NOTE', 'false') === 'true';
  }

  enterFocusQty(): boolean {
    return this.getClassicSetting('CLASSIC_ENTER_FOCUS_QTY', 'true') === 'true';
  }

  enterFocusPrice(): boolean {
    return this.getClassicSetting('CLASSIC_ENTER_FOCUS_PRICE', 'false') === 'true';
  }

  enterFocusDiscount(): boolean {
    return this.getClassicSetting('CLASSIC_ENTER_FOCUS_DISCOUNT', 'false') === 'true';
  }

  // ── SCENARIO 4: Cart Items Table Columns Helpers ──
  showColSpecialNote(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_COL_SPECIAL_NOTE', 'true') === 'true';
  }

  showColGst(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_COL_GST', 'true') === 'true';
  }

  showColDiscount(): boolean {
    return this.getClassicSetting('CLASSIC_SHOW_COL_DISCOUNT', 'true') === 'true';
  }

  /** ON: bill table-la ovvoru item-oda rate-um maathalaam (indha bill-ku mattum, product master maaraadhu) */
  allowRateChange(): boolean {
    return this.getClassicSetting('CLASSIC_ALLOW_RATE_CHANGE', 'false') === 'true';
  }

  // ── Header Controls Helpers (Permanently active & visible in header) ──
  showHeaderTables(): boolean {
    return true;
  }

  showHeaderOrders(): boolean {
    return true;
  }

  showHeaderDineTakeaway(): boolean {
    return true;
  }

  showHeaderCounterShift(): boolean {
    return true;
  }
}
