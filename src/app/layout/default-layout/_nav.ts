import { INavData } from '@coreui/angular';

// ===== SIDEBAR NAVIGATION DEFINITION =====
// Only contains real functional modules for this ERP.
export const navItems: INavData[] = [
  {
    name: 'Dashboard',
    url: '/dashboard',
    iconComponent: { name: 'cil-speedometer' }
  },
  {
    name: 'Pre-Order',
    url: '/pre-order',
    iconComponent: { name: 'cil-calendar' }
  },
  {
    name: 'Masters',
    url: '/masters',
    iconComponent: { name: 'cil-layers' }
  }
];

