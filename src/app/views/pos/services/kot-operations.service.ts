// ── pos/services/kot-operations.service.ts ───────────────────────────────────
// TODO (Phase: POS Refactoring — God Component Split)
//
// This service will contain all KOT (Kitchen Order Ticket) business logic
// that is currently inside pos.component.ts.
//
// METHODS TO EXTRACT FROM pos.component.ts:
//
//   saveKOT()                     — line ~1233   → kotOperationsService.saveKOT()
//   saveKOTForKotPrintFlow()      — line ~1615   → kotOperationsService.saveKOTForFlow()
//   reorderKOTItems()             — line ~1561   → kotOperationsService.reorderItems()
//   buildKotPayload()             — (new helper) → kotOperationsService.buildPayload()
//   checkoutKOT()                 — line ~1697   → kotOperationsService.checkout()
//   completeKOT()                 — line ~1720   → kotOperationsService.complete()
//   cancelKOT()                   — line ~1741   → kotOperationsService.cancel()
//   reopenKOT()                   — line ~1968   → kotOperationsService.reopen()
//   loadKOTList()                 — line ~1806   → kotOperationsService.loadList()
//   reloadKotList()               — (existing)   → kotOperationsService.reload()
//   filterPlacedOrdersByTab()     — line ~1858   → kotOperationsService.filterByTab()
//   rebuildOccupiedTables()       — line ~1829   → kotOperationsService.rebuildTables()
//   updateKOTItemStatus()         — line ~1777   → kotOperationsService.updateItemStatus()
//   loadKOTItemsToCart()          — line ~2001   → kotOperationsService.loadItemsToCart()
//
// EXTRACTION STRATEGY:
//   1. Create this service with the same method signatures
//   2. Move method body with identical logic — NO changes to API calls or payloads
//   3. Pass `this` component state as parameters where needed
//   4. Alternatively: use a PosStateService to share state
//   5. After extraction: update pos.component.ts to delegate calls here
//   6. Run full POS testing before committing
//
// IMPORTANT:
//   - KOT payload structure MUST NOT CHANGE — backend API depends on it
//   - Do NOT modify saveKOT() or reorderKOTItems() logic during extraction
//   - Test: KOT save, KOT reorder, kitchen print trigger, KOT list refresh after every change
//
// @Injectable({ providedIn: 'root' })
// export class KotOperationsService { ... }

export {};
