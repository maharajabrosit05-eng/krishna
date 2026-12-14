export interface RateProductRow {
  Product_Code:          string;
  Barcode?:              string;
  Product_Name:          string;
  Short_Name:            string;
  Category_Name:         string;
  Category_Code:         string;
  UOM_Name:              string;
  Base_Price:            number;
  Master_Takeaway_Price?: number;
  Master_Zomato_Price?:   number;
  Master_Swiggy_Price?:   number;
  All_Price:             number | null;
  DineIn_Price:          number | null;
  Takeaway_Price:        number | null;
  Delivery_Price:        number | null;
  Zomato_Price?:         number | null;
  Swiggy_Price?:         number | null;
  Has_All_Rate:          'Y' | 'N';
  Has_DineIn_Rate:       'Y' | 'N';
  Has_Takeaway_Rate:     'Y' | 'N';
  Has_Delivery_Rate:     'Y' | 'N';
  Has_Zomato_Rate?:      'Y' | 'N';
  Has_Swiggy_Rate?:      'Y' | 'N';
  Updated_By:            string;
  Updated_On:            string | null;

  // UI working fields
  _current_rate:         number;
  _update_delta:         number;
  _new_rate:             number;
  _isDirty:              boolean;
  _isSelected:           boolean;
  _isEditing:            boolean;
}

export const AREA_TYPES = [
  { key: 'DINE_IN',  label: 'Dine In' },
  { key: 'TAKEAWAY', label: 'Takeaway' },
  { key: 'ZOMATO',   label: 'Zomato' },
  { key: 'SWIGGY',   label: 'Swiggy' }
];
