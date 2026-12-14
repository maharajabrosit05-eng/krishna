import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { ValuationService } from './valuation.service';
import { StockValuationItem } from './models/valuation.model';

@Component({
  selector: 'app-valuation',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './valuation.component.html',
  styleUrls: ['./valuation.component.scss']
})
export class ValuationComponent implements OnInit {
  valuationItems: StockValuationItem[] = [];
  loading = false;
  branchCode = 'B00001';

  columns: TableColumn[] = [
    //{ key: 'Item_Code', label: 'Item Code', sortable: true },
    { key: 'Item_Name', label: 'Raw Material Item', sortable: true },
    { key: 'Category_Name', label: 'Category', sortable: true },
    { key: 'Current_Stock', label: 'Live Stock', type: 'number', alignment: 'right', sortable: true },
    { key: 'UOM_Name', label: 'Unit', sortable: true },
    { key: 'Unit_Cost', label: 'Cost Rate (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Total_Stock_Value', label: 'Total Value (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Stock_Status', label: 'Status', type: 'badge', sortable: true }
  ];

  constructor(
    private valuationService: ValuationService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadValuation();
  }

  loadValuation(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.valuationService.getStockValuation(this.branchCode).subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          this.valuationItems = res.data || [];
        } else {
          this.valuationItems = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load stock valuation: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  get totalInventoryWorth(): number {
    return this.valuationItems.reduce((acc, curr) => acc + (Number(curr.Total_Stock_Value) || 0), 0);
  }

  get totalUniqueItems(): number {
    return this.valuationItems.length;
  }
}
