import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { SubcategoryCard, RawSubcategoryCard } from './models/sales-subcategories.model';
@Component({
  selector: 'app-sales-subcategories',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './sales-subcategories.component.html',
  styleUrls: ['./sales-subcategories.component.scss']
})
export class SalesSubcategoriesComponent {
  subcategories: SubcategoryCard[];

  constructor(private router: Router, private sanitizer: DomSanitizer) {
    const ic = (path: string) =>
      sanitizer.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" width="28" height="28">${path}</svg>`
      );

    const raw: RawSubcategoryCard[] = [
      {
        id: 'day-summary',
        name: 'Day Summary Report',
        borderColor: '#2563eb',
        gradient: 'linear-gradient(145deg, #3b82f6, #1d4ed8)',
        svgPath: `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`
      },
      {
        id: 'bill-wise',
        name: 'Bill-wise Report',
        borderColor: '#7c3aed',
        gradient: 'linear-gradient(145deg, #8b5cf6, #6d28d9)',
        svgPath: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>`
      },
      {
        id: 'item-wise',
        name: 'Item-wise Sales',
        borderColor: '#0891b2',
        gradient: 'linear-gradient(145deg, #06b6d4, #0e7490)',
        svgPath: `<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>`
      },
      {
        id: 'category-wise',
        name: 'Category-wise Sales',
        borderColor: '#be185d',
        gradient: 'linear-gradient(145deg, #ec4899, #9d174d)',
        svgPath: `<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>`
      },
      {
        id: 'order-type',
        name: 'Order Type Split',
        borderColor: '#ea580c',
        gradient: 'linear-gradient(145deg, #fb923c, #c2410c)',
        svgPath: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>`
      },
      {
        id: 'top-products',
        name: 'Top 10 Products',
        borderColor: '#15803d',
        gradient: 'linear-gradient(145deg, #22c55e, #15803d)',
        svgPath: `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`
      }
    ];

    this.subcategories = raw.map(m => ({
      id: m.id,
      name: m.name,
      gradient: m.gradient,
      borderColor: m.borderColor,
      icon: ic(m.svgPath)
    }));
  }

  navigateToReport(subId: string) {
    this.router.navigate([`/reports/sales/${subId}`]);
  }
}
