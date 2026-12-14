import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({
  providedIn: 'root'
})
export class ExpenseEntryService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'expense');
  }

  getExpenseEntries(
    fromDate: string,
    toDate: string,
    branchCode: string = 'ALL',
    tillCode: string = 'ALL',
    shiftCode: string = 'ALL',
    shiftId?: number
  ): Observable<any> {
    let query = `ExpenseEntryReport?fromDate=${fromDate}&toDate=${toDate}&branchCode=${encodeURIComponent(branchCode || 'ALL')}&tillCode=${encodeURIComponent(tillCode || 'ALL')}&shiftCode=${encodeURIComponent(shiftCode || 'ALL')}`;
    if (shiftId) {
      query += `&shiftId=${shiftId}`;
    }
    return this.getEndpoint(query);
  }

  createExpenseEntry(data: any): Observable<any> {
    return this.postEndpoint('SaveExpenseEntry', data);
  }

  updateExpenseEntry(id: string | number, data: any): Observable<any> {
    return this.postEndpoint(`UpdateExpenseEntry/${id}`, data);
  }

  deleteExpenseEntry(id: string | number): Observable<any> {
    return this.getEndpoint(`DeleteExpenseEntry/${id}`);
  }
}
