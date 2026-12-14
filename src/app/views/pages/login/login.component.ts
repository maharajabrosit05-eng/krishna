import { Component, OnInit, inject, ChangeDetectorRef, HostListener } from '@angular/core';
import { isPastFinancialYearSelected } from '../../../core/financial-year/financial-year.context';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { ToastService } from '../../../shared/services/toast.service';
import { AuthService } from '../../../core/auth/auth.service';
import { AppSettingsService } from '../../app-settings/app-settings.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule
  ]
})
export class LoginComponent implements OnInit {
  private http = inject(HttpClient);
  private router = inject(Router);
  private authService = inject(AuthService);
  private appSettingsService = inject(AppSettingsService);
  private toastService = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  username = '';
  password = '';
  selectedBranch = '';
  branches: any[] = [];
  loadingBranches = false;
  /** Branch list endha username-ku load aachu (same username-ku thirumba call vendaam) */
  private branchesLoadedFor = '';
  /** Branch list load aagumbodhu Enter / Login click pannaa, load mudinjadhum auto login */
  private pendingSubmit = false;
  private usernameDebounce: any = null;

  selectedFinancialYear = '';
  financialYears: any[] = [];
  loadingFinancialYears = false;

  loading = false;

  // Premium UI & Custom Dropdown States
  isBranchDropdownOpen = false;
  isFinancialYearDropdownOpen = false;
  passwordVisible = false;
  rememberMe = true;
  branchFocused = false;
  financialYearFocused = false;
  usernameFocused = false;
  passwordFocused = false;
  
  branchError = '';
  financialYearError = '';
  usernameError = '';
  passwordError = '';
  formError = '';
  shakeCard = false;

  get selectedBranchDisplayName(): string {
    const b = this.branches.find(x => x.Branch_Code === this.selectedBranch);
    if (b) return b.Restaurant_Name || b.Branch_Name;
    if (this.loadingBranches) return 'Loading branches…';
    if (!(this.username || '').trim()) return '-- Enter username first --';
    return '-- Select Outlet / Branch --';
  }

  get selectedFinancialYearDisplayName(): string {
    const fy = this.financialYears.find(f => (f.FinancialYear || f.financialYear) === this.selectedFinancialYear);
    if (!fy) return '-- Select Financial Year --';
    const status = (fy.fStatus || '').toUpperCase() === 'A' ? '✓ (Active)' : '(Closed)';
    return `${fy.FinancialYear || fy.financialYear} ${status}`;
  }

  toggleBranchDropdown(event: MouseEvent): void {
    event.stopPropagation();
    this.isFinancialYearDropdownOpen = false;
    this.isBranchDropdownOpen = !this.isBranchDropdownOpen;
    this.branchFocused = this.isBranchDropdownOpen;
  }

  /**
   * App Settings -> General -> "Show all financial years"
   *  OFF -> API current FY mattum anuppum -> dropdown illa, plain text
   *  ON  -> ella FY -> dropdown (Closed year-um select pannalaam)
   */
  get showFinancialYearDropdown(): boolean {
    return this.financialYears.length > 1;
  }

  toggleFinancialYearDropdown(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.showFinancialYearDropdown) return;
    this.isBranchDropdownOpen = false;
    this.isFinancialYearDropdownOpen = !this.isFinancialYearDropdownOpen;
    this.financialYearFocused = this.isFinancialYearDropdownOpen;
  }

  selectBranch(b: any, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.selectedBranch = b.Branch_Code;
    this.isBranchDropdownOpen = false;
    this.branchFocused = false;
    this.branchError = '';
    this.onBranchChange();
  }

  selectFinancialYear(fy: any, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    // Closed year-um select panni login pannalaam (Show all financial years ON-aa irundha mattum list-la varum)
    this.selectedFinancialYear = fy.FinancialYear || fy.financialYear;
    this.isFinancialYearDropdownOpen = false;
    this.financialYearFocused = false;
    this.financialYearError = '';
    this.onFinancialYearChange();
  }

  togglePasswordVisibility(event?: Event): void {
    if (event) {
      // mousedown event: prevent focus from leaving the password input
      event.preventDefault();
      event.stopPropagation();
    }
    this.passwordVisible = !this.passwordVisible;
    this.cdr.detectChanges();
  }

  onUsernameEnter(event: Event): void {
    event.preventDefault();
    const pwdInput = document.querySelector<HTMLInputElement>('input[name="password"]');
    if (pwdInput) {
      pwdInput.focus();
      pwdInput.select();
    }
  }

  onPasswordEnter(event: Event, form: any): void {
    event.preventDefault();
    this.onSubmit(form);
  }

  @HostListener('document:click')
  closeDropdowns(): void {
    this.isBranchDropdownOpen = false;
    this.isFinancialYearDropdownOpen = false;
    this.branchFocused = false;
    this.financialYearFocused = false;
  }

  ngOnInit(): void {
    localStorage.removeItem('POS_HELD_ORDERS');
    localStorage.removeItem('smart_pos_global_enable_counter_shift_session');
    if (localStorage.getItem('Till_Code') === 'C0000' || localStorage.getItem('Till_Name') === 'Direct Counter') {
      localStorage.removeItem('Till_Code');
      localStorage.removeItem('Till_Name');
      localStorage.removeItem('Shift_Code');
      localStorage.removeItem('active_shift_id');
    }
    // Branch list username type pannadhum load aagum (Admin -> ella branch, matha users -> avanga branch)
    this.loadFinancialYears();
  }

  loadFinancialYears(branchCode?: string): void {
    const bc = (branchCode || '').trim();
    this.fyLoadedForBranch = bc || null;
    const prevSelected = this.selectedFinancialYear;
    this.loadingFinancialYears = true;
    const q = bc ? `?branchCode=${encodeURIComponent(bc)}` : '';
    this.http.get<any>(`${environment.apiBaseUrl}/api/GetFinancialYears${q}`).subscribe({
      next: (res: any) => {
        // Response varradhukkulla branch maarirundha ignore
        if (bc && (this.selectedBranch || '').trim() !== bc) return;
        this.loadingFinancialYears = false;
        const list = Array.isArray(res?.data) ? res.data : [];
        this.financialYears = list;

        // Branch maarinaalum munnadi select panna FY list-la irundha adhaiye vechukko
        const keep = prevSelected && list.find((fy: any) => (fy.FinancialYear || fy.financialYear) === prevSelected);
        if (keep) {
          this.selectedFinancialYear = prevSelected;
          this.onFinancialYearChange();
          this.cdr.detectChanges();
          return;
        }

        // Auto-select active financial year ('A')
        const activeFY = this.financialYears.find((fy: any) => (fy.fStatus || '').toUpperCase() === 'A');
        if (activeFY) {
          this.selectedFinancialYear = activeFY.FinancialYear || activeFY.financialYear;
          localStorage.setItem('SAVED_FINANCIAL_YEAR', this.selectedFinancialYear);
          localStorage.setItem('CURRENT_SHORT_FY', activeFY.shortFinancialYear || '26-27');
        } else if (this.financialYears.length > 0) {
          this.selectedFinancialYear = this.financialYears[0].FinancialYear || this.financialYears[0].financialYear;
        } else {
          // Dynamic fallback for current year if API returns empty
          const curYear = new Date().getFullYear();
          const curMonth = new Date().getMonth() + 1;
          const startYr = curMonth >= 4 ? curYear : curYear - 1;
          const endYr = startYr + 1;
          this.financialYears = [
            {
              FinancialYear: `${startYr}-${endYr}`,
              shortFinancialYear: `${String(startYr).slice(-2)}-${String(endYr).slice(-2)}`,
              fStatus: 'A'
            }
          ];
          this.selectedFinancialYear = `${startYr}-${endYr}`;
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadingFinancialYears = false;
        // Fallback for current year
        const curYear = new Date().getFullYear();
        const curMonth = new Date().getMonth() + 1;
        const startYr = curMonth >= 4 ? curYear : curYear - 1;
        const endYr = startYr + 1;
        this.financialYears = [
          {
            FinancialYear: `${startYr}-${endYr}`,
            shortFinancialYear: `${String(startYr).slice(-2)}-${String(endYr).slice(-2)}`,
            fStatus: 'A'
          }
        ];
        this.selectedFinancialYear = `${startYr}-${endYr}`;
        this.cdr.detectChanges();
      }
    });
  }

  onFinancialYearChange(): void {
    this.financialYearError = '';
    const fyObj = this.financialYears.find(f => (f.FinancialYear || f.financialYear) === this.selectedFinancialYear);
    if (fyObj) {
      localStorage.setItem('SAVED_FINANCIAL_YEAR', this.selectedFinancialYear);
      localStorage.setItem('CURRENT_SHORT_FY', fyObj.shortFinancialYear || '26-27');
    }
  }

  /** Username type panna 400ms wait panni branch list load pannum */
  onUsernameChanged(): void {
    this.usernameError = '';
    if (this.usernameDebounce) clearTimeout(this.usernameDebounce);
    this.usernameDebounce = setTimeout(() => this.loadBranches(), 400);
  }

  onUsernameBlur(): void {
    this.usernameFocused = false;
    if (this.usernameDebounce) clearTimeout(this.usernameDebounce);
    this.loadBranches();
  }

  /**
   * Login branches:
   *  - Admin / Owner -> ella active branches
   *  - Matha users (cashier, manager, waiter, sales person) -> avanga branch mattum
   * (Server-laiyum Login API idhe rule check pannum)
   */
  loadBranches(): void {
    const loginId = (this.username || '').trim();
    if (loginId.toUpperCase() === this.branchesLoadedFor.toUpperCase() && (loginId === '' || this.branches.length > 0)) {
      return;
    }
    this.branchesLoadedFor = loginId;

    if (!loginId) {
      this.branches = [];
      this.selectedBranch = '';
      this.cdr.detectChanges();
      return;
    }

    this.loadingBranches = true;
    this.appSettingsService.getLoginBranches(loginId).subscribe({
      next: (res: any) => {
        // Response varradhukkulla username maarirundha ignore
        if ((this.username || '').trim().toUpperCase() !== loginId.toUpperCase()) return;

        this.loadingBranches = false;
        const list = Array.isArray(res?.data) ? res.data : [];
        this.branches = list.filter((b: any) => b.Is_Active === 'A' || !b.Is_Active);

        // Auto-select: saved branch (list-la irundha) illana first branch
        const savedBranch = localStorage.getItem('SAVED_LOGIN_BRANCH');
        if (this.branches.some((b: any) => b.Branch_Code === this.selectedBranch)) {
          // current selection valid - appadiye
        } else if (savedBranch && this.branches.some((b: any) => b.Branch_Code === savedBranch)) {
          this.selectedBranch = savedBranch;
        } else if (this.branches.length > 0) {
          this.selectedBranch = this.branches[0].Branch_Code;
        } else {
          this.selectedBranch = '';
        }
        if (this.selectedBranch) this.branchError = '';
        this.reloadFyForBranch();
        this.cdr.detectChanges();
        this.runPendingSubmit();
      },
      error: (err) => {
        this.loadingBranches = false;
        this.branchesLoadedFor = '';
        console.error('Error fetching branches for login:', err);
        if (this.pendingSubmit) {
          this.pendingSubmit = false;
          this.loading = false;
          this.formError = 'Cannot load branches. Please check that the API is running.';
          this.triggerShake();
        }
        this.cdr.detectChanges();
      }
    });
  }

  /** Branches load aanadhum, Enter / Login click pending-aa irundha login pannum */
  private runPendingSubmit(): void {
    if (!this.pendingSubmit) return;
    this.pendingSubmit = false;
    this.loading = false;
    if (!this.selectedBranch) {
      this.branchError = 'This username has no branch, or the username is wrong.';
      this.triggerShake();
      this.cdr.detectChanges();
      return;
    }
    this.onSubmit(null);
  }

  onBranchChange(): void {
    this.branchError = '';
    if (this.selectedBranch) {
      localStorage.setItem('SAVED_LOGIN_BRANCH', this.selectedBranch);
    }
    // Branch-wise "Show all financial years" -> andha branch FY list reload
    this.reloadFyForBranch();
  }

  private fyLoadedForBranch: string | null = null;
  private reloadFyForBranch(): void {
    const b = (this.selectedBranch || '').trim();
    if (!b || b === this.fyLoadedForBranch) return;
    this.loadFinancialYears(b);
  }

  // Helper to trigger card shake animation on error
  private triggerShake(): void {
    this.shakeCard = true;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.shakeCard = false;
      this.cdr.detectChanges();
    }, 250);
  }

  onSubmit(form: any): void {
    // Reset errors
    this.branchError = '';
    this.financialYearError = '';
    this.usernameError = '';
    this.passwordError = '';
    this.formError = '';

    const u0 = (this.username || '').trim();
    const p0 = (this.password || '').trim();

    // Username-ku branch list innum load aagala (400ms debounce / autofill / fast typing):
    // first Enter-laye login aaga, branches load aanadhum automatic-aa submit pannum
    if (u0 && p0 && (this.loadingBranches || u0.toUpperCase() !== this.branchesLoadedFor.toUpperCase())) {
      if (this.usernameDebounce) { clearTimeout(this.usernameDebounce); this.usernameDebounce = null; }
      this.pendingSubmit = true;
      this.loading = true;
      this.cdr.detectChanges();
      this.loadBranches();
      return;
    }

    const b = (this.selectedBranch || '').trim();
    const fy = (this.selectedFinancialYear || '').trim();
    const u = u0;
    const p = p0;

    const fyObj = this.financialYears.find(f => (f.FinancialYear || f.financialYear) === fy);

    let hasError = false;
    if (!b) {
      this.branchError = u && !this.loadingBranches && this.branches.length === 0
        ? 'No branch is assigned to this username, or the username is incorrect'
        : 'Branch is required.';
      hasError = true;
    }
    if (!fy) {
      this.financialYearError = 'Financial Year is required.';
      hasError = true;
    }
    if (!u) {
      this.usernameError = 'Username is required.';
      hasError = true;
    }
    if (!p) {
      this.passwordError = 'Password is required.';
      hasError = true;
    }

    if (hasError) {
      this.triggerShake();
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    if (this.rememberMe && b) {
      localStorage.setItem('SAVED_LOGIN_BRANCH', b);
    }

    this.authService.login({ UserName: u, Password: p, Branch_Code: b }).subscribe({
      next: (res: any) => {
        this.loading = false;
        const isSuccess = res?.status ?? res?.Status ?? false;

        if (isSuccess) {
          // Branch Header / Footer + print settings receipt print-ku cache
          this.appSettingsService.refreshAllBranchPrintCache(b);
          // Open Register / Opening Amount settings POS-ku cache
          this.appSettingsService.refreshGeneralCache(b);

          const user = this.authService.currentUser;
          const role = (user?.RoleName || 'CASHIER').toUpperCase();
          const isAdmin = role.includes('ADMIN') || role.includes('OWNER');

          this.toastService.show('success', `Welcome, ${user?.EmployeeName || 'Staff'}! Logged in to ${user?.BranchName || b}.`);

          // Old FY select panni login -> view only (POS billing illa)
          if (isPastFinancialYearSelected()) {
            const canView = isAdmin || this.authService.canAccessCategory('DASHBOARD') || this.authService.canAccessCategory('REPORTS');
            if (!canView) {
              this.authService.logout().subscribe({ error: () => {} });
              this.formError = `${fy} is a closed financial year. You don't have access to view old year data.`;
              this.triggerShake();
              this.cdr.detectChanges();
              return;
            }
            this.toastService.show('success', `Opened financial year ${fy} (view only - billing disabled).`);
            this.router.navigate([isAdmin || this.authService.canAccessCategory('DASHBOARD') ? '/dashboard' : '/reports']);
          } else if (isAdmin) {
            // Admin lands on Dashboard, others (Manager, Cashier, Waiter) land directly on POS
            this.router.navigate(['/dashboard']);
          } else {
            this.router.navigate(['/pos']);
          }
        } else {
          this.formError = res?.message || res?.Message || 'Invalid Credentials for the selected Branch.';
          this.triggerShake();
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.loading = false;
        console.error('[Login] API Error:', err);
        this.formError = err?.error?.message || err?.error?.Message || 'Login failed. Please check connection.';
        this.triggerShake();
        this.cdr.detectChanges();
      }
    });
  }

  loginWithPin(): void {
    this.toastService.show('error', 'PIN Login feature is coming soon!');
  }
}
