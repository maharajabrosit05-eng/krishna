export class NotificationSettingsModel {
  // H1 - In-App Alerts
  Kot_Delay_Alert_Minutes: number = 10;
  Sound_On_New_Order: boolean = true;
  Sound_On_New_Order_Volume: number = 80; // 0 to 100
  Sound_On_Payment_Received: boolean = true;
  Low_Stock_Alert: boolean = true;
  Table_Pending_Alert_Minutes: number = 15;
  KDS_Sound_Alert_New_Order: boolean = true;
  POS_Sound_Alert: boolean = true;
  Sound_On_Payment_Voice: boolean = false;
}
