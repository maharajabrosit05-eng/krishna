import { KOTPrintParams, CancelKOTPrintParams } from '../models/printing.model';
import { ESCPOSBuilder, PaperProfile, PAPER_80MM } from '../engines/escpos-builder';

/**
 * Extracts and formats a clean 6-digit KOT / Bill token number.
 * Robust against financial years (e.g. BI/121/26-27 -> 000121, not /26-27),
 * database KOT formats (e.g. KOT_B00001_20261113_000026 -> 000026), and raw integers.
 */
export function formatKotToken(rawVal: string | number | undefined | null): string {
  if (!rawVal && rawVal !== 0) return '000001';
  const str = String(rawVal).trim();
  if (!str) return '000001';

  // Pattern 0: Guard against temporary timestamp pseudo-tokens (e.g. KOT-80352328 or Date.now() timestamp numbers >= 7 digits)
  if (/^KOT-\d{7,}$/i.test(str) || /^\d{8,}$/.test(str)) {
    return '000001';
  }

  // Pattern 1: Standard Database KOT format (e.g. KOT_B00001_20261128_000005 -> 000005)
  if (str.includes('_')) {
    const parts = str.split('_');
    const lastPart = parts[parts.length - 1];
    if (/^\d+$/.test(lastPart)) {
      return lastPart.length > 6 ? lastPart.slice(-6) : lastPart.padStart(6, '0');
    }
  }

  // Pattern 2: Financial year format like BI/121/26-27 or BILL/00025/26-27 or POS/00121/2026-2027
  // Extract the bill/sequence number preceding the financial year
  const fyMatch = str.match(/(?:^|\/|[A-Za-z_-]+)(\d+)\/(?:\d{2}-\d{2}|\d{4}-\d{4})$/);
  if (fyMatch) {
    const digits = fyMatch[1];
    return digits.length > 6 ? digits.slice(-6) : digits.padStart(6, '0');
  }

  // Pattern 3: Clean digits inside slashes e.g. /121/ or /00026
  const slashNumMatch = str.match(/\/(\d+)(?:\/|$)/);
  if (slashNumMatch) {
    const digits = slashNumMatch[1];
    return digits.length > 6 ? digits.slice(-6) : digits.padStart(6, '0');
  }

  // Pattern 4: Raw integer (1-6 digits, e.g. 51 or "51" or "000051")
  if (/^\d{1,6}$/.test(str)) {
    return str.padStart(6, '0');
  }

  // Pattern 5: Any sequence of numbers (excluding millisecond timestamps > 6 digits)
  const allNums = str.match(/\d+/g);
  if (allNums && allNums.length > 0) {
    if ((str.includes('-') || str.includes('/')) && allNums.length >= 2) {
      const nonYear = allNums.filter(n => n.length > 2 || (n !== '26' && n !== '27' && n !== '2026' && n !== '2027'));
      if (nonYear.length > 0) {
        const last = nonYear[nonYear.length - 1];
        if (last.length <= 6) {
          return last.padStart(6, '0');
        }
      }
    }
    const last = allNums[allNums.length - 1];
    // Only accept if not an 7+ digit timestamp number
    if (last.length <= 6) {
      return last.padStart(6, '0');
    }
  }

  return '000001';
}

/**
 * Resolve Dynamic Hardware Buzzer Setting from Interface_Detail / config.
 */
export function resolveKotBuzzerEnabled(config?: any): boolean {
  if (!config) return false;
  if (config.Interface_Detail) {
    try {
      const detail = typeof config.Interface_Detail === 'string'
        ? JSON.parse(config.Interface_Detail)
        : config.Interface_Detail;
      if (detail && detail.Buzzer_Enabled !== undefined && detail.Buzzer_Enabled !== null) {
        const b = detail.Buzzer_Enabled;
        return b === 1 || b === '1' || b === true || b === 'true';
      }
    } catch {}
  }
  const b = config.Buzzer_Enabled !== undefined ? config.Buzzer_Enabled : config.buzzer_Enabled;
  if (b !== undefined && b !== null) {
    return b === 1 || b === '1' || b === true || b === 'true';
  }
  return false;
}

/**
 * Resolve Hardware Auto-Cut Setting for KOT printer.
 */
export function resolveKotAutoCut(config?: any): boolean {
  let isAutoCut = true;
  if (config) {
    if (config.Auto_Cut === 0 || config.Auto_Cut === '0' || config.Auto_Cut === false || config.Auto_Cut === 'false' || config.End_Command === 'None') {
      isAutoCut = false;
    }
    if (config.Interface_Detail) {
      try {
        const detail = typeof config.Interface_Detail === 'string' ? JSON.parse(config.Interface_Detail) : config.Interface_Detail;
        if (detail && (detail.Auto_Cut === 0 || detail.Auto_Cut === '0' || detail.Auto_Cut === false || detail.Auto_Cut === 'false')) {
          isAutoCut = false;
        }
      } catch {}
    }
  }
  return isAutoCut;
}

/**
 * Build Native ESC/POS KOT Byte Stream (Single Source of Truth for KOT, Re-Order, Cancel & Test KOT).
 */
export function buildNativeKOT(params: KOTPrintParams, paper: PaperProfile = PAPER_80MM, config?: any): Uint8Array {
  const b = new ESCPOSBuilder(paper);
  const isBuzzerEnabled = resolveKotBuzzerEnabled(config);
  const isAutoCut = resolveKotAutoCut(config);

  const last6 = formatKotToken(params.kotNo);
  const subKot = params.subKotNo && params.subKotNo > 1
    ? ` (Re - #${params.subKotNo - 1})`
    : (params.isReorder ? ' (Re - #1)' : '');
  const tokenDisplay = `${last6}${subKot}`;

  const isTest = params.isTestPrint || params.orderType === 'TEST_PRINT' || params.kotNo === 'TEST-001';

  let title = 'KITCHEN ORDER TICKET';
  if (isTest) {
    title = 'KITCHEN TEST PRINT';
  } else if (params.orderType === 'CANCEL_ITEM' || params.orderType === 'ITEM_CANCEL') {
    title = 'CANCEL ITEM';
  } else if (params.orderType === 'CANCEL' || params.orderType === 'CANCEL_ORDER' || params.orderType === 'CANCEL_BILL') {
    title = 'CANCEL BILL';
  } else if (params.isReorder || params.orderType === 'REORDER') {
    title = 'RE-ORDER';
  }

  if (isTest) {
    b.align('center').bold(true).size(2, 2);
    b.line('KITCHEN TEST PRINT');
    b.normalSize();
    b.feed(1);
    b.bold(true).size(1, 2);
    b.line(`STATION: ${params.kitchenName || 'MAIN KITCHEN'}`);
    b.normalSize().bold(false);
    if (params.testDeviceDesc || params.tableDisplay) {
      b.bold(true).line(params.testDeviceDesc || params.tableDisplay || '').bold(false);
    }
    b.line(`Date: ${params.dateStr || new Date().toLocaleString('en-IN')}`);
    b.divider('=');

    b.bold(true);
    b.twoColumn('Item', 'Qty');
    b.bold(false);
    b.divider('-');

    for (const item of (params.items || [])) {
      const name = item.Product_Name + (item.Variant_Name ? ` (${item.Variant_Name})` : '');
      const qtyStr = `${item.qty || 1} pcs`;
      b.bold(true);
      b.twoColumn(name, qtyStr);
      b.bold(false);
      if (item.note) {
        b.line(`  * Note: ${item.note}`);
      }
    }

    b.divider('=');
    b.align('center').bold(true);
    b.line('*** KOT ROUTE TEST SUCCESSFUL ***');
    b.bold(false);
    if (isBuzzerEnabled) {
      b.buzzer();
    }
    if (isAutoCut) {
      b.cut(2);
    } else {
      b.feed(3);
    }
    return b.toUint8Array();
  }

  b.align('center').bold(true).size(1, 2);
  b.line(title);
  b.normalSize();
  if (params.kitchenName) {
    b.line(`Sent to: ${params.kitchenName}`);
  }

  b.divider('-');
  b.align('left');
  b.bold(true).line(`KOT Token: ${tokenDisplay}`).bold(false);
  b.line(`Table    : ${params.tableDisplay || params.tableName || 'Walk-In'}`);
  b.line(`Date     : ${params.dateStr || new Date().toLocaleString('en-IN')}`);

  b.divider('-');
  b.bold(true);
  b.twoColumn('Item', 'Qty');
  b.bold(false);
  b.divider('-');

  for (const item of (params.items || [])) {
    const name = item.Product_Name + (item.Variant_Name ? ` (${item.Variant_Name})` : '');
    const qtyStr = String(item.qty || 1);
    b.bold(true);
    b.twoColumn(name, qtyStr);
    b.bold(false);
    if (item.note) {
      b.line(`  Note: ${item.note}`);
    }
  }

  b.divider('-');
  b.align('center').bold(true);
  if (params.orderType === 'CANCEL_ITEM' || params.orderType === 'ITEM_CANCEL') {
    b.line('*** ITEM(S) CANCELLED ***');
  } else if (params.orderType === 'CANCEL' || params.orderType === 'CANCEL_ORDER' || params.orderType === 'CANCEL_BILL') {
    b.line('*** ENTIRE ORDER CANCELLED ***');
  } else if (params.isReorder) {
    b.line('*** RE-ORDER SENT TO KITCHEN ***');
  } else {
    b.line('*** ORDERED ITEMS ***');
  }
  b.bold(false);

  if (isBuzzerEnabled) {
    b.buzzer();
  }
  if (isAutoCut) {
    b.cut(2);
  } else {
    b.feed(3);
  }

  return b.toUint8Array();
}

/**
 * Unified HTML KOT Dispatcher (Normal KOT, Re-Order, Cancel Bill, Cancel Item, Test KOT).
 */
export function buildKOTHtml(p: KOTPrintParams | CancelKOTPrintParams): string {
  const ot = String(p.orderType || '').toUpperCase();
  if (ot === 'CANCEL_ITEM' || ot === 'ITEM_CANCEL') {
    return buildKitchenItemCancelHtml(p as CancelKOTPrintParams);
  }
  if (ot === 'CANCEL' || ot === 'CANCEL_ORDER' || ot === 'CANCEL_BILL') {
    return buildKitchenCancelKOTHtml(p as CancelKOTPrintParams);
  }
  return buildKitchenKOTHtml(p as KOTPrintParams);
}

/**
 * Builds the HTML string for physical Kitchen KOT printing (RP80 thermal width 576px / 80mm).
 */
export function buildKitchenKOTHtml(p: KOTPrintParams): string {
  const isTest = p.isTestPrint || p.orderType === 'TEST_PRINT' || p.kotNo === 'TEST-001';
  if (isTest) {
    const testRows = (p.items || []).map(it => `
      <tr style="border-bottom:1px dashed #666;">
        <td style="padding:8px 0;font-weight:bold;">${it.Product_Name}${it.note ? `<div style="font-size:16px;font-weight:normal;color:#333;margin-top:2px;">* Note: ${it.note}</div>` : ''}</td>
        <td style="padding:8px 0;text-align:right;font-weight:bold;vertical-align:top;">${it.qty || 1} pcs</td>
      </tr>
    `).join('');
    return `
      <div style="font-family:'Courier New',Consolas,monospace;width:576px;margin:0 auto;padding:12px 6px 70px 6px;color:#000;text-align:center;box-sizing:border-box;">
        <div style="font-size:36px;font-weight:900;margin-bottom:8px;letter-spacing:1px;">*** KITCHEN TEST PRINT ***</div>
        <div style="font-size:28px;font-weight:900;margin-bottom:6px;">STATION: ${p.kitchenName || 'MAIN KITCHEN'}</div>
        ${(p.testDeviceDesc || p.tableDisplay) ? `<div style="font-size:24px;font-weight:bold;margin-bottom:6px;">${p.testDeviceDesc || p.tableDisplay}</div>` : ''}
        <div style="font-size:22px;margin-bottom:10px;">Time: ${p.dateStr || new Date().toLocaleTimeString()}</div>
        <div style="border-top:3px dashed #000;margin:10px 0;"></div>
        <table style="width:100%;font-size:20px;border-collapse:collapse;text-align:left;">
          <thead>
            <tr style="border-bottom:3px dashed #000;">
              <th style="padding:6px 0;text-align:left;">Item</th>
              <th style="padding:6px 0;text-align:right;">Qty</th>
            </tr>
          </thead>
          <tbody>${testRows}</tbody>
        </table>
        <div style="border-top:3px dashed #000;margin:12px 0;"></div>
        <div style="font-size:22px;font-weight:900;letter-spacing:1px;">*** KOT ROUTE TEST SUCCESSFUL ***</div>
      </div>
    `;
  }
  const last6 = formatKotToken(p.kotNo);
  const subKotNo = p.subKotNo || 1;
  const displayKotNo = p.isReorder && subKotNo > 1 ? `${last6} (Re - #${subKotNo - 1})` : last6;
  const kotHeader = p.isReorder
    ? (subKotNo > 1 ? `RE-ORDER - ${subKotNo - 1}` : 'RE-ORDER')
    : 'KITCHEN ORDER TICKET';

  // Format table and seat display
  let tableInfo = p.tableDisplay || p.tableName || 'Dine In';
  if (p.seatNo) {
    tableInfo += ` (Seat: ${p.seatNo})`;
  }
  if (p.areaName) {
    tableInfo += ` [${p.areaName}]`;
  }

  let itemsHtml = '';
  (p.items || []).forEach(it => {
    itemsHtml += `
      <tr style="border-bottom: 3px dashed #000;">
        <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
          ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
          ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
        </td>
        <td style="text-align: center; padding: 6px 0; font-size: 24px; font-weight: bold; vertical-align: top;">${it.qty}</td>
      </tr>
      <tr style="border-bottom: 3px dashed #000;"></tr>
    `;
  });

  const dateStr = p.dateStr || new Date().toLocaleString('en-IN');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>KOT Print</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          * { box-sizing: border-box !important; }
          body { 
            font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
            font-size: 24px; 
            color: #000; 
            width: 576px; 
            margin: 0 auto; 
            padding: 4mm 0; 
            font-weight: bold; 
          }
          .text-center { text-align: center !important; }
          .text-right { text-align: right !important; }
          .border-top { border-top: 3px dashed #000 !important; }
          .border-bottom { border-bottom: 3px dashed #000 !important; }
          table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
          th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
          td { padding: 6px 0; font-size: 24px; vertical-align: top; }
        </style>
      </head>
      <body>
        <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
          <div class="text-center">
            <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">${kotHeader}</div>
            <div style="font-size: 28px; font-weight: normal; margin-bottom: 10px;">Sent to: ${p.kitchenName || 'Kitchen'}</div>
          </div>
          <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
            <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
            <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableInfo}</span></div>
            <div>Date: <span style="font-size: 28px; font-weight: bold;">${dateStr}</span></div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align: left; width: 80%;">Item</th>
                <th style="text-align: center; width: 20%;">Qty</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #000; letter-spacing: 1px;">
            *** ORDERED ITEMS ***
          </div>
        </div>
      </body>
    </html>
  `;
}

/**
 * Builds the HTML string for Cancel Bill KOT printing.
 */
export function buildKitchenCancelKOTHtml(p: CancelKOTPrintParams): string {
  const displayKotNo = formatKotToken(p.kotNo);

  let tableInfo = p.tableDisplay || p.tableName || 'Dine In';
  if (p.seatNo) {
    tableInfo += ` (Seat: ${p.seatNo})`;
  }
  if (p.areaName) {
    tableInfo += ` [${p.areaName}]`;
  }

  let itemsHtml = '';
  (p.items || []).forEach(it => {
    itemsHtml += `
      <tr style="border-bottom: 3px dashed #000;">
        <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
          ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
          ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
        </td>
        <td style="text-align: center; padding: 6px 0; font-size: 24px; font-weight: bold; vertical-align: top;">${it.qty}</td>
      </tr>
    `;
  });

  const dateStr = p.dateStr || new Date().toLocaleString('en-IN');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Cancel Bill Print</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          * { box-sizing: border-box !important; }
          body { 
            font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
            font-size: 24px; 
            color: #000; 
            width: 576px; 
            margin: 0 auto; 
            padding: 4mm 0; 
            font-weight: bold; 
          }
          .text-center { text-align: center !important; }
          .text-right { text-align: right !important; }
          .border-top { border-top: 3px dashed #000 !important; }
          .border-bottom { border-bottom: 3px dashed #000 !important; }
          table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
          th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
          td { padding: 6px 0; font-size: 24px; vertical-align: top; }
        </style>
      </head>
      <body>
        <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
          <div class="text-center" style="color: #d32f2f;">
            <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">CANCEL BILL</div>
            <div style="font-size: 26px; font-weight: bold; margin-bottom: 10px;">Sent to: ${p.kitchenName || 'Kitchen'}</div>
          </div>
          <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
            <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
            <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableInfo}</span></div>
            <div>Date: <span style="font-size: 28px; font-weight: bold;">${dateStr}</span></div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align: left; width: 80%;">Cancelled Item</th>
                <th style="text-align: center; width: 20%;">Qty</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #d32f2f; letter-spacing: 1px;">
            *** ENTIRE ORDER CANCELLED ***
          </div>
        </div>
      </body>
    </html>
  `;
}

/**
 * Builds the HTML string for Cancel Single/Multiple Items KOT printing.
 */
export function buildKitchenItemCancelHtml(p: CancelKOTPrintParams): string {
  const displayKotNo = formatKotToken(p.kotNo);

  let tableInfo = p.tableDisplay || p.tableName || 'Dine In';
  if (p.seatNo) {
    tableInfo += ` (Seat: ${p.seatNo})`;
  }
  if (p.areaName) {
    tableInfo += ` [${p.areaName}]`;
  }

  let itemsHtml = '';
  (p.items || []).forEach(it => {
    itemsHtml += `
      <tr style="border-bottom: 3px dashed #000;">
        <td style="text-align: left; padding: 6px 0; font-size: 24px; font-weight: bold; line-height: 1.35;">
          ${it.Product_Name} ${it.Variant_Name ? '(' + it.Variant_Name + ')' : ''}
          ${it.note ? '<div style="font-size: 18px; font-weight: normal; color: #444; margin-top: 3px;">* Note: ' + it.note + '</div>' : ''}
        </td>
        <td style="text-align: center; padding: 6px 0; font-size: 24px; font-weight: bold; vertical-align: top;">${it.qty}</td>
      </tr>
    `;
  });

  const dateStr = p.dateStr || new Date().toLocaleString('en-IN');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Cancel Item Print</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          * { box-sizing: border-box !important; }
          body { 
            font-family: 'Roboto Mono', 'Courier New', 'Consolas', 'Nirmala UI', monospace; 
            font-size: 24px; 
            color: #000; 
            width: 576px; 
            margin: 0 auto; 
            padding: 4mm 0; 
            font-weight: bold; 
          }
          .text-center { text-align: center !important; }
          .text-right { text-align: right !important; }
          .border-top { border-top: 3px dashed #000 !important; }
          .border-bottom { border-bottom: 3px dashed #000 !important; }
          table { width: 100% !important; border-collapse: collapse !important; margin-top: 8px !important; }
          th { padding-top: 6px; padding-bottom: 12px; font-size: 24px; border-top: 3px dashed #000 !important; border-bottom: 3px dashed #000 !important; }
          td { padding: 6px 0; font-size: 24px; vertical-align: top; }
        </style>
      </head>
      <body>
        <div style="padding: 10px 10px 80px 10px; background: #fff; width: 576px; box-sizing: border-box;">
          <div class="text-center" style="color: #d32f2f;">
            <div style="font-size: 42px; font-weight: 900; margin: 0 0 6px 0; letter-spacing: 0.5px;">CANCEL ITEM</div>
            <div style="font-size: 26px; font-weight: bold; margin-bottom: 10px;">Sent to: ${p.kitchenName || 'Kitchen'}</div>
          </div>
          <div class="border-top" style="padding: 6px 0; font-size: 24px; line-height: 1.45;">
            <div style="font-size: 24px; font-weight: bold; white-space: nowrap;">KOT Token: ${displayKotNo}</div>
            <div>Table: <span style="font-size: 24px; font-weight: bold;">${tableInfo}</span></div>
            <div>Date: <span style="font-size: 28px; font-weight: bold;">${dateStr}</span></div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align: left; width: 80%;">Cancelled Item</th>
                <th style="text-align: center; width: 20%;">Qty</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div class="border-top" style="margin-top: 10px; text-align: center; padding-top: 8px; font-size: 22px; font-weight: 900; color: #d32f2f; letter-spacing: 1px;">
            *** ITEM(S) REMOVED FROM ORDER ***
          </div>
        </div>
      </body>
    </html>
  `;
}

