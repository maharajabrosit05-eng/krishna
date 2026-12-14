import { Injectable } from '@angular/core';
import { Observable, from } from 'rxjs';
import { concatMap, toArray } from 'rxjs/operators';
import { ProductService } from '../../product.service';
import { ProductRow } from '../../models/product.model';
import { BulkEditBatchForm, EditableProductRow } from '../models/bulk-edit.model';

@Injectable({
  providedIn: 'root'
})
export class BulkEditService {

  constructor(private productService: ProductService) {}

  applyBatchTransform(
    products: EditableProductRow[],
    batchForm: BulkEditBatchForm,
    lookups: {
      categories: any[];
      uoms: any[];
      gsts: any[];
    }
  ): EditableProductRow[] {
    const selectedCategory = batchForm.categoryCode
      ? lookups.categories.find(c => (c.Category_Code || c.category_code) === batchForm.categoryCode)
      : null;

    const selectedUOM = batchForm.uomCode
      ? lookups.uoms.find(u => (u.UOM_Code || u.Uom_Code) === batchForm.uomCode)
      : null;

    const selectedGST = batchForm.gstCode
      ? lookups.gsts.find(g => (g.GST_Code || g.Gst_Code) === batchForm.gstCode)
      : null;

    return products.map(p => {
      const updated = { ...p, isModified: true };

      if (selectedCategory) {
        updated.Category_Code = selectedCategory.Category_Code || selectedCategory.category_code;
        updated.Category_Name = selectedCategory.Category_Name || selectedCategory.category_name;
      }

      if (selectedUOM) {
        updated.UOM_Code = selectedUOM.UOM_Code || selectedUOM.Uom_Code;
        updated.UOM_Name = selectedUOM.UOM_Name || selectedUOM.Uom_Name;
      }

      if (selectedGST) {
        updated.GST_Code = selectedGST.GST_Code || selectedGST.Gst_Code;
        updated.GST_Name = selectedGST.GST_Name || selectedGST.Gst_Name;
        updated.Is_Taxable = 'Y';
      }

      if (batchForm.status) {
        updated.Is_Active = batchForm.status;
      }

      // Percentage Price Adjustments
      if (batchForm.salePricePct !== null && batchForm.salePricePct !== undefined && !isNaN(batchForm.salePricePct)) {
        const cur = Number(p.Selling_Price) || 0;
        const newPrice = Math.max(0, Math.round((cur * (1 + batchForm.salePricePct / 100)) * 100) / 100);
        updated.Selling_Price = newPrice;
      }

      if (batchForm.mrpPct !== null && batchForm.mrpPct !== undefined && !isNaN(batchForm.mrpPct)) {
        const cur = Number(p.MRP_Price) || 0;
        const newMrp = Math.max(0, Math.round((cur * (1 + batchForm.mrpPct / 100)) * 100) / 100);
        updated.MRP_Price = newMrp;
      }

      if (batchForm.costPricePct !== null && batchForm.costPricePct !== undefined && !isNaN(batchForm.costPricePct)) {
        const cur = Number(p.Cost_Price) || 0;
        const newCost = Math.max(0, Math.round((cur * (1 + batchForm.costPricePct / 100)) * 100) / 100);
        updated.Cost_Price = newCost;
      }

      return updated;
    });
  }

  saveSingleProduct(product: EditableProductRow): Observable<any> {
    const now = new Date().toISOString();
    const payload = {
      ...product,
      Selling_Price: Number(product.Selling_Price) || 0,
      MRP_Price: Number(product.MRP_Price) || 0,
      Cost_Price: Number(product.Cost_Price) || 0,
      Takeaway_Price: (product.Takeaway_Price !== undefined && product.Takeaway_Price !== null) ? (Number(product.Takeaway_Price) || 0) : (Number(product.Selling_Price) || 0),
      Swiggy_Price: Number(product.Swiggy_Price) || 0,
      Zomato_Price: Number(product.Zomato_Price) || 0,
      Display_Order: Number(product.Display_Order) || 0,
      Updated_By: 'admin',
      Updated_On: now
    };

    return this.productService.updateProduct(product.Product_Code!, payload);
  }
}

