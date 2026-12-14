// ── auth.interceptor.ts ───────────────────────────────────────────────────────
// TODO (Phase: Authentication Implementation)
//
// This interceptor will automatically attach the JWT Bearer token to all
// authenticated API requests (replaces the manual header approach).
//
// HOW IT WORKS:
//   - Reads the access token from AuthService / SessionService
//   - Attaches it as Authorization: Bearer <token> header to every /api/ request
//   - On 401 response: attempts token refresh, retries the original request
//   - On refresh failure: triggers logout
//
// PLANNED IMPLEMENTATION:
//
// import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
// import { inject } from '@angular/core';
// import { catchError, switchMap, throwError } from 'rxjs';
// import { AuthService } from './auth.service';
//
// export const authInterceptor: HttpInterceptorFn = (req, next) => {
//   const authService = inject(AuthService);
//   const token = authService.getAccessToken();
//
//   const authReq = token
//     ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
//     : req;
//
//   return next(authReq).pipe(
//     catchError((error: HttpErrorResponse) => {
//       if (error.status === 401) {
//         return authService.refreshToken().pipe(
//           switchMap(() => {
//             const newToken = authService.getAccessToken();
//             const retryReq = req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } });
//             return next(retryReq);
//           }),
//           catchError((refreshError) => {
//             authService.logout();
//             return throwError(() => refreshError);
//           })
//         );
//       }
//       return throwError(() => error);
//     })
//   );
// };
//
// REGISTRATION (in app.config.ts):
//   provideHttpClient(withInterceptors([tenantInterceptor, authInterceptor, httpErrorInterceptor]))

export {};
