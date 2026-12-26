import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';

function getGridHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'grid-view.html'),
  ).toString();
}

const SAMPLE_XSD_GRID_TREE = {
  nodeId: '/schema[1]',
  name: 'schema',
  type: 'element' as const,
  value: '',
  line: 1,
  column: 1,
  childCount: 3,
  isTableCandidate: false,
  siblingIndex: 0,
  siblingCount: 1,
  attributes: [
    { name: 'xmlns:fews', value: 'http://www.wldelft.nl/fews' },
    { name: 'version', value: '1.0' },
  ],
  children: [
    {
      nodeId: '/schema[1]/include[1]',
      name: 'include',
      type: 'element' as const,
      value: '',
      line: 2,
      column: 3,
      childCount: 0,
      isTableCandidate: false,
      siblingIndex: 0,
      siblingCount: 1,
      attributes: [{ name: 'schemaLocation', value: 'sharedTypes.xsd' }],
      children: [],
    },
    {
      nodeId: '/schema[1]/element[1]',
      name: 'element',
      type: 'element' as const,
      value: '',
      line: 3,
      column: 3,
      childCount: 0,
      isTableCandidate: false,
      siblingIndex: 0,
      siblingCount: 1,
      attributes: [
        { name: 'name', value: 'locationSets' },
        { name: 'type', value: 'fews:LocationSetsComplexType' },
      ],
      children: [],
    },
    {
      nodeId: '/schema[1]/complexType[1]',
      name: 'complexType',
      type: 'element' as const,
      value: '',
      line: 4,
      column: 3,
      childCount: 0,
      isTableCandidate: false,
      siblingIndex: 0,
      siblingCount: 1,
      attributes: [{ name: 'name', value: 'LocationSetComplexType' }],
      children: [],
    },
  ],
};


test.describe('Read-Only XSD Grid View (Mutation Blocking & Nested Drill-Box Focus)', () => {
  test('Read-Only XSD Grid View hides edit controls, blocks all mutations, and exposes XSD navigation menu', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(getGridHarnessUrl());
    await page.evaluate(
      ({ tree }) => {
        (
          window as unknown as {
            __harness: {
              loadTree: (t: unknown, uri?: string, readOnly?: boolean) => void;
            };
          }
        ).__harness.loadTree(tree, 'file:///locationSets.xsd', true);
      },
      { tree: SAMPLE_XSD_GRID_TREE },
    );

    // Read-Only badge visible; edit toolbar buttons absent
    await expect(page.locator('.g-tb-readonly-badge')).toBeVisible();
    await expect(page.locator('.g-tb-readonly-badge')).toContainText('Read-Only (XSD)');
    await expect(page.locator('.g-tb-btn[data-tb-action="insert-row-before"]')).toHaveCount(0);
    await expect(page.locator('.g-tb-btn[data-tb-action="append-row-after"]')).toHaveCount(0);
    await expect(page.locator('.g-tb-btn[data-tb-action="add-child"]')).toHaveCount(0);
    await expect(page.locator('.g-tb-btn[data-tb-action="delete"]')).toHaveCount(0);
    await expect(page.locator('.g-tb-btn[data-tb-action="paste"]')).toHaveCount(0);

    // Expand <schema> root and select <element> row, then attempt mutation gestures -> zero edits allowed
    await page.locator('.g-row[data-node-id="/schema[1]"] .expand-toggle').click();
    const elRow = page.locator('.g-row[data-node-id="/schema[1]/element[1]"]');
    await elRow.locator('.c-name').click();
    await elRow.locator('.c-name').dblclick();
    await expect(page.locator('.g-inline-editor')).toHaveCount(0);

    await page.keyboard.press('F2');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Control+x');
    await page.keyboard.press('Control+Enter');
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Alt+ArrowDown');
    await expect(page.locator('.g-inline-editor')).toHaveCount(0);

    const mutationTypes = new Set([
      'commitCellEdit',
      'renameNode',
      'deleteSelection',
      'insertElement',
      'insertRow',
      'insertComment',
      'pasteRequest',
      'moveNodes',
      'moveColumns',
      'moveCellBlock',
    ]);
    let sent = await page.evaluate(() =>
      (
        window as unknown as {
          __harness: { getMessages: () => Array<{ type: string; view?: string; mode?: string }> };
        }
      ).__harness.getMessages(),
    );
    expect(sent.filter((m) => mutationTypes.has(m.type))).toEqual([]);

    // Right-click opens read-only XSD context menu (no mutation items, has XSD Diagram & List navigation)
    await elRow.locator('.c-name').click({ button: 'right' });
    const menu = page.locator('.g-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-action="copy-xml"]')).toBeVisible();
    await expect(menu.locator('[data-action="copy-values"]')).toBeVisible();
    await expect(menu.locator('[data-action="expand-fully"]')).toBeVisible();
    await expect(menu.locator('[data-action="open-xsd-diagram"]')).toBeVisible();
    await expect(menu.locator('[data-action="open-xsd-list"]')).toBeVisible();
    await expect(menu.locator('[data-action="switch-text-view"]')).toBeVisible();
    await expect(menu.locator('[data-action="delete"]')).toHaveCount(0);
    await expect(menu.locator('[data-action="edit-cell"]')).toHaveCount(0);
    await expect(menu.locator('[data-action="paste-before"]')).toHaveCount(0);

    await menu.locator('[data-action="open-xsd-diagram"]').click();
    sent = await page.evaluate(() =>
      (
        window as unknown as {
          __harness: { getMessages: () => Array<{ type: string; view?: string }> };
        }
      ).__harness.getMessages(),
    );
    expect(sent.some((m) => m.type === 'openXsdView' && m.view === 'diagram')).toBe(true);

    // Copy XML still works in read-only mode
    await page.locator('.g-tb-btn[data-tb-action="copy-xml"]').click();
    sent = await page.evaluate(() =>
      (
        window as unknown as {
          __harness: { getMessages: () => Array<{ type: string; mode?: string }> };
        }
      ).__harness.getMessages(),
    );
    expect(sent.some((m) => m.type === 'copyToClipboard' && m.mode === 'xml')).toBe(true);

    expect(errors).toEqual([]);
  });

  test('Read-Only XSD Grid View renders all same-name siblings inside a cell drill-box and focuses nested zTopMapLayerName', async ({
    page,
  }) => {
    const nestedXsdTree = {
      nodeId: '/schema',
      name: 'schema',
      type: 'element' as const,
      value: '',
      line: 1,
      column: 1,
      childCount: 2,
      isTableCandidate: false,
      siblingIndex: 1,
      siblingCount: 1,
      attributes: [],
      children: [
        {
          nodeId: '/schema/choice[1]',
          name: 'choice',
          type: 'element' as const,
          value: '',
          line: 2,
          column: 3,
          childCount: 1,
          isTableCandidate: true,
          isHybridTableCandidate: true,
          siblingIndex: 1,
          siblingCount: 2,
          attributes: [],
          children: [
            {
              nodeId: '/schema/choice[1]/group',
              name: 'group',
              type: 'element' as const,
              value: '',
              line: 3,
              column: 5,
              childCount: 0,
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [{ name: 'ref', value: 'fews:GridFirstCellCenterAndCellSize' }],
              children: [],
            },
          ],
        },
        {
          nodeId: '/schema/choice[2]',
          name: 'choice',
          type: 'element' as const,
          value: '',
          line: 4,
          column: 3,
          childCount: 2,
          isTableCandidate: true,
          isHybridTableCandidate: true,
          siblingIndex: 2,
          siblingCount: 2,
          attributes: [],
          children: [
            {
              nodeId: '/schema/choice[2]/sequence[1]',
              name: 'sequence',
              type: 'element' as const,
              value: '',
              line: 5,
              column: 5,
              childCount: 1,
              isTableCandidate: true,
              siblingIndex: 1,
              siblingCount: 2,
              attributes: [],
              children: [
                {
                  nodeId: '/schema/choice[2]/sequence[1]/element',
                  name: 'element',
                  type: 'element' as const,
                  value: '',
                  line: 6,
                  column: 7,
                  childCount: 0,
                  isTableCandidate: false,
                  siblingIndex: 1,
                  siblingCount: 1,
                  attributes: [{ name: 'name', value: 'z' }],
                  children: [],
                },
              ],
            },
            {
              nodeId: '/schema/choice[2]/sequence[2]',
              name: 'sequence',
              type: 'element' as const,
              value: '',
              line: 7,
              column: 5,
              childCount: 3,
              isTableCandidate: true,
              siblingIndex: 2,
              siblingCount: 2,
              attributes: [],
              tableRuns: [{ tag: 'element', attrUnion: ['name'], childUnion: [] }],
              children: [
                {
                  nodeId: '/schema/choice[2]/sequence[2]/element[1]',
                  name: 'element',
                  type: 'element' as const,
                  value: '',
                  line: 8,
                  column: 7,
                  childCount: 0,
                  isTableCandidate: true,
                  isHybridTableCandidate: true,
                  siblingIndex: 1,
                  siblingCount: 3,
                  attributes: [{ name: 'name', value: 'zMapLayerName' }],
                  children: [],
                },
                {
                  nodeId: '/schema/choice[2]/sequence[2]/element[2]',
                  name: 'element',
                  type: 'element' as const,
                  value: '',
                  line: 9,
                  column: 7,
                  childCount: 0,
                  isTableCandidate: true,
                  isHybridTableCandidate: true,
                  siblingIndex: 2,
                  siblingCount: 3,
                  attributes: [{ name: 'name', value: 'zBottomMapLayerName' }],
                  children: [],
                },
                {
                  nodeId: '/schema/choice[2]/sequence[2]/element[3]',
                  name: 'element',
                  type: 'element' as const,
                  value: '',
                  line: 10,
                  column: 7,
                  childCount: 0,
                  isTableCandidate: true,
                  isHybridTableCandidate: true,
                  siblingIndex: 3,
                  siblingCount: 3,
                  attributes: [{ name: 'name', value: 'zTopMapLayerName' }],
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    };

    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(getGridHarnessUrl());
    await page.evaluate(
      ({ tree }) => {
        const h = (
          window as unknown as {
            __harness: {
              loadTree: (t: unknown, uri?: string, readOnly?: boolean) => void;
              selectNode: (nodeId: string) => void;
            };
          }
        ).__harness;
        h.loadTree(tree, 'file:///grids.xsd', true);
        h.selectNode('/schema[1]/choice[2]/sequence[2]/element[3]');
      },
      { tree: nestedXsdTree },
    );

    const zTopRow = page.locator(
      '.g-row[data-node-id="/schema/choice[2]/sequence[2]/element[3]"]',
    );
    await expect(zTopRow).toBeVisible();
    await expect(zTopRow).toHaveClass(/selected/);
    await expect(zTopRow).toContainText('zTopMapLayerName');
  });

  test('Focusing a drillable element cell (gridCorners) expands its drill-box to reveal attributes', async ({
    page,
  }) => {
    const choiceTree = {
      nodeId: '/schema',
      name: 'schema',
      type: 'element' as const,
      value: '',
      line: 1,
      column: 1,
      childCount: 2,
      isTableCandidate: false,
      siblingIndex: 1,
      siblingCount: 1,
      attributes: [],
      children: [
        {
          nodeId: '/schema/choice[1]',
          name: 'choice',
          type: 'element' as const,
          value: '',
          line: 2,
          column: 3,
          childCount: 2,
          isTableCandidate: true,
          isHybridTableCandidate: true,
          siblingIndex: 1,
          siblingCount: 2,
          attributes: [],
          children: [
            {
              nodeId: '/schema/choice[1]/group',
              name: 'group',
              type: 'element' as const,
              value: '',
              line: 3,
              column: 5,
              childCount: 0,
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [{ name: 'ref', value: 'fews:GridFirstCellCenterAndCellSize' }],
              children: [],
            },
            {
              nodeId: '/schema/choice[1]/element',
              name: 'element',
              type: 'element' as const,
              value: '',
              line: 4,
              column: 5,
              childCount: 1,
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [
                { name: 'name', value: 'gridCorners' },
                { name: 'type', value: 'fews:GridCornersComplexType' },
              ],
              children: [
                {
                  nodeId: '/schema/choice[1]/element/annotation',
                  name: 'annotation',
                  type: 'element' as const,
                  value: '',
                  line: 5,
                  column: 7,
                  childCount: 0,
                  isTableCandidate: false,
                  siblingIndex: 1,
                  siblingCount: 1,
                  attributes: [],
                  children: [],
                },
              ],
            },
          ],
        },
        {
          nodeId: '/schema/choice[2]',
          name: 'choice',
          type: 'element' as const,
          value: '',
          line: 6,
          column: 3,
          childCount: 1,
          isTableCandidate: true,
          isHybridTableCandidate: true,
          siblingIndex: 2,
          siblingCount: 2,
          attributes: [],
          children: [
            {
              nodeId: '/schema/choice[2]/sequence',
              name: 'sequence',
              type: 'element' as const,
              value: '',
              line: 7,
              column: 5,
              childCount: 0,
              isTableCandidate: false,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              children: [],
            },
          ],
        },
      ],
    };

    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(getGridHarnessUrl());
    await page.evaluate(
      ({ tree }) => {
        const h = (
          window as unknown as {
            __harness: {
              loadTree: (t: unknown, uri?: string, readOnly?: boolean) => void;
              selectNode: (nodeId: string) => void;
            };
          }
        ).__harness;
        h.loadTree(tree, 'file:///grids.xsd', true);
        h.selectNode('/schema[1]/choice[1]/element[1]');
      },
      { tree: choiceTree },
    );

    // Drill-box must be expanded so gridCorners attributes are immediately visible
    const attrRow = page.locator('.g-row[data-node-id="/schema/choice[1]/element/@name"]');
    await expect(attrRow).toBeVisible();
    await expect(attrRow).toContainText('gridCorners');
  });
});
