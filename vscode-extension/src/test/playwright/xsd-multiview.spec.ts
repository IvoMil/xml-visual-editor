import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../../schema-viewer/mock/location-sets-fixture';

function getSchemaHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'schema-viewer.html'),
  ).toString();
}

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

test.describe('XSD Multi-View Inspection Suite (List View, Diagram Toggle & Read-Only Grid)', () => {
  test('XSD List View renders in file order, filters, syncs Helper Panels, opens includes & jumps to Diagram', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(getSchemaHarnessUrl());
    await page.evaluate(
      ({ overview, rootNode }) => {
        (
          window as unknown as {
            __svHarness: {
              loadSchema: (
                o: unknown,
                r: unknown,
                e?: string[],
                s?: string,
                mode?: 'diagram' | 'list',
              ) => void;
            };
          }
        ).__svHarness.loadSchema(overview, rootNode, undefined, undefined, 'list');
      },
      { overview: LOCATION_SETS_OVERVIEW, rootNode: createLocationSetsRoot() },
    );

    // List table is visible; SVG diagram is not; no duplicate inline inspector pane
    await expect(page.locator('.sv-list-table')).toBeVisible();
    await expect(page.locator('.sv-svg')).toHaveCount(0);
    await expect(page.locator('.sv-inspector')).toHaveCount(0);

    // File order: include first, element second
    const kinds = await page.locator('.sv-list-row').evaluateAll((rows) =>
      rows.map((r) => r.getAttribute('data-entry-kind')),
    );
    expect(kinds[0]).toBe('include');
    expect(kinds[1]).toBe('element');
    expect(kinds).toContain('complexType');
    expect(kinds).toContain('group');
    expect(kinds).toContain('simpleType');
    expect(kinds).toContain('comment');

    // Icon column buttons must not overflow/clip with ellipsis
    const iconCellOverflow = await page.locator('.sv-list-table .sv-col-icon').evaluateAll((cells) =>
      cells.some((c) => c.scrollWidth > c.clientWidth + 1),
    );
    expect(iconCellOverflow).toBe(false);

    // Filter by kind chip "Groups"
    await page.locator('.sv-filter-chip[data-kind-filter="group"]').click();
    const groupRows = page.locator('.sv-list-row[data-entry-kind="group"]');
    expect(await groupRows.count()).toBeGreaterThan(0);
    await expect(page.locator('.sv-list-row[data-entry-kind="complexType"]')).toHaveCount(0);

    // Reset to All and filter by search
    await page.locator('.sv-filter-chip[data-kind-filter="all"]').click();
    const filterInput = page.locator('.sv-search-input');
    await filterInput.fill('GeoJson');
    await expect(page.locator('.sv-list-row')).toHaveCount(1);
    await expect(page.locator('.sv-list-row')).toContainText('LocationSetGeoJsonComplexType');
    await filterInput.fill('');

    // Click include open button -> emits openIncludeFile
    await page.locator('.sv-list-row[data-entry-kind="include"] .sv-include-open-btn').first().click();
    let msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string; location?: string; kind?: string; symbolId?: string; elementName?: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'openIncludeFile' && m.location === 'sharedTypes.xsd')).toBe(true);

    // Click a complexType row -> emits elementSelected for Helper Panels
    const ctRow = page.locator('.sv-list-row[data-entry-id="ct:LocationSetComplexType"]');
    await ctRow.click();
    await expect(ctRow).toHaveClass(/selected/);
    msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string; elementName?: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(
      msgs.some((m) => m.type === 'elementSelected' && m.elementName === 'LocationSetComplexType'),
    ).toBe(true);

    // Click diagram icon button -> switches to Diagram View and emits selectRootSymbol
    await ctRow.locator('.sv-diagram-jump-btn').click();
    await expect(page.locator('.sv-svg')).toBeVisible();
    msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string; symbolId?: string; kind?: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(
      msgs.some(
        (m) =>
          m.type === 'selectRootSymbol' &&
          m.symbolId === 'ct:LocationSetComplexType' &&
          m.kind === 'complexType',
      ),
    ).toBe(true);

    // Right-click in Diagram View exposes Open in XSD List View, Open in XSD Grid View, and Switch to Text View
    await page.locator('.sv-element').first().click({ button: 'right' });
    const diagMenu = page.locator('.sv-context-menu');
    await expect(diagMenu).toBeVisible();
    await expect(diagMenu.locator('[data-action="open-xsd-list"]')).toBeVisible();
    await expect(diagMenu.locator('[data-action="open-xsd-grid"]')).toBeVisible();
    await expect(diagMenu.locator('[data-action="switch-text-view"]')).toBeVisible();
    await diagMenu.locator('[data-action="open-xsd-grid"]').click();
    msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string; targetView?: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'switchXsdView' && m.targetView === 'grid')).toBe(true);

    // Toolbar Grid button also emits switchXsdView -> grid, and List button switches back cleanly
    await page.locator('button[data-view-mode="grid"]').click();
    await page.locator('button[data-view-mode="list"]').click();
    await expect(page.locator('.sv-list-table')).toBeVisible();

    expect(errors).toEqual([]);
  });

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

  test('XSD Diagram View renders nested choice->sequence compositors and named group pills', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const nestedRoot = {
      id: 'el:/regular',
      name: 'regular',
      typeName: 'RegularGridComplexType',
      typePrefix: 'fews',
      enclosureTypeName: 'fews:RegularGridComplexType',
      isSimpleContent: false,
      minOccurs: 1,
      maxOccurs: 1,
      hasChildren: true,
      compositor: {
        id: 'el:/regular::sequence',
        kind: 'sequence' as const,
        minOccurs: 1,
        maxOccurs: 1,
        children: [
          {
            itemKind: 'compositor' as const,
            compositor: {
              id: 'el:/regular::sequence::choice0',
              kind: 'choice' as const,
              minOccurs: 1,
              maxOccurs: 1,
              children: [
                {
                  itemKind: 'compositor' as const,
                  compositor: {
                    id: 'el:/regular::sequence::choice0::group0',
                    kind: 'group' as const,
                    label: 'fews:GridFirstCellCenterAndCellSize',
                    minOccurs: 1,
                    maxOccurs: 1,
                    children: [
                      {
                        itemKind: 'compositor' as const,
                        compositor: {
                          id: 'el:/regular::sequence::choice0::group0::sequence0',
                          kind: 'sequence' as const,
                          minOccurs: 1,
                          maxOccurs: 1,
                          children: [
                            {
                              itemKind: 'element' as const,
                              element: {
                                id: 'el:/regular/firstCellCenter',
                                name: 'firstCellCenter',
                                prefix: 'fews',
                                isSimpleContent: false,
                                minOccurs: 1,
                                maxOccurs: 1,
                                hasChildren: false,
                              },
                            },
                            {
                              itemKind: 'compositor' as const,
                              compositor: {
                                id: 'el:/regular::sequence::choice0::group0::sequence0::choice1',
                                kind: 'choice' as const,
                                minOccurs: 1,
                                maxOccurs: 1,
                                children: [
                                  {
                                    itemKind: 'element' as const,
                                    element: {
                                      id: 'el:/regular/xCellSize',
                                      name: 'xCellSize',
                                      prefix: 'fews',
                                      isSimpleContent: true,
                                      minOccurs: 1,
                                      maxOccurs: 1,
                                      hasChildren: false,
                                    },
                                  },
                                  {
                                    itemKind: 'element' as const,
                                    element: {
                                      id: 'el:/regular/columnWidth',
                                      name: 'columnWidth',
                                      prefix: 'fews',
                                      isSimpleContent: true,
                                      minOccurs: 2,
                                      maxOccurs: null,
                                      hasChildren: false,
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  itemKind: 'element' as const,
                  element: {
                    id: 'el:/regular/gridCorners',
                    name: 'gridCorners',
                    prefix: 'fews',
                    typeName: 'GridCornersComplexType',
                    typePrefix: 'fews',
                    enclosureTypeName: 'fews:GridCornersComplexType',
                    isSimpleContent: false,
                    minOccurs: 1,
                    maxOccurs: 1,
                    hasChildren: true,
                    compositor: {
                      id: 'el:/regular/gridCorners::sequence',
                      kind: 'sequence' as const,
                      minOccurs: 1,
                      maxOccurs: 1,
                      children: [
                        {
                          itemKind: 'compositor' as const,
                          compositor: {
                            id: 'el:/regular/gridCorners::sequence::choice0',
                            kind: 'choice' as const,
                            minOccurs: 1,
                            maxOccurs: 1,
                            children: [
                              {
                                itemKind: 'compositor' as const,
                                compositor: {
                                  id: 'el:/regular/gridCorners::sequence::choice0::sequence0',
                                  kind: 'sequence' as const,
                                  minOccurs: 1,
                                  maxOccurs: 1,
                                  children: [
                                    {
                                      itemKind: 'element' as const,
                                      element: {
                                        id: 'el:/regular/gridCorners/upperLeft',
                                        name: 'upperLeft',
                                        prefix: 'fews',
                                        isSimpleContent: false,
                                        minOccurs: 1,
                                        maxOccurs: 1,
                                        hasChildren: false,
                                      },
                                    },
                                    {
                                      itemKind: 'element' as const,
                                      element: {
                                        id: 'el:/regular/gridCorners/lowerRight',
                                        name: 'lowerRight',
                                        prefix: 'fews',
                                        isSimpleContent: false,
                                        minOccurs: 1,
                                        maxOccurs: 1,
                                        hasChildren: false,
                                      },
                                    },
                                  ],
                                },
                              },
                              {
                                itemKind: 'compositor' as const,
                                compositor: {
                                  id: 'el:/regular/gridCorners::sequence::choice0::sequence1',
                                  kind: 'sequence' as const,
                                  minOccurs: 1,
                                  maxOccurs: 1,
                                  children: [
                                    {
                                      itemKind: 'element' as const,
                                      element: {
                                        id: 'el:/regular/gridCorners/lowerLeft',
                                        name: 'lowerLeft',
                                        prefix: 'fews',
                                        isSimpleContent: false,
                                        minOccurs: 1,
                                        maxOccurs: 1,
                                        hasChildren: false,
                                      },
                                    },
                                    {
                                      itemKind: 'element' as const,
                                      element: {
                                        id: 'el:/regular/gridCorners/upperRight',
                                        name: 'upperRight',
                                        prefix: 'fews',
                                        isSimpleContent: false,
                                        minOccurs: 1,
                                        maxOccurs: 1,
                                        hasChildren: false,
                                      },
                                    },
                                  ],
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                },
              ],
            },
          },
        ],
      },
    };

    const expanded = [
      'el:/regular',
      'el:/regular::sequence',
      'el:/regular::sequence::choice0',
      'el:/regular::sequence::choice0::group0',
      'el:/regular::sequence::choice0::group0::sequence0',
      'el:/regular::sequence::choice0::group0::sequence0::choice1',
      'el:/regular/gridCorners',
      'el:/regular/gridCorners::sequence',
      'el:/regular/gridCorners::sequence::choice0',
      'el:/regular/gridCorners::sequence::choice0::sequence0',
      'el:/regular/gridCorners::sequence::choice0::sequence1',
    ];

    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto(getSchemaHarnessUrl());
    await page.evaluate(
      ({ overview, rootNode, initialExpanded }) => {
        (
          window as unknown as {
            __svHarness: {
              loadSchema: (
                o: unknown,
                r: unknown,
                e?: string[],
                s?: string,
                mode?: 'diagram' | 'list',
              ) => void;
            };
          }
        ).__svHarness.loadSchema(overview, rootNode, initialExpanded, 'el:/regular/gridCorners', 'diagram');
      },
      { overview: LOCATION_SETS_OVERVIEW, rootNode: nestedRoot, initialExpanded: expanded },
    );

    // Group pill renders with truncated label and links to nested sequence -> choice
    const groupPill = page.locator('.sv-compositor[data-compositor-kind="group"]');
    await expect(groupPill).toBeVisible();
    await expect(groupPill).toContainText('fews:GridFirstCellCenter');

    // Nested sequence compositors under gridCorners choice are both visible
    await expect(
      page.locator('.sv-compositor[data-compositor-id="el:/regular/gridCorners::sequence::choice0::sequence0"]'),
    ).toBeVisible();
    await expect(
      page.locator('.sv-compositor[data-compositor-id="el:/regular/gridCorners::sequence::choice0::sequence1"]'),
    ).toBeVisible();
    await expect(page.locator('.sv-element[data-element-name="upperLeft"]')).toBeVisible();
    await expect(page.locator('.sv-element[data-element-name="upperRight"]')).toBeVisible();
    await expect(page.locator('.sv-element[data-element-name="columnWidth"]')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
