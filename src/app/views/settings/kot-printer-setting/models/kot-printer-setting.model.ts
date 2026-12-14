export class KOTPrinterModel {
  Branch_Code: string = '';
  Kitchen_Code: string = '';
  Kitchen_Name: string = '';
  Printer_Width: string = '576';
  Printer_Interface: string = 'Ethernet';
  Interface_Detail: string = '';
  Start_Feed_Length: string = '0';
  End_Feed_Length: string = '0';
  Start_Command: string = 'None';
  End_Command: string = 'None';
  Print_As_Image: string = '1';
  Image_Print_Command: string = 'None';
  Cash_Drawer_Command: string = 'None';

  // UI helper fields
  Printer_Name: string = '';
  IP_Address: string = '';
  Port_Number: string = '9100';
  Bluetooth_Name: string = '';
  Bluetooth_Add: string = '';
  No_Of_Print: number = 1;
  Test_Print_Text: string = '';
}
