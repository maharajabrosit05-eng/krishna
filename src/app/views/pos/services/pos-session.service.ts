import { Injectable } from '@angular/core';

export interface PosSessionState {
  cart: any[];
  orderType: 'Dine In' | 'Take Away' | 'Delivery';
  selectedTableCode: string;
  selectedTableName: string;
  selectedCustomerCode: string;
  selectedCustomerName: string;
  customerSearch: string;
  selectedWaiterCode: string;
  selectedWaiterName: string;
  isCheckoutMode: boolean;
  showInCartPaymentPanel: boolean;
  payCash: number;
  payCard: number;
  payUpi: number;
  payCredit: number;
  paymentBalanceAmount: number;
  currentKotId: any;
  discountAmount: number;
  isTableViewActive: boolean;
  kotGuestCount: number | null;
  reorderNextSubKotNo: number | null;
  isPrintReceiptAfterSave: boolean;
  timestamp: number;
}

const POS_SESSION_STORAGE_KEY = 'SMART_POS_ACTIVE_SESSION';

@Injectable({
  providedIn: 'root'
})
export class PosSessionService {
  private inMemorySession: PosSessionState | null = null;

  constructor() {
    this.restoreFromStorage();
  }

  /**
   * Saves active POS state to both memory and sessionStorage.
   */
  public saveSession(state: Partial<PosSessionState>): void {
    if (!state) return;

    const existing = this.getSession() || this.getDefaultSession();
    const updated: PosSessionState = {
      ...existing,
      ...state,
      timestamp: Date.now()
    };

    this.inMemorySession = updated;

    try {
      sessionStorage.setItem(POS_SESSION_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('[PosSessionService] Could not persist session to sessionStorage:', e);
    }
  }

  /**
   * Retrieves the current active POS session if one exists.
   */
  public getSession(): PosSessionState | null {
    if (this.inMemorySession) {
      return this.inMemorySession;
    }
    return this.restoreFromStorage();
  }

  /**
   * Checks if an active order / cart session exists.
   */
  public hasActiveSession(): boolean {
    const session = this.getSession();
    if (!session) return false;
    const hasCart = Array.isArray(session.cart) && session.cart.length > 0;
    const hasKot = !!session.currentKotId;
    const hasPayPanel = !!session.showInCartPaymentPanel;
    const hasTable = !!session.selectedTableCode;
    return hasCart || hasKot || hasPayPanel || hasTable;
  }

  /**
   * Clears the active session (invoked only on explicit newOrder / transaction completion).
   */
  public clearSession(): void {
    this.inMemorySession = null;
    try {
      sessionStorage.removeItem(POS_SESSION_STORAGE_KEY);
    } catch (e) {
      console.warn('[PosSessionService] Error removing session from sessionStorage:', e);
    }
  }

  private restoreFromStorage(): PosSessionState | null {
    try {
      const data = sessionStorage.getItem(POS_SESSION_STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          this.inMemorySession = parsed;
          return parsed;
        }
      }
    } catch (e) {
      console.warn('[PosSessionService] Error parsing session from sessionStorage:', e);
    }
    return null;
  }

  private getDefaultSession(): PosSessionState {
    return {
      cart: [],
      orderType: 'Dine In',
      selectedTableCode: '',
      selectedTableName: '',
      selectedCustomerCode: '',
      selectedCustomerName: '',
      customerSearch: '',
      selectedWaiterCode: '',
      selectedWaiterName: '',
      isCheckoutMode: false,
      showInCartPaymentPanel: false,
      payCash: 0,
      payCard: 0,
      payUpi: 0,
      payCredit: 0,
      paymentBalanceAmount: 0,
      currentKotId: null,
      discountAmount: 0,
      isTableViewActive: false,
      kotGuestCount: null,
      reorderNextSubKotNo: null,
      isPrintReceiptAfterSave: true,
      timestamp: Date.now()
    };
  }
}
