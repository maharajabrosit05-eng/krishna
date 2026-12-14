import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeService } from './employee.service';
import { RoleService } from '../role/role.service';
import { BranchService } from '../branch/branch.service';
import { CounterService } from '../counter/counter.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface EmployeeRow {
  sno?: number;
  Employee_Id?: string;
  Employee_Code?: string;
  Employee_Name?: string;
  Phone_No?: string | null;
  Role?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
  Login_Id?: string;
  Password?: string;
  /** Assign panna counter (M_Counter_Master.Counter_Code) */
  Counter_Code?: string | null;
  Counter_Name?: string | null;
}

@Component({
  selector: 'app-employee',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './employee.component.html',
  styleUrls: ['./employee.component.scss']
})
export class EmployeeComponent implements OnInit, OnDestroy {
  employees: EmployeeRow[] = [];
  roles: any[] = [];
  branches: any[] = [];
  /** Ellaa branch active counters (modal-la employee branch-padi filter) */
  counters: any[] = [];
  /** Ellaa branch employees (username / phone unique check-ku) */
  allEmployees: EmployeeRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;
  showPasswordText: boolean = false;

  currentEmployee: EmployeeRow = {};
  employeeToDelete: EmployeeRow | null = null;
  private auth = inject(AuthService);
  /** Admin -> ellaa branch; matha users -> login branch mattum */
  readonly isAdmin = this.auth.isAdmin();
  private readonly loginBranch = this.auth.branchCode || localStorage.getItem('SAVED_LOGIN_BRANCH') || localStorage.getItem('Branch_Code') || '';
  selectedFilterBranch: string = this.loginBranch || (this.isAdmin ? 'ALL' : '');
  private fetchSubscription?: Subscription;
  private destroyed = false;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'Employee_Name', label: 'Employee Name', sortable: true },
    { key: 'Phone_No', label: 'Phone Number', sortable: false },
    { key: 'Role', label: 'Role', sortable: true },
    // { key: 'Counter_Display', label: 'Counter', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private employeeService: EmployeeService,
    private roleService: RoleService,
    private branchService: BranchService,
    private counterService: CounterService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchData();
    this.refreshAllEmployees();
  }

  /** Username / phone duplicate check ellaa branch-layum pannanum */
  private refreshAllEmployees(): void {
    this.employeeService.getEmployees('ALL').subscribe({
      next: (res: any) => { this.allEmployees = this.parseRes(res)?.data || []; },
      error: () => { /* server-um check pannum */ }
    });
  }

  private get checkList(): EmployeeRow[] {
    return this.allEmployees.length ? this.allEmployees : this.employees;
  }

  /** Username already irundha andha employee name, illana '' */
  get usernameTakenBy(): string {
    const u = (this.currentEmployee.Login_Id || '').trim().toUpperCase();
    if (!u) return '';
    const hit = this.checkList.find(e => (e.Login_Id || '').trim().toUpperCase() === u
      && e.Employee_Code !== this.currentEmployee.Employee_Code);
    return hit ? (hit.Employee_Name || hit.Employee_Code || 'another employee') : '';
  }

  /** Phone already irundha andha employee name, illana '' */
  get phoneTakenBy(): string {
    const p = (this.currentEmployee.Phone_No || '').trim();
    if (!p) return '';
    const hit = this.checkList.find(e => (e.Phone_No || '').trim() === p
      && e.Employee_Code !== this.currentEmployee.Employee_Code);
    return hit ? (hit.Employee_Name || hit.Employee_Code || 'another employee') : '';
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      if (!this.destroyed) this.cdr.detectChanges();
    });
  }

  private get currentUser(): string {
    return this.auth.currentUser?.UserName || (this.auth as any).userName || 'admin';
  }

  /** Branch dropdown: admin -> ellaa branch, matha users -> avanga branch mattum */
  get visibleBranches(): any[] {
    if (this.isAdmin || !this.loginBranch) return this.branches;
    return this.branches.filter((b: any) => b.Branch_Code === this.loginBranch);
  }

  onFilterBranchChange(): void {
    this.fetchEmployees();
  }

  // ===== API CALL SECTION (list & lookups) =====
  fetchData() {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription = forkJoin({
      employees: this.employeeService.getEmployees(this.selectedFilterBranch),
      roles: this.roleService.getRoles(),
      branches: this.branchService.getBranches(),
      // Counters fail aanaalum page load aaganum
      counters: this.counterService.getCounters().pipe(catchError(() => of({ data: [] })))
    })
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          this.roles = (res.roles?.data || []).filter((r: any) => r.Is_Active === 'A' || r.Is_Active === 'Y');
          this.branches = (res.branches?.data || []).filter((b: any) => b.Is_Active === 'A' || b.Is_Active === 'Y');
          this.counters = (this.parseRes(res.counters)?.data || []).filter((c: any) => c.Is_Active === 'A' || c.Is_Active === 'Y' || !c.Is_Active);
          const emp = this.parseRes(res.employees);
          if (emp?.status === false) this.toastService.error('Employee', emp.message || 'Failed to load employees.');
          this.employees = this.mapEmployees(emp?.data || []);
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Employees Error:', err);
          this.toastService.error('Employee', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  fetchEmployees(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.employeeService.getEmployees(this.selectedFilterBranch)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (raw) => {
          const data = this.parseRes(raw);
          if (data?.status === false) this.toastService.error('Employee', data.message || 'Failed to load employees.');
          this.employees = this.mapEmployees(data?.data || []);
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Employees Error:', err);
          this.toastService.error('Employee', this.errMsg(err, 'Failed to load employees.'));
          this.safeDetectChanges();
        }
      });
  }

  /** List rows: branch name + counter name (Counter_Display column) */
  private mapEmployees(list: EmployeeRow[]): any[] {
    return (list || [])
      .sort((a: EmployeeRow, b: EmployeeRow) => (b.Employee_Code || '').localeCompare(a.Employee_Code || ''))
      .map((e: EmployeeRow, index: number) => {
        const matchingBranch = this.branches.find((b: any) => b.Branch_Code === e.Branch_Code);
        const counterName = e.Counter_Name || this.findCounter(e.Counter_Code, e.Branch_Code)?.Counter_Name || '';
        return {
          ...e,
          Branch_Name: e.Branch_Name || matchingBranch?.Branch_Name || (e.Branch_Code === 'ALL' ? 'All Branches' : 'Unknown Branch'),
          Counter_Name: counterName,
          Counter_Display: e.Counter_Code ? (counterName || e.Counter_Code) : '—',
          sno: index + 1
        };
      });
  }

  /** HTTP 400 / 500: API { status:false, message } anuppum (SP THROW message) */
  private errMsg(err: any, fallback: string): string {
    const body = this.parseRes(err?.error);
    if (body?.message) return body.message;
    if (body?.errors) {
      const first = Object.values(body.errors).flat()[0];
      if (first) return String(first);
    }
    if (err?.status === 0) return 'Cannot reach the API. Please check that the API is running.';
    return fallback;
  }

  /** API sila endpoint JSON string-aa return pannum */
  private parseRes(res: any): any {
    if (typeof res === 'string') {
      try { return JSON.parse(res); } catch { return { status: false, message: res }; }
    }
    return res;
  }

  private findCounter(code?: string | null, branchCode?: string): any {
    if (!code) return null;
    return this.counters.find(c => c.Counter_Code === code && (!branchCode || branchCode === 'ALL' || c.Branch_Code === branchCode))
      || this.counters.find(c => c.Counter_Code === code);
  }

  /** Modal: employee branch counters mattum (All Branches -> ella counters) */
  get branchCounters(): any[] {
    const bc = this.currentEmployee.Branch_Code;
    if (!bc) return [];
    return this.counters.filter(c => bc === 'ALL' || c.Branch_Code === bc);
  }

  counterLabel(c: any): string {
    const branch = this.currentEmployee.Branch_Code === 'ALL'
      ? ` - ${this.branches.find((b: any) => b.Branch_Code === c.Branch_Code)?.Branch_Name || c.Branch_Code}`
      : '';
    const others = this.checkList
      .filter(e => e.Counter_Code === c.Counter_Code && e.Employee_Code !== this.currentEmployee.Employee_Code
        && (e.Branch_Code === 'ALL' || e.Branch_Code === c.Branch_Code))
      .map(e => e.Employee_Name);
    return `${c.Counter_Name}${branch}${others.length ? ` (also: ${others.join(', ')})` : ''}`;
  }

  /** Branch maathina, andha branch-la illaadha counter clear */
  onModalBranchChange(): void {
    const code = this.currentEmployee.Counter_Code;
    if (code && !this.branchCounters.some(c => c.Counter_Code === code)) {
      this.currentEmployee.Counter_Code = '';
    }
  }

  // ===== API CALL SECTION (create / update) =====
  saveEmployee(form?: any) {
    if (!this.currentEmployee.Branch_Code) {
      this.toastService.error('Employee', 'Branch selection is required.');
      return;
    }
    if (!this.currentEmployee.Employee_Name?.trim()) {
      this.toastService.error('Employee', 'Employee name is required.');
      return;
    }
    if (!this.currentEmployee.Role) {
      this.toastService.error('Employee', 'Role is required.');
      return;
    }
    // Phone: mandatory illa, aana kudutha unique-aa irukkanum (server-um check pannum)
    const phone = (this.currentEmployee.Phone_No || '').trim();
    this.currentEmployee.Phone_No = phone;
    if (phone) {
      if (phone.length < 10) {
        this.toastService.error('Employee', 'Phone number must be 10 digits.');
        return;
      }
      if (this.phoneTakenBy) {
        this.toastService.error('Employee', `This phone number is already used by ${this.phoneTakenBy}.`);
        return;
      }
    }

    // Password: Add-la mandatory; Edit-la empty-na pazhaya password maaraadhu
    if (!this.isEditMode && !(this.currentEmployee.Password || '')) {
      this.toastService.error('Employee', 'Password is required.');
      return;
    }

    // Username: mandatory + unique
    this.currentEmployee.Login_Id = (this.currentEmployee.Login_Id || '').trim();
    if (!this.currentEmployee.Login_Id) {
      this.toastService.error('Employee', 'Username is required.');
      return;
    }
    if (this.usernameTakenBy) {
      this.toastService.error('Employee', `Username "${this.currentEmployee.Login_Id}" already exists (${this.usernameTakenBy}).`);
      return;
    }

    this.saving = true;

    if (this.isEditMode) {
      const payload = {
        Employee_Code: this.currentEmployee.Employee_Code,
        Employee_Name: (this.currentEmployee.Employee_Name || '').trim(),
        Branch_Code: this.currentEmployee.Branch_Code,
        Role: this.currentEmployee.Role,
        Phone_No: phone || null,
        Login_Id: this.currentEmployee.Login_Id,
        // empty = pazhaya password maaraadhu
        Password: this.currentEmployee.Password || null,
        Is_Active: this.currentEmployee.Is_Active === 'D' ? 'D' : 'A',
        Counter_Code: this.currentEmployee.Counter_Code || null,
        Counter_Name: this.findCounter(this.currentEmployee.Counter_Code, this.currentEmployee.Branch_Code)?.Counter_Name || null,
        Updated_By: this.currentUser
      };

      this.employeeService.updateEmployee(payload.Employee_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: (raw) => {
            const res = this.parseRes(raw);
            if (res && res.status === false) {
              this.toastService.error('Employee', res.message || 'Failed to update employee.');
              this.fetchEmployees(true);
              return;
            }
            this.toastService.success('Employee', res?.message || 'Updated successfully.');
            this.refreshAllEmployees();
            this.closeModal();
            this.fetchEmployees(true);
          },
          error: (err) => {
            console.error('Update Employee Error:', err);
            this.toastService.error('Employee', this.errMsg(err, 'Failed to update employee.'));
          }
        });
    } else {
      const payload = {
        Employee_Name: (this.currentEmployee.Employee_Name || '').trim(),
        Branch_Code: this.currentEmployee.Branch_Code,
        Role: this.currentEmployee.Role,
        Phone_No: phone || null,
        Login_Id: this.currentEmployee.Login_Id,
        Password: this.currentEmployee.Password,
        Is_Active: this.currentEmployee.Is_Active === 'D' ? 'D' : 'A',
        Counter_Code: this.currentEmployee.Counter_Code || null,
        Counter_Name: this.findCounter(this.currentEmployee.Counter_Code, this.currentEmployee.Branch_Code)?.Counter_Name || null,
        Created_By: this.currentUser
      };

      this.employeeService.createEmployee(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: (raw) => {
            const res = this.parseRes(raw);
            if (res && res.status === false) {
              this.toastService.error('Employee', res.message || 'Failed to create employee.');
              this.fetchEmployees(true);
              return;
            }
            this.toastService.success('Employee', res?.message || 'Created successfully.');
            this.refreshAllEmployees();
            const keepBranch = payload.Branch_Code || '';
            if (form) {
              form.resetForm({ Is_Active: 'A', Branch_Code: keepBranch, Counter_Code: '' });
            }
            this.currentEmployee = { Is_Active: 'A', Branch_Code: keepBranch, Counter_Code: '' };
            this.fetchEmployees(true);
          },
          error: (err) => {
            console.error('Create Employee Error:', err);
            this.toastService.error('Employee', this.errMsg(err, 'Failed to create employee.'));
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.employeeToDelete?.Employee_Code) return;
    this.deleting = true;

    const targetCode = this.employeeToDelete.Employee_Code;

    this.employeeService.deleteEmployee(targetCode, this.currentUser)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: (raw) => {
          const res = this.parseRes(raw);
          if (res && res.status === false) {
            this.toastService.error('Employee', res.message || 'Failed to delete employee.');
            return;
          }
          this.toastService.show('success', res?.message || 'Deleted successfully.');
          this.refreshAllEmployees();
          this.closeDeleteModal();
          this.fetchEmployees(true);
        },
        error: (err) => {
          console.error('Delete Employee Error:', err);
          this.toastService.error('Employee', this.errMsg(err, 'Failed to delete employee.'));
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.showPasswordText = false;
    const defaultBranch = this.selectedFilterBranch && this.selectedFilterBranch !== 'ALL'
      ? this.selectedFilterBranch
      : (this.visibleBranches[0]?.Branch_Code || '');
    this.currentEmployee = { Is_Active: 'A', Branch_Code: defaultBranch, Counter_Code: '' };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(employee: any) {
    this.isEditMode = true;
    this.showPasswordText = false;
    // Password list-la varaadhu: empty = pazhaya password maaraadhu
    this.currentEmployee = { ...employee, Counter_Code: employee.Counter_Code || '', Password: '' };
    delete (this.currentEmployee as any).Counter_Display;
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.showPasswordText = false;
    this.currentEmployee = {};
    this.safeDetectChanges();
  }

  togglePasswordVisibility(): void {
    this.showPasswordText = !this.showPasswordText;
    this.safeDetectChanges();
  }

  openDeleteModal(employee: any) {
    this.employeeToDelete = employee;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.employeeToDelete = null;
    this.safeDetectChanges();
  }

  onPhoneInput(event: any) {
    const input = event.target as HTMLInputElement;
    input.value = input.value.replace(/[^0-9]/g, '');
    this.currentEmployee.Phone_No = input.value;
  }

  toggleActiveState(event: any) {
    this.currentEmployee.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
