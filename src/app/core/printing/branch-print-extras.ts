/**
 * Branch Print Extras (App Settings -> Branch Settings)
 * ---------------------------------------------------------------------------
 * Branch Master-la irukura Header / Footer text-ah receipt-la print panna,
 * App Settings-la "Print Header" / "Print Footer" ON-aa irundha mattum.
 *
 * Data localStorage-la cache aagum (login / App Settings save / Branch save
 * appo refresh). Print builders pure functions, DI illa, adhanaala cache
 * vazhiya thaan read pannrom (receipt layout cache maadhiri).
 */

export interface BranchPrintExtras {
  branchCode: string;
  printHeader: boolean;
  printFooter: boolean;
  header: string;
  footer: string;
}

export const BRANCH_PRINT_CACHE_PREFIX = 'APP_BRANCH_PRINT_';
export const BRANCH_PRINT_ACTIVE_KEY = 'APP_BRANCH_PRINT_ACTIVE';

const TAMIL_UNICODE = /[஀-௿]/;

function toBool(v: any, fallback = true): boolean {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  const s = String(v).toLowerCase().trim();
  return s === 'true' || s === '1' || s === 'y' || s === 'yes';
}

/** API row (SP_APP_GET_BRANCH_SETTINGS) -> cache-la save. makeActive = login aana branch */
export function saveBranchPrintExtras(row: any, makeActive = false): void {
  if (!row || typeof localStorage === 'undefined') return;
  const branchCode = String(row.Branch_Code || row.branchCode || '').trim();
  if (!branchCode) return;

  const extras: BranchPrintExtras = {
    branchCode,
    printHeader: toBool(row.Print_Header, true),
    printFooter: toBool(row.Print_Footer, true),
    header: String(row.Header ?? '').trim(),
    footer: String(row.Footer ?? '').trim()
  };

  try {
    localStorage.setItem(BRANCH_PRINT_CACHE_PREFIX + branchCode, JSON.stringify(extras));
    if (makeActive) localStorage.setItem(BRANCH_PRINT_ACTIVE_KEY, branchCode);
  } catch { /* storage full / blocked - print without extras */ }
}

/** Receipt params-la irundhu branch code; illana login aana branch */
export function resolveReceiptBranchCode(p: any): string {
  const fromParams = String(p?.branchCode || p?.Branch_Code || p?.branch_code || '').trim();
  if (fromParams) return fromParams;
  if (typeof localStorage === 'undefined') return '';
  try {
    return (localStorage.getItem(BRANCH_PRINT_ACTIVE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function getBranchPrintExtras(p: any): BranchPrintExtras | null {
  if (typeof localStorage === 'undefined') return null;
  const code = resolveReceiptBranchCode(p);
  if (!code) return null;
  try {
    const raw = localStorage.getItem(BRANCH_PRINT_CACHE_PREFIX + code);
    return raw ? (JSON.parse(raw) as BranchPrintExtras) : null;
  } catch {
    return null;
  }
}

function splitLines(text: string): string[] {
  return (text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);
}

/** Print aaga vendiya header lines (setting OFF / text empty -> []) */
export function getBranchHeaderLines(p: any): string[] {
  const x = getBranchPrintExtras(p);
  return x && x.printHeader ? splitLines(x.header) : [];
}

/** Print aaga vendiya footer lines (setting OFF / text empty -> []) */
export function getBranchFooterLines(p: any): string[] {
  const x = getBranchPrintExtras(p);
  return x && x.printFooter ? splitLines(x.footer) : [];
}

/** Header / Footer-la Tamil irundha native ESC/POS print aagaadhu -> RASTER venum */
export function branchExtrasNeedRaster(p: any, layout?: Partial<ReceiptLayoutConfig> | null): boolean {
  const legacyLines = [...getBranchHeaderLines(p), ...getBranchFooterLines(p)];
  const resolved = resolveBranchHeaderPrintLines(p, layout);
  const dynamicLines = [...resolved.topLines.map(l => l.text), ...resolved.docTypeLines, ...resolved.footerLines];
  return [...legacyLines, ...dynamicLines].some(l => TAMIL_UNICODE.test(l));
}

import {
  BRANCH_HEADER_FIELD_DEFS,
  BranchHeaderFieldDef,
  BranchHeaderFieldFlag,
  BranchHeaderFieldId,
  ReceiptLayoutConfig
} from '../../views/print-studio/models/print-studio.model';

export interface ResolvedBranchHeaderState extends BranchHeaderFieldDef {
  rawValue: string;
  hasData: boolean;
  enabled: 0 | 1;
  effectivePrint: boolean;
  formattedLines: string[];
  order: number;
  fontSize: number;
  wrap?: boolean;
}

export interface BranchHeaderPrintLines {
  topLines: Array<{ id: BranchHeaderFieldId; text: string; isTitle: boolean; isHeaderNote: boolean; fontSize: number }>;
  docTypeLines: string[];
  docTypeFontSize: number;
  footerLines: string[];
  footerItems: Array<{ text: string; fontSize: number }>;
  storeNameWrap: boolean;
}

export function resolveBranchFieldOrder(
  def: { id: string; isFooter?: boolean },
  defIdx: number,
  savedOrder: number | undefined,
  getOrder: (id: any) => number | undefined
): number {
  if (def.isFooter) return 999;
  if (def.id === 'docTypeLabel') {
    const hdrOrder = getOrder('header');
    const addrOrder = getOrder('address');
    // Default new templates (and migrate prior auto-seeded address+1 order) cleanly after Header
    if (savedOrder === undefined && hdrOrder !== undefined) return hdrOrder + 0.5;
    if (savedOrder !== undefined && addrOrder !== undefined && hdrOrder !== undefined && savedOrder === addrOrder + 1 && savedOrder < hdrOrder) {
      return hdrOrder + 0.5;
    }
  }
  return savedOrder !== undefined ? savedOrder : defIdx;
}

function readCaseInsensitive(obj: any, keys: string[]): string {
  if (!obj) return '';
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      const s = String(obj[key]).trim();
      if (s.length > 0) return s;
    }
  }
  const objKeys = Object.keys(obj);
  for (const key of keys) {
    const lo = key.toLowerCase();
    const hit = objKeys.find(k => k.toLowerCase() === lo);
    if (hit && obj[hit] !== undefined && obj[hit] !== null) {
      const s = String(obj[hit]).trim();
      if (s.length > 0) return s;
    }
  }
  return '';
}

/** Extracts raw Branch_Master field value from either Branch API row or PrintReceiptParams.branchProfile */
export function getBranchFieldValue(source: any, id: BranchHeaderFieldId): string {
  if (!source) return '';
  const profile = source.branchProfile ? source.branchProfile : source;
  const master = source.branchData || profile.branchData || profile;
  switch (id) {
    case 'branchName':   return readCaseInsensitive(master, ['Branch_Name', 'restaurantName', 'Restaurant_Name', 'Company_Name']);
    case 'phoneNo':      return readCaseInsensitive(master, ['Phone_No', 'phone', 'Phone']);
    case 'mobileNo':     return readCaseInsensitive(master, ['Mobile_No', 'mobile', 'Mobile']);
    case 'email':        return readCaseInsensitive(master, ['Email', 'email']);
    case 'website':      return readCaseInsensitive(master, ['Website', 'website']);
    case 'address': {
      const a1 = readCaseInsensitive(master, ['Address', 'addressLine1', 'Address_Line1']);
      const a2 = readCaseInsensitive(master, ['addressLine2', 'Address_Line2']);
      return [a1, a2].filter(Boolean).join('\n');
    }
    case 'pinCode':      return readCaseInsensitive(master, ['Pin_Code', 'pinCode', 'Pincode']);
    case 'countryName':  return readCaseInsensitive(master, ['Country_Name', 'countryName', 'Country']);
    case 'stateName':    return readCaseInsensitive(master, ['State_Name', 'stateName', 'State']);
    case 'stateCode':    return readCaseInsensitive(master, ['State_Code', 'stateCode']);
    case 'city':         return readCaseInsensitive(master, ['City', 'city']);
    case 'gstUin':       return readCaseInsensitive(master, ['GST_UIN', 'gstin', 'GSTIN', 'Gst_No']);
    case 'serviceTaxNo': return readCaseInsensitive(master, ['Service_Tax_No', 'serviceTaxNo']);
    case 'panNo':        return readCaseInsensitive(master, ['PAN_No', 'panNo']);
    case 'cinNo':        return readCaseInsensitive(master, ['CIN_No', 'cinNo']);
    case 'fssaiNo':      return readCaseInsensitive(master, ['FSSAI_No', 'fssai', 'FSSAI_Number']);
    case 'header':       return readCaseInsensitive(master, ['Header', 'headerText', 'Header_Text']);
    case 'footer':       return readCaseInsensitive(master, ['Footer', 'footerText', 'Footer_Text']);
    case 'docTypeLabel': return '';
    default:             return '';
  }
}

/** Merges saved 1/0 flags + order with BRANCH_HEADER_FIELD_DEFS and Branch_Master data */
export function buildBranchHeaderFieldStates(
  branchSource: any,
  layout?: Partial<ReceiptLayoutConfig> | null
): ResolvedBranchHeaderState[] {
  const savedList: BranchHeaderFieldFlag[] = Array.isArray(layout?.branchHeaderFields)
    ? layout!.branchHeaderFields!
    : [];
  const savedMap = new Map<BranchHeaderFieldId, { enabled: 0 | 1; order: number; hasValue: boolean; value?: string; fontSize: number; wrap?: boolean }>();
  savedList.forEach((item, idx) => {
    if (item && item.id) {
      const hasValue = item.value !== undefined && item.value !== null;
      const rawFs = Number((item as any).fontSize);
      const fontSize = Number.isFinite(rawFs) ? Math.max(-6, Math.min(24, Math.round(rawFs))) : 0;
      savedMap.set(item.id, {
        enabled: item.enabled === 1 || (item.enabled as any) === true ? 1 : 0,
        order: typeof item.order === 'number' ? item.order : idx,
        hasValue,
        value: hasValue ? String(item.value) : undefined,
        fontSize,
        ...(item.wrap !== undefined ? { wrap: !!item.wrap } : {})
      });
    }
  });

  const defOrderMap = new Map<BranchHeaderFieldId, number>();
  BRANCH_HEADER_FIELD_DEFS.forEach((d, idx) => defOrderMap.set(d.id, idx));

  const phonePrefix = layout?.header?.phoneLabel ? `${layout.header.phoneLabel}:` : 'Ph:';

  const states: ResolvedBranchHeaderState[] = BRANCH_HEADER_FIELD_DEFS.map((def, idx) => {
    const saved = savedMap.get(def.id);
    // Starting load: use Branch Master value when template has not stored a field value yet;
    // once stored/edited in template, always use template's own value without touching Branch Master.
    const rawValue = (saved && saved.hasValue)
      ? String(saved.value ?? '').trim()
      : getBranchFieldValue(branchSource, def.id);
    const hasData = rawValue.length > 0;
    const savedEnabled: 0 | 1 = saved ? saved.enabled : def.defaultEnabled;
    const effectiveEnabled: 0 | 1 = hasData ? savedEnabled : 0;

    let formattedLines: string[] = [];
    if (hasData) {
      const activePrefix = def.id === 'phoneNo' ? phonePrefix : def.prefix;
      const rawLines = splitLines(rawValue);
      formattedLines = rawLines.map((line, lineIdx) => {
        if (lineIdx > 0 || !activePrefix) return line;
        const pfxLower = activePrefix.replace(':', '').toLowerCase();
        if (line.toLowerCase().startsWith(pfxLower)) return line;
        return `${activePrefix} ${line}`;
      });
    }

    return {
      ...def,
      prefix: def.id === 'phoneNo' ? phonePrefix : def.prefix,
      rawValue,
      hasData,
      enabled: savedEnabled,
      effectivePrint: hasData && effectiveEnabled === 1,
      formattedLines,
      order: resolveBranchFieldOrder(def, defOrderMap.get(def.id) ?? idx, saved?.order, id => savedMap.get(id)?.order),
      fontSize: saved ? saved.fontSize : 0,
      ...(def.id === 'branchName' ? { wrap: layout?.header?.storeNameWrap !== undefined ? !!layout.header.storeNameWrap : !!saved?.wrap } : {})
    };
  });

  states.sort((a, b) => {
    if (a.isFooter !== b.isFooter) return a.isFooter ? 1 : -1;
    return a.order - b.order;
  });
  states.forEach((s, i) => { s.order = i; });
  return states;
}

/** Computes exact centered header lines and bottom footer lines from Branch_Master + 1/0 layout flags */
export function resolveBranchHeaderPrintLines(
  branchSource: any,
  layout?: Partial<ReceiptLayoutConfig> | null
): BranchHeaderPrintLines {
  const states = buildBranchHeaderFieldStates(branchSource, layout);
  const topLines: BranchHeaderPrintLines['topLines'] = [];
  const docTypeLines: string[] = [];
  let docTypeFontSize = 0;
  const footerLines: string[] = [];
  const footerItems: BranchHeaderPrintLines['footerItems'] = [];
  const branchNameState = states.find(s => s.id === 'branchName');
  const storeNameWrap = layout?.header?.storeNameWrap !== undefined
    ? !!layout.header.storeNameWrap
    : !!branchNameState?.wrap;

  for (const st of states) {
    if (!st.effectivePrint) continue;
    if (st.isFooter) {
      footerLines.push(...st.formattedLines);
      st.formattedLines.forEach(text => footerItems.push({ text, fontSize: st.fontSize || 0 }));
    } else if (st.id === 'docTypeLabel') {
      docTypeLines.push(...st.formattedLines);
      docTypeFontSize = st.fontSize || 0;
    } else {
      for (const text of st.formattedLines) {
        topLines.push({
          id: st.id,
          text,
          isTitle: st.id === 'branchName',
          isHeaderNote: st.id === 'header',
          fontSize: st.fontSize || 0
        });
      }
    }
  }

  return { topLines, docTypeLines, docTypeFontSize, footerLines, footerItems, storeNameWrap };
}

/** Saves 1/0 flags + order + per-field fontSize/wrap + template field values inside Receipt_Templates Layout_Json */
export function sanitizeLayoutForTemplateSave(layout: ReceiptLayoutConfig, branchSource?: any): ReceiptLayoutConfig {
  const savedMap = new Map<BranchHeaderFieldId, { enabled: 0 | 1; order: number; value?: string; fontSize: number; wrap?: boolean }>();
  (layout.branchHeaderFields || []).forEach((f, idx) => {
    if (f?.id) {
      const rawFs = Number((f as any).fontSize);
      const fontSize = Number.isFinite(rawFs) ? Math.max(-6, Math.min(24, Math.round(rawFs))) : 0;
      savedMap.set(f.id, {
        enabled: f.enabled === 1 || (f.enabled as any) === true ? 1 : 0,
        order: typeof f.order === 'number' ? f.order : idx,
        ...(f.value !== undefined && f.value !== null ? { value: String(f.value) } : {}),
        fontSize,
        ...(f.wrap !== undefined ? { wrap: !!f.wrap } : {})
      });
    }
  });

  const resolvedWrap = layout.header?.storeNameWrap !== undefined
    ? !!layout.header.storeNameWrap
    : !!savedMap.get('branchName')?.wrap;

  const cleanFlags: BranchHeaderFieldFlag[] = BRANCH_HEADER_FIELD_DEFS
    .map((def, idx) => {
      const saved = savedMap.get(def.id);
      const resolvedVal = (saved && saved.value !== undefined)
        ? saved.value
        : (branchSource ? getBranchFieldValue(branchSource, def.id) : undefined);
      const fontSize = saved ? saved.fontSize : 0;
      return {
        id: def.id,
        enabled: (saved ? saved.enabled : def.defaultEnabled) as 0 | 1,
        order: resolveBranchFieldOrder(def, idx, saved?.order, id => savedMap.get(id)?.order),
        ...(resolvedVal !== undefined ? { value: resolvedVal } : {}),
        fontSize,
        ...(def.id === 'branchName' ? { wrap: resolvedWrap } : {})
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((f, idx) => ({
      id: f.id,
      enabled: f.enabled,
      order: idx,
      ...(f.value !== undefined ? { value: f.value } : {}),
      fontSize: f.fontSize ?? 0,
      ...(f.id === 'branchName' ? { wrap: resolvedWrap } : {})
    }));

  const cleanLogo = layout.logo ? {
    ...layout.logo,
    dataUrl: (layout.logo.logoUrl && layout.logo.logoUrl.startsWith('data:image'))
      ? ''
      : (layout.logo.dataUrl || '')
  } : layout.logo;

  // Put branchHeaderFields BEFORE large Base64 logo so 1/0 toggles, wrap & fontSize are immediately visible in DB
  return {
    templateName: layout.templateName,
    ...(layout.branchCode ? { branchCode: layout.branchCode } : {}),
    ...(layout.templateId ? { templateId: layout.templateId } : {}),
    paperSize: layout.paperSize,
    stylePreset: layout.stylePreset,
    businessTemplate: layout.businessTemplate,
    header: {
      phoneLabel: layout.header?.phoneLabel || 'Ph',
      storeNameWrap: resolvedWrap
    },
    branchHeaderFields: cleanFlags,
    metaFields: layout.metaFields,
    items: layout.items,
    totals: layout.totals,
    footer: layout.footer,
    typography: layout.typography,
    logo: cleanLogo
  };
}


export function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
