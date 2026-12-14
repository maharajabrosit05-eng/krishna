import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

export interface InventoryCard {
  name: string;
  url: string;
  gradient: string;
  borderColor: string;
  icon: SafeHtml;
  description?: string;
}

interface RawInventoryCard {
  name: string;
  url: string;
  gradient: string;
  borderColor: string;
  svgPath: string;
  description?: string;
}

@Component({
  selector: 'app-inventory-hub',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './inventory-hub.component.html',
  styleUrls: ['./inventory-hub.component.scss']
})
export class InventoryHubComponent {
  cards: InventoryCard[] = [];

  constructor(private router: Router, private sanitizer: DomSanitizer) {
    const ic = (path: string) =>
      sanitizer.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" width="28" height="28">${path}</svg>`
      );

    const raw: RawInventoryCard[] = [
      {
        name: 'Suppliers',
        url: '/inventory/supplier',
        borderColor: '#2563eb',
        gradient: 'linear-gradient(145deg, #3b82f6, #1d4ed8)',
        svgPath: `<rect x="1" y="3" width="15" height="13" rx="1.5"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                  <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>`
      },
      {
        name: 'Purchase Inward',
        url: '/inventory/purchase',
        borderColor: '#0891b2',
        gradient: 'linear-gradient(145deg, #06b6d4, #0891b2)',
        svgPath: `<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>`
      }
      /*
      // --- Temporarily Hidden Modules (Preserved for future activation) ---
      {
        name: 'Raw Materials',
        url: '/inventory/raw-material',
        borderColor: '#7c3aed',
        gradient: 'linear-gradient(145deg, #8b5cf6, #6d28d9)',
        svgPath: `<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>`
      },
      {
        name: 'Raw Categories',
        url: '/inventory/raw-category',
        borderColor: '#9333ea',
        gradient: 'linear-gradient(145deg, #a855f7, #7e22ce)',
        svgPath: `<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
                  <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>`
      },
      {
        name: 'Recipe (BOM)',
        url: '/inventory/recipe',
        borderColor: '#ea580c',
        gradient: 'linear-gradient(145deg, #f97316, #ea580c)',
        svgPath: `<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                  <line x1="9" y1="7" x2="15" y2="7"/><line x1="9" y1="11" x2="13" y2="11"/>`
      },
      {
        name: 'Production Batch',
        url: '/inventory/production',
        borderColor: '#059669',
        gradient: 'linear-gradient(145deg, #10b981, #047857)',
        svgPath: `<path d="M6 13.87A8 8 0 0 1 17.91 8.5"/><path d="M6 19v-4"/><path d="M18 19v-4"/>
                  <circle cx="12" cy="7" r="4"/><path d="M2 19h20"/>`
      },
      {
        name: 'Wastage Entry',
        url: '/inventory/wastage',
        borderColor: '#e11d48',
        gradient: 'linear-gradient(145deg, #f43f5e, #e11d48)',
        svgPath: `<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                  <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>`
      },
      {
        name: 'Stock Adjustment',
        url: '/inventory/adjustment',
        borderColor: '#d97706',
        gradient: 'linear-gradient(145deg, #f59e0b, #d97706)',
        svgPath: `<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>
                  <line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>
                  <line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
                  <line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>`
      },
      {
        name: 'Stock Ledger',
        url: '/inventory/stock-ledger',
        borderColor: '#4f46e5',
        gradient: 'linear-gradient(145deg, #6366f1, #4338ca)',
        svgPath: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>
                  <line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>`
      },
      {
        name: 'Low Stock Alerts',
        url: '/inventory/alerts',
        borderColor: '#dc2626',
        gradient: 'linear-gradient(145deg, #dc2626, #991b1b)',
        svgPath: `<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                  <path d="M13.73 21a2 2 0 0 1-3.46 0"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="17" r=".5"/>`
      },
      {
        name: 'Stock Valuation',
        url: '/inventory/valuation',
        borderColor: '#16a34a',
        gradient: 'linear-gradient(145deg, #16a34a, #15803d)',
        svgPath: `<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`
      }
      */
    ];

    this.cards = raw.map(r => ({
      name: r.name,
      url: r.url,
      gradient: r.gradient,
      borderColor: r.borderColor,
      icon: ic(r.svgPath),
      description: r.description
    }));
  }

  navigateTo(url: string) {
    this.router.navigate([url]);
  }
}
