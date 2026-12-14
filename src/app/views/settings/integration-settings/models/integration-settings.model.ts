export class IntegrationSettingsModel {
  // E1 - Online Orders (Zomato / Swiggy)
  Zomato_API_Key: string = '';
  Swiggy_Restaurant_ID: string = '';
  Auto_Accept_Online_Orders: boolean = false;
  Auto_Print_KOT_Online_Orders: boolean = false;
  Default_Prep_Time_Minutes: number = 30;
  Menu_Sync_Mode: 'MANUAL' | 'AUTO' = 'MANUAL';

  // E2 - WhatsApp Receipt
  Enable_Whatsapp_Receipt: boolean = false;
  Whatsapp_Business_API_Key: string = '';
  Whatsapp_Message_Template: string = 'Dear {name}, thank you for dining with us! Your bill amount is ₹{amount}. Check out your receipt here: {receipt_url}';
  Send_Whatsapp_Auto_After_Payment: boolean = false;

  // E3 - Customer Loyalty
  Enable_Loyalty_Points: boolean = false;
  Points_Per_100_Spent: number = 5;
  Redemption_Points_Per_Rupee: number = 10; // e.g. 10 points = 1 Rupee
  Min_Points_To_Redeem: number = 100;
  Birthday_Offer_Type: 'FREE_ITEM' | 'PERCENT_OFF' | 'NONE' = 'NONE';
  Birthday_Offer_Value: number = 0;
}
