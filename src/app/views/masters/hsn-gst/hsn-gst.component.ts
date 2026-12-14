import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { HsnGstService } from './hsn-gst.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface HsnGstRow {
  sno?: number;
  HSN_GST_Id?: string;
  Hsn_Code?: string;
  Hsn_Name?: string;
  GST_Code?: string | null;
  GST_Name?: string | null;
  GST_Percentage?: string | null;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-hsn-gst',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './hsn-gst.component.html',
  styleUrls: ['./hsn-gst.component.scss']
})
export class HsnGstComponent implements OnInit, OnDestroy {
  records: HsnGstRow[] = [];
  columns: TableColumn[] = [];
  loading: boolean = true;
  saving: boolean = false;
  deleting: boolean = false;

  activeView: 'HSNGST' | 'HSN' | 'GST' = 'HSNGST';

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentRecord: HsnGstRow = {};
  recordToDelete: HsnGstRow | null = null;
  inlineRecord: any = { Hsn_Name: '', GST_Name: '' };
  private fetchSubscription?: Subscription;

  gstPercentageEnabled: boolean = false;

  constructor(
    private hsnGstService: HsnGstService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.updateColumns();
    this.fetchList();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  updateColumns() {
    if (this.activeView === 'HSN') {
      this.columns = [
        { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
        { key: 'Hsn_Name', label: 'HSN No', alignment: 'left', sortable: true },
        { key: 'Is_Active', label: 'Status', type: 'badge', alignment: 'center', sortable: true }
      ];
    } else if (this.activeView === 'GST') {
      this.columns = [
        { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
        { key: 'GST_Percentage', label: 'GST %', alignment: 'left', sortable: true },
        { key: 'Is_Active', label: 'Status', type: 'badge', alignment: 'center', sortable: true }
      ];
    } else {
      this.columns = [
        { key: 'sno', label: 'S.No', type: 'text', alignment: 'center', sortable: true },
        { key: 'Hsn_Name', label: 'HSN No', alignment: 'left', sortable: true },
        { key: 'GST_Percentage', label: 'GST %', alignment: 'left', sortable: true },
        { key: 'Is_Active', label: 'Status', type: 'badge', alignment: 'center', sortable: true }
      ];
    }
  }

  fetchList(silent: boolean = false) {
    if (!silent) {
      this.loading = true;
    }
    
    let fetchObs$;
    switch (this.activeView) {
      case 'HSN':
        fetchObs$ = this.hsnGstService.getHsnList();
        break;
      case 'GST':
        fetchObs$ = this.hsnGstService.getGstList();
        break;
      default:
        fetchObs$ = this.hsnGstService.getHsnGstList();
        break;
    }

    this.fetchSubscription?.unsubscribe();
    this.fetchSubscription = fetchObs$
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.records = (list || [])
            .sort((a: HsnGstRow, b: HsnGstRow) => {
              const codeA = a.Hsn_Code || a.GST_Code || '';
              const codeB = b.Hsn_Code || b.GST_Code || '';
              return codeB.localeCompare(codeA);
            })
            .map((r: HsnGstRow, index: number) => {
              const rawGst = r.GST_Name != null && r.GST_Name !== '' && r.GST_Name !== 'null' && r.GST_Name !== 'string'
                ? r.GST_Name
                : (r.GST_Percentage != null && r.GST_Percentage !== '' && r.GST_Percentage !== 'null' ? r.GST_Percentage : '');
              const rawHsn = (r.Hsn_Name && r.Hsn_Name !== 'null' && r.Hsn_Name !== 'string' && r.Hsn_Name.trim() !== '')
                ? r.Hsn_Name
                : '-';
              return {
                ...r,
                sno: index + 1,
                Hsn_Name: rawHsn,
                GST_Percentage: rawGst ? `${rawGst.replace(/[%]/g, '').trim()}%` : '-'
              };
            });
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch List Error:', err);
          this.toastService.error('HSN/GST', 'Failed to load data.');
          this.safeDetectChanges();
        }
      });
  }

  onViewChange(view: 'HSNGST' | 'HSN' | 'GST') {
    this.activeView = view;
    this.updateColumns();
    this.fetchList();
  }

  onGstInput(event: any) {
    const input = event.target;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 2) {
      val = val.substring(0, 2);
    }
    input.value = val;
    this.currentRecord.GST_Name = val;
  }

  onInlineGstInput(event: any) {
    const input = event.target;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 2) {
      val = val.substring(0, 2);
    }
    input.value = val;
    this.inlineRecord.GST_Name = val;
  }

  onGstToggleChange(event: any) {
    this.gstPercentageEnabled = event.target.checked;
    this.currentRecord.GST_Name = '';
    this.currentRecord.GST_Percentage = '';
  }

  saveHsnGst(isInline: boolean = false, form?: any) {
    this.saving = true;
    const now = new Date().toISOString();

    const rawHsn = (isInline ? this.inlineRecord.Hsn_Name : this.currentRecord.Hsn_Name) || '';
    const rawGst = (isInline ? this.inlineRecord.GST_Name : this.currentRecord.GST_Name) || '';

    const hasHsn = rawHsn.trim().length > 0;
    const hasGst = this.gstPercentageEnabled && rawGst.trim().length > 0;

    // At least one must be entered
    if (!hasHsn && !hasGst) {
      this.toastService.error('HSN/GST', 'Please enter either HSN Code or GST Percentage.');
      this.saving = false;
      return;
    }

    // If HSN is empty, save as '-' (hyphen)
    const hsnName = hasHsn ? rawHsn.trim() : '-';
    const gstVal = hasGst ? rawGst.trim() : 'null';

    if (this.isEditMode && !isInline) {
      const payload = {
        ...this.currentRecord,
        Hsn_Name: hsnName,
        GST_Name: gstVal,
        GST_Percentage: gstVal,
        GST_Code: (gstVal && gstVal !== 'null') ? this.currentRecord.GST_Code : null,
        Updated_By: 'admin',
        Updated_On: now
      };

      const updatedItem = { ...payload };
      this.records = this.records.map(r => r.Hsn_Code === updatedItem.Hsn_Code ? updatedItem : r);
      this.safeDetectChanges();

      this.hsnGstService.updateHsnGst(payload.Hsn_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('HSN/GST', 'updated');
            this.closeModal();
            this.fetchList(true);
          },
          error: () => {
            this.toastService.error('HSN/GST');
            this.fetchList();
          }
        });
    } else {
      this.hsnGstService.getHsnGstList().subscribe({
        next: (res) => {
          const allRecords = res?.data || [];

          if (hasHsn && hsnName !== '-') {
            const nameExists = allRecords.some(
              (r: any) => r.Hsn_Name && r.Hsn_Name !== '-' && r.Hsn_Name?.toLowerCase().trim() === hsnName.toLowerCase().trim()
            );
            if (nameExists) {
              this.toastService.error('HSN/GST', 'HSN Description already exists.');
              this.saving = false;
              return;
            }
          }

          let nextHsnInt = 1;
          const hsnCodes = allRecords.map((r: any) => r.Hsn_Code || '');
          const hsnInts = hsnCodes.map((c: any) => {
            const match = c.match(/\d+/);
            return match ? parseInt(match[0], 10) : 0;
          }).filter((v: number) => !isNaN(v));
          if (hsnInts.length > 0) {
            nextHsnInt = Math.max(...hsnInts) + 1;
          }
          const nextHsnCode = 'H' + String(nextHsnInt).padStart(5, '0');

          let nextGstInt = 1;
          const gstCodes = allRecords.map((r: any) => r.GST_Code || '');
          const gstInts = gstCodes.map((c: any) => {
            const match = c.match(/\d+/);
            return match ? parseInt(match[0], 10) : 0;
          }).filter((v: number) => !isNaN(v));
          if (gstInts.length > 0) {
            nextGstInt = Math.max(...gstInts) + 1;
          }
          const nextGstCode = 'G' + String(nextGstInt).padStart(5, '0');

          const payload = {
            Hsn_Code: nextHsnCode,
            Hsn_Name: hsnName,
            GST_Code: (gstVal && gstVal !== 'null') ? nextGstCode : null,
            GST_Name: gstVal,
            GST_Percentage: gstVal,
            Is_Active: 'A',
            Created_By: 'admin',
            Created_On: now,
            Updated_By: 'admin',
            Updated_On: now
          };

          const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
          const optItem = { ...payload, Hsn_Code: tempCode };
          this.records = [optItem, ...this.records].map((r: any, index: number) => ({
            ...r,
            sno: index + 1
          }));
          this.safeDetectChanges();

          this.hsnGstService.createHsnGst(payload)
            .pipe(finalize(() => {
              this.saving = false;
              this.safeDetectChanges();
            }))
            .subscribe({
              next: () => {
                this.toastService.success('HSN/GST', 'created');
                if (isInline) {
                  this.inlineRecord = { Hsn_Name: '', GST_Name: '' };
                } else {
                  if (form) {
                    form.resetForm({ Is_Active: 'A' });
                  }
                  this.currentRecord = { Is_Active: 'A' };
                }
                this.fetchList(true);
              },
              error: () => {
                this.toastService.error('HSN/GST');
                this.fetchList();
              }
            });
        },
        error: (err) => {
          console.error('Code Gen Fetch Error:', err);
          this.toastService.error('HSN/GST', 'Failed to generate next code.');
          this.saving = false;
          this.safeDetectChanges();
        }
      });
    }
  }

  confirmDelete() {
    if (!this.recordToDelete) return;
    
    this.deleting = true;
    
    const gstCode = this.recordToDelete.GST_Code;
    const hsnCode = this.recordToDelete.Hsn_Code;

    const performDelete = (resolvedHsnCode: string) => {
      this.records = this.records.filter(r => {
        const key = r.Hsn_Code || r.GST_Code;
        const target = resolvedHsnCode || gstCode;
        return key !== target;
      });
      this.safeDetectChanges();

      this.hsnGstService.deleteHsnGst(resolvedHsnCode)
        .pipe(finalize(() => {
          this.deleting = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.show('success', 'Deleted successfully.');
            this.closeDeleteModal();
            this.fetchList(true);
          },
          error: (err) => {
            console.error('Delete HSN/GST Error:', err);
            this.toastService.error('HSN/GST', 'Failed to delete record.');
            this.fetchList();
          }
        });
    };

    if (!hsnCode && gstCode) {
      this.hsnGstService.getHsnGstList().subscribe({
        next: (res) => {
          const list = res?.data || [];
          const match = list.find((item: any) => item.GST_Code === gstCode);
          if (match?.Hsn_Code) {
            performDelete(match.Hsn_Code);
          } else {
            this.toastService.error('HSN/GST', 'Could not resolve HSN code for deletion.');
            this.deleting = false;
            this.safeDetectChanges();
          }
        },
        error: () => {
          this.toastService.error('HSN/GST', 'Failed to resolve record details.');
          this.deleting = false;
          this.safeDetectChanges();
        }
      });
    } else if (hsnCode) {
      performDelete(hsnCode);
    } else {
      this.toastService.error('HSN/GST', 'Invalid record identifier.');
      this.deleting = false;
    }
  }

  openAddModal() {
    this.isEditMode = false;
    this.currentRecord = { Is_Active: 'A', GST_Name: '', GST_Percentage: '' };
    this.gstPercentageEnabled = false;
    this.saving = false;
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(record: any) {
    this.isEditMode = true;
    this.saving = false;

    const gstCode = record.GST_Code;
    const hsnCode = record.Hsn_Code;

    const populateRecord = (fullItem: any) => {
      this.currentRecord = { ...fullItem };
      const name = this.currentRecord.GST_Name || this.currentRecord.GST_Percentage;
      this.gstPercentageEnabled = !!(name && name !== 'null' && name !== 'string');
      if (!this.gstPercentageEnabled) {
        this.currentRecord.GST_Name = '';
        this.currentRecord.GST_Percentage = '';
      }
      this.showModal = true;
      this.safeDetectChanges();
    };

    if (!hsnCode || !gstCode) {
      this.loading = true;
      this.hsnGstService.getHsnGstList()
        .pipe(finalize(() => {
          this.loading = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: (res) => {
            const list = res?.data || [];
            const match = list.find((item: any) => 
              (hsnCode && item.Hsn_Code === hsnCode) || 
              (gstCode && item.GST_Code === gstCode)
            );
            if (match) {
              populateRecord(match);
            } else {
              this.toastService.error('HSN/GST', 'Could not resolve complete record details.');
            }
          },
          error: () => {
            this.toastService.error('HSN/GST', 'Failed to fetch details.');
          }
        });
    } else {
      populateRecord(record);
    }
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentRecord = {};
  }

  openDeleteModal(record: any) {
    this.recordToDelete = record;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.recordToDelete = null;
  }

  toggleActiveState(event: any) {
    this.currentRecord.Is_Active = event.target.checked ? 'A' : 'N';
  }
}
