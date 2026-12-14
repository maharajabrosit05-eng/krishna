import { Injectable } from '@angular/core';

/**
 * EscPosRasterService
 *
 * Converts an HTML receipt string into raw ESC/POS raster bitmap bytes
 * using html2canvas. Used ONLY for receipt/bill printing to achieve
 * pixel-perfect visual match with the Angular preview at < 350ms.
 *
 * Scope: Receipt print only. KOT and Token paths are untouched.
 * Printer: 203 DPI, 80mm (576 dots wide).
 */
@Injectable({ providedIn: 'root' })
export class EscPosRasterService {

  /**
   * Renders the HTML receipt in an off-screen div, captures it via html2canvas,
   * converts to 1-bit ESC/POS GS v 0 raster bytes, and returns as a Base64 string.
   *
   * @param html              Self-contained HTML string (from buildReceiptHtml)
   * @param printerWidthDots  Printer dot width (default 576 for 80mm @ 203dpi)
   * @returns                 Promise<string> — Base64-encoded raw ESC/POS bytes
   */
  async htmlToEscPosBase64(
    html: string,
    printerWidthDots: number = 576
  ): Promise<string> {
    // Dynamically import html2canvas to avoid SSR/build issues
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const html2canvasLib: any = await import('html2canvas');
    const html2canvas = html2canvasLib.default ?? html2canvasLib;

    // CSS pixel width for the container:
    // scale=2 in html2canvas → canvas.width = containerWidth * 2
    // We want canvas.width = printerWidthDots → container width = printerWidthDots / 2
    const containerWidthPx = Math.round(printerWidthDots / 2); // 288px for 576 dots

    // Create off-screen hidden container
    const container = document.createElement('div');
    container.style.cssText = [
      'position: absolute',
      'top: -99999px',
      'left: -99999px',
      `width: ${containerWidthPx}px`,
      'background: #ffffff',
      'color: #000000',
      "font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif",
      'font-size: 11pt',
      'line-height: 1.2',
      'padding: 0',
      'margin: 0',
      'overflow: visible',
      'z-index: -1000',
    ].join('; ');
    container.innerHTML = html;

    const styleOverride = document.createElement('style');
    styleOverride.textContent = `
      * {
        font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif !important;
        font-weight: 600 !important;
      }
      p, span, div, td, th {
        font-size: 14px !important;
        line-height: 1.3 !important;
      }
      .receipt-container {
        border: none !important;
        box-shadow: none !important;
        border-radius: 0 !important;
        width: 100% !important;
        max-width: 100% !important;
        padding: 2mm 3mm !important;
        margin: 0 !important;
      }
      .receipt-brand {
        font-size: 22px !important;
        font-weight: 900 !important;
      }
      .receipt-items-table th, .receipt-items-table td {
        font-size: 14px !important;
      }
      .grand-total-preview, .grand-total-preview th, .grand-total-preview td {
        font-size: 17px !important;
        font-weight: bold !important;
      }
      hr {
        border-top: 2px dashed #000000 !important;
      }
    `;
    container.appendChild(styleOverride);
    document.body.appendChild(container);

    try {
      // Capture via html2canvas at scale=2 (canvas pixels = printer dots 1:1)
      const canvas: HTMLCanvasElement = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        width: containerWidthPx,
        scrollX: 0,
        scrollY: 0,
      });

      // Convert canvas bitmap to ESC/POS raster bytes
      const escposBytes = this._canvasToEscPosRaster(canvas, printerWidthDots);

      // Base64 encode raw bytes
      return this._bytesToBase64(escposBytes);

    } finally {
      // Always clean up the hidden element
      if (container.parentNode) {
        document.body.removeChild(container);
      }
    }
  }

  /**
   * Captures an ALREADY-RENDERED DOM element via html2canvas and converts it
   * to ESC/POS raster bytes. Used for POS bill auto-print and modal print button
   * where the receipt is already rendered by Angular (CSS vars are already resolved).
   *
   * The element is cloned into an isolated off-screen wrapper so that html2canvas
   * does not attempt to cross-clone iframes from the parent POS page (which would
   * throw "Unable to find element in cloned iframe").
   *
   * @param element           The Angular-rendered HTMLElement to capture
   * @param printerWidthDots  Printer dot width (default 576 for 80mm @ 203dpi)
   * @returns                 Promise<string> — Base64-encoded raw ESC/POS bytes
   */
  async elementToEscPosBase64(
    element: HTMLElement,
    printerWidthDots: number = 576
  ): Promise<string> {
    const html2canvasLib: any = await import('html2canvas');
    const html2canvas = html2canvasLib.default ?? html2canvasLib;

    const t0 = performance.now();

    // Lock width calculation to match the visual preview element (at least 320px for clean layout limits)
    const elementWidth = Math.max(element.offsetWidth || 304, 320);

    // Create a hidden iframe
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;top:-99999px;left:-99999px;width:' + elementWidth + 'px;height:0;border:0;pointer-events:none;';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      if (iframe.parentNode) document.body.removeChild(iframe);
      throw new Error('[EscPosRaster] Could not access iframe document');
    }

    // Capture current page style elements (internal styles only, no heavy external links)
    const pageStyles = Array.from(document.querySelectorAll('style'))
      .map((s) => s.textContent || '').join('\n');

    // Get the element's outerHTML
    const elementHtml = element.outerHTML;

    // Write isolated structure
    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          ${pageStyles}

          body, html {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            width: ${elementWidth}px !important;
            overflow: visible !important;
          }
          /* Force target elements to fill the print width (no borders, no centering, no max-width limits) */
          .receipt-paper-sim, .invoice-a4-sim, .receipt-container {
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 2mm 3mm !important;
            background: #ffffff !important;
            box-sizing: border-box !important;
          }
          #capture-target {
            width: ${elementWidth}px !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          
          /* Modern clear sans-serif font override */
          * {
            font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif !important;
            font-weight: 600 !important;
          }
          
          /* Force all text elements to have larger font sizes for thermal print legibility */
          p, span, div, td, th {
            font-size: 14px !important;
            line-height: 1.3 !important;
          }
          
          /* Component-specific font size adjustments */
          .receipt-brand-name, .receipt-brand {
            font-size: 22px !important;
            font-weight: 900 !important;
          }
          .receipt-custom-header {
            font-size: 15px !important;
            font-weight: 700 !important;
          }
          .receipt-items-table {
            font-size: 14px !important;
          }
          .receipt-items-table th {
            font-weight: bold !important;
            font-size: 14px !important;
            border-bottom: 2px dashed #000000 !important;
          }
          .receipt-items-table td {
            font-size: 14px !important;
          }
          .totals-table td {
            font-size: 14px !important;
          }
          .grand-total-preview, .grand-total-preview th, .grand-total-preview td {
            font-size: 17px !important;
            font-weight: bold !important;
          }
          hr {
            border-top: 2px dashed #000000 !important;
          }
        </style>
      </head>
      <body>
        <div id="capture-target">
          ${elementHtml}
        </div>
      </body>
      </html>
    `);
    iframeDoc.close();

    // Brief wait for DOM rendering / font styles to load
    await new Promise(resolve => setTimeout(resolve, 50));

    const target = iframeDoc.getElementById('capture-target');
    if (!target) {
      if (iframe.parentNode) document.body.removeChild(iframe);
      throw new Error('[EscPosRaster] Capture target not found in iframe');
    }

    // Scale ratio so html2canvas renders exact printer width pixels (e.g. 576 dots / 320px = 1.8x scale)
    const scale = printerWidthDots / elementWidth;

    let canvas: HTMLCanvasElement;
    try {
      canvas = await html2canvas(target, {
        scale: scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        scrollX: 0,
        scrollY: 0,
        windowWidth: elementWidth,
        windowHeight: target.scrollHeight || 1000,
      });
    } finally {
      // Clean up the iframe
      if (iframe.parentNode) document.body.removeChild(iframe);
    }

    const captureMs = Math.round(performance.now() - t0);
    console.log(`[PrintAgent/IframeCapture] Isolated DOM html2canvas complete: ${captureMs}ms, width: ${elementWidth}px, scale: ${scale.toFixed(2)}`);

    const escposBytes = this._canvasToEscPosRaster(canvas, printerWidthDots);
    return this._bytesToBase64(escposBytes);
  }



  /**
   * Converts an HTMLCanvasElement to ESC/POS GS v 0 raster command bytes.
   * Output is 1-bit (black/white) — each printer dot = 1 bit, MSB first.
   */
  private _canvasToEscPosRaster(
    canvas: HTMLCanvasElement,
    printerWidthDots: number
  ): number[] {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('[EscPosRaster] Canvas 2D context unavailable');

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const canvasW = canvas.width;   // Expected: printerWidthDots (576)
    const canvasH = canvas.height;

    // Bytes per row = ceil(printerWidthDots / 8)  → 72 bytes for 576 dots
    const bytesPerRow = Math.ceil(printerWidthDots / 8);
    const numRows = canvasH;

    const result: number[] = [];

    // ── ESC @ — Reset printer ─────────────────────────
    result.push(0x1B, 0x40);

    // ── GS v 0 — Raster bit image ─────────────────────
    // Bytes: [0x1D] [0x76] [0x30] [mode] [xL] [xH] [yL] [yH] [data...]
    // mode 0x00 = normal density (1x)
    result.push(0x1D, 0x76, 0x30, 0x00);
    result.push(bytesPerRow & 0xFF, (bytesPerRow >> 8) & 0xFF);
    result.push(numRows & 0xFF, (numRows >> 8) & 0xFF);

    // ── Pixel data — row by row, MSB first ────────────
    // scaleX maps printer dots → canvas pixels (should be ~1.0 when sizes match)
    const scaleX = canvasW / printerWidthDots;

    for (let y = 0; y < numRows; y++) {
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const dotX = bx * 8 + bit;
          if (dotX < printerWidthDots) {
            const px = Math.min(Math.round(dotX * scaleX), canvasW - 1);
            const pixelIndex = (y * canvasW + px) * 4;
            const r = imgData.data[pixelIndex];
            const g = imgData.data[pixelIndex + 1];
            const b = imgData.data[pixelIndex + 2];
            const a = imgData.data[pixelIndex + 3];
            // Luminance threshold: opaque dark pixel → black dot on paper
            const luminance = (r * 299 + g * 587 + b * 114) / 1000;
            if (a > 128 && luminance < 180) {
              byte |= (0x80 >> bit); // MSB first
            }
          }
        }
        result.push(byte);
      }
    }

    // ── Feed 5 lines + Full Cut ────────────────────────
    result.push(0x1B, 0x64, 0x05);         // ESC d 5 — feed 5 lines
    result.push(0x1D, 0x56, 0x41, 0x00);   // GS V A 0 — full cut

    return result;
  }

  /**
   * Encodes a number[] of byte values to a Base64 string.
   * Chunked to avoid call stack overflow on large receipts.
   */
  private _bytesToBase64(bytes: number[]): string {
    const CHUNK = 8192;
    let binary = '';
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode(...bytes.slice(i, i + CHUNK));
    }
    return btoa(binary);
  }
}
