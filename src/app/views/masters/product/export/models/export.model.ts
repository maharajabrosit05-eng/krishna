import { ProductRow } from '../../models/product.model';

export type ExportFormat = 'EXCEL' | 'PDF';
export type ExportScope = 'ALL' | 'FILTERED';

export interface ExportOptions {
  format: ExportFormat;
  scope: ExportScope;
  includePrices: boolean;
  includeTaxDetails: boolean;
  branchName?: string;
}

