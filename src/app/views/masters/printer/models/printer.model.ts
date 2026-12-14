export interface PrinterRow {
  sno?: number;
  Printer_Code?: string;
  Printer_Name?: string;
  Branch_Code?: string;
  Branch_Name?: string;
  Printer_Interface?: string; // 'Ethernet', 'Printer Driver', 'Bluetooth'
  IP_Address?: string;
  Port_Number?: number;
  Bluetooth_Name?: string;
  Bluetooth_Address?: string;
  Paper_Size?: string; // '80MM', '58MM'
  Is_Active?: string; // 'A', 'D'
  Created_By?: string;
  Created_On?: string;
  Updated_By?: string;
  Updated_On?: string;
}
