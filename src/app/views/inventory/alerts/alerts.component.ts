import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';
import { AlertsService } from './alerts.service';
import { LowStockAlertItem } from './models/alerts.model';

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [CommonModule, FormsModule, CommonPageHeaderComponent, DataTableComponent],
  templateUrl: './alerts.component.html',
  styleUrls: ['./alerts.component.scss']
})
export class AlertsComponent implements OnInit {
  alerts: LowStockAlertItem[] = [];
  loading = false;
  branchCode = 'B00001';

  columns: TableColumn[] = [
    { key: 'Item_Code', label: 'Item Code', sortable: true },
    { key: 'Item_Name', label: 'Raw Material', sortable: true },
    { key: 'Category_Name', label: 'Category', sortable: true },
    { key: 'Current_Stock', label: 'Current Stock', type: 'number', alignment: 'right', sortable: true },
    { key: 'Min_Stock_Alert', label: 'Min Level', type: 'number', alignment: 'right', sortable: true },
    { key: 'Shortage_Qty', label: 'Shortage Qty', type: 'number', alignment: 'right', sortable: true },
    { key: 'Reorder_Estimated_Cost', label: 'Est. Reorder Cost (₹)', type: 'number', alignment: 'right', sortable: true },
    { key: 'Alert_Level', label: 'Urgency', type: 'badge', sortable: true }
  ];

  constructor(
    private alertsService: AlertsService,
    private router: Router,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadAlerts();
  }

  loadAlerts(): void {
    this.loading = true;
    this.cdr.detectChanges();
    this.alertsService.getLowStockAlerts(this.branchCode).subscribe({
      next: (res) => {
        this.loading = false;
        if (res && res.status) {
          this.alerts = res.data || [];
        } else {
          this.alerts = [];
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show('error', 'Failed to load stock alerts: ' + (err.message || ''));
        this.cdr.detectChanges();
      }
    });
  }

  goToPurchase(): void {
    this.router.navigate(['/inventory/purchase']);
  }
}
