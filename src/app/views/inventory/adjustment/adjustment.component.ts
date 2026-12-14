import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { StockAdjustmentService } from './adjustment.service';
import { StockAdjustmentSaveRequest } from './models/adjustment.model';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { RawMaterialModel } from '../raw-material/models/raw-material.model';
import { ProductionService } from '../production/production.service';

@Component({
  selector: 'app-adjustment',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './adjustment.component.html',
  styleUrls: ['./adjustment.component.scss']
})
export class StockAdjustmentComponent implements OnInit {
  rawMaterials: RawMaterialModel[] = [];
  adjustmentLogs: any[] = [];

  loading = false;
  saving = false;
  showModal = false;

  branchCode = 'B00001';

  newAdjustment: StockAdjustmentSaveRequest = {
    Branch_Code: this.branchCode,
    Item_Code: '',
    Physical_Qty: 0,
    Reason: 'Monthly Physical Stock Audit',
    Created_By: 'Admin'
  };

  selectedItemUom = '';

  columns: TableColumn[] = [
    { key: 'Ref_No', label: 'Adjustment Ref', sortable: true },
    { key: 'Item_Name', label: 'Item Audited', sortable: true },
    { key: 'Qty_In', label: 'Adjusted Qty (+)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Qty_Out', label: 'Adjusted Qty (-)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Balance_Qty', label: 'New Balance', type: 'number', alignment: 'right', sortable: true },
    { key: 'Transaction_Date', label: 'Audit Time', type: 'date', sortable: true },
    { key: 'Remarks', label: 'Audit Reason', sortable: true }
  ];

  constructor(
    private adjustmentService: StockAdjustmentService,
    private rawMaterialService: RawMaterialService,
    private productionService: ProductionService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadRawMaterials();
    this.loadAdjustmentLogs();
  }

  loadRawMaterials(): void {
    this.rawMaterialService.getItems('A').subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        const getVal = (obj: any, key: string) => {
          if (!obj) return '';
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const target = key.toLowerCase();
          const found = Object.keys(obj).find(k => k.toLowerCase() === target);
          return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
        };
        this.rawMaterials = rawList.map((m: any) => ({
          Item_Code: getVal(m, 'Item_Code'),
          Item_Name: getVal(m, 'Item_Name'),
          Category_Code: getVal(m, 'Category_Code'),
          Category_Name: getVal(m, 'Category_Name'),
          UOM_Code: getVal(m, 'UOM_Code'),
          UOM_Name: getVal(m, 'UOM_Name'),
          Cost_Price: Number(getVal(m, 'Cost_Price')) || 0,
          Min_Stock_Alert: Number(getVal(m, 'Min_Stock_Alert')) || 5,
          Is_Active: getVal(m, 'Is_Active') || 'A'
        }));
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  loadAdjustmentLogs(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.productionService.getStockLedger(this.branchCode, 'ALL').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          const all = res.data || [];
          this.adjustmentLogs = all.filter((l: any) => (l.Transaction_Type || l.transaction_Type || '').toUpperCase().includes('ADJUSTMENT'));
        } else {
          this.adjustmentLogs = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Error loading adjustment logs: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  openAddModal(): void {
    this.newAdjustment = {
      Branch_Code: this.branchCode,
      Item_Code: this.rawMaterials.length > 0 ? this.rawMaterials[0].Item_Code || '' : '',
      Physical_Qty: 0,
      Reason: 'Monthly Physical Stock Audit',
      Created_By: 'Admin'
    };
    this.onItemChange();
    this.showModal = true;
  }

  onItemChange(): void {
    const selected = this.rawMaterials.find(m => m.Item_Code === this.newAdjustment.Item_Code);
    this.selectedItemUom = selected ? (selected.UOM_Name || selected.UOM_Code) : '';
  }

  closeModal(): void {
    this.showModal = false;
  }

  saveAdjustment(): void {
    if (!this.newAdjustment.Item_Code) {
      this.toastService.show('error', 'Select a raw material item.');
      return;
    }
    if (this.newAdjustment.Physical_Qty < 0) {
      this.toastService.show('error', 'Physical count cannot be negative.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.adjustmentService.saveAdjustment(this.newAdjustment).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Stock adjusted successfully.');
          this.closeModal();
          this.loadAdjustmentLogs();
        } else {
          this.toastService.show('error', res.message || 'Failed to adjust stock.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.saving = false;
        this.toastService.show('error', 'Server error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }
}
