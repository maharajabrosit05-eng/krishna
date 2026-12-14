import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';

import { SubcategoryCard, RawSubcategoryCard } from './models/report-subcategories.model';
@Component({
  selector: 'app-report-subcategories',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './report-subcategories.component.html',
  styleUrls: ['./report-subcategories.component.scss']
})
export class ReportSubcategoriesComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);

  categoryCode: string = '';
  categoryTitle: string = '';
  subcategories: SubcategoryCard[] = [];

  private subscriptions = new Subscription();
  private allSubcategories: Record<string, { title: string, cards: RawSubcategoryCard[] }> = {};

  ngOnInit() {
    this.initConfigs();

    this.subscriptions.add(
      this.route.params.subscribe(params => {
        this.categoryCode = params['category'] || '';
        this.loadSubcategories();
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  private initConfigs() {
    this.allSubcategories = {
      sales: {
        title: 'Sales Summary Reports',
        cards: [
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
          },
          {
            id: 'hourly-trend',
            name: 'Hourly Sales',
            borderColor: '#ca8a04',
            gradient: 'linear-gradient(145deg, #eab308, #a16207)',
            svgPath: `<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`
          },
          {
            id: 'table-revenue',
            name: 'Table-wise Revenue',
            borderColor: '#7e22ce',
            gradient: 'linear-gradient(145deg, #a855f7, #7e22ce)',
            svgPath: `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/>`
          }
        ]
      },
      payment: {
        title: 'Payment Performance Reports',
        cards: [
          {
            id: 'collection',
            name: 'Payment Collection Log',
            borderColor: '#7c3aed',
            gradient: 'linear-gradient(145deg, #8b5cf6, #6d28d9)',
            svgPath: `<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/><line x1="5" y1="15" x2="9" y2="15"/>`
          },
          {
            id: 'mode-breakup',
            name: 'Payment Mode Breakup',
            borderColor: '#0f766e',
            gradient: 'linear-gradient(145deg, #14b8a6, #0f766e)',
            svgPath: `<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>`
          }
        ]
      },
      operations: {
        title: 'Kitchen & Table Operations',
        cards: [
          {
            id: 'kot-pending',
            name: 'Pending KOT Orders',
            borderColor: '#0891b2',
            gradient: 'linear-gradient(145deg, #06b6d4, #0e7490)',
            svgPath: `<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>`
          },
          {
            id: 'kot-status',
            name: 'KOT Status Audit',
            borderColor: '#be185d',
            gradient: 'linear-gradient(145deg, #ec4899, #9d174d)',
            svgPath: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>`
          }
        ]
      },
      finance: {
        title: 'Finance & Compliance Reports',
        cards: [
          {
            id: 'gst',
            name: 'GST Report',
            borderColor: '#be185d',
            gradient: 'linear-gradient(145deg, #ec4899, #9d174d)',
            svgPath: `<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`
          },
          {
            id: 'gst-monthly',
            name: 'Monthly Sales GST Summary',
            borderColor: '#2563eb',
            gradient: 'linear-gradient(145deg, #3b82f6, #1d4ed8)',
            svgPath: `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="7" y1="15" x2="7" y2="19"/><line x1="12" y1="13" x2="12" y2="19"/><line x1="17" y1="16" x2="17" y2="19"/>`
          },
          {
            id: 'gst-invoice',
            name: 'Sales GST Invoice Report',
            borderColor: '#0891b2',
            gradient: 'linear-gradient(145deg, #06b6d4, #0e7490)',
            svgPath: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>`
          },
          {
            id: 'gst-breakup',
            name: 'Sales GST % Break Up Report',
            borderColor: '#7c3aed',
            gradient: 'linear-gradient(145deg, #8b5cf6, #6d28d9)',
            svgPath: `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/><line x1="15" y1="21" x2="15" y2="9"/>`
          },
          {
            id: 'gst-hsn',
            name: 'HSN Sales Details (GSTR-1)',
            borderColor: '#059669',
            gradient: 'linear-gradient(145deg, #10b981, #047857)',
            svgPath: `<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>`
          },
          {
            id: 'gst',
            name: 'GST Tax Summary Report',
            borderColor: '#be185d',
            gradient: 'linear-gradient(145deg, #ec4899, #9d174d)',
            svgPath: `<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`
          },
          {
            id: 'sales-trim',
            name: 'Turnover Adjustment',
            borderColor: '#6366f1',
            gradient: 'linear-gradient(145deg, #818cf8, #4f46e5)',
            svgPath: `<circle cx="12" cy="12" r="10"/><path d="m16 12-4-4-4 4"/><path d="M12 16V8"/>`
          }
        ]
      },
      exception: {
        title: 'Exception Auditing Reports',
        cards: [
          {
            id: 'cancelled-bills',
            name: 'Cancelled Bills Report',
            borderColor: '#dc2626',
            gradient: 'linear-gradient(145deg, #f87171, #dc2626)',
            svgPath: `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>`
          }
        ]
      },
      inventory: {
        title: 'Inventory & Stock Reports',
        cards: [
          {
            id: 'stock-summary',
            name: 'Stock Summary',
            borderColor: '#0284c7',
            gradient: 'linear-gradient(145deg, #38bdf8, #0284c7)',
            svgPath: `<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>`
          },
          {
            id: 'stock-datewise',
            name: 'Stock Date Wise Report',
            borderColor: '#2563eb',
            gradient: 'linear-gradient(145deg, #3b82f6, #1d4ed8)',
            svgPath: `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`
          },
          {
            id: 'stock-detailed',
            name: 'Stock Detailed Report',
            borderColor: '#7c3aed',
            gradient: 'linear-gradient(145deg, #8b5cf6, #6d28d9)',
            svgPath: `<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>`
          },
          {
            id: 'stock-report',
            name: 'Stock Report (Status)',
            borderColor: '#059669',
            gradient: 'linear-gradient(145deg, #10b981, #047857)',
            svgPath: `<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>`
          },
          {
            id: 'stock-group',
            name: 'Group Wise Valuation',
            borderColor: '#d97706',
            gradient: 'linear-gradient(145deg, #f59e0b, #b45309)',
            svgPath: `<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>`
          },
          {
            id: 'stock-supplier',
            name: 'Supplier Wise Inventory',
            borderColor: '#0f766e',
            gradient: 'linear-gradient(145deg, #14b8a6, #0f766e)',
            svgPath: `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`
          },
          {
            id: 'stock-reorder',
            name: 'ReOrder Wise Deficits',
            borderColor: '#ea580c',
            gradient: 'linear-gradient(145deg, #f97316, #c2410c)',
            svgPath: `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>`
          },
          {
            id: 'stock-reorder-product',
            name: 'Reorder Product Planning',
            borderColor: '#dc2626',
            gradient: 'linear-gradient(145deg, #ef4444, #b91c1c)',
            svgPath: `<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>`
          }
        ]
      }
    };
  }

  private loadSubcategories() {
    const config = this.allSubcategories[this.categoryCode];
    if (config) {
      this.categoryTitle = config.title;
      const ic = (path: string) =>
        this.sanitizer.bypassSecurityTrustHtml(
          `<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" width="28" height="28">${path}</svg>`
        );
      
      this.subcategories = config.cards.map(c => ({
        id: c.id,
        name: c.name,
        gradient: c.gradient,
        borderColor: c.borderColor,
        icon: ic(c.svgPath)
      }));
    } else {
      this.categoryTitle = 'Subcategories';
      this.subcategories = [];
    }
  }

  navigateToReport(subId: string) {
    this.router.navigate([`/reports/${this.categoryCode}/${subId}`]);
  }
}
