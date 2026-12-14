import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../shared/services/base-crud.service';
import { environment } from '../../../environments/environment';
import {
  AccountGroup,
  LedgerMaster,
  LedgerSaveRequest,
  TenderMapping,
  TenderMappingUpdateRequest,
  BankAccount,
  BankAccountSaveRequest,
  PaymentVoucherSaveRequest,
  ReceiptVoucherSaveRequest,
  ContraVoucherSaveRequest,
  DayBookRow,
  ApiResponse
} from './models/accounting.model';

@Injectable({
  providedIn: 'root'
})
export class AccountingService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'accounting/masters');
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

  getAccountGroups(nature?: string): Observable<ApiResponse<AccountGroup[]>> {
    const params = nature && nature !== 'ALL' ? `?nature=${encodeURIComponent(nature)}` : '';
    return this.getEndpoint(`groups${params}`);
  }

  getLedgers(branchCode?: string, groupCode?: string, nature?: string): Observable<ApiResponse<LedgerMaster[]>> {
    const queryParts: string[] = [];
    if (branchCode && branchCode !== 'ALL') queryParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (groupCode && groupCode !== 'ALL') queryParts.push(`groupCode=${encodeURIComponent(groupCode)}`);
    if (nature && nature !== 'ALL') queryParts.push(`nature=${encodeURIComponent(nature)}`);
    const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    return this.getEndpoint(`ledgers${query}`);
  }

  saveLedger(req: LedgerSaveRequest): Observable<ApiResponse<any>> {
    return this.postEndpoint('ledgers/save', req);
  }

  getNextLedgerCode(groupCode: string): Observable<ApiResponse<{ nextCode: string }>> {
    return this.getEndpoint(`ledgers/next-code?groupCode=${encodeURIComponent(groupCode)}`);
  }

  getTenderMapping(): Observable<ApiResponse<TenderMapping[]>> {
    return this.getEndpoint('tender-mapping');
  }

  updateTenderMapping(req: TenderMappingUpdateRequest): Observable<ApiResponse<any>> {
    return this.postEndpoint('tender-mapping/update', req);
  }

  getBankAccounts(branchCode?: string): Observable<ApiResponse<BankAccount[]>> {
    const query = branchCode && branchCode !== 'ALL' ? `?branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`bank-accounts${query}`);
  }

  saveBankAccount(req: BankAccountSaveRequest): Observable<ApiResponse<any>> {
    return this.postEndpoint('bank-accounts/save', req);
  }

  getNextVoucherNo(voucherType: string = 'PAYMENT', voucherDate?: string, branchCode?: string): Observable<ApiResponse<{ nextVoucherNo: string }>> {
    const dParam = voucherDate ? `&voucherDate=${encodeURIComponent(voucherDate)}` : '';
    const bParam = branchCode ? `&branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`vouchers/next-no?voucherType=${encodeURIComponent(voucherType)}${dParam}${bParam}`);
  }

  savePaymentVoucher(req: PaymentVoucherSaveRequest): Observable<ApiResponse<{ voucherNo: string; expenseId: number }>> {
    return this.postEndpoint('vouchers/payment/save', req);
  }

  saveReceiptVoucher(req: ReceiptVoucherSaveRequest): Observable<ApiResponse<{ voucherNo: string; journalId: number }>> {
    return this.postEndpoint('vouchers/receipt/save', req);
  }

  saveContraVoucher(req: ContraVoucherSaveRequest): Observable<ApiResponse<{ voucherNo: string; journalId: number }>> {
    return this.postEndpoint('vouchers/contra/save', req);
  }

  getDayBook(fromDate?: string, toDate?: string, branchCode: string = 'ALL', voucherType: string = 'ALL'): Observable<ApiResponse<DayBookRow[]>> {
    const qParts: string[] = [];
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    if (branchCode && branchCode !== 'ALL') qParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (voucherType && voucherType !== 'ALL') qParts.push(`voucherType=${encodeURIComponent(voucherType)}`);
    const q = qParts.length > 0 ? `?${qParts.join('&')}` : '';
    return this.getEndpoint(`day-book${q}`);
  }

  getCustomerDues(branchCode: string = 'ALL'): Observable<ApiResponse<any[]>> {
    const q = branchCode && branchCode !== 'ALL' ? `?branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`customer-dues${q}`);
  }

  getCustomerLedgerStatement(customerCode: string, fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [`customerCode=${encodeURIComponent(customerCode)}`];
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    return this.getEndpoint(`customer-ledger-statement?${qParts.join('&')}`);
  }

  getCustomerKhataStatement(customerCode: string, fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    return this.getCustomerLedgerStatement(customerCode, fromDate, toDate);
  }

  getCustomerOpenBills(customerCode?: string, ledgerCode?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [];
    if (customerCode) qParts.push(`customerCode=${encodeURIComponent(customerCode)}`);
    if (ledgerCode) qParts.push(`ledgerCode=${encodeURIComponent(ledgerCode)}`);
    return this.getEndpoint(`customer-open-bills?${qParts.join('&')}`);
  }

  getCustomerBillItemsByRange(customerCode: string, fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [`customerCode=${encodeURIComponent(customerCode)}`];
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    return this.getEndpoint(`customer-bill-items?${qParts.join('&')}`);
  }

  getBillFullDetails(billId: number): Observable<any> {
    return this.http.get(`${environment.apiBaseUrl}/api/kot/GetBillFullDetails/${billId}`);
  }

  getSupplierPayables(branchCode: string = 'ALL'): Observable<ApiResponse<any[]>> {
    const q = branchCode && branchCode !== 'ALL' ? `?branchCode=${encodeURIComponent(branchCode)}` : '';
    return this.getEndpoint(`supplier-payables${q}`);
  }

  getSupplierStatement(supplierCode: string, fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [`supplierCode=${encodeURIComponent(supplierCode)}`];
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    return this.getEndpoint(`supplier-statement?${qParts.join('&')}`);
  }

  postBillJournal(billId?: number, billNo?: string): Observable<ApiResponse<any>> {
    return this.postEndpoint('sales/post-journal', { billId, billNo, userName: 'ADMIN' });
  }

  // ─── Phase 8: Financial Statements APIs ───────────────────────────
  getTrialBalance(branchCode: string = 'ALL', fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [];
    if (branchCode && branchCode !== 'ALL') qParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    const q = qParts.length > 0 ? `?${qParts.join('&')}` : '';
    return this.getEndpoint(`financial/trial-balance${q}`);
  }

  getProfitAndLoss(branchCode: string = 'ALL', fromDate?: string, toDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [];
    if (branchCode && branchCode !== 'ALL') qParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    const q = qParts.length > 0 ? `?${qParts.join('&')}` : '';
    return this.getEndpoint(`financial/profit-and-loss${q}`);
  }

  getBalanceSheet(branchCode: string = 'ALL', asOnDate?: string): Observable<ApiResponse<any[]>> {
    const qParts: string[] = [];
    if (branchCode && branchCode !== 'ALL') qParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (asOnDate) qParts.push(`asOnDate=${encodeURIComponent(asOnDate)}`);
    const q = qParts.length > 0 ? `?${qParts.join('&')}` : '';
    return this.getEndpoint(`financial/balance-sheet${q}`);
  }

  getFinancialKpis(branchCode: string = 'ALL', fromDate?: string, toDate?: string): Observable<ApiResponse<any>> {
    const qParts: string[] = [];
    if (branchCode && branchCode !== 'ALL') qParts.push(`branchCode=${encodeURIComponent(branchCode)}`);
    if (fromDate) qParts.push(`fromDate=${encodeURIComponent(fromDate)}`);
    if (toDate) qParts.push(`toDate=${encodeURIComponent(toDate)}`);
    const q = qParts.length > 0 ? `?${qParts.join('&')}` : '';
    return this.getEndpoint(`financial/kpis${q}`);
  }
}
