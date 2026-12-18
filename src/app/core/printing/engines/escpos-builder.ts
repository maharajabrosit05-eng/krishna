/**
 * ESCPOSBuilder - TypeScript Implementation
 * 100% Ditto Architecture of BillMain ESCPOSBuilder
 * Generates raw ESC/POS byte buffers for 58mm, 80mm, and 112mm thermal receipt printers.
 */

export interface PaperProfile {
  width: '58mm' | '80mm' | '112mm' | string;
  charsPerLine: number;
  dotWidth: number;
}

export const PAPER_58MM: PaperProfile = { width: '58mm', charsPerLine: 32, dotWidth: 384 };
export const PAPER_80MM_42: PaperProfile = { width: '80mm-42', charsPerLine: 42, dotWidth: 504 };
export const PAPER_80MM: PaperProfile = { width: '80mm', charsPerLine: 48, dotWidth: 576 };
export const PAPER_112MM: PaperProfile = { width: '112mm', charsPerLine: 64, dotWidth: 832 };

export type CanonicalPaperSize = '58mm' | '80mm-42' | '80mm-48' | '112mm';

/** Parses raw width token (e.g. '384', '504', '576-48', '832', '58mm', '80mm-42') into canonical paper size */
export function normalizePaperSizeToken(rawWidth: any): CanonicalPaperSize | null {
  const w = String(rawWidth ?? '').toLowerCase().trim();
  if (!w) return null;
  if (w.includes('58') || w === '384' || w.includes('2 inch')) return '58mm';
  if (w.includes('112') || w === '832') return '112mm';
  if (w.includes('42') || w === '504' || w.includes('70mm') || w.includes('72mm')) return '80mm-42';
  if (w.includes('80') || w.includes('576') || w.includes('48')) return '80mm-48';
  return null;
}

/**
 * Extracts explicit counter paper size strictly from counter printer config (Printer_Width / Interface_Detail.Paper_Width / Paper_Width).
 */
export function extractCounterPaperSize(configOrWidth: any): CanonicalPaperSize | null {
  if (!configOrWidth) return null;
  if (typeof configOrWidth === 'string' || typeof configOrWidth === 'number') {
    return normalizePaperSizeToken(configOrWidth);
  }
  let detailPaperWidth: any;
  const rawDetail = configOrWidth.Interface_Detail ?? configOrWidth.interfaceDetail;
  if (rawDetail) {
    try {
      const parsed = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail;
      detailPaperWidth = parsed?.Paper_Width ?? parsed?.Printer_Width;
    } catch {}
  }
  const candidates = [configOrWidth.Printer_Width, detailPaperWidth, configOrWidth.Paper_Width];
  for (const cand of candidates) {
    const token = normalizePaperSizeToken(cand);
    if (token) return token;
  }
  return null;
}

/** Resolves paper profile cleanly across Standard 80mm (48 cols), Touch POS (42 cols), 58mm, and 112mm */
export function resolvePaperProfile(width: string = '80mm-48'): PaperProfile {
  const token = normalizePaperSizeToken(width);
  if (token === '58mm') return PAPER_58MM;
  if (token === '112mm') return PAPER_112MM;
  if (token === '80mm-42') return PAPER_80MM_42;
  return PAPER_80MM;
}

/** Helper to derive Font B paper profile (9 dots per char) */
export function fontBPaperConfig(base: PaperProfile): PaperProfile {
  return {
    ...base,
    charsPerLine: Math.max(24, Math.min(96, Math.floor(base.dotWidth / 9)))
  };
}

// Standard ESC/POS Hex Codes
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const CR = 0x0d;

export class ESCPOSBuilder {
  private buffer: number[] = [];
  public paper: PaperProfile;
  public boldEnabled: boolean = true;
  public defaultDividerChar: string = '-';

  constructor(paperProfile: PaperProfile = PAPER_80MM) {
    this.paper = paperProfile;
    this.init();
  }

  /** Initialize / Reset Printer State */
  init(): this {
    this.buffer = [ESC, 0x40]; // ESC @
    return this;
  }

  /** Set Default Divider Character (e.g. '=', '-', '~', '*', '.', '_') */
  setDefaultDividerChar(char: string): this {
    if (char && char.length > 0) {
      this.defaultDividerChar = char.charAt(0);
    }
    return this;
  }

  /** Enable or disable bold globally (BillMain: setBoldEnabled) */
  setBoldEnabled(enabled: boolean): this {
    this.boldEnabled = enabled;
    return this;
  }

  /**
   * Select Font: 'A' = Font A (12×24 dots, clearer, larger) | 'B' = Font B (9×17 dots, smaller)
   * BillMain: ESC M 0 = Font A, ESC M 1 = Font B
   */
  setFont(font: 'A' | 'B'): this {
    this.buffer.push(ESC, 0x4d, font === 'B' ? 1 : 0); // ESC M n
    return this;
  }

  /**
   * Set persistent base character height for all subsequent text.
   * BillMain: setBaseSize(height, width) → GS ! n
   * height: 1–4 (1 = normal, 2 = double-height, etc.)
   * width:  1–4 (1 = normal, 2 = double-wide, etc.)
   */
  setBaseSize(height: number = 1, width: number = 1): this {
    return this.size(width, height);
  }

  /**
   * Set global bold/double-strike weight (BillMain: setBaseWeight).
   * When isHeavy = true → both bold + double-strike on.
   */
  setBaseWeight(isHeavy: boolean): this {
    this.buffer.push(ESC, 0x45, isHeavy ? 1 : 0); // ESC E (bold)
    this.buffer.push(ESC, 0x47, isHeavy ? 1 : 0); // ESC G (double-strike)
    return this;
  }

  /**
   * Large centered header (BillMain: largeHeader).
   * Bold + double-height + centered → store name style.
   */
  largeHeader(text: string): this {
    return this.align('center').bold(true).size(1, 2).line(text).normalSize().bold(false);
  }

  /**
   * Standard centered header (BillMain: header).
   * Bold + centered → section title style.
   */
  header(text: string): this {
    return this.align('center').bold(true).line(text).bold(false);
  }

  /**
   * Emphasis size (BillMain: emphasisSize).
   * When condition is true → double-width for Grand Total row.
   */
  emphasisLine(condition: boolean, left: string, right: string): this {
    if (condition) {
      this.bold(true).size(1, 2);
      this.twoColumn(left, right);
      return this.normalSize().bold(false);
    }
    return this.bold(true).twoColumn(left, right).bold(false);
  }

  /**
   * Partial cut (BillMain: partialCut) — kitchen KOT cut.
   * Uses GS V 1 instead of GS V 66 0 for partial cut.
   */
  partialCut(feedLines: number = 1): this {
    if (feedLines > 0) this.feed(feedLines);
    this.buffer.push(GS, 0x56, 0x01); // GS V 1 = Partial cut
    return this;
  }

  /** Text Alignment: 'left' | 'center' | 'right' */
  align(alignment: 'left' | 'center' | 'right'): this {
    let n = 0;
    if (alignment === 'center') n = 1;
    else if (alignment === 'right') n = 2;
    this.buffer.push(ESC, 0x61, n); // ESC a n
    return this;
  }

  /** Toggle Bold Emphasis */
  bold(enable: boolean = true): this {
    this.buffer.push(ESC, 0x45, enable && this.boldEnabled ? 1 : 0); // ESC E n
    return this;
  }

  /** Toggle Underline: 0 = Off, 1 = 1-dot, 2 = 2-dots */
  underline(mode: 0 | 1 | 2 = 1): this {
    this.buffer.push(ESC, 0x2d, mode); // ESC - n
    return this;
  }

  /** Set Font Size Multipliers: width and height from 1 to 4 */
  size(widthMul: number = 1, heightMul: number = 1): this {
    const w = Math.max(1, Math.min(4, Math.round(widthMul))) - 1;
    const h = Math.max(1, Math.min(4, Math.round(heightMul))) - 1;
    const n = (w << 4) | h;
    this.buffer.push(GS, 0x21, n); // GS ! n
    return this;
  }

  /** Double-height shortcut */
  doubleHeight(): this {
    return this.size(1, 2);
  }

  /** Double-width shortcut */
  doubleWidth(): this {
    return this.size(2, 1);
  }

  /** Reset size to 1x1 */
  normalSize(): this {
    return this.size(1, 1);
  }

  /** Invert Colors (White text on black background) */
  invert(enable: boolean = true): this {
    this.buffer.push(GS, 0x42, enable ? 1 : 0); // GS B n
    return this;
  }

  /** Write raw text string without newline */
  text(str: string): this {
    if (!str) return this;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 128) {
        this.buffer.push(code);
      } else if (code === 0x20b9) { // Indian Rupee Symbol ₹ -> Rs.
        this.buffer.push(0x52, 0x73, 0x2e); // 'Rs.'
      } else {
        // Fallback or replace non-ASCII characters with '?'
        this.buffer.push(0x3f);
      }
    }
    return this;
  }

  /** Write a full text line (with LF) */
  line(str: string = ''): this {
    if (str) this.text(str);
    this.buffer.push(LF);
    return this;
  }

  /** Set hardware line spacing in dots (ESC 3 n) */
  setLineSpacing(dots: number): this {
    const n = Math.max(0, Math.min(255, Math.round(dots)));
    this.buffer.push(ESC, 0x33, n);
    return this;
  }

  /** Restore printer default line spacing (ESC 2) */
  resetLineSpacing(): this {
    this.buffer.push(ESC, 0x32);
    return this;
  }

  /** Print a horizontal divider with tight vertical line spacing */
  tightDivider(dots: number = 22, char?: string): this {
    this.setLineSpacing(dots);
    this.divider(char);
    return this.resetLineSpacing();
  }

  /** Print a horizontal divider rule spanning the exact charsPerLine */
  divider(char?: string): this {
    const c = (char && char.charAt(0)) || this.defaultDividerChar || '-';
    if (c === '.') {
      const half = Math.floor(this.paper.charsPerLine / 2);
      return this.line('. '.repeat(half).padEnd(this.paper.charsPerLine, ' '));
    }
    return this.line(c.repeat(this.paper.charsPerLine));
  }

  /** Print double divider rule '=' */
  doubleDivider(): this {
    return this.divider('=');
  }

  /** Feed N blank lines */
  feed(lines: number = 1): this {
    const n = Math.max(1, Math.min(255, lines));
    this.buffer.push(ESC, 0x64, n); // ESC d n
    return this;
  }

  /**
   * Two-column row: Left aligned text and Right aligned text.
   * Total line width matches charsPerLine. (BillMain: columns)
   */
  twoColumn(left: string, right: string): this {
    const total = this.paper.charsPerLine;
    const lStr = left == null ? '' : String(left);
    const rStr = right == null ? '' : String(right);
    const rLen = rStr.length;
    const maxLeft = Math.max(0, total - rLen - 1);
    const lTrim = lStr.length > maxLeft ? lStr.substring(0, maxLeft) : lStr;
    const spaceCount = Math.max(1, total - lTrim.length - rLen);
    return this.line(lTrim + ' '.repeat(spaceCount) + rStr);
  }

  /** Alias for twoColumn (BillMain naming) */
  columns(left: string, right: string): this {
    return this.twoColumn(left, right);
  }

  /**
   * 5-Column Table Header: Item | Qty | MRP | Rate | Amount
   */
  tableHeader5(col1 = 'Item', col2 = 'Qty', col3 = 'MRP', col4 = 'Rate', col5 = 'Amount'): this {
    if (this.paper.charsPerLine <= 36) {
      // 58mm Compact
      this.line(col1);
      return this.line('  ' + col2.padEnd(5, ' ') + col4.padStart(10, ' ') + col5.padStart(12, ' '));
    } else if (this.paper.charsPerLine <= 44) {
      // 80mm 42-Col Touch POS (15 + 4 + 7 + 8 + 8 = 42)
      const itemW = Math.max(8, this.paper.charsPerLine - 27);
      const c1 = col1.padEnd(itemW, ' ').substring(0, itemW);
      const c2 = col2.padStart(4, ' ');
      const c3 = col3.padStart(7, ' ');
      const c4 = col4.padStart(8, ' ');
      const c5 = col5.padStart(8, ' ');
      return this.line(c1 + c2 + c3 + c4 + c5);
    } else {
      // 80mm Standard / 112mm (19+ + 5 + 8 + 8 + 8 = charsPerLine)
      const itemW = Math.max(10, this.paper.charsPerLine - 29);
      const c1 = col1.padEnd(itemW, ' ').substring(0, itemW);
      const c2 = col2.padStart(5, ' ');
      const c3 = col3.padStart(8, ' ');
      const c4 = col4.padStart(8, ' ');
      const c5 = col5.padStart(8, ' ');
      return this.line(c1 + c2 + c3 + c4 + c5);
    }
  }

  /**
   * 5-Column Item Row: Item Name | Qty | MRP | Rate | Amount
   */
  itemRow5(name: string, qty: string | number, mrp: string | number, rate: string | number, amount: string | number): this {
    const qStr = String(qty).trim();
    const mStr = String(mrp).trim();
    const rStr = String(rate).trim();
    const aStr = String(amount).trim();

    if (this.paper.charsPerLine <= 36) {
      // 58mm Compact Layout (32 chars)
      this.line(name);
      return this.line('  ' + qStr.padEnd(5, ' ') + ('@' + rStr).padStart(10, ' ') + aStr.padStart(12, ' '));
    } else if (this.paper.charsPerLine <= 44) {
      // 80mm 42-Col Touch POS (15 + 4 + 7 + 8 + 8 = 42)
      const itemW = Math.max(8, this.paper.charsPerLine - 27);
      const n = name.padEnd(itemW, ' ').substring(0, itemW);
      const q = qStr.padStart(4, ' ');
      const m = mStr.padStart(7, ' ');
      const r = rStr.padStart(8, ' ');
      const a = aStr.padStart(8, ' ');
      return this.line(n + q + m + r + a);
    } else {
      // 80mm Standard / 112mm
      const itemW = Math.max(10, this.paper.charsPerLine - 29);
      const n = name.padEnd(itemW, ' ').substring(0, itemW);
      const q = qStr.padStart(5, ' ');
      const m = mStr.padStart(8, ' ');
      const r = rStr.padStart(8, ' ');
      const a = aStr.padStart(8, ' ');
      return this.line(n + q + m + r + a);
    }
  }

  /**
   * Standard 3/4-Column Item Row for thermal bills.
   * Auto-stacks or wraps name if paper is 58mm compact.
   * Example (80mm): Item Name (26 chars) | Qty (5) | Rate (7) | Amount (10) = 48 chars
   */
  itemRow(name: string, qty: string | number, rate: string | number, amount: string | number): this {
    const qStr = String(qty).trim();
    const rStr = String(rate).trim();
    const aStr = String(amount).trim();

    if (this.paper.charsPerLine <= 36) {
      // 58mm Compact Layout (32 chars)
      // Line 1: Item Name (32 chars full width)
      // Line 2: 2 spaces + Qty(6) + Rate(10) + Amount(12) = 30 chars
      this.line(name);
      const q = qStr.padEnd(6, ' ');
      const r = ('@ ' + rStr).padStart(12, ' ');
      const a = aStr.padStart(12, ' ');
      return this.line('  ' + q + r + a);
    } else {
      // 80mm Layout (48 chars standard)
      // Name: 24 chars, Qty: 6 chars, Rate: 8 chars, Amount: 10 chars = 48 chars
      const nameBudget = this.paper.charsPerLine - 24; // 24 for 80mm, 40 for 112mm
      const n = name.length > nameBudget ? name.substring(0, nameBudget) : name.padEnd(nameBudget, ' ');
      const q = qStr.padStart(6, ' ');
      const r = rStr.padStart(8, ' ');
      const a = aStr.padStart(10, ' ');
      return this.line(n + q + r + a);
    }
  }

  /**
   * 3-Column Table Header: Item | Qty | Amount (Exact Billman Test Slip layout)
   */
  tableHeader3(col1 = 'Item', col2 = 'Qty', col3 = 'Amount'): this {
    const total = this.paper.charsPerLine;
    const qWidth = 6;
    const aWidth = 10;
    const itemWidth = Math.max(8, total - qWidth - aWidth);
    return this.line(col1.padEnd(itemWidth, ' ').substring(0, itemWidth) + col2.padStart(qWidth, ' ') + col3.padStart(aWidth, ' '));
  }

  /**
   * 3-Column Item Row: Item Name | Qty | Amount (Exact Billman Test Slip layout)
   */
  itemRow3(name: string, qty: string | number, amount: string | number): this {
    const total = this.paper.charsPerLine;
    const qWidth = 6;
    const aWidth = 10;
    const itemWidth = Math.max(8, total - qWidth - aWidth);
    const n = name.padEnd(itemWidth, ' ').substring(0, itemWidth);
    const q = String(qty).padStart(qWidth, ' ');
    const a = String(amount).padStart(aWidth, ' ');
    return this.line(n + q + a);
  }

  /**
   * Column Ruler - Billman diagnostic format:
   * Repeating number pattern with terminal '|' character to prove exact paper width.
   */
  ruler(opts?: { width?: number; pattern?: string; marker?: string }): this {
    const width = Math.max(1, Math.floor(opts?.width ?? this.paper.charsPerLine));
    const pattern = opts?.pattern || '1234567890';
    const marker = opts?.marker ?? '|';
    const body = Math.max(0, width - marker.length);
    let out = '';
    while (out.length < body) {
      out += pattern;
    }
    return this.line(out.slice(0, body) + marker);
  }

  /**
   * Print 1-Bit Monochrome Raster Image using GS v 0 (BillMain specification)
   * Slices image into firmware-safe 512-row chunks.
   */
  printRasterImage(imageData: Uint8Array, widthBytes: number, height: number, maxChunkRows: number = 512): this {
    this.align('left');

    for (let y = 0; y < height; y += maxChunkRows) {
      const rows = Math.min(maxChunkRows, height - y);

      // GS v 0 0 xL xH yL yH
      this.buffer.push(GS, 0x76, 0x30, 0x00);
      this.buffer.push(widthBytes & 0xff, (widthBytes >> 8) & 0xff);
      this.buffer.push(rows & 0xff, (rows >> 8) & 0xff);

      const startOffset = y * widthBytes;
      const endOffset = (y + rows) * widthBytes;
      for (let i = startOffset; i < endOffset; i++) {
        this.buffer.push(imageData[i] || 0);
      }
    }
    return this;
  }

  /**
   * Hardware Full / Partial Cut (Single clean cut: GS V 66 0)
   * Feeds paper to the cutter blade position and executes a single cut.
   */
  cut(feedLines: number = 2): this {
    if (feedLines > 0) {
      this.feed(feedLines);
    }
    // GS V 66 0 = 0x1D 0x56 0x42 0x00 (Function B: Feed to cutter blade + Cut)
    this.buffer.push(GS, 0x56, 0x42, 0x00);
    return this;
  }

  /** Cash Drawer Kick Pin 2 */
  drawerKick(): this {
    this.buffer.push(ESC, 0x70, 0x00, 0x19, 0xfa); // ESC p 0 25 250
    return this;
  }

  /** Hardware Buzzer / Beep Alert (ESC B 2 2 for kitchen ticket notification) */
  buzzer(): this {
    this.buffer.push(ESC, 0x42, 0x02, 0x02);
    return this;
  }

  /** Return the raw byte buffer as Uint8Array */
  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buffer);
  }

  /** Convert the byte buffer to Base64 string for HTTP transmission */
  toBase64(): string {
    const bytes = this.toUint8Array();
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
}
