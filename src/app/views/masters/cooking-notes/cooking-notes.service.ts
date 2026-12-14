import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';

@Injectable({ providedIn: 'root' })
export class CookingNotesService extends BaseCrudService {
  constructor(http: HttpClient) {
    //super(http, 'https://smartposapi.brositecom.com/api/cookingnotes');
    super(http, 'cookingnotes');
  }

  getCookingNotes(): Observable<any> {
    return this.getEndpoint('CookingNotesList');
  }

  createCookingNotes(data: any): Observable<any> {
    return this.postEndpoint('AddCookingNotes', data);
  }

  updateCookingNotes(cookingCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateCookingNotes/${cookingCode}`, data);
  }

  deleteCookingNotes(cookingCode: string): Observable<any> {
    return this.getEndpoint(`DeleteCookingNotes/${cookingCode}`);
  }
}
