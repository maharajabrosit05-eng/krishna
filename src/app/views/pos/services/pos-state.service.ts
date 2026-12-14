// ── pos/services/pos-state.service.ts ────────────────────────────────────────
// TODO (Phase: POS Refactoring — God Component Split)
//
// This service will act as a shared state store for the POS component.
// It allows multiple extracted services (KotOperationsService, BillingService, etc.)
// to share component state without passing everything as parameters.
//
// CURRENT PROBLEM:
//   pos.component.ts has 200+ instance variables (cart, selectedTableCode,
//   currentKotId, rawKotRecords, etc.). When extracting methods to services,
//   those methods need access to this state — which requires either:
//     a) Passing all state as method parameters (messy, fragile)
//     b) A shared state service (clean, Angular best practice)
//
// PLANNED STATE TO MANAGE:
//
//   // Cart State
//   cart: CartItem[] = [];
//   currentKotId: number | null = null;
//   orderType: 'Dine In' | 'Take Away' | 'Delivery' = 'Dine In';
//
//   // Table/Customer State
//   selectedTableCode: string = '';
//   selectedTableName: string = '';
//   selectedCustomerCode: string = '';
//   selectedCustomerName: string = '';
//
//   // KOT List State
//   rawKotRecords: any[] = [];
//   placedOrders: PlacedOrder[] = [];
//   occupiedTableCodes: Set<string> = new Set();
//
//   // Branch State
//   selectedBranchCode: string = '';
//
// IMPLEMENTATION APPROACH:
//   Use Angular Signals for reactive state:
//   - cart = signal<CartItem[]>([]);
//   - currentKotId = signal<number | null>(null);
//   - etc.
//
// EXTRACTION SEQUENCE:
//   1. Create PosStateService with all state signals
//   2. Update pos.component.ts to delegate to PosStateService
//   3. Each extracted service (KotOperationsService etc.) injects PosStateService
//   4. Test the ENTIRE POS flow after each migration step
//
// @Injectable({ providedIn: 'root' })
// export class PosStateService { ... }

export {};
