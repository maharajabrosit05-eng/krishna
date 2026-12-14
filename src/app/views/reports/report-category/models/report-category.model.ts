import { TableColumn } from '../../../../shared/components/data-table/data-table.component';

export interface SubcategoryConfig {
  id: string;
  name: string;
  columns: TableColumn[];
  fetchMethod: (branchCode: string, fromDate: string, toDate: string, tillCode: string, shiftCode?: string) => any;
}

