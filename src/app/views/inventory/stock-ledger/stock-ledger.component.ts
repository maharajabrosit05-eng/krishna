import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { StockLedgerService } from './stock-ledger.service';
import { StockLedgerItem } from './models/stock-ledger.model';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { RawMaterialModel } from '../raw-material/models/raw-material.model';

@Component({
  selector: 'app-stock-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './stock-ledger.component.html',
  styleUrls: ['./stock-ledger.component.scss']
})
export class StockLedgerComponent implements OnInit {
  ledgerRecords: StockLedgerItem[] = [];
  rawMaterials: RawMaterialModel[] = [];

  loading = false;
  branchCode = 'B00001';
  selectedItemCode = 'ALL';
  selectedTransactionType = 'ALL';
  fromDate = '';
  toDate = '';

  columns: TableColumn[] = [
    { key: 'Transaction_Date', label: 'Date & Time', type: 'date', sortable: true },
    { key: 'Item_Name', label: 'Raw Material Item', sortable: true },
    { key: 'Transaction_Type', label: 'Type', type: 'badge', sortable: true },
    { key: 'Ref_No', label: 'Ref / Bill / Batch #', sortable: true },
    { key: 'Qty_In', label: 'Inward (+)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Qty_Out', label: 'Outward (-)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Balance_Qty', label: 'Balance Stock', type: 'number', alignment: 'right', sortable: true },
    { key: 'Unit_Cost', label: 'Cost Rate (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Total_Amount', label: 'Total (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Remarks', label: 'Remarks / Notes', sortable: true }
  ];

  constructor(
    private stockLedgerService: StockLedgerService,
    private rawMaterialService: RawMaterialService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const today = new Date().toISOString().split('T')[0];
    this.fromDate = today;
    this.toDate = today;

    this.loadRawMaterials();
    this.loadLedger();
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

  loadLedger(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.stockLedgerService.getStockLedger(
      this.branchCode,
      this.selectedItemCode,
      this.fromDate || undefined,
      this.toDate || undefined
    ).subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          let list: StockLedgerItem[] = res.data || [];
          if (this.selectedTransactionType !== 'ALL') {
            list = list.filter(x => x.Transaction_Type === this.selectedTransactionType);
          }
          this.ledgerRecords = list;
        } else {
          this.ledgerRecords = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Error loading stock ledger: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }
}
