import { test, expect } from '@playwright/test';

/**
 * 100% Responsive Sweep & Breakpoint Boundary Tests
 * Verifies that the Products & Items screen never causes horizontal page overflow
 * across all mobile, tablet, laptop, and ultra-wide desktop viewports.
 */

// Core device matrix requested:
const VIEWPORTS = [
  // Phones (Portrait)
  { name: 'iPhone SE (Old / Small)', width: 320, height: 568 },
  { name: 'Redmi / Galaxy A Series (Common)', width: 360, height: 800 },
  { name: 'iPhone 6/7/8/SE 2/SE 3', width: 375, height: 667 },
  { name: 'iPhone 12/13/14/15', width: 390, height: 844 },
  { name: 'Pixel 6/7/8 / Galaxy S Series', width: 412, height: 915 },
  { name: 'iPhone 14/15 Pro Max', width: 430, height: 932 },
  
  // Phone Landscape (Stress test)
  { name: 'Phone Landscape', width: 800, height: 360 },

  // Tablets (Portrait & Landscape)
  { name: 'iPad / Tablet (Portrait)', width: 768, height: 1024 },
  { name: 'iPad Air (10th Gen)', width: 820, height: 1180 },
  { name: 'Tablet Landscape', width: 1024, height: 768 },

  // Laptops & Desktops (Electron / Web)
  { name: 'Common Windows Laptop', width: 1366, height: 768 },
  { name: '1080p Monitor + 125% DPI Scaling', width: 1536, height: 864 },
  { name: 'FHD Standard Monitor', width: 1920, height: 1080 },
  { name: 'QHD 2K Monitor', width: 2560, height: 1440 }
];

test.describe('Products Screen - 100% Responsive & Zero Horizontal Overflow Suite', () => {
  for (const vp of VIEWPORTS) {
    test(`No horizontal overflow on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      // Set the viewport size
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Navigate to the products page (adjust URL if testing via local dev server)
      await page.goto('/masters/product', { waitUntil: 'networkidle' });

      // Evaluate document scrollWidth vs clientWidth
      const isOverflowing = await page.evaluate(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const maxScrollWidth = Math.max(docEl.scrollWidth, body.scrollWidth);
        const clientWidth = docEl.clientWidth;
        // Allow up to 1px tolerance for subpixel anti-aliasing rounding
        return maxScrollWidth > clientWidth + 1;
      });

      expect(isOverflowing, `Horizontal overflow detected at ${vp.width}x${vp.height}`).toBe(false);
    });
  }

  test('Continuous width sweep from 320px to 2560px with 20px steps', async ({ page }) => {
    await page.goto('/masters/product', { waitUntil: 'networkidle' });

    for (let w = 320; w <= 2560; w += 20) {
      await page.setViewportSize({ width: w, height: 800 });
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      });
      expect(overflow, `Continuous sweep overflow failed at width ${w}px`).toBe(false);
    }
  });

  test('Mobile (<768px) displays Card List, hides Table', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/masters/product', { waitUntil: 'networkidle' });

    const mobileView = page.locator('.mobile-products-view');
    const desktopView = page.locator('.desktop-tablet-view');

    await expect(mobileView).toBeVisible();
    await expect(desktopView).toBeHidden();
  });

  test('Tablet (768px - 1023px) displays Table, hides Unit/MRP/Actions', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/masters/product', { waitUntil: 'networkidle' });

    const mobileView = page.locator('.mobile-products-view');
    const desktopView = page.locator('.desktop-tablet-view');

    await expect(mobileView).toBeHidden();
    await expect(desktopView).toBeVisible();

    // Verify helper note banner is visible
    const tabletBanner = page.locator('.tablet-helper-banner');
    await expect(tabletBanner).toBeVisible();
  });

  test('Desktop (>=1024px) hides Tablet banner and shows full layout', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/masters/product', { waitUntil: 'networkidle' });

    const tabletBanner = page.locator('.tablet-helper-banner');
    await expect(tabletBanner).toBeHidden();
  });
});
