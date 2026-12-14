export interface RolePermissionItem {
  Permission_Id?: number;
  Role_Name: string;
  Category_Key: 'DASHBOARD' | 'POS' | 'MASTERS' | 'REPORTS' | 'SETTINGS' | string;
  Module_Key: string;
  Field_Key: string;
  Display_Name: string;
  Description?: string;
  Is_Allowed: boolean;
  Display_Order?: number;
  Mode?: 'ALL' | 'WithKOT' | 'WithoutKOT' | string;
}

export interface SaveRolePermissionsRequest {
  Role_Name: string;
  Updated_By: string;
  Permissions: RolePermissionItem[];
}
