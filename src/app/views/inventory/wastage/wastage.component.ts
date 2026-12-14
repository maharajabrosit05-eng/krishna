import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { WastageService } from './wastage.service';
import { WastageSaveRequest, WastageItemInput } from './models/wastage.model';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { RawMaterialModel } from '../raw-material/models/raw-material.model';
import { ProductionService } from '../production/production.service';

@Component({
  selector: 'app-wastage',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './wastage.component.html',
  styleUrls: ['./wastage.component.scss']
})
export class WastageComponent implements OnInit {
  rawMaterials: RawMaterialModel[] = [];
  wastageLogs: any[] = [];

  loading = false;
  saving = false;
  showModal = false;

  branchCode = 'B00001';

  newWastage: WastageSaveRequest = this.getEmptyWastage();
  activeItem: WastageItemInput = this.getEmptyItem();

  columns: TableColumn[] = [
    { key: 'Ref_No', label: 'Wastage No', sortable: true },
    { key: 'Item_Name', label: 'Damaged / Spoiled Item', sortable: true },
    { key: 'Qty_Out', label: 'Wasted Qty', type: 'number', alignment: 'right', sortable: true },
    { key: 'Total_Amount', label: 'Loss Value (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Transaction_Date', label: 'Time', type: 'date', sortable: true },
    { key: 'Remarks', label: 'Reason / Notes', sortable: true }
  ];

  constructor(
    private wastageService: WastageService,
    private rawMaterialService: RawMaterialService,
    private productionService: ProductionService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadRawMaterials();
    this.loadWastageLogs();
  }

  getEmptyWastage(): WastageSaveRequest {
    return {
      Branch_Code: this.branchCode,
      Reason: 'Expired / Spoiled / Burnt',
      Notes: '',
      Created_By: 'Admin',
      Items: []
    };
  }

  getEmptyItem(): WastageItemInput {
    return {
      Item_Code: '',
      Item_Name: '',
      UOM_Name: '',
      Qty: 1,
      Unit_Cost: 0,
      Notes: '',
      Line_Cost: 0
    };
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

  loadWastageLogs(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.productionService.getStockLedger(this.branchCode, 'ALL').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          const all = res.data || [];
          this.wastageLogs = all.filter((l: any) => (l.Transaction_Type || l.transaction_Type || '').toUpperCase().includes('WASTAGE'));
        } else {
          this.wastageLogs = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Error loading wastage records: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  openAddModal(): void {
    this.newWastage = this.getEmptyWastage();
    this.activeItem = this.getEmptyItem();
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  onItemSelect(): void {
    const selected = this.rawMaterials.find(m => m.Item_Code === this.activeItem.Item_Code);
    if (selected) {
      this.activeItem.Item_Name = selected.Item_Name;
      this.activeItem.UOM_Name = selected.UOM_Name || selected.UOM_Code;
      this.activeItem.Unit_Cost = selected.Cost_Price || 0;
      this.calcActiveItem();
    }
  }

  calcActiveItem(): void {
    const qty = Number(this.activeItem.Qty) || 0;
    const cost = Number(this.activeItem.Unit_Cost) || 0;
    this.activeItem.Line_Cost = qty * cost;
  }

  addItem(): void {
    if (!this.activeItem.Item_Code) {
      this.toastService.show('error', 'Select an item.');
      return;
    }
    if (this.activeItem.Qty <= 0) {
      this.toastService.show('error', 'Qty must be greater than zero.');
      return;
    }

    this.calcActiveItem();
    this.newWastage.Items.push({ ...this.activeItem });
    this.activeItem = this.getEmptyItem();
  }

  removeItem(index: number): void {
    this.newWastage.Items.splice(index, 1);
  }

  get totalLossValue(): number {
    return this.newWastage.Items.reduce((acc, curr) => acc + (Number(curr.Line_Cost) || 0), 0);
  }

  saveWastage(): void {
    if (!this.newWastage.Items || this.newWastage.Items.length === 0) {
      this.toastService.show('error', 'Please add at least one item to record wastage.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.wastageService.saveWastage(this.newWastage).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Wastage recorded successfully.');
          this.closeModal();
          this.loadWastageLogs();
        } else {
          this.toastService.show('error', res.message || 'Failed to save wastage.');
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
