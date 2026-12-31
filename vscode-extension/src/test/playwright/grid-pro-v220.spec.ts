import { test, expect } from '@playwright/test';
import { getHarnessUrl } from './fixtures';
import type { GridTreeNodeData } from '../../grid-view/grid-view-types';

function makeWideRichTree(): GridTreeNodeData {
  const pngData =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAIUlEQVQoU2NkYGD4z0AEYBxVSFUwCkbBKBgFo2AUYAIAAH8AAf6k+6wAAAAASUVORK5CYII=';
  const rows: GridTreeNodeData[] = [];
  for (let i = 1; i <= 18; i++) {
    const id = `loc_${String(i).padStart(2, '0')}`;
    rows.push({
      nodeId: `/wide[1]/row[${i}]`,
      name: 'row',
      type: 'element',
      value: '',
      line: i + 2,
      column: 3,
      childCount: 8,
      isTableCandidate: false,
      siblingIndex: i,
      siblingCount: 18,
      attributes: [{ name: 'id', value: id }],
      children: [
        { nodeId: `/wide[1]/row[${i}]/name[1]`, name: 'name', type: 'element', value: `Station Long Name ${i} Wide Column Padding`, line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/rows[1]`, name: 'rows', type: 'element', value: String(i * 10), line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/cols[1]`, name: 'cols', type: 'element', value: String(i * 5), line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/color[1]`, name: 'color', type: 'element', value: i % 2 === 0 ? '#1b81a8' : '#d9480f', line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/icon[1]`, name: 'icon', type: 'element', value: pngData, line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/region[1]`, name: 'region', type: 'element', value: 'Northern Catchment Basin Wide Value', line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: `/wide[1]/row[${i}]/notes[1]`, name: 'notes', type: 'element', value: 'Extended hydrological metadata string to guarantee horizontal overflow', line: i + 2, column: 5, childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
      ],
    });
  }
  return {
    nodeId: '/wide[1]',
    name: 'wide',
    type: 'element',
    value: '',
    line: 1,
    column: 1,
    childCount: rows.length,
    isTableCandidate: true,
    isHybridTableCandidate: true,
    siblingIndex: 1,
    siblingCount: 1,
    attributes: [],
    tableRuns: [{ tag: 'row', attrUnion: ['id'], childUnion: ['name', 'rows', 'cols', 'color', 'icon', 'region', 'notes'] }],
    children: rows,
  };
}

async function loadAndExpandWideTree(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(getHarnessUrl());
  await page.evaluate((tree) => window.__harness.loadTree(tree), makeWideRichTree());
  await page.locator('.g-row.r-tree .expand-toggle').first().click();
  await page.locator('.g-row.r-tregion-label .expand-toggle').first().click();
  await expect(page.locator('.g-table-box[data-can-freeze="1"]')).toBeVisible();
}

test.describe('Grid Pro Ergonomics, Swatches, XPath Calc & Scoped Replace', () => {
  test('freezes # and first ID column with 100% opaque surface across Dark and Light themes', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 420 });
    await loadAndExpandWideTree(page);

    for (const theme of ['dark', 'light'] as const) {
      await page.evaluate((t) => window.__harness.setTheme(t), theme);
      await page.evaluate(() => {
        const c = document.getElementById('grid-container')!;
        c.scrollLeft = 240;
        c.scrollTop = 180;
      });
      await page.waitForTimeout(50);

      const geom = await page.evaluate(() => {
        const c = document.getElementById('grid-container')!;
        const cRect = c.getBoundingClientRect();
        const hdr = document.querySelector<HTMLElement>('.t-header > .t-th.g-frozen-col')!;
        const cell = document.querySelector<HTMLElement>('.g-row[data-node-id="/wide[1]/row[10]"] > .g-frozen-col')!;
        const bg = getComputedStyle(cell).backgroundColor;
        const hdrBg = getComputedStyle(hdr).backgroundColor;
        const parseAlpha = (col: string): number => {
          const m = col.match(/rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([0-9.]+))?\)/);
          return m && m[1] !== undefined ? Number(m[1]) : 1;
        };
        return {
          scrollLeft: c.scrollLeft,
          hdrTopDelta: Math.abs(hdr.getBoundingClientRect().top - cRect.top),
          cellLeftDelta: cell.getBoundingClientRect().left - cRect.left,
          cellAlpha: parseAlpha(bg),
          hdrAlpha: parseAlpha(hdrBg),
        };
      });

      expect(geom.scrollLeft).toBeGreaterThan(100);
      expect(geom.hdrTopDelta).toBeLessThanOrEqual(4);
      expect(geom.cellLeftDelta).toBeLessThanOrEqual(45);
      expect(geom.cellAlpha, `Frozen cell in ${theme} theme must be 100% opaque`).toBe(1);
      expect(geom.hdrAlpha, `Sticky header in ${theme} theme must be 100% opaque`).toBe(1);
    }

    // Toggling Pin Headers OFF unpins vertical sticky header positioning
    await page.locator('[data-tb-action="toggle-sticky-headers"]').click();
    await expect(page.locator('#grid-container')).toHaveAttribute('data-sticky-headers', '0');
    const hdrPos = await page.evaluate(() => {
      const hdr = document.querySelector<HTMLElement>('.t-header > .t-th:not(.g-frozen-col)')!;
      return getComputedStyle(hdr).position;
    });
    expect(hdrPos).not.toBe('sticky');
  });

  test('toggles Comfortable density, dirty cell markers, color swatches, and base64 hover thumbnail', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await loadAndExpandWideTree(page);
    await page.evaluate(() => {
      window.__harness.deliverMessage?.({
        type: 'gridPreferences',
        prefs: {
          freezeFirstColumn: true,
          rowDensity: 'compact',
          showDirtyMarkers: true,
          showColorSwatches: true,
          showBase64Previews: true,
        },
        dirtyKeys: ['/wide[1]/row[1]|rows', '/wide[1]/row[1]/rows[1]'],
      });
    });

    const sampleCell = page.locator('.g-row[data-node-id="/wide[1]/row[1]"] .t-cell.g-editable').first();
    const compactH = (await sampleCell.boundingBox())!.height;
    await page.locator('[data-tb-action="toggle-density"]').click();
    const comfyH = (await sampleCell.boundingBox())!.height;
    expect(comfyH).toBeGreaterThan(compactH + 3);

    await expect(page.locator('.g-dirty-cell')).toHaveCount(1);
    await expect(page.locator('[data-color-swatch="1"]').first()).toBeVisible();

    const b64Badge = page.locator('[data-b64-badge="1"]').first();
    await expect(b64Badge).toBeVisible();
    await b64Badge.hover();
    const tooltipImg = page.locator('[data-testid="b64-preview-tooltip"] img');
    await expect(tooltipImg).toBeVisible({ timeout: 1500 });
    const imgBox = await tooltipImg.boundingBox();
    expect(imgBox!.width).toBeGreaterThanOrEqual(160);

    // Ctrl reveals '+' fill handle; double-clicking '+' fills remaining rows and keeps all affected cells selected
    const cell1 = page.locator('.g-row[data-node-id="/wide[1]/row[1]"] [data-cell-column-id="/wide[1]#col/rows"]');
    const cell2 = page.locator('.g-row[data-node-id="/wide[1]/row[2]"] [data-cell-column-id="/wide[1]#col/rows"]');
    await cell1.click();
    await cell2.click({ modifiers: ['Shift'] });
    await page.keyboard.down('Control');
    const handle = page.locator('.g-fill-handle');
    await expect(handle).toBeVisible();
    await handle.dblclick();
    await page.keyboard.up('Control');
    expect(await page.locator('.cell-in-range').count()).toBe(18);

    // Right-clicking row index (#) exposes Copy as Markdown Table
    await page.locator('.g-row[data-node-id="/wide[1]/row[1]"] > .t-rowid').click({ button: 'right' });
    await expect(page.locator('[data-action="copy-table-markdown"]')).toBeVisible();
  });

  test('opens XPath Calculated Column modal, applies virtual column, and validates regex/lookup replace UI', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await loadAndExpandWideTree(page);

    // Open XPath Calculated Column modal from toolbar with custom name & placement after last ref col
    await page.locator('[data-tb-action="open-xpath-column"]').click();
    await expect(page.locator('[data-testid="xpath-column-modal"]')).toBeVisible();
    await page.locator('[data-testid="xpath-col-expr"]').fill('rows * cols');
    await page.locator('[data-testid="xpath-col-preview-name"]').fill('totalCells');
    await expect(page.locator('[data-testid="xpath-col-placement"]')).toHaveValue('afterRef');
    await page.locator('[data-testid="xpath-col-preview-btn"]').click();

    // Deliver simulated C++ XPath result and apply as virtual column
    await page.evaluate(() => {
      window.__harness.deliverMessage?.({
        type: 'xpathPopulateResult',
        result: {
          success: true,
          dryRun: true,
          rows: [
            { rowNodeId: '/wide[1]/row[1]', currentValue: '', nextValue: '50' },
            { rowNodeId: '/wide[1]/row[2]', currentValue: '', nextValue: '200' },
          ],
          numericCount: 2,
          sum: 250,
          avg: 125,
          min: 50,
          max: 200,
        },
      });
    });
    await page.locator('[data-testid="xpath-col-apply-virtual"]').click();
    const calcHdr = page.locator('[data-testid="xpath-calc-header"]');
    await expect(calcHdr).toBeVisible();
    await expect(calcHdr).toContainText('fx totalCells');
    await expect(page.locator('[data-testid="xpath-calc-footer"]')).toContainText('sum=250');

    // Verify column was placed immediately after 'cols' (before 'color') AND aligned on the exact same vertical row!
    const placementOk = await page.evaluate(() => {
      const colsRect = document.querySelector<HTMLElement>('[data-column-id="/wide[1]#col/cols"]')!.getBoundingClientRect();
      const calcRect = document.querySelector<HTMLElement>('[data-testid="xpath-calc-header"]')!.getBoundingClientRect();
      const colorRect = document.querySelector<HTMLElement>('[data-column-id="/wide[1]#col/color"]')!.getBoundingClientRect();
      const rowColsRect = document.querySelector<HTMLElement>('.g-row[data-node-id="/wide[1]/row[1]"] [data-cell-column-id="/wide[1]#col/cols"]')!.getBoundingClientRect();
      const rowCalcRect = document.querySelector<HTMLElement>('.g-row[data-node-id="/wide[1]/row[1]"] [data-testid="xpath-calc-cell"]')!.getBoundingClientRect();
      return (
        calcRect.left >= colsRect.right - 2 &&
        calcRect.right <= colorRect.left + 2 &&
        Math.abs(calcRect.top - colsRect.top) <= 1 &&
        Math.abs(rowCalcRect.top - rowColsRect.top) <= 1
      );
    });
    expect(placementOk).toBe(true);

    // Hovering preview column reveals Edit and Populate actions; clicking Edit reopens modal prefilled
    await calcHdr.hover();
    await expect(page.locator('[data-testid="xpath-calc-edit"]')).toBeVisible();
    await expect(page.locator('[data-testid="xpath-calc-populate"]')).toBeVisible();
    await page.locator('[data-testid="xpath-calc-edit"]').click();
    await expect(page.locator('[data-testid="xpath-column-modal"]')).toBeVisible();
    await expect(page.locator('[data-testid="xpath-col-expr"]')).toHaveValue('rows * cols');
    await page.locator('[data-testid="xpath-column-modal"] .xve-sc-close').click();

    // Open Replace bar, verify invalid regex warning, and open Lookup Table modal
    await page.locator('[data-tb-action="toggle-replace"]').click();
    await page.locator('.g-tb-search-input').fill('([unclosed');
    await page.locator('[data-rp-action="use-regex"]').click();
    await expect(page.locator('[data-testid="rp-regex-error"]')).toBeVisible();

    await page.locator('[data-rp-action="open-lookup"]').click();
    await expect(page.locator('[data-testid="lookup-replace-modal"]')).toBeVisible();
    await page.locator('[data-testid="lookup-table-input"]').fill('loc_01\tSITE_A\nloc_02\tSITE_B');
    await page.locator('[data-testid="lookup-dry-run-btn"]').click();
    const sent = await page.evaluate(() => window.__harness.getMessages());
    expect(sent.some((m) => (m as { type?: string }).type === 'lookupReplace')).toBe(true);
  });
});
