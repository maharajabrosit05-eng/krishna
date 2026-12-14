import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductRow } from '../models/product.model';
import { ExportFormat, ExportScope, ExportOptions } from './models/export.model';
import { ProductExportService } from './services/export.service';
import { ToastService } from '../../../../shared/services/toast.service';

@Component({
  selector: 'app-product-export-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './export-modal.component.html',
  styleUrls: ['./export-modal.component.scss']
})
export class ProductExportModalComponent {
  @Input() isOpen = false;
  @Input() allProducts: ProductRow[] = [];
  @Input() filteredProducts: ProductRow[] = [];
  @Input() currentBranchName = '';

  @Output() closed = new EventEmitter<void>();

  selectedFormat: ExportFormat = 'EXCEL';
  selectedScope: ExportScope = 'FILTERED';
  isExporting = false;

  constructor(
    private exportService: ProductExportService,
    private toastService: ToastService
  ) {}

  get targetProducts(): ProductRow[] {
    if (this.selectedScope === 'ALL') {
      return this.allProducts;
    }
    return this.filteredProducts.length > 0 ? this.filteredProducts : this.allProducts;
  }

  close(): void {
    this.closed.emit();
  }

  confirmExport(): void {
    const list = this.targetProducts;
    if (list.length === 0) {
      this.toastService.error('Export', 'No products available to export.');
      return;
    }

    this.isExporting = true;

    try {
      this.exportService.exportCatalog(list, {
        format: this.selectedFormat,
        scope: this.selectedScope,
        includePrices: true,
        includeTaxDetails: true,
        branchName: this.currentBranchName
      });

      this.toastService.success(
        'Export Successful',
        `Exported ${list.length} products as ${this.selectedFormat}.`
      );
      this.close();
    } catch (err: any) {
      this.toastService.error('Export Failed', err?.message || 'Failed to generate export file.');
    } finally {
      this.isExporting = false;
    }
  }
}

