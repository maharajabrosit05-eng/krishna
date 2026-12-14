import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FeatureAccessService } from '../../../core/services/feature-access.service';
import { AuthService } from '../../../core/auth/auth.service';

interface SettingItem {
  name: string;
  url: string;
  color: string;
  icon: SafeHtml;
}

interface SettingSection {
  title: string;
  color: string;
  gradient: string;
  headerIcon: SafeHtml;
  items: SettingItem[];
}

@Component({
  selector: 'app-settings-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './settings-hub.component.html',
  styleUrls: ['./settings-hub.component.scss']
})
export class SettingsHubComponent {
  public searchQuery: string = '';
  public sections: SettingSection[] = [];
  public authService = inject(AuthService);
  private featureAccessService = inject(FeatureAccessService);

  goBack(): void {
    if (this.authService.isAdmin()) {
      this.router.navigate(['/dashboard']);
    } else {
      this.router.navigate(['/pos']);
    }
  }

  constructor(private router: Router, private sanitizer: DomSanitizer) {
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
        title: '1. System & POS Settings',
        color: '#0284c7',
        gradient: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
        headerIcon: icWhite(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>`),
        items: [
          {
            name: 'Business Configuration',
            url: 'billing-settings',
            color: '#7c3aed',
            icon: icColor('#7c3aed', `<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`)
          },
          // Commented out Print & Receipt Settings page entry
          // {
          //   name: 'Print & Receipt',
          //   url: 'print-receipt-settings',
          //   color: '#0891b2',
          //   icon: icColor('#0891b2', `<rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/>`)
          // },
          {
            name: 'Display & UI',
            url: 'display-settings',
            color: '#4338ca',
            icon: icColor('#4338ca', `<rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>`)
          }
        ]
      }
    ];
  }

  get totalModulesCount(): number {
    return this.visibleSections.reduce((acc, sec) => acc + sec.items.length, 0);
  }

  get visibleSections(): SettingSection[] {
    const q = (this.searchQuery || '').trim().toLowerCase();

    return this.sections
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          const allowed = this.featureAccessService.canAccessSetting(item.url);
          if (!allowed) return false;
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
    this.router.navigate([`/settings/${url}`]);
  }
}
