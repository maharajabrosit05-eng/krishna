export class ReportsSettingsModel {
  // G1 - Day-End Reports
  Auto_Generate_EOD_Report: boolean = true;
  Send_Email_Report_To: string = '';
  Include_Sales: boolean = true;
  Include_Tax: boolean = true;
  Include_Discount: boolean = true;
  Include_Cancellations: boolean = true;
  Include_Staff_Wise: boolean = true;
  Compare_With_Previous_Day: boolean = true;
  Auto_Print_EOD_Summary: boolean = false;

  // G2 - Sales Dashboard
  Default_Date_Range: 'TODAY' | 'WEEK' | 'MONTH' = 'TODAY';
  Show_Graphs: boolean = true;
  KPI_Show_Revenue: boolean = true;
  KPI_Show_Orders: boolean = true;
  KPI_Show_Avg_Order_Value: boolean = true;
  KPI_Show_Top_Items: boolean = true;
  Dashboard_Refresh_Interval: 'MANUAL' | '5MIN' | '15MIN' = '5MIN';
}
