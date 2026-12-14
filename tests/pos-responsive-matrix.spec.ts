import { test, expect, Page } from '@playwright/test';

/**
 * SmartPOS Multi-Device Responsive & Geometric QA Matrix
 * Covers Capacitor (Mobile & Tablet, including soft-keyboard height)
 * and Electron (Laptops, 1080p, 2K monitors).
 *
 * Usage (with dev server running on http://localhost:4200):
 *   npx playwright test tests/pos-responsive-matrix.spec.ts
 */

const MATRIX_VIEWPORTS = [
  // Capacitor Mobile
  { name: 'Capacitor Android Compact', width: 360, height: 800 },
  { name: 'Capacitor Soft-Keyboard Open', width: 360, height: 460 },
  { name: 'Capacitor iPhone / Standard Mobile', width: 390, height: 844 },
  { name: 'Capacitor Large Phone', width: 430, height: 932 },
  // Capacitor Tablet
  { name: 'Capacitor Tablet Portrait (iPad)', width: 768, height: 1024 },
  { name: 'Capacitor Tablet Air', width: 820, height: 1180 },
  { name: 'Capacitor Tablet Landscape', width: 1024, height: 768 },
  // Electron Desktop / Laptop / Monitor
  { name: 'Electron Small Laptop (HD)', width: 1280, height: 720 },
  { name: 'Electron Standard Windows Laptop', width: 1366, height: 768 },
  { name: 'Electron Scaled 1080p (125%)', width: 1536, height: 864 },
  { name: 'Electron Full HD Monitor', width: 1920, height: 1080 },
  { name: 'Electron 2K QHD Monitor', width: 2560, height: 1440 }
];

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const result = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const maxScroll = Math.max(docEl.scrollWidth, body.scrollWidth);
    return { maxScroll, clientWidth: docEl.clientWidth };
  });
  expect(
    result.maxScroll,
    `${contextLabel}: horizontal overflow (${result.maxScroll}px > ${result.clientWidth}px)`
  ).toBeLessThanOrEqual(result.clientWidth + 1);
}

async function assertNoSiblingCollision(page: Page, selector: string, contextLabel: string) {
  const collisions = await page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel)) as HTMLElement[];
    const visible = els
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter((x) => x.r.width > 0 && x.r.height > 0);

    const hits: string[] = [];
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i].r;
        const b = visible[j].r;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 2 && overlapY > 2) {
          hits.push(`Item #${i} overlapped #${j} by ${Math.round(overlapX)}x${Math.round(overlapY)}px`);
        }
      }
    }
    return hits;
  }, selector);

  expect(collisions, `${contextLabel} collisions:\n${collisions.join('\n')}`).toEqual([]);
}

async function assertVisibleModalsFitViewport(page: Page, contextLabel: string) {
  const issues = await page.evaluate(() => {
    const modals = Array.from(
      document.querySelectorAll('.pos-modal, .split-clean-dialog, .table-details-dropdown-card, .shift-party-modal')
    ) as HTMLElement[];
    const problems: string[] = [];
    for (const m of modals) {
      const r = m.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.right > window.innerWidth + 1) {
        problems.push(`${m.className} exceeds horizontal viewport (${Math.round(r.left)}..${Math.round(r.right)} vs ${window.innerWidth})`);
      }
      if (r.top < -1 || r.bottom > window.innerHeight + 1) {
        problems.push(`${m.className} exceeds vertical viewport (${Math.round(r.top)}..${Math.round(r.bottom)} vs ${window.innerHeight})`);
      }
    }
    return problems;
  });
  expect(issues, `${contextLabel} modal fit issues:\n${issues.join('\n')}`).toEqual([]);
}

test.describe('SmartPOS Multi-Device Responsive & Collision Suite', () => {
  for (const vp of MATRIX_VIEWPORTS) {
    test(`POS screen geometric integrity on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/pos', { waitUntil: 'networkidle' });

      await assertNoHorizontalOverflow(page, vp.name);
      await assertVisibleModalsFitViewport(page, vp.name);

      // Verify Menu Category cards & header badge stay strictly inside sidebar bounds (desktop view)
      if (vp.width >= 1051) {
        const badgeClip = await page.evaluate(() => {
          const headerTitle = document.querySelector('.category-header__title') as HTMLElement | null;
          const pill = document.querySelector('.category-table-pill') as HTMLElement | null;
          if (!headerTitle || !pill) return null;
          const h = headerTitle.getBoundingClientRect();
          const p = pill.getBoundingClientRect();
          if (p.width === 0) return null;
          return p.left < h.left - 1 || p.right > h.right + 1 ? `${p.left}..${p.right} outside ${h.left}..${h.right}` : null;
        });
        expect(badgeClip, `${vp.name} category table pill overflow`).toBeNull();
      }

      // Check all 4 Table View modes if Table View density switcher is visible
      const densityButtons = page.locator('#tableViewDensitySwitcher .density-tab');
      const count = await densityButtons.count();
      for (let i = 0; i < count; i++) {
        await densityButtons.nth(i).click();
        await page.waitForTimeout(120);
        const modeLabel = (await densityButtons.nth(i).innerText()).trim() || `Mode-${i}`;
        await assertNoHorizontalOverflow(page, `${vp.name} [${modeLabel}]`);
        await assertNoSiblingCollision(
          page,
          '.select-table-grid--shapes > app-table-shape-card > div',
          `${vp.name} [${modeLabel}] Table Cards`
        );
      }
    });
  }
});
