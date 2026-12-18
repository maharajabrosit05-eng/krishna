export interface PosQuickSettingOption {
  label: string;
  value: string;
}

export interface PosScreenSettingItem {
  settingKey: string;
  settingValue: string;
  dataType: 'BOOLEAN' | 'NUMBER' | 'STRING' | 'JSON';
  category: 'FAST_ENTRY' | 'NAVIGATION' | 'TABLE_COLUMNS' | 'HEADER';
  displayLabel: string;
  description?: string;
  options?: PosQuickSettingOption[];
  sortOrder?: number;
  minSaaSTier?: 'FREE' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  allowedRoles?: string;
  isTierAccessible?: boolean;
  canModify?: boolean;
}

export const EXACT_CLASSIC_POS_SETTINGS: PosScreenSettingItem[] = [
  // ── SCENARIO 1: TOP FAST ENTRY ROW FIELD VISIBILITY ──
  {
    settingKey: 'CLASSIC_SHOW_ENTRY_SPECIAL_NOTE',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'FAST_ENTRY',
    displayLabel: 'Show special note box',
    description: 'Display special note input box in top fast entry row',
    sortOrder: 1
  },
  {
    settingKey: 'CLASSIC_SHOW_ENTRY_PRICE',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'FAST_ENTRY',
    displayLabel: 'Show price box',
    description: 'Display price input box in top fast entry row',
    sortOrder: 2
  },
  {
    settingKey: 'CLASSIC_SHOW_ENTRY_DISCOUNT',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'FAST_ENTRY',
    displayLabel: 'Show discount box',
    description: 'Display discount input box in top fast entry row',
    sortOrder: 3
  },

  // ── SCENARIO 2: DEFAULT INITIAL FOCUS ON OPENING CLASSIC POS ──
  {
    settingKey: 'CLASSIC_DEFAULT_FOCUS_FIELD',
    settingValue: 'BARCODE',
    dataType: 'STRING',
    category: 'NAVIGATION',
    displayLabel: 'Initial cursor focus',
    description: 'Field to auto-focus when classic view opens',
    options: [
      { label: 'Barcode / shortcode', value: 'BARCODE' },
      { label: 'Item / product name', value: 'PRODUCT_NAME' }
    ],
    sortOrder: 4
  },
  {
    settingKey: 'CLASSIC_FOCUS_BARCODE_KEY',
    settingValue: 'F10',
    dataType: 'STRING',
    category: 'NAVIGATION',
    displayLabel: 'Shortcut key to focus barcode',
    description: 'Press this key anywhere in classic view to jump straight to the Barcode / Shortcode box',
    options: [
      { label: 'Tab (when no field is selected)', value: 'TAB' },
      { label: 'Caps Lock', value: 'CAPSLOCK' },
      { label: 'F10', value: 'F10' },
      { label: 'F11', value: 'F11' },
      { label: 'F12', value: 'F12' },
      { label: 'Insert', value: 'INSERT' },
      { label: 'Home', value: 'HOME' },
      { label: 'Alt + B', value: 'ALT+B' },
      { label: 'Ctrl + B', value: 'CTRL+B' },
      { label: 'Off (no shortcut)', value: 'NONE' }
    ],
    sortOrder: 4.5
  },

  // ── SCENARIO 3: ENTER KEY SEQUENTIAL FOCUS JUMP NAVIGATION ──
  {
    settingKey: 'CLASSIC_ENTER_FOCUS_SPECIAL_NOTE',
    settingValue: 'false',
    dataType: 'BOOLEAN',
    category: 'NAVIGATION',
    displayLabel: 'Focus to special note on enter',
    description: 'Move cursor to special note when pressing enter in search field',
    sortOrder: 5
  },
  {
    settingKey: 'CLASSIC_ENTER_FOCUS_QTY',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'NAVIGATION',
    displayLabel: 'Focus to qty on enter',
    description: 'Move cursor directly to quantity box when pressing enter',
    sortOrder: 6
  },
  {
    settingKey: 'CLASSIC_ENTER_FOCUS_PRICE',
    settingValue: 'false',
    dataType: 'BOOLEAN',
    category: 'NAVIGATION',
    displayLabel: 'Focus to price on enter',
    description: 'Move cursor to price box when pressing enter in previous field',
    sortOrder: 7
  },
  {
    settingKey: 'CLASSIC_ENTER_FOCUS_DISCOUNT',
    settingValue: 'false',
    dataType: 'BOOLEAN',
    category: 'NAVIGATION',
    displayLabel: 'Focus to discount on enter',
    description: 'Move cursor to discount box when pressing enter in previous field',
    sortOrder: 8
  },

  // ── SCENARIO 4: CLASSIC CART GRID TABLE COLUMNS VISIBILITY ──
  {
    settingKey: 'CLASSIC_SHOW_COL_SPECIAL_NOTE',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'TABLE_COLUMNS',
    displayLabel: 'Show special note column',
    description: 'Display special note column in item table',
    sortOrder: 9
  },
  {
    settingKey: 'CLASSIC_SHOW_COL_GST',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'TABLE_COLUMNS',
    displayLabel: 'Show % gst column',
    description: 'Display gst percentage column in item table',
    sortOrder: 10
  },
  {
    settingKey: 'CLASSIC_SHOW_COL_DISCOUNT',
    settingValue: 'true',
    dataType: 'BOOLEAN',
    category: 'TABLE_COLUMNS',
    displayLabel: 'Show discount column',
    description: 'Display discount column in item table',
    sortOrder: 11
  },
  {
    settingKey: 'CLASSIC_ALLOW_RATE_CHANGE',
    settingValue: 'false',
    dataType: 'BOOLEAN',
    category: 'TABLE_COLUMNS',
    displayLabel: 'Allow rate change in bill',
    description: 'Edit the price of any item in the bill table. Applies to this bill only; product master price is not changed',
    sortOrder: 12
  }
];

export const CLASSIC_POS_DEFAULT_SETTINGS: PosScreenSettingItem[] = EXACT_CLASSIC_POS_SETTINGS;

export const MODERN_POS_DEFAULT_SETTINGS: PosScreenSettingItem[] = EXACT_CLASSIC_POS_SETTINGS;

