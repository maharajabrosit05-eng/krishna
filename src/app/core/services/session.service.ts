// ── session.service.ts ────────────────────────────────────────────────────────
// TODO (Phase: Authentication Implementation)
//
// This service manages the active user session after login.
// It decodes the JWT token, stores session data, and exposes it throughout the app.
//
// RESPONSIBILITIES:
//   1. Store and retrieve UserSession after successful login
//   2. Expose current user details (name, role, branchCode, OID, EID) to all components
//   3. Persist session to sessionStorage (or HttpOnly cookie if backend supports it)
//   4. Clear session on logout
//
// INTEGRATION POINTS:
//   - AuthService calls setSession() after login API returns token
//   - TenantInterceptor calls getCurrentOrgId() / getCurrentEntityId()
//   - PosComponent calls getCurrentBranchCode() instead of localStorage lookup
//   - Sidebar calls getCurrentUserName() / getRoleName() for display
//
// EXAMPLE IMPLEMENTATION:
//
// import { Injectable, signal, computed } from '@angular/core';
//
// @Injectable({ providedIn: 'root' })
// export class SessionService {
//   private _session = signal<UserSession | null>(null);
//
//   readonly currentUser = computed(() => this._session());
//   readonly isLoggedIn = computed(() => this._session() !== null);
//
//   setSession(user: UserSession): void {
//     this._session.set(user);
//     sessionStorage.setItem('pos_session', JSON.stringify(user));
//   }
//
//   clearSession(): void {
//     this._session.set(null);
//     sessionStorage.removeItem('pos_session');
//   }
//
//   restoreSession(): void {
//     const stored = sessionStorage.getItem('pos_session');
//     if (stored) this._session.set(JSON.parse(stored));
//   }
//
//   getCurrentOrgId(): string { return this._session()?.orgId ?? '1'; }
//   getCurrentEntityId(): string { return this._session()?.entityId ?? '1'; }
//   getCurrentBranchCode(): string { return this._session()?.branchCode ?? ''; }
//   getCurrentUserName(): string { return this._session()?.userName ?? 'Guest'; }
//   getRoleCode(): string { return this._session()?.roleCode ?? ''; }
// }

export {};
