import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectorRef,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';

export interface KgWeightPreset {
  label: string;
  valueInGrams: number;
  qtyInKg: number;
  unit: 'G' | 'KG';
}

export const KG_WEIGHT_PRESETS: KgWeightPreset[] = [
  { label: '100 G', valueInGrams: 100, qtyInKg: 0.100, unit: 'G' },
  { label: '150 G', valueInGrams: 150, qtyInKg: 0.150, unit: 'G' },
  { label: '200 G', valueInGrams: 200, qtyInKg: 0.200, unit: 'G' },
  { label: '250 G', valueInGrams: 250, qtyInKg: 0.250, unit: 'G' },
  { label: '500 G', valueInGrams: 500, qtyInKg: 0.500, unit: 'G' },
  { label: '750 G', valueInGrams: 750, qtyInKg: 0.750, unit: 'G' },
  { label: '1 KG', valueInGrams: 1000, qtyInKg: 1.000, unit: 'KG' },
  { label: '1.5 KG', valueInGrams: 1500, qtyInKg: 1.500, unit: 'KG' },
  { label: '2 KG', valueInGrams: 2000, qtyInKg: 2.000, unit: 'KG' }
];

function readCiField(obj: any, key: string): any {
  if (!obj) return undefined;
  if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === lk && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

/**
 * Shared UOM check across POS, Pre-Order, and Purchase.
 * Detects weight-based KG/Gram items via Decimal_Places > 0 or UOM string.
 */
export function isItemKgUom(item: any): boolean {
  if (!item) return false;
  const dec = Number(readCiField(item, 'Decimal_Places') ?? 0);
  if (dec > 0) return true;
  const uomCode = String(readCiField(item, 'UOM_Code') || '').trim().toUpperCase();
  if (uomCode === 'U00002' || uomCode === 'U00003') return true;
  const rawUom = String(
    readCiField(item, 'UOM_Name') ||
    readCiField(item, 'UOM') ||
    readCiField(item, 'Unit') ||
    uomCode ||
    ''
  ).trim().toLowerCase();
  const uom = rawUom.replace(/[\.\s]+/g, '');
  return uom === 'kg' || uom === 'kgs' || uom.includes('kilo') || uom.startsWith('kg') ||
    uom === 'g' || uom === 'gm' || uom === 'gms' || uom.includes('gram');
}

@Component({
  selector: 'app-kg-weight-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './kg-weight-modal.component.html',
  styleUrls: ['./kg-weight-modal.component.scss']
})
export class KgWeightModalComponent implements OnChanges {
  private cdr = inject(ChangeDetectorRef);

  @Input() isOpen: boolean = false;
  @Input() productName: string = '';
  @Input() titlePrefix: string = 'Enter Quantity for';
  @Input() initialQtyKg: number = 0;
  @Input() fallbackQtyOnEmpty: number = 0;
  @Input() maxDigits: number = 6;
  @Input() contained: boolean = false;

  @Output() confirmed = new EventEmitter<number>();
  @Output() closed = new EventEmitter<void>();
  @Output() invalidSubmit = new EventEmitter<void>();

  readonly presets = KG_WEIGHT_PRESETS;
  enteredValue: string = '0';
  activeUnit: 'G' | 'KG' = 'KG';
  selectedPresetIndex: number = -1;
  private isOpeningGuard: boolean = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.isOpeningGuard = true;
      setTimeout(() => { this.isOpeningGuard = false; }, 160);
      this.initFromInitialQty();
    } else if (changes['isOpen'] && !this.isOpen) {
      this.resetInternalState();
    }
  }

  private initFromInitialQty(): void {
    this.selectedPresetIndex = -1;
    const qty = Number(this.initialQtyKg) || 0;
    if (qty > 0 && qty < 1) {
      this.activeUnit = 'G';
      this.enteredValue = String(Math.round(qty * 1000));
    } else if (qty >= 1) {
      this.activeUnit = 'KG';
      this.enteredValue = String(qty);
    } else {
      this.activeUnit = 'KG';
      this.enteredValue = '0';
    }
    this.cdr.markForCheck();
  }

  private resetInternalState(): void {
    this.enteredValue = '0';
    this.activeUnit = 'KG';
    this.selectedPresetIndex = -1;
    this.isOpeningGuard = false;
  }

  get calculatedQtyKg(): number {
    if (!this.enteredValue || this.enteredValue === '0') return 0;
    const num = parseFloat(this.enteredValue);
    if (isNaN(num) || num <= 0) return 0;
    return this.activeUnit === 'KG'
      ? parseFloat(num.toFixed(3))
      : parseFloat((num / 1000).toFixed(3));
  }

  selectPreset(index: number): void {
    if (index < 0 || index >= this.presets.length) return;
    this.selectedPresetIndex = index;
    const preset = this.presets[index];
    if (preset.unit === 'KG') {
      this.activeUnit = 'KG';
      this.enteredValue = String(preset.qtyInKg);
    } else {
      this.activeUnit = 'G';
      this.enteredValue = String(preset.valueInGrams);
    }
    this.cdr.markForCheck();
  }

  onNumberInput(val: string): void {
    this.selectedPresetIndex = -1;
    if (val === '.') {
      if (this.enteredValue.includes('.')) return;
      if (!this.enteredValue || this.enteredValue === '0') {
        this.enteredValue = '0.';
      } else {
        this.enteredValue += '.';
      }
      this.cdr.markForCheck();
      return;
    }
    const digitCount = this.enteredValue.replace('.', '').length;
    if (val === '00') {
      if (!this.enteredValue || this.enteredValue === '0') {
        this.enteredValue = '0';
      } else if (digitCount < this.maxDigits) {
        this.enteredValue += '00';
      }
      this.cdr.markForCheck();
      return;
    }
    if (!this.enteredValue || this.enteredValue === '0') {
      this.enteredValue = val;
    } else if (digitCount < this.maxDigits) {
      this.enteredValue += val;
    }
    this.cdr.markForCheck();
  }

  onBackspace(): void {
    this.selectedPresetIndex = -1;
    if (this.enteredValue && this.enteredValue.length > 1) {
      this.enteredValue = this.enteredValue.slice(0, -1);
    } else {
      this.enteredValue = '0';
    }
    this.cdr.markForCheck();
  }

  onClear(): void {
    this.selectedPresetIndex = -1;
    this.enteredValue = '0';
    this.activeUnit = 'KG';
    this.cdr.markForCheck();
  }

  toggleUnit(targetUnit?: 'G' | 'KG'): void {
    this.selectedPresetIndex = -1;
    this.activeUnit = targetUnit ?? (this.activeUnit === 'KG' ? 'G' : 'KG');
    this.cdr.markForCheck();
  }

  close(): void {
    this.closed.emit();
  }

  confirm(): void {
    let qty = this.calculatedQtyKg;
    if (qty <= 0) {
      if (this.fallbackQtyOnEmpty > 0) {
        qty = this.fallbackQtyOnEmpty;
      } else {
        this.invalidSubmit.emit();
        return;
      }
    }
    this.confirmed.emit(qty);
  }

  @HostListener('window:keydown', ['$event'])
  handleKeydown(event: KeyboardEvent): void {
    if (!this.isOpen || this.isOpeningGuard) return;
    const key = event.key;

    if (key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.confirm();
      return;
    }

    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.close();
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      let idx = this.selectedPresetIndex;
      if (idx < 0) {
        idx = 0;
      } else {
        const row = Math.floor(idx / 3);
        const col = idx % 3;
        if (key === 'ArrowRight') idx = row * 3 + ((col + 1) % 3);
        else if (key === 'ArrowLeft') idx = row * 3 + ((col - 1 + 3) % 3);
        else if (key === 'ArrowDown') idx = ((row + 1) % 3) * 3 + col;
        else if (key === 'ArrowUp') idx = ((row - 1 + 3) % 3) * 3 + col;
      }
      this.selectPreset(idx);
      return;
    }

    if (key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      this.onBackspace();
      return;
    }

    if (key === 'Delete' || key.toLowerCase() === 'c') {
      event.preventDefault();
      event.stopPropagation();
      this.onClear();
      return;
    }

    if (key === '.' || key === 'Decimal') {
      event.preventDefault();
      event.stopPropagation();
      this.onNumberInput('.');
      return;
    }

    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      event.stopPropagation();
      this.onNumberInput(key);
    }
  }
}
