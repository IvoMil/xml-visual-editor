import { test, expect } from '@playwright/test';
import { GridTreeNodeData } from '../../grid-view/grid-view-types';
import { getHarnessUrl } from './fixtures';

const GRIDS_FIXTURE: GridTreeNodeData = {
  nodeId: '/grids',
  name: 'grids',
  type: 'element',
  value: '',
  line: 1,
  column: 0,
  childCount: 4,
  isTableCandidate: false,
  isHybridTableCandidate: true,
  siblingIndex: 1,
  siblingCount: 1,
  attributes: [{ name: 'xmlns', value: 'http://www.wldelft.nl/fews' }],
  tableRuns: [
    {
      tag: 'regular',
      attrUnion: ['locationId'],
      childUnion: ['description', 'rows', 'columns', 'geoDatum', 'firstCellCenter'],
    },
  ],
  children: [
    {
      nodeId: '/grids/regular[1]',
      name: 'regular',
      type: 'element',
      value: '',
      line: 3,
      column: 2,
      childCount: 4,
      isTableCandidate: false,
      isHybridTableCandidate: true,
      siblingIndex: 1,
      siblingCount: 3,
      attributes: [{ name: 'locationId', value: 'a' }],
      children: [
        { nodeId: '/grids/regular[1]/rows', name: 'rows', type: 'element', value: '0', line: 4, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[1]/columns', name: 'columns', type: 'element', value: '0', line: 5, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[1]/geoDatum', name: 'geoDatum', type: 'element', value: 'WGS 1984', line: 6, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        {
          nodeId: '/grids/regular[1]/firstCellCenter',
          name: 'firstCellCenter',
          type: 'element',
          value: '',
          line: 7,
          column: 4,
          childCount: 2,
          isTableCandidate: false,
          isHybridTableCandidate: false,
          siblingIndex: 1,
          siblingCount: 1,
          attributes: [],
          children: [
            { nodeId: '/grids/regular[1]/firstCellCenter/x', name: 'x', type: 'element', value: '0.0', line: 8, column: 6, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
            { nodeId: '/grids/regular[1]/firstCellCenter/y', name: 'y', type: 'element', value: '0.0', line: 9, column: 6, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
          ],
        },
      ],
    },
    {
      nodeId: '/grids/regular[2]',
      name: 'regular',
      type: 'element',
      value: '',
      line: 11,
      column: 2,
      childCount: 5,
      isTableCandidate: false,
      isHybridTableCandidate: true,
      siblingIndex: 2,
      siblingCount: 3,
      attributes: [{ name: 'locationId', value: 'AWRA' }],
      children: [
        { nodeId: '/grids/regular[2]/#comment[1]', name: '', type: 'comment', value: 'comment', line: 12, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[2]/description', name: 'description', type: 'element', value: 'AWRA Grid', line: 13, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[2]/rows', name: 'rows', type: 'element', value: '61', line: 14, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[2]/#comment[2]', name: '', type: 'comment', value: 'second comment', line: 15, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[2]/columns', name: 'columns', type: 'element', value: '61', line: 16, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[2]/geoDatum', name: 'geoDatum', type: 'element', value: 'EPSG:3577', line: 16, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
      ],
    },
    {
      nodeId: '/grids/regular[3]',
      name: 'regular',
      type: 'element',
      value: '',
      line: 18,
      column: 2,
      childCount: 4,
      isTableCandidate: false,
      isHybridTableCandidate: true,
      siblingIndex: 3,
      siblingCount: 3,
      attributes: [{ name: 'locationId', value: 'SeqGrid' }],
      children: [
        { nodeId: '/grids/regular[3]/description', name: 'description', type: 'element', value: 'Fine grid', line: 19, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[3]/rows', name: 'rows', type: 'element', value: '185', line: 20, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[3]/columns', name: 'columns', type: 'element', value: '140', line: 21, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
        { nodeId: '/grids/regular[3]/geoDatum', name: 'geoDatum', type: 'element', value: 'WGS 1984 Radians', line: 22, column: 4, childCount: 0, isTableCandidate: false, isHybridTableCandidate: false, siblingIndex: 1, siblingCount: 1, attributes: [], children: [] },
      ],
    },
  ],
  preRootComments: [
    {
      nodeId: '/#comment[1]',
      name: '',
      type: 'comment',
      value: 'Top header comment',
      line: 0,
      column: 0,
      childCount: 0,
      isTableCandidate: false,
      isHybridTableCandidate: false,
      siblingIndex: 1,
      siblingCount: 1,
      attributes: [],
      children: [],
    },
  ],
  postRootComments: [],
};

test.describe('Grid View — Comments Column, Column Order, Expand/Collapse, Enum Match & Multi-Row Move', () => {
  test('renders XML-ordered columns with inline <!-- comment column and supports Ctrl+K Insert Comment', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 600 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), GRIDS_FIXTURE);

    await page.locator('.expand-toggle[data-node-id="/grids"]').click();
    await page.locator('.expand-toggle[data-node-id="/grids/regular[1]#group"]').click();

    // Verify header order places BOTH <!-- columns in exact XML child order (before description AND before columns)
    const headers = await page
      .locator('.g-table-box .g-col-header .g-col-header-label')
      .allTextContents();
    expect(headers).toEqual([
      '= locationId',
      '<!--',
      '<> description',
      '<> rows',
      '<!--',
      '<> columns',
      '<> geoDatum',
      '<> firstCellCenter',
    ]);

    // Row-internal comments must NOT appear as full-width .r-comment rows inside .g-table-box
    await expect(page.locator('.g-table-box .r-comment')).toHaveCount(0);

    // Verify BOTH green comment cells in row 2 are visible and editable independently
    const cmCell1 = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell-comment[data-cell-column-id="/grids#col/#comment@description"]',
    );
    const cmCell2 = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell-comment[data-cell-column-id="/grids#col/#comment@columns"]',
    );
    await expect(cmCell1).toHaveText('comment');
    await expect(cmCell2).toHaveText('second comment');
    await cmCell2.dblclick();
    await expect(page.locator('.g-inline-input')).toHaveValue('second comment');
    await page.locator('.g-inline-input').fill('edited second');
    await page.keyboard.press('Enter');
    await expect(cmCell2).toHaveText('edited second');
    await expect(cmCell1).toHaveText('comment');

    // Ctrl+K on description cell emits insertComment targeting that row + column
    await page.evaluate(() => window.__harness.clearMessages());
    const descCell = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell[data-cell-column-id="/grids#col/description"]',
    );
    await descCell.click();
    await page.keyboard.press('Control+k');
    const msgs = await page.evaluate(() => window.__harness.getMessages());
    const insMsg = msgs.find((m) => m.type === 'insertComment') as
      | { targetRowNodeId?: string; targetColumnId?: string }
      | undefined;
    expect(insMsg).toBeDefined();
    expect(insMsg?.targetRowNodeId).toBe('/grids/regular[2]');
    expect(insMsg?.targetColumnId).toBe('/grids#col/description');

    // Capture visual snapshot for inspection
    if (process.env.CAPTURE_GRID_POLISH_SHOT) {
      await page.screenshot({ path: process.env.CAPTURE_GRID_POLISH_SHOT });
    }
  });

  test('tree comment rows are selectable, editable, and deletable, and Expand Fully / Collapse Unselected work', async ({
    page,
  }) => {
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), GRIDS_FIXTURE);

    // Tree comment row can be clicked (selected), edited on dblclick, and deleted via Del
    const topComment = page.locator('.g-row.r-comment[data-node-id="/#comment[1]"]');
    await topComment.click();
    await expect(topComment).toHaveClass(/selected/);

    await topComment.locator('.c-comment').dblclick();
    await expect(page.locator('.g-inline-input')).toHaveValue('Top header comment');
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.__harness.clearMessages());
    await page.keyboard.press('Delete');
    const delMsgs = await page.evaluate(() => window.__harness.getMessages());
    const delReq = delMsgs.find((m) => m.type === 'deleteSelection') as
      | { rowNodeIds?: string[] }
      | undefined;
    expect(delReq?.rowNodeIds).toContain('/#comment[1]');

    // Toolbar Expand Fully expands root, table group, AND nested firstCellCenter drill-box
    await page.locator('.g-row[data-node-id="/grids"] > .c-name').click();
    await page.locator('[data-tb-action="expand-fully"]').click();
    await expect(page.locator('.g-drill-box')).toBeVisible();

    // Select only regular[1] and click Collapse Unselected -> firstCellCenter collapses while regular stays open
    await page.locator('.g-row[data-node-id="/grids/regular[1]"] .t-rowid').click();
    await page.locator('[data-tb-action="collapse-unselected"]').click();
    await expect(page.locator('.g-drill-box')).toHaveCount(0);
    await expect(page.locator('.g-row[data-node-id="/grids/regular[1]"]')).toBeVisible();
  });

  test('enum dropdown matches existing value and never pre-selects item 0 for unmatched values', async ({
    page,
  }) => {
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), GRIDS_FIXTURE);

    await page.locator('.expand-toggle[data-node-id="/grids"]').click();
    await page.locator('.expand-toggle[data-node-id="/grids/regular[1]#group"]').click();

    const enumList = ['WGS 1984', 'WGS 1984 Radians', 'TWD 1967', 'TWD 1997'];
    await page.evaluate(
      (vals) => {
        window.__harness.setCellSchemaHints('/grids/regular[2]', '/grids#col/geoDatum', vals);
        window.__harness.setCellSchemaHints('/grids/regular[3]', '/grids#col/geoDatum', vals);
      },
      enumList,
    );

    // Unmatched existing value (EPSG:3577): no option highlighted, Enter preserves EPSG:3577!
    const epsgCell = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell[data-cell-column-id="/grids#col/geoDatum"]',
    );
    await epsgCell.dblclick();
    await expect(page.locator('.g-enum-popup')).toBeVisible();
    await expect(page.locator('.g-enum-option.active')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(epsgCell).toHaveText('EPSG:3577');

    // Matched existing value (WGS 1984 Radians): exact option is pre-highlighted!
    const radCell = page.locator(
      '.g-row[data-node-id="/grids/regular[3]"] .t-cell[data-cell-column-id="/grids#col/geoDatum"]',
    );
    await radCell.dblclick();
    await expect(page.locator('.g-enum-option.active')).toHaveText('WGS 1984 Radians');
    await page.keyboard.press('Escape');
  });

  test('multi-row Alt+Up and Alt+Down work cleanly even when selected bottom-to-top', async ({
    page,
  }) => {
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), GRIDS_FIXTURE);

    await page.locator('.expand-toggle[data-node-id="/grids"]').click();
    await page.locator('.expand-toggle[data-node-id="/grids/regular[1]#group"]').click();

    // Select row 3 first, then Shift+Click row 2 (reverse click order!)
    await page.locator('.g-row[data-node-id="/grids/regular[3]"] .t-rowid').click();
    await page
      .locator('.g-row[data-node-id="/grids/regular[2]"] .t-rowid')
      .click({ modifiers: ['Shift'] });

    await page.evaluate(() => window.__harness.clearMessages());
    await page.keyboard.press('Alt+ArrowUp');
    const msgs = await page.evaluate(() => window.__harness.getMessages());
    const moveMsg = msgs.find((m) => m.type === 'moveNodes') as
      | { sourceNodeIds?: string[]; targetNodeId?: string; position?: string }
      | undefined;
    expect(moveMsg).toBeDefined();
    expect(moveMsg?.sourceNodeIds).toEqual(['/grids/regular[2]', '/grids/regular[3]']);
    expect(moveMsg?.targetNodeId).toBe('/grids/regular[1]');
    expect(moveMsg?.position).toBe('before');
  });

  test('selectNode from Text View auto-expands ancestors/table group and focuses exact element or attribute cell', async ({
    page,
  }) => {
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), GRIDS_FIXTURE);

    // Tree starts collapsed — sending selectNode for a nested element auto-expands & focuses that exact cell!
    await page.evaluate(() => window.__harness.selectNode('/grids[1]/regular[2]/description[1]'));
    const descCell = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell[data-cell-column-id="/grids#col/description"]',
    );
    await expect(descCell).toBeVisible();
    await expect(descCell).toHaveClass(/cell-focused/);

    // Sending selectNode for an attribute focuses that exact attribute column cell!
    await page.evaluate(() => window.__harness.selectNode('/grids[1]/regular[2]/@locationId'));
    const attrCell = page.locator(
      '.g-row[data-node-id="/grids/regular[2]"] .t-cell[data-cell-column-id="/grids#col/@locationId"]',
    );
    await expect(attrCell).toHaveClass(/cell-focused/);
  });
});
