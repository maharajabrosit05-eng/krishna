import { AfterViewInit, Directive, ElementRef, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import flatpickr from 'flatpickr';
import type { Instance as FlatpickrInstance } from 'flatpickr/dist/types/instance';

/**
 * <input appFlatpickr [(ngModel)]="fromDate" [fpValue]="fromDate" [fpMin]="..." [fpMax]="..." (change)="...">
 * - Value epovum 'YYYY-MM-DD' (pazhaya type="date" maariye), kaatradhu '16 Dec 2026'
 * - Date select panna 'input' + 'change' event fire aagum: ngModel-um (change) handler-um velai seyyum
 */
@Directive({
  selector: 'input[appFlatpickr]',
  standalone: true
})
export class FlatpickrDirective implements AfterViewInit, OnChanges, OnDestroy {
  @Input() fpValue?: string | null;
  @Input() fpMin?: string | null;
  @Input() fpMax?: string | null;
  @Input() fpAltFormat = 'd M Y';

  private fp: FlatpickrInstance | null = null;
  /** Kadaisiya-a component-ku anuppuna value (duplicate event thadukka) */
  private lastEmitted = '';

  constructor(private el: ElementRef<HTMLInputElement>, private zone: NgZone) { }

  ngAfterViewInit(): void {
    const input = this.el.nativeElement;
    try { input.type = 'text'; } catch { }
    // ngModel value set aaga oru tick wait
    setTimeout(() => {
      this.lastEmitted = String(this.fpValue || input.value || '');
      // Angular zone-ku veliya create: flatpickr-oda document mousedown listener ovvoru click-kkum
      // change detection odavidum -> list re-render aagi click miss aagudhu (Reports hub items open aagala)
      this.zone.runOutsideAngular(() => {
      this.fp = flatpickr(input, {
        dateFormat: 'Y-m-d',
        altInput: true,
        altFormat: this.fpAltFormat,
        altInputClass: `${input.className} fp-alt-input`,
        allowInput: false,
        disableMobile: true,
        minDate: this.fpMin || undefined,
        maxDate: this.fpMax || undefined,
        defaultDate: (this.fpValue || input.value) || undefined,
        onChange: (_sel: Date[], str: string) => {
          // NOTE: flatpickr already input.value-a set pannidum; adhanaala adha compare panna kudaadhu
          // (munnadi indha check-aala ngModel update aagala -> From maathinaa filter aagala)
          if (str === this.lastEmitted) return;
          this.lastEmitted = str;
          this.zone.run(() => {
            input.value = str;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          });
        }
      }) as FlatpickrInstance;
      });
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.fp) return;
    if (changes['fpMin']) this.fp.set('minDate', this.fpMin || undefined as any);
    if (changes['fpMax']) this.fp.set('maxDate', this.fpMax || undefined as any);
    if (changes['fpValue']) {
      const cur = this.fp.selectedDates.length ? this.fp.formatDate(this.fp.selectedDates[0], 'Y-m-d') : '';
      if ((this.fpValue || '') !== cur) this.fp.setDate(this.fpValue || '', false);
      this.lastEmitted = String(this.fpValue || '');
    }
  }

  ngOnDestroy(): void {
    try { this.fp?.destroy(); } catch { }
    this.fp = null;
  }
}
