export interface TableColumn {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'badge' | 'custom' | 'date';
  alignment?: 'left' | 'right' | 'center';
  sortable?: boolean;
  width?: string;
}

export interface TableFooterColumnTotal {
  key: string;
  label?: string;
  value?: number;
  autoSum?: boolean;
  format?: 'integer' | 'decimal' | 'currency';
  highlight?: 'default' | 'total' | 'tax';
}

export interface TableFooterBreakdownItem {
  label: string;
  value?: number;
  autoSumKey?: string;
  addTaxAmount?: number;
  subtractTaxAmount?: number;
  adjustmentAmount?: number;
  isTotal?: boolean;
  isTax?: boolean;
  isDiscount?: boolean;
  isRoundOff?: boolean;
  isAdjustment?: boolean;
  hideWhenFiltered?: boolean;
}

export interface TableFooterSummary {
  title?: string;
  columnTotals?: TableFooterColumnTotal[];
  breakdownLabelColKey?: string;
  breakdownValueColKey?: string;
  breakdown?: TableFooterBreakdownItem[];
}


