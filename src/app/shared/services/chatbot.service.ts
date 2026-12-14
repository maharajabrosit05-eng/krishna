import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AskResponse {
  question: string;
  generatedSql?: string | null;
  answer: string;
  rotationLogs?: string[];
}

@Injectable({
  providedIn: 'root'
})
export class ChatbotService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.aiBackendUrl;

  isOpen = signal<boolean>(false);

  toggle() {
    this.isOpen.update(v => !v);
  }

  close() {
    this.isOpen.set(false);
  }

  open() {
    this.isOpen.set(true);
  }

  askQuestion(question: string): Observable<AskResponse> {
    return this.http.post<AskResponse>(`${this.baseUrl}/api/agent/ask`, { question });
  }
}
