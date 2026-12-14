export interface RecipeItemInput {
  Raw_Item_Code: string;
  Raw_Item_Name?: string;
  UOM_Name?: string;
  Required_Qty: number;
  UOM_Code?: string;
  Notes?: string;
  Cost_Per_Unit?: number;
  Line_Cost?: number;
}

export interface RecipeSaveRequest {
  Product_Code: string;
  Notes?: string;
  Created_By?: string;
  Ingredients: RecipeItemInput[];
}

export interface RecipeItemDetailModel {
  Recipe_Id: number;
  Product_Code: string;
  Raw_Item_Code: string;
  Raw_Item_Name: string;
  Required_Qty: number;
  UOM_Code: string;
  UOM_Name: string;
  Cost_Per_Unit: number;
  Line_Cost: number;
  Notes?: string;
}

export interface ProductRecipeResponse {
  Product_Code: string;
  Product_Name: string;
  Selling_Price: number;
  Category_Name: string;
  Total_Recipe_Cost: number;
  Profit_Margin_Pct: number;
  Ingredients: RecipeItemDetailModel[];
}

export interface RecipeSummaryListModel {
  Product_Code: string;
  Product_Name: string;
  Category_Name: string;
  Selling_Price: number;
  Ingredient_Count: number;
  Total_Recipe_Cost: number;
  Gross_Profit: number;
  Profit_Margin_Pct: number;
  Last_Updated_On?: string;
}
