import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../fixtures/schema-viewer/location-sets-fixture';

function getSchemaHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'schema-viewer.html'),
  ).toString();
}


test.describe('XSD List View & Diagram View (Nested Compositors & Group Pills)', () => {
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
