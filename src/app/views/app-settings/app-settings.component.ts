import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { forkJoin } from 'rxjs';
import { ToastService } from '../../shared/services/toast.service';
import { AuthService } from '../../core/auth/auth.service';
import {
  AppSettingsService,
  AppBranchSetting,
  FyFormat,
  FY_FORMAT_OPTIONS,
  formatBillNo,
  fyLabel
} from './app-settings.service';

type TabKey = 'general' | 'branch';

@Component({
  selector: 'app-app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app-settings.component.html',
  styleUrls: ['./app-settings.component.scss']
})
export class AppSettingsComponent implements OnInit {
  private api = inject(AppSettingsService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  activeTab: TabKey = 'general';

  // ── General ──
  showAllFinancialYears = false;
  enableOpenRegister = true;
  askOpeningAmount = true;
  generalLoading = false;
  generalSaving = false;
  /** General settings endha branch-ku (branch-wise save) */
  generalBranchCode = '';
  generalHasSetting = true;
  /** ON = ellaa branch-kum indha settings save aagum */
  applyGeneralToAll = false;

  // ── Branch ──
  branchSettings: AppBranchSetting[] = [];
  branchLoading = false;
  branchSaving = false;
  selectedBranchCode = '';
  form: AppBranchSetting | null = null;
  /** Receipt preview-ku */
  readonly today = new Date();
  get selectedBranchName(): string {
    const b = this.branchSettings.find(x => x.Branch_Code === this.selectedBranchCode);
    return (b?.Branch_Name || this.selectedBranchCode || '') as string;
  }
  /** Separator typed by the user (max 3 chars, empty = none) */
  separator = '/';
  formErrors: { [k: string]: string } = {};

  readonly fyFormatOptions = FY_FORMAT_OPTIONS;

  ngOnInit(): void {
    this.generalBranchCode = this.auth.branchCode || localStorage.getItem('SAVED_LOGIN_BRANCH') || '';
    this.loadBranchSettings();
  }

  get generalBranchName(): string {
    const b = this.branchSettings.find(x => x.Branch_Code === this.generalBranchCode);
    return b?.Branch_Name || this.generalBranchCode;
  }

  /** General tab: save pannaadha maatram irukkaa */
  private generalSnapshot = '';
  private generalKey(): string {
    return [this.showAllFinancialYears, this.enableOpenRegister, this.askOpeningAmount].join('|');
  }
  get isGeneralDirty(): boolean {
    return this.generalKey() !== this.generalSnapshot || !this.generalHasSetting;
  }

  onGeneralBranchChange(): void {
    this.applyGeneralToAll = false;
    this.loadGeneral();
  }

  setTab(tab: TabKey): void {
    this.activeTab = tab;
  }

  // ════════════════════════ GENERAL ════════════════════════
  loadGeneral(): void {
    if (!this.generalBranchCode) return;
    this.generalLoading = true;
    this.api.getGeneral(this.generalBranchCode)
      .pipe(finalize(() => { this.generalLoading = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: res => {
          if (res?.status) {
            this.showAllFinancialYears = !!res.data?.Show_All_Financial_Years;
            this.enableOpenRegister = res.data?.Enable_Open_Register !== false;
            this.askOpeningAmount = res.data?.Ask_Opening_Amount !== false;
            this.generalSnapshot = this.generalKey();
            this.generalHasSetting = res.data?.Has_Setting !== false;
          }
          else this.toast.error('App Settings', res?.message || 'Failed to load general settings.');
        },
        error: () => this.toast.error('App Settings', 'Failed to load general settings.')
      });
  }

  saveGeneral(): void {
    if (!this.generalBranchCode) {
      this.toast.error('App Settings', 'Please select a branch.');
      return;
    }
    const targets = this.applyGeneralToAll
      ? this.branchSettings.map(b => b.Branch_Code)
      : [this.generalBranchCode];
    if (targets.length === 0) return;

    this.generalSaving = true;
    forkJoin(targets.map(code => this.api.saveGeneral({
      Branch_Code: code,
      Show_All_Financial_Years: this.showAllFinancialYears,
      Enable_Open_Register: this.enableOpenRegister,
      Ask_Opening_Amount: this.askOpeningAmount,
      Updated_By: this.currentUser
    })))
      .pipe(finalize(() => { this.generalSaving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: results => {
          const failed = results.filter(r => !r?.status);
          if (failed.length === 0) {
            this.generalHasSetting = true;
            this.generalSnapshot = this.generalKey();
            this.toast.show('success', this.applyGeneralToAll
              ? `General settings saved for all ${targets.length} branches.`
              : `General settings saved for ${this.generalBranchName}.`);
            this.applyGeneralToAll = false;
          } else {
            this.toast.error('App Settings', failed[0]?.message || 'Save failed.');
          }
        },
        error: () => this.toast.error('App Settings', 'Save failed.')
      });
  }

  // ════════════════════════ BRANCH ════════════════════════
  loadBranchSettings(keepSelection = false): void {
    this.branchLoading = true;
    this.api.getBranchSettings()
      .pipe(finalize(() => { this.branchLoading = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: res => {
          if (!res?.status) {
            this.toast.error('App Settings', res?.message || 'Failed to load branch settings.');
            return;
          }
          this.branchSettings = res.data || [];
          // General tab branch: login branch list-la illana first branch
          if (!this.branchSettings.some(b => b.Branch_Code === this.generalBranchCode)) {
            this.generalBranchCode = this.branchSettings[0]?.Branch_Code || '';
            this.loadGeneral();
          } else if (!keepSelection) {
            this.loadGeneral();
          }
          const target = keepSelection && this.selectedBranchCode
            ? this.selectedBranchCode
            : (this.branchSettings[0]?.Branch_Code || '');
          if (target) this.selectBranch(target);
        },
        error: () => this.toast.error('App Settings', 'Failed to load branch settings.')
      });
  }

  /** Dropdown-la branch maathumbodhu: save pannaadha maatram irundhaa confirm */
  onBranchDropdownChange(branchCode: string): void {
    if (branchCode === this.selectedBranchCode) return;
    if (this.isDirty && !confirm('You have unsaved changes for this branch. Discard them and switch?')) {
      const keep = this.selectedBranchCode;
      this.selectedBranchCode = '';
      setTimeout(() => (this.selectedBranchCode = keep));
      return;
    }
    this.selectBranch(branchCode);
  }

  selectBranch(branchCode: string): void {
    const row = this.branchSettings.find(b => b.Branch_Code === branchCode);
    if (!row) return;
    this.selectedBranchCode = branchCode;
    this.form = { ...row };
    this.separator = row.Bill_Separator ?? '/';
    this.formErrors = {};
  }

  get effectiveSeparator(): string {
    return this.separator || '';
  }

  /** Live preview based on the start number */
  get previewBillNo(): string {
    if (!this.form) return '';
    const digits = Math.min(10, Math.max(1, Number(this.form.Number_Digits) || 1));
    return formatBillNo({ ...this.form, Number_Digits: digits, Bill_Separator: this.effectiveSeparator }, Number(this.form.Start_Number) || 1);
  }

  /** Next bill number from the saved setting (server counter) */
  get serverNextBillNo(): string {
    const row = this.branchSettings.find(b => b.Branch_Code === this.selectedBranchCode);
    return row?.Has_Setting ? (row.Next_Bill_No || '') : '';
  }

  /**
   * Save panna aprom POS-la varra adutha bill number (server rule maadhiri):
   * n = Last_No + 1, Start number-ku keela pogaadhu. FY ON/OFF maathuna counter puthusa start aagum.
   */
  get nextBillPreview(): string {
    if (!this.form) return '';
    const digits = Math.min(10, Math.max(1, Number(this.form.Number_Digits) || 1));
    return formatBillNo({ ...this.form, Number_Digits: digits, Bill_Separator: this.effectiveSeparator }, this.nextSeq);
  }

  /** Adutha bill-oda running number (server: Last_No + 1, Start number-ku keela illa) */
  get nextSeq(): number {
    if (!this.form) return 1;
    const row = this.branchSettings.find(b => b.Branch_Code === this.selectedBranchCode);
    const start = Math.max(1, Number(this.form.Start_Number) || 1);
    const sameCounter = !!row?.Has_Setting && row.Include_FY === this.form.Include_FY;
    const last = sameCounter ? (Number(row?.Last_No) || 0) : 0;
    return Math.max(start, last + 1);
  }

  /** Preview-la bill number-oda ovvoru part-um (colour chips) */
  get billParts(): { label: string; value: string; kind: string }[] {
    if (!this.form) return [];
    const digits = Math.min(10, Math.max(1, Number(this.form.Number_Digits) || 1));
    const parts: { label: string; value: string; kind: string }[] = [];
    const prefix = (this.form.Bill_Prefix || '').trim();
    const suffix = (this.form.Bill_Suffix || '').trim();
    if (prefix) parts.push({ label: 'Prefix', value: prefix, kind: 'prefix' });
    parts.push({ label: 'Bill No', value: String(this.nextSeq).padStart(digits, '0'), kind: 'num' });
    if (suffix) parts.push({ label: 'Suffix', value: suffix, kind: 'suffix' });
    if (this.form.Include_FY) parts.push({ label: 'Fin. Year', value: this.currentFyLabel, kind: 'fy' });
    return parts;
  }

  get currentFyLabel(): string {
    return this.form ? fyLabel(this.form.FY_Format || 'YY-YY') : '';
  }

  get isDirty(): boolean {
    const row = this.branchSettings.find(b => b.Branch_Code === this.selectedBranchCode);
    if (!row || !this.form) return false;
    const f = this.form;
    return (row.Bill_Prefix || '') !== (f.Bill_Prefix || '')
      || (row.Bill_Separator ?? '/') !== this.effectiveSeparator
      || row.Number_Digits !== Number(f.Number_Digits)
      || row.Start_Number !== Number(f.Start_Number)
      || (row.Bill_Suffix || '') !== (f.Bill_Suffix || '')
      || row.Include_FY !== f.Include_FY
      || row.FY_Format !== f.FY_Format
      || row.Print_Header !== f.Print_Header
      || row.Print_Footer !== f.Print_Footer
      || !row.Has_Setting;
  }

  onPrefixInput(): void {
    if (!this.form) return;
    this.form.Bill_Prefix = (this.form.Bill_Prefix || '').replace(/[^A-Za-z0-9]/g, '').substring(0, 10);
    delete this.formErrors['prefix'];
    const clash = this.findPrefixClash(this.form.Bill_Prefix);
    if (clash) this.formErrors['prefix'] = `This prefix is already used by the "${clash}" branch.`;
  }

  /** Returns the name of another branch that already uses this prefix (saved settings only), or null */
  private findPrefixClash(prefix: string | null | undefined): string | null {
    const p = (prefix || '').trim().toUpperCase();
    if (!p) return null;
    const other = this.branchSettings.find(b =>
      b.Branch_Code !== this.selectedBranchCode &&
      b.Has_Setting &&
      (b.Bill_Prefix || '').trim().toUpperCase() === p);
    return other ? (other.Branch_Name || other.Branch_Code) : null;
  }

  onSuffixInput(): void {
    if (!this.form) return;
    this.form.Bill_Suffix = (this.form.Bill_Suffix || '').replace(/[^A-Za-z0-9]/g, '').substring(0, 10);
    delete this.formErrors['suffix'];
  }

  onSeparatorInput(): void {
    this.separator = (this.separator || '').replace(/[A-Za-z0-9%'"]/g, '').substring(0, 3);
    delete this.formErrors['separator'];
  }

  digitSample(d: number | string | null | undefined): string {
    const n = Math.min(10, Math.max(1, Number(d) || 1));
    return '1'.padStart(n, '0');
  }

  setFyFormat(v: FyFormat): void {
    if (this.form && this.form.Include_FY) this.form.FY_Format = v;
  }

  private validate(): boolean {
    this.formErrors = {};
    const f = this.form;
    if (!f) return false;

    const prefix = (f.Bill_Prefix || '').trim();
    if (!prefix) this.formErrors['prefix'] = 'Prefix is required.';
    else if (/[^A-Za-z0-9]/.test(prefix)) this.formErrors['prefix'] = 'Letters and numbers only.';
    else {
      const clash = this.findPrefixClash(prefix);
      if (clash) this.formErrors['prefix'] = `This prefix is already used by the "${clash}" branch. Please use a different prefix.`;
    }
    if (f.Bill_Suffix && /[^A-Za-z0-9]/.test(f.Bill_Suffix)) this.formErrors['suffix'] = 'Letters and numbers only.';
    if (/[A-Za-z0-9%'"]/.test(this.separator || '')) {
      this.formErrors['separator'] = 'Letters, numbers, %, and quotes are not allowed.';
    }
    const digits = Number(f.Number_Digits);
    if (!Number.isInteger(digits) || digits < 1 || digits > 10) this.formErrors['digits'] = 'Must be between 1 and 10.';
    const start = Number(f.Start_Number);
    if (!Number.isInteger(start) || start < 1) this.formErrors['start'] = 'Must be 1 or greater.';

    const longest = formatBillNo({ ...f, Bill_Separator: this.effectiveSeparator }, 999999999);
    if (longest.length >= 50) this.formErrors['length'] = 'Bill number is too long (max 50 characters).';

    return Object.keys(this.formErrors).length === 0;
  }

  saveBranch(): void {
    if (!this.form || !this.validate()) {
      this.toast.error('Branch Settings', Object.values(this.formErrors)[0] || 'Please check the fields.');
      return;
    }

    const payload: AppBranchSetting = {
      ...this.form,
      Bill_Prefix: (this.form.Bill_Prefix || '').trim() || null,
      Bill_Suffix: (this.form.Bill_Suffix || '').trim() || null,
      Bill_Separator: this.effectiveSeparator,
      Number_Digits: Number(this.form.Number_Digits),
      Start_Number: Number(this.form.Start_Number),
      Updated_By: this.currentUser
    };

    this.branchSaving = true;
    this.api.saveBranchSetting(payload)
      .pipe(finalize(() => { this.branchSaving = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: res => {
          if (res?.status) {
            this.toast.show('success', `Branch settings saved. Next bill: ${res.data?.Next_Bill_No || this.previewBillNo}`);
            this.loadBranchSettings(true);
          } else {
            this.toast.error('Branch Settings', res?.message || 'Save failed.');
          }
        },
        error: () => this.toast.error('Branch Settings', 'Save failed.')
      });
  }

  resetBranchForm(): void {
    if (this.selectedBranchCode) this.selectBranch(this.selectedBranchCode);
  }

  private get currentUser(): string {
    return this.auth.currentUser?.UserName || this.auth.userName || 'admin';
  }
}