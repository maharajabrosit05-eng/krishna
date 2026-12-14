export interface RawCategoryModel {
  Category_Code: string;
  Category_Name: string;
  Description?: string;
  Is_Active: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
  Item_Count?: number;
}

export interface RawCategorySaveRequest {
  Category_Code?: string;
  Category_Name: string;
  Description?: string;
  Is_Active?: string;
  Created_By?: string;
  Updated_By?: string;
}
