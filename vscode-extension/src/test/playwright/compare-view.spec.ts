import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import type { GridTreeNodeData } from '../../grid-view/grid-view-types';
import {
  DEFAULT_XML_COMPARE_SETTINGS,
  type CompareSessionState,
} from '../../shared-protocol/compare-protocol';

function getCompareHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'compare-view.html'),
  ).toString();
}

function makeGridTree(rowsVal: string, locId: string, row2Cols = '62'): GridTreeNodeData {
  return {
    nodeId: '/grids',
    name: 'grids',
    type: 'element',
    value: '',
    line: 1,
    column: 1,
    childCount: 2,
    isTableCandidate: false,
    isHybridTableCandidate: false,
    siblingIndex: 0,
    siblingCount: 1,
    attributes: [],
    tableRuns: [{ tag: 'regular', attrUnion: ['locationId'], childUnion: ['rows', 'columns'] }],
    children: [
      {
        nodeId: '/grids/regular[1]',
        name: 'regular',
        type: 'element',
        value: '',
        line: 2,
        column: 3,
        childCount: 2,
        isTableCandidate: true,
        isHybridTableCandidate: true,
        siblingIndex: 1,
        siblingCount: 2,
        attributes: [{ name: 'locationId', value: locId }],
        children: [
          {
            nodeId: '/grids/regular[1]/rows',
            name: 'rows',
            type: 'element',
            value: rowsVal,
            line: 3,
            column: 5,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
          {
            nodeId: '/grids/regular[1]/columns',
            name: 'columns',
            type: 'element',
            value: '62',
            line: 4,
            column: 5,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
        ],
      },
      {
        nodeId: '/grids/regular[2]',
        name: 'regular',
        type: 'element',
        value: '',
        line: 6,
        column: 3,
        childCount: 2,
        isTableCandidate: true,
        isHybridTableCandidate: true,
        siblingIndex: 2,
        siblingCount: 2,
        attributes: [{ name: 'locationId', value: 'AWRA' }],
        children: [
          {
            nodeId: '/grids/regular[2]/rows',
            name: 'rows',
            type: 'element',
            value: '61',
            line: 7,
            column: 5,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
          {
            nodeId: '/grids/regular[2]/columns',
            name: 'columns',
            type: 'element',
            value: row2Cols,
            line: 8,
            column: 5,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
        ],
      },
    ],
  };
}

const SAMPLE_GRID_STATE: CompareSessionState = {
  leftLabel: 'Grids.xml',
  rightLabel: 'Grids2.xml',
  leftPath: 'C:\\sample\\Grids.xml',
  rightPath: 'C:\\sample\\Grids2.xml',
  leftReadOnly: false,
  rightReadOnly: false,
  canUndo: true,
  settings: { ...DEFAULT_XML_COMPARE_SETTINGS, viewMode: 'grid' },
  showSettingsModal: false,
  isInitialSetup: false,
  loading: false,
  gridRows: [],
  leftGridTree: makeGridTree('0', 'a', '62'),
  rightGridTree: makeGridTree('12', 'b', '99'),
  diffs: [
    {
      diffIndex: 0,
      kind: 'modified',
      nodeKind: 'attribute',
      path: '/grids/regular[1]/@locationId',
      leftNodeId: '/grids/regular[1]',
      rightNodeId: '/grids/regular[1]',
      leftParentId: '/grids',
      rightParentId: '/grids',
      attrName: 'locationId',
      leftInsertPos: -1,
      rightInsertPos: -1,
      leftValue: 'a',
      rightValue: 'b',
      leftXml: '',
      rightXml: '',
      leftLine: 2,
      rightLine: 2,
      gridRowIndex: 1,
    },
    {
      diffIndex: 1,
      kind: 'modified',
      nodeKind: 'element',
      path: '/grids/regular[1]/rows',
      leftNodeId: '/grids/regular[1]/rows',
      rightNodeId: '/grids/regular[1]/rows',
      leftParentId: '/grids/regular[1]',
      rightParentId: '/grids/regular[1]',
      attrName: '',
      leftInsertPos: -1,
      rightInsertPos: -1,
      leftValue: '0',
      rightValue: '12',
      leftXml: '<rows>0</rows>',
      rightXml: '<rows>12</rows>',
      leftLine: 3,
      rightLine: 3,
      gridRowIndex: 2,
    },
    {
      diffIndex: 2,
      kind: 'modified',
      nodeKind: 'element',
      path: '/grids/regular[2]/columns',
      leftNodeId: '/grids/regular[2]/columns',
      rightNodeId: '/grids/regular[2]/columns',
      leftParentId: '/grids/regular[2]',
      rightParentId: '/grids/regular[2]',
      attrName: '',
      leftInsertPos: -1,
      rightInsertPos: -1,
      leftValue: '62',
      rightValue: '99',
      leftXml: '<columns>62</columns>',
      rightXml: '<columns>99</columns>',
      leftLine: 8,
      rightLine: 8,
      gridRowIndex: 5,
    },
  ],
  leftText: '<grids>\n  <regular locationId="a">\n    <rows>0</rows>\n    <columns>62</columns>\n  </regular>\n</grids>',
  rightText: '<grids>\n  <regular locationId="b">\n    <rows>12</rows>\n    <columns>62</columns>\n  </regular>\n</grids>',
  activeDiffIndex: 0,
};

test.describe('XML Compare & Merge View (Real Grid Compare + Total Commander Controls)', () => {
  test('renders real side-by-side Grid View tables, starts read-only until Edit mode, and supports swap/file-pick/batch-copy/undo', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 760 });
    await page.goto(getCompareHarnessUrl());
    await page.waitForFunction(() => {
      const h = (
        window as unknown as {
          __xveCompareHarness?: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__xveCompareHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });

    await page.evaluate((st) => {
      (
        window as unknown as { __xveCompareHarness: { deliver: (m: unknown) => void } }
      ).__xveCompareHarness.deliver({ type: 'setState', state: st });
    }, SAMPLE_GRID_STATE);

    // Real side-by-side Grid View tables rendered on BOTH sides; all 3 diff cells highlighted
    await expect(page.getByTestId('compare-grid-left').locator('.g-table-box')).toBeVisible();
    await expect(page.getByTestId('compare-grid-right').locator('.g-table-box')).toBeVisible();
    await expect(page.getByTestId('compare-grid-left').locator('.cmp-g-modified')).toHaveCount(3);
    // Block 1 (regular[1]: locationId + rows) has active highlight on both cells
    await expect(page.getByTestId('compare-grid-left').locator('.cmp-g-active')).toHaveCount(2);
    await expect(page.getByTestId('diff-counter')).toHaveText('Diff 1 / 2');

    // Clicking Next difference moves .cmp-g-active to Block 2 (regular[2]/columns)
    await page.getByTestId('btn-diff-next').click();
    await expect(page.getByTestId('diff-counter')).toHaveText('Diff 2 / 2');
    await expect(page.getByTestId('compare-grid-left').locator('.cmp-g-active')).toHaveCount(1);
    await expect(
      page
        .getByTestId('compare-grid-left')
        .locator('.g-row[data-node-id="/grids/regular[2]"] .t-cell[data-cell-column-id="/grids#col/columns"]'),
    ).toHaveClass(/cmp-g-active/);

    // Step back to Block 1 before testing batch copy
    await page.getByTestId('btn-diff-prev').click();
    await expect(page.getByTestId('diff-counter')).toHaveText('Diff 1 / 2');
    await expect(page.getByTestId('inline-compare-settings')).toBeVisible();

    // Edit mode is OFF by default -> Copy -> / Copy <- / Undo are hidden
    await expect(page.getByTestId('edit-mode-actions')).toHaveCount(0);
    await page.getByTestId('btn-edit-mode').click();
    await expect(page.getByTestId('edit-mode-actions')).toBeVisible();
    await expect(page.getByTestId('btn-copy-right')).toBeEnabled();
    await expect(page.getByTestId('btn-copy-left')).toBeEnabled();
    await expect(page.getByTestId('btn-undo-merge')).toBeEnabled();

    // Copy -> merges the entire connected block (both diffIndex 0 & 1), plus Undo, Swap <<>>, and >> file pickers
    await page.getByTestId('btn-copy-right').click();
    await page.getByTestId('btn-undo-merge').click();
    await page.getByTestId('btn-swap-sides').click();
    await page.getByTestId('btn-pick-left').click();
    await page.getByTestId('btn-pick-right').click();

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __xveCompareHarness: { getOutgoingMessages: () => Array<Record<string, unknown>> };
        }
      ).__xveCompareHarness.getOutgoingMessages(),
    );
    expect(
      msgs.some(
        (m) =>
          m.type === 'mergeDiffBatch' &&
          m.direction === 'leftToRight' &&
          JSON.stringify(m.diffIndices) === '[0,1]',
      ),
    ).toBe(true);
    expect(msgs.some((m) => m.type === 'undoMerge')).toBe(true);
    expect(msgs.some((m) => m.type === 'swapSides')).toBe(true);
    expect(msgs.some((m) => m.type === 'selectFile' && m.side === 'left')).toBe(true);
    expect(msgs.some((m) => m.type === 'selectFile' && m.side === 'right')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Text compare selects connected diff blocks and allows manual Shift+Click partial line copy', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 760 });
    await page.goto(getCompareHarnessUrl());
    await page.waitForFunction(() => Boolean((window as unknown as { __xveCompareHarness?: unknown }).__xveCompareHarness));

    const textState: CompareSessionState = {
      ...SAMPLE_GRID_STATE,
      leftReadOnly: true,
      settings: { ...DEFAULT_XML_COMPARE_SETTINGS, viewMode: 'text' },
    };
    await page.evaluate((st) => {
      (
        window as unknown as { __xveCompareHarness: { deliver: (m: unknown) => void } }
      ).__xveCompareHarness.deliver({ type: 'setState', state: st });
    }, textState);

    await expect(page.getByTestId('compare-text-pane')).toBeVisible();
    // Both differing lines (rows 1 & 2) belong to 1 connected block
    await expect(page.getByTestId('diff-counter')).toHaveText('Diff 1 / 1');
    await expect(page.locator('.cmp-text-row.is-selected-block')).toHaveCount(2);

    // Activate Edit mode -> Left is read-only so Copy <- is disabled, Copy -> is enabled
    await page.getByTestId('btn-edit-mode').click();
    await expect(page.getByTestId('btn-copy-left')).toBeDisabled();
    await expect(page.getByTestId('btn-copy-right')).toBeEnabled();

    // Manually select ONLY row 2 (<rows>0</rows> vs <rows>12</rows>) via click + Shift+click on same row
    await page.locator('.cmp-text-row[data-row-index="2"]').click();
    await page.locator('.cmp-text-row[data-row-index="2"]').click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('active-diff-path')).toContainText('Manual selection: 1 line(s)');

    await page.getByTestId('btn-copy-right').click();
    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __xveCompareHarness: { getOutgoingMessages: () => Array<Record<string, unknown>> };
        }
      ).__xveCompareHarness.getOutgoingMessages(),
    );
    const applyMsg = msgs.find((m) => m.type === 'applyTextContent') as
      | { targetSide?: string; content?: string }
      | undefined;
    expect(applyMsg?.targetSide).toBe('right');
    // Only <rows> changed from 12 to 0; locationId="b" stayed intact!
    expect(applyMsg?.content).toContain('locationId="b"');
    expect(applyMsg?.content).toContain('<rows>0</rows>');
    expect(errors).toEqual([]);
  });

  test('renders sleek Style A SVG icons in Compare toolbar and highlights pre-root & post-root comment diffs in Grid Compare', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 760 });
    await page.goto(getCompareHarnessUrl());
    await page.waitForFunction(() =>
      Boolean((window as unknown as { __xveCompareHarness?: unknown }).__xveCompareHarness),
    );

    const rightWithComments: GridTreeNodeData = {
      ...makeGridTree('0', 'a', '62'),
      preRootComments: [
        {
          nodeId: '/#comment[1]',
          name: '#comment',
          type: 'comment',
          value: ' Header comment 1 ',
          line: 2,
          column: 1,
          childCount: 0,
          isTableCandidate: false,
          siblingIndex: 0,
          siblingCount: 1,
          attributes: [],
          children: [],
        },
      ],
      postRootComments: [
        {
          nodeId: '/#comment[1]',
          name: '#comment',
          type: 'comment',
          value: ' Footer comment ',
          line: 10,
          column: 1,
          childCount: 0,
          isTableCandidate: false,
          siblingIndex: 0,
          siblingCount: 1,
          attributes: [],
          children: [],
        },
      ],
    };

    const commentState: CompareSessionState = {
      ...SAMPLE_GRID_STATE,
      settings: { ...DEFAULT_XML_COMPARE_SETTINGS, viewMode: 'grid', ignoreComments: false },
      leftGridTree: makeGridTree('0', 'a', '62'),
      rightGridTree: rightWithComments,
      diffs: [
        {
          diffIndex: 0,
          kind: 'added',
          nodeKind: 'comment',
          path: '/#comment[1]',
          leftNodeId: '',
          rightNodeId: '/#comment[1]',
          leftParentId: '/',
          rightParentId: '/',
          attrName: '',
          leftInsertPos: 0,
          rightInsertPos: 0,
          leftValue: '',
          rightValue: ' Header comment 1 ',
          leftXml: '',
          rightXml: '<!-- Header comment 1 -->',
          leftLine: 0,
          rightLine: 2,
          gridRowIndex: 0,
        },
        {
          diffIndex: 1,
          kind: 'added',
          nodeKind: 'comment',
          path: '/#comment[1]',
          leftNodeId: '',
          rightNodeId: '/#comment[1]',
          leftParentId: '/',
          rightParentId: '/',
          attrName: '',
          leftInsertPos: -1,
          rightInsertPos: -1,
          leftValue: '',
          rightValue: ' Footer comment ',
          leftXml: '',
          rightXml: '<!-- Footer comment -->',
          leftLine: 0,
          rightLine: 10,
          gridRowIndex: 9,
        },
      ],
    };

    await page.evaluate((st) => {
      (
        window as unknown as { __xveCompareHarness: { deliver: (m: unknown) => void } }
      ).__xveCompareHarness.deliver({ type: 'setState', state: st });
    }, commentState);

    // Style A SVG icons in file pickers & swap (zero raw >> or <<>> text)
    await expect(page.getByTestId('btn-pick-left').locator('svg')).toHaveCount(1);
    await expect(page.getByTestId('btn-swap-sides').locator('svg')).toHaveCount(1);
    await expect(page.getByTestId('btn-pick-right').locator('svg')).toHaveCount(1);
    await expect(page.getByTestId('btn-swap-sides')).not.toContainText('<<>>');
    await expect(page.getByTestId('btn-settings').locator('svg')).toHaveCount(1);

    // Both pre-root AND post-root comments highlighted as .cmp-g-added in right grid pane
    await expect(page.getByTestId('diff-counter')).toHaveText('Diff 1 / 2');
    await expect(
      page.getByTestId('compare-grid-right').locator('.g-row.r-comment.cmp-g-added'),
    ).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('Scrolls overflowing file paths to the right end so filenames remain visible when narrow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 700, height: 600 });
    await page.goto(getCompareHarnessUrl());

    const longLeft =
      'C:\\Users\\example\\Documents\\workspace\\very-long-project-folder-name\\configs\\left-stations.xml';
    const longRight =
      'C:\\Users\\example\\Documents\\workspace\\very-long-project-folder-name\\configs\\right-stations.xml';

    const narrowState: CompareSessionState = {
      ...SAMPLE_GRID_STATE,
      leftPath: longLeft,
      rightPath: longRight,
      leftLabel: 'left-stations.xml',
      rightLabel: 'right-stations.xml',
      diffs: [],
    };

    await page.evaluate((st) => {
      (
        window as unknown as { __xveCompareHarness: { deliver: (m: unknown) => void } }
      ).__xveCompareHarness.deliver({ type: 'setState', state: st });
    }, narrowState);

    await page.waitForTimeout(100);

    const metrics = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('.cmp-path-input')) as HTMLInputElement[];
      return inputs.map((el) => ({
        value: el.value,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollLeft: el.scrollLeft,
      }));
    });

    expect(metrics).toHaveLength(2);
    for (const m of metrics) {
      expect(m.scrollWidth).toBeGreaterThan(m.clientWidth);
      expect(m.scrollLeft).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });
});
