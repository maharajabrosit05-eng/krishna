/**
 * Close Cash Register report (80mm thermal / A4 popup).
 * Data: api/poscounter/shift/register-summary (usp_PosShift_RegisterSummary) + close form values.
 */
export interface CashRegisterCloseValues {
  closingCash: number;
  expected: number;
  shortage: number;
  excess: number;
  complementary: number;
  remarks: string;
  denominations: { value: number; count: number }[];
}

const esc = (v: any): string => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (v: any): string => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (v: any): string => {
  if (!v) return '-';
  const d = new Date(v);
  if (isNaN(d.getTime())) return esc(v);
  return d.toLocaleDateString('en-GB') + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};

export function buildCashRegisterReportHtml(data: any, close: CashRegisterCloseValues): string {
  const h = data?.header || {};
  const xr = data?.xr || {};
  const tenders: any[] = data?.tenders || [];
  const byType: any[] = data?.salesByType || [];
  const tax: any[] = data?.taxSummary || [];
  const cash: any[] = data?.cashTransactions || [];
  const products: any[] = data?.products || [];
  const sum = (l: any[], k: string) => l.reduce((s, r) => s + (Number(r?.[k]) || 0), 0);

  const row = (l: string, r: string, bold = false) =>
    `<tr${bold ? ' class="b"' : ''}><td>${l}</td><td class="r">${r}</td></tr>`;
  const section = (title: string) => `<div class="sec">${esc(title)}</div>`;

  const cashIn = cash.filter(c => c.Direction === 'IN');
  const cashOut = cash.filter(c => c.Direction !== 'IN');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cash Register ${esc(h.Register_No || '')}</title>
<style>
  /* Thermal raster 576 dots (80mm) canvas-ku - bill / KOT print maari periya font */
  @page { size: 80mm auto; margin: 2mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { width: 100%; max-width: 576px; margin: 0 auto; padding: 4px 6px; font-family: Arial, 'Segoe UI', sans-serif; font-size: 19px; line-height: 1.22; color: #000; font-weight: 600; }
  h1 { font-size: 25px; font-weight: 900; text-align: center; margin: 2px 0 2px; letter-spacing: .5px; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b td { font-weight: 900; }
  .sec { margin: 7px 0 3px; padding: 3px 0; border-top: 2px dashed #000; border-bottom: 2px dashed #000; font-weight: 900; text-transform: uppercase; font-size: 19px; text-align: center; }
  table { width: 100%; border-collapse: collapse; } td { padding: 1px 0; vertical-align: top; }
  .tot td { border-top: 2px solid #000; font-weight: 900; padding-top: 3px; font-size: 21px; }
  .muted { color: #000; font-size: 16px; font-weight: 500; }
  /* browser print window fallback: 80mm paper-ku scale */
  @media print { body { zoom: .5; } }
</style></head><body>
  <h1>CASH REGISTER CLOSE</h1>
  <div class="c"><b>${esc(h.Branch_Name || data?.fallbackBranch || '')}</b></div>
  <div class="c muted">${esc(h.Counter_Name || data?.fallbackCounter || '')} · ${esc(h.Register_No || '')}</div>
  ${section('Register')}
  <table>
    ${row('Opened On', fmtDate(h.Opened_On))}
    ${row('Opened By', esc(h.Opened_By || ''))}
    ${row('Closed On', fmtDate(new Date()))}
    ${data?.showOpening ? row('Opening Amount', money(h.Opening_Amount ?? xr.Opening_Balance)) : ''}
  </table>
  ${section('Sales')}
  <table>
    ${row('Invoices', String(h.Invoice_Count ?? xr.Bill_Count ?? 0))}
    ${row('Sales Amount', money(h.Sales_Amount ?? xr.Total_Net_Sales))}
    ${row('Discount', money(h.Discount_Amount))}
    ${row('Cancelled Bills', String(h.Cancelled_Count ?? 0))}
  </table>
  ${byType.length ? section('Sales By Type') + '<table>' + byType.map(t => row(`${esc(t.Sale_Type)} (#${t.Bill_Count})`, money(t.Amount))).join('') + '</table>' : ''}
  ${section('Payment Mode')}
  <table>
    ${tenders.filter(t => Number(t.Amount) !== 0).map(t => row(esc(t.Tender_Name), money(t.Amount))).join('') || row('No sales', '0.00')}
    <tr class="tot"><td>Total</td><td class="r">${money(sum(tenders, 'Amount'))}</td></tr>
  </table>
  ${tax.length ? section('Tax Summary') + '<table>' + tax.map(t => row(esc(t.Tax_Name), money(t.Amount))).join('') + `<tr class="tot"><td>Total</td><td class="r">${money(sum(tax, 'Amount'))}</td></tr></table>` : ''}
  ${cashIn.length || cashOut.length ? section('Cash In / Out') + '<table>'
    + cashIn.map(c => row('IN  ' + esc(c.Remarks || ''), money(c.Amount))).join('')
    + cashOut.map(c => row('OUT ' + esc(c.Remarks || ''), '-' + money(c.Amount))).join('') + '</table>' : ''}
  ${section('Cash Count')}
  <table>
    ${(close.denominations || []).map(d => row(`${d.value} x ${d.count}`, money(d.value * d.count))).join('') || row('No denominations entered', '')}
    <tr class="tot"><td>Closing Amount</td><td class="r">${money(close.closingCash)}</td></tr>
    ${row('Expected Cash', money(close.expected))}
    ${row('Shortage', money(close.shortage), close.shortage > 0)}
    ${row('Excess', money(close.excess), close.excess > 0)}
    ${row('Complementary', money(close.complementary))}
  </table>
  ${close.remarks ? `<div class="muted" style="margin-top:4px">Remarks: ${esc(close.remarks)}</div>` : ''}
  ${products.length ? section('Product Summary') + '<table>' + products.slice(0, 60).map(p => row(`${esc(p.Product_Name)} x${Number(p.Qty) || 0}`, money(p.Amount))).join('') + '</table>' : ''}
  <div class="c muted" style="margin:10px 0 4px">Printed ${fmtDate(new Date())}</div>
  <div class="c muted">Cashier sign: ____________</div>
</body></html>`;
}
