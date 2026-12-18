import { Component, OnInit, signal, input, output, inject, effect, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TillShiftService } from '../../../core/services/till-shift.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CounterService } from '../../../views/masters/counter/counter.service';
import { EmployeeService } from '../../../views/masters/employee/employee.service';
import Swal from 'sweetalert2';

export interface CounterCardItem {
  Counter_Index: number;
  Counter_Code: string;
  Counter_Name: string;
  Branch_Code: string;
  Counter_Type: string;
  Lock_Status: 'AVAILABLE' | 'LOCKED' | 'ACTIVE_CURRENT';
  Is_Locked_By_Other: boolean;
  Active_Cashier_Code: string;
  Active_Cashier_Name: string;
  Shift_Id?: number;
}

@Component({
  selector: 'app-counter-selection-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './counter-selection-modal.component.html',
  styleUrls: ['./counter-selection-modal.component.scss']
})
export class CounterSelectionModalComponent implements OnInit {
  private tillShiftService = inject(TillShiftService);
  private counterService = inject(CounterService);
  private employeeService = inject(EmployeeService);
  public authService = inject(AuthService);

  isOpen = input<boolean>(false);
  allowClose = input<boolean>(true);

  counterSelected = output<CounterCardItem>();
  modalClosed = output<void>();

  counters = signal<CounterCardItem[]>([]);
  isLoading = signal<boolean>(false);
  selectedCounterCode = signal<string>(localStorage.getItem('Till_Code') || localStorage.getItem('POS_LAST_TILL_CODE') || '');

  /** Employee Master-la indha user-ku set panna counter ('' = set pannala) */
  assignedCounterCode = signal<string>('');
  private assignedLoadedFor = '';

  /**
   * ADMIN / OWNER -> ellaa counters.
   * Matha users -> Employee Master-la set panna counter mattum (andha branch-la irundha).
   * Counter set pannalana / indha branch counter illana -> ellaa counters.
   */
  // Yaar venaalum endha counter venaalum open pannalaam -> ellaa counters-um kaatum.
  // (Employee Master counter filter OFF - thirumba venumna keela irukura code-ah uncomment pannunga)
  visibleCounters = computed<CounterCardItem[]>(() => this.counters());
  /*
  visibleCounters = computed<CounterCardItem[]>(() => {
    const list = this.counters();
    if (this.authService.isAdmin()) return list;
    const assigned = this.assignedCounterCode();
    if (!assigned) return list;
    const mine = list.filter(c => c.Counter_Code === assigned);
    return mine.length ? mine : list;
  });
  */

  /** Assigned counter mattum kaatudhaa (filter OFF -> epovumey false) */
  showingAssignedOnly = computed<boolean>(() => false);

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        // Ippo / kadaisiya select panna counter green-la theriyum (POS & Classic rendukkum ore counter)
        this.selectedCounterCode.set(localStorage.getItem('Till_Code') || localStorage.getItem('POS_LAST_TILL_CODE') || '');
        // this.loadAssignedCounter();   // Employee Master counter filter OFF
        this.loadCounters();
      }
    });
  }

  /** Login user-oda Employee Master counter (non-admin mattum) */
  private loadAssignedCounter(): void {
    if (this.authService.isAdmin()) { this.assignedCounterCode.set(''); return; }
    const empCode = (this.authService.userCode || '').trim();
    if (!empCode || empCode === this.assignedLoadedFor) return;
    this.employeeService.getEmployee(empCode).subscribe({
      next: (res: any) => {
        const data = typeof res === 'string' ? (() => { try { return JSON.parse(res); } catch { return null; } })() : res;
        const code = String(data?.data?.Counter_Code || '').trim();
        this.assignedLoadedFor = empCode;
        this.assignedCounterCode.set(code);
        // Munnadi counter select pannala na assigned counter-ah highlight
        if (code && !this.selectedCounterCode()) this.selectedCounterCode.set(code);
      },
      error: () => { /* API pazhaya version-na ellaa counters-um kaatum */ }
    });
  }

  ngOnInit() {
    this.loadCounters();
  }

  getVal(obj: any, key: string, defaultValue: any = ''): any {
    if (!obj) return defaultValue;
    const lowerKey = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lowerKey) {
        return obj[k];
      }
    }
    return defaultValue;
  }

  loadCounters() {
    let branchCode = this.authService.branchCode;
    if (!branchCode) {
      const loginData = localStorage.getItem('Login_Details');
      if (loginData) {
        try {
          const parsed = JSON.parse(loginData);
          branchCode = parsed.Branch_Code;
        } catch (e) {}
      }
    }
    if (!branchCode) {
      branchCode = localStorage.getItem('Branch_Code') || localStorage.getItem('selectedBranch') || 'BR001';
    }
    const cashierCode = (this.authService.userCode || this.authService.userName || 'admin').trim();

    this.tillShiftService.getBranchCountersWithStatus(branchCode, cashierCode).subscribe({
      next: (res: any) => {
        const data = res?.data || (Array.isArray(res) ? res : []);
        if (data && data.length > 0) {
          this.isLoading.set(false);
          const mapped: CounterCardItem[] = data.map((c: any, idx: number) => {
            const code = String(this.getVal(c, 'Counter_Code', '')).trim();
            const name = String(this.getVal(c, 'Counter_Name', code)).trim();
            const activeCashierCode = String(this.getVal(c, 'Active_Cashier_Code', '')).trim();
            const activeCashierName = String(this.getVal(c, 'Active_Cashier_Name', '')).trim();
            const lockStatusRaw = String(this.getVal(c, 'Lock_Status', 'AVAILABLE')).toUpperCase().trim();

            // Counter lock illa: ore counter-ah ethana system-la vena open pannalaam.
            // Vera cashier shift open pannirundhaalum adhe shift-la join aagum.
            const isLockedByOther = false;

            const isCurrentActive = lockStatusRaw === 'ACTIVE_CURRENT' ||
                                    (activeCashierCode !== '' && activeCashierCode.toLowerCase() === cashierCode.toLowerCase());

            let finalStatus: 'AVAILABLE' | 'LOCKED' | 'ACTIVE_CURRENT' = 'AVAILABLE';
            if (isLockedByOther) {
              finalStatus = 'LOCKED';
            } else if (isCurrentActive) {
              finalStatus = 'ACTIVE_CURRENT';
            }

            return {
              Counter_Index: Number(this.getVal(c, 'Counter_Index', idx + 1)),
              Counter_Code: code,
              Counter_Name: name,
              Branch_Code: String(this.getVal(c, 'Branch_Code', branchCode)),
              Counter_Type: String(this.getVal(c, 'Counter_Type', 'ALL')),
              Lock_Status: finalStatus,
              Is_Locked_By_Other: isLockedByOther,
              Active_Cashier_Code: activeCashierCode,
              Active_Cashier_Name: activeCashierName,
              Shift_Id: this.getVal(c, 'Shift_Id', null) ? Number(this.getVal(c, 'Shift_Id')) : undefined
            };
          });
          this.counters.set(mapped);
        } else {
          // Fallback to standard counter list from M_Counter_Master
          this.fetchStandardCountersFallback(branchCode);
        }
      },
      error: () => {
        // Fallback gracefully
        this.fetchStandardCountersFallback(branchCode);
      }
    });
  }

  private fetchStandardCountersFallback(branchCode: string) {
    this.counterService.getCounters(branchCode).subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        const list = res?.data || (Array.isArray(res) ? res : []);
        const mapped: CounterCardItem[] = list.map((c: any, idx: number) => {
          const code = String(this.getVal(c, 'Counter_Code', this.getVal(c, 'Counter_Name', `Counter ${idx + 1}`))).trim();
          const name = String(this.getVal(c, 'Counter_Name', code)).trim();
          return {
            Counter_Index: idx + 1,
            Counter_Code: code,
            Counter_Name: name,
            Branch_Code: String(this.getVal(c, 'Branch_Code', branchCode)),
            Counter_Type: String(this.getVal(c, 'Counter_Type', 'ALL')),
            Lock_Status: 'AVAILABLE' as const,
            Is_Locked_By_Other: false,
            Active_Cashier_Code: '',
            Active_Cashier_Name: ''
          };
        });
        this.counters.set(mapped);
      },
      error: () => {
        this.isLoading.set(false);
        this.counters.set([]);
      }
    });
  }

  formatCounterMessage(rawMessage: string, targetCounter?: CounterCardItem): string {
    if (!rawMessage) return 'This counter is currently in use or you already have an active shift on another counter.';
    let msg = rawMessage;
    const counterList = [...(this.counters() || [])];
    if (targetCounter && !counterList.some((c) => c.Counter_Code === targetCounter.Counter_Code)) {
      counterList.push(targetCounter);
    }
    for (const c of counterList) {
      if (c.Counter_Code && c.Counter_Name && c.Counter_Name.trim() !== '') {
        const code = c.Counter_Code.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const name = c.Counter_Name.trim();
        // Replace "Counter C00001" or "Till C00001" with counter name (e.g. "MAIN COUNTER")
        msg = msg.replace(new RegExp(`(?:Counter|Till)[\\s:]*${code}\\b`, 'gi'), name);
        // Replace any remaining standalone code like "C00001" with counter name
        msg = msg.replace(new RegExp(`\\b${code}\\b`, 'gi'), name);
      }
      if (c.Active_Cashier_Code && c.Active_Cashier_Name && c.Active_Cashier_Name.trim() !== '') {
        const empCode = c.Active_Cashier_Code.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const empName = c.Active_Cashier_Name.trim();
        msg = msg.replace(new RegExp(`\\b${empCode}\\b`, 'gi'), empName);
      }
    }
    const currentUserCode = (this.authService.userCode || '').trim();
    const currentUserName = (this.authService.userName || '').trim();
    if (currentUserCode && currentUserName && currentUserCode.toLowerCase() !== currentUserName.toLowerCase()) {
      const escapedCode = currentUserCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      msg = msg.replace(new RegExp(`\\b${escapedCode}\\b`, 'gi'), currentUserName);
    }
    msg = msg.replace(/\b(?:EMP|USR)\d+\b/gi, currentUserName || 'Cashier');
    msg = msg.replace(/\(\s*(?:Counter|Till)\s*:\s*C\d+\s*\)/gi, '');
    msg = msg.replace(/\b(?:Counter|Till)\s+C\d{3,}\b/gi, 'another counter');
    msg = msg.replace(/\bC\d{3,}\b/g, 'another counter');
    return msg.replace(/\s{2,}/g, ' ').trim();
  }

  selectCounter(counter: CounterCardItem) {
    if (counter.Is_Locked_By_Other || counter.Lock_Status === 'LOCKED') {
      const cashierDisplay = counter.Active_Cashier_Name?.trim() || 'Another Cashier';
      Swal.fire({
        icon: 'error',
        title: 'Counter Locked',
        text: `This counter (${counter.Counter_Name}) is currently locked and in use by Cashier: ${cashierDisplay}. Please choose an available counter.`,
        confirmButtonText: 'OK',
        confirmButtonColor: '#d33',
        showDenyButton: false,
        showCancelButton: false,
        showCloseButton: false
      });
      return;
    }

    const branchCode = counter.Branch_Code || this.authService.branchCode || 'BR001';
    const cashierCode = this.authService.userCode || this.authService.userName || 'admin';
    const cashierName = this.authService.userName || cashierCode;

    // Call Lock API
    this.tillShiftService.lockCounter({
      Branch_Code: branchCode,
      Counter_Code: counter.Counter_Code,
      Cashier_Code: cashierCode,
      Cashier_Name: cashierName
    }).subscribe({
      next: (res: any) => {
        if (res?.status === false) {
          const formattedMsg = this.formatCounterMessage(res?.message, counter);
          Swal.fire({
            icon: 'warning',
            title: 'Unable to Lock Counter',
            text: formattedMsg,
            confirmButtonText: 'OK',
            confirmButtonColor: '#eab308',
            showDenyButton: false,
            showCancelButton: false,
            showCloseButton: false
          });
          this.loadCounters();
          return;
        }

        // Successfully locked
        this.selectedCounterCode.set(counter.Counter_Code);
        localStorage.setItem('Till_Code', counter.Counter_Code);
        localStorage.setItem('Till_Name', counter.Counter_Name);

        this.counterSelected.emit(counter);
        this.closeModal();
      },
      error: () => {
        // Offline or fallback lock
        this.selectedCounterCode.set(counter.Counter_Code);
        localStorage.setItem('Till_Code', counter.Counter_Code);
        localStorage.setItem('Till_Name', counter.Counter_Name);

        this.counterSelected.emit(counter);
        this.closeModal();
      }
    });
  }

  closeModal() {
    this.modalClosed.emit();
  }
}
