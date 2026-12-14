import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  type: 'success' | 'error';
  message: string;
  closing?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  // ===== STATE SIGNALS SECTION =====
  toasts = signal<Toast[]>([]);
  private nextId = 0;

  // ===== TOAST ACTION METHODS =====
  show(type: 'success' | 'error', message: string) {
    const id = this.nextId++;
    this.toasts.update(current => [...current, { id, type, message }]);
    const duration = type === 'error' ? 4500 : 1500;
    setTimeout(() => this.remove(id), duration);
  }

  success(moduleName: string, actionName: string) {
    // Module name + action name successfully (e.g. "Branch added successfully")
    this.show('success', `${moduleName} ${actionName} successfully`);
  }

  error(moduleName: string, customMessage?: string) {
    // Standard error formatting
    const msg = customMessage || `Couldn't save ${moduleName} — please try again`;
    this.show('error', msg);
  }

  remove(id: number) {
    // Mark toast as closing to trigger CSS animation
    this.toasts.update(current =>
      current.map(t => t.id === id ? { ...t, closing: true } : t)
    );
    // Remove from array after animation completes
    setTimeout(() => {
      this.toasts.update(current => current.filter(t => t.id !== id));
    }, 200);
  }
}
