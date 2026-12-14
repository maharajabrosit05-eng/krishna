import { Directive, ElementRef, HostListener, Input, AfterViewInit, Optional, inject } from '@angular/core';
import { NgForm, FormGroupDirective } from '@angular/forms';

@Directive({
  selector: '[appFormKeyboardUx]',
  standalone: true
})
export class FormKeyboardUxDirective implements AfterViewInit {
  @Input() appAutoFocusFirst: boolean = true;

  private el: ElementRef<HTMLElement> = inject(ElementRef);
  private ngForm = inject(NgForm, { optional: true });
  private formGroupDirective = inject(FormGroupDirective, { optional: true });

  constructor() { }

  ngAfterViewInit() {
    if (this.appAutoFocusFirst) {
      this.focusFirstInput();
    }

    // Intercept form reset to refocus the first input field automatically
    if (this.ngForm) {
      const originalReset = this.ngForm.resetForm;
      this.ngForm.resetForm = (value?: any) => {
        originalReset.call(this.ngForm, value);
        this.focusFirstInput();
      };
    }
    if (this.formGroupDirective) {
      const originalReset = this.formGroupDirective.resetForm;
      this.formGroupDirective.resetForm = (value?: any) => {
        originalReset.call(this.formGroupDirective, value);
        this.focusFirstInput();
      };
    }
  }

  private getFocusableElements(): HTMLElement[] {
    const selector = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]), div.custom-select-trigger';
    const elements = Array.from(this.el.nativeElement.querySelectorAll<HTMLElement>(selector));

    return elements.filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).display !== 'none';
    });
  }

  private focusFirstInput() {
    if (window.innerWidth >= 576) {
      setTimeout(() => {
        const elements = this.getFocusableElements();
        if (elements.length > 0) {
          elements[0].focus();
        }
      }, 300);
    }
  }

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      const target = event.target as HTMLElement;

      // Handle custom select search inputs in Expense Entry
      if (target.id === 'branchSearch' || target.id === 'categorySearch') {
        setTimeout(() => {
          if (target.id === 'branchSearch') {
            const triggers = Array.from(this.el.nativeElement.querySelectorAll<HTMLElement>('.custom-select-trigger'));
            if (triggers.length > 1) {
              triggers[1].focus();
            }
          } else if (target.id === 'categorySearch') {
            const amountInput = this.el.nativeElement.querySelector('#amount') as HTMLElement;
            if (amountInput) {
              amountInput.focus();
            }
          }
        }, 100);
        return;
      }

      const elements = this.getFocusableElements();
      const currentIndex = elements.indexOf(target);
      if (currentIndex === -1) {
        return;
      }

      // Let textareas support standard newlines on Enter
      if (target.tagName.toLowerCase() === 'textarea') {
        return;
      }

      event.preventDefault();

      if (target.classList.contains('custom-select-trigger')) {
        target.click();
        return;
      }

      if (currentIndex < elements.length - 1) {
        elements[currentIndex + 1].focus();
      } else {
        // Last element: submit the closest form
        const form = target.closest('form');
        if (form) {
          if (typeof form.requestSubmit === 'function') {
            form.requestSubmit();
          } else {
            const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement;
            if (submitBtn) {
              submitBtn.click();
            } else {
              form.dispatchEvent(new Event('submit'));
            }
          }
        }
      }
    }
  }
}
