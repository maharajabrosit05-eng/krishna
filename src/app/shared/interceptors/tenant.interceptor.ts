import { HttpInterceptorFn } from '@angular/common/http';

// ── Tenant Constants ──────────────────────────────────────────────────────────
// TODO (Auth Implementation — Phase 1):
// These hardcoded values must be replaced with dynamic JWT claim extraction
// once AuthService is implemented. The OID and EID should come from the
// decoded JWT token claims of the currently logged-in user session.
//
// Example future implementation:
//   const session = inject(SessionService);
//   const orgId = session.getCurrentOrgId();    // reads from JWT claim
//   const entityId = session.getCurrentEntityId(); // reads from JWT claim
//
// Until Auth is implemented, these values remain as '1' to keep the existing
// API integration working. Do NOT change these values without implementing Auth.
export const CURRENT_ORG_ID = '1';       // TODO: Replace with JWT OID claim after auth
export const CURRENT_ENTITY_ID = '1';   // TODO: Replace with JWT EID claim after auth

// ── HTTP Interceptor ─────────────────────────────────────────────────────────
// Automatically injects the tenant OID and EID headers into every /api/ request.
// External payment URLs (ngrok, render.com etc.) are excluded to avoid header conflicts.
export const tenantInterceptor: HttpInterceptorFn = (req, next) => {
  const isInternalApi = req.url.includes('/api/');
  const isExternalPaymentUrl = req.url.includes('smart-pos-api-2hi8.onrender.com') ||
                                req.url.includes('ngrok-free.dev') ||
                                req.url.includes('ngrok.io') ||
                                req.url.includes('trycloudflare.com');

  if (isInternalApi && !isExternalPaymentUrl) {
    const clonedRequest = req.clone({
      setHeaders: {
        // TODO: Replace CURRENT_ORG_ID / CURRENT_ENTITY_ID with AuthService values
        OID: CURRENT_ORG_ID,
        EID: CURRENT_ENTITY_ID
      }
    });
    return next(clonedRequest);
  }
  return next(req);
};
