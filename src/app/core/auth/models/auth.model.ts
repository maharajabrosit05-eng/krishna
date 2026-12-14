// ── auth.model.ts ─────────────────────────────────────────────────────────────
// TODO (Phase: Authentication Implementation)
//
// Define TypeScript interfaces for all auth-related data structures.
// These are the models that AuthService will use.

// ── Login Request ─────────────────────────────────────────────────────────────
// export interface LoginRequest {
//   username: string;       // Employee code or email
//   password: string;       // Plain password (HTTPS only)
//   orgId?: string;         // Optional: if multi-org login screen
// }

// ── Auth Token Response ───────────────────────────────────────────────────────
// export interface AuthToken {
//   accessToken: string;    // JWT access token (short-lived, e.g. 1 hour)
//   refreshToken: string;   // Refresh token (long-lived, e.g. 7 days)
//   expiresIn: number;      // Seconds until access token expires
//   tokenType: 'Bearer';
// }

// ── User Session ──────────────────────────────────────────────────────────────
// Full user profile decoded from JWT claims — available throughout app after login.
//
// export interface UserSession {
//   userId: string;
//   userName: string;
//   email: string;
//   roleCode: string;
//   roleName: string;
//   branchCode: string;    // Current branch (replaces DEFAULT_BRANCH_CODE constant)
//   branchName: string;
//   orgId: string;         // OID claim — used in TenantInterceptor
//   entityId: string;      // EID claim — used in TenantInterceptor
//   permissions: string[]; // List of allowed action codes (for fine-grained access)
// }

// ── Login Response ────────────────────────────────────────────────────────────
// export interface LoginResponse {
//   token: AuthToken;
//   user: UserSession;
// }

export {};
