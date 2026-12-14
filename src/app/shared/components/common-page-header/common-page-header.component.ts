import { Component, Input, HostListener } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';

@Component({
  selector: 'app-common-page-header',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './common-page-header.component.html',
  styleUrl: './common-page-header.component.scss'
})
export class CommonPageHeaderComponent {
  @Input() title: string = '';

  constructor(private location: Location, private router: Router) {}

  goBack(): void {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigate(['/masters']);
    }
  }

  @HostListener('document:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent) {
    const activeEl = document.activeElement;
    if (activeEl) {
      const tagName = activeEl.tagName.toUpperCase();
      const isInput = tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
      const isEditable = activeEl.hasAttribute('contenteditable') || activeEl.getAttribute('contenteditable') === 'true';
      if (isInput || isEditable) {
        return;
      }
    }

    const isModalOpen = !!document.querySelector('.modal.show') || !!document.querySelector('.modal-backdrop');
    if (isModalOpen) {
      return;
    }

    const key = event.key.toLowerCase();
    if (key === 'a') {
      event.preventDefault();
      const addButton = document.querySelector('app-common-page-header button.btn-primary') as HTMLButtonElement;
      if (addButton) {
        addButton.click();
      }
    } else if (key === 'b') {
      event.preventDefault();
      this.goBack();
    }
  }
}
