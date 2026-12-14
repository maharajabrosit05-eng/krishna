import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '../../../core/auth/auth.service';

interface PrintItem {
  name: string;
  url: string;
  color: string;
  permKey: string;
  icon: SafeHtml;
}

interface PrintSection {
  title: string;
  color: string;
  gradient: string;
  headerIcon: SafeHtml;
  items: PrintItem[];
}

@Component({
  selector: 'app-print-receipt-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './print-receipt-settings.component.html',
  styleUrls: ['./print-receipt-settings.component.scss']
})
export class PrintReceiptSettingsComponent implements OnInit {
  public branchCode: string = '';
  public branchName: string = '';
  public searchQuery: string = '';
  public sections: PrintSection[] = [];

  constructor(
    private router: Router,
    private sanitizer: DomSanitizer,
    public authService: AuthService
  ) {
    const icWhite = (path: string) =>
      sanitizer.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5"
              stroke-linecap="round" stroke-linejoin="round" width="14" height="14">${path}</svg>`
      );

    const icColor = (color: string, path: string) =>
      sanitizer.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round" width="12" height="12">${path}</svg>`
      );

    this.sections = [
      {
        title: '1. Print & Receipt Templates',
        color: '#0891b2',
        gradient: 'linear-gradient(135deg, #06b6d4 0%, #0e7490 100%)',
        headerIcon: icWhite(`<rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/>`),
        items: [
          {
            name: '🎨 Print & Design Studio',
            url: '/print-studio',
            color: '#0284c7',
            permKey: 'SETTING_RECEIPT_TEMPLATE',
            icon: icColor('#0284c7', `<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.992 6.012 17.465 2 12 2z"/>`)
          },
          {
            name: 'Receipt Printer Setting',
            url: 'receipt-printer-setting',
            color: '#7c3aed',
            permKey: 'SETTING_RECEIPT_PRINTER_SETTING',
            icon: icColor('#7c3aed', `<rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/>`)
          },
          {
            name: 'KOT Printer Setting',
            url: 'kot-printer-setting',
            color: '#0891b2',
            permKey: 'SETTING_KOT_PRINTER_SETTING',
            icon: icColor('#0891b2', `<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>`)
          },
          {
            name: 'Token Print',
            url: 'token-print-setting',
            color: '#059669',
            permKey: 'SETTING_PAYMENT_TOKEN',
            icon: icColor('#059669', `<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`)
          }
        ]
      }
    ];
  }

  ngOnInit(): void {
    const sessionData = JSON.parse(localStorage.getItem('Login_Details') || '{}');
    this.branchCode = sessionData?.Branch_Code || '';
    this.branchName = sessionData?.Branch_Name || 'Vadapazhani';
  }

  get totalModulesCount(): number {
    return this.visibleSections.reduce((acc, sec) => acc + sec.items.length, 0);
  }

  get visibleSections(): PrintSection[] {
    const q = (this.searchQuery || '').trim().toLowerCase();

    return this.sections
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          if (item.permKey && !this.authService.hasPermission(item.permKey)) return false;
          if (!q) return true;
          return item.name.toLowerCase().includes(q);
        });

        return {
          ...sec,
          items: filteredItems
        };
      })
      .filter(sec => sec.items.length > 0);
  }

  getLightColor(color: string): string {
    return `color-mix(in srgb, ${color} 12%, transparent)`;
  }

  navigateTo(url: string): void {
    if (url.startsWith('/')) {
      this.router.navigate([url]);
    } else {
      this.router.navigate([`/settings/${url}`]);
    }
  }
}
