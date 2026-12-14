export interface ThermalPrinterConfig {
  Config_Id?: number;
  Branch_Code: string;
  Printer_Target: 'RECEIPT' | 'KOT' | 'TOKEN' | 'BARCODE' | string;
  Printer_Name: string;
  Connection_Type: 'USB_DRIVER' | 'ETHERNET' | 'BLUETOOTH' | string;
  Printer_Address?: string;

  // Paper Dimensions
  Paper_Width: '58mm' | '80mm' | '112mm' | string;
  Custom_Chars: number; // 32, 48, 64
  Dot_Width: number; // 384, 576, 832

  // Dual-Core Engine Mechanics
  Print_Engine_Mode: 'DUAL_AUTO' | 'NATIVE_ESCPOS' | 'RASTER_1BIT' | string;
  Inking_Threshold: number; // 176 (Deep Pitch Black)
  Stroke_Em: number; // 0.035 (Font stem reinforcement)
  Render_Scale: number; // 2 (2x Supersampling)

  // Hardware Auto-Cutter Protocol
  Feed_Lines_Before_Cut: number;
  Cut_Command_Type: 'GS_V_66_0' | 'GS_V_1' | 'GS_V_0' | 'NONE' | string;
  Enable_Bypass_Direct: boolean;

  Is_Default?: boolean;
  Is_Enabled?: boolean;
  Is_Active?: string;
}

export const DEFAULT_RECEIPT_CONFIG: ThermalPrinterConfig = {
  Branch_Code: 'DEFAULT',
  Printer_Target: 'RECEIPT',
  Printer_Name: 'RP80 Printer',
  Connection_Type: 'USB_DRIVER',
  Paper_Width: '80mm',
  Custom_Chars: 48,
  Dot_Width: 576,
  Print_Engine_Mode: 'DUAL_AUTO',
  Inking_Threshold: 176,
  Stroke_Em: 0.035,
  Render_Scale: 2,
  Feed_Lines_Before_Cut: 2,
  Cut_Command_Type: 'GS_V_66_0',
  Enable_Bypass_Direct: true,
  Is_Default: true,
  Is_Enabled: true,
  Is_Active: 'A'
};

export const DEFAULT_TOKEN_CONFIG: ThermalPrinterConfig = {
  ...DEFAULT_RECEIPT_CONFIG,
  Printer_Target: 'TOKEN',
  Paper_Width: '58mm',
  Custom_Chars: 32,
  Dot_Width: 384
};
