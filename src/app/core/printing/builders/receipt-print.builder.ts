import * as QRCode from 'qrcode';
import { ReceiptTemplate } from '../../../views/settings/receipt-template/models/receipt-template.model';
import { PrintInvoiceParams, PrintReceiptParams, ShiftReportPrintParams } from '../models/printing.model';
import { ReceiptLayoutConfig, BillMetaFieldItem, DEFAULT_META_FIELDS } from '../../../views/print-studio/models/print-studio.model';
import { STYLE_PRESETS_INFO, THERMAL_FONT_FAMILIES, DEFAULT_RECEIPT_LAYOUT, normalizeItemColumns } from '../../../views/print-studio/models/thermal-presets.data';
import { getBranchHeaderLines, getBranchFooterLines, resolveBranchHeaderPrintLines, escapeHtml } from '../branch-print-extras';
import { extractCounterPaperSize } from '../engines/escpos-builder';

export const KNOWN_COUNTER_MAP: { [code: string]: string } = {
  'C00001': 'VEG COUNTER',
  'C00002': 'COUNTER',
  'C00003': 'MAIN COUNTER',
  'C00004': 'NON VEG COUNTER',
  'C00005': 'THANDURI COUNTER',
  'C00006': 'MAIN COUNTER',
  'C0000': 'Direct Counter',
  'DEFAULT': 'Counter'
};

export function resolveCounterDisplayName(rawCodeOrName: string | undefined | null): string {
  if (!rawCodeOrName) {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('Till_Name') || localStorage.getItem('Active_Till_Name') || localStorage.getItem('Counter_Name');
      if (stored && !/^C\d{4,}$/i.test(stored.trim())) return stored.trim();
    }
    return 'Counter 1';
  }
  const trimmed = String(rawCodeOrName).trim();
  if (!/^C\d{4,}$/i.test(trimmed) && trimmed.toUpperCase() !== 'DEFAULT') {
    return trimmed;
  }
  const upper = trimmed.toUpperCase();
  if (KNOWN_COUNTER_MAP[upper]) {
    return KNOWN_COUNTER_MAP[upper];
  }
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem('Till_Name') || localStorage.getItem('Active_Till_Name') || localStorage.getItem('Counter_Name');
    if (stored && !/^C\d{4,}$/i.test(stored.trim()) && stored.toUpperCase() !== 'DEFAULT') {
      return stored.trim();
    }
  }
  return trimmed;
}

export function formatKotLast6Digits(rawKot: any): string {
  if (!rawKot) return '';
  const str = String(rawKot).trim();
  if (!str || str === 'KOT-042' || str === 'API ERROR') return '';
  if (str.includes('KOTs)') || str.includes('+')) {
    return str;
  }
  if (str.includes(',')) {
    return str
      .split(',')
      .map(part => formatKotLast6Digits(part))
      .filter(Boolean)
      .join(', ');
  }
  const match = str.match(/(\d{1,6})$/);
  if (match) {
    return match[1].padStart(6, '0');
  }
  return str;
}

/**
 * Generates a clean, crisp, 100% vector SVG QR Code synchronously for thermal printing.
 * Guarantees zero blurriness and zero CORS issues on all thermal heads.
 */
export function generateQrSvg(text: string, sizePx: number = 150): string {
  try {
    if (!text || !text.trim()) return '';
    const qr = (QRCode as any).create(text, { errorCorrectionLevel: 'M' });
    if (!qr || !qr.modules) return '';
    const count = qr.modules.size;
    const margin = 2;
    const totalSize = count + margin * 2;
    let path = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) {
          path += `M${c + margin},${r + margin}h1v1h-1z `;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" style="display: block; margin: 4px auto;"><path fill="#ffffff" d="M0,0h${totalSize}v${totalSize}h-${totalSize}z"/><path fill="#000000" d="${path}"/></svg>`;
  } catch (err) {
    console.warn('[receipt-print.builder] Failed to generate QR SVG:', err);
    return '';
  }
}

/**
 * Builds a full A4 invoice HTML string for window.print().
 */
export function buildInvoiceHtml(p: PrintInvoiceParams, settings?: ReceiptTemplate): string {
  const s = settings || new ReceiptTemplate();
  let itemsTableRows = '';

  const activeCart = (p.cart || []).filter((item: any) => {
    const statusUpper = (item.Item_Status || item.Status || item.status || '').toString().trim().toUpperCase();
    const isActiveUpper = (item.Is_Active || item.is_active || 'A').toString().trim().toUpperCase();
    return statusUpper !== 'CANCELLED' && statusUpper !== 'CANCEL' && isActiveUpper !== 'D';
  });

  activeCart.forEach((item, index) => {
    const itemName = item.Product_Name + (item.Variant_Name ? ` (${item.Variant_Name})` : '');
    const priceText = item.Selling_Price.toFixed(2);
    const qtyText = item.qty.toString();
    const amountText = (item.Selling_Price * item.qty).toFixed(2);

    let itemCodeText = s.Print_Product_Code === 1 ? `[${item.Product_Code || 'P-01'}] ` : '';
    let skuText = s.Print_SKU_Code === 1 ? `<div class="text-muted small">SKU: ${(item as any).SKU_Code || 'SKU-01'}</div>` : '';
    let hsnText = s.Print_HSN_SAC_Code === 1 ? `<span class="text-muted small ms-2">HSN: 9963</span>` : '';

    itemsTableRows += `
      <tr>
        <td style="width: 40px; text-align: center;">${index + 1}</td>
        <td class="invoice-item-details">
          <span class="invoice-item-name">${itemCodeText}${itemName}</span>
          ${skuText || hsnText ? `<div>${skuText}${hsnText}</div>` : ''}
        </td>
        <td class="text-center font-mono">${qtyText}</td>
        <td class="text-end font-mono">₹${priceText}</td>
        <td class="text-end font-mono fw-bold">₹${amountText}</td>
      </tr>
    `;
  });

  /* const tableRow = (s.Print_Table_Detail === 1 && p.tableName && p.orderType?.toUpperCase().includes('DINE')) ? `
    <div class="info-row">
      <span class="info-label">Table:</span>
      <span class="info-value">${p.tableName}</span>
    </div>
  ` : ''; */

  const discountRow = p.discountAmount > 0 ? `
    <div class="invoice-totals__row text-danger" style="color: #dc2626;">
      <span>Discount</span>
      <span>-₹${p.discountAmount.toFixed(2)}</span>
    </div>
  ` : '';

  const companyNamePart = s.Print_Company_Name === 1 ? 'SmartPOS' : '';

  const logoPart = s.Print_Logo === 1 ? `
    <div style="display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border: 2px solid #000; border-radius: 50%; margin-right: 12px;">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 28px; height: 28px; color: #000;">
        <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
      </svg>
    </div>
  ` : '';

  const addressDetails = s.Print_Address_Detail === 1 ? '43 Velachery<br>Chennai<br>Tamil Nadu' : '';
  const contactDetails = s.Print_Contact_Detail === 1 ? 'Phone: 9878676565<br>Email: support@smartpos.com' : '';
  const taxDetails = s.Print_Tax_Detail === 1 ? 'GST NO: 33AAAAA1111A1Z' : '';
  // FSSAI field disabled in prints per client requirement
  const fssDetails = '';

  const fromMeta = [addressDetails, contactDetails, taxDetails, fssDetails].filter(Boolean).join('<br>');

  const customerPart = s.Print_Customer_Detail === 1 ? `
    <div class="invoice-address-col">
      <h5 class="invoice-address-col__title">Bill To</h5>
      <strong class="invoice-address-col__name">${p.customer || 'Walk-In Customer'}</strong>
      <p class="invoice-address-col__text">
        Velachery<br>Chennai<br>Tamil Nadu<br>
        ${p.customerPhone ? `Phone : ${p.customerPhone}` : ''}
      </p>
    </div>
  ` : '';

  const headerTextPart = s.Print_Header_Text ? `
    <div style="text-align: center; font-weight: bold; font-family: 'Poppins', sans-serif; font-size: 12pt; margin-bottom: 10px; border: 1.5px dashed #000; padding: 6px;">
      ${s.Print_Header_Text}
    </div>
  ` : '';

  const footerTextPart = s.Print_Footer_Text ? `
    <div class="invoice-terms__note" style="text-align: center; margin-top: 15px;">
      ${s.Print_Footer_Text}
    </div>
  ` : '';

  const billNoToPrint = s.Print_Short_BillNo === 1 ? p.orderNo.substring(p.orderNo.length - 6) : p.orderNo;

  const datePart = s.Print_DateWithTime === 1 ? p.dateStr : p.dateStr.split(' ')[0];



  const tillPart = s.Print_Till_Detail === 1 ? `
    <div class="info-row">
      <span class="info-label">Till Code:</span>
      <span class="info-value font-mono">T01</span>
    </div>
  ` : '';

  const cleanStaffName = (name: string): string => {
    if (!name) return '';
    return name.replace(/^(?:CASHIER|WAITER|CAPTAIN|ADMIN|STAFF)\s*[-:\/]?\s*/i, '').trim();
  };
  const rawCashier = (p as any).cashierName || (p as any).waiterName || 'Admin';
  const cashierVal = cleanStaffName(rawCashier);
  const cashierPart = s.Print_Cashier_Detail === 1 ? `
    <div class="info-row">
      <span class="info-label">Cashier:</span>
      <span class="info-value">${cashierVal}</span>
    </div>
  ` : '';

  const barcodePart = s.Print_Bar_Code === 1 ? `
    <div style="text-align: center; margin-top: 20px;">
      <div style="width: 160px; height: 40px; margin: 0 auto; background: repeating-linear-gradient(90deg, #000, #000 2px, transparent 2px, transparent 5px, #000 5px, #000 8px);"></div>
      <span style="font-size: 9pt; font-family: monospace; display: block; margin-top: 4px;">${p.orderNo}</span>
    </div>
  ` : '';

  const termsPart = s.Print_Terms_Conditions === 1 ? `
    <div class="invoice-terms">
      <h6 class="invoice-terms__title">Terms and Conditions</h6>
      <ol class="invoice-terms__list">
        <li>Goods once sold cannot be taken back or exchanged.</li>
        <li>Warranty defaults to company specifications.</li>
      </ol>
    </div>
  ` : '';

  const onTimePart = s.Print_OnTime === 1 ? `
    <div style="text-align: center; font-size: 9pt; color: #555; margin-top: 8px;">
      Printed On: ${new Date().toLocaleString()}
    </div>
  ` : '';

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Invoice - ${p.orderNo}</title>
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
        <style>
          @page { size: A4; margin: 15mm 20mm; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          html, body { width: 100%; background: #ffffff; color: #000000; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; font-size: 11pt; line-height: 1.5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .invoice-container { width: 100%; padding: 0; background: #ffffff; }
          .invoice-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
          .invoice-title { font-family: 'Poppins', sans-serif; font-size: 20pt; font-weight: 700; color: #000000; }
          .invoice-brand { display: flex; align-items: center; font-family: 'Poppins', sans-serif; font-size: 18pt; font-weight: 700; color: #000000; }
          .invoice-brand strong { font-weight: 800; }
          .invoice-divider { border-top: 1.5px solid #000000; margin: 15px 0; }
          .invoice-section-title { font-family: 'Poppins', sans-serif; font-size: 13pt; font-weight: 700; color: #000000; margin-bottom: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
          .invoice-address-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 20px; }
          .invoice-address-col__title { font-family: 'Poppins', sans-serif; font-size: 12pt; font-weight: 700; color: #000000; margin-bottom: 6px; text-transform: uppercase; }
          .invoice-address-col__name { font-size: 11pt; font-weight: 700; display: block; margin-bottom: 4px; }
          .invoice-address-col__text { font-size: 10pt; color: #000000; line-height: 1.4; }
          .invoice-info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; background: #ffffff; border: 1px dashed #000000; padding: 12px 18px; margin-bottom: 20px; }
          .info-row { display: flex; justify-content: space-between; font-size: 10.5pt; }
          .info-label { font-weight: 700; color: #000000; }
          .info-value { font-weight: 600; color: #000000; font-variant-numeric: tabular-nums; }
          .font-mono { font-family: 'IBM Plex Mono', monospace; }
          .invoice-table-wrapper { margin: 20px 0; }
          .invoice-table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
          .invoice-table th, .invoice-table td { padding: 8px 10px; border-bottom: 1px dashed #000000; font-variant-numeric: tabular-nums; }
          .invoice-table th { font-family: 'Poppins', sans-serif; font-size: 11pt; font-weight: 700; text-transform: uppercase; border-top: 1.5px solid #000000; border-bottom: 2px solid #000000; text-align: left; }
          .invoice-table th.text-center, .invoice-table td.text-center { text-align: center; }
          .invoice-table th.text-end, .invoice-table td.text-end { text-align: right; }
          .invoice-item-name { font-weight: 600; display: block; }
          .invoice-item-variant { font-size: 9.5pt; font-weight: 600; display: block; margin-top: 2px; }
          .invoice-footer-grid { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 20px; }
          .invoice-terms { width: 55%; font-size: 9pt; line-height: 1.4; }
          .invoice-terms__title { font-family: 'Poppins', sans-serif; font-size: 11pt; font-weight: 700; margin-bottom: 6px; }
          .invoice-terms__list { padding-left: 15px; margin-bottom: 8px; }
          .invoice-terms__list li { margin-bottom: 3px; }
          .invoice-terms__note { padding: 8px 10px; border: 1px dashed #000000; font-weight: 700; }
          .invoice-totals { width: 40%; }
          .invoice-totals__row { display: flex; justify-content: space-between; align-items: center; font-size: 11pt; padding: 4px 0; font-variant-numeric: tabular-nums; }
          .invoice-totals__row span:last-child { font-family: 'IBM Plex Mono', monospace; font-weight: 600; }
          .invoice-totals__divider { border-top: 1px dashed #000000; margin: 4px 0; }
          .invoice-totals__row--grand { font-size: 13pt; font-weight: 700; border-top: 1.5px solid #000000; padding-top: 6px; margin-top: 4px; }
          .invoice-totals__grand-val { font-family: 'IBM Plex Mono', monospace; font-size: 14pt; font-weight: 700; }
          .text-end { text-align: right; }
          .text-center { text-align: center; }
          .fw-bold { font-weight: 700; }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          
          ${headerTextPart}

          <div class="invoice-header">
            <div class="invoice-title">Invoice</div>
            <div class="invoice-brand">
              ${logoPart}
              <span>${companyNamePart}</span>
            </div>
          </div>
          <div class="invoice-divider"></div>
          <div class="invoice-address-grid">
            <div class="invoice-address-col" *ngIf="fromMeta">
              <h5 class="invoice-address-col__title">Invoice From</h5>
              <strong class="invoice-address-col__name">${companyNamePart}</strong>
              <p class="invoice-address-col__text">
                ${fromMeta}
              </p>
            </div>
            ${customerPart}
          </div>
          <div class="invoice-info-grid">
            <div class="info-row">
              <span class="info-label">Invoice No:</span>
              <span class="info-value font-mono">${billNoToPrint}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Date &amp; Time:</span>
              <span class="info-value font-mono">${datePart}</span>
            </div>
         
       
            ${tillPart}
            ${cashierPart}
          </div>
          <div class="invoice-table-wrapper">
            <h5 class="invoice-section-title">Items Details</h5>
            <table class="invoice-table">
              <thead>
                <tr>
                  <th style="width: 40px; text-align: center;">#</th>
                  <th>Item Details</th>
                  <th class="text-center" style="width: 90px;">Quantity</th>
                  <th class="text-end" style="width: 100px;">Rate</th>
                  <th class="text-end" style="width: 110px;">Amount</th>
                </tr>
              </thead>
              <tbody>${itemsTableRows}</tbody>
            </table>
          </div>
          <div class="invoice-footer-grid">
            ${termsPart}
            <div class="invoice-totals">
              <div class="invoice-totals__row"><span>Amount</span><span>₹${p.subTotal.toFixed(2)}</span></div>
              <div class="invoice-totals__row" *ngIf="s.Print_Tax_Summary === 1 && p.gstAmount > 0"><span>CGST (2.5%)</span><span>₹${(p.gstAmount / 2).toFixed(2)}</span></div>
              <div class="invoice-totals__row" *ngIf="s.Print_Tax_Summary === 1 && p.gstAmount > 0"><span>SGST (2.5%)</span><span>₹${(p.gstAmount / 2).toFixed(2)}</span></div>
              ${discountRow}
              <div class="invoice-totals__divider"></div>
              <div class="invoice-totals__row invoice-totals__row--grand">
                <span>Total (₹)</span>
                <span class="invoice-totals__grand-val">₹${p.grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>

          ${barcodePart}
          ${onTimePart}
          ${footerTextPart}

        </div>
        <script>
          window.onload = function() {
            setTimeout(function() { window.focus(); window.print(); setTimeout(function() { window.close(); }, 1500); }, 250);
          };
        </script>
      </body>
    </html>
  `;
}

/**
 * Converts a numeric amount to Indian currency words format.
 */
/**
 * Print item line number format (Print & Design -> Qty / Rate / Amount ".00" toggles).
 *  money: ON -> 40.00 | OFF -> 40 (whole) / 40.50 (paise irundhaa)
 *  qty  : ON -> 2.00  | OFF -> 2 ; weight (0.25 kg maari) epovum 2 decimal -> 0.25
 */
export function formatPrintLineNumber(value: any, kind: 'qty' | 'money', showDecimals: boolean): string {
  const n = Number(value) || 0;
  if (kind === 'qty') {
    const q = Math.round(n * 100) / 100;
    if (!Number.isInteger(q)) return q.toFixed(2);
    return showDecimals ? q.toFixed(2) : String(q);
  }
  const m = Math.round(n * 100) / 100;
  if (showDecimals) return m.toFixed(2);
  return Number.isInteger(m) ? String(m) : m.toFixed(2);
}

/** Layout-la irundhu item line decimal options (illana default: qty OFF, rate ON, amount ON) */
export function resolveLineDecimals(items: any): { qty: boolean; rate: boolean; amount: boolean } {
  return {
    qty: items?.qtyDecimals === true,
    rate: items?.rateDecimals !== false,
    amount: items?.amountDecimals !== false
  };
}

export function numberToIndianWords(amount: number): string {
  if (!amount || isNaN(amount) || amount <= 0) return '';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return a[n] + ' ';
    if (n < 100) return b[Math.floor(n / 10)] + ' ' + a[n % 10] + ' ';
    if (n < 1000) return inWords(Math.floor(n / 100)) + 'Hundred ' + inWords(n % 100);
    if (n < 100000) return inWords(Math.floor(n / 1000)) + 'Thousand ' + inWords(n % 1000);
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + 'Lakh ' + inWords(n % 100000);
    return inWords(Math.floor(n / 10000000)) + 'Crore ' + inWords(n % 10000000);
  };

  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  let res = 'Rupees ' + inWords(rupees).trim();
  if (paise > 0) {
    res += ' and ' + inWords(paise).trim() + ' Paise';
  }
  return res + ' Only';
}

/**
 * Builds dynamic HTML receipt using the new Print & Design Thermal Engine.
 * Supports exact logo dimensions & nudge, meta fields reordering & slots,
 * item column order & visibility, font styling, totals, and paper width.
 */
export function buildThermalDesignerReceiptHtml(p: PrintReceiptParams, layout: ReceiptLayoutConfig): string {
  const paper = String(layout.paperSize || '80mm-48').toLowerCase().trim();
  const is58 = paper === '58mm' || paper === '384';
  const is112 = paper === '112mm' || paper === '832';
  const is42 = paper === '80mm-42' || paper === '504';
  const headDots = is58 ? 384 : is112 ? 832 : is42 ? 504 : 576;
  const paperWidthMm = is58 ? '54mm' : is112 ? '106mm' : is42 ? '70mm' : '76mm';
  const paperCssWidth = `${headDots}px`;

  // Dynamic typography scale matching benchmark HEAD_METRICS:
  // 80mm-48 head (576 dots): base 22px, small 19px, store 37px, total 25px
  // 80mm-42 head (504 dots): base 20px, small 17px, store 33px, total 22px
  // 58mm head (384 dots): base 17px, small 15px, store 27px, total 19px
  // 112mm head (832 dots): base 26px, small 22px, store 44px, total 30px
  const sliderFs = Number(layout.typography?.fontSizePx || 11);
  const fontScale = Math.max(0.7, Math.min(2.5, sliderFs / 11));

  const baseFs = Math.round((is58 ? 17 : is112 ? 26 : is42 ? 20 : 22) * fontScale);
  const storeFs = Math.round((is58 ? 27 : is112 ? 44 : is42 ? 33 : 37) * fontScale);
  const totalFs = Math.round((is58 ? 19 : is112 ? 30 : is42 ? 22 : 25) * fontScale);
  const smallFs = Math.round((is58 ? 15 : is112 ? 22 : is42 ? 17 : 19) * fontScale);

  let fw = layout.typography?.fontWeightNum || (layout.typography?.fontWeight === 'light' ? 300 : layout.typography?.fontWeight === 'normal' ? 400 : layout.typography?.fontWeight === 'medium' ? 500 : 700);
  if (layout.typography?.fontStyle === 'big_print') fw = Math.max(fw, 700);

  const famId = layout.typography?.fontFamily;
  const isFontB = famId === 'native-font-b' || famId === 'font-b';
  const isFontA = famId === 'printer' || famId === 'native-font-a' || famId === 'native' || !famId;
  const fontStyle = layout.typography?.fontStyle;
  // ✅ FIX: Pan-Indic font stack (100% Ditto BillMain FONT_STACK)
  const PAN_INDIC_STACK = "'Nirmala UI', 'Latha', 'Noto Sans Tamil', 'Noto Sans', 'Segoe UI', sans-serif";
  let fontFamilyCss = `'ui-monospace', 'Consolas', 'Courier New', monospace, ${PAN_INDIC_STACK}`;
  if (fontStyle === 'typewriter') {
    fontFamilyCss = `'Special Elite', 'Courier Prime', 'Courier New', monospace, ${PAN_INDIC_STACK}`;
  } else if (famId === 'sans') {
    fontFamilyCss = `'Plus Jakarta Sans', Arial, sans-serif, ${PAN_INDIC_STACK}`;
  } else if (isFontB) {
    fontFamilyCss = `'Share Tech Mono', 'Anonymous Pro', 'Consolas', monospace, ${PAN_INDIC_STACK}`;
  } else if (isFontA) {
    fontFamilyCss = `'ui-monospace', 'Consolas', 'Courier New', monospace, ${PAN_INDIC_STACK}`;
  } else if (famId && famId !== 'monospace') {
    const foundFam = THERMAL_FONT_FAMILIES.find(f => f.id === famId);
    if (foundFam) fontFamilyCss = `${foundFam.cssFamily}, ${PAN_INDIC_STACK}`;
  } else {
    fontFamilyCss = `'ui-monospace', 'Consolas', 'Courier New', monospace, ${PAN_INDIC_STACK}`;
  }

  // ✅ FIX: Character repeat divider matching Live Preview & Preset exactly (never hardcoded CSS border)
  // Font B repacks dot width at 9 dots/char (64 cols on 80mm, 42 on 58mm, 92 on 112mm)
  const presetInfo = STYLE_PRESETS_INFO.find(s => s.id === layout.stylePreset);
  const divChar = presetInfo?.divider ?? '-';
  const charCount = isFontB
    ? (is112 ? 92 : is58 ? 42 : is42 ? 56 : 64)
    : (is112 ? 88 : is58 ? 44 : is42 ? 42 : 48);
  const dividerText = divChar === ' ' ? '&nbsp;' : divChar.repeat(charCount);
  const letterSpacingDivider = isFontB ? 'letter-spacing: -0.6px;' : (layout.stylePreset === 'Dotted' ? 'letter-spacing: 2px;' : 'letter-spacing: normal;');
  const DIV = `<div class="tp-divider" style="display: block; width: 100%; overflow: hidden; white-space: nowrap; line-height: 1.1; margin: 3px 0; color: #000000; font-family: ${fontFamilyCss}; ${letterSpacingDivider}">${dividerText}</div>`;
  const DIV_TIGHT = `<div class="tp-divider" style="display: block; width: 100%; overflow: hidden; white-space: nowrap; line-height: 0.85; margin: 0; padding: 0; color: #000000; font-family: ${fontFamilyCss}; ${letterSpacingDivider}">${dividerText}</div>`;

  // Resolve Logo strictly from Receipt_Templates DB layout first (no stale localStorage override)
  const dbLogoUrl = (layout.logo?.dataUrl && layout.logo.dataUrl.length > 20)
    ? layout.logo.dataUrl
    : ((layout.logo?.logoUrl && layout.logo.logoUrl.length > 20) ? layout.logo.logoUrl : '');
  const isInvalidPlaceholder = (u: string) => !u || u === 'assets/images/logo.png' || u === 'test' || u.length < 20;

  let resolvedLogoUrl = '';
  if (layout.logo?.enabled === false) {
    resolvedLogoUrl = '';
  } else if (!isInvalidPlaceholder(dbLogoUrl)) {
    resolvedLogoUrl = dbLogoUrl;
  } else if (!isInvalidPlaceholder(p.branchProfile?.logoUrl || '')) {
    resolvedLogoUrl = p.branchProfile!.logoUrl!;
  }
  const isLogoEnabled = (layout.logo?.enabled ?? true) && !!resolvedLogoUrl;

  const isLogoBeside = isLogoEnabled && !!layout.logo?.detailsBesideLogo && layout.logo?.alignment !== 'center';
  const logoWPct = layout.logo?.widthPercent || 50;
  const logoHPct = layout.logo?.heightPercent || 100;
  const logoAlign = layout.logo?.alignment || 'center';
  const logoNudgeMm = layout.logo?.nudgeMm || 0;
  const logoNudgePx = Math.round(logoNudgeMm * 3.78);
  const logoSpaceAbove = layout.logo?.spaceAbove || 0;
  const logoSpaceBelow = layout.logo?.spaceBelow || 0;

  const logoWidthPx = Math.round(headDots * (logoWPct / 100));
  const logoHeightPx = Math.round((logoWidthPx * 0.75) * (logoHPct / 100));

  const storeName = layout.header?.storeName || p.branchProfile?.restaurantName || (p.branchProfile as any)?.Branch_Name || '';
  const hasDynamicBranchFields = Array.isArray(layout.branchHeaderFields) && layout.branchHeaderFields.length > 0;
  const resolvedHeader = resolveBranchHeaderPrintLines(p, layout);

  // Header HTML: Heading sits full-width ABOVE Logo, followed dynamically by Logo + Details/Address
  let headerHtml = '';
  const logoImgTag = `<img src="${resolvedLogoUrl}" width="${logoWidthPx}" style="width: ${logoWidthPx}px; height: auto; max-width: 100%; display: inline-block; ${logoNudgePx !== 0 ? `margin-left: ${logoNudgePx}px;` : ''}" alt="Logo" />`;

  const wrapHeading = !!(layout.header?.storeNameWrap ?? resolvedHeader.storeNameWrap);
  // Bold heading printer-la normal text-a vida agalama varum - safe factor (munnadi 0.56 -> name "BAKE..." nu cut aachu)
  const charWFactor = isFontB ? 0.6 : (famId === 'sans' ? 0.6 : 0.64);
  const fitSingleLineHeadingFs = (txt: string, maxFs: number): number => {
    const cleanLen = Math.max(1, String(txt || '').trim().length);
    return Math.max(12, Math.min(maxFs, Math.floor((headDots - 32) / (cleanLen * charWFactor))));
  };
  const renderHeadingLine = (txt: string, fsDelta = 0): string => {
    const safe = escapeHtml(txt);
    const delta = fsDelta || 0;
    if (wrapHeading) {
      const targetFs = Math.max(12, storeFs + delta);
      return `<div style="text-align: center; width: 100%; font-size: ${targetFs}px; font-weight: bold; line-height: 1.2; margin: 2px 0 4px 0; word-break: break-word;">${safe}</div>`;
    }
    const maxWidthFs = fitSingleLineHeadingFs(txt, 96);
    const baseSingleFs = Math.min(storeFs, maxWidthFs);
    const drawFs = delta < 0
      ? Math.max(10, baseSingleFs + delta)
      : Math.min(maxWidthFs, baseSingleFs + delta);
    const desiredHeightFs = delta <= 0
      ? drawFs
      : Math.max(drawFs, baseSingleFs + delta * 1.4);
    const scaleY = desiredHeightFs > drawFs
      ? Math.min(2.4, desiredHeightFs / drawFs)
      : 1;
    if (scaleY > 1.03) {
      const boxH = Math.ceil(drawFs * scaleY * 1.12);
      return `<div style="text-align: center; width: 100%; height: ${boxH}px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0;"><span style="display: inline-block; font-size: ${drawFs}px; font-weight: bold; line-height: 1.05; white-space: nowrap; max-width: 100%; transform: scaleY(${scaleY.toFixed(3)}); transform-origin: center center;">${safe}</span></div>`;
    }
    // Ellipsis illa: width pathalana "..." podama adutha line-ku wrap aagum (name full-a print aaganum)
    return `<div style="text-align: center; width: 100%; font-size: ${drawFs}px; font-weight: bold; line-height: 1.2; margin: 2px 0 4px 0; white-space: normal; overflow-wrap: anywhere; word-break: break-word;">${safe}</div>`;
  };

  let headingHtml = '';
  let storeDetailsHtml = '';
  if (hasDynamicBranchFields || resolvedHeader.topLines.length > 0) {
    const headingLines = resolvedHeader.topLines.filter(ln => ln.isTitle);
    const detailLines = resolvedHeader.topLines.filter(ln => !ln.isTitle);
    headingHtml = headingLines.map(ln => renderHeadingLine(ln.text, ln.fontSize)).join('\n');
    storeDetailsHtml = detailLines.map(ln => {
      const fsDelta = ln.fontSize || 0;
      const lineFs = Math.max(10, smallFs + fsDelta);
      const extraWeight = fsDelta >= 4 ? 'font-weight: 600;' : '';
      if (ln.isHeaderNote) {
        return `<div style="font-size: ${lineFs}px; font-style: italic; ${extraWeight} line-height: 1.3; margin: 2px 0;">${escapeHtml(ln.text)}</div>`;
      }
      return `<div style="font-size: ${lineFs}px; ${extraWeight} line-height: 1.3; margin: 1px 0;">${escapeHtml(ln.text)}</div>`;
    }).join('\n    ');
  } else {
    const tagline = layout.header?.tagline || '';
    const address = layout.header?.address || [p.branchProfile?.addressLine1, p.branchProfile?.addressLine2, p.branchProfile?.city].filter(Boolean).join(', ');
    const phoneLabel = layout.header?.phoneLabel || 'Ph';
    const phone = layout.header?.phoneNumbers ? `${phoneLabel}: ${layout.header.phoneNumbers}` : (p.branchProfile?.phone ? `${phoneLabel}: ${p.branchProfile.phone}` : '');
    const gstin = layout.header?.gstin ? `${layout.header.taxLabel || 'GSTIN'}: ${layout.header.gstin}` : (p.branchProfile?.gstin ? `GSTIN: ${p.branchProfile.gstin}` : '');
    headingHtml = storeName ? renderHeadingLine(storeName) : '';
    storeDetailsHtml = `
      ${tagline ? `<div style="font-size: ${smallFs}px; font-style: italic; line-height: 1.35; margin: 2px 0;">${escapeHtml(tagline)}</div>` : ''}
      ${address ? `<div style="font-size: ${smallFs}px; line-height: 1.35; margin: 2px 0;">${escapeHtml(address)}</div>` : ''}
      ${phone ? `<div style="font-size: ${smallFs}px; line-height: 1.35; margin: 1px 0;">${escapeHtml(phone)}</div>` : ''}
      ${gstin ? `<div style="font-size: ${smallFs}px; line-height: 1.35; margin: 1px 0;">${escapeHtml(gstin)}</div>` : ''}
    `;
  }

  let bodyHeaderHtml = '';
  if (isLogoBeside) {
    const leftCellW = logoAlign === 'left' ? logoWPct : (100 - logoWPct);
    const rightCellW = 100 - leftCellW;
    bodyHeaderHtml = `
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: ${logoSpaceAbove * 6}px; margin-bottom: ${logoSpaceBelow * 6}px;">
        <tr>
          ${logoAlign === 'left' ? `
            <td style="width: ${leftCellW}%; text-align: left; vertical-align: middle; padding-right: 6px;">
              ${logoImgTag}
            </td>
            <td style="width: ${rightCellW}%; text-align: center; vertical-align: middle;">
              ${storeDetailsHtml}
            </td>
          ` : `
            <td style="width: ${leftCellW}%; text-align: center; vertical-align: middle; padding-right: 6px;">
              ${storeDetailsHtml}
            </td>
            <td style="width: ${rightCellW}%; text-align: right; vertical-align: middle;">
              ${logoImgTag}
            </td>
          `}
        </tr>
      </table>
    `;
  } else {
    let topLogoPart = '';
    if (isLogoEnabled) {
      topLogoPart = `
        <div style="text-align: ${logoAlign}; margin-top: ${logoSpaceAbove * 6}px; margin-bottom: ${logoSpaceBelow * 6}px;">
          ${logoImgTag}
        </div>
      `;
    }
    bodyHeaderHtml = `
      <div style="text-align: center; width: 100%;">
        ${topLogoPart}
        ${storeDetailsHtml}
      </div>
    `;
  }
  headerHtml = `${headingHtml}${bodyHeaderHtml}`;

  // Meta Fields (Bill No, Date, Cashier, Counter, Customer, Table, etc.)
  // ✅ FIX: Sort by .order so Drag & Drop order in UI reflects 100% on preview & print
  const metaFieldList: BillMetaFieldItem[] = [...((layout.metaFields && layout.metaFields.length > 0)
    ? layout.metaFields
    : DEFAULT_META_FIELDS)].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  let formattedDate = p.dateStr || '';
  if (p.dateStr) {
    try {
      const d = new Date(p.dateStr);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        formattedDate = `${dd}/${mm}/${yyyy} ${timeStr}`;
      }
    } catch { }
  }
  if (!formattedDate) {
    const now = new Date();
    formattedDate = `${now.toLocaleDateString('en-GB')} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }

  const getMetaVal = (id: string): { label: string; value: string } | null => {
    switch (id) {
      case 'billNo': {
        const b = (p.orderNo || (p as any).billNo || (p as any).Bill_No || (p as any).Bill_Id || (p as any).billId || '').toString().replace(/^#\s*/, '');
        return { label: 'Bill No :', value: b };
      }
      case 'dateTime': return { label: 'Date:', value: formattedDate };
      case 'cashier': return { label: 'Cashier:', value: p.cashierName || p.waiterName || 'Admin' };
      case 'counter': {
        const till = resolveCounterDisplayName((p as any).tillName || p.tillCode);
        return { label: 'Counter:', value: till || 'Counter 1' };
      }
      case 'customer': {
        const c = (p.customer || '').trim();
        const isWalkIn = !c || c.toLowerCase() === 'walk-in' || c.toLowerCase() === 'walk-in customer';
        if (isWalkIn && !p.customerPhone) return null;
        return { label: 'Customer:', value: c + (p.customerPhone ? ' (' + p.customerPhone + ')' : '') };
      }
      case 'orderType': return { label: 'Type:', value: p.orderType || 'Dine-In' };
      case 'table': return p.tableName ? { label: 'Table:', value: p.tableName } : null;
      case 'kot': {
        const raw = (p.kotNo || (p as any).kot_no || (p as any).KOT_No || ((p as any).kotId ? String((p as any).kotId) : '')).toString().trim();
        const k = formatKotLast6Digits(raw);
        if (!k) return null;
        return { label: 'KOT No:', value: k };
      }
      case 'captain': return p.waiterName ? { label: 'Captain:', value: p.waiterName } : null;
      case 'token': return (p.tokenNumber && p.tokenNumber > 0) ? { label: 'Token:', value: '#' + p.tokenNumber } : null;
      case 'outstanding': return (p as any).customerOutstanding ? { label: 'Old Bal:', value: '₹ ' + Number((p as any).customerOutstanding).toFixed(2) } : null;
      default: return null;
    }
  };

  const leftItems: Array<{ prefix: string; value: string }> = [];
  const rightItems: Array<{ prefix: string; value: string }> = [];

  metaFieldList.filter(f => f.enabled).forEach(f => {
    const m = getMetaVal(f.id);
    if (m && m.value) {
      const prefix = (f.prefix !== undefined && f.prefix !== '#') ? f.prefix : m.label;
      if (f.slot === 'right') {
        rightItems.push({ prefix, value: m.value });
      } else {
        leftItems.push({ prefix, value: m.value });
      }
    }
  });

  const maxMetaRows = Math.max(leftItems.length, rightItems.length);
  let metaTableRows = '';
  for (let i = 0; i < maxMetaRows; i++) {
    const l = leftItems[i];
    const r = rightItems[i];
    const leftCell = l ? `<span>${l.prefix ? `<span style="color: #444;">${l.prefix} </span>` : ''}${l.value}</span>` : '&nbsp;';
    const rightCell = r ? `<span>${r.prefix ? `<span style="color: #444;">${r.prefix} </span>` : ''}${r.value}</span>` : '&nbsp;';
    metaTableRows += `
      <tr>
        <td style="width: 50%; text-align: left; vertical-align: top; padding: 1.5px 0; word-break: break-word;">${leftCell}</td>
        <td style="width: 50%; text-align: right; vertical-align: top; padding: 1.5px 0; word-break: break-word;">${rightCell}</td>
      </tr>
    `;
  }

  const metaBlockHtml = metaTableRows ? `
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${smallFs}px; line-height: 1.35; margin: 3px 0;">
      <tbody>${metaTableRows}</tbody>
    </table>
  ` : '';

  const slipKind = p.slipKind || (p.isReprint ? 'REPRINT' : 'SALE');

  let extraSlipMetaHtml = '';
  if (slipKind === 'PRE_ORDER_ADVANCE') {
    const custDisp = `${p.customer || 'Walk-in Customer'}${p.customerPhone ? ' (' + p.customerPhone + ')' : ''}`;
    extraSlipMetaHtml = `
      <div style="font-size: ${smallFs}px; line-height: 1.4; margin: 3px 0;">
        <div style="display: flex; justify-content: space-between;">
          <span style="font-weight: bold;">Customer:</span>
          <span style="font-weight: bold;">${escapeHtml(custDisp)}</span>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span>Date: ${escapeHtml(p.bookingDate || formattedDate)}</span>
          <span>Type: ${escapeHtml(p.orderType || 'STORE_PICKUP')}</span>
        </div>
        <div><span>Pre-Order No: <b>${escapeHtml(p.preOrderNo || p.orderNo || '-')}</b></span></div>
        ${p.deliveryDue ? `<div style="display: flex; justify-content: space-between; font-weight: bold; border-top: 1px dashed #000; margin-top: 3px; padding-top: 3px;"><span>Delivery Due:</span><span>${escapeHtml(p.deliveryDue)}</span></div>` : ''}
        ${p.deliveryAddress ? `<div><span>Address: </span><b>${escapeHtml(p.deliveryAddress)}</b></div>` : ''}
        ${p.remarks ? `<div style="font-style: italic;"><span>Remarks: </span>${escapeHtml(p.remarks)}</div>` : ''}
      </div>
    `;
  } else if (slipKind === 'PRE_BILL') {
    extraSlipMetaHtml = `
      <div style="font-size: ${smallFs}px; line-height: 1.4; margin: 3px 0;">
        <div style="display: flex; justify-content: space-between;">
          <span>Order No: <b>${escapeHtml(p.orderNo || '-')}</b></span>
          <span><b>${escapeHtml(p.orderType || 'DELIVERY')}</b></span>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span>${p.kotNo ? `KOT No: <b>${escapeHtml(p.kotNo)}</b>` : 'Date:'}</span>
          <span>${escapeHtml(formattedDate)}</span>
        </div>
        ${p.driverName ? `<div style="display: flex; justify-content: space-between;"><span>Driver: <b>${escapeHtml(p.driverName)}</b></span><span>${escapeHtml(p.driverPhone || '')}</span></div>` : ''}
        <div style="border: 1px solid #000; padding: 4px 6px; margin-top: 4px;">
          <div><b>Customer:</b> ${escapeHtml(p.customer || '-')}</div>
          ${p.customerPhone ? `<div><b>Mobile:</b> ${escapeHtml(p.customerPhone)}</div>` : ''}
          ${p.deliveryAddress ? `<div><b>Address:</b> ${escapeHtml(p.deliveryAddress)}</div>` : ''}
          ${p.remarks ? `<div><b>Note:</b> ${escapeHtml(p.remarks)}</div>` : ''}
        </div>
      </div>
    `;
  }

  const finalMetaHtml = (slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL')
    ? extraSlipMetaHtml
    : metaBlockHtml;

  const docTitlePart = p.documentTitle ? `
    <div style="text-align: center; margin: 4px 0;">
      <div style="font-size: ${Math.round(baseFs * 1.05)}px; font-weight: bold; letter-spacing: 0.5px; text-transform: uppercase;">${escapeHtml(p.documentTitle)}</div>
      ${p.documentSubtitle ? `<div style="font-size: ${smallFs}px; font-weight: bold; margin-top: 2px; border: 1px dashed #000; display: inline-block; padding: 2px 8px;">${escapeHtml(p.documentSubtitle)}</div>` : ''}
    </div>
    ${DIV}
  ` : (p.documentSubtitle ? `<div style="text-align: center; font-size: ${smallFs}px; font-weight: bold; margin: 3px 0;">${escapeHtml(p.documentSubtitle)}</div>` : '');

  const testMsgPart = p.testMessage ? `
    <div style="margin: 6px 0; padding: 6px; border: 1.5px dashed #000; text-align: center; font-size: ${smallFs}px; font-weight: bold;">
      ${escapeHtml(p.testMessage)}
    </div>
  ` : '';

  const reprintPart = (p.isReprint || slipKind === 'REPRINT') ? `<div style="text-align: center; font-size: ${baseFs}px; font-weight: bold; margin: 4px 0; letter-spacing: 2px;"></div>` : '';

  // Active Cart Items
  const activeCart = (p.cart || []).filter((item: any) => {
    const st = (item.Item_Status || item.Status || item.status || '').toString().trim().toUpperCase();
    const act = (item.Is_Active || item.is_active || 'A').toString().trim().toUpperCase();
    return st !== 'CANCELLED' && st !== 'CANCEL' && act !== 'D';
  });

  const totalItems = activeCart.length;
  const totalQty = activeCart.reduce((sum, it) => sum + (it.qty || 0), 0);

  // Columns & Options (PRE_ORDER_ADVANCE / PRE_BILL use clean 4-column table matching native output)
  const rawCols = normalizeItemColumns(layout.items?.columns).filter(c => c.enabled);
  const cols = (slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL')
    ? [
      { id: 'item', label: 'Item', name: 'Item', enabled: true, order: 0 },
      { id: 'qty', label: 'Qty', name: 'Qty', enabled: true, order: 1 },
      { id: 'rate', label: 'Rate', name: 'Rate', enabled: true, order: 2 },
      { id: 'amount', label: 'Amount', name: 'Amount', enabled: true, order: 3 }
    ]
    : rawCols;
  cols.sort((a, b) => a.order - b.order);

  const rowSize = layout.items?.rowSize || 'normal';
  const rowSpacing = layout.items?.spaceBetweenItems || 'compact';
  const longNameMode = layout.items?.longItemNames || 'shorten';

  // ✅ FIX: Row height / padding scaling based on layout.items.rowSize
  let basePadY = 2.5;
  if (rowSize === 'small') basePadY = 1.0;
  else if (rowSize === 'large') basePadY = 4.5;
  else if (rowSize === 'extralarge') basePadY = 7.0;

  // ✅ FIX: Inter-item spacing based on layout.items.spaceBetweenItems
  let extraPadY = 0;
  let itemBorderBottom = '';
  if (rowSpacing === 'small') {
    extraPadY = 1.0;
    itemBorderBottom = 'border-bottom: 0.5px dashed #cccccc;';
  } else if (rowSpacing === 'medium') {
    extraPadY = 2.5;
    itemBorderBottom = 'border-bottom: 1px dashed #999999;';
  } else if (rowSpacing === 'large') {
    extraPadY = 4.0;
    itemBorderBottom = 'border-bottom: 1px solid #666666;';
  }

  const finalCellPadY = `${basePadY + extraPadY}px`;

  // Only stack item & numbers onto separate lines when user explicitly chooses "Wrap below"
  const isTwoLine = longNameMode === 'wrap_below';
  const boldHeaders = layout.items?.boldHeaders ?? true;

  const getColStyle = (colId: string): string => {
    const items = layout.items;
    if (!items) return '';
    let f = 'default';
    switch (colId) {
      case 'rate': f = items.rateFont || 'default'; break;
      case 'mrp': f = items.mrpFont || 'default'; break;
      case 'discount': f = items.discountFont || 'default'; break;
      case 'tax': f = items.taxFont || 'default'; break;
      case 'amount': f = items.amountFont || 'default'; break;
    }
    if (f === 'bold') return 'font-weight: bold;';
    if (f === 'big') return `font-size: ${Math.round(baseFs * 1.15)}px; font-weight: 500;`;
    if (f === 'big_bold') return `font-size: ${Math.round(baseFs * 1.15)}px; font-weight: bold;`;
    return 'font-weight: normal;';
  };

  // Extract cell values cleanly including S.No (sno)
  const lineDec = resolveLineDecimals(layout.items);
  const getCellValue = (colId: string, item: any, itemIdx: number): string => {
    const qtyTxt = formatPrintLineNumber(item.qty, 'qty', lineDec.qty);
    switch (colId) {
      case 'sno': return String(itemIdx + 1);
      case 'item': return item.Product_Name + (item.Variant_Name ? ` (${item.Variant_Name})` : '');
      case 'qty': return layout.items?.showUnitWithQty ? `${qtyTxt} ${(item as any).unit || item.UOM_Name || 'pcs'}` : qtyTxt;
      case 'mrp': return (item.MRP_Price || (item as any).mrp || item.Selling_Price).toFixed(2);
      case 'rate': return formatPrintLineNumber(item.Selling_Price, 'money', lineDec.rate);
      case 'hsn': return (item as any).HSN_Code || '-';
      case 'unit': return (item as any).unit || item.UOM_Name || '-';
      case 'discount': return (item as any).discountAmount > 0 ? (item as any).discountAmount.toFixed(2) : '-';
      case 'tax': return (item as any).GST_Percentage ? `${(item as any).GST_Percentage}%` : '-';
      case 'amount': return formatPrintLineNumber(item.Selling_Price * item.qty, 'money', lineDec.amount);
      default: return '';
    }
  };

  // Long item name handling: ONLY item column wraps or truncates; numeric columns stay nowrap
  const formatItemNameHtml = (name: string): string => {
    const safeName = escapeHtml(name);
    if (longNameMode === 'shorten') {
      return `<div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;" title="${safeName}">${safeName}</div>`;
    }
    return `<div style="white-space: normal; word-break: break-word; overflow-wrap: anywhere;">${safeName}</div>`;
  };

  // Paper-aware dynamic column width table summing to 100% (58mm/2-inch, 80mm-42, 80mm-48, 112mm)
  const colWidthMap = (() => {
    const showUnit = !!layout.items?.showUnitWithQty;
    const basePct: Record<string, number> = is58
      ? { sno: 12, qty: showUnit ? 15 : 12, unit: 10, mrp: 20, rate: 20, discount: 15, tax: 12, hsn: 15, amount: 23 }
      : { sno: is112 ? 9 : (is42 ? 13 : 11.5), qty: showUnit ? 14 : (is42 ? 10 : 9), unit: 9, mrp: is42 ? 15 : 14, rate: is42 ? 15 : 14, discount: 13, tax: 11, hsn: 12, amount: is42 ? 18 : 17 };

    const nonItemCols = cols.filter(c => c.id !== 'item');
    const hasItem = cols.some(c => c.id === 'item');
    const rawOtherSum = nonItemCols.reduce((sum, c) => sum + (basePct[c.id] || 14), 0);
    const maxOtherBudget = hasItem ? 72 : 100;
    const scale = rawOtherSum > 0 && rawOtherSum > maxOtherBudget ? maxOtherBudget / rawOtherSum : (hasItem ? 1 : (rawOtherSum > 0 ? 100 / rawOtherSum : 1));

    const map: Record<string, number> = {};
    let usedOther = 0;
    nonItemCols.forEach(c => {
      const w = Math.round(((basePct[c.id] || 14) * scale) * 10) / 10;
      map[c.id] = w;
      usedOther += w;
    });
    if (hasItem) {
      map['item'] = Math.max(24, Math.round((100 - usedOther) * 10) / 10);
    }
    return map;
  })();

  const getColWidthStyle = (colId: string): string => {
    const w = colWidthMap[colId];
    return w ? `width: ${w}%;` : '';
  };

  const cellPadX = is58 ? '1px' : '2px';

  let itemsTableHtml = '';
  if (isTwoLine) {
    const hasSnoCol = cols.some(c => c.id === 'sno');
    const numCols = cols.filter(c => c.id !== 'item' && c.id !== 'sno');
    const totalColsCount = 1 + numCols.length;
    let twoLineRows = '';
    activeCart.forEach((item, itemIdx) => {
      const baseItemName = item.Product_Name + (item.Variant_Name ? ` (${item.Variant_Name})` : '');
      const itemName = hasSnoCol ? `${itemIdx + 1}. ${baseItemName}` : baseItemName;
      let numTds = '';
      numCols.forEach(col => {
        const val = escapeHtml(getCellValue(col.id, item, itemIdx));
        numTds += `<td style="text-align: right; white-space: nowrap; padding: ${finalCellPadY} ${cellPadX}; ${getColWidthStyle(col.id)} ${getColStyle(col.id)}">${val}</td>`;
      });

      twoLineRows += `
        <tr>
          <td colspan="${totalColsCount}" style="text-align: left; font-weight: bold; padding: ${finalCellPadY} 0 1px 0;">${formatItemNameHtml(itemName)}</td>
        </tr>
        <tr style="${itemBorderBottom}">
          <td style="padding: ${finalCellPadY} ${cellPadX}; ${getColWidthStyle('item')}"></td>
          ${numTds}
        </tr>
      `;
    });

    let twoLineHdrTds = '';
    numCols.forEach(col => {
      twoLineHdrTds += `<th style="text-align: right; white-space: nowrap; padding: 3px ${cellPadX}; ${getColWidthStyle(col.id)} ${boldHeaders ? 'font-weight: bold;' : 'font-weight: normal;'}">${escapeHtml(col.label || col.name)}</th>`;
    });

    itemsTableHtml = `
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${baseFs}px; line-height: 1.3; margin: 2px 0 0 0;">
        <thead>
          <tr style="border-bottom: 1.5px dashed #000000;">
            <th style="text-align: left; padding: 3px ${cellPadX}; ${getColWidthStyle('item')} ${boldHeaders ? 'font-weight: bold;' : 'font-weight: normal;'}">${hasSnoCol ? 'SNo / Item' : 'Item'}</th>
            ${twoLineHdrTds}
          </tr>
        </thead>
        <tbody>${twoLineRows}</tbody>
      </table>
    `;
  } else {
    let thsHtml = '';
    cols.forEach(col => {
      const isItem = col.id === 'item';
      const isSno = col.id === 'sno';
      const isCenter = col.id === 'qty' || col.id === 'unit';
      const align = (isItem || isSno) ? 'left' : isCenter ? 'center' : 'right';
      const wStyle = getColWidthStyle(col.id);
      const wrapRule = isItem ? '' : 'white-space: nowrap;';
      const padRule = isSno ? `padding: 3px ${is58 ? '4px' : '6px'} 3px ${cellPadX};` : `padding: 3px ${cellPadX};`;
      const colLabel = (is58 && isSno) ? 'SNo' : (col.label || col.name);
      thsHtml += `<th style="text-align: ${align}; ${wrapRule} ${padRule} ${wStyle} ${boldHeaders ? 'font-weight: bold;' : 'font-weight: normal;'}">${escapeHtml(colLabel)}</th>`;
    });

    let trsHtml = '';
    activeCart.forEach((item, itemIdx) => {
      let tdsHtml = '';
      cols.forEach(col => {
        const isItem = col.id === 'item';
        const isSno = col.id === 'sno';
        const isCenter = col.id === 'qty' || col.id === 'unit';
        const align = (isItem || isSno) ? 'left' : isCenter ? 'center' : 'right';
        const val = getCellValue(col.id, item, itemIdx);
        const cellContent = isItem ? formatItemNameHtml(val) : escapeHtml(val);
        const wrapRule = isItem ? '' : 'white-space: nowrap;';
        const padRule = isSno ? `padding: ${finalCellPadY} ${is58 ? '4px' : '6px'} ${finalCellPadY} ${cellPadX};` : `padding: ${finalCellPadY} ${cellPadX};`;
        tdsHtml += `<td style="text-align: ${align}; ${wrapRule} ${padRule} vertical-align: top; ${getColWidthStyle(col.id)} ${getColStyle(col.id)}">${cellContent}</td>`;
      });
      trsHtml += `<tr style="${itemBorderBottom}">${tdsHtml}</tr>`;
    });

    itemsTableHtml = `
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${baseFs}px; line-height: 1.3; margin: 2px 0 0 0;">
        <thead><tr style="border-bottom: 1.5px dashed #000000;">${thsHtml}</tr></thead>
        <tbody>${trsHtml}</tbody>
      </table>
    `;
  }

  // Totals & Summary Table — ✅ FIX: 100% WYSIWYG matching Live Preview (Image 1)
  const discountRowHtml = (layout.totals?.showItemDiscount && p.discountAmount && p.discountAmount > 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">Discount:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${p.discountAmount.toFixed(2)}</td>
    </tr>
  ` : '';

  const serviceChargeHtml = (p.receiptServiceCharge > 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">Service Charge:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${p.receiptServiceCharge.toFixed(2)}</td>
    </tr>
  ` : '';

  const deliveryChargeHtml = (p.deliveryCharge && p.deliveryCharge > 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">Delivery Charge:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${Number(p.deliveryCharge).toFixed(2)}</td>
    </tr>
  ` : '';

  const additionalChargeHtml = (p.additionalCharge && p.additionalCharge > 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">Additional Charge:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${Number(p.additionalCharge).toFixed(2)}</td>
    </tr>
  ` : '';

  const explicitGstRowHtml = ((slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL') && p.gstAmount > 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">GST Tax:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${p.gstAmount.toFixed(2)}</td>
    </tr>
  ` : '';

  const roundOffVal = (p as any).roundOffAmount || 0;
  const roundOffHtml = (layout.totals?.showRoundOff && roundOffVal !== 0) ? `
    <tr>
      <td style="width: 50%; text-align: left; padding: 1.5px 0;">Round Off:</td>
      <td style="width: 50%; text-align: right; padding: 1.5px 0;">${roundOffVal.toFixed(2)}</td>
    </tr>
  ` : '';

  const grandTotalLabel = p.totalLabel || (
    slipKind === 'PRE_ORDER_ADVANCE' ? 'TOTAL ORDER AMOUNT:' :
      slipKind === 'PRE_BILL' ? 'COLLECT AMOUNT:' :
        'NET TOTAL:'
  );

  const advanceBalanceHtml = (p.advancePaid !== undefined || p.balanceDue !== undefined) ? `
    ${DIV_TIGHT}
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${baseFs}px; font-weight: bold; line-height: 1.05; margin: 0;">
      <tbody>
        ${p.advancePaid !== undefined ? `
        <tr>
          <td style="width: 55%; text-align: left; padding: 0;">ADVANCE PAID:</td>
          <td style="width: 45%; text-align: right; padding: 0;">Rs. ${Number(p.advancePaid || 0).toFixed(2)}</td>
        </tr>` : ''}
        ${p.balanceDue !== undefined ? `
        <tr style="font-size: ${totalFs}px; line-height: 1.05;">
          <td style="width: 55%; text-align: left; padding: 0;">BALANCE DUE:</td>
          <td style="width: 45%; text-align: right; padding: 0;">Rs. ${Number(p.balanceDue || 0).toFixed(2)}</td>
        </tr>` : ''}
      </tbody>
    </table>
  ` : '';

  const subTotalFs = Math.round(baseFs * 1.25);
  const netTotalFs = Math.round(totalFs * 1.35);
  const summaryMetaFs = Math.round(baseFs * 1.2);

  const totalsTableHtml = `
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${baseFs}px; line-height: 1.05; margin: 0;">
      <tbody>
        ${discountRowHtml}
        <tr style="font-size: ${subTotalFs}px; font-weight: 700; line-height: 1.02;">
          <td style="width: 50%; text-align: left; padding: 0; line-height: 1.02;">${(slipKind === 'PRE_ORDER_ADVANCE' || slipKind === 'PRE_BILL') ? 'Subtotal:' : 'TOTAL:'}</td>
          <td style="width: 50%; text-align: right; padding: 0; line-height: 1.02;">Rs. ${p.subTotal.toFixed(2)}</td>
        </tr>
        ${serviceChargeHtml}
        ${deliveryChargeHtml}
        ${additionalChargeHtml}
        ${explicitGstRowHtml}
        ${roundOffHtml}
      </tbody>
    </table>
    ${DIV_TIGHT}
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${netTotalFs}px; font-weight: 800; line-height: 1.02; margin: 0;">
      <tbody>
        <tr>
          <td style="width: 55%; text-align: left; padding: 0; line-height: 1.02;">${escapeHtml(grandTotalLabel)}</td>
          <td style="width: 45%; text-align: right; padding: 0; line-height: 1.02;">Rs. ${p.receiptGrandTotal.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
    ${advanceBalanceHtml}
  `;

  // Total Items & Total Qty (larger readable font + compact vertical spacing)
  const totalSummaryLineHtml = (layout.totals?.showTotalItems || layout.totals?.showTotalQty) ? `
    ${DIV_TIGHT}
    <div style="display: flex; justify-content: space-between; align-items: baseline; width: 100%; font-size: ${summaryMetaFs}px; font-weight: 700; line-height: 1.02; margin: 0; padding: 0; white-space: nowrap;">
      <span>${layout.totals?.showTotalItems ? `Total Items: ${totalItems}` : '&nbsp;'}</span>
      <span>${layout.totals?.showTotalQty ? `Total Qty: ${(() => { const _q = Math.round(Number(totalQty || 0) * 1000) / 1000; return Number.isInteger(_q) ? String(_q) : _q.toFixed(3); })()}` : '&nbsp;'}</span>
    </div>
  ` : '';

  // Savings Badge (You Saved Rs. XX) — exactly matching Live Preview
  const mrpTotal = activeCart.reduce((a, it) => a + (Number(it.qty || 1) * Number(it.MRP_Price || (it as any).mrp || it.Selling_Price || 0)), 0);
  const savingsVal = Math.max(0, mrpTotal - p.receiptGrandTotal);
  const savingsBadgeHtml = (layout.totals?.showSavingsBadge && savingsVal > 0) ? `
    ${DIV}
    <div style="text-align: center; font-size: ${smallFs}px; font-weight: bold; margin: 3px 0;">
      You Saved Rs. ${savingsVal.toFixed(2)}
    </div>
  ` : '';

  // Centered Amount in Words
  const _grandTotalForWords = Number(p.receiptGrandTotal) || 0;
  const wordsHtml = (layout.totals?.showAmountInWords && _grandTotalForWords > 0) ? `
    <div style="text-align: center; font-size: ${Math.round(baseFs * 0.85)}px; font-style: italic; margin: 3px 0; word-break: break-word;">
      ${numberToIndianWords(_grandTotalForWords)}
    </div>
  ` : '';

  // Payment Breakdown — skipped when hidePayment=true (Pre-Bill / unpaid advance)
  const paymentBreakdownHtml = (!p.hidePayment && layout.totals?.showPaymentBreakdown) ? `
    ${DIV}
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${smallFs}px; margin: 2px 0;">
      <tr>
        <td style="width: 50%; text-align: left; padding: 1.5px 0;">Payment: ${p.paymentMode || 'CASH'}</td>
        <td style="width: 50%; text-align: right; padding: 1.5px 0;">Status: PAID</td>
      </tr>
      <tr>
        <td style="width: 50%; text-align: left; padding: 1.5px 0;">Tendered:</td>
        <td style="width: 50%; text-align: right; padding: 1.5px 0;">${p.receiptCashPaid.toFixed(2)}</td>
      </tr>
      <tr>
        <td style="width: 50%; text-align: left; padding: 1.5px 0;">Change:</td>
        <td style="width: 50%; text-align: right; padding: 1.5px 0;">${p.receiptChangeDue.toFixed(2)}</td>
      </tr>
    </table>
  ` : '';

  // Old Balance & Total Due — exactly matching Live Preview
  const oldBalanceVal = (p as any).customerOutstanding || 0;
  const oldBalanceHtml = (layout.totals?.showOldBalance || layout.totals?.showTotalDue) ? `
    ${DIV}
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${smallFs}px; margin: 2px 0;">
      ${layout.totals?.showOldBalance ? `
        <tr>
          <td style="width: 50%; text-align: left; padding: 1.5px 0;">Old Balance:</td>
          <td style="width: 50%; text-align: right; padding: 1.5px 0;">${Number(oldBalanceVal).toFixed(2)}</td>
        </tr>
      ` : ''}
      ${layout.totals?.showTotalDue ? `
        <tr style="font-weight: bold;">
          <td style="width: 50%; text-align: left; padding: 1.5px 0;">Total Due:</td>
          <td style="width: 50%; text-align: right; padding: 1.5px 0;">Rs. ${(p.receiptGrandTotal + (layout.totals?.showOldBalance ? Number(oldBalanceVal) : 0)).toFixed(2)}</td>
        </tr>
      ` : ''}
    </table>
  ` : '';

  // Tax Breakdown (SGST / CGST) — ✅ FIX: Respect showTaxBreakdown toggle
  let taxBreakdownHtml = '';
  if (p.gstAmount > 0 && layout.totals?.showTaxBreakdown !== false) {
    const taxGroups: { [rate: number]: { taxable: number; taxAmt: number } } = {};
    activeCart.forEach((item) => {
      const isTaxable = (item as any).Is_Taxable !== 'N' && (item as any).is_taxable !== 'N';
      if (isTaxable) {
        let rate = (item as any).GST_Percentage || (item as any).Gst_Name || 0;
        const match = String(rate).match(/\d+(\.\d+)?/);
        rate = match ? parseFloat(match[0]) : 0;
        if (!taxGroups[rate]) taxGroups[rate] = { taxable: 0, taxAmt: 0 };
        const lineTotal = item.Selling_Price * item.qty;
        taxGroups[rate].taxable += lineTotal;
        taxGroups[rate].taxAmt += lineTotal * (rate / 100);
      }
    });

    const rates = Object.keys(taxGroups).map(r => parseFloat(r)).filter(r => r > 0);
    if (rates.length > 0) {
      let taxRows = '';
      rates.forEach(r => {
        const halfRate = (r / 2).toFixed(1);
        const halfTax = (taxGroups[r].taxAmt / 2).toFixed(2);
        taxRows += `
          <tr>
            <td style="text-align: left; padding: 2px 0;">CGST @ ${halfRate}%</td>
            <td style="text-align: right; padding: 2px 0;">₹ ${halfTax}</td>
          </tr>
          <tr>
            <td style="text-align: left; padding: 2px 0;">SGST @ ${halfRate}%</td>
            <td style="text-align: right; padding: 2px 0;">₹ ${halfTax}</td>
          </tr>
        `;
      });
      taxBreakdownHtml = `
        ${DIV}
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${smallFs}px; margin: 3px 0;">
          <tbody>${taxRows}</tbody>
        </table>
      `;
    }
  }

  // UPI QR Code in Footer — ✅ FIX: Render vector SVG QR Code
  let upiQrHtml = '';
  if (layout.footer?.showUpiQr) {
    const upiId = (layout.footer.upiId || '').trim();
    const payee = (layout.footer.upiPayeeName || storeName || '').trim();
    const amt = Number(p.receiptGrandTotal || 0).toFixed(2);
    const upiPayload = upiId
      ? `upi://pay?pa=${upiId}&pn=${encodeURIComponent(payee)}&am=${amt}&cu=INR&tn=${encodeURIComponent('Bill ' + (p.orderNo || ''))}`
      : `upi://pay?pa=merchant@upi&pn=${encodeURIComponent(payee)}&am=${amt}&cu=INR`;

    const qrSvg = generateQrSvg(upiPayload, is58 ? 120 : 150);
    if (qrSvg) {
      upiQrHtml = `
        <div style="text-align: center; margin: 8px auto 4px auto; padding: 4px 0;">
          <div style="font-size: ${smallFs}px; font-weight: bold; margin-bottom: 4px; letter-spacing: 0.5px;">SCAN TO PAY VIA UPI</div>
          ${qrSvg}
          ${upiId ? `<div style="font-size: ${Math.round(smallFs * 0.9)}px; color: #222; margin-top: 3px; font-weight: 500;">UPI ID: ${upiId}</div>` : ''}
        </div>
      `;
    }
  }

  // Footer & Notes (Cleanly centered) — ✅ FIX: Respect show/hide toggles
  const termsHtml = (layout.footer?.showTerms !== false && layout.footer?.termsAndConditions)
    ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 4px 0;">${layout.footer.termsAndConditions}</div>` : '';
  const customFooterHtml = (layout.footer?.showCustomFooter !== false && layout.footer?.customFooterText)
    ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 4px 0;">${layout.footer.customFooterText}</div>` : '';
  const thankYouHtml = (layout.footer?.showThankYou !== false && layout.footer?.thankYouMessage)
    ? `<div style="text-align: center; font-size: ${smallFs}px; font-weight: bold; line-height: 1.35; margin: 4px 0;">${layout.footer.thankYouMessage}</div>` : '';
  const poweredByHtml = (layout.footer?.showPoweredBy)
    ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 4px 0;">${layout.footer.poweredByText || 'Powered by SmartPOS'}</div>` : '';

  // App Settings / Branch Master Header / Footer (avoid double-printing header if rendered in topLines)
  const branchHeaderLines = hasDynamicBranchFields ? [] : getBranchHeaderLines(p);
  const branchFooterLines = hasDynamicBranchFields ? resolvedHeader.footerLines : getBranchFooterLines(p);
  const branchHeaderHtml = branchHeaderLines.length
    ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 2px 0;">${branchHeaderLines.map(l => escapeHtml(l)).join('<br/>')}</div>`
    : '';
  const docTypeFs = Math.max(10, baseFs + (resolvedHeader.docTypeFontSize || 0));
  const docTypeHtml = resolvedHeader.docTypeLines.length
    ? `${DIV}<div style="text-align: center; width: 100%; font-size: ${docTypeFs}px; font-weight: 800; letter-spacing: 0.5px; line-height: 1.3; margin: 4px 0;">${resolvedHeader.docTypeLines.map(t => escapeHtml(t)).join('<br/>')}</div>`
    : '';
  const branchFooterHtml = hasDynamicBranchFields
    ? (resolvedHeader.footerItems.length
        ? `<div style="text-align: center; line-height: 1.35; margin: 4px 0;">${resolvedHeader.footerItems.map(it => `<div style="font-size: ${Math.max(10, smallFs + (it.fontSize || 0))}px;">${escapeHtml(it.text)}</div>`).join('')}</div>`
        : '')
    : (branchFooterLines.length
        ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 4px 0;">${branchFooterLines.map(l => escapeHtml(l)).join('<br/>')}</div>`
        : '');
  const customFooterLinesHtml = (p.customFooterLines && p.customFooterLines.length)
    ? `<div style="text-align: center; font-size: ${smallFs}px; line-height: 1.35; margin: 4px 0;">${p.customFooterLines.map(l => escapeHtml(l)).join('<br/>')}</div>`
    : '';

  const starBorderTop = layout.stylePreset === 'Star Border' ? `${DIV}` : '';
  const starBorderBottom = layout.stylePreset === 'Star Border' ? `${DIV}` : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt - ${p.orderNo || ''}</title>
  <style>
    @page { size: ${paperWidthMm} auto; margin: 0; }
    .thermal-preview-paper {
      box-sizing: border-box;
      width: ${paperCssWidth};
      max-width: 100%;
      margin: 0 auto;
      padding: 0 10px;
      background: #ffffff;
      color: #000000;
      font-family: ${fontFamilyCss};
      font-size: ${isFontB ? Math.round(baseFs * 0.92) : baseFs}px;
      font-weight: ${fw};
      letter-spacing: ${isFontB ? '-0.5px' : 'normal'};
      line-height: ${isFontB ? '1.25' : '1.35'};
      font-variant-numeric: tabular-nums;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .thermal-preview-paper * {
      box-sizing: border-box;
    }
    .thermal-preview-paper table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-family: inherit;
      font-size: inherit;
    }
    .thermal-preview-paper img {
      -ms-interpolation-mode: bicubic;
      image-rendering: auto;
    }
    .thermal-preview-paper .tp-divider {
      display: block;
      width: 100%;
      overflow: hidden;
      white-space: nowrap;
      line-height: 1.1;
      margin: 3px 0;
      font-family: inherit;
    }
  </style>
</head>
<body>
  <div class="thermal-preview-paper" style="width: ${paperCssWidth}; margin: 0 auto; padding: 0 10px; background: #ffffff; color: #000000; font-family: ${fontFamilyCss}; font-size: ${isFontB ? Math.round(baseFs * 0.92) : baseFs}px; font-weight: ${fw}; letter-spacing: ${isFontB ? '-0.5px' : 'normal'}; line-height: ${isFontB ? '1.25' : '1.35'}; box-sizing: border-box;">
    ${starBorderTop}
    ${headerHtml}
    ${branchHeaderHtml}
    ${docTypeHtml}
    ${DIV}
    ${docTitlePart}
    ${finalMetaHtml}
    ${testMsgPart}
    ${reprintPart}
    ${DIV}
    ${itemsTableHtml}
    ${DIV_TIGHT}
    ${totalsTableHtml}
    ${totalSummaryLineHtml}
    ${savingsBadgeHtml}
    ${wordsHtml}
    ${taxBreakdownHtml}
    ${paymentBreakdownHtml}
    ${oldBalanceHtml}
    ${upiQrHtml ? `${DIV}${upiQrHtml}` : ''}
    ${DIV_TIGHT}
    ${branchFooterHtml}
    ${customFooterLinesHtml}
    ${thankYouHtml}
    ${termsHtml}
    ${customFooterHtml}
    ${poweredByHtml}
    ${starBorderBottom}
    <div style="height: 60px; line-height: 60px; font-size: 1px;">&nbsp;</div>
  </div>
</body>
</html>`;
}

/**
 * Single-Source-of-Truth Receipt Builder
 * Formats receipt parameters using the unified thermal designer layout engine.
 * Never falls back to legacy typewriter templates; always guarantees WYSIWYG match with Print Studio.
 */
export function buildReceiptHtml(p: PrintReceiptParams, settings?: ReceiptTemplate, layoutConfig?: ReceiptLayoutConfig): string {
  let activeLayout: ReceiptLayoutConfig | undefined = layoutConfig || (settings as any)?.layoutConfig || (p as any)?.layoutConfig;

  // If activeLayout is missing or partial, attempt to resolve from localStorage
  if (!activeLayout || !activeLayout.items || !activeLayout.items.columns) {
    if (typeof localStorage !== 'undefined') {
      const bCode = (p as any)?.branchCode || (settings as any)?.Branch_Code || 'B00001';
      const cached = localStorage.getItem('Active_Receipt_Layout_' + bCode) || localStorage.getItem('Active_Receipt_Layout');
      if (cached) {
        try { activeLayout = JSON.parse(cached); } catch { }
      }
    }
  }

  // Pure default fallback if still not populated
  if (!activeLayout || !activeLayout.items || !activeLayout.items.columns) {
    activeLayout = JSON.parse(JSON.stringify(DEFAULT_RECEIPT_LAYOUT));
  }

  // Counter Printer_Width / Paper_Width strictly overrides Template default paperSize
  const counterPaperSize = extractCounterPaperSize(settings) || extractCounterPaperSize(p as any);
  const effectiveLayout: ReceiptLayoutConfig = counterPaperSize
    ? { ...activeLayout!, paperSize: counterPaperSize }
    : activeLayout!;

  return buildThermalDesignerReceiptHtml(p, effectiveLayout);
}

/**
 * Builds an 80mm thermal receipt HTML for X-Report (Mid-shift reading) or Z-Report (Day-end closure).
 */
export function buildShiftReportHtml(p: ShiftReportPrintParams): string {
  const isZReport = p.reportType === 'Z-REPORT';
  const title = isZReport ? '*** Z-REPORT (SHIFT CLOSE) ***' : '*** X-REPORT (MID-SHIFT) ***';
  const sep = '<div style="border-top: 1px dashed #000; margin: 8px 0;"></div>';
  const doubleSep = '<div style="border-top: 2px solid #000; margin: 8px 0;"></div>';

  const fmt = (num: number) => `₹${(num || 0).toFixed(2)}`;

  let varianceHtml = '';
  if (isZReport && p.actualCash !== undefined && p.varianceAmount !== undefined) {
    const varClass = p.varianceAmount < 0 ? 'Shortage' : (p.varianceAmount > 0 ? 'Excess' : 'Exact');
    varianceHtml = `
      <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 16px; margin-top: 4px;">
        <span>Actual Counted:</span>
        <span>${fmt(p.actualCash)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 16px; margin-top: 4px;">
        <span>Variance (${varClass}):</span>
        <span style="font-size: 17px;">${p.varianceAmount >= 0 ? '+' : ''}${fmt(p.varianceAmount)}</span>
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${p.reportType} - Shift #${p.shiftNo}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm 2mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Nirmala UI', 'Latha', 'Noto Sans Tamil', 'JetBrains Mono', ui-monospace, 'Cascadia Mono', Consolas, 'Courier New', monospace; }
    body { width: 100%; max-width: 280px; margin: 0 auto; font-size: 13px; color: #000; line-height: 1.35; padding: 6px; }
    .text-center { text-align: center; }
    .text-end { text-align: right; }
    .row-flex { display: flex; justify-content: space-between; margin: 2px 0; }
    .bold { font-weight: bold; }
  </style>
</head>
<body>
  <div class="text-center bold" style="font-size: 16px;">${p.branchName || 'SMART POS'}</div>
  <div class="text-center" style="font-size: 12px;">Branch: ${p.branchCode}</div>
  <div class="text-center bold" style="font-size: 14px; margin-top: 6px; letter-spacing: 1px;">${title}</div>
  
  ${sep}

  <div class="row-flex"><span>Counter / Till:</span><span class="bold">${(p as any).tillName || p.tillCode || 'Counter 1'}</span></div>
  <div class="row-flex"><span>Shift Number:</span><span class="bold">#${p.shiftNo}</span></div>
  <div class="row-flex"><span>Cashier / Staff:</span><span class="bold">${p.cashierName}</span></div>
  <div class="row-flex"><span>Shift Start:</span><span>${p.openingTime || '-'}</span></div>
  ${isZReport && p.closingTime ? `<div class="row-flex"><span>Shift End:</span><span>${p.closingTime}</span></div>` : ''}
  <div class="row-flex"><span>Print Time:</span><span>${p.readingTime || new Date().toLocaleString()}</span></div>

  ${doubleSep}
  <div class="bold text-center" style="letter-spacing: 0.5px;">── SALES SUMMARY ──</div>
  <div class="row-flex"><span>Total Bills Settled:</span><span class="bold">${p.billCount || 0}</span></div>
  <div class="row-flex"><span>Cancelled Orders:</span><span>${p.cancelledCount || 0}</span></div>
  
  <div style="margin-top: 4px;"></div>
  ${Array.isArray(p.tenderBreakdown) && p.tenderBreakdown.length > 0
      ? p.tenderBreakdown
        .filter(tb => String(tb.Tender_Name || '').trim().toUpperCase() !== 'SPLIT')
        .map(tb => `<div class="row-flex"><span>${tb.Tender_Name} Sales:</span><span class="bold">${fmt(tb.Total_Amount)}</span></div>`)
        .join('')
      : `<div class="row-flex"><span>Cash Sales:</span><span class="bold">${fmt(p.cashSales)}</span></div>
       <div class="row-flex"><span>UPI / Online Sales:</span><span class="bold">${fmt(p.upiSales)}</span></div>
       <div class="row-flex"><span>Card Sales:</span><span>${fmt(p.cardSales)}</span></div>`
    }
  
  ${sep}
  <div class="row-flex bold" style="font-size: 15px;">
    <span>TOTAL NET SALES:</span>
    <span>${fmt(p.totalNetSales)}</span>
  </div>
  ${sep}

  <div class="bold text-center" style="letter-spacing: 0.5px;">── CASH RECONCILIATION ──</div>
  <div class="row-flex"><span>(+) Opening Float:</span><span>${fmt(p.openingBalance)}</span></div>
  <div class="row-flex"><span>(+) Cash Sales:</span><span>${fmt(p.cashSales)}</span></div>
  <div class="row-flex"><span>(+) Cash In (Petty Float):</span><span>${fmt(p.totalCashIn)}</span></div>
  <div class="row-flex"><span>(-) Cash Out (Drop/Expense):</span><span>${fmt(p.totalCashOut)}</span></div>

  ${doubleSep}
  <div class="row-flex bold" style="font-size: 15px;">
    <span>EXPECTED CASH IN TILL:</span>
    <span>${fmt(p.expectedCash)}</span>
  </div>
  ${varianceHtml}

  ${p.closingRemarks ? `
    <div style="margin-top: 6px; font-size: 11px; font-style: italic;">
      Remarks: ${p.closingRemarks}
    </div>
  ` : ''}

  ${doubleSep}
  <div style="margin-top: 25px; display: flex; justify-content: space-between; font-size: 11px;">
    <div style="border-top: 1px solid #000; width: 45%; text-align: center; padding-top: 4px;">Cashier Sign</div>
    <div style="border-top: 1px solid #000; width: 45%; text-align: center; padding-top: 4px;">Manager Sign</div>
  </div>

  <div class="text-center" style="margin-top: 16px; font-size: 11px; letter-spacing: 0.5px;">
    *** END OF ${p.reportType} ***
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() { window.focus(); window.print(); setTimeout(function() { window.close(); }, 1500); }, 250);
    };
  </script>
</body>
</html>`;
}

//  <div class="invoice-info-grid">
//             <div class="info-row">
//               <span class="info-label">Invoice No:</span>
//               <span class="info-value font-mono">${billNoToPrint}</span>
//             </div>
//             <div class="info-row">
//               <span class="info-label">Date &amp; Time:</span>
//               <span class="info-value font-mono">${datePart}</span>
//             </div>
//             ${orderTypePart}
//             ${tableRow} 
//             ${tillPart}
//             ${cashierPart}
//           </div>


// const orderTypePart = s.Print_Sale_Order_Type === 1 ? `
//   <div class="info-row">
//     <span class="info-label">Order Type:</span>
//     <span class="info-value">${p.orderType}</span>
//   </div>
// ` : '';