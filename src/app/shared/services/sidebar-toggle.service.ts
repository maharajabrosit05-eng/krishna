import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class SidebarToggleService {
  isMobileOpen = signal<boolean>(false);
  isCollapsed = signal<boolean>(false);

  toggle() {
    if (typeof window !== 'undefined' && window.innerWidth < 992) {
      this.isMobileOpen.update(v => !v);
    } else {
      this.isCollapsed.update(v => !v);
    }
  }

  toggleMobile() {
    this.isMobileOpen.update(v => !v);
  }

  closeMobile() {
    this.isMobileOpen.set(false);
  }

  openMobile() {
    this.isMobileOpen.set(true);
  }

  toggleCollapse() {
    this.isCollapsed.update(v => !v);
  }

  setCollapsed(collapsed: boolean) {
    this.isCollapsed.set(collapsed);
  }
}
