// ── shared/pipes/ ─────────────────────────────────────────────────────────────
// TODO: Add reusable Angular pipes here as the project grows.
//
// PLANNED PIPES:
//
// currency-inr.pipe.ts
//   - Formats numbers as Indian Rupee currency (₹1,23,456.00)
//   - Usage in templates: {{ amount | currencyInr }}
//
// time-elapsed.pipe.ts
//   - Converts seconds to "MM:SS" format
//   - Usage: {{ elapsedSeconds | timeElapsed }}
//
// safe-html.pipe.ts
//   - Sanitizes HTML for safe rendering with DomSanitizer
//   - Usage: [innerHTML]="htmlContent | safeHtml"
//
// order-status-label.pipe.ts
//   - Maps ORDER_STATUS enum to display labels
//   - Usage: {{ order.Status | orderStatusLabel }}
//
// EXAMPLE PIPE TEMPLATE:
//
// import { Pipe, PipeTransform } from '@angular/core';
//
// @Pipe({ name: 'currencyInr', standalone: true })
// export class CurrencyInrPipe implements PipeTransform {
//   transform(value: number): string {
//     return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
//   }
// }
