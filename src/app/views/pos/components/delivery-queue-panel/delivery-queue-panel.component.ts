import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, timeout, catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { DeliveryOrderService } from '../../services/delivery-order.service';
import { DeliveryOrderItem, DeliveryOrderSummary } from '../../models/delivery-order.model';
import { ToastService } from '../../../../shared/services/toast.service';

function getVal(obj: any, key: string, defaultVal: any = undefined): any {
  if (!obj) return defaultVal;
  if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === lk && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return defaultVal;
}

function normalizeSummary(raw: any): DeliveryOrderSummary {
  return {
    Delivery_Id: Number(getVal(raw, 'Delivery_Id', 0)),
    Delivery_No: String(getVal(raw, 'Delivery_No', '')).trim(),
    Branch_Code: String(getVal(raw, 'Branch_Code', '')).trim(),
    Fulfillment_Mode: (String(getVal(raw, 'Fulfillment_Mode', 'DELIVERY')).trim().toUpperCase() === 'PICKUP'
      ? 'PICKUP'
      : 'DELIVERY'),
    Customer_Code: getVal(raw, 'Customer_Code', '') || '',
    Customer_Name: String(getVal(raw, 'Customer_Name', '')).trim(),
    Mobile_No: String(getVal(raw, 'Mobile_No', '')).trim(),
    Delivery_Address: getVal(raw, 'Delivery_Address', '') || '',
    Remarks: getVal(raw, 'Remarks', '') || '',
    Total_Qty: Number(getVal(raw, 'Total_Qty', 0)),
    Sub_Total: Number(getVal(raw, 'Sub_Total', 0)),
    Delivery_Charge: Number(getVal(raw, 'Delivery_Charge', 0)),
    Tax_Amount: Number(getVal(raw, 'Tax_Amount', 0)),
    Net_Amount: Number(getVal(raw, 'Net_Amount', 0)),
    Order_Status: String(getVal(raw, 'Order_Status', 'WAITING')).trim().toUpperCase() as any,
    KOT_Id: getVal(raw, 'KOT_Id', null) ? Number(getVal(raw, 'KOT_Id')) : null,
    KOT_No: getVal(raw, 'KOT_No', null),
    Bill_Id: getVal(raw, 'Bill_Id', null) ? Number(getVal(raw, 'Bill_Id')) : null,
    Bill_No: getVal(raw, 'Bill_No', null),
    Delivery_Boy_Name: getVal(raw, 'Delivery_Boy_Name', null),
    Delivery_Boy_Phone: getVal(raw, 'Delivery_Boy_Phone', null),
    PreBill_Printed_On: getVal(raw, 'PreBill_Printed_On', null),
    PreBill_Count: Number(getVal(raw, 'PreBill_Count', 0)),
    Created_By: getVal(raw, 'Created_By', ''),
    Created_On: getVal(raw, 'Created_On', ''),
    Updated_On: getVal(raw, 'Updated_On', '')
  };
}

function normalizeItem(raw: any): DeliveryOrderItem {
  return {
    Detail_Id: getVal(raw, 'Detail_Id', undefined),
    Delivery_Id: getVal(raw, 'Delivery_Id', undefined),
    Product_Code: String(getVal(raw, 'Product_Code', '')).trim(),
    Product_Name: String(getVal(raw, 'Product_Name', '')).trim(),
    Category_Code: getVal(raw, 'Category_Code', '') || '',
    Variant_Code: getVal(raw, 'Variant_Code', '') || '',
    Variant_Name: getVal(raw, 'Variant_Name', '') || '',
    Kitchen_Code: getVal(raw, 'Kitchen_Code', '') || '',
    Cooking_Notes: getVal(raw, 'Cooking_Notes', '') || '',
    Qty: Number(getVal(raw, 'Qty', 0)),
    Rate: Number(getVal(raw, 'Rate', 0)),
    Amount: Number(getVal(raw, 'Amount', 0))
  };
}

@Component({
  selector: 'app-delivery-queue-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './delivery-queue-panel.component.html',
  styleUrls: ['./delivery-queue-panel.component.scss']
})
export class DeliveryQueuePanelComponent implements OnInit, OnChanges {
  @Input() branchCode: string = '';
  @Input() branchName: string = 'SMART POS';
  @Input() currentUser: string = 'admin';
  @Input() refreshTrigger: number = 0;
  @Input() compactMode: boolean = false;
  @Input() embeddedMode: boolean = false;

  @Output() closePanel = new EventEmitter<void>();
  @Output() countsChanged = new EventEmitter<number>();
  @Output() sentToKot = new EventEmitter<{ kotNo: string; kotId: number; items: DeliveryOrderItem[]; order: DeliveryOrderSummary }>();
  @Output() settleOrder = new EventEmitter<DeliveryOrderSummary>();
  @Output() receiptOrder = new EventEmitter<DeliveryOrderSummary>();

  orders: DeliveryOrderSummary[] = [];
  selectedTab: 'ACTIVE' | 'WAITING' | 'KOT' | 'DISPATCHED' | 'BILLED' = 'ACTIVE';
  searchQuery: string = '';
  loading: boolean = false;
  processingId: number | null = null;

  // Expanded order details & inline driver dispatch box
  expandedId: number | null = null;
  itemsByDeliveryId: { [id: number]: DeliveryOrderItem[] } = {};
  loadingItemsId: number | null = null;

  dispatchTargetOrder: DeliveryOrderSummary | null = null;
  dispatchDriverName: string = '';
  dispatchDriverPhone: string = '';

  constructor(
    private deliveryOrderService: DeliveryOrderService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadOrders();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['branchCode'] || changes['refreshTrigger']) {
      if (this.branchCode) {
        this.loadOrders();
      }
    }
  }

  loadOrders(): void {
    if (!this.branchCode) return;
    this.loading = true;
    this.deliveryOrderService
      .getOrders(this.branchCode, 'ALL')
      .pipe(
        timeout(8000),
        catchError(() => of({ status: false, data: [] })),
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe((res: any) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        this.orders = rows.map(normalizeSummary);
        const pendingCount = this.orders.filter(
          (o) => o.Order_Status === 'WAITING' || o.Order_Status === 'KOT' || o.Order_Status === 'DISPATCHED'
        ).length;
        this.countsChanged.emit(pendingCount);
        this.cdr.detectChanges();
      });
  }

  get waitingCount(): number {
    return this.orders.filter((o) => o.Order_Status === 'WAITING').length;
  }

  get kotCount(): number {
    return this.orders.filter((o) => o.Order_Status === 'KOT').length;
  }

  get dispatchedCount(): number {
    return this.orders.filter((o) => o.Order_Status === 'DISPATCHED').length;
  }

  get activeCount(): number {
    return this.waitingCount + this.kotCount + this.dispatchedCount;
  }

  get billedCount(): number {
    return this.orders.filter((o) => o.Order_Status === 'BILLED').length;
  }

  get filteredOrders(): DeliveryOrderSummary[] {
    const q = (this.searchQuery || '').trim().toLowerCase();
    return this.orders.filter((o) => {
      if (this.selectedTab === 'ACTIVE') {
        if (o.Order_Status !== 'WAITING' && o.Order_Status !== 'KOT' && o.Order_Status !== 'DISPATCHED') {
          return false;
        }
      } else if (o.Order_Status !== this.selectedTab) {
        return false;
      }

      if (!q) return true;
      return (
        o.Customer_Name.toLowerCase().includes(q) ||
        o.Mobile_No.toLowerCase().includes(q) ||
        o.Delivery_No.toLowerCase().includes(q) ||
        (o.KOT_No || '').toLowerCase().includes(q) ||
        (o.Bill_No || '').toLowerCase().includes(q) ||
        (o.Delivery_Boy_Name || '').toLowerCase().includes(q) ||
        (o.Delivery_Address || '').toLowerCase().includes(q)
      );
    });
  }

  toggleExpand(order: DeliveryOrderSummary, event?: Event): void {
    if (event) event.stopPropagation();
    if (this.expandedId === order.Delivery_Id) {
      this.expandedId = null;
      return;
    }
    this.expandedId = order.Delivery_Id;
    if (!this.itemsByDeliveryId[order.Delivery_Id]) {
      this.fetchOrderItems(order.Delivery_Id);
    }
  }

  private fetchOrderItems(deliveryId: number, onLoaded?: (items: DeliveryOrderItem[]) => void): void {
    this.loadingItemsId = deliveryId;
    this.deliveryOrderService
      .getOrderById(deliveryId)
      .pipe(
        timeout(6000),
        catchError(() => of({ status: false, data: null })),
        finalize(() => {
          this.loadingItemsId = null;
          this.cdr.detectChanges();
        })
      )
      .subscribe((res: any) => {
        const rawItems = Array.isArray(res?.data?.items) ? res.data.items : [];
        const mapped = rawItems.map(normalizeItem);
        this.itemsByDeliveryId[deliveryId] = mapped;
        if (onLoaded) onLoaded(mapped);
      });
  }

  onConfirmSendToKot(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    if (this.processingId) return;
    this.processingId = order.Delivery_Id;

    const proceedSend = (items: DeliveryOrderItem[]) => {
      this.deliveryOrderService
        .sendToKOT({
          Delivery_Id: order.Delivery_Id,
          Created_By: this.currentUser || 'admin'
        })
        .pipe(
          finalize(() => {
            this.processingId = null;
            this.cdr.detectChanges();
          })
        )
        .subscribe({
          next: (res: any) => {
            if (!res || res.status === false) {
              this.toastService.show('error', res?.message || 'Failed to send order to KOT.');
              return;
            }
            const kotId = Number(res?.data?.kot_id || 0);
            const kotNo = String(res?.data?.kot_no || '');
            this.toastService.show('success', `Sent to Kitchen (${kotNo})`);
            this.sentToKot.emit({ kotNo, kotId, items, order });
            this.loadOrders();
          },
          error: () => {
            this.toastService.show('error', 'Server error while sending to KOT.');
          }
        });
    };

    const cached = this.itemsByDeliveryId[order.Delivery_Id];
    if (cached && cached.length > 0) {
      proceedSend(cached);
    } else {
      this.fetchOrderItems(order.Delivery_Id, proceedSend);
    }
  }

  onOpenDispatchPreBill(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    this.dispatchTargetOrder = order;
    this.dispatchDriverName = order.Delivery_Boy_Name || '';
    this.dispatchDriverPhone = order.Delivery_Boy_Phone || '';
    this.cdr.detectChanges();
  }

  closeDispatchBox(): void {
    this.dispatchTargetOrder = null;
    this.dispatchDriverName = '';
    this.dispatchDriverPhone = '';
  }

  confirmDispatchPreBill(): void {
    if (!this.dispatchTargetOrder || this.processingId) return;
    const target = this.dispatchTargetOrder;
    const driverName = (this.dispatchDriverName || '').trim();
    const driverPhone = (this.dispatchDriverPhone || '').trim();

    this.processingId = target.Delivery_Id;
    this.deliveryOrderService
      .markDispatchedPreBill({
        Delivery_Id: target.Delivery_Id,
        Delivery_Boy_Name: driverName || undefined,
        Delivery_Boy_Phone: driverPhone || undefined,
        Updated_By: this.currentUser || 'admin'
      })
      .pipe(
        finalize(() => {
          this.processingId = null;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          if (!res || res.status === false) {
            this.toastService.show('error', res?.message || 'Unable to issue Pre-Bill.');
            return;
          }
          const updatedOrder: DeliveryOrderSummary = {
            ...target,
            Order_Status: 'DISPATCHED',
            Delivery_Boy_Name: driverName || target.Delivery_Boy_Name,
            Delivery_Boy_Phone: driverPhone || target.Delivery_Boy_Phone
          };
          this.closeDispatchBox();
          this.printPreBillSlip(updatedOrder, false);
          this.toastService.show('success', 'Pre-Bill printed & Dispatched (Unbilled until settlement)');
          this.loadOrders();
        },
        error: () => {
          this.toastService.show('error', 'Error updating dispatch pre-bill.');
        }
      });
  }

  onReprintPreBill(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    this.printPreBillSlip(order, true);
  }

  private printPreBillSlip(order: DeliveryOrderSummary, isReprint: boolean = false): void {
    const doPrint = (items: DeliveryOrderItem[]) => {
      this.deliveryOrderService
        .printDeliveryPreBill(order, items, this.branchName, isReprint)
        .subscribe({
          next: () => {
            if (isReprint) {
              this.toastService.show('success', 'Pre-Bill reprinted on counter printer.');
            }
          },
          error: (err: any) => {
            this.toastService.show('error', err?.message || 'Unable to print Pre-Bill on counter printer.');
          }
        });
    };

    const cached = this.itemsByDeliveryId[order.Delivery_Id];
    if (cached && cached.length > 0) {
      doPrint(cached);
    } else {
      this.fetchOrderItems(order.Delivery_Id, doPrint);
    }
  }

  onSettleClick(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    if (!order.KOT_Id) {
      this.toastService.show('error', 'Please send this order to KOT first.');
      return;
    }
    this.settleOrder.emit(order);
  }

  onReceiptClick(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    if (!order.KOT_Id) {
      this.toastService.show('error', 'Receipt not available for unbilled order.');
      return;
    }
    this.receiptOrder.emit(order);
  }

  onCancelWaiting(order: DeliveryOrderSummary, event: Event): void {
    event.stopPropagation();
    if (this.processingId) return;
    this.processingId = order.Delivery_Id;

    this.deliveryOrderService
      .cancelWaiting({
        Delivery_Id: order.Delivery_Id,
        Reason: 'Cancelled from POS Waiting Queue',
        Updated_By: this.currentUser || 'admin'
      })
      .pipe(
        finalize(() => {
          this.processingId = null;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res: any) => {
          if (res?.status) {
            this.toastService.show('success', `Waiting order ${order.Delivery_No} cancelled.`);
            this.loadOrders();
          } else {
            this.toastService.show('error', res?.message || 'Unable to cancel order.');
          }
        },
        error: () => {
          this.toastService.show('error', 'Error cancelling waiting order.');
        }
      });
  }

  formatTime(dateStr?: string | null): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }
}
