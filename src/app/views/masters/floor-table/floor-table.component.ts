import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { FloorTableService } from './floor-table.service';
import { BranchService } from '../branch/branch.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface FloorTableRow {
  sno?: number;
  Table_Id?: string;
  Table_Code?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Floor_Name?: string;
  Table_Name?: string;
  Chair?: string | number;
  Shape_Type?: string;
  Seats_Config_JSON?: string;
  Merged_Parent_Code?: string;
  Is_Virtual_Merged?: boolean;
  Position_X?: number;
  Position_Y?: number;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-floor-table',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './floor-table.component.html',
  styleUrls: ['./floor-table.component.scss']
})
export class FloorTableComponent implements OnInit, OnDestroy {
  floorTables: FloorTableRow[] = [];
  branches: any[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentTable: FloorTableRow = {};
  tableToDelete: FloorTableRow | null = null;
  tableSeatsConfig = { top: 2, bottom: 2, left: 0, right: 0 };
  private fetchSubscription?: Subscription;

  get isLargeRoundTable(): boolean {
    return (Number(this.currentTable?.Chair || 0) > 10) && this.currentTable?.Shape_Type === 'ROUND';
  }

  get isLargeSquareTable(): boolean {
    return (Number(this.currentTable?.Chair || 0) > 8) && this.currentTable?.Shape_Type === 'SQUARE';
  }

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Branch_Name', label: 'Branch Name', sortable: true },
    { key: 'Floor_Name', label: 'Floor Name', sortable: true },
    { key: 'Table_Name', label: 'Table Name', sortable: true },
    { key: 'Shape_Type', label: 'Shape', sortable: true, alignment: 'center' },
    { key: 'Chair', label: 'Chairs', sortable: true, alignment: 'center' },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private floorTableService: FloorTableService,
    private branchService: BranchService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.fetchData();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  selectedFilterBranch: string = localStorage.getItem('Branch_Code') || 'B00001';

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  onFilterBranchChange(): void {
    this.fetchFloorTables();
  }

  // ===== API CALL SECTION (list & branches load) =====
  fetchData() {
    this.loading = true;
    this.safeDetectChanges();

    this.fetchSubscription = forkJoin({
      tables: this.floorTableService.getFloorTables(this.selectedFilterBranch),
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
          
          const tablesList = res.tables?.data || [];
          this.floorTables = tablesList
            .sort((a: FloorTableRow, b: FloorTableRow) => (b.Table_Code || '').localeCompare(a.Table_Code || ''))
            .map((t: FloorTableRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === t.Branch_Code);
              return {
                ...t,
                Branch_Name: t.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Floor Tables Error:', err);
          this.toastService.error('Floor Table', 'Failed to load master data.');
          this.safeDetectChanges();
        }
      });
  }

  fetchFloorTables(silent: boolean = false) {
    if (!silent) {
      this.loading = true;
    }
    this.floorTableService.getFloorTables(this.selectedFilterBranch)
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.floorTables = list
            .sort((a: FloorTableRow, b: FloorTableRow) => (b.Table_Code || '').localeCompare(a.Table_Code || ''))
            .map((t: FloorTableRow, index: number) => {
              const matchingBranch = this.branches.find((b: any) => b.Branch_Code === t.Branch_Code);
              return {
                ...t,
                Branch_Name: t.Branch_Name || matchingBranch?.Branch_Name || 'Unknown Branch',
                sno: index + 1
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Floor Tables Error:', err);
          this.toastService.error('Floor Table', 'Failed to refresh tables.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveFloorTable(form?: any) {
    if (!this.currentTable.Branch_Code) {
      this.toastService.error('Floor Table', 'Branch selection is required.');
      return;
    }
    if (!this.currentTable.Floor_Name?.trim()) {
      this.toastService.error('Floor Table', 'Floor name is required.');
      return;
    }
    if (!this.currentTable.Table_Name?.trim()) {
      this.toastService.error('Floor Table', 'Table name is required.');
      return;
    }
    if (this.currentTable.Chair === undefined || this.currentTable.Chair === null || this.currentTable.Chair === '') {
      this.toastService.error('Floor Table', 'Number of chairs is required.');
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate Check (case-insensitive check for Table Name inside same Floor and Branch)
    const tableExists = this.floorTables.some(
      t => t.Branch_Code === this.currentTable.Branch_Code &&
           t.Floor_Name?.toLowerCase().trim() === this.currentTable.Floor_Name?.toLowerCase().trim() &&
           t.Table_Name?.toLowerCase().trim() === this.currentTable.Table_Name?.toLowerCase().trim() &&
           t.Table_Code !== this.currentTable.Table_Code
    );
    if (tableExists) {
      this.toastService.error('Floor Table', 'Table name already exists on this floor.');
      this.saving = false;
      return;
    }

    // Set branch name for optimistic update
    const selectedBranch = this.branches.find(b => b.Branch_Code === this.currentTable.Branch_Code);
    const branchNameStr = selectedBranch?.Branch_Name || '';

    // Synchronize Seats_Config_JSON before saving
    this.currentTable.Seats_Config_JSON = JSON.stringify(this.tableSeatsConfig);

    if (this.isEditMode) {
      const payload = {
        ...this.currentTable,
        Branch_Name: branchNameStr,
        Chair: this.currentTable.Chair.toString(),
        Seats_Config_JSON: this.currentTable.Seats_Config_JSON,
        Updated_By: 'admin',
        Updated_On: now
      };
      
      // Optimistic update
      const updatedItem = { ...payload };
      this.floorTables = this.floorTables.map(t => t.Table_Code === updatedItem.Table_Code ? updatedItem : t);
      this.safeDetectChanges();

      this.floorTableService.updateFloorTable(payload.Table_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Floor Table', 'Updated successfully.');
            this.closeModal();
            this.fetchFloorTables(true);
          },
          error: (err) => {
            console.error('Update Floor Table Error:', err);
            this.toastService.error('Floor Table', 'Failed to update table.');
            this.fetchFloorTables();
          }
        });
    } else {
      const payload = {
        ...this.currentTable,
        Branch_Name: branchNameStr,
        Chair: this.currentTable.Chair.toString(),
        Seats_Config_JSON: this.currentTable.Seats_Config_JSON,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Table_Code: tempCode };
      this.floorTables = [optItem, ...this.floorTables].map((t: any, index: number) => ({
        ...t,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.floorTableService.createFloorTable(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Floor Table', 'Created successfully.');
            if (form) {
            form.resetForm({ Is_Active: 'A', Branch_Code: '' });
          }
          this.currentTable = { Is_Active: 'A', Branch_Code: '' };
            this.fetchFloorTables(true);
          },
          error: (err) => {
            console.error('Create Floor Table Error:', err);
            this.toastService.error('Floor Table', 'Failed to create table.');
            this.fetchFloorTables();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.tableToDelete?.Table_Code) return;
    this.deleting = true;

    const targetCode = this.tableToDelete.Table_Code;
    this.floorTables = this.floorTables.filter(t => t.Table_Code !== targetCode);
    this.safeDetectChanges();

    this.floorTableService.deleteFloorTable(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchFloorTables(true);
        },
        error: (err) => {
          console.error('Delete Floor Table Error:', err);
          this.toastService.error('Floor Table', 'Failed to delete table.');
          this.fetchFloorTables();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    const defaultBranch = this.selectedFilterBranch !== 'ALL' ? this.selectedFilterBranch : (this.branches[0]?.Branch_Code || 'B00001');
    this.tableSeatsConfig = { top: 2, bottom: 2, left: 0, right: 0 };
    this.currentTable = {
      Is_Active: 'A',
      Branch_Code: defaultBranch,
      Chair: 4,
      Shape_Type: 'RECTANGLE',
      Seats_Config_JSON: JSON.stringify(this.tableSeatsConfig)
    };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(table: any) {
    this.isEditMode = true;
    this.currentTable = { ...table };
    const shape = (this.currentTable.Shape_Type || 'RECTANGLE').toUpperCase();
    const totalChairs = parseInt(this.currentTable.Chair as any, 10) || 4;

    let parsedConfig: any = null;
    if (this.currentTable.Seats_Config_JSON) {
      try {
        parsedConfig = typeof this.currentTable.Seats_Config_JSON === 'string'
          ? JSON.parse(this.currentTable.Seats_Config_JSON)
          : this.currentTable.Seats_Config_JSON;
      } catch (e) {}
    }

    if (parsedConfig && (typeof parsedConfig.top === 'number' || typeof parsedConfig.bottom === 'number' || typeof parsedConfig.left === 'number' || typeof parsedConfig.right === 'number')) {
      this.tableSeatsConfig = {
        top: Math.max(0, Number(parsedConfig.top) || 0),
        bottom: Math.max(0, Number(parsedConfig.bottom) || 0),
        left: Math.max(0, Number(parsedConfig.left) || 0),
        right: Math.max(0, Number(parsedConfig.right) || 0)
      };
    } else {
      if (shape === 'SQUARE') {
        if (totalChairs <= 1) this.tableSeatsConfig = { top: 1, bottom: 0, left: 0, right: 0 };
        else if (totalChairs === 2) this.tableSeatsConfig = { top: 1, bottom: 1, left: 0, right: 0 };
        else if (totalChairs === 3) this.tableSeatsConfig = { top: 1, bottom: 1, left: 1, right: 0 };
        else if (totalChairs === 4) this.tableSeatsConfig = { top: 1, bottom: 1, left: 1, right: 1 };
        else if (totalChairs <= 6) this.tableSeatsConfig = { top: 2, bottom: 2, left: 1, right: 1 };
        else if (totalChairs <= 8) this.tableSeatsConfig = { top: 2, bottom: 2, left: 2, right: 2 };
        else if (totalChairs <= 10) this.tableSeatsConfig = { top: 3, bottom: 3, left: 2, right: 2 };
        else {
          const perSide = Math.floor(totalChairs / 4);
          const rem = totalChairs % 4;
          if (rem === 0) this.tableSeatsConfig = { top: perSide, bottom: perSide, left: perSide, right: perSide };
          else if (rem === 2) this.tableSeatsConfig = { top: perSide + 1, bottom: perSide + 1, left: perSide, right: perSide };
          else this.tableSeatsConfig = { top: perSide + 1, bottom: perSide, left: perSide, right: perSide };
        }
      } else {
        if (totalChairs <= 1) this.tableSeatsConfig = { top: 1, bottom: 0, left: 0, right: 0 };
        else if (totalChairs === 2) this.tableSeatsConfig = { top: 1, bottom: 1, left: 0, right: 0 };
        else {
          const half = Math.ceil(totalChairs / 2);
          this.tableSeatsConfig = { top: half, bottom: totalChairs - half, left: 0, right: 0 };
        }
      }
    }

    this.currentTable.Seats_Config_JSON = JSON.stringify(this.tableSeatsConfig);
    this.showModal = true;
    this.safeDetectChanges();
  }

  onSideSeatCountChange(): void {
    const top = Math.max(0, Number(this.tableSeatsConfig.top) || 0);
    const bottom = Math.max(0, Number(this.tableSeatsConfig.bottom) || 0);
    const left = Math.max(0, Number(this.tableSeatsConfig.left) || 0);
    const right = Math.max(0, Number(this.tableSeatsConfig.right) || 0);
    this.tableSeatsConfig = { top, bottom, left, right };

    const total = top + bottom + left + right;
    this.currentTable.Chair = total > 0 ? total : 1;
    this.currentTable.Seats_Config_JSON = JSON.stringify(this.tableSeatsConfig);
    this.safeDetectChanges();
  }

  onTotalChairsInputChange(): void {
    const total = Math.max(1, parseInt(this.currentTable.Chair as any, 10) || 1);
    const shape = (this.currentTable.Shape_Type || 'RECTANGLE').toUpperCase();

    if (shape === 'SQUARE') {
      if (total <= 1) this.tableSeatsConfig = { top: 1, bottom: 0, left: 0, right: 0 };
      else if (total === 2) this.tableSeatsConfig = { top: 1, bottom: 1, left: 0, right: 0 };
      else if (total === 3) this.tableSeatsConfig = { top: 1, bottom: 1, left: 1, right: 0 };
      else if (total === 4) this.tableSeatsConfig = { top: 1, bottom: 1, left: 1, right: 1 };
      else if (total <= 6) this.tableSeatsConfig = { top: 2, bottom: 2, left: 1, right: 1 };
      else if (total <= 8) this.tableSeatsConfig = { top: 2, bottom: 2, left: 2, right: 2 };
      else if (total <= 10) this.tableSeatsConfig = { top: 3, bottom: 3, left: 2, right: 2 };
      else {
        const perSide = Math.floor(total / 4);
        const rem = total % 4;
        if (rem === 0) this.tableSeatsConfig = { top: perSide, bottom: perSide, left: perSide, right: perSide };
        else if (rem === 2) this.tableSeatsConfig = { top: perSide + 1, bottom: perSide + 1, left: perSide, right: perSide };
        else this.tableSeatsConfig = { top: perSide + 1, bottom: perSide, left: perSide, right: perSide };
      }
    } else if (total <= 1) {
      this.tableSeatsConfig = { top: 1, bottom: 0, left: 0, right: 0 };
    } else {
      const half = Math.ceil(total / 2);
      this.tableSeatsConfig = { top: half, bottom: total - half, left: 0, right: 0 };
    }
    this.currentTable.Seats_Config_JSON = JSON.stringify(this.tableSeatsConfig);
    this.safeDetectChanges();
  }

  onShapeTypeChange(): void {
    this.onTotalChairsInputChange();
  }

  applyChairPreset(top: number, bottom: number, left: number, right: number): void {
    this.tableSeatsConfig = { top, bottom, left, right };
    this.currentTable.Chair = top + bottom + left + right;
    this.currentTable.Seats_Config_JSON = JSON.stringify(this.tableSeatsConfig);
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentTable = {};
    this.safeDetectChanges();
  }

  openDeleteModal(table: any) {
    this.tableToDelete = table;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.tableToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentTable.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
