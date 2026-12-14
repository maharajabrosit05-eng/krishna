import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { ProductionService } from './production.service';
import { KitchenProductionSaveRequest, KitchenProductionResponse } from './models/production.model';
import { RecipeService } from '../recipe/recipe.service';
import { RecipeSummaryListModel } from '../recipe/models/recipe.model';

@Component({
  selector: 'app-production',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './production.component.html',
  styleUrls: ['./production.component.scss']
})
export class ProductionComponent implements OnInit {
  recipeDishes: RecipeSummaryListModel[] = [];
  productionLogs: any[] = [];

  loading = false;
  saving = false;
  showModal = false;

  branchCode = 'B00001';

  newProduction: KitchenProductionSaveRequest = {
    Branch_Code: this.branchCode,
    Product_Code: '',
    Produced_Qty: 10,
    Remarks: '',
    Created_By: 'Admin'
  };

  latestResult?: KitchenProductionResponse;

  columns: TableColumn[] = [
    { key: 'Ref_No', label: 'Batch No', sortable: true },
    { key: 'Item_Name', label: 'Raw Ingredient Consumed', sortable: true },
    { key: 'Qty_Out', label: 'Deducted Qty', type: 'number', alignment: 'right', sortable: true },
    { key: 'Total_Amount', label: 'Cost Impact (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Transaction_Date', label: 'Time', type: 'date', sortable: true },
    { key: 'Remarks', label: 'Batch Details', sortable: true }
  ];

  constructor(
    private productionService: ProductionService,
    private recipeService: RecipeService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadDishesWithRecipes();
    this.loadProductionHistory();
  }

  loadDishesWithRecipes(): void {
    this.recipeService.getAllRecipes('ALL', 'A').subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        const getVal = (obj: any, key: string) => {
          if (!obj) return '';
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const target = key.toLowerCase();
          const found = Object.keys(obj).find(k => k.toLowerCase() === target);
          return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
        };
        this.recipeDishes = rawList.map((r: any) => ({
          Product_Code: getVal(r, 'Product_Code'),
          Product_Name: getVal(r, 'Product_Name'),
          Category_Name: getVal(r, 'Category_Name'),
          Selling_Price: Number(getVal(r, 'Selling_Price')) || 0,
          Ingredient_Count: Number(getVal(r, 'Ingredient_Count')) || 0,
          Total_Recipe_Cost: Number(getVal(r, 'Total_Recipe_Cost')) || 0,
          Gross_Profit: Number(getVal(r, 'Gross_Profit')) || 0,
          Profit_Margin_Pct: Number(getVal(r, 'Profit_Margin_Pct')) || 0
        }));
        if (this.recipeDishes.length > 0 && !this.newProduction.Product_Code) {
          this.newProduction.Product_Code = this.recipeDishes[0].Product_Code;
        }
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  loadProductionHistory(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.productionService.getStockLedger(this.branchCode, 'ALL').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          const allLedger = res.data || [];
          this.productionLogs = allLedger.filter((l: any) => (l.Transaction_Type || l.transaction_Type || '').toUpperCase().includes('PRODUCTION'));
        } else {
          this.productionLogs = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Error loading production ledger: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  openAddModal(): void {
    this.newProduction = {
      Branch_Code: this.branchCode,
      Product_Code: this.recipeDishes.length > 0 ? this.recipeDishes[0].Product_Code : '',
      Produced_Qty: 10,
      Remarks: '',
      Created_By: 'Admin'
    };
    this.latestResult = undefined;
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  saveProduction(): void {
    if (!this.newProduction.Product_Code) {
      this.toastService.show('error', 'Please select a Dish with configured recipe.');
      return;
    }
    if (this.newProduction.Produced_Qty <= 0) {
      this.toastService.show('error', 'Produced Qty must be greater than zero.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.productionService.saveProduction(this.newProduction).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.latestResult = res.data;
          this.toastService.show('success', res.message || 'Production Batch recorded & raw stock auto-deducted!');
          this.closeModal();
          this.loadProductionHistory();
        } else {
          this.toastService.show('error', res.message || 'Failed to save production.');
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
