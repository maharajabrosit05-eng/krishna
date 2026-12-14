import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ToastService } from '../services/toast.service';

/**
 * ── Global HTTP Error Interceptor ────────────────────────────────────────────
 * Catches unhandled HTTP errors at the application level.
 *
 * This interceptor handles only truly unhandled errors — individual API calls
 * that have their own `.error` handlers will NOT be affected, because Angular's
 * interceptor chain passes errors through. Only errors that bubble up without
 * being caught will trigger this handler.
 *
 * Handled cases:
 *   - Status 0   → Network error / server unreachable
 *   - Status 401 → Unauthorized (TODO: trigger logout when Auth is implemented)
 *   - Status 403 → Forbidden access
 *   - Status 500 → Internal server error
 *   - Status 503 → Service unavailable
 *
 * NOT handled here (left to individual components):
 *   - Status 400, 404, 409, 422 — these are business-logic errors that each
 *     feature should handle with context-specific messages.
 *
 * TODO (Auth Phase):
 *   - On 401: inject AuthService and call authService.logout()
 *   - On 401: redirect to /login using Router
 *
 * TODO (Logging Phase):
 *   - Send error details to monitoring service (Sentry, AppInsights, etc.)
 */
export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const toastService = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Only handle responses that have NOT already been caught by the
      // individual component's .error() subscriber — Angular re-throws
      // so the component-level catch still fires first.
      let message: string | null = null;

      switch (error.status) {
        case 0:
          // Network error — server unreachable or CORS
          message = 'Network error — cannot reach server. Check your connection.';
          console.error('[HTTP] Network error (status 0):', req.url, error.message);
          break;

        case 401:
          // Unauthorized — session expired
          message = 'Session expired. Please log in again.';
          console.warn('[HTTP] 401 Unauthorized:', req.url);
          // TODO (Auth Phase): inject AuthService, call authService.logout()
          // TODO (Auth Phase): inject Router, navigate to /login
          break;

        case 403:
          // Forbidden — insufficient permissions
          message = 'Access denied. You do not have permission for this action.';
          console.warn('[HTTP] 403 Forbidden:', req.url);
          break;

        case 500:
          // Internal server error
          message = 'Server error occurred. Please try again or contact support.';
          console.error('[HTTP] 500 Server Error:', req.url, error.message);
          // TODO (Logging Phase): send to monitoring service
          break;

        case 503:
          // Service unavailable
          message = 'Service temporarily unavailable. Please try again shortly.';
          console.error('[HTTP] 503 Service Unavailable:', req.url);
          break;

        default:
          // 400, 404, 409, 422 etc. — handled by individual components
          // Log without showing global toast to avoid duplicate messages
          if (error.status >= 400) {
            console.warn(`[HTTP] ${error.status} Error:`, req.url, error.message);
          }
          break;
      }

      // Show toast only for network/server-level errors (not business-logic 4xx)
      if (message) {
        toastService.show('error', message);
      }

      // Re-throw so individual component .error() handlers still fire
      return throwError(() => error);
    })
  );
};
