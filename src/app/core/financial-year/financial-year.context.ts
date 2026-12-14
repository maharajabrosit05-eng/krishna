/**
 * Financial Year Context
 * ---------------------------------------------------------------------------
 * Login page-la select panna financial year (localStorage 'SAVED_FINANCIAL_YEAR',
 * e.g. '2025-2026') vechu app full-aa andha FY data mattum kaatanum.
 *
 * Indian FY: April 1 -> March 31.
 *   2025-2026  =>  2025-04-01 .. 2026-03-31
 *
 * Pure functions (DI illa) - interceptor, guard, components ellaam use pannalaam.
 */

export interface FinancialYearRange {
  /** '2025-2026' */
  label: string;
  /** 'yyyy-MM-dd' */
  start: string;
  /** 'yyyy-MM-dd' */
  end: string;
  /** Selected FY = innaikku date-oda FY */
  isCurrent: boolean;
}

export const SELECTED_FY_KEY = 'SAVED_FINANCIAL_YEAR';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Innaikku date-oda FY start year (April cut-off) */
export function currentFyStartYear(today: Date = new Date()): number {
  return today.getMonth() + 1 >= 4 ? today.getFullYear() : today.getFullYear() - 1;
}

/** '2025-2026' / '2025-26' / '25-26' -> 2025 */
function parseStartYear(label: string | null | undefined): number | null {
  const m = String(label || '').trim().match(/^(\d{2}|\d{4})\s*-\s*(\d{2}|\d{4})$/);
  if (!m) return null;
  let y = Number(m[1]);
  if (m[1].length === 2) y += 2000;
  return Number.isFinite(y) ? y : null;
}

export function getSelectedFinancialYear(today: Date = new Date()): FinancialYearRange {
  let stored: string | null = null;
  try {
    stored = typeof localStorage !== 'undefined' ? localStorage.getItem(SELECTED_FY_KEY) : null;
  } catch {
    stored = null;
  }

  const curStart = currentFyStartYear(today);
  const startYear = parseStartYear(stored) ?? curStart;

  return {
    label: `${startYear}-${startYear + 1}`,
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
    isCurrent: startYear === curStart
  };
}

/** Closed / old FY select panni login pannirukkaangala */
export function isPastFinancialYearSelected(): boolean {
  return !getSelectedFinancialYear().isCurrent;
}

/**
 * Screen default date: current FY-na innaikku; old FY-na andha FY-oda last day (31-Mar).
 */
export function fyDefaultDate(today: Date = new Date()): string {
  const fy = getSelectedFinancialYear(today);
  return clampYmd(toYmd(today), fy);
}

/** 'yyyy-MM-dd...' -> FY range-kulla clamp. Invalid value appadiye return. */
export function clampYmd(value: string, fy: FinancialYearRange = getSelectedFinancialYear()): string {
  const v = String(value || '').trim();
  const ymd = v.substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return v;
  if (ymd < fy.start) return fy.start;
  if (ymd > fy.end) return fy.end;
  return v;
}
