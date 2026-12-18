/**
 * SmartPOS Electron Main Process
 * Dual-Mode:
 * - Development: Loads http://localhost:4200 with instant Live/Hot Reload
 * - Production (Type B): Loads Cloud Web URL (Zero Client Download / Instant updates)
 * Provides direct access to Windows Spooler without any third-party print agent.
 */
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const WinSpooler = require('./win-spooler');
const OffscreenRasterizer = require('./offscreen-rasterizer');

// Suppress Chromium disk cache permission locks and GPU shader disk cache errors
if (app && app.commandLine) {
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
  app.commandLine.appendSwitch('disable-http-cache');
}

// Production cloud URL for Smart POS (Can be overridden by process.env.SMARTPOS_CLOUD_URL or config.json)
const DEFAULT_CLOUD_URL = 'https://smartpos.brositpos.com';
let CLOUD_URL = process.env.SMARTPOS_CLOUD_URL || DEFAULT_CLOUD_URL;

// Read config.json next to executable if present
try {
  const fs = require('fs');
  const cfgFile = app.isPackaged
    ? path.join(path.dirname(process.execPath), 'config.json')
    : path.join(__dirname, 'config.json');
  if (fs.existsSync(cfgFile)) {
    const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
    if (parsed && parsed.url) {
      CLOUD_URL = parsed.url;
      console.log('[SmartPOS Electron] Loaded custom URL from config.json:', CLOUD_URL);
    }
  }
} catch (e) {
  // Ignore config parse errors
}

const isDev = process.env.NODE_ENV !== 'production' && !app.isPackaged && !process.env.FORCE_ONLINE && !process.argv.includes('--online');

let mainWindow = null;

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1366, width),
    height: Math.min(768, height),
    minWidth: 1024,
    minHeight: 600,
    title: 'Smart POS Enterprise',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.resolve(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: false, // Allows cross-origin API calls without CORS blocks
      zoomFactor: 1.0
    }
  });

  // Maximize by default for POS terminal feel
  mainWindow.maximize();

  // POS Keyboard Shortcuts (F5 Reload, F11 Fullscreen, F12 DevTools)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
        mainWindow.reload();
      } else if (input.key === 'F11') {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      } else if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
        mainWindow.webContents.toggleDevTools();
      }
    }
  });

  const loadTarget = () => {
    if (isDev) {
      console.log('[SmartPOS Electron] Development mode: Loading http://localhost:4200 ...');
      const loadDev = () => {
        mainWindow.loadURL('http://localhost:4200').catch((err) => {
          console.log('[SmartPOS Electron] Angular local server compiling or not ready yet. Retrying in 3 seconds...');
          setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              loadDev();
            }
          }, 3000);
        });
      };
      loadDev();
    } else {
      console.log('[SmartPOS Electron] Online Production Mode: Loading Cloud URL:', CLOUD_URL);
      mainWindow.loadURL(CLOUD_URL).catch((err) => {
        console.error('[SmartPOS Electron] Failed to load cloud URL:', err);
        const errorHtml = `
          <html>
          <head>
            <title>Smart POS Connection</title>
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
              .card { background: #1e293b; padding: 40px; border-radius: 12px; text-align: center; max-width: 500px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
              h2 { margin-top: 0; color: #38bdf8; }
              p { color: #94a3b8; font-size: 15px; }
              .url { background: #0f172a; padding: 8px 14px; border-radius: 6px; font-family: monospace; color: #38bdf8; word-break: break-all; margin: 15px 0; }
              button { background: #0284c7; color: white; border: none; padding: 12px 24px; font-size: 16px; border-radius: 8px; cursor: pointer; font-weight: 600; transition: background 0.2s; }
              button:hover { background: #0369a1; }
            </style>
          </head>
          <body>
            <div class="card">
              <h2>Smart POS Enterprise</h2>
              <p>Connecting to Cloud Server...</p>
              <div class="url">${CLOUD_URL}</div>
              <p>Please check your internet connection. Retrying automatically in <span id="sec">5</span>s...</p>
              <button onclick="location.href='${CLOUD_URL}'">Retry Now</button>
            </div>
            <script>
              let s = 5;
              setInterval(() => {
                s--;
                if (document.getElementById('sec')) document.getElementById('sec').innerText = s;
                if (s <= 0) location.href = '${CLOUD_URL}';
              }, 1000);
            </script>
          </body>
          </html>
        `;
        mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`);
      });
    }
  };

  loadTarget();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers for BillMan Native Spooler
ipcMain.handle('get-printers', async () => {
  try {
    return await WinSpooler.getPrinters();
  } catch (err) {
    console.error('get-printers error:', err);
    return [];
  }
});

ipcMain.handle('print-raw', async (event, { printerName, data, docName }) => {
  try {
    return await WinSpooler.printRaw(printerName, data, docName);
  } catch (err) {
    console.error('print-raw error:', err);
    return { success: false, message: err.message };
  }
});

function resolveDotWidth(rawWidth) {
  const w = String(rawWidth || '').toLowerCase().trim();
  if (w.includes('58') || w === '384') return 384;
  if (w.includes('112') || w === '832') return 832;
  if (w.includes('42') || w === '504' || w.includes('70mm') || w.includes('72mm')) return 504;
  return 576;
}

// High-Speed Direct HTML Raster Print (Billman 100% Ditto Architecture)
ipcMain.handle('print-html', async (event, { printerName, html, paperWidth, inkingThreshold, feedLines, docName }) => {
  try {
    const dotW = resolveDotWidth(paperWidth);
    const inking = Number(inkingThreshold) || 176;
    const feed = Number(feedLines) || 2;
    console.log(`[SmartPOS Electron] High-speed rasterizing HTML for "${printerName}" (${dotW} dots, inking: ${inking})...`);
    const escposBytes = await OffscreenRasterizer.rasterizeHtml(html, dotW, inking, feed);
    return await WinSpooler.printRaw(printerName, escposBytes, docName || 'SmartPOS Receipt');
  } catch (err) {
    console.error('print-html error:', err);
    return { success: false, message: err.message };
  }
});

ipcMain.handle('kick-drawer', async (event, { printerName }) => {
  try {
    return await WinSpooler.kickCashDrawer(printerName);
  } catch (err) {
    return { success: false, message: err.message };
  }
});

ipcMain.handle('cut-paper', async (event, { printerName }) => {
  try {
    return await WinSpooler.cutPaper(printerName);
  } catch (err) {
    return { success: false, message: err.message };
  }
});

// Network TCP Socket raw printing for Ethernet KOT printers (Billman architecture)
ipcMain.handle('print-net', async (event, { ip, port, data }) => {
  return new Promise((resolve) => {
    const net = require('net');
    const client = new net.Socket();
    let buffer;
    if (Buffer.isBuffer(data)) {
      buffer = data;
    } else if (Array.isArray(data) || data instanceof Uint8Array) {
      buffer = Buffer.from(data);
    } else if (typeof data === 'string') {
      const trimmed = data.trim();
      const isAsciiBase64 = /^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length >= 4;
      if (isAsciiBase64) {
        try {
          buffer = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
        } catch {
          buffer = Buffer.from(data, 'binary');
        }
      } else {
        buffer = Buffer.from(data, 'binary');
      }
    } else {
      buffer = Buffer.from([]);
    }

    client.setTimeout(4000);
    client.connect(Number(port) || 9100, ip, () => {
      client.write(buffer, () => {
        client.end();
        resolve({ success: true, message: 'Printed to network printer' });
      });
    });
    client.on('error', (err) => {
      resolve({ success: false, message: err.message || 'Network socket error' });
    });
    client.on('timeout', () => {
      client.destroy();
      resolve({ success: false, message: `Connection timed out to ${ip}:${port}` });
    });
  });
});

// Window controls
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

// App Lifecycle
app.whenReady().then(() => {
  createWindow();
  startEmbeddedPrintServer(8081);
});

/**
 * Embedded Lightweight Print Bridge (port 8081)
 * Eliminates the need for any external BOT-Print-Service.exe!
 * Electron directly serves print jobs whether triggered from within the desktop window
 * or from an external browser during development.
 */
function startEmbeddedPrintServer(port = 8081) {
  const http = require('http');
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    const url = req.url || '';

    if (req.method === 'GET' && (url === '/printers' || url === '/api/printers')) {
      try {
        const printers = await WinSpooler.getPrinters();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(printers));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    if (req.method === 'POST' && (url === '/api/print' || url === '/print')) {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', async () => {
        try {
          let payload;
          try {
            payload = JSON.parse(body);
          } catch {
            payload = body;
          }

          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            const iface = item.Printer_Interface || 'Printer Driver';
            let driverName = item.Printer_Name || item.Printer_Device || '';
            let ip = item.IP_Address || '';
            let portNum = Number(item.Port_Number) || 9100;

            if (item.Interface_Detail) {
              try {
                const parsed = typeof item.Interface_Detail === 'string'
                  ? JSON.parse(item.Interface_Detail)
                  : item.Interface_Detail;
                if (parsed.Printer_Driver && !driverName) driverName = parsed.Printer_Driver;
                if (parsed.IP_Address && !ip) ip = parsed.IP_Address;
                if (parsed.Port_Number) portNum = Number(parsed.Port_Number) || 9100;
              } catch {}
            }

            const rawData = item.Raw_Base64_Data || item.Data_To_Print || '';
            const htmlContent = item.Html_Content || item.html || '';
            const docName = item.Doc_Name || 'SmartPOS Print';

            if (htmlContent || (typeof rawData === 'string' && /<(!DOCTYPE|html|head|body|div|table|span|p|style)/i.test(rawData))) {
              const htmlToRender = htmlContent || rawData;
              const dotW = resolveDotWidth(item.Printer_Width || item.Paper_Width);
              const escposBytes = await OffscreenRasterizer.rasterizeHtml(htmlToRender, dotW, 176, 2);
              if (iface === 'Ethernet' && ip) {
                const netSuccess = await new Promise((resolve) => {
                  const net = require('net');
                  const client = new net.Socket();
                  client.setTimeout(2500);
                  client.connect(portNum, ip, () => {
                    client.write(Buffer.from(escposBytes), () => {
                      client.end();
                      resolve(true);
                    });
                  });
                  client.on('error', () => resolve(false));
                  client.on('timeout', () => { client.destroy(); resolve(false); });
                });
                if (!netSuccess) {
                  throw new Error(`Ethernet connection failed to ${ip}:${portNum}`);
                }
              } else {
                if (!driverName) throw new Error('No Printer Driver configured');
                const spoolRes = await WinSpooler.printRaw(driverName, escposBytes, docName);
                if (!spoolRes || !spoolRes.success) throw new Error(spoolRes?.message || `Spooler write failed on "${driverName}"`);
              }
            } else if (iface === 'Ethernet' && ip) {
              const netSuccess = await new Promise((resolve) => {
                const net = require('net');
                const client = new net.Socket();
                let buffer;
                if (typeof rawData === 'string' && /^[A-Za-z0-9+/=\r\n]+$/.test(rawData.trim()) && rawData.trim().length >= 4) {
                  try { buffer = Buffer.from(rawData.trim().replace(/\s+/g, ''), 'base64'); } catch { buffer = Buffer.from(rawData, 'binary'); }
                } else {
                  buffer = Buffer.from(rawData, 'binary');
                }
                client.setTimeout(2500);
                client.connect(portNum, ip, () => {
                  client.write(buffer, () => {
                    client.end();
                    resolve(true);
                  });
                });
                client.on('error', () => resolve(false));
                client.on('timeout', () => { client.destroy(); resolve(false); });
              });
              if (!netSuccess) {
                throw new Error(`Ethernet connection failed to ${ip}:${portNum}`);
              }
            } else {
              if (!driverName) throw new Error('No Printer Driver configured');
              const spoolRes = await WinSpooler.printRaw(driverName, rawData, docName);
              if (!spoolRes || !spoolRes.success) throw new Error(spoolRes?.message || `Spooler write failed on "${driverName}"`);
            }
          }

          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('PRINT_SUCCESS');
        } catch (err) {
          console.error('[EmbeddedPrintServer] Print error:', err);
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('PRINT_ERROR: ' + err.message);
        }
      });
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[EmbeddedPrintServer] Port ${port} is in use by another service.`);
    } else {
      console.error('[EmbeddedPrintServer] Error:', err);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`[SmartPOS Electron] Embedded Print Bridge active on http://127.0.0.1:${port}`);
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

