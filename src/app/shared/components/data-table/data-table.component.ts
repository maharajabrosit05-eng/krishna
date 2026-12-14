import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { TableColumn, TableFooterSummary, TableFooterBreakdownItem, TableFooterColumnTotal } from './models/data-table.model';

// Re-export TableColumn so existing imports across masters continue to work seamlessly
export type { TableColumn, TableFooterSummary } from './models/data-table.model';

@Component({
  selector: 'app-data-table',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './data-table.component.html',
  styleUrl: './data-table.component.scss'
})
export class DataTableComponent implements OnInit, OnChanges {
  @Input() variantPilot: boolean = false;
  @Input() progressiveScroll: boolean = false;
  @Input() progressiveChunkSize: number = 50;
  @Input() scrollMaxHeight?: string;
  @Input() showScrollHint: boolean = true;
  @Input() footerSummary: TableFooterSummary | null = null;
  @Input() title: string = '';
  @Input() data: any[] = [];
  @Input() columns: TableColumn[] = [];
  @Input() loading: boolean = false;
  @Input() serverSide: boolean = false;
  @Input() serverTotalRecords: number = 0;
  @Input() pageSize: number = 50;
  @Input() searchPlaceholder: string = 'Search...';
  @Input() showSearch: boolean = true;
  @Input() hasActions: boolean = true;
  @Input() showDeleteAction: boolean = true;
  @Input() showStatusFilter: boolean = true;
  @Input() actionPosition?: 'start' | 'after-first' | 'end';
  @Input() customTemplates: { [key: string]: any } = {};

  get effectiveActionPosition(): 'start' | 'after-first' | 'end' {
    if (this.actionPosition) {
      return this.actionPosition;
    }
    if (this.columns && this.columns.length > 0) {
      const firstKey = (this.columns[0].key || '').toLowerCase();
      const firstLabel = (this.columns[0].label || '').toLowerCase();
      if (firstKey === 'sno' || firstKey === 's_no' || firstLabel === 's.no' || firstLabel === 'sno') {
        return 'after-first';
      }
    }
    return 'start';
  }

  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();
  @Output() searchChange = new EventEmitter<string>();
  @Output() sortChange = new EventEmitter<{ sortBy: string, sortDir: 'asc' | 'desc' }>();
  @Output() edit = new EventEmitter<any>();
  @Output() delete = new EventEmitter<any>();
  @Output() statusFilterChange = new EventEmitter<'active' | 'deactive'>();

  searchQuery: string = '';
  sortBy: string = '';
  sortDir: 'asc' | 'desc' = 'asc';
  currentPage: number = 1;
  displayLimit: number = 50;

  statusFilter: 'active' | 'deactive' = 'active';
  uniqueId = 'uid_' + Math.floor(Math.random() * 1000000);

  get hasStatusColumn(): boolean {
    return this.columns.some(col => (col.key || '').toLowerCase() === 'is_active');
  }

  getVal(obj: any, key: string): any {
    if (!obj || !key) return '';
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
    const target = key.toLowerCase();
    const foundKey = Object.keys(obj).find(k => k.toLowerCase() === target);
    return (foundKey && obj[foundKey] !== undefined && obj[foundKey] !== null) ? obj[foundKey] : '';
  }

  getBadgeClass(val: any): string {
    if (val === null || val === undefined || val === '') return 'badge-inactive';
    const s = String(val).trim().toUpperCase();
    if (s === 'A' || s === 'Y' || s === 'TRUE' || s === 'ACTIVE' || s === 'PAID' || s === 'COMPLETED' || s === 'HEALTHY' || s === 'IN' || s === 'IN STOCK' || s === 'AVAILABLE' || s === 'IN_STOCK') {
      return 'badge-active';
    }
    if (s === 'PENDING' || s === 'PARTIAL' || s === 'CREDIT' || s === 'DUE' || s === 'LOW' || s === 'LOW_STOCK' || s === 'NIL STOCK' || s === 'ZERO' || s === 'OUT OF STOCK') {
      return 'badge-warning';
    }
    if (s === 'NEGATIVE' || s === 'NEGATIVE STOCK' || s === 'CRITICAL' || s === 'URGENT') {
      return 'badge-inactive';
    }
    return 'badge-inactive';
  }

  getBadgeText(val: any, variantPilot: boolean): string {
    if (val === null || val === undefined || val === '') return variantPilot ? 'INACTIVE' : 'Inactive';
    if (typeof val === 'boolean') {
      return val ? (variantPilot ? 'ACTIVE' : 'Active') : (variantPilot ? 'INACTIVE' : 'Inactive');
    }
    const s = String(val).trim();
    const upper = s.toUpperCase();
    if (upper === 'A') return variantPilot ? 'ACTIVE' : 'Active';
    if (upper === 'D') return variantPilot ? 'INACTIVE' : 'Inactive';
    if (upper === 'Y') return variantPilot ? 'YES' : 'Yes';
    if (upper === 'N') return variantPilot ? 'NO' : 'No';
    return s;
  }

  onStatusFilterChange() {
    this.currentPage = 1;
    this.displayLimit = this.progressiveChunkSize;
    this.statusFilterChange.emit(this.statusFilter);
  }

  private searchSubject = new Subject<string>();

  constructor(private cdr: ChangeDetectorRef) {
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(val => {
      if (this.serverSide) {
        this.searchChange.emit(val);
      } else {
        this.currentPage = 1;
      }
      this.cdr.markForCheck();
    });
  }

  ngOnInit() {
    this.displayLimit = this.progressiveChunkSize;
    if (this.columns.length > 0 && !this.sortBy) {
      this.sortBy = this.columns[0].key;
    }
  }

  getColumnAlignment(col: TableColumn): string {
    if (col.alignment) return col.alignment;
    const key = (col.key || '').toLowerCase();
    const label = (col.label || '').toLowerCase();
    if (key === 'sno' || label === 's.no' || key === 'chair' || label.includes('chairs')) return 'center';
    if (col.type === 'badge' || label.includes('status')) return 'center';
    if (col.type === 'number' || label.includes('amount') || label.includes('%') || key.includes('percentage')) return 'right';
    return 'left';
  }

  getColumnWidth(col: TableColumn): string {
    if (col.width) return col.width;
    if (!this.variantPilot) return '';
    const key = (col.key || '').toLowerCase();
    const label = (col.label || '').toLowerCase();

    // Check if the current table is Expense Entry (contains Remark or Amount)
    const isExpenseEntry = this.columns.some(c => c.key === 'Remark' || c.key === 'Amount');
    if (isExpenseEntry) {
      if (key === 'branch_name') return '250px';
      if (key === 'category_name') return '250px';
    }

    // Check if the current table is Floor Table (contains Chair)
    const isFloorTable = this.columns.some(c => c.key === 'Chair');
    if (isFloorTable) {
      if (key === 'branch_name') return '180px';
      if (key === 'floor_name') return '150px';
      if (key === 'table_name') return '120px';
      if (key === 'chair') return '120px';
    }

    // Check if the current table is HSN/GST (contains GST_Name, Hsn_Name, or GST_Percentage)
    const isHsnGst = this.columns.some(c => c.key === 'GST_Name' || c.key === 'Hsn_Name' || c.key === 'GST_Percentage');
    if (isHsnGst) {
      if (key === 'hsn_code' || key === 'hsn_name') return '160px';
      if (key === 'gst_code' || key === 'gst_name' || key === 'gst_percentage') return '140px';
    }

    // Fallbacks/General Rules:
    if (key === 'sno' || label === 's.no') return '60px';
    if (key.includes('code') || label.includes('code')) return '140px';
    if (key === 'is_active' || col.type === 'badge' || label.includes('status')) return '110px';
    if (col.type === 'date' || label.includes('date') || label.includes('created')) return '200px';
    if (label.includes('phone')) return '150px';
    if (label.includes('role')) return '150px';
    if (col.type === 'number') return '120px';
    return '';
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['data'] || changes['progressiveChunkSize']) {
      this.currentPage = 1;
      this.displayLimit = this.progressiveChunkSize;
    }
    this.cdr.markForCheck();
  }

  onSearchChange(query: string) {
    this.searchQuery = query;
    this.currentPage = 1;
    this.displayLimit = this.progressiveChunkSize;
    this.searchSubject.next(query);
  }

  clearSearch(event?: Event) {
    if (event) event.stopPropagation();
    this.searchQuery = '';
    this.currentPage = 1;
    this.displayLimit = this.progressiveChunkSize;
    this.searchSubject.next('');
    this.cdr.markForCheck();
  }

  onSearchEnter() {
    this.currentPage = 1;
    this.displayLimit = this.progressiveChunkSize;
    this.cdr.markForCheck();
  }

  onTableScroll(event: Event) {
    if (!this.variantPilot && !this.progressiveScroll) return;
    const target = event.target as HTMLElement;
    if (!target) return;
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 250) {
      if (this.displayLimit < this.computedData.length) {
        this.displayLimit = Math.min(this.displayLimit + this.progressiveChunkSize, this.computedData.length);
        this.cdr.markForCheck();
      }
    }
  }

  toggleSort(col: TableColumn) {
    if (col.sortable === false) return;

    if (this.sortBy === col.key) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortBy = col.key;
      this.sortDir = 'asc';
    }

    if (this.serverSide) {
      this.sortChange.emit({ sortBy: this.sortBy, sortDir: this.sortDir });
    }
  }

  // ✅ FIX - Cached processedData property remove pannitu, GETTER-ah every access-layum
  // this.data-la irundhu FRESH-ah calculate pannurom. Ithanaala lifecycle/timing 
  // race condition irundhalum, table ellappovum latest data-vaiye kaatum.
  private get computedData(): any[] {
    if (this.serverSide) {
      return this.data;
    }

    let result = [...(this.data || [])];

    // 1. Search Query: Multi-token smart search (matches name, code, barcode, category, prices, and all columns)
    if (this.searchQuery && this.searchQuery.trim()) {
      const rawQ = this.searchQuery.toLowerCase().trim();
      const terms = rawQ.split(/\s+/).filter(t => t.length > 0);

      result = result.filter(item => {
        if (!item) return false;
        return terms.every(term => {
          // Priority 1: Check primary keys (Product_Name, Short_Name, Barcode, Code, Category)
          const name = String(this.getVal(item, 'Product_Name') || '').toLowerCase();
          const shortName = String(this.getVal(item, 'Short_Name') || '').toLowerCase();
          const barcode = String(this.getVal(item, 'Barcode') || this.getVal(item, 'Barcode_Number') || '').toLowerCase();
          const code = String(this.getVal(item, 'Product_Code') || this.getVal(item, 'Code') || '').toLowerCase();
          const category = String(this.getVal(item, 'Category_Name') || '').toLowerCase();

          if (name.includes(term) || shortName.includes(term) || barcode.includes(term) || code.includes(term) || category.includes(term)) {
            return true;
          }

          // Priority 2: Check all defined table columns
          const matchesCol = this.columns.some(col => {
            const val = this.getVal(item, col.key);
            return val !== null && val !== undefined && String(val).toLowerCase().includes(term);
          });
          if (matchesCol) return true;

          // Priority 3: Check all other properties
          return Object.keys(item).some(k => {
            const val = item[k];
            return val !== null && val !== undefined && typeof val !== 'object' && String(val).toLowerCase().includes(term);
          });
        });
      });
    } else {
      // When NOT searching, filter by Active/Deactive status tab if Is_Active column exists and showStatusFilter is enabled
      if (this.hasStatusColumn && this.showStatusFilter) {
        result = result.filter(item => {
          const val = this.getVal(item, 'Is_Active');
          const isActive = val === 'A' || val === 'Y' || val === true || val === 'Active';
          return this.statusFilter === 'active' ? isActive : !isActive;
        });
      }
    }

    // 2. Sort
    if (this.sortBy) {
      const key = this.sortBy;
      const isAsc = this.sortDir === 'asc';
      result.sort((a, b) => {
        const valA = this.getVal(a, key);
        const valB = this.getVal(b, key);

        if (typeof valA === 'number' && typeof valB === 'number') {
          return isAsc ? valA - valB : valB - valA;
        }

        const strA = valA ? String(valA).toLowerCase() : '';
        const strB = valB ? String(valB).toLowerCase() : '';
        if (strA < strB) return isAsc ? -1 : 1;
        if (strA > strB) return isAsc ? 1 : -1;
        return 0;
      });
    }

    // Re-map sno sequentially if it exists in columns so serial numbers are clean (1, 2, 3...)
    if (this.columns.some(col => col.key === 'sno')) {
      for (let i = 0; i < result.length; i++) {
        if (result[i]) {
          result[i].sno = i + 1;
        }
      }
    }

    return result;
  }

  get displayRows(): any[] {
    if (this.variantPilot || this.progressiveScroll) {
      return this.computedData.slice(0, this.displayLimit);
    }
    return this.paginatedData;
  }

  get paginatedData(): any[] {
    if (this.serverSide) {
      return this.data;
    }
    const start = (this.currentPage - 1) * this.pageSize;
    return this.computedData.slice(start, start + this.pageSize);
  }

  get totalCount(): number {
    return this.serverSide ? this.serverTotalRecords : this.computedData.length;
  }

  get totalPages(): number {
    return Math.ceil(this.totalCount / this.pageSize) || 1;
  }

  get startIndex(): number {
    return (this.currentPage - 1) * this.pageSize;
  }

  get endIndex(): number {
    return Math.min(this.startIndex + this.pageSize, this.totalCount);
  }

  get pageNumbers(): number[] {
    const total = this.totalPages;
    const current = this.currentPage;
    const maxVisible = 5;
    const list: number[] = [];

    if (total <= maxVisible) {
      for (let i = 1; i <= total; i++) {
        list.push(i);
      }
    } else {
      let start = Math.max(1, current - 2);
      let end = Math.min(total, start + maxVisible - 1);

      if (end - start < maxVisible - 1) {
        start = Math.max(1, end - maxVisible + 1);
      }

      for (let i = start; i <= end; i++) {
        list.push(i);
      }
    }
    return list;
  }

  trackByFn(index: number, item: any): any {
    return item?.Tender_Code || item?.Product_Code || item?.Category_Code || item?.Code || item?.Id || item?.id || index;
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    if (this.serverSide) {
      this.pageChange.emit(this.currentPage);
    }
  }

  onPageSizeChange(event: any) {
    const val = Number(event.target.value);
    this.pageSize = val;
    this.currentPage = 1;
    this.pageSizeChange.emit(val);
    if (this.serverSide) {
      this.pageChange.emit(this.currentPage);
    }
  }

  onEditClick(row: any) {
    this.edit.emit(row);
  }

  onDeleteClick(row: any) {
    this.delete.emit(row);
  }

  onRowClick(row: any) {
    this.edit.emit(row);
  }

  get isSearchFiltered(): boolean {
    return !!(this.searchQuery && this.searchQuery.trim().length > 0);
  }

  sumComputedColumn(key: string): number {
    return (this.computedData || []).reduce((acc, row) => {
      const raw = this.getVal(row, key);
      const num = typeof raw === 'number' ? raw : parseFloat(raw);
      return acc + (isNaN(num) ? 0 : num);
    }, 0);
  }

  getFooterColumnTotal(colKey: string): TableFooterColumnTotal | undefined {
    return this.footerSummary?.columnTotals?.find(c => c.key === colKey);
  }

  getFooterColumnTotalValue(item: TableFooterColumnTotal): number {
    if (item.autoSum) {
      return this.sumComputedColumn(item.key);
    }
    return Number(item.value || 0);
  }

  getVisibleFooterBreakdown(): TableFooterBreakdownItem[] {
    const items = this.footerSummary?.breakdown || [];
    if (!this.isSearchFiltered) return items;
    return items.filter(b => !b.hideWhenFiltered);
  }

  getBreakdownItemValue(item: TableFooterBreakdownItem): number {
    if (item.autoSumKey) {
      const base = this.sumComputedColumn(item.autoSumKey);
      if (this.isSearchFiltered) return base;
      const addTax = Number(item.addTaxAmount || 0);
      const subTax = Number(item.subtractTaxAmount || 0);
      const adj = Number(item.adjustmentAmount || 0);
      return base + addTax - subTax + adj;
    }
    return Number(item.value || 0);
  }

  absNumber(val: number): number {
    return Math.abs(Number(val || 0));
  }
}

