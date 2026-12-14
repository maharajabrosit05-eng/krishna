import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class ShiftService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'shift');
  }

  getShifts(branchCode?: string): Observable<any> {
    // Shift Master concept is deprecated — Dynamic Till Shift engine is in use
    return of({ status: true, data: [] });
  }

  saveShift(data: any): Observable<any> {
    return of({ status: false, message: 'Shift Master is disabled. Dynamic Session Shift Engine is in use.' });
  }

  deleteShift(shiftCode: string, branchCode?: string, userCode?: string): Observable<any> {
    return of({ status: false, message: 'Shift Master is disabled.' });
  }

  getShiftByCode(shiftCode: string, branchCode?: string): Observable<any> {
    return of({ status: true, data: null });
  }
}
