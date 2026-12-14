/**
 * Electron Preload Bridge
 * Safely exposes Windows Spooler and desktop hardware APIs to Angular frontend.
 */
const { contextBridge, ipcRenderer } = require('electron');

try {
  contextBridge.exposeInMainWorld('electronAPI', {
    isElectron: true,

    // Get list of all installed Windows printers
    getPrinters: () => ipcRenderer.invoke('get-printers'),

    // Direct Win32 Spooler raw printing (BillMan style)
    printRaw: (printerName, data, docName) => ipcRenderer.invoke('print-raw', { printerName, data, docName }),

    // High-Speed Offscreen Raster Direct Print (BillMan 100% Ditto Architecture)
    printHtml: (printerName, html, paperWidth, inkingThreshold, feedLines, docName) =>
      ipcRenderer.invoke('print-html', { printerName, html, paperWidth, inkingThreshold, feedLines, docName }),

    // Direct Network TCP/IP printing for Ethernet KOTs (port 9100)
    printNet: (ip, port, data) => ipcRenderer.invoke('print-net', { ip, port, data }),

    // Cash Drawer kick pulse
    kickDrawer: (printerName) => ipcRenderer.invoke('kick-drawer', { printerName }),

    // Autocut paper
    cutPaper: (printerName) => ipcRenderer.invoke('cut-paper', { printerName }),

    // Window controls
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close')
  });
  console.log('[Electron Preload] electronAPI exposed successfully');
} catch (err) {
  console.error('[Electron Preload] Failed to expose electronAPI:', err);
}

