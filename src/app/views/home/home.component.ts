import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { BranchService } from '../masters/branch/branch.service';
import { BranchSettingsService } from '../settings/branch-settings.service';
import { isPastFinancialYearSelected } from '../../core/financial-year/financial-year.context';

/**
 * Login aanadhum varra Home page:
 *  - Branch name + address
 *  - POS View / Classic View select (Control Panel permission + branch setting padi)
 *  - Sidebar layout-kulla (Dashboard idathula) varum
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private auth = inject(AuthService);
  private branchService = inject(BranchService);
  private branchSettings = inject(BranchSettingsService);
  private cdr = inject(ChangeDetectorRef);

  branchName = '';
  branchAddress = '';
  branchPhone = '';
  employeeName = '';
  roleName = '';
  counterName = '';
  now = new Date();
  private clock: any = null;

  canModern = false;
  canClassic = false;
  canDashboard = false;
  isPastFy = false;

  ngOnInit(): void {
    const u = this.auth.currentUser;
    this.employeeName = u?.EmployeeName || u?.UserName || 'Staff';
    this.roleName = (u?.RoleName || '').toUpperCase();
    this.branchName = u?.BranchName || '';
    const tillName = localStorage.getItem('Till_Name') || '';
    this.counterName = tillName && tillName !== localStorage.getItem('Till_Code') ? tillName : '';

    const bCode = this.auth.branchCode || undefined;
    const isAdmin = this.auth.isAdmin();
    this.isPastFy = isPastFinancialYearSelected();
    // Control Panel "Sidebar Menu Access" set pannirundhaa adhu; illana pazhaya POS permission
    const mPos = this.auth.menuAccess('MENU_POS');
    const mClassic = this.auth.menuAccess('MENU_CLASSIC_VIEW');
    this.canModern = !this.isPastFy && this.branchSettings.isModernPosEnabled(bCode)
      && (mPos !== null ? mPos : (isAdmin || this.auth.hasPermission('POS_MODERN_VIEW') || this.auth.hasPermission('MODERN_POS')));
    this.canClassic = !this.isPastFy && this.branchSettings.isClassicPosEnabled(bCode)
      && (mClassic !== null ? mClassic : (isAdmin || this.auth.hasPermission('POS_CLASSIC_VIEW') || this.auth.hasPermission('CLASSIC_POS')));
    this.canDashboard = isAdmin || this.auth.canAccessCategory('DASHBOARD');

    this.loadBranch(bCode);
    this.clock = setInterval(() => { this.now = new Date(); this.cdr.markForCheck(); }, 30000);
  }

  ngOnDestroy(): void {
    if (this.clock) clearInterval(this.clock);
  }

  private loadBranch(code?: string): void {
    if (!code) return;
    this.branchService.getBranchByCode(code).subscribe({
      next: (res: any) => {
        const d = res?.data;
        const b = Array.isArray(d) ? d[0] : d;
        if (!b) return;
        this.branchName = b.Branch_Name || this.branchName;
        const parts = [b.Address, b.City, b.State_Name, b.Pin_Code]
          .map((x: any) => String(x || '').trim()).filter((x: string) => !!x);
        this.branchAddress = parts.join(', ');
        this.branchPhone = String(b.Phone_No || b.Mobile_No || '').trim();
        this.cdr.detectChanges();
      },
      error: () => { }
    });
  }

  get greeting(): string {
    const h = this.now.getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  openPos(mode: 'modern' | 'classic'): void {
    if (mode === 'modern' && !this.canModern) return;
    if (mode === 'classic' && !this.canClassic) return;
    try { localStorage.setItem('smart_pos_view_mode', mode); } catch { }
    this.router.navigateByUrl(mode === 'classic' ? '/pos/classic' : '/pos');
  }

  openDashboard(): void {
    this.router.navigateByUrl('/dashboard');
  }
}
