import { Component, HostBinding, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { SidebarToggleService } from '../../services/sidebar-toggle.service';
import { AuthService } from '../../../core/auth/auth.service';
import { BranchSettingsService } from '../../../views/settings/branch-settings.service';
import { isPastFinancialYearSelected } from '../../../core/financial-year/financial-year.context';

/** Sidebar item id -> Control Panel "Sidebar Menu Access" field key */
const SIDEBAR_MENU_KEYS: Record<string, string> = {
  home: 'MENU_HOME',
  dashboard: 'MENU_DASHBOARD',
  pos: 'MENU_POS',
  pos_classic: 'MENU_CLASSIC_VIEW',
  masters: 'MENU_MASTERS',
  accounting: 'MENU_ACCOUNTING',
  reports: 'MENU_REPORTS',
  print_studio: 'MENU_PRINT_DESIGN',
  app_settings: 'MENU_APP_SETTINGS',
  control_panel: 'MENU_CONTROL_PANEL'
};

interface NavLink { label: string; url: string; icon: SafeHtml; }
interface NavItem {
  id: string;
  label: string;
  icon: SafeHtml;
  url?: string;
  children?: NavLink[];
  expanded?: boolean;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './app-sidebar.component.html',
  styleUrls: ['./app-sidebar.component.scss']
})
export class AppSidebarComponent implements OnInit {
  readonly sidebarToggleService = inject(SidebarToggleService);
  private authService = inject(AuthService);
  private branchSettingsService = inject(BranchSettingsService);

  isMobileView = false;

  navItems: NavItem[] = [];
  bellIcon!: SafeHtml;
  collapseIcon!: SafeHtml;
  expandIcon!: SafeHtml;
  chevronDownIcon!: SafeHtml;
  chevronUpIcon!: SafeHtml;

  constructor(private sanitizer: DomSanitizer, private router: Router) { }

  @HostBinding('class.mobile-open')
  get isMobileOpen() {
    return this.sidebarToggleService.isMobileOpen();
  }

  // ── Role-based Dynamic Navigation Filter ──
  get visibleNavItems(): NavItem[] {
    const isModern = this.branchSettingsService.isModernPosEnabled();
    const isClassic = this.branchSettingsService.isClassicPosEnabled();

    return this.navItems.filter(item => {
      // 1. Settings Toggle Check (Hides immediately from sidebar if turned OFF)
      if (item.id === 'pos' && !isModern) {
        return false;
      }
      if (item.id === 'pos_classic' && !isClassic) {
        return false;
      }

      // Old / closed financial year login -> view only, POS billing menu hide
      if ((item.id === 'pos' || item.id === 'pos_classic') && isPastFinancialYearSelected()) {
        return false;
      }

      // Control Panel -> Sidebar Menu Access set pannirundhaa adhu thaan final
      const menuKey = SIDEBAR_MENU_KEYS[item.id];
      if (menuKey) {
        const m = this.authService.menuAccess(menuKey);
        if (m !== null) return m;
      }

      // Control Panel & App Settings are EXCLUSIVELY visible to System Administrator
      if (item.id === 'control_panel' || item.id === 'app_settings') {
        return this.authService.isAdmin();
      }

      if (this.authService.isAdmin()) {
        return true;
      }

      if (item.id === 'dashboard') {
        return this.authService.canAccessCategory('DASHBOARD');
      }
      if (item.id === 'pos') {
        return this.authService.hasPermission('MODERN_POS') || this.authService.hasPermission('POS_MODERN_VIEW') || this.authService.hasPermission('POS');
      }
      if (item.id === 'pos_classic') {
        return this.authService.hasPermission('CLASSIC_POS') || this.authService.hasPermission('POS_CLASSIC_VIEW') || this.authService.hasPermission('BTN_CLASSIC_VIEW');
      }
      if (item.id === 'masters') {
        return this.authService.canAccessCategory('MASTERS');
      }
      if (item.id === 'reports') {
        return this.authService.canAccessCategory('REPORTS');
      }
      // Control Panel-la set pannadhu mattum: Accounting permission illana menu varaadhu
      if (item.id === 'accounting') {
        return this.authService.canAccessCategory('ACCOUNTING');
      }
      // Print & Design: Admin mattum (Control Panel-la idhukku permission illa)
      if (item.id === 'print_studio') {
        return false;
      }
      return true;
    });
  }

  ngOnInit() {
    this.checkMobileView();
    setTimeout(() => {
      this.navItems.forEach(item => {
        if (item.children && this.isChildActive(item)) {
          item.expanded = true;
        }
      });
    }, 0);
    const s = this.sanitizer;
    const ic = (p: string, size = 18) =>
      s.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="${size}" height="${size}">${p}</svg>`
      );

    this.collapseIcon = ic(`<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M14 9l-3 3 3 3"/>`, 15);
    this.expandIcon = ic(`<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M13 9l3 3-3 3"/>`, 15);
    this.chevronDownIcon = ic(`<polyline points="6 9 12 15 18 9"/>`, 14);
    this.chevronUpIcon = ic(`<polyline points="18 15 12 9 6 15"/>`, 14);
    this.bellIcon = ic(`<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>`);

    this.navItems = [
      {
        id: 'home', label: 'Home', url: '/home',
        icon: ic(`<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>`)
      },
      {
        id: 'dashboard', label: 'Dashboard', url: '/dashboard',
        icon: ic(`<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>`)
      },
      {
        id: 'pos', label: 'POS', url: '/pos',
        icon: ic(`<path d="M3 2h18l-2 7H5L3 2z"/><path d="M5 9l1 11h12l1-11"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>`)
      },
      {
        id: 'pos_classic', label: 'Classic View', url: '/pos/classic',
        icon: ic(`<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/>`)
      },
      {
        id: 'masters', label: 'Masters', url: '/masters',
        icon: ic(`<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>`)
      },
      {
        id: 'accounting', label: 'Accounting', url: '/accounting',
        icon: ic(`<rect x="2" y="3" width="20" height="18" rx="2"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="12" y2="15"/>`)
      },
      {
        id: 'reports', label: 'Reports', url: '/reports',
        icon: ic(`<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><circle cx="9" cy="9" r="1"/>`)
      },
      {
        id: 'print_studio', label: 'Print & Design', url: '/print-studio',
        icon: ic(`<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.992 6.012 17.465 2 12 2z"/>`)
      },
      {
        id: 'app_settings', label: 'App Settings', url: '/app-settings',
        icon: ic(`<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>`)
      },
      {
        id: 'control_panel', label: 'Control Panel', url: '/control-panel',
        icon: ic(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>`)
      }
    ];
  }

  get isCollapsed(): boolean {
    return this.sidebarToggleService.isCollapsed();
  }

  toggleCollapse() {
    this.sidebarToggleService.toggleCollapse();
    if (this.isCollapsed) {
      this.navItems.forEach(item => { if (item.children) item.expanded = false; });
    }
  }

  toggleGroup(item: NavItem) {
    item.expanded = !item.expanded;
  }

  goToHub(item: NavItem) {
    this.closeMobile();
    if (item.id === 'pos') {
      this.router.navigate(['/pos']);
    } else if (item.id === 'pos_classic') {
      this.router.navigate(['/pos/classic']);
    } else if (item.id === 'control_panel') {
      this.router.navigate(['/control-panel']);
    } else if (item.id === 'accounting') {
      this.router.navigate(['/accounting']);
    } else if (item.id === 'reports') {
      this.router.navigate(['/reports']);
    } else {
      this.router.navigate(['/masters']);
    }
  }

  isChildActive(item: NavItem): boolean {
    if (!item.children) return false;
    return item.children.some(c => this.router.url === c.url || this.router.url.startsWith(c.url + '/'));
  }

  closeMobile() {
    this.sidebarToggleService.closeMobile();
  }

  private checkMobileView() {
    this.isMobileView = typeof window !== 'undefined' && window.innerWidth < 992;
  }

  @HostListener('window:resize')
  onResize() {
    this.checkMobileView();
  }

  @HostListener('window:keydown.escape')
  onEscape() {
    if (this.sidebarToggleService.isMobileOpen()) {
      this.closeMobile();
    }
  }
}
