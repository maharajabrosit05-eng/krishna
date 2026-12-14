// ── pos/services/billing-operations.service.ts ───────────────────────────────
// TODO (Phase: POS Refactoring — God Component Split)
//
// This service will contain all billing and payment processing logic
// that is currently inside pos.component.ts.
//
// METHODS TO EXTRACT FROM pos.component.ts:
//
//   saveBillForPayment()           — Saves the bill, triggers payment flow
//   processPaymentCompletion()     — Handles post-payment: receipt, KDS, new order
//   payBillCash()                  — Cash payment processing
//   payBillCard()                  — Card payment processing
//   payBillSplit()                 — Split payment (cash + card + GPay etc.)
//   payBillUPI()                   — Opens QR modal, starts UPI polling
//   openCashModal() / closeCashModal()
//   openSplitPaymentModal() / closeSplitPaymentModal()
//
// EXTRACTION STRATEGY:
//   1. Create service with identical method signatures
//   2. Move logic — NO changes to API payload or response handling
//   3. QR payment polling (paymentQrService) dependency stays
//   4. Receipt printing trigger stays linked to printKitchenKOTReceipts()
//   5. Test: Cash payment, Card payment, UPI QR flow, Split payment — each mode fully
//
// IMPORTANT:
//   - processPaymentCompletion() triggers newOrder() — state reset must happen AFTER
//     all async callbacks complete (see AGENTS.md Rule 4.1 — Async State Caching)
//   - Payment mode affects receipt template output — test receipt after each mode
//   - UPI polling (2-second interval) must be properly cleaned up on component destroy
//
// @Injectable({ providedIn: 'root' })
// export class BillingOperationsService { ... }

export {};
