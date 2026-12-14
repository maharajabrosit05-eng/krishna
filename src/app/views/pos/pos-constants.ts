


// BRANCH


/* Fallback branch code used when selectedBranchCode is not yet loaded. */
export const DEFAULT_BRANCH_CODE = 'B00014';


// ORDER TYPES  (UI display labels)


export const ORDER_TYPE_DINE_IN   = 'Dine In'   as const;
export const ORDER_TYPE_TAKE_AWAY = 'Take Away' as const;
export const ORDER_TYPE_DELIVERY  = 'Delivery'  as const;

/* All valid POS order types — used for type-checking and dropdowns. */
export const ORDER_TYPES = [ORDER_TYPE_DINE_IN, ORDER_TYPE_TAKE_AWAY, ORDER_TYPE_DELIVERY] as const;
export type OrderType = typeof ORDER_TYPES[number];


// KOT / ORDER STATUS STRINGS  (as returned by the API)


/* KOT is active and not yet billed. */
export const KOT_STATUS_ACTIVE    = 'A';
/* KOT has been marked as completed/billed (Is_Active flag). */
export const KOT_STATUS_DONE      = 'D';

/* Order status values used in filterPlacedOrdersByTab() and rebuildOccupiedTables(). */
export const ORDER_STATUS = {
  ORDERED:    'ORDERED',
  CHECKOUT:   'CHECKOUT',
  BILLED:     'BILLED',
  COMPLETED:  'COMPLETED',
  CANCELLED:  'CANCELLED',
  CANCEL:     'CANCEL',   // legacy alias returned by some API versions
} as const;


// TAX / PRICING


/* Default GST rate (%) applied when item.Gst_Name cannot be parsed. */
export const DEFAULT_GST_RATE_PERCENT = 5;

/* Service charge rate applied in thermal receipt printing (10%). */
export const SERVICE_CHARGE_RATE = 0.10;

/* Round grand total to nearest multiple of this value . */
export const ROUND_TO_NEAREST_RUPEES = 50;


// TOAST DURATIONS (milliseconds)


/* Standard success/info toast — visible long enough to read. */
export const TOAST_DURATION_DEFAULT  = 1500;
/* Error/warning toast — slightly longer so user can react. */
export const TOAST_DURATION_WARNING  = 2000;
/* Very brief toast (e.g. "Bill sent to printer" — just a blink). */
export const TOAST_DURATION_BRIEF    =  500;
/* Instant disappear toast (default used in showToast signature). */
export const TOAST_DURATION_INSTANT  =  700;


// PANEL ANIMATION


/* Side panel slide-out animation duration (ms). Must match CSS transition. */
export const PANEL_CLOSE_ANIMATION_MS = 220;


// CART / KOT


/* Prefix for client-generated KOT numbers (backend may override). */
export const KOT_NO_PREFIX = 'KOT-';

/* Prefix for client-generated held order IDs. */
export const HOLD_ID_PREFIX = 'HOLD_';

/* Created_By / Updated_By field sent to all API calls until auth is wired. */
export const API_CREATED_BY = 'admin';

/* Default kitchen code fallback when item.Kitchen_Code is empty. */
export const DEFAULT_KITCHEN_CODE = '';


// PRODUCT GRID


/* Sentinel value used for the "show all categories" filter chip. */
export const CATEGORY_ALL = 'ALL';

/* Sentinel value used for the "show favorite items" filter chip. */
export const CATEGORY_FAVORITE = 'FAVORITE';

/* Floor filter sentinel for "show all floors" in the table panel. */
export const FLOOR_ALL = 'ALL';

