import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/**
 * BaseCrudService — Abstract base for all feature services.
 *
 * Child services pass only the short API path (e.g. 'category', 'branch').
 * This class automatically prepends environment.apiBaseUrl + '/api/' so that
 * changing the API domain in environment.ts is the ONE place needed.
 *
 * Usage in child service constructor:
 *   super(http, 'category');   // resolves to environment.apiBaseUrl/api/category
 */
export abstract class BaseCrudService {
  protected resolvedApiUrl: string;

  constructor(protected http: HttpClient, protected apiPath: string) {
    // If the child already passes a full URL (legacy), use it as-is.
    // Otherwise, build from environment.apiBaseUrl.
    if (apiPath.startsWith('http')) {
      this.resolvedApiUrl = apiPath;
    } else {
      this.resolvedApiUrl = `${environment.apiBaseUrl}/api/${apiPath}`;
    }
  }

  protected getEndpoint(path: string): Observable<any> {
    return this.http.get(`${this.resolvedApiUrl}/${path}`);
  }

  protected postEndpoint(path: string, data: any): Observable<any> {
    return this.http.post(`${this.resolvedApiUrl}/${path}`, data);
  }
}

