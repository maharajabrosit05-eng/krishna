

import { Injectable } from '@angular/core';

export interface SweetAlertConfig {
  /* Modal heading text */
  title: string;
  /* Modal body text (supports simple HTML strings) */
  text: string;
  /* Icon type — controls the color ring and icon shown in the modal header */
  icon?: 'warning' | 'question' | 'danger' | 'info';
  /* Label for the primary/confirm button */
  confirmText?: string;
  /* Label for the secondary/cancel button. Pass '' to hide the button. */
  cancelText?: string;
  /* Called when user clicks the confirm button */
  onConfirm: () => void;
  /* Called when user clicks the secondary/cancel action button */
  onCancel?: () => void;
  /* Called only when user closes via X button or backdrop click */
  onDismiss?: () => void;
}

@Injectable({ providedIn: 'root' })
export class SweetAlertService {

  // ── Public state (read by component getters → bound in template) ───────────
  showAlert = false;
  title = '';
  text = '';
  icon: 'warning' | 'question' | 'danger' | 'info' = 'question';
  confirmText = 'Yes, Proceed';
  cancelText = 'Cancel';

  // ── Private callback storage ───────────────────────────────────────────────
  private confirmCallback?: () => void;
  cancelCallback?: () => void;
  private dismissCallback?: () => void;

  /*
   * Opens the SweetAlert modal with the given config.
   * @param config  SweetAlertConfig object
   * @param onStateChange  Optional callback — called after state is set so the
   *                       host component can trigger change detection.
   */
  open(config: SweetAlertConfig, onStateChange?: () => void): void {
    this.title       = config.title;
    this.text        = config.text;
    this.icon        = config.icon || 'question';
    this.confirmText = config.confirmText || 'Yes, Proceed';
    this.cancelText  = config.cancelText !== undefined ? config.cancelText : 'Cancel';
    this.confirmCallback  = config.onConfirm;
    this.cancelCallback   = config.onCancel;
    this.dismissCallback  = config.onDismiss;
    this.showAlert = true;
    if (onStateChange) onStateChange();
  }

  /*
   * Handles the confirm button click.
   * Hides the modal, then fires the onConfirm callback.
   * @param onStateChange  Optional callback for change detection after hide.
   */
  confirm(onStateChange?: () => void): void {
    this.showAlert = false;
    if (onStateChange) onStateChange();
    if (this.confirmCallback) {
      this.confirmCallback();
    }
    this.confirmCallback  = undefined;
    this.cancelCallback   = undefined;
    this.dismissCallback  = undefined;
  }

  /*
   * Handles clicking the secondary/cancel action button.
   * Hides the modal, then fires the onCancel callback if provided.
   * @param onStateChange  Optional callback for change detection after hide.
   */
  cancel(onStateChange?: () => void): void {
    this.showAlert = false;
    const cb = this.cancelCallback;
    this.confirmCallback = undefined;
    this.cancelCallback  = undefined;
    this.dismissCallback = undefined;
    if (onStateChange) onStateChange();
    if (cb) cb();
  }

  /*
   * Closes the active SweetAlert dialog via X button or backdrop without running onCancel.
   * @param onStateChange  Optional callback for change detection after hide.
   */
  dismiss(onStateChange?: () => void): void {
    this.showAlert = false;
    const cb = this.dismissCallback;
    this.confirmCallback = undefined;
    this.cancelCallback  = undefined;
    this.dismissCallback = undefined;
    if (onStateChange) onStateChange();
    if (cb) cb();
  }
}
