import { Component, inject, OnInit, signal, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

import {
  ContainerComponent,
  DropdownComponent,
  DropdownItemDirective,
  DropdownMenuDirective,
  DropdownToggleDirective,
  HeaderComponent,
  HeaderNavComponent
} from '@coreui/angular';
import { BranchService } from '../../../views/masters/branch/branch.service';
import { CounterService } from '../../../views/masters/counter/counter.service';
import { SidebarToggleService } from '../../../shared/services/sidebar-toggle.service';
import { ChatbotService } from '../../../shared/services/chatbot.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CounterSelectionModalComponent, CounterCardItem } from '../../../shared/components/counter-selection-modal/counter-selection-modal.component';
import { BranchSettingsService } from '../../../views/settings/branch-settings.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-default-header',
  templateUrl: './default-header.component.html',
  styleUrls: ['./default-header.component.scss'],
  imports: [
    CommonModule,
    ContainerComponent,
    HeaderNavComponent,
    DropdownComponent,
    DropdownToggleDirective,
    DropdownMenuDirective,
    DropdownItemDirective,
    CounterSelectionModalComponent
  ]
})
export class DefaultHeaderComponent extends HeaderComponent implements OnInit {
  // Inject services
  readonly #branchService = inject(BranchService);
  readonly #counterService = inject(CounterService);
  readonly #branchSettingsService = inject(BranchSettingsService);
  readonly sidebarToggleService = inject(SidebarToggleService);
  readonly chatbotService = inject(ChatbotService);
  readonly authService = inject(AuthService);
  private router = inject(Router);
  
  // State variables
  branches = signal<any[]>([]);
  tills = signal<any[]>([]);
  selectedBranch = signal<string>('Delhi (Main Branch)');
  selectedTill = signal<string>('Select Counter');
  currentTheme = signal<'light' | 'dark'>('light');
  isCounterModalOpen = signal<boolean>(false);


  constructor() {
    super();
  }

  toggleSidebar() {
    this.sidebarToggleService.toggle();
  }

  toggleMobileSidebar() {
    this.sidebarToggleService.toggle();
  }

  toggleChatbot() {
    this.chatbotService.toggle();
  }

  sidebarId = input('sidebar1');

  ngOnInit() {
    this.fetchBranches();
    this.fetchTills();
    
    // Resolve theme dynamically from branch display settings
    const loginData = localStorage.getItem('Login_Details');
    let branchCode = '';
    if (loginData) {
      try {
        const parsed = JSON.parse(loginData);
        branchCode = parsed.Branch_Code || '';
      } catch (e) {}
    }

    const savedTheme = (localStorage.getItem('app-theme') as 'light' | 'dark') || 'light';
    const themeToApply = savedTheme;

    this.currentTheme.set(themeToApply);
    document.documentElement.setAttribute('data-theme', themeToApply);
  }

  fetchBranches() {
    this.#branchService.getBranches().subscribe({
      next: (data: any) => {
        const active = (data.data || []).filter((b: any) => b.Is_Active === 'Y' || b.Is_Active === 'A');
        this.branches.set(active);
        
        // Check if branch is already stored in Login_Details
        const loginData = localStorage.getItem('Login_Details');
        let currentCode = '';
        if (loginData) {
          try {
            const parsed = JSON.parse(loginData);
            currentCode = parsed.Branch_Code || '';
          } catch(e){}
        }
        
        if (active.length > 0) {
          let foundBranch = active.find((b: any) => b.Branch_Code === currentCode);
          
          // Default to Villivakkam if no active branch is stored
          if (!foundBranch) {
            foundBranch = active.find((b: any) => (b.Branch_Name || '').toLowerCase().includes('villivakkam'));
          }
          
          // Fallback to first branch
          if (!foundBranch) {
            foundBranch = active[0];
          }
          
          if (foundBranch) {
            this.selectedBranch.set(foundBranch.Branch_Name || 'Select Branch');
            // Sync with storage
            if (loginData) {
              try {
                const parsed = JSON.parse(loginData);
                parsed.Branch_Code = foundBranch.Branch_Code;
                parsed.Branch_Name = foundBranch.Branch_Name;
                localStorage.setItem('Login_Details', JSON.stringify(parsed));
              } catch(e){}
            } else {
              const details = { Branch_Code: foundBranch.Branch_Code, Branch_Name: foundBranch.Branch_Name };
              localStorage.setItem('Login_Details', JSON.stringify(details));
            }
            localStorage.setItem('Branch_Code', foundBranch.Branch_Code);
            localStorage.setItem('Branch_Name', foundBranch.Branch_Name);
          }
        }
      },
      error: () => {
        this.branches.set([{ Branch_Code: 'B00014', Branch_Name: 'Delhi (Main Branch)', Is_Active: 'Y' }]);
      }
    });
  }

  selectBranch(branchName: string) {
    const b = this.branches().find(x => x.Branch_Name === branchName);
    if (!b) return;
    
    const loginData = localStorage.getItem('Login_Details');
    let currentCode = '';
    if (loginData) {
      try {
        currentCode = JSON.parse(loginData).Branch_Code || '';
      } catch(e){}
    }
    if (b.Branch_Code === currentCode) return;

    Swal.fire({
      title: 'Switch Branch?',
      text: `Are you sure you want to switch to the ${b.Branch_Name} branch? Unsaved changes on your current screen will be lost.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Switch',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#3b82f6',
      cancelButtonColor: '#475569'
    }).then((result) => {
      if (result.isConfirmed) {
        this.selectedBranch.set(b.Branch_Name);
        if (loginData) {
          try {
            const parsed = JSON.parse(loginData);
            parsed.Branch_Code = b.Branch_Code;
            parsed.Branch_Name = b.Branch_Name;
            localStorage.setItem('Login_Details', JSON.stringify(parsed));
          } catch(e){}
        } else {
          const details = { Branch_Code: b.Branch_Code, Branch_Name: b.Branch_Name };
          localStorage.setItem('Login_Details', JSON.stringify(details));
        }
        localStorage.setItem('Branch_Code', b.Branch_Code);
        localStorage.setItem('Branch_Name', b.Branch_Name);
        
        // Reload to let current screens re-fetch data for the new branch code
        window.location.reload();
      }
    });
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

  fetchTills() {
    if (localStorage.getItem('Till_Code') === 'C0000' || localStorage.getItem('Till_Name') === 'Direct Counter') {
      localStorage.removeItem('Till_Code');
      localStorage.removeItem('Till_Name');
      localStorage.removeItem('Shift_Code');
    }
    localStorage.removeItem('smart_pos_global_enable_counter_shift_session');

    this.#counterService.getCounters().subscribe({
      next: (res: any) => {
        const counters = res?.data || (Array.isArray(res) ? res : []);
        const activeTills = counters.map((c: any) => ({
          Till_Code: this.getVal(c, 'Counter_Code'),
          Till_Name: this.getVal(c, 'Counter_Name')
        }));
        this.tills.set(activeTills);

        // Retrieve till selection from storage
        const savedTillCode = localStorage.getItem('Till_Code');

        if (activeTills.length > 0) {
          const foundTill = activeTills.find((t: any) => t.Till_Code === savedTillCode);

          if (foundTill) {
            this.selectedTill.set(foundTill.Till_Name || 'Select Counter');
          } else {
            // Default fallback if saved counter is not found
            const defaultTill = activeTills.find((t: any) => (t.Till_Name || '').toLowerCase().includes('main')) || activeTills[0];
            if (defaultTill && this.authService.isAdmin()) {
              this.selectedTill.set(defaultTill.Till_Name || 'Main Counter');
              localStorage.setItem('Till_Code', defaultTill.Till_Code);
              localStorage.setItem('Till_Name', defaultTill.Till_Name);
            } else {
              this.selectedTill.set('Select Counter');
            }
          }
        } else {
          this.selectedTill.set('Select Counter');
        }
      },
      error: () => {
        this.tills.set([{ Till_Code: 'T01', Till_Name: 'Main Counter' }]);
        this.selectedTill.set('Select Counter');
      }
    });
  }

  isCounterShiftEnabled(): boolean {
    const loginData = localStorage.getItem('Login_Details');
    let branchCode = '';
    if (loginData) {
      try {
        branchCode = JSON.parse(loginData).Branch_Code || '';
      } catch (e) {}
    }
    if (!branchCode) branchCode = localStorage.getItem('Branch_Code') || '';
    return this.#branchSettingsService.isCounterShiftSessionEnabled(branchCode);
  }

  openCounterModal() {
    this.isCounterModalOpen.set(true);
  }

  onCounterSelected(counter: CounterCardItem) {
    const label = counter.Counter_Name || counter.Counter_Code;
    this.selectedTill.set(label);
    this.isCounterModalOpen.set(false);
    // Reload to apply selected counter to POS and receipt engines
    window.location.reload();
  }

  selectTill(tillName: string, tillCode: string) {
    this.openCounterModal();
  }


  toggleTheme() {
    const nextTheme = this.currentTheme() === 'light' ? 'dark' : 'light';
    this.currentTheme.set(nextTheme);
    localStorage.setItem('app-theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  }

  onLogout() {
    this.authService.logout().subscribe({
      next: () => {
        this.router.navigate(['/login']);
      },
      error: () => {
        this.router.navigate(['/login']);
      }
    });
  }
}
