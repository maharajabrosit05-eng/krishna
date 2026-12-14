import { HttpInterceptorFn, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { clampYmd, getSelectedFinancialYear, FinancialYearRange } from '../../core/financial-year/financial-year.context';

/**
 * Financial Year Interceptor
 * ---------------------------------------------------------------------------
 * Login-la select panna FY range (April 1 - March 31) kulla mattum data varanum.
 * Namma API-ku pogura ellaa request-layum date filter params-ah FY range-kulla
 * clamp pannum:
 *   fromDate / toDate / startDate / endDate / from_date / to_date / asOnDate ...
 *   (query string, HttpParams, JSON body top-level - case ignore)
 *
 * Example (FY 2025-2026 select pannirundha):
 *   fromDate=2026-12-12&toDate=2026-12-12  ->  2026-03-31 .. 2026-03-31
 *   fromDate=2025-01-01&toDate=2026-12-31  ->  2025-04-01 .. 2026-03-31
 * So 2025-26 login-la 2026-27 data varaadhu; 2026-27 login-la 2025-26 data varaadhu.
 */

const DATE_KEY = /^(from|to|start|end|as_?on|as_?of)_?date$/i;

function isOurApi(url: string): boolean {
  const base = String(environment.apiBaseUrl || '').replace(/\/+$/, '');
  if (base && url.startsWith(base)) return true;
  // relative '/api/...' calls
  return url.startsWith('/api/');
}

function clampParams(params: HttpParams, fy: FinancialYearRange): { params: HttpParams; changed: boolean } {
  let out = params;
  let changed = false;
  for (const key of params.keys()) {
    if (!DATE_KEY.test(key)) continue;
    const values = params.getAll(key) || [];
    const clamped = values.map(v => clampYmd(v, fy));
    if (clamped.some((v, i) => v !== values[i])) {
      out = out.delete(key);
      clamped.forEach(v => (out = out.append(key, v)));
      changed = true;
    }
  }
  return { params: out, changed };
}

function clampUrlQuery(url: string, fy: FinancialYearRange): { url: string; changed: boolean } {
  const q = url.indexOf('?');
  if (q < 0) return { url, changed: false };

  const hashIdx = url.indexOf('#', q);
  const query = url.substring(q + 1, hashIdx < 0 ? undefined : hashIdx);
  const tail = hashIdx < 0 ? '' : url.substring(hashIdx);
  let changed = false;

  const parts = query.split('&').map(part => {
    const eq = part.indexOf('=');
    if (eq < 0) return part;
    const key = decodeURIComponent(part.substring(0, eq));
    if (!DATE_KEY.test(key)) return part;
    let raw = part.substring(eq + 1);
    let value: string;
    try { value = decodeURIComponent(raw.replace(/\+/g, ' ')); } catch { return part; }
    const clamped = clampYmd(value, fy);
    if (clamped === value) return part;
    changed = true;
    return `${part.substring(0, eq)}=${encodeURIComponent(clamped)}`;
  });

  return { url: url.substring(0, q + 1) + parts.join('&') + tail, changed };
}

function clampBody(body: any, fy: FinancialYearRange): { body: any; changed: boolean } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { body, changed: false };
  if (typeof FormData !== 'undefined' && body instanceof FormData) return { body, changed: false };
  if (body instanceof Blob || body instanceof ArrayBuffer) return { body, changed: false };

  let copy: any = null;
  for (const key of Object.keys(body)) {
    const v = body[key];
    if (typeof v !== 'string' || !DATE_KEY.test(key)) continue;
    const c = clampYmd(v, fy);
    if (c !== v) {
      copy = copy || { ...body };
      copy[key] = c;
    }
  }
  return copy ? { body: copy, changed: true } : { body, changed: false };
}

export const financialYearInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isOurApi(req.url)) return next(req);

  const fy = getSelectedFinancialYear();
  const p = clampParams(req.params, fy);
  const u = clampUrlQuery(req.url, fy);
  const b = clampBody(req.body, fy);

  if (!p.changed && !u.changed && !b.changed) return next(req);

  return next(req.clone({
    url: u.url,
    params: p.params,
    body: b.body
  }));
};
