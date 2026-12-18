import { CanActivateFn, Router } from '@angular/router';
import { isPastFinancialYearSelected } from '../financial-year/financial-year.context';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';
import { BranchSettingsService } from '../../views/settings/branch-settings.service';

export const authGuard: CanActivateFn = (route, state) => {
  const router = inject(Router);
  const authService = inject(AuthService);
  const branchSettingsService = inject(BranchSettingsService);

  // 1. Unauthenticated check
  if (!authService.isAuthenticated()) {
    router.navigate(['/login'], { queryParams: { returnUrl: state.url } });
    return false;
  }

  const targetUrl = (state.url || '').toLowerCase().split('?')[0];

  // Home page: login aana ellaarukkum (POS / Classic select)
  if (targetUrl === '/home' || targetUrl.startsWith('/home/')) {
    return true;
  }
  const isModernEnabled = branchSettingsService.isModernPosEnabled();
  const isClassicEnabled = branchSettingsService.isClassicPosEnabled();

  // Smart fallback route provider
  const getFallbackRoute = (): string => {
    if (isModernEnabled && (authService.isAdmin() || authService.hasPermission('POS_MODERN_VIEW') || authService.hasPermission('MODERN_POS'))) return '/pos';
    if (isClassicEnabled && (authService.isAdmin() || authService.hasPermission('POS_CLASSIC_VIEW') || authService.hasPermission('CLASSIC_POS'))) return '/pos/classic';
    if (authService.isAdmin() || authService.canAccessCategory('DASHBOARD')) return '/dashboard';
    if (authService.isAdmin() || authService.canAccessCategory('MASTERS')) return '/masters';
    if (authService.isAdmin() || authService.canAccessCategory('REPORTS')) return '/reports';
    if (authService.isAdmin()) return '/control-panel';
    return '/home';
  };

  // 1b. Old / closed financial year login -> view only. POS billing block
  //     (bill pottaa innaikku date-la, current FY-la thaan save aagum - adhanaala anumadhi illa)
  if (targetUrl.startsWith('/pos') && isPastFinancialYearSelected()) {
    if (authService.isAdmin() || authService.canAccessCategory('DASHBOARD')) {
      router.navigateByUrl('/dashboard');
    } else if (authService.canAccessCategory('REPORTS')) {
      router.navigateByUrl('/reports');
    } else {
      router.navigateByUrl('/login');
    }
    return false;
  }

  // 1c. Control Panel -> Sidebar Menu Access (set pannirundhaa adhu thaan final)
  if (!authService.isAdmin()) {
    const menuKey =
      (targetUrl === '/pos' || targetUrl === '/pos/') ? 'MENU_POS'
      : targetUrl.startsWith('/pos/classic') ? 'MENU_CLASSIC_VIEW'
      : targetUrl.startsWith('/dashboard') ? 'MENU_DASHBOARD'
      : targetUrl.startsWith('/masters') ? 'MENU_MASTERS'
      : targetUrl.startsWith('/accounting') ? 'MENU_ACCOUNTING'
      : targetUrl.startsWith('/reports') ? 'MENU_REPORTS'
      : targetUrl.startsWith('/print-studio') ? 'MENU_PRINT_DESIGN'
      : targetUrl.startsWith('/app-settings') ? 'MENU_APP_SETTINGS'
      : targetUrl.startsWith('/control-panel') ? 'MENU_CONTROL_PANEL'
      : '';
    const m = menuKey ? authService.menuAccess(menuKey) : null;
    if (m === false) {
      router.navigateByUrl('/home');
      return false;
    }
    if (m === true) {
      if (menuKey === 'MENU_POS') { if (isModernEnabled) return true; }
      else if (menuKey === 'MENU_CLASSIC_VIEW') { if (isClassicEnabled) return true; }
      else if (!targetUrl.startsWith('/masters/counter')) { return true; }
    }
  }

  // 2. POS Modern View Check (Blocks direct URL entry to /pos if disabled in settings)
  if (targetUrl === '/pos' || targetUrl === '/pos/') {
    if (!isModernEnabled) {
      const fallback = getFallbackRoute();
      router.navigateByUrl(fallback !== '/pos' ? fallback : '/dashboard');
      return false;
    }
    if (!authService.isAdmin()) {
      const hasModern = authService.hasPermission('POS_MODERN_VIEW') || authService.hasPermission('MODERN_POS');
      if (!hasModern) {
        const fallback = getFallbackRoute();
        router.navigateByUrl(fallback !== '/pos' ? fallback : '/dashboard');
        return false;
      }
    }
    return true;
  }

  // 3. POS Classic View Check (Blocks direct URL entry to /pos/classic if disabled in settings)
  if (targetUrl.startsWith('/pos/classic')) {
    if (!isClassicEnabled) {
      const fallback = getFallbackRoute();
      router.navigateByUrl(fallback !== '/pos/classic' ? fallback : '/dashboard');
      return false;
    }
    if (!authService.isAdmin()) {
      const hasClassic = authService.hasPermission('POS_CLASSIC_VIEW') || authService.hasPermission('CLASSIC_POS');
      if (!hasClassic) {
        const fallback = getFallbackRoute();
        router.navigateByUrl(fallback !== '/pos/classic' ? fallback : '/dashboard');
        return false;
      }
    }
    return true;
  }

  // 3b. Counter Master Check (Blocks direct URL entry to /masters/counter if disabled in settings)
  if (targetUrl.startsWith('/masters/counter')) {
    if (!branchSettingsService.isCounterShiftSessionEnabled()) {
      router.navigateByUrl('/masters');
      return false;
    }
  }

  // 4. Admin has full access to all other screens
  if (authService.isAdmin()) {
    return true;
  }

  // 4b. App Settings - Admin mattum (non-admin direct URL type pannaalum block)
  if (targetUrl.startsWith('/app-settings')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  // 5. Dynamic Category Checks
  if (targetUrl.startsWith('/dashboard') && !authService.canAccessCategory('DASHBOARD')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  if (targetUrl.startsWith('/masters') && !authService.canAccessCategory('MASTERS')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  if (targetUrl.startsWith('/accounting') && !authService.canAccessCategory('ACCOUNTING')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  // Print & Design: Admin mattum
  if (targetUrl.startsWith('/print-studio')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  if (targetUrl.startsWith('/reports') && !authService.canAccessCategory('REPORTS')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  if (targetUrl.startsWith('/settings') && !targetUrl.includes('kds-display') && !authService.canAccessCategory('SETTINGS')) {
    router.navigateByUrl(getFallbackRoute());
    return false;
  }

  return true;
};
