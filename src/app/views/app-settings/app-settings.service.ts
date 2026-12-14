import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { BaseCrudService } from '../../shared/services/base-crud.service';
import { saveBranchPrintExtras } from '../../core/printing/branch-print-extras';

export interface AppGeneralSetting {
  Show_All_Financial_Years: boolean;
  /** ON = counter select pannadhum Open Shift popup; OFF = shift auto-open (Rs.0), nera billing */
  Enable_Open_Register?: boolean;
  /** ON = Open Shift popup-la opening cash amount kekkum */
  Ask_Opening_Amount?: boolean;
  /** Endha branch setting. null / empty = common (ellaa branch default) */
  Branch_Code?: string | null;
  Branch_Name?: string | null;
  /** false = indha branch-ku innum save pannala, common setting kaatudhu */
  Has_Setting?: boolean;
  Updated_By?: string;
  Updated_On?: string;
}

const GENERAL_CACHE_KEY = 'APP_GENERAL_SETTING';

/** Login aana branch (POS / login cache indha branch setting thaan) */
function currentLoginBranch(): string {
  try {
    const raw = localStorage.getItem('Login_Details');
    if (raw) {
      const p = JSON.parse(raw);
      const bc = p?.Branch_Code || p?.BranchCode || p?.branchCode;
      if (bc) return String(bc);
    }
  } catch { /* ignore */ }
  return localStorage.getItem('SAVED_LOGIN_BRANCH') || '';
}

/** POS maadhiri screens-ku (API wait panna vendaam) - cache illana default ON */
export function getCachedGeneralSetting(): AppGeneralSetting {
  try {
    const raw = localStorage.getItem(GENERAL_CACHE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        Show_All_Financial_Years: !!p.Show_All_Financial_Years,
        Enable_Open_Register: p.Enable_Open_Register !== false,
        Ask_Opening_Amount: p.Ask_Opening_Amount !== false
      };
    }
  } catch { /* ignore */ }
  return { Show_All_Financial_Years: false, Enable_Open_Register: true, Ask_Opening_Amount: true };
}

export type FyFormat = 'YY-YY' | 'YYYY-YYYY' | 'YYYY-YY' | 'YY' | 'YYYY';

export interface AppBranchSetting {
  Branch_Code: string;
  Branch_Name?: string;
  Header?: string | null;
  Footer?: string | null;
  Has_Setting?: boolean;
  Bill_Prefix: string | null;
  Bill_Separator: string;
  Number_Digits: number;
  Start_Number: number;
  Bill_Suffix: string | null;
  Include_FY: boolean;
  FY_Format: FyFormat;
  Print_Header: boolean;
  Print_Footer: boolean;
  Last_No?: number;
  Next_Bill_No?: string;
  Updated_By?: string | null;
  Updated_On?: string | null;
}

export interface ApiResult<T> {
  status: boolean;
  message?: string;
  data: T;
}

export const FY_FORMAT_OPTIONS: { value: FyFormat; label: string }[] = [
  { value: 'YY-YY', label: '26-27' },
  { value: 'YYYY-YYYY', label: '2026-2027' },
  { value: 'YYYY-YY', label: '2026-27' },
  { value: 'YY', label: '26' },
  { value: 'YYYY', label: '2026' }
];

/** Indian FY label (April - March) - SQL fn_APP_FY_LABEL maadhiri thaan */
export function fyLabel(format: FyFormat, date: Date = new Date()): string {
  const start = date.getMonth() + 1 >= 4 ? date.getFullYear() : date.getFullYear() - 1;
  const s4 = String(start);
  const e4 = String(start + 1);
  switch (format) {
    case 'YYYY-YYYY': return `${s4}-${e4}`;
    case 'YYYY-YY': return `${s4}-${e4.slice(-2)}`;
    case 'YY': return s4.slice(-2);
    case 'YYYY': return s4;
    default: return `${s4.slice(-2)}-${e4.slice(-2)}`;
  }
}

/** Bill number preview - SQL fn_APP_FORMAT_BILL_NO maadhiri thaan */
export function formatBillNo(s: Pick<AppBranchSetting,
  'Bill_Prefix' | 'Bill_Separator' | 'Number_Digits' | 'Bill_Suffix' | 'Include_FY' | 'FY_Format'>, seq: number): string {
  const sep = s.Bill_Separator ?? '';
  const digits = Math.max(1, Number(s.Number_Digits) || 1);
  let num = String(Math.max(0, Math.floor(seq || 0)));
  if (num.length < digits) num = num.padStart(digits, '0');

  const parts: string[] = [];
  const prefix = (s.Bill_Prefix || '').trim();
  const suffix = (s.Bill_Suffix || '').trim();
  if (prefix) parts.push(prefix);
  parts.push(num);
  if (suffix) parts.push(suffix);
  if (s.Include_FY) parts.push(fyLabel(s.FY_Format || 'YY-YY'));
  return parts.join(sep).substring(0, 50);
}

function toBool(v: any, fallback = false): boolean {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  const s = String(v).toLowerCase().trim();
  return s === 'true' || s === '1';
}

@Injectable({ providedIn: 'root' })
export class AppSettingsService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'appconfig');
  }

  // ── General ──────────────────────────────────────────────────────────
  /** branchCode kudutha andha branch-oda General setting (save pannalana common setting varum) */
  getGeneral(branchCode?: string | null): Observable<ApiResult<AppGeneralSetting>> {
    const bc = (branchCode || '').trim();
    const q = bc ? `?branchCode=${encodeURIComponent(bc)}` : '';
    return this.getEndpoint(`general${q}`).pipe(
      map((res: any) => {
        const data: AppGeneralSetting = {
          ...(res?.data || {}),
          Branch_Code: res?.data?.Branch_Code || bc || null,
          Has_Setting: toBool(res?.data?.Has_Setting, true),
          Show_All_Financial_Years: toBool(res?.data?.Show_All_Financial_Years),
          Enable_Open_Register: toBool(res?.data?.Enable_Open_Register, true),
          Ask_Opening_Amount: toBool(res?.data?.Ask_Opening_Amount, true)
        };
        // POS cache: login branch setting mattum
        if (res?.status && bc && bc === currentLoginBranch()) this.writeGeneralCache(data);
        return { ...res, data };
      })
    );
  }

  /** payload.Branch_Code = endha branch-ku save pannanum */
  saveGeneral(payload: AppGeneralSetting): Observable<ApiResult<AppGeneralSetting>> {
    return this.postEndpoint('general', payload).pipe(
      map((res: any) => {
        const bc = (payload.Branch_Code || '').trim();
        if (res?.status && bc && bc === currentLoginBranch()) this.writeGeneralCache({ ...payload, ...(res?.data || {}),
          Enable_Open_Register: toBool(res?.data?.Enable_Open_Register ?? payload.Enable_Open_Register, true),
          Ask_Opening_Amount: toBool(res?.data?.Ask_Opening_Amount ?? payload.Ask_Opening_Amount, true),
          Show_All_Financial_Years: toBool(res?.data?.Show_All_Financial_Years ?? payload.Show_All_Financial_Years) });
        return res;
      })
    );
  }

  /** Login / POS open appo call pannunga - andha branch General settings cache refresh */
  refreshGeneralCache(branchCode?: string | null): void {
    const bc = (branchCode || currentLoginBranch() || '').trim();
    if (!bc) return;
    this.getGeneral(bc).pipe(
      map(res => { if (res?.status) this.writeGeneralCache(res.data); return res; }),
      catchError(() => of(null))
    ).subscribe();
  }

  private writeGeneralCache(s: AppGeneralSetting): void {
    try {
      localStorage.setItem(GENERAL_CACHE_KEY, JSON.stringify({
        Branch_Code: s.Branch_Code || null,
        Show_All_Financial_Years: !!s.Show_All_Financial_Years,
        Enable_Open_Register: s.Enable_Open_Register !== false,
        Ask_Opening_Amount: s.Ask_Opening_Amount !== false
      }));
    } catch { /* ignore */ }
  }

  // ── Branch settings ─────────────────────────────────────────────────
  getBranchSettings(branchCode?: string): Observable<ApiResult<AppBranchSetting[]>> {
    const q = branchCode ? `?branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`branch-settings${q}`).pipe(
      map((res: any) => ({
        ...res,
        data: (Array.isArray(res?.data) ? res.data : []).map((r: any) => this.normalize(r))
      }))
    );
  }

  saveBranchSetting(payload: AppBranchSetting): Observable<ApiResult<AppBranchSetting>> {
    return this.postEndpoint('branch-settings', payload).pipe(
      map((res: any) => {
        if (res?.status && res?.data) {
          const row = this.normalize(res.data);
          saveBranchPrintExtras(row);   // print cache update
          return { ...res, data: row };
        }
        return res;
      })
    );
  }

  /**
   * Login / branch save appo call pannunga: branch Header / Footer + print flags
   * localStorage-la cache aagum, receipt print builders adha use pannum.
   */
  refreshBranchPrintCache(branchCode: string, makeActive = false): void {
    if (!branchCode) return;
    this.getBranchSettings(branchCode).pipe(catchError(() => of(null))).subscribe(res => {
      const row = res?.data?.[0];
      if (row) saveBranchPrintExtras(row, makeActive);
    });
  }

  /** Print & Design page: Branch Header / Footer show ON/OFF (numbering-ah touch pannaadhu) */
  saveBranchPrint(branchCode: string, printHeader: boolean, printFooter: boolean, updatedBy = 'admin'): Observable<ApiResult<AppBranchSetting>> {
    return this.postEndpoint('branch-print', {
      Branch_Code: branchCode,
      Print_Header: printHeader,
      Print_Footer: printFooter,
      Updated_By: updatedBy
    }).pipe(
      map((res: any) => {
        if (res?.status && res?.data) {
          const row = this.normalize(res.data);
          saveBranchPrintExtras(row);
          return { ...res, data: row };
        }
        return res;
      })
    );
  }

  /**
   * Login appo: ella branches-oda Header / Footer + print flags cache (admin POS-la branch maathunaalum varum).
   * activeBranchCode = login aana branch.
   */
  refreshAllBranchPrintCache(activeBranchCode: string): void {
    this.getBranchSettings().pipe(catchError(() => of(null))).subscribe(res => {
      for (const row of res?.data || []) {
        saveBranchPrintExtras(row, row.Branch_Code === activeBranchCode);
      }
    });
  }

  // ── Login ───────────────────────────────────────────────────────────
  getLoginBranches(loginId: string): Observable<ApiResult<any[]>> {
    return this.getEndpoint(`login-branches?loginId=${encodeURIComponent(loginId || '')}`);
  }

  private normalize(r: any): AppBranchSetting {
    return {
      ...r,
      Bill_Prefix: r?.Bill_Prefix ?? null,
      Bill_Separator: r?.Bill_Separator ?? '/',
      Number_Digits: Number(r?.Number_Digits ?? 5) || 5,
      Start_Number: Number(r?.Start_Number ?? 1) || 1,
      Bill_Suffix: r?.Bill_Suffix ?? null,
      Include_FY: toBool(r?.Include_FY, true),
      FY_Format: (r?.FY_Format || 'YY-YY') as FyFormat,
      Print_Header: toBool(r?.Print_Header, true),
      Print_Footer: toBool(r?.Print_Footer, true),
      Has_Setting: toBool(r?.Has_Setting, false),
      Last_No: Number(r?.Last_No ?? 0) || 0
    };
  }
}
