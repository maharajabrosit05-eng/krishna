import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { RecipeService } from './recipe.service';
import { RecipeSummaryListModel, RecipeSaveRequest, RecipeItemInput, ProductRecipeResponse } from './models/recipe.model';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { RawMaterialModel } from '../raw-material/models/raw-material.model';
import { ProductService } from '../../masters/product/product.service';

@Component({
  selector: 'app-recipe',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './recipe.component.html',
  styleUrls: ['./recipe.component.scss']
})
export class RecipeComponent implements OnInit {
  recipes: RecipeSummaryListModel[] = [];
  products: any[] = [];
  rawMaterials: RawMaterialModel[] = [];

  loading = false;
  saving = false;
  deleting = false;

  showModal = false;
  showDetailModal = false;
  showDeleteModal = false;
  isEditMode = false;

  recipeToDelete?: RecipeSummaryListModel;
  selectedRecipeDetails?: ProductRecipeResponse;

  selectedFinishedProductCode = '';
  selectedSemiFinishedItemCode = '';

  newRecipe: RecipeSaveRequest = this.getEmptyRecipe();
  activeIngredient: RecipeItemInput = this.getEmptyIngredient();

  columns: TableColumn[] = [
    //{ key: 'Product_Code', label: 'Item Code', sortable: true },
    { key: 'Product_Name', label: 'Menu Product', sortable: true },
    { key: 'Category_Name', label: 'Category', sortable: true },
    { key: 'Selling_Price', label: 'Sell Price (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Total_Recipe_Cost', label: 'Food Cost (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Gross_Profit', label: 'Gross Profit (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Profit_Margin_Pct', label: 'Margin (%)', type: 'number', alignment: 'right', sortable: true }
  ];

  constructor(
    private recipeService: RecipeService,
    private rawMaterialService: RawMaterialService,
    private productService: ProductService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadRecipes();
    this.loadProducts();
    this.loadRawMaterials();
  }

  getEmptyRecipe(): RecipeSaveRequest {
    return {
      Product_Code: '',
      Notes: '',
      Created_By: 'Admin',
      Ingredients: []
    };
  }

  get semiFinishedItems(): RawMaterialModel[] {
    return this.rawMaterials.filter(m => {
      const cat = (m.Category_Name || '').toLowerCase();
      return cat.includes('semi') || cat.includes('prep') || cat.includes('prepared') || cat.includes('finished');
    });
  }

  getEmptyIngredient(): RecipeItemInput {
    return {
      Raw_Item_Code: '',
      Raw_Item_Name: '',
      UOM_Name: '',
      Required_Qty: 0.1,
      UOM_Code: '',
      Notes: '',
      Cost_Per_Unit: 0,
      Line_Cost: 0
    };
  }

  loadRecipes(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.recipeService.getAllRecipes('ALL', 'A').subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          this.recipes = res.data || [];
        } else {
          this.recipes = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load recipes: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  loadProducts(): void {
    this.productService.getProducts().subscribe({
      next: (res) => {
        const rawList = (res && res.data) ? res.data : (Array.isArray(res) ? res : []);
        const getVal = (obj: any, key: string) => {
          if (!obj) return '';
          if (obj[key] !== undefined && obj[key] !== null) return obj[key];
          const target = key.toLowerCase();
          const found = Object.keys(obj).find(k => k.toLowerCase() === target);
          return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
        };
        this.products = rawList.map((p: any) => ({
          Product_Code: getVal(p, 'Product_Code'),
          Product_Name: getVal(p, 'Product_Name'),
          Selling_Price: Number(getVal(p, 'Selling_Price')) || 0,
          Category_Name: getVal(p, 'Category_Name')
        }));
        this.cdr.detectChanges();
      },
      error: () => {}
    });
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

  onFinishedProductSelect(): void {
    if (this.selectedFinishedProductCode) {
      this.newRecipe.Product_Code = this.selectedFinishedProductCode;
      this.selectedSemiFinishedItemCode = '';
    } else {
      this.newRecipe.Product_Code = '';
    }
  }

  onSemiFinishedItemSelect(): void {
    if (this.selectedSemiFinishedItemCode) {
      this.newRecipe.Product_Code = this.selectedSemiFinishedItemCode;
      this.selectedFinishedProductCode = '';
    } else {
      this.newRecipe.Product_Code = '';
    }
  }

  clearProductSelection(): void {
    this.selectedFinishedProductCode = '';
    this.selectedSemiFinishedItemCode = '';
    this.newRecipe.Product_Code = '';
  }

  openAddModal(): void {
    this.isEditMode = false;
    this.selectedFinishedProductCode = '';
    this.selectedSemiFinishedItemCode = '';
    this.newRecipe = this.getEmptyRecipe();
    this.activeIngredient = this.getEmptyIngredient();
    this.showModal = true;
  }

  openEditModal(row: RecipeSummaryListModel): void {
    const prodCode = (row as any).Product_Code || (row as any).product_Code || '';
    if (!prodCode) return;
    this.loading = true;
    this.cdr.detectChanges();
    this.recipeService.getProductRecipe(prodCode).subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status && res.data) {
          const r: any = res.data;
          const getVal = (obj: any, key: string) => {
            if (!obj) return '';
            if (obj[key] !== undefined && obj[key] !== null) return obj[key];
            const target = key.toLowerCase();
            const found = Object.keys(obj).find(k => k.toLowerCase() === target);
            return (found && obj[found] !== undefined && obj[found] !== null) ? obj[found] : '';
          };
          const resolvedProdCode = getVal(r, 'Product_Code') || prodCode;
          const isSemi = this.semiFinishedItems.some(s => s.Item_Code === resolvedProdCode);
          if (isSemi) {
            this.selectedSemiFinishedItemCode = resolvedProdCode;
            this.selectedFinishedProductCode = '';
          } else {
            this.selectedFinishedProductCode = resolvedProdCode;
            this.selectedSemiFinishedItemCode = '';
          }

          const ingList = r.Ingredients || r.ingredients || [];
          this.isEditMode = true;
          this.newRecipe = {
            Product_Code: resolvedProdCode,
            Notes: getVal(r, 'Notes') || '',
            Created_By: 'Admin',
            Ingredients: ingList.map((ing: any) => ({
              Raw_Item_Code: getVal(ing, 'Raw_Item_Code'),
              Raw_Item_Name: getVal(ing, 'Raw_Item_Name'),
              UOM_Name: getVal(ing, 'UOM_Name'),
              UOM_Code: getVal(ing, 'UOM_Code'),
              Required_Qty: Number(getVal(ing, 'Required_Qty')) || 0,
              Cost_Per_Unit: Number(getVal(ing, 'Cost_Per_Unit')) || 0,
              Line_Cost: Number(getVal(ing, 'Line_Cost')) || 0,
              Notes: getVal(ing, 'Notes') || ''
            }))
          };
          this.showModal = true;
        } else {
          this.toastService.show('error', 'Could not fetch recipe details.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  closeModal(): void {
    this.showModal = false;
  }

  onRawItemSelect(): void {
    const selected = this.rawMaterials.find(m => m.Item_Code === this.activeIngredient.Raw_Item_Code);
    if (selected) {
      this.activeIngredient.Raw_Item_Name = selected.Item_Name;
      this.activeIngredient.UOM_Name = selected.UOM_Name || selected.UOM_Code;
      this.activeIngredient.UOM_Code = selected.UOM_Code;
      this.activeIngredient.Cost_Per_Unit = selected.Cost_Price || 0;
      this.calcActiveIngredient();
    }
  }

  calcActiveIngredient(): void {
    const qty = Number(this.activeIngredient.Required_Qty) || 0;
    const cost = Number(this.activeIngredient.Cost_Per_Unit) || 0;
    this.activeIngredient.Line_Cost = qty * cost;
  }

  addIngredient(): void {
    if (!this.activeIngredient.Raw_Item_Code) {
      this.toastService.show('error', 'Select a raw material ingredient.');
      return;
    }
    if (this.activeIngredient.Required_Qty <= 0) {
      this.toastService.show('error', 'Qty must be greater than zero.');
      return;
    }

    this.calcActiveIngredient();
    this.newRecipe.Ingredients.push({ ...this.activeIngredient });
    this.activeIngredient = this.getEmptyIngredient();
  }

  removeIngredient(index: number): void {
    this.newRecipe.Ingredients.splice(index, 1);
  }

  get totalFoodCost(): number {
    return this.newRecipe.Ingredients.reduce((acc, curr) => acc + (Number(curr.Line_Cost) || 0), 0);
  }

  saveRecipe(): void {
    if (!this.newRecipe.Product_Code) {
      this.toastService.show('error', 'Please select a Menu Product.');
      return;
    }
    if (!this.newRecipe.Ingredients || this.newRecipe.Ingredients.length === 0) {
      this.toastService.show('error', 'Please add at least one ingredient.');
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();
    this.recipeService.saveRecipe(this.newRecipe).subscribe({
      next: (res) => {
        this.saving = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Recipe saved successfully.');
          this.closeModal();
          this.loadRecipes();
        } else {
          this.toastService.show('error', res.message || 'Failed to save recipe.');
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

  openDeleteModal(row: RecipeSummaryListModel): void {
    this.recipeToDelete = row;
    this.showDeleteModal = true;
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.recipeToDelete = undefined;
  }

  confirmDelete(): void {
    const prodCode = (this.recipeToDelete as any)?.Product_Code || (this.recipeToDelete as any)?.product_Code;
    if (!prodCode) return;

    this.deleting = true;
    this.cdr.detectChanges();
    this.recipeService.deleteRecipe(prodCode).subscribe({
      next: (res) => {
        this.deleting = false;
        if (res && res.status) {
          this.toastService.show('success', res.message || 'Recipe deleted successfully.');
          this.closeDeleteModal();
          this.loadRecipes();
        } else {
          this.toastService.show('error', res.message || 'Failed to delete recipe.');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deleting = false;
        this.toastService.show('error', 'Server error: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }
}
