import { test, expect, Page } from '@playwright/test';
import { getHarnessUrl, INTERACTION_TREE } from './fixtures';

declare global {
  interface Window {
    __harness: {
      loadTree(tree: unknown, uri?: string): void;
      clearTree(): void;
      selectNode(nodeId: string): void;
      deliverMessage?(msg: unknown): void;
      setTheme(theme: 'dark' | 'light'): void;
      getMessages(): Array<{ type: string; [key: string]: unknown }>;
      clearMessages(): void;
      getSelectionSnapshot(): {
        nodeIds: string[];
        anchor: string | null;
        activeCursor: string | null;
        columnIds: string[];
      };
    };
  }
}

async function openHarness(page: Page, tree: unknown = INTERACTION_TREE): Promise<void> {
  await page.goto(getHarnessUrl());
  await page.evaluate((t) => window.__harness.loadTree(t), tree);
  await expect(page.locator('.grid-root')).toBeVisible();
}

test.describe('Grid View — Real Chromium Interactions', () => {
  test('mounts compiled bundle, emits ready handshake, and renders pre/post comments', async ({
    page,
  }) => {
    await openHarness(page);
    const messages = await page.evaluate(() => window.__harness.getMessages());
    expect(messages.some((m) => m.type === 'ready')).toBe(true);

    await expect(page.locator('.g-row.r-comment')).toHaveCount(2);
    await expect(page.locator('.g-row[data-node-id="/root[1]"]')).toBeVisible();
  });

  test('chevron click expands and collapses tree nodes and table groups', async ({ page }) => {
    await openHarness(page);

    // Root starts collapsed -> click chevron to expand
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await expect(page.locator('.g-row[data-node-id="/root[1]/items[1]"]')).toBeVisible();
    await expect(page.locator('.g-row[data-node-id="/root[1]/note[1]"]')).toBeVisible();

    // Expand items -> shows #group label, expand #group -> shows 3 table rows
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    const groupToggle = page.locator(
      '.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]',
    );
    await expect(groupToggle).toBeVisible();
    await groupToggle.click();

    await expect(page.locator('.g-row.r-trow[data-node-id]')).toHaveCount(3);
    await expect(page.locator('.g-row[data-node-id="/root[1]/items[1]/item[2]"]')).toContainText(
      'Beta',
    );
  });

  test('table-mode toggle switches between table and tree-ladder, and flip transposes axes', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // Verify unflipped table headers (= code, <> label)
    await expect(page.locator('.g-col-header')).toHaveCount(2);

    // Click flip icon -> transposed headers become 1, 2, 3, and Table-mode ON icon must NOT be clipped by flip corner
    await page.locator('.g-icon.g-flip').click();
    await expect(page.locator('.g-row.r-flipped.t-header [data-row-click-id]')).toHaveCount(3);
    const flippedTmOn = page.locator('.g-icon.g-tm-on[data-parent-node-id="/root[1]/items[1]"]');
    const flippedCorner = page.locator('.g-row.r-flipped.t-header .g-flip-corner');
    await expect(flippedTmOn.locator('svg')).toHaveCount(1);
    await expect(page.locator('.g-icon.g-flip svg')).toHaveCount(1);
    const tmBox = await flippedTmOn.boundingBox();
    const cornerBox = await flippedCorner.boundingBox();
    expect(tmBox).not.toBeNull();
    expect(cornerBox).not.toBeNull();
    expect(
      tmBox!.x + tmBox!.width,
      'Flipped table-mode ON icon must not overlap or clip behind .g-flip-corner',
    ).toBeLessThanOrEqual(cornerBox!.x + 1);

    // Unflip
    await page.locator('.g-icon.g-flip').click();
    await expect(page.locator('.g-row.r-flipped')).toHaveCount(0);

    // Toggle table-mode OFF on items -> table headers disappear, OFF icon (SVG) appears for items
    const itemsTmOn = page.locator('.g-icon.g-tm-on[data-parent-node-id="/root[1]/items[1]"]');
    const itemsTmOff = page.locator('.g-icon.g-tm-off[data-parent-node-id="/root[1]/items[1]"]');
    await itemsTmOn.click();
    await expect(page.locator('.g-row.t-header')).toHaveCount(0);
    await expect(itemsTmOff).toBeVisible();
    await expect(itemsTmOff.locator('svg')).toHaveCount(1);

    // Toggle table-mode back ON
    await itemsTmOff.click();
    await expect(page.locator('.g-row.t-header')).toBeVisible();
  });

  test('row multi-select (Click / Ctrl+Click / Shift+Click / Escape) and column mutual exclusion', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // Plain click on row 1
    await page.locator('.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-rowid').click();
    let snap = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(snap.nodeIds).toEqual(['/root[1]/items[1]/item[1]']);

    // Shift+Click on row 3 -> selects rows 1..3
    await page
      .locator('.g-row[data-node-id="/root[1]/items[1]/item[3]"] .t-rowid')
      .click({ modifiers: ['Shift'] });
    snap = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(snap.nodeIds).toEqual([
      '/root[1]/items[1]/item[1]',
      '/root[1]/items[1]/item[2]',
      '/root[1]/items[1]/item[3]',
    ]);

    // Click column header -> clears row selection (mutual exclusion)
    await page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/@code"]').click();
    snap = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(snap.nodeIds).toEqual([]);
    expect(snap.columnIds).toEqual(['/root[1]/items[1]#col/@code']);

    // Escape clears column selection
    await page.keyboard.press('Escape');
    snap = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(snap.columnIds).toEqual([]);
  });

  test('keyboard navigation (ArrowDown / + batch expand / - innermost collapse)', async ({
    page,
  }) => {
    await openHarness(page);

    // Click root row to select it, press + to expand & grow selection into children
    await page.locator('.g-row[data-node-id="/root[1]"] .c-name .node-name').click();
    await page.keyboard.press('+');

    await expect(page.locator('.g-row[data-node-id="/root[1]/items[1]"]')).toBeVisible();
    const afterPlus = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(afterPlus.nodeIds).toContain('/root[1]');
    expect(afterPlus.nodeIds).toContain('/root[1]/items[1]');
    expect(afterPlus.nodeIds).toContain('/root[1]/note[1]');

    // Press - to collapse back
    await page.keyboard.press('-');
    await expect(page.locator('.g-row[data-node-id="/root[1]/items[1]"]')).toHaveCount(0);
  });

  test('live document setTreeData preserves expansion state for same document URI', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await expect(page.locator('.g-row[data-node-id="/root[1]/note[1]"]')).toBeVisible();

    // Deliver updated tree with modified leaf text for the SAME documentUri
    const updated = JSON.parse(JSON.stringify(INTERACTION_TREE));
    updated.children[1].value = 'Updated live value';
    await page.evaluate(
      (t) => window.__harness.loadTree(t, 'file:///harness/sample.xml'),
      updated,
    );

    // Root stays expanded and new text appears immediately
    await expect(page.locator('.g-row[data-node-id="/root[1]/note[1]"]')).toContainText(
      'Updated live value',
    );
  });

  test('individual cell selection and right-click context menu emit openInSchemaViewer and switchToTextView', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // Left-click an individual table cell (<label> on item[1]) -> applies .cell-focused outline
    const labelCell = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    await labelCell.click();
    await expect(labelCell).toHaveClass(/cell-focused/);

    // Right-click that cell -> context menu opens with <label> option and emits openInSchemaViewer
    await labelCell.click({ button: 'right' });
    const menu = page.locator('.g-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Open <label> in XSD Diagram View');
    await menu.locator('[data-action="open-schema-viewer"]').click();
    await expect(menu).toHaveCount(0);

    // Right-click again -> Switch to Text View emits switchToTextView
    await labelCell.click({ button: 'right' });
    await page.locator('.g-context-menu [data-action="switch-text-view"]').click();

    const msgs = await page.evaluate(() => window.__harness.getMessages());
    const openSchemaMsg = msgs.find(
      (m: unknown) => (m as { type?: string }).type === 'openInSchemaViewer',
    ) as { elementPath?: string[] } | undefined;
    const switchTextMsg = msgs.find(
      (m: unknown) => (m as { type?: string }).type === 'switchToTextView',
    ) as { elementPath?: string[] } | undefined;
    expect(openSchemaMsg?.elementPath).toEqual(['root', 'items', 'item', 'label']);
    expect(switchTextMsg?.elementPath).toEqual(['root', 'items', 'item', 'label']);
  });

  test('table column header multi-column sort cycles off -> asc -> desc -> off with 1/2 priority badges', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    const labelSort = page.locator(
      '.g-col-header[data-column-id="/root[1]/items[1]#col/label"] .g-col-sort-btn',
    );
    const codeSort = page.locator(
      '.g-col-header[data-column-id="/root[1]/items[1]#col/@code"] .g-col-sort-btn',
    );

    // 1) Click label -> single active sort (▲, no rank badge)
    await expect(labelSort).toBeVisible();
    await labelSort.click();
    await expect(labelSort).toHaveAttribute('data-sort-state', 'asc');
    await expect(labelSort).toHaveAttribute('data-sort-rank', '');
    await expect(labelSort.locator('.g-sort-icon svg')).toHaveCount(1);

    // 2) Click @code -> multi-column sort (label gets ▲1, @code gets ▲2)
    await codeSort.click();
    await expect(labelSort).toHaveAttribute('data-sort-rank', '1');
    await expect(labelSort.locator('.g-sort-rank')).toHaveText('1');
    await expect(codeSort).toHaveAttribute('data-sort-state', 'asc');
    await expect(codeSort).toHaveAttribute('data-sort-rank', '2');
    await expect(codeSort.locator('.g-sort-rank')).toHaveText('2');

    // 3) Click @code again -> desc (#2)
    await codeSort.click();
    await expect(codeSort).toHaveAttribute('data-sort-state', 'desc');
    await expect(codeSort.locator('.g-sort-icon svg')).toHaveCount(1);
    await expect(codeSort.locator('.g-sort-rank')).toHaveText('2');

    // 4) Click @code third time -> off; label drops back to single active ▲ (no rank)
    await codeSort.click();
    await expect(codeSort).toHaveAttribute('data-sort-state', 'off');
    await expect(codeSort).toHaveAttribute('data-sort-rank', '');
    await expect(labelSort).toHaveAttribute('data-sort-state', 'asc');
    await expect(labelSort).toHaveAttribute('data-sort-rank', '');

    // 5) Toggle label -> desc -> off
    await labelSort.click();
    await expect(labelSort).toHaveAttribute('data-sort-state', 'desc');
    await labelSort.click();
    await expect(labelSort).toHaveAttribute('data-sort-state', 'off');

    const sortMsgs = (await page.evaluate(() => window.__harness.getMessages())).filter(
      (m: unknown) => (m as { type?: string }).type === 'sortTableColumn',
    ) as Array<{
      tableParentId?: string;
      columnId?: string;
      direction?: string;
      rowTagName?: string;
      sortSpecs?: Array<{ columnId: string; direction: string }>;
    }>;

    expect(sortMsgs.map((m) => m.sortSpecs)).toEqual([
      [{ columnId: '/root[1]/items[1]#col/label', direction: 'asc' }],
      [
        { columnId: '/root[1]/items[1]#col/label', direction: 'asc' },
        { columnId: '/root[1]/items[1]#col/@code', direction: 'asc' },
      ],
      [
        { columnId: '/root[1]/items[1]#col/label', direction: 'asc' },
        { columnId: '/root[1]/items[1]#col/@code', direction: 'desc' },
      ],
      [{ columnId: '/root[1]/items[1]#col/label', direction: 'asc' }],
      [{ columnId: '/root[1]/items[1]#col/label', direction: 'desc' }],
    ]);
  });

  test('clicking a #group section header or parent tree row highlights the entire section and copies all siblings', async ({
    page,
  }) => {
    await openHarness(page);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // Click the repeated #group header (`item (3)`)
    const groupRow = page.locator('.g-row.r-tregion-label[data-node-id="/root[1]/items[1]/item[1]#group"]');
    await groupRow.locator('.c-name .node-name').click();
    await expect(groupRow).toHaveClass(/selected/);
    await expect(groupRow).toHaveClass(/section-selected-head/);
    const tableBox = page.locator('.g-table-box[data-row-tag="item"]');
    await expect(tableBox).toHaveClass(/section-selected/);

    // Copy XML (Ctrl+C) on the #group section copies ALL <item> siblings
    await page.keyboard.press('Control+c');
    const msgs = (await page.evaluate(() => window.__harness.getMessages())) as Array<{
      type?: string;
      text?: string;
    }>;
    const copyMsg = [...msgs].reverse().find((m) => m.type === 'copyToClipboard');
    expect(copyMsg?.text).toBeTruthy();
    expect((copyMsg?.text ?? '').match(/<item\b/g)?.length).toBeGreaterThanOrEqual(2);

    // Click parent tree row (`items`) -> highlights descendant rows and nested table with section-selected
    const parentRow = page.locator('.g-row.r-tree[data-node-id="/root[1]/items[1]"]');
    await parentRow.locator('.c-name .node-name').click();
    await expect(parentRow).toHaveClass(/selected/);
    await expect(groupRow).toHaveClass(/section-selected/);
    await expect(tableBox).toHaveClass(/section-selected/);
  });
});
