/**
 * ThermalRasterizer - TypeScript Implementation
 * 100% Ditto Architecture of BillMain receiptImageRenderer.js
 *
 * Pipeline:
 *  HTML/Receipt DOM
 *   -> 2x Offscreen Canvas Supersampling (RENDER_SCALE = 2)
 *   -> Synthetic Font Stem Reinforcement (-webkit-text-stroke: 0.035em)
 *   -> Deep Black Inking Threshold (INK_THRESHOLD = 176)
 *   -> 1-Bit Monochrome Bit-packing (1 bit per dot, MSB first)
 *   -> 512-row GS v 0 Chunk Slicing (MAX_RASTER_ROWS = 512)
 *   -> In-line Hardware Blade Cut (GS V 66 0)
 *
 * Result: Laser-sharp pitch-black output on thermal heads with 0% infinite feed!
 */

import { ESCPOSBuilder, PAPER_80MM, PaperProfile } from './escpos-builder';
import html2canvas from 'html2canvas';

export class ThermalRasterizer {
  public static readonly RENDER_SCALE = 2;
  public static readonly INK_THRESHOLD = 176;
  public static readonly STROKE_EM = 0.035;
  public static readonly MAX_RASTER_ROWS = 512;

  /**
   * Converts a rendered DOM HTMLElement directly to 1-Bit ESC/POS Monochrome Raster bytes.
   * Uses html2canvas for 100% accurate font, table, and CSS fidelity.
   */
  public static async rasterizeElement(
    element: HTMLElement,
    paper: PaperProfile = PAPER_80MM,
    inkingThreshold: number = ThermalRasterizer.INK_THRESHOLD,
    feedLines: number = 4
  ): Promise<Uint8Array> {
    const targetWidthDots = paper.dotWidth; // e.g. 576 for 80mm, 384 for 58mm

    const canvas = await html2canvas(element, {
      scale: ThermalRasterizer.RENDER_SCALE,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: false,
      logging: false
    });

    return this.canvasToEscPosBytes(canvas, targetWidthDots, inkingThreshold, feedLines, paper);
  }

  /**
   * Converts an HTML string to 1-Bit ESC/POS Monochrome Raster bytes.
   */
  public static async rasterizeHtml(
    htmlContent: string,
    paper: PaperProfile = PAPER_80MM,
    inkingThreshold: number = ThermalRasterizer.INK_THRESHOLD,
    feedLines: number = 2
  ): Promise<Uint8Array> {
    const targetWidthDots = paper.dotWidth;

    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-99999px';
    container.style.top = '0';
    container.style.width = `${targetWidthDots}px`;
    container.style.maxWidth = `${targetWidthDots}px`;
    container.style.margin = '0';
    container.style.padding = '0';
    container.style.background = '#ffffff';
    container.style.color = '#000000';
    // ✅ FIX: Pan-Indic & Monospace standard (100% Ditto BillMain font stack) — Never force Courier New
    container.style.fontFamily = `'Ubuntu Mono', 'Roboto Mono', 'Nirmala UI', 'Latha', 'Noto Sans Tamil', 'Noto Sans', 'Segoe UI', monospace, sans-serif`;
    (container.style as any).webkitFontSmoothing = 'none';
    container.style.textRendering = 'geometricPrecision';
    container.style.overflow = 'hidden';
    container.style.boxSizing = 'border-box';
    (container.style as any).webkitTextStroke = `${(14 * ThermalRasterizer.STROKE_EM).toFixed(2)}px currentColor`;

    // Clean nested full-document tags to prevent html2canvas DOM parser lockup
    let sanitizedHtml = htmlContent
      .replace(/<!DOCTYPE[^>]*>/gi, '')
      .replace(/<\/?html[^>]*>/gi, '')
      .replace(/<\/?head[^>]*>/gi, '')
      .replace(/<\/?body[^>]*>/gi, '');

    container.innerHTML = sanitizedHtml;

    // Billman exact rule: Bold text must NEVER receive stroke reinforcement,
    // otherwise 14px counters in '0', '8', 'e', 'a' flood into solid black smears!
    const styleOverride = document.createElement('style');
    styleOverride.textContent = `
      b, strong, th, .fw-bold, .font-bold, .bold, [style*="font-weight: 700"], [style*="font-weight: bold"], [style*="font-weight:700"] {
        -webkit-text-stroke: 0px !important;
      }
    `;
    container.appendChild(styleOverride);

    document.body.appendChild(container);

    try {
      // 1. Ensure all images inside container are loaded/decoded
      const images = Array.from(container.querySelectorAll('img'));
      await Promise.all(
        images.map(img => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          if (typeof img.decode === 'function') {
            return img.decode().catch(() => {});
          }
          return new Promise<void>(resolve => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
        })
      );

      // Protect against hanging webfont loaders: max 250ms race
      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise(resolve => setTimeout(resolve, 250))
        ]).catch(() => {});
      }

      // 2. Strict timeout race for html2canvas to guarantee zero UI freeze
      const canvasPromise = html2canvas(container, {
        scale: ThermalRasterizer.RENDER_SCALE,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: targetWidthDots
      });

      const canvas = await Promise.race([
        canvasPromise,
        new Promise<HTMLCanvasElement>((_, reject) =>
          setTimeout(() => reject(new Error('html2canvas rasterization timed out')), 3500)
        )
      ]);

      return this.canvasToEscPosBytes(canvas, targetWidthDots, inkingThreshold, feedLines, paper);
    } finally {
      if (container.parentNode) {
        document.body.removeChild(container);
      }
    }
  }

  /**
   * Downsamples and converts an HTML5 Canvas into a 1-Bit ESC/POS Raster byte stream.
   * - Strict dotWidth column budgeting (576 dots = 72 bytes per row for 80mm)
   * - Inking Threshold (176) with luminance weighting
   * - 512-row slicing chunks via GS v 0
   * - Hardware Blade Cut (GS V 66 0)
   */
  public static canvasToEscPosBytes(
    sourceCanvas: HTMLCanvasElement,
    targetWidthDots: number,
    inkingThreshold: number,
    feedLines: number,
    paper: PaperProfile
  ): Uint8Array {
    // 1. Scale down or project onto target dotWidth canvas
    const scaleFactor = targetWidthDots / sourceCanvas.width;
    const targetHeight = Math.max(1, Math.round(sourceCanvas.height * scaleFactor));

    const scaledCanvas = document.createElement('canvas');
    scaledCanvas.width = targetWidthDots;
    scaledCanvas.height = targetHeight;

    const ctx = scaledCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context creation failed');
    }

    // Pure white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidthDots, targetHeight);
    ctx.drawImage(sourceCanvas, 0, 0, targetWidthDots, targetHeight);

    // 2. Extract RGBA buffer
    const imgData = ctx.getImageData(0, 0, targetWidthDots, targetHeight);
    const rgba = imgData.data;
    const widthBytes = Math.ceil(targetWidthDots / 8);
    const monoBuffer = new Uint8Array(widthBytes * targetHeight);

    // 3. 1-Bit Monochrome conversion (176 inking threshold)
    for (let y = 0; y < targetHeight; y++) {
      for (let x = 0; x < targetWidthDots; x++) {
        const idx = (y * targetWidthDots + x) * 4;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const a = rgba[idx + 3];

        // Standard ITU-R BT.601 luminance
        const grey = 0.299 * r + 0.587 * g + 0.114 * b;

        // If not transparent and darker than threshold -> Burn dot
        if (a > 64 && grey <= inkingThreshold) {
          monoBuffer[y * widthBytes + (x >> 3)] |= (0x80 >> (x & 7));
        }
      }
    }

    // 4. Build ESC/POS raster byte stream with GS v 0 chunks and cut
    const builder = new ESCPOSBuilder(paper);
    builder.printRasterImage(monoBuffer, widthBytes, targetHeight, ThermalRasterizer.MAX_RASTER_ROWS);
    builder.cut(feedLines);

    return builder.toUint8Array();
  }

  /**
   * Helper: Converts Uint8Array binary bytes into a Base64 string (High-speed chunked encoding)
   */
  public static uint8ArrayToBase64(bytes: Uint8Array): string {
    const CHUNK_SIZE = 0x8000;
    const len = bytes.length;
    let binary = '';
    for (let i = 0; i < len; i += CHUNK_SIZE) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, Math.min(i + CHUNK_SIZE, len))));
    }
    return btoa(binary);
  }
}

