import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  buildTreeViaEngine,
  getHarnessUrl,
  LIBRARY_TREE,
  MODIFIERS_DISPLAY_TREE,
} from './fixtures';

async function loadFixture(
  page: Page,
  fallbackTree: unknown,
  sampleFilename?: string,
): Promise<void> {
  let tree: unknown = fallbackTree;
  if (sampleFilename) {
    const samplePath = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      'resources',
      'sample_files',
      sampleFilename,
    );
    if (fs.existsSync(samplePath)) {
      const xml = fs.readFileSync(samplePath, 'utf8');
      const live = await buildTreeViaEngine(xml, `file:///sample/${sampleFilename}`);
      if (live) tree = live;
    }
  }
  await page.goto(getHarnessUrl());
  await page.evaluate((t) => window.__harness.loadTree(t), tree);
  await expect(page.locator('.grid-root')).toBeVisible();
}

test.describe('Grid View — Real Chromium Layout & Geometry Regression Guards', () => {
  test('ModifiersDisplay.xml: repeated text-only <modifierId> rows render non-empty values', async ({
    page,
  }) => {
    await loadFixture(page, MODIFIERS_DISPLAY_TREE, 'ModifiersDisplay.xml');

    // Expand root -> createModifierButtons -> modifierId group
    await page.locator('.g-row.r-tree .expand-toggle').first().click();
    await page
      .locator('.g-row', { has: page.locator('.node-name', { hasText: /^createModifierButtons$/ }) })
      .locator('.expand-toggle')
      .click();
    await page
      .locator('.g-row.r-tregion-label', {
        has: page.locator('.node-name', { hasText: /^modifierId$/ }),
      })
      .locator('.expand-toggle')
      .click();

    const dataRows = page.locator('.g-row.r-trow[data-node-id]');
    const count = await dataRows.count();
    expect(count).toBeGreaterThanOrEqual(3);

    // Every single modifierId data cell must have non-empty visible text and valid box height
    for (let i = 0; i < count; i++) {
      const cell = dataRows.nth(i).locator('.t-cell.g-editable');
      const text = (await cell.textContent())?.trim() ?? '';
      expect(text.length, `row ${i + 1} modifierId cell must not be blank`).toBeGreaterThan(0);

      const box = await cell.boundingBox();
      expect(box, `row ${i + 1} modifierId cell must have a layout box`).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(16);
      expect(box!.width).toBeGreaterThan(40);
    }

    // Header and data cells in the (value) column must align horizontally within 1px
    const headerBox = await page.locator('.g-col-header').first().boundingBox();
    const firstCellBox = await dataRows.first().locator('.t-cell.g-editable').boundingBox();
    expect(headerBox).not.toBeNull();
    expect(firstCellBox).not.toBeNull();
    expect(Math.abs(headerBox!.x - firstCellBox!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(headerBox!.width - firstCellBox!.width)).toBeLessThanOrEqual(1);

    // Verify table-mode ON renders XMLSpy-style "Abc" header, Flip icon (⇆), and tinted header/rowid shading
    await expect(page.locator('.g-col-header .g-col-header-label').first()).toHaveText('Abc');
    const cmbId = (await page
      .locator('.g-row', { has: page.locator('.node-name', { hasText: /^createModifierButtons$/ }) })
      .getAttribute('data-node-id'))!;
    await expect(page.locator(`.g-icon.g-flip[data-parent-node-id="${cmbId}"]`)).toBeVisible();

    const headerBg = await page
      .locator('.g-col-header')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const rowIdBg = await dataRows
      .first()
      .locator('.t-rowid')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const cellBg = await dataRows
      .first()
      .locator('.t-cell.g-editable')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(headerBg, 'table header must be shaded distinctly from data cells').not.toBe(cellBg);
    expect(rowIdBg, 'row-number column must be shaded distinctly from data cells').not.toBe(cellBg);

    // Root <modifierDisplay> layer must show an XMLSpy-style Table Mode OFF (⊞) icon right next to its first body row
    const rootId = (await page.locator('.g-row.r-tree').first().getAttribute('data-node-id'))!;
    const rootTmOff = page.locator(`.g-icon.g-tm-off[data-parent-node-id="${rootId}"]`);
    await expect(rootTmOff).toBeVisible();
    const rootOffBox = await rootTmOff.boundingBox();
    const firstChildRowBox = await page.locator('.grid-root > .g-row.r-attr .c-name, .grid-root > .g-row.r-elem .c-name').first().boundingBox();
    expect(rootOffBox).not.toBeNull();
    expect(firstChildRowBox).not.toBeNull();
    expect(Math.abs(firstChildRowBox!.x - (rootOffBox!.x + rootOffBox!.width))).toBeLessThanOrEqual(12);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_modifiers_display.png'),
      });
    }

    // Switch table-mode OFF on createModifierButtons -> XMLSpy-style stacked cards:
    // each `modifierId <N>` header row is followed by an `Abc <value>` row inside
    // `.g-tree-ladder`, with ⊞ anchored flush-left under `modifierId <1>`.
    await page.locator(`.g-icon.g-tm-on[data-parent-node-id="${cmbId}"]`).click();
    const cmbTmOff = page.locator(`.g-icon.g-tm-off[data-parent-node-id="${cmbId}"]`);
    await expect(cmbTmOff).toBeVisible();

    const ladderHeads = page.locator('.g-tree-ladder .g-row.r-ladder-head');
    const ladderVals = page.locator('.g-tree-ladder .g-row.r-ladder-val');
    expect(await ladderHeads.count()).toBe(count);
    expect(await ladderVals.count()).toBe(count);

    for (let i = 0; i < Math.min(count, 5); i++) {
      await expect(ladderVals.nth(i).locator('.ladder-abc')).toHaveText('Abc');
      const valText = (await ladderVals.nth(i).locator('.ladder-val-text').textContent())?.trim() ?? '';
      expect(valText.length, `tree-ladder modifierId card ${i + 1} value must be visible`).toBeGreaterThan(0);
    }

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_modifiers_tree_mode.png'),
      });
    }

    // Expand timeSeriesModifiersDisplayConfig and verify Table Mode ON aligns its
    // table box at the exact same X column as its Tree Mode OFF children (no shift to left border!).
    const tsConfigRow = page.locator('.g-row.r-tree', {
      has: page.locator('.node-name', { hasText: /^timeSeriesModifiersDisplayConfig$/ }),
    });
    const tsConfigId = (await tsConfigRow.getAttribute('data-node-id'))!;
    await tsConfigRow.locator('.expand-toggle').click();
    const firstTsChildBox = await page
      .locator('.g-row', {
        has: page.locator('.node-name', { hasText: /^showTimeShiftModifierButtons$/ }),
      })
      .locator('.c-name')
      .boundingBox();
    expect(firstTsChildBox).not.toBeNull();

    // Toggle Table Mode ON for timeSeriesModifiersDisplayConfig
    await page.locator(`.g-icon.g-tm-off[data-parent-node-id="${tsConfigId}"]`).click();
    const tsFlipIcon = page.locator(`.g-icon.g-flip[data-parent-node-id="${tsConfigId}"]`);
    const tsTmOnIcon = page.locator(`.g-icon.g-tm-on[data-parent-node-id="${tsConfigId}"]`);
    await expect(tsFlipIcon).toBeVisible();
    await expect(tsTmOnIcon).toBeVisible();

    const tsTableBox = await tsFlipIcon.locator('xpath=ancestor::div[contains(@class,"g-table-box")]').boundingBox();
    expect(tsTableBox).not.toBeNull();
    expect(
      Math.abs(tsTableBox!.x - firstTsChildBox!.x),
      'timeSeriesModifiersDisplayConfig Table Mode ON must stay aligned with its child column, not shift to left border',
    ).toBeLessThanOrEqual(2);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_modifiers_tsconfig_table.png'),
      });
    }

    // Clicking ⊞ on root <modifierDisplay> switches the root container into a 1-row horizontal table with ⊟ and ⇆ Flip
    await rootTmOff.click();
    await expect(page.locator(`.g-icon.g-tm-on[data-parent-node-id="${rootId}"]`)).toBeVisible();
    await expect(page.locator(`.g-icon.g-flip[data-parent-node-id="${rootId}"]`)).toBeVisible();

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_modifiers_root_table.png'),
      });
    }
  });

  test('library.xml: hybrid drill-down aligns column tracks, spans outer cells, and shows mixed-content <price> text', async ({
    page,
  }) => {
    await loadFixture(page, LIBRARY_TREE, 'library.xml');

    // Expand library -> book group
    await page.locator('.g-row.r-tree .expand-toggle').first().click();
    await page
      .locator('.g-row.r-tregion-label', {
        has: page.locator('.node-name', { hasText: /^book$/ }),
      })
      .locator('.expand-toggle')
      .click();

    // Verify all 6 column headers align with row 1 cells within 1px
    const headers = page.locator('.g-col-header');
    const headerCount = await headers.count();
    expect(headerCount).toBe(6);

    const outerBookRows = page.locator('.grid-root > .r-tbox-wrap > .g-table-box > .g-row.r-trow[data-node-id]');
    const row1 = outerBookRows.nth(0);
    const row2 = outerBookRows.nth(1);
    const row1Id = (await row1.getAttribute('data-node-id'))!;
    const row1Cells = row1.locator('.t-cell.g-editable');
    expect(await row1Cells.count()).toBe(6);

    for (let c = 0; c < headerCount; c++) {
      const hBox = await headers.nth(c).boundingBox();
      const cBox = await row1Cells.nth(c).boundingBox();
      expect(hBox).not.toBeNull();
      expect(cBox).not.toBeNull();
      expect(Math.abs(hBox!.x - cBox!.x), `col ${c} left edge mismatch`).toBeLessThanOrEqual(1);
      expect(
        Math.abs(hBox!.width - cBox!.width),
        `col ${c} width mismatch`,
      ).toBeLessThanOrEqual(1);
    }

    // Expand <price> on book[1] -> mixed-content attribute (@currency=USD) AND text (29.99) must both be visible
    await row1.locator('.expand-toggle.cell-toggle').nth(0).click();
    const priceDrill = page.locator(`.g-drill-box[data-parent-row-id="${row1Id}"]`).first();
    await expect(priceDrill).toBeVisible();
    await expect(priceDrill).toContainText('USD');
    await expect(priceDrill).toContainText('29.99');

    // Expand <categories> on book[1] as well -> BOTH drill-boxes must sit side-by-side inside their own column tracks
    await row1.locator('.expand-toggle.cell-toggle').nth(1).click();
    const drills = page.locator(`.g-drill-box[data-parent-row-id="${row1Id}"]`);
    await expect(drills).toHaveCount(2);

    // Also expand nested <category> table inside <categories> drill-box!
    await drills.nth(1).locator('.expand-toggle').first().click();
    await expect(drills.nth(1)).toContainText('Technology');
    await expect(drills.nth(1)).toContainText('Programming');

    const priceBox = await drills.nth(0).boundingBox();
    const catBox = await drills.nth(1).boundingBox();
    const row1TitleBox = await row1Cells.nth(1).boundingBox();
    const row2Box = await row2.locator('.t-rowid').boundingBox();

    expect(priceBox).not.toBeNull();
    expect(catBox).not.toBeNull();
    expect(row1TitleBox).not.toBeNull();
    expect(row2Box).not.toBeNull();

    // Both drill-boxes must share the SAME top Y coordinate (side-by-side in row 2, NOT stacked vertically!)
    expect(Math.abs(priceBox!.y - catBox!.y)).toBeLessThanOrEqual(2);
    // Inner drill-box rows must stay compact (not vertically stretched to match a taller sibling drill-box)
    // and attribute name/value cells must remain vertically aligned.
    const currencyNameBox = await drills.nth(0).locator('.r-attr .c-name').boundingBox();
    const currencyValBox = await drills.nth(0).locator('.r-attr .c-value').boundingBox();
    expect(currencyNameBox).not.toBeNull();
    expect(currencyValBox).not.toBeNull();
    expect(currencyNameBox!.height, 'inner drill-box row must not stretch vertically').toBeLessThanOrEqual(28);
    expect(Math.abs(currencyNameBox!.y - currencyValBox!.y)).toBeLessThanOrEqual(2);

    // Outer spanned title cell must cover from row 1 top through the bottom of the tallest drill-box without overlapping row 2
    const maxDrillBottom = Math.max(priceBox!.y + priceBox!.height, catBox!.y + catBox!.height);
    expect(row1TitleBox!.y + row1TitleBox!.height).toBeGreaterThanOrEqual(maxDrillBottom - 2);
    expect(row2Box!.y).toBeGreaterThanOrEqual(maxDrillBottom - 2);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_library_nested.png'),
      });
    }
  });

  test('wide table drill-box widens outer grid, renders unclipped leaf values, auto-scrolls on expand, and header rename selects & scrolls dropdown to current element', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 620 });
    await page.goto(getHarnessUrl());

    const wideGridsTree = {
      nodeId: '/grids[1]',
      name: 'grids',
      type: 'element',
      value: '',
      line: 1,
      column: 1,
      attributes: [
        { name: 'xmlns', value: 'http://www.wldelft.nl/fews' },
        { name: 'xsi:schemaLocation', value: 'http://www.wldelft.nl/fews http://fews.wldelft.nl/schemas/version1.0/grids.xsd' },
      ],
      isTableCandidate: true,
      isHybridTableCandidate: true,
      siblingIndex: 1,
      siblingCount: 1,
      childCount: 2,
      tableRuns: [
        {
          tag: 'regular',
          attrUnion: ['locationId'],
          childUnion: ['description', 'rows', 'columns', 'geoDatum', 'firstCellCenter', 'xCellSize', 'yCellSize', 'gridCorners'],
        },
      ],
      children: [
        {
          nodeId: '/grids[1]/regular[1]',
          name: 'regular',
          type: 'element',
          value: '',
          line: 4,
          column: 1,
          attributes: [{ name: 'locationId', value: 'AWRA' }],
          isTableCandidate: false,
          isHybridTableCandidate: false,
          siblingIndex: 1,
          siblingCount: 2,
          childCount: 7,
          children: [
            { nodeId: '/grids[1]/regular[1]/description[1]', name: 'description', type: 'element', value: 'Coarse grid for sampling (Water Coach)', line: 5, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[1]/rows[1]', name: 'rows', type: 'element', value: '61', line: 6, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[1]/columns[1]', name: 'columns', type: 'element', value: '62', line: 7, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[1]/geoDatum[1]', name: 'geoDatum', type: 'element', value: 'WGS 1984', line: 8, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            {
              nodeId: '/grids[1]/regular[1]/firstCellCenter[1]',
              name: 'firstCellCenter',
              type: 'element',
              value: '',
              line: 9,
              column: 1,
              attributes: [],
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              childCount: 2,
              children: [
                { nodeId: '/grids[1]/regular[1]/firstCellCenter[1]/x[1]', name: 'x', type: 'element', value: '149.95581', line: 10, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
                { nodeId: '/grids[1]/regular[1]/firstCellCenter[1]/y[1]', name: 'y', type: 'element', value: '-25.30683', line: 11, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
              ],
            },
            { nodeId: '/grids[1]/regular[1]/xCellSize[1]', name: 'xCellSize', type: 'element', value: '0.02026', line: 12, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[1]/yCellSize[1]', name: 'yCellSize', type: 'element', value: '0.01805', line: 13, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
          ],
        },
        {
          nodeId: '/grids[1]/regular[2]',
          name: 'regular',
          type: 'element',
          value: '',
          line: 15,
          column: 1,
          attributes: [{ name: 'locationId', value: 'IMPROVER_Grid' }],
          isTableCandidate: false,
          isHybridTableCandidate: false,
          siblingIndex: 2,
          siblingCount: 2,
          childCount: 5,
          children: [
            { nodeId: '/grids[1]/regular[2]/description[1]', name: 'description', type: 'element', value: 'Grid used for IMPROVER NWP', line: 16, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[2]/rows[1]', name: 'rows', type: 'element', value: '427', line: 17, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[2]/columns[1]', name: 'columns', type: 'element', value: '490', line: 18, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            { nodeId: '/grids[1]/regular[2]/geoDatum[1]', name: 'geoDatum', type: 'element', value: 'EPSG:3577', line: 19, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
            {
              nodeId: '/grids[1]/regular[2]/gridCorners[1]',
              name: 'gridCorners',
              type: 'element',
              value: '',
              line: 20,
              column: 1,
              attributes: [],
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              childCount: 1,
              children: [
                {
                  nodeId: '/grids[1]/regular[2]/gridCorners[1]/upperLeft[1]',
                  name: 'upperLeft',
                  type: 'element',
                  value: '',
                  line: 21,
                  column: 1,
                  attributes: [],
                  isTableCandidate: false,
                  siblingIndex: 1,
                  siblingCount: 1,
                  childCount: 2,
                  children: [
                    { nodeId: '/grids[1]/regular[2]/gridCorners[1]/upperLeft[1]/x[1]', name: 'x', type: 'element', value: '-149.95581', line: 22, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
                    { nodeId: '/grids[1]/regular[2]/gridCorners[1]/upperLeft[1]/y[1]', name: 'y', type: 'element', value: '-25.30683', line: 23, column: 1, attributes: [], children: [], childCount: 0, isTableCandidate: false, siblingIndex: 1, siblingCount: 1 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    await page.evaluate((t) => {
      (window as unknown as { __harness: { loadTree: (x: unknown) => void } }).__harness.loadTree(t);
    }, wideGridsTree);

    // Expand root -> regular table -> gridCorners -> upperLeft
    await page.locator('.g-row[data-node-id="/grids[1]"] .expand-toggle').click();
    await page.locator('.g-row[data-node-id="/grids[1]/regular[1]#group"] .expand-toggle').click();
    await page
      .locator('.expand-toggle[data-node-id="/grids[1]/regular[2]/gridCorners[1]"]')
      .click();
    await page
      .locator('.expand-toggle[data-node-id="/grids[1]/regular[2]/gridCorners[1]/upperLeft[1]"]')
      .click();

    // 1. Outer .grid-root must extend at least to the full right edge of .g-table-box
    const widths = await page.evaluate(() => {
      const rootRect = document.querySelector('.grid-root')!.getBoundingClientRect();
      const tblRect = document.querySelector('.g-table-box')!.getBoundingClientRect();
      const xVal = document.querySelector(
        '.g-row[data-node-id="/grids[1]/regular[2]/gridCorners[1]/upperLeft[1]/x[1]"] > .c-value',
      ) as HTMLElement;
      const container = document.getElementById('grid-container')!;
      return {
        rootRight: rootRect.right,
        tblRight: tblRect.right,
        xValScrollW: xVal.scrollWidth,
        xValClientW: xVal.clientWidth,
        scrollLeft: container.scrollLeft,
      };
    });
    expect(widths.rootRight).toBeGreaterThanOrEqual(widths.tblRight - 2);
    expect(widths.xValScrollW).toBeLessThanOrEqual(widths.xValClientW + 2);
    expect(widths.scrollLeft).toBeGreaterThan(0);

    // 2. Double-clicking header `firstCellCenter` highlights & scrolls rename dropdown to `firstCellCenter`
    const fccHeader = page.locator('.g-col-header', { hasText: 'firstCellCenter' }).first();
    await fccHeader.scrollIntoViewIfNeeded();
    await fccHeader.dblclick();
    await page.evaluate(() => {
      const h = (
        window as unknown as {
          __harness: { setRenameSchemaHints: (r: string, c: string, s: string[]) => void };
        }
      ).__harness;
      h.setRenameSchemaHints('/grids[1]', '/grids[1]#col/firstCellCenter', [
        'description',
        'rows',
        'columns',
        'geoDatum',
        'projectionFile',
        'polarStereographic',
        'rotatedNorthPole',
        'rotatedSouthPole',
        'lambertConformalConic',
        'albersEqualArea',
        'firstCellCenter',
        'xCellSize',
        'yCellSize',
        'gridCorners',
      ]);
    });

    const activeOpt = page.locator('.g-enum-option.active');
    await expect(activeOpt).toHaveText('firstCellCenter');
    const popupVis = await page.evaluate(() => {
      const popup = document.querySelector('.g-enum-popup') as HTMLElement;
      const active = popup.querySelector('.g-enum-option.active') as HTMLElement;
      const pRect = popup.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      return {
        scrollTop: popup.scrollTop,
        visibleInPopup: aRect.top >= pRect.top - 1 && aRect.bottom <= pRect.bottom + 1,
      };
    });
    expect(popupVis.scrollTop).toBeGreaterThan(0);
    expect(popupVis.visibleInPopup).toBe(true);
  });
});
