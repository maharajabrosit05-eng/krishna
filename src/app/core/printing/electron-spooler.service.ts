import { Injectable } from '@angular/core';
import { ThermalRasterizer } from './engines/thermal-rasterizer';
import { PAPER_58MM, PAPER_80MM, PAPER_112MM } from './engines/escpos-builder';

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean;
      getPrinters: () => Promise<Array<{ name: string; isDefault: boolean; status: string; port?: string }>>;
      printRaw: (printerName: string, data: any, docName?: string) => Promise<{ success: boolean; message: string }>;
      printHtml?: (printerName: string, html: string, paperWidth?: string, inkingThreshold?: number, feedLines?: number, docName?: string) => Promise<{ success: boolean; message: string }>;
      printNet?: (ip: string, port: number, data: any) => Promise<{ success: boolean; message: string }>;
      kickDrawer: (printerName: string) => Promise<{ success: boolean; message: string }>;
      cutPaper: (printerName: string) => Promise<{ success: boolean; message: string }>;
      minimize: () => void;
      maximize: () => void;
      close: () => void;
    };
  }
}

@Injectable({
  providedIn: 'root'
})
export class ElectronSpoolerService {

  /**
   * Check if running inside Electron Native Desktop Container
   */
  get isElectronApp(): boolean {
    if (typeof window === 'undefined') return false;
    const win = window as any;
    if (win.electronAPI && win.electronAPI.isElectron) return true;
    if (win.electronAPI && typeof win.electronAPI.printRaw === 'function') return true;
    const ua = (navigator?.userAgent || '').toLowerCase();
    return ua.includes('electron');
  }

  /**
   * Get all installed Windows printers directly from Windows Spooler
   */
  async getPrinters(): Promise<Array<{ name: string; isDefault: boolean; status: string; port?: string }>> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.getPrinters === 'function') {
      try {
        return await win.electronAPI.getPrinters();
      } catch (err) {
        console.error('[ElectronSpoolerService] Failed to get Windows printers:', err);
      }
    }
    return [];
  }

  /**
   * Send Raw ESC/POS bytes directly to Windows Print Spooler (BillMan style)
   * Zero print dialog, instant execution, zero agent required.
   */
  async printRaw(printerName: string, data: any, docName: string = 'SmartPOS Receipt'): Promise<{ success: boolean; message: string }> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.printRaw === 'function') {
      try {
        return await win.electronAPI.printRaw(printerName, data, docName);
      } catch (err: any) {
        console.error('[ElectronSpoolerService] Print raw failed:', err);
        return { success: false, message: err?.message || 'Print failed' };
      }
    }
    return { success: false, message: 'Not running inside Electron desktop container' };
  }

  /**
   * High-Speed Direct HTML Raster Print via Electron Offscreen Chromium Engine (Billman 100% Architecture)
   * Converts HTML to 1-Bit ESC/POS Monochrome raster in < 50ms and writes directly to Winspool.
   * Zero html2canvas, zero browser thread freezing!
   */
  async printHtml(
    printerName: string,
    html: string,
    paperWidth: string = '80mm',
    inkingThreshold: number = 176,
    feedLines: number = 2,
    docName: string = 'SmartPOS Receipt'
  ): Promise<{ success: boolean; message: string }> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.printHtml === 'function') {
      try {
        const res = await win.electronAPI.printHtml(printerName, html, paperWidth, inkingThreshold, feedLines, docName);
        if (res && res.success) return res;
        console.warn('[ElectronSpoolerService] High-speed printHtml returned non-success, attempting seamless raster fallback:', res?.message);
      } catch (err: any) {
        console.warn('[ElectronSpoolerService] printHtml IPC error (e.g. handler not yet loaded in main process), falling back to ThermalRasterizer + printRaw:', err?.message || err);
      }
    }

    // Seamless Fallback: Rasterize HTML via ThermalRasterizer and print directly via WinSpooler raw bytes (which is 100% active)
    try {
      console.log(`[ElectronSpoolerService] ⚡ Executing seamless renderer raster fallback for "${printerName}"...`);
      const is58 = paperWidth && String(paperWidth).includes('58');
      const is112 = paperWidth && String(paperWidth).includes('112');
      const paper = is58 ? PAPER_58MM : (is112 ? PAPER_112MM : PAPER_80MM);
      const escposBytes = await ThermalRasterizer.rasterizeHtml(html, paper, inkingThreshold, feedLines);
      return await this.printRaw(printerName, escposBytes, docName);
    } catch (fallbackErr: any) {
      console.error('[ElectronSpoolerService] Fallback raster print failed:', fallbackErr);
      return { success: false, message: fallbackErr?.message || 'Print failed' };
    }
  }

  /**
   * Send Raw ESC/POS bytes directly to Network TCP Socket (Ethernet KOT printer port 9100)
   */
  async printNet(ip: string, port: number = 9100, data: any): Promise<{ success: boolean; message: string }> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.printNet === 'function') {
      try {
        return await win.electronAPI.printNet(ip, port, data);
      } catch (err: any) {
        console.error('[ElectronSpoolerService] Network print failed:', err);
        return { success: false, message: err?.message || 'Network print failed' };
      }
    }
    return { success: false, message: 'Not running inside Electron or network print not supported' };
  }

  /**
   * Direct Cash Drawer Kick Pulse
   */
  async kickDrawer(printerName: string): Promise<{ success: boolean; message: string }> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.kickDrawer === 'function') {
      try {
        return await win.electronAPI.kickDrawer(printerName);
      } catch (err: any) {
        return { success: false, message: err?.message || 'Kick drawer failed' };
      }
    }
    return { success: false, message: 'Not running inside Electron' };
  }

  /**
   * Direct Paper Cut Command
   */
  async cutPaper(printerName: string): Promise<{ success: boolean; message: string }> {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && win.electronAPI && typeof win.electronAPI.cutPaper === 'function') {
      try {
        return await win.electronAPI.cutPaper(printerName);
      } catch (err: any) {
        return { success: false, message: err?.message || 'Cut paper failed' };
      }
    }
    return { success: false, message: 'Not running inside Electron' };
  }
}

