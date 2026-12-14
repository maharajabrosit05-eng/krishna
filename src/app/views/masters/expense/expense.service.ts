import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({
  providedIn: 'root'
})
export class ExpenseService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/expense');
    super(http, 'expense');
  }

  getExpenses(): Observable<any> {
    return this.getEndpoint('ExpenseList');
  }

  createExpense(data: any): Observable<any> {
    return this.postEndpoint('AddExpense', data);
  }

  updateExpense(expenseCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateExpense/${expenseCode}`, data);
  }

  deactivateExpense(expense: any): Observable<any> {
    return this.postEndpoint(`UpdateExpense/${expense.Expense_Code}`, expense);
  }

  deleteExpense(expenseCode: string): Observable<any> {
    return this.getEndpoint(`DeleteExpense/${expenseCode}`);
  }
}
