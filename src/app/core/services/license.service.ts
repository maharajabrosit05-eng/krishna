// ── license.service.ts ────────────────────────────────────────────────────────
// TODO (Phase: SaaS / Multi-Tenant Implementation)
//
// This service handles license validation and subscription management
// for multi-restaurant SaaS deployment.
//
// RESPONSIBILITIES:
//   1. Validate activation key on first launch
//   2. Check subscription status (active/expired/trial)
//   3. Enforce plan-based feature access (e.g., KDS only on Pro plan)
//   4. Show license expiry warnings
//   5. Block access when subscription expires
//
// PLANNED FEATURES:
//   - Online license check: GET /api/license/validate?key=XXX
//   - Offline grace period: allow N days if license server unreachable
//   - Plan tiers: Basic (single branch), Pro (multi-branch + KDS), Enterprise
//   - Feature flags per plan (enableKDS, enableMultiBranch, enableReports, etc.)
//
// EXAMPLE IMPLEMENTATION:
//
// export type PlanTier = 'basic' | 'pro' | 'enterprise';
//
// export interface LicenseInfo {
//   key: string;
//   restaurantName: string;
//   plan: PlanTier;
//   expiresOn: Date;
//   maxBranches: number;
//   features: string[];   // e.g. ['kds', 'multi-branch', 'reports']
// }
//
// @Injectable({ providedIn: 'root' })
// export class LicenseService {
//   private licenseInfo = signal<LicenseInfo | null>(null);
//
//   validateLicense(key: string): Observable<LicenseInfo> { ... }
//   isFeatureEnabled(featureCode: string): boolean { ... }
//   getDaysUntilExpiry(): number { ... }
//   isExpired(): boolean { ... }
//   getCurrentPlan(): PlanTier { ... }
// }

export {};
