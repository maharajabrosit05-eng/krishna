import { Injectable } from '@angular/core';
import { clampYmd, fyDefaultDate } from '../../core/financial-year/financial-year.context';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../shared/services/base-crud.service';

@Injectable({
  providedIn: 'root'
})
export class ReportsService extends BaseCrudService {
  // ───────────────────────────────────────────────────────────────────────────
  // CENTRALIZED FILTER STATE FOR REPORTS MODULE
  // ───────────────────────────────────────────────────────────────────────────
  selectedBranchCode: string = '';
  selectedTillCode: string = 'ALL';
  selectedShiftCode: string = 'ALL';
  fromDate: string = '';
  toDate: string = '';

  constructor(http: HttpClient) {
    super(http, 'reports');
  }

  getStoredBranchCode(): string {
    const direct = localStorage.getItem('Branch_Code');
    if (direct) return direct;
    try {
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const p = JSON.parse(login);
        if (p.Branch_Code) return p.Branch_Code;
      }
    } catch {}
    return '';
  }

  getStoredBranchName(): string {
    const direct = localStorage.getItem('Branch_Name');
    if (direct) return direct;
    try {
      const login = localStorage.getItem('Login_Details');
      if (login) {
        const p = JSON.parse(login);
        if (p.Branch_Name) return p.Branch_Name;
      }
    } catch {}
    return '';
  }

  getStoredTillCode(): string {
    const direct = localStorage.getItem('Till_Code');
    if (direct) return direct;
    return 'ALL';
  }

  getStoredTillName(): string {
    const direct = localStorage.getItem('Till_Name');
    if (direct) return direct;
    return 'Main Counter';
  }

  getStoredShiftCode(): string {
    const direct = localStorage.getItem('active_shift_code');
    if (direct) return direct;
    return 'ALL';
  }

  initFilters(isAdmin: boolean = false): void {
    // Session-la munnadi vera FY-la irundha dates -> ippo select panna FY-kulla
    if (this.fromDate) this.fromDate = clampYmd(this.fromDate);
    if (this.toDate) this.toDate = clampYmd(this.toDate);

    if (!this.fromDate || !this.toDate) {
      const fyToday = fyDefaultDate();
      const today = new Date(fyToday + 'T00:00:00');
      const pad = (n: number) => String(n).padStart(2, '0');
      this.fromDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
      this.toDate = this.fromDate;
    }

    const storedBranch = this.getStoredBranchCode();
    if (!this.selectedBranchCode && storedBranch) {
      this.selectedBranchCode = storedBranch;
    }

    if (!isAdmin) {
      this.selectedBranchCode = storedBranch || this.selectedBranchCode;
      this.selectedTillCode = this.getStoredTillCode();
      this.selectedShiftCode = this.getStoredShiftCode();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SALES SUMMARY REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getDaySummary(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/DaySummary?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getBillWise(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/BillWise?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getItemWise(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/ItemWise?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getCategoryWise(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/CategoryWise?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getOrderType(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/OrderType?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getTopProducts(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/TopProducts?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getSalesSummary(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/SalesSummary?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getExecutiveSalesSummary(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`salessummary/ExecutiveSalesSummary?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. PAYMENT REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getPaymentCollection(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`payment/Collection?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getPaymentModeBreakup(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`payment/ModeBreakup?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3. OPERATIONS REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getKOTPending(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`operations/KOTPending?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getKOTStatus(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`operations/KOTStatus?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getHourlyTrend(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`operations/HourlyTrend?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  /** Counter Wise Sales: ovvoru counter-kum bills, counter serial range, cash / other, total */
  getCounterWiseSales(branchCode: string, fromDate: string, toDate: string): Observable<any> {
    return this.getEndpoint(`operations/CounterWiseSales?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}`);
  }

  getTableWiseRevenue(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`operations/TableWiseRevenue?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 4. FINANCE REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getGSTReport(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`finance/GST?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  getGSTMonthlySummary(branchCode: string, financialYear?: string): Observable<any> {
    const fyParam = financialYear ? `&financialYear=${encodeURIComponent(financialYear)}` : '';
    return this.getEndpoint(`finance/GSTMonthlySummary?branchCode=${branchCode || 'ALL'}${fyParam}`);
  }

  getGSTInvoiceReport(branchCode: string, fromDate: string, toDate: string, billType: string = 'SALES'): Observable<any> {
    return this.getEndpoint(`finance/GSTInvoice?branchCode=${branchCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}&billType=${encodeURIComponent(billType || 'SALES')}`);
  }

  getGSTPercentageBreakup(branchCode: string, fromDate: string, toDate: string): Observable<any> {
    return this.getEndpoint(`finance/GSTBreakup?branchCode=${branchCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}`);
  }

  getGSTHsnSummary(branchCode: string, fromDate: string, toDate: string): Observable<any> {
    return this.getEndpoint(`finance/GSTHsn?branchCode=${branchCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 5. EXCEPTION REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getCancelledBills(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', shiftCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`exception/CancelledBills?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 6. DASHBOARD SUMMARY REPORT
  // ───────────────────────────────────────────────────────────────────────────
  getDashboardSummary(branchCode: string, fromDate: string, toDate: string, tillCode: string = 'ALL', cashierCode?: string, shiftCode: string = 'ALL'): Observable<any> {
    const tillParam = tillCode && tillCode !== 'ALL' ? `&tillCode=${encodeURIComponent(tillCode)}` : '&tillCode=ALL';
    const shiftParam = shiftCode && shiftCode !== 'ALL' ? `&shiftCode=${encodeURIComponent(shiftCode)}` : '&shiftCode=ALL';
    const cashierParam = cashierCode && cashierCode !== 'ALL' ? `&cashierCode=${encodeURIComponent(cashierCode)}` : '';
    return this.getEndpoint(`dashboard/summary?branchCode=${branchCode}&fromDate=${fromDate}&toDate=${toDate}${tillParam}${shiftParam}${cashierParam}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 7. INVENTORY & STOCK REPORTS
  // ───────────────────────────────────────────────────────────────────────────
  getStockSummary(branchCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/summary?branchCode=${branchCode || 'ALL'}`);
  }

  getStockDateWise(branchCode: string, fromDate: string, toDate: string): Observable<any> {
    return this.getEndpoint(`inventory/datewise?branchCode=${branchCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}`);
  }

  getStockDetailed(branchCode: string, productCode: string = 'ALL', fromDate: string, toDate: string): Observable<any> {
    return this.getEndpoint(`inventory/detailed?branchCode=${branchCode || 'ALL'}&productCode=${productCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}`);
  }

  getStockReportWise(branchCode: string = 'ALL', stockStatus: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/status?branchCode=${branchCode || 'ALL'}&stockStatus=${encodeURIComponent(stockStatus || 'ALL')}`);
  }

  getStockGroupWise(branchCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/groupwise?branchCode=${branchCode || 'ALL'}`);
  }

  getStockSupplierWise(branchCode: string = 'ALL', supplierCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/supplierwise?branchCode=${branchCode || 'ALL'}&supplierCode=${encodeURIComponent(supplierCode || 'ALL')}`);
  }

  getStockReorderWise(branchCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/reorderwise?branchCode=${branchCode || 'ALL'}`);
  }

  getStockReorderProduct(branchCode: string = 'ALL'): Observable<any> {
    return this.getEndpoint(`inventory/reorderproduct?branchCode=${branchCode || 'ALL'}`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 8. TURNOVER ADJUSTMENT (SALES TRIM)
  // ───────────────────────────────────────────────────────────────────────────
  getSalesTrimPreview(branchCode: string, fromDate: string, toDate: string, percentage: number): Observable<any> {
    return this.getEndpoint(`salestrim/preview?branchCode=${branchCode || 'ALL'}&fromDate=${fromDate}&toDate=${toDate}&percentage=${percentage}`);
  }

  applySalesTrim(payload: any): Observable<any> {
    return this.postEndpoint('salestrim/apply', payload);
  }
}
