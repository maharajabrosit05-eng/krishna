/**
 * Native Windows Print Spooler Helper (BillMan Equivalent)
 * Uses Windows OS winspool.drv via PowerShell / Win32 RawPrinter API
 * Sends raw ESC/POS bytes directly to thermal / receipt printers with zero print dialog.
 */
const { exec, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

class WinSpooler {
  /**
   * Get list of all installed Windows printers
   * @returns {Promise<Array<{name: string, isDefault: boolean, status: string}>>}
   */
  static getPrinters() {
    return new Promise((resolve) => {
      // Use PowerShell to get exact Windows printers with default indicator
      const psCmd = `Get-Printer | Select-Object Name, Default, PrinterStatus, PortName | ConvertTo-Json -Compress`;
      exec(`powershell -NoProfile -NonInteractive -Command "${psCmd}"`, { encoding: 'utf8' }, (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve([]);
          return;
        }

        try {
          const parsed = JSON.parse(stdout);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const result = list.map(p => ({
            name: p.Name,
            isDefault: !!p.Default,
            status: p.PrinterStatus || 'Normal',
            port: p.PortName || ''
          }));
          resolve(result);
        } catch (e) {
          resolve([]);
        }
      });
    });
  }

  /**
   * Send Raw ESC/POS Bytes directly to Windows Print Spooler (BillMan RawPrinterHelper Equivalent)
   * @param {string} printerName - Exact Windows printer name (e.g. "POS-80", "EPSON TM-T82")
   * @param {Buffer|Uint8Array|Array<number>|string} data - Raw ESC/POS bytes
   * @param {string} docName - Document Name in Windows Print Queue
   * @returns {Promise<{success: boolean, message: string}>}
   */
  static printRaw(printerName, data, docName = 'SmartPOS Receipt') {
    return new Promise((resolve) => {
      if (!printerName) {
        resolve({ success: false, message: 'Printer name is required' });
        return;
      }

      // Ensure data is a Buffer
      let buffer;
      if (Buffer.isBuffer(data)) {
        buffer = data;
      } else if (Array.isArray(data) || data instanceof Uint8Array) {
        buffer = Buffer.from(data);
      } else if (typeof data === 'string') {
        const trimmed = data.trim();
        // Check if string is base64 encoded (starts without control chars, contains base64 chars)
        // If it starts with ESC (0x1B) or other binary characters, treat as raw binary.
        // Otherwise, decode as base64!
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

      if (buffer.length === 0) {
        resolve({ success: false, message: 'Print data buffer is empty' });
        return;
      }

      // Write buffer to temporary file for Windows spooler delivery
      const tempFile = path.join(os.tmpdir(), `smartpos_spool_${Date.now()}_${Math.random().toString(36).substring(7)}.bin`);
      fs.writeFile(tempFile, buffer, (writeErr) => {
        if (writeErr) {
          resolve({ success: false, message: `Failed to write temp spool file: ${writeErr.message}` });
          return;
        }

        // Check if precompiled raw print executable exists (Exact Billman architecture)
        const candidates = [
          path.resolve(__dirname, 'bin', 'SmartPOSRawPrint.exe'),
          path.resolve(__dirname, '..', 'electron', 'bin', 'SmartPOSRawPrint.exe'),
          path.resolve(process.cwd(), 'electron', 'bin', 'SmartPOSRawPrint.exe'),
          path.join(process.resourcesPath || '', 'bin', 'SmartPOSRawPrint.exe'),
          path.join(os.homedir(), 'AppData', 'Roaming', 'Billman', 'printer', 'BillmanRawPrint-v1.exe'),
          path.join(os.homedir(), 'AppData', 'Roaming', 'billman', 'printer', 'BillmanRawPrint-v1.exe')
        ];
        const exePath = candidates.find(c => fs.existsSync(c));

        if (exePath) {
          execFile(exePath, [printerName, tempFile, docName], { windowsHide: true }, (exeErr, exeStdout, exeStderr) => {
            fs.unlink(tempFile, () => { });
            if (exeErr) {
              const errMsg = (exeStderr || '').trim() || (exeErr ? exeErr.message : '') || 'Spooler write failed';
              resolve({
                success: false,
                message: errMsg.includes('SPOOLER_WRITE_FAILED')
                  ? `Failed to write data to printer "${printerName}". Please check printer connection.`
                  : errMsg
              });
            } else {
              resolve({
                success: true,
                message: 'Printed successfully to Windows spooler'
              });
            }
          });
          return;
        }

        // Direct C# RawPrinterHelper code executed via PowerShell inline assembly (fallback)
        const escapedPrinter = printerName.replace(/"/g, '`"');
        const escapedDoc = docName.replace(/"/g, '`"');
        const escapedPath = tempFile.replace(/\\/g, '\\\\');

        const psScript = [
          "$code = @'",
          "using System;",
          "using System.IO;",
          "using System.Runtime.InteropServices;",
          "",
          "public class RawPrinter {",
          "    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]",
          "    public class DOCINFOA {",
          "        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;",
          "        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;",
          "        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;",
          "    }",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool ClosePrinter(IntPtr hPrinter);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool EndDocPrinter(IntPtr hPrinter);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool StartPagePrinter(IntPtr hPrinter);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool EndPagePrinter(IntPtr hPrinter);",
          "",
          '    [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]',
          "    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);",
          "",
          "    public static bool SendFile(string printerName, string filePath, string docName) {",
          "        byte[] bytes = File.ReadAllBytes(filePath);",
          "        IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);",
          "        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);",
          "",
          "        IntPtr hPrinter = IntPtr.Zero;",
          '        DOCINFOA di = new DOCINFOA { pDocName = docName, pDataType = "RAW" };',
          "        bool success = false;",
          "",
          "        if (OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {",
          "            if (StartDocPrinter(hPrinter, 1, di)) {",
          "                if (StartPagePrinter(hPrinter)) {",
          "                    int written = 0;",
          "                    success = WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out written);",
          "                    EndPagePrinter(hPrinter);",
          "                }",
          "                EndDocPrinter(hPrinter);",
          "            }",
          "            ClosePrinter(hPrinter);",
          "        }",
          "        Marshal.FreeCoTaskMem(pUnmanagedBytes);",
          "        return success;",
          "    }",
          "}",
          "'@",
          "",
          "try {",
          "    Add-Type -TypeDefinition $code -Language CSharp -ErrorAction Stop",
          "} catch {",
          "    # Type might already be loaded in session",
          "}",
          "",
          `$res = [RawPrinter]::SendFile("${escapedPrinter}", "${escapedPath}", "${escapedDoc}")`,
          "if ($res) {",
          '    Write-Output "SUCCESS"',
          "} else {",
          '    Write-Error "Failed to write raw bytes to printer spooler"',
          "}"
        ].join('\r\n');

        const ps1File = path.join(os.tmpdir(), `smartpos_ps_${Date.now()}_${Math.random().toString(36).substring(7)}.ps1`);
        fs.writeFile(ps1File, psScript, 'utf8', (psWriteErr) => {
          if (psWriteErr) {
            fs.unlink(tempFile, () => { });
            resolve({ success: false, message: `Failed to write spool script: ${psWriteErr.message}` });
            return;
          }

          execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1File], (printErr, printStdout, printStderr) => {
            // Clean up temp files
            fs.unlink(tempFile, () => { });
            fs.unlink(ps1File, () => { });

            if (printErr || (printStderr && !printStdout.includes('SUCCESS'))) {
              resolve({
                success: false,
                message: printStderr || (printErr ? printErr.message : '') || 'Spooler write failed'
              });
            } else {
              resolve({
                success: true,
                message: 'Printed successfully to Windows spooler'
              });
            }
          });
        });
      });
    });
  }

  /**
   * Cash Drawer Kick Pulse (ESC p m t1 t2)
   * Sends cash drawer open pulse directly to printer
   */
  static kickCashDrawer(printerName) {
    // ESC p 0 25 250 (Standard EPSON / POS-80 cash drawer kick pin 2)
    const kickBytes = Buffer.from([0x1B, 0x70, 0x00, 0x19, 0xFA]);
    return this.printRaw(printerName, kickBytes, 'Kick Cash Drawer');
  }

  /**
   * Paper Autocut (GS V A 0)
   */
  static cutPaper(printerName) {
    const cutBytes = Buffer.from([0x1D, 0x56, 0x41, 0x00]);
    return this.printRaw(printerName, cutBytes, 'Cut Receipt Paper');
  }
}

module.exports = WinSpooler;

