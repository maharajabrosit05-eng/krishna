import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnChanges,
  SimpleChanges,
  HostListener,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PosQuickSettingsService } from './services/pos-quick-settings.service';
import { PosScreenSettingItem, PosQuickSettingOption } from './models/pos-quick-settings.model';
import { ToastService } from '../../../shared/services/toast.service';

export interface SettingGroup {
  category: string;
  label: string;
  icon: string;
  items: PosScreenSettingItem[];
}

@Component({
  selector: 'app-pos-quick-settings-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pos-quick-settings-modal.component.html',
  styleUrls: ['./pos-quick-settings-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PosQuickSettingsModalComponent implements OnInit, OnChanges {
  @Input() isOpen: boolean = false;
  @Input() screenMode: 'modern' | 'classic' = 'modern';
  @Input() branchCode: string = 'DEFAULT';

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Record<string, string>>();

  loading: boolean = false;
  saving: boolean = false;
  searchQuery: string = '';

  settingsList: PosScreenSettingItem[] = [];
  formValues: Record<string, string> = {};

  // Pre-computed stable properties to avoid continuous template re-evaluations
  groupedSettings: SettingGroup[] = [];
  filteredCount: number = 0;

  private readonly categoryDefs: { key: string; label: string; icon: string }[] = [
    { key: 'FAST_ENTRY', label: 'Fast entry bar', icon: '⚡' },
    { key: 'NAVIGATION', label: 'Cursor focus & enter navigation', icon: '🎯' },
    { key: 'TABLE_COLUMNS', label: 'Items table columns', icon: '📋' }
  ];

  // Keyboard shortcut listener (Escape to close)
  @HostListener('document:keydown.escape', ['$event'])
  onEscapeKey(event: any): void {
    if (this.isOpen) {
      if (event?.preventDefault) event.preventDefault();
      if (event?.stopPropagation) event.stopPropagation();
      this.closeModal();
    }
  }

  constructor(
    private settingsService: PosQuickSettingsService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    if (this.isOpen) {
      this.loadSettings();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.searchQuery = '';
      this.loadSettings();
    } else if (changes['screenMode'] && this.isOpen) {
      this.loadSettings();
    }
  }

  /**
   * Pre-computes filtered items and category groups ONCE into stable arrays
   */
  private updateFilteredAndGrouped(): void {
    let list = this.settingsList || [];
    const q = (this.searchQuery || '').trim().toLowerCase();

    if (q) {
      list = list.filter(s =>
        (s.displayLabel && s.displayLabel.toLowerCase().includes(q)) ||
        (s.description && s.description.toLowerCase().includes(q)) ||
        (s.settingKey && s.settingKey.toLowerCase().includes(q))
      );
    }

    this.filteredCount = list.length;

    const result: SettingGroup[] = [];

    this.categoryDefs.forEach(cat => {
      const items = list.filter(s => (s.category || '').toUpperCase() === cat.key);
      if (items.length > 0) {
        result.push({
          category: cat.key,
          label: cat.label,
          icon: cat.icon,
          items
        });
      }
    });

    const otherItems = list.filter(s => !this.categoryDefs.some(c => c.key === (s.category || '').toUpperCase()));
    if (otherItems.length > 0) {
      result.push({
        category: 'OTHER',
        label: 'Other settings',
        icon: '⚙️',
        items: otherItems
      });
    }

    this.groupedSettings = result;
    this.cdr.markForCheck();
  }

  onSearchChange(): void {
    this.updateFilteredAndGrouped();
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.updateFilteredAndGrouped();
  }

  loadSettings(): void {
    // 1. Immediately load local synchronous settings (0ms instantaneous)
    const localItems = this.settingsService.getSettingsSync(this.screenMode);
    this.settingsList = localItems;
    this.formValues = {};
    localItems.forEach(i => {
      this.formValues[i.settingKey] = i.settingValue;
    });
    this.loading = false;
    this.updateFilteredAndGrouped();

    // 2. Background sync from server API (silent update if server differs)
    this.settingsService.getSettingsList(this.screenMode, this.branchCode).subscribe({
      next: (items) => {
        if (items && items.length > 0) {
          this.settingsList = items;
          items.forEach(i => {
            this.formValues[i.settingKey] = i.settingValue;
          });
          this.updateFilteredAndGrouped();
        }
      },
      error: () => {
        // Keep local/default values
      }
    });
  }

  isBooleanSetting(item: PosScreenSettingItem): boolean {
    return item.dataType === 'BOOLEAN';
  }

  isOptionSetting(item: PosScreenSettingItem): boolean {
    return !!(item.options && item.options.length > 0);
  }

  toggleBoolean(key: string): void {
    const current = this.formValues[key] === 'true';
    this.formValues[key] = current ? 'false' : 'true';
    this.cdr.markForCheck();
  }

  onSelectChange(key: string, event: Event): void {
    const target = event.target as HTMLSelectElement;
    if (target) {
      this.formValues[key] = target.value;
      this.cdr.markForCheck();
    }
  }

  onDropdownModelChange(key: string, value: string): void {
    this.formValues[key] = value;
    this.cdr.markForCheck();
  }

  resetDefaults(): void {
    const defaults = this.settingsService.resetToDefaults(this.screenMode);
    this.formValues = { ...defaults };
    this.updateFilteredAndGrouped();
    this.toastService.show('success', `${this.screenMode.toUpperCase()} POS settings reset to defaults`);
  }

  save(): void {
    this.saving = true;
    this.cdr.markForCheck();
    this.settingsService.saveSettings(this.screenMode, this.formValues, this.branchCode).subscribe({
      next: () => {
        this.saving = false;
        this.toastService.show('success', `${this.screenMode.toUpperCase()} POS settings saved successfully`);
        this.saved.emit(this.formValues);
        this.closeModal();
      },
      error: () => {
        this.saving = false;
        this.cdr.markForCheck();
        this.toastService.show('error', 'Error saving settings');
      }
    });
  }

  closeModal(): void {
    this.closed.emit();
  }

  // TrackBy functions for zero-allocation rendering
  trackByCategory(index: number, group: SettingGroup): string {
    return group.category;
  }

  trackBySettingKey(index: number, item: PosScreenSettingItem): string {
    return item.settingKey;
  }

  trackByOptionValue(index: number, opt: PosQuickSettingOption): string {
    return opt.value;
  }
}
