import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { CookingNotesService } from './cooking-notes.service';
import { DataTableComponent, TableColumn } from '../../../shared/components/data-table/data-table.component';
import { ToastService } from '../../../shared/services/toast.service';

import { FormKeyboardUxDirective } from '../../../shared/directives/form-keyboard-ux.directive';
import { CommonPageHeaderComponent } from '../../../shared/components/common-page-header/common-page-header.component';

export interface CookingNotesRow {
  sno?: number;
  Cooking_Id?: string;
  Cooking_Code?: string;
  Cooking_Notes?: string;
  Is_Active?: string;
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}

@Component({
  selector: 'app-cooking-notes',
  standalone: true,
  imports: [CommonModule, FormsModule, DataTableComponent, FormKeyboardUxDirective, CommonPageHeaderComponent],
  templateUrl: './cooking-notes.component.html',
  styleUrls: ['./cooking-notes.component.scss']
})
export class CookingNotesComponent implements OnInit, OnDestroy {
  cookingNotes: CookingNotesRow[] = [];
  loading: boolean = false;
  saving: boolean = false;
  deleting: boolean = false;

  showModal: boolean = false;
  showDeleteModal: boolean = false;
  isEditMode: boolean = false;

  currentNote: CookingNotesRow = {};
  noteToDelete: CookingNotesRow | null = null;
  private fetchSubscription?: Subscription;

  columns: TableColumn[] = [
    { key: 'sno', label: '#', type: 'text', sortable: true, width: '50px', alignment: 'center' },
    { key: 'Cooking_Notes', label: 'Cooking Notes', sortable: true },
    { key: 'Is_Active', label: 'Status', type: 'badge', sortable: true, alignment: 'center' }
  ];

  constructor(
    private cookingNotesService: CookingNotesService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.fetchCookingNotes();
  }

  ngOnDestroy() {
    this.fetchSubscription?.unsubscribe();
  }

  private safeDetectChanges(): void {
    setTimeout(() => {
      this.cdr.detectChanges();
    });
  }

  // ===== API CALL SECTION (list) =====
  fetchCookingNotes(silent: boolean = false) {
    this.fetchSubscription?.unsubscribe();
    if (!silent) {
      this.loading = true;
    }
    this.fetchSubscription = this.cookingNotesService.getCookingNotes()
      .pipe(
        finalize(() => {
          if (!silent) this.loading = false;
          this.safeDetectChanges();
        })
      )
      .subscribe({
        next: (data) => {
          const list = data?.data || [];
          this.cookingNotes = (list || [])
            .sort((a: CookingNotesRow, b: CookingNotesRow) => (b.Cooking_Code || '').localeCompare(a.Cooking_Code || ''))
            .map((cn: CookingNotesRow, index: number) => ({
              ...cn,
              sno: index + 1
            }));
          this.safeDetectChanges();
        },
        error: (err) => {
          console.error('Fetch Cooking Notes Error:', err);
          this.toastService.error('Cooking Notes', 'Failed to load cooking notes.');
          this.safeDetectChanges();
        }
      });
  }

  // ===== API CALL SECTION (create / update) =====
  saveCookingNotes(form?: any) {
    if (!this.currentNote.Cooking_Notes?.trim()) {
      this.toastService.error('Cooking Notes', 'Cooking Notes is required.');
      return;
    }

    this.saving = true;
    const now = new Date().toISOString();

    // Duplicate check (case-insensitive)
    const nameExists = this.cookingNotes.some(
      cn => cn.Cooking_Notes?.toLowerCase().trim() === this.currentNote.Cooking_Notes?.toLowerCase().trim() && 
           cn.Cooking_Code !== this.currentNote.Cooking_Code
    );
    if (nameExists) {
      this.toastService.error('Cooking Notes', 'Cooking Notes already exists.');
      this.saving = false;
      return;
    }

    if (this.isEditMode) {
      const payload = {
        ...this.currentNote,
        Updated_By: 'admin',
        Updated_On: now
      };
      
      // Optimistic update
      const updatedItem = { ...payload };
      this.cookingNotes = this.cookingNotes.map(cn => cn.Cooking_Code === updatedItem.Cooking_Code ? updatedItem : cn);
      this.safeDetectChanges();

      this.cookingNotesService.updateCookingNotes(payload.Cooking_Code!, payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Cooking Notes', 'Updated successfully.');
            this.closeModal();
            this.fetchCookingNotes(true);
          },
          error: (err) => {
            console.error('Update Cooking Notes Error:', err);
            this.toastService.error('Cooking Notes', 'Failed to update cooking notes.');
            this.fetchCookingNotes();
          }
        });
    } else {
      const payload = {
        ...this.currentNote,
        Is_Active: 'A',
        Created_By: 'admin',
        Created_On: now,
        Updated_By: 'admin',
        Updated_On: now
      };

      // Optimistic update
      const tempCode = 'TEMP_' + Math.floor(Math.random() * 1000);
      const optItem = { ...payload, Cooking_Code: tempCode };
      this.cookingNotes = [optItem, ...this.cookingNotes].map((cn: any, index: number) => ({
        ...cn,
        sno: index + 1
      }));
      this.safeDetectChanges();

      this.cookingNotesService.createCookingNotes(payload)
        .pipe(finalize(() => {
          this.saving = false;
          this.safeDetectChanges();
        }))
        .subscribe({
          next: () => {
            this.toastService.success('Cooking Notes', 'Created successfully.');
            if (form) {
            form.resetForm({ Is_Active: 'A' });
          }
          this.currentNote = { Is_Active: 'A' };
            this.fetchCookingNotes(true);
          },
          error: (err) => {
            console.error('Create Cooking Notes Error:', err);
            this.toastService.error('Cooking Notes', 'Failed to create cooking notes.');
            this.fetchCookingNotes();
          }
        });
    }
  }

  // ===== API CALL SECTION (delete) =====
  confirmDelete() {
    if (!this.noteToDelete?.Cooking_Code) return;
    this.deleting = true;

    const targetCode = this.noteToDelete.Cooking_Code;
    this.cookingNotes = this.cookingNotes.filter(cn => cn.Cooking_Code !== targetCode);
    this.safeDetectChanges();

    this.cookingNotesService.deleteCookingNotes(targetCode)
      .pipe(finalize(() => {
        this.deleting = false;
        this.safeDetectChanges();
      }))
      .subscribe({
        next: () => {
          this.toastService.show('success', 'Deleted successfully.');
          this.closeDeleteModal();
          this.fetchCookingNotes(true);
        },
        error: (err) => {
          console.error('Delete Cooking Notes Error:', err);
          this.toastService.error('Cooking Notes', 'Failed to delete cooking notes.');
          this.fetchCookingNotes();
        }
      });
  }

  // ===== MODAL OPEN/CLOSE HANDLERS SECTION =====
  openAddModal() {
    this.isEditMode = false;
    this.currentNote = { Is_Active: 'A' };
    this.showModal = true;
    this.safeDetectChanges();
  }

  openEditModal(note: any) {
    this.isEditMode = true;
    this.currentNote = { ...note };
    this.showModal = true;
    this.safeDetectChanges();
  }

  closeModal() {
    this.showModal = false;
    this.saving = false;
    this.currentNote = {};
    this.safeDetectChanges();
  }

  openDeleteModal(note: any) {
    this.noteToDelete = note;
    this.showDeleteModal = true;
    this.safeDetectChanges();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleting = false;
    this.noteToDelete = null;
    this.safeDetectChanges();
  }

  toggleActiveState(event: any) {
    this.currentNote.Is_Active = event.target.checked ? 'A' : 'D';
  }
}
