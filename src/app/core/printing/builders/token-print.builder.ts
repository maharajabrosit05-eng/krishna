import { TokenPrintParams } from '../models/printing.model';
import { formatKotToken } from './kot-print.builder';
import { ESCPOSBuilder, PaperProfile, PAPER_80MM } from '../engines/escpos-builder';

/**
 * Builds Native ESC/POS byte stream for Token printing slip.
 */
export function buildNativeToken(
  p: TokenPrintParams,
  paper: PaperProfile = PAPER_80MM,
  config?: any
): Uint8Array {
  const b = new ESCPOSBuilder(paper);

  if (p.headerText) {
    b.align('center').bold(true).line(p.headerText).bold(false).feed(1);
  }

  b.align('center').bold(true).size(2, 2).line('TOKEN').normalSize().bold(false);
  b.divider('-');
  b.align('left');
  b.line(`Date : ${p.dateStr}`);
  b.line(`Time : ${p.timeStr}`);
  b.divider('-');
  b.align('center').bold(true).size(1, 2).line(`Token Number: ${formatKotToken(p.tokenNo)}`).normalSize().bold(false);
  b.divider('-');

  b.bold(true).twoColumn('Item Name', 'Count').bold(false);
  b.divider('-');
  for (const item of (p.items || [])) {
    const label = item.Variant_Name ? `${item.Product_Name} [${item.Variant_Name}]` : item.Product_Name;
    b.twoColumn(label, String(item.qty || 1));
  }
  b.divider('-');

  const grandTotalStr = p.grandTotal !== undefined ? parseFloat(String(p.grandTotal)).toFixed(2) : '0.00';
  b.bold(true).twoColumn('Grand Total :', `Rs. ${grandTotalStr}`).bold(false);

  if (p.footerText) {
    b.divider('-').align('center').bold(true).line(p.footerText).bold(false);
  }

  const autoCut = config?.Auto_Cut !== 0 && config?.Auto_Cut !== '0' && config?.Auto_Cut !== false;
  if (autoCut) {
    b.cut(2);
  } else {
    b.feed(3);
  }

  return b.toUint8Array();
}

/**
 * Builds HTML string for token printing slip.
 */
export function buildTokenHtml(p: TokenPrintParams): string {
  const itemsHtml = (p.items || []).map(item => {
    const variantSuffix = item.Variant_Name ? ` [${item.Variant_Name}]` : '';
    return `
      <tr style="font-size: 14px;">
        <td style="text-align: left; padding: 4px 0; font-size: 14px; font-weight: bold;">
          ${item.Product_Name}${variantSuffix}
        </td>
        <td style="text-align: right; padding: 4px 0; font-size: 14px; font-weight: bold; vertical-align: bottom;">
          ${item.qty}
        </td>
      </tr>
    `;
  }).join('');

  let headerTextHtml = '';
  if (p.headerText) {
    headerTextHtml = `<div class="text-center direct-bill-header-text" style="font-size: 14px; margin-bottom: 8px; font-weight: bold;">${p.headerText}</div>`;
  }

  let footerTextHtml = '';
  if (p.footerText) {
    footerTextHtml = `<hr><div class="text-center direct-bill-footer-text" style="font-size: 14px; margin-top: 8px; font-weight: bold;">${p.footerText}</div>`;
  }

  const grandTotalStr = p.grandTotal !== undefined ? parseFloat(String(p.grandTotal)).toFixed(2) : '0.00';

  return `
    <!-- IS_DIRECT_BILL_TOKEN_FLOW -->
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Print Token</title>
        <style>
          @page { 
            size: 80mm auto !important; 
            margin: 0 !important; 
          }
          * { 
            -webkit-print-color-adjust: exact; 
            print-color-adjust: exact; 
            box-sizing: border-box !important;
            font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace !important;
            color: #000000 !important;
            font-weight: bold !important;
            -webkit-text-stroke: 0.4px #000000;
          }
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 4mm 6mm !important;
            width: 80mm;
          }
          .text-center { text-align: center !important; }
          .text-end { text-align: right !important; }
          .d-flex { display: flex !important; }
          .justify-content-between { justify-content: space-between !important; }
          hr {
            border: none !important;
            border-top: 3px dashed #000000 !important;
            margin: 8px 0 !important;
            opacity: 1 !important;
            height: 0 !important;
            width: 100% !important;
          }
        </style>
      </head>
      <body>
        ${headerTextHtml}
        <div class="text-center" style="font-size: 32px; font-weight: bold; margin-bottom: 4px; text-transform: uppercase;">TOKEN</div>
        <hr>
        <div style="font-size: 14px; margin-bottom: 2px;">Date : ${p.dateStr}</div>
        <div style="font-size: 14px; margin-bottom: 8px;">Time : ${p.timeStr}</div>
        <hr>
        <div class="text-center" style="font-size: 28px; font-weight: bold; margin: 10px 0;">Token Number: ${formatKotToken(p.tokenNo)}</div>
        <hr>
        <table style="width: 100%; border-collapse: collapse; font-family: inherit;">
          <thead>
            <tr style="border-bottom: 3px dashed #000000;">
              <th style="text-align: left; padding: 4px 0; font-size: 14px; font-weight: bold; width: 80%;">Item Name</th>
              <th style="text-align: right; padding: 4px 0; font-size: 14px; font-weight: bold; width: 20%;">Count</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
        <hr>
        <div class="text-end" style="font-size: 16.5px; font-weight: bold; margin-top: 6px;">Grand Total : ₹${grandTotalStr}</div>
        ${footerTextHtml}
      </body>
    </html>
  `;
}

