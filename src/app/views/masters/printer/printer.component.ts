import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { PrinterService } from './printer.service';
import { BranchService } from '../branch/branch.service';
import { PrinterRow } from './models/printer.model';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

@Component({
  selector: 'app-printer',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './printer.component.html',
  styleUrls: ['./printer.component.scss']
})
export class PrinterComponent implements OnInit, OnDestroy {
  printers: PrinterRow[] = [];
  branches: any[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentPrinter: PrinterRow = {};
  printerToDelete: PrinterRow | null = null;
  selectedFilterBranch: string = localStorage.getItem('Branch_Code') || 'B00001';
  private fetchSubscription?: Subscription;

  public printWidthList: any[] = [
    { Printer_Width: '3 Inch / 72 mm' },
    { Printer_Width: '2 Inch / 48 mm' }
  ];
  public interfaceList: any[] = [
    { Printer_Interface: 'Printer Driver' },
    { Printer_Interface: 'Ethernet' },
    { Printer_Interface: 'Bluetooth' }
  ];

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'Printer_Name', label: 'Printer Name', sortable: true },
    { key: 'Printer_Interface', label: 'Interface', sortable: true },
    { key: 'IP_Address', label: 'IP Address', sortable: true },
    { key: 'Port_Number', label: 'Port', sortable: true },
    { key: 'Bluetooth_Name', label: 'Bluetooth Name', sortable: true },
    { key: 'Paper_Size', label: 'Paper Size', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private printerService: PrinterService,
    private branchService: BranchService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.fetchData();
    this.loadDropdowns();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  onFilterBranchChange(): void {
    this.fetchPrinters();
  }

  // ===== API CALL SECTION (list & branches) =====
  fetchData() {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription = forkJoin({
      printers: this.printerService.getPrinters(this.selectedFilterBranch),
      branches: this.branchService.getBranches()
    })
      .pipe(
        finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          this.branches = (res.branches?.data || []).filter((b: any) => b.Is_Active === 'A' || b.Is_Active === 'Y');
          const list = res.printers?.data || [];
          this.printers = (list || [])
            .sort((a: PrinterRow, b: PrinterRow) => (b.Printer_Code || '').localeCompare(a.Printer_Code || ''))
            .map((p: PrinterRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === p.Branch_Code);
              return {
                ...p,
                Branch_Name: p.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Printers Error:', err);
          this.toastService.error('Printer', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  fetchPrinters(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.printerService.getPrinters(this.selectedFilterBranch)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.printers = (list || [])
            .sort((a: PrinterRow, b: PrinterRow) => (b.Printer_Code || '').localeCompare(a.Printer_Code || ''))
            .map((p: PrinterRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === p.Branch_Code);
              return {
                ...p,
                Branch_Name: p.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Printers Error:', err);
          this.toastService.error('Printer', 'Failed to load printers.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  savePrinter(form?: any) {
    if (!this.currentPrinter.Branch_Code) {
      this.toastService.error('Printer', 'Branch selection is required.');
      return;
    }
    if (!this.currentPrinter.Printer_Name?.trim()) {
      this.toastService.error('Printer', 'Printer Name is required.');
      return;
    }

    if (!this.currentPrinter.Printer_Interface) {
      this.toastService.error('Printer', 'Printer Interface is required.');
      return;
    }

    // Validation based on interface
    if (this.currentPrinter.Printer_Interface === 'Ethernet') {
      if (!this.currentPrinter.IP_Address?.trim()) {
        this.toastService.error('Printer', 'IP Address is required for Ethernet interface.');
        return;
      }
      if (!this.currentPrinter.Port_Number) {
        this.currentPrinter.Port_Number = 9100; // default raw port
      }
    } else if (this.currentPrinter.Printer_Interface === 'Bluetooth') {
      if (!this.currentPrinter.Bluetooth_Name?.trim()) {
        this.toastService.error('Printer', 'Bluetooth Name is required.');
        return;
      }
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Name and Interface check inside same branch (case-insensitive)
    const nameExists = this.printers.some(
      p => p.Branch_Code === this.currentPrinter.Branch_Code &&
        p.Printer_Name?.toLowerCase().trim() === this.currentPrinter.Printer_Name?.toLowerCase().trim() &&
        p.Printer_Interface?.toLowerCase().trim() === this.currentPrinter.Printer_Interface?.toLowerCase().trim() &&
        p.Printer_Code !== this.currentPrinter.Printer_Code
    );
    if (nameExists) {
      this.toastService.error('Printer', 'Printer with this Name and Interface already exists for this branch.');
      this.saving = false;
      return;
    }

    // Normalizing properties
    if (this.currentPrinter.Printer_Interface !== 'Ethernet') {
      this.currentPrinter.IP_Address = undefined;
      this.currentPrinter.Port_Number = undefined;
    }
    if (this.currentPrinter.Printer_Interface !== 'Bluetooth') {
      this.currentPrinter.Bluetooth_Name = undefined;
      this.currentPrinter.Bluetooth_Address = undefined;
    }

    const selectedBranch = this.branches.find(b => b.Branch_Code === this.currentPrinter.Branch_Code);
    const branchNameStr = selectedBranch?.Branch_Name || '';

    if (this.isEditMode) {
      const payload = {
        ...this.currentPrinter,
        Branch_Name: branchNameStr,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const updatedItem = { ...payload };
      this.printers = this.printers.map(p => p.Printer_Code === updatedItem.Printer_Code ? updatedItem : p);
      this.safeDetectChanges();

      this.printerService.updatePrinter(payload.Printer_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Printer', 'Updated successfully.');
            this.closeModal();
            this.fetchPrinters(true);
          },
          error: (err) => {
            console.error('Update Printer Error:', err);
            this.toastService.error('Printer', 'Failed to update printer.');
            this.fetchPrinters();
          }
        });
    } else {
      const payload = {
        ...this.currentPrinter,
        Branch_Name: branchNameStr,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Printer_Code: tempCode };
      this.printers = [optItem, ...this.printers].map((p: any, index: number) => ({
        ...p,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.printerService.createPrinter(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Printer', 'Created successfully.');
            if (form) {
              form.resetForm({ Is_Active: 'A', Printer_Interface: 'Printer Driver', Paper_Size: '80MM', Branch_Code: '' });
            }
            this.currentPrinter = { Is_Active: 'A', Printer_Interface: 'Printer Driver', Paper_Size: '80MM', Branch_Code: '' };
            this.fetchPrinters(true);
          },
          error: (err) => {
            console.error('Create Printer Error:', err);
            this.toastService.error('Printer', 'Failed to create printer.');
            this.fetchPrinters();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.printerToDelete?.Printer_Code) return;
    this.deleting = true;

    const targetCode = this.printerToDelete.Printer_Code;
    this.printers = this.printers.filter(p => p.Printer_Code !== targetCode);
    this.safeDetectChanges();

    this.printerService.deletePrinter(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchPrinters(true);
        },
        error: (err) => {
          console.error('Delete Printer Error:', err);
          this.toastService.error('Printer', 'Failed to delete printer.');
          this.fetchPrinters();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    const defaultBranch = this.selectedFilterBranch !== 'ALL' ? this.selectedFilterBranch : (this.branches[0]?.Branch_Code || 'B00001');
    this.currentPrinter = { Is_Active: 'A', Printer_Interface: 'Printer Driver', Paper_Size: '80MM', Branch_Code: defaultBranch };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(printer: any) {
    this.isEditMode = true;
    this.currentPrinter = { ...printer };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentPrinter = {};
    this.safeDetectChanges();
  }

  openDeleteModal(printer: any) {
    this.printerToDelete = printer;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.printerToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentPrinter.Is_Active = event.target.checked ? 'A' : 'D';
  }

  onInterfaceChange() {
    this.currentPrinter.IP_Address = undefined;
    this.currentPrinter.Port_Number = undefined;
    this.currentPrinter.Bluetooth_Name = undefined;
    this.currentPrinter.Bluetooth_Address = undefined;
    this.safeDetectChanges();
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

  loadDropdowns() {
    this.printerService.getPrinterWidths().subscribe({
      next: (res: any) => {
        if (res && res.data && res.data.length > 0) {
          this.printWidthList = res.data;
        }
        this.safeDetectChanges();
      }
    });

    this.printerService.getPrinterInterfaces().subscribe({
      next: (res: any) => {
        if (res && res.data && res.data.length > 0) {
          this.interfaceList = res.data;
        }
        this.safeDetectChanges();
      }
    });
  }
}
