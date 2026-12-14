// ── shared/utils/date.util.ts ─────────────────────────────────────────────────
// TODO: Centralize all date formatting/parsing utility functions here.
//
// RATIONALE:
//   Currently, `formatDate(date: Date): string` is duplicated in:
//     - dashboard.component.ts (lines ~193–203)
//     - pos.component.ts (uses inline date manipulation)
//     - various master components
//
//   Moving these to a shared utility file means: fix once, works everywhere.
//
// PLANNED UTILITY FUNCTIONS:
//
// /**
//  * Formats a Date to 'YYYY-MM-DD' string (API-compatible date format).
//  * Replaces the duplicated formatDate() in dashboard.component.ts.
//  */
// export function formatDateToApi(date: Date): string {
//   const d = new Date(date);
//   const month = String(d.getMonth() + 1).padStart(2, '0');
//   const day = String(d.getDate()).padStart(2, '0');
//   return `${d.getFullYear()}-${month}-${day}`;
// }
//
// /**
//  * Parses API datetime string ('YYYY-MM-DD HH:mm:ss' or ISO) to Date object.
//  * Replaces parseCreatedTime() in pos.component.ts.
//  */
// export function parseApiDateTime(dateTimeStr: string): Date { ... }
//
// /**
//  * Formats seconds as 'MM:SS / Total:SS' for kitchen timer display.
//  * Replaces formatElapsedTimer() in pos.component.ts.
//  */
// export function formatElapsedTimer(seconds: number, limitSeconds: number = 180): string { ... }
//
// /**
//  * Returns start-of-month Date for the given date.
//  */
// export function startOfMonth(date: Date): Date { ... }
//
// /**
//  * Returns true if a date is within the current month.
//  */
// export function isCurrentMonth(date: Date): boolean { ... }

export {};
