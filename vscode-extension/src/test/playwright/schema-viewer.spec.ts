import { test, expect, Page } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  createModifierDisplayRoot,
  MODIFIER_DISPLAY_OVERVIEW,
} from '../fixtures/schema-viewer/modifier-display-fixture';

function getSchemaHarnessUrl(): string {
  const harnessPath = path.resolve(__dirname, '..', '..', '..', 'test-harness', 'schema-viewer.html');
  return pathToFileURL(harnessPath).toString();
}

async function loadModifierSchema(
  page: Page,
  initialExpandedIds?: string[],
  selectedNodeId?: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(getSchemaHarnessUrl());
  await page.evaluate(
    ({ overview, rootNode, expanded, selected }) => {
      (
        window as unknown as {
          __svHarness: {
            loadSchema: (o: unknown, r: unknown, e?: string[], s?: string) => void;
          };
        }
      ).__svHarness.loadSchema(overview, rootNode, expanded, selected);
    },
    {
      overview: MODIFIER_DISPLAY_OVERVIEW,
      rootNode: createModifierDisplayRoot(),
      expanded: initialExpandedIds,
      selected: selectedNodeId,
    },
  );
  await expect(page.locator('.sv-svg')).toBeVisible();
}

test.describe('Interactive XSD Schema Viewer — VS Code Theme, Keyboard Nav & Context Menu', () => {
  test('renders VS Code native theme (no theme toggle, no inline inspector, no D1/D2/All) with zero SVG overlap', async ({
    page,
  }) => {
    await loadModifierSchema(
      page,
      [
        'el:modifierDisplay',
        'comp:modifierDisplay:seq',
        'el:dropDownMenuDisplayOrder',
        'comp:dropDownMenuDisplayOrder:seq',
        'el:modifier',
        'comp:modifier:seq',
        'el:createModifierButtons',
        'comp:createModifierButtons:seq',
        'el:timeSeriesModifiersDisplayConfig',
        'comp:tsConfig:seq',
      ],
      'el:defaultOperationType',
    );

    // No built-in Details Inspector, no Theme toggle, no D1/D2/All buttons
    await expect(page.locator('.sv-inspector')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Theme:/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'D1' })).toHaveCount(0);

    // Pre-focused deep element (from XML Text View / Grid View) is selected immediately
    await expect(page.locator('.sv-element[data-element-name="defaultOperationType"]')).toHaveClass(
      /selected/,
    );
    await expect(page.locator('.sv-enclosure')).toHaveCount(5);

    // Verify ZERO real DOM bounding-box overlaps across all 21 element rectangles
    const boxes = await page.locator('.sv-element .sv-elem-rect').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    );
    expect(boxes.length).toBe(21);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = a.x < b.x + b.w - 1 && a.x + a.w - 1 > b.x;
        const oy = a.y < b.y + b.h - 1 && a.y + a.h - 1 > b.y;
        expect(ox && oy, `SVG elements ${i} and ${j} overlap in Chromium`).toBe(false);
      }
    }

    // Verify elementSelected message emitted for VS Code Helper Panels sync
    const msgs = await page.evaluate(
      () =>
        (
          window as unknown as {
            __svHarness: {
              getOutgoingMessages: () => Array<{
                type: string;
                elementName?: string;
                elementPath?: string[];
              }>;
            };
          }
        ).__svHarness.getOutgoingMessages(),
    );
    expect(
      msgs.some(
        (m) =>
          m.type === 'elementSelected' &&
          m.elementName === 'defaultOperationType' &&
          JSON.stringify(m.elementPath) ===
            JSON.stringify([
              'modifierDisplay',
              'timeSeriesModifiersDisplayConfig',
              'defaultOperationType',
            ]),
      ),
    ).toBe(true);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.getByRole('button', { name: 'Fit' }).click();
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'schema_viewer_vscode_native.png'),
      });
    }
  });

  test('keyboard arrows and +/- expand/collapse navigate the diagram and right-click copies XPath', async ({
    page,
  }) => {
    await loadModifierSchema(
      page,
      ['el:modifierDisplay', 'comp:modifierDisplay:seq'],
      'el:showImportButton',
    );

    // ArrowDown moves to showExportButton
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.sv-element[data-element-name="showExportButton"]')).toHaveClass(
      /selected/,
    );

    // ArrowUp moves back to showImportButton
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.sv-element[data-element-name="showImportButton"]')).toHaveClass(
      /selected/,
    );

    // Select createModifierButtons and press + to expand it, then ArrowRight to enter modifierId
    await page.locator('.sv-element[data-element-name="createModifierButtons"]').click();
    await expect(page.locator('.sv-element[data-element-name="modifierId"]')).toHaveCount(0);
    await page.keyboard.press('+');
    await expect(page.locator('.sv-element[data-element-name="modifierId"]')).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.sv-element[data-element-name="modifierId"]')).toHaveClass(/selected/);

    // Right-click modifierId -> Copy XPath emits /modifierDisplay/createModifierButtons/modifierId
    await page.locator('.sv-element[data-element-name="modifierId"]').click({ button: 'right' });
    const menu = page.locator('.sv-context-menu');
    await expect(menu).toBeVisible();
    await menu.locator('[data-action="copy-xpath"]').click();
    await expect(menu).toHaveCount(0);

    // Press - twice: first collapses createModifierButtons and moves selection back to it
    await page.keyboard.press('-');
    await expect(page.locator('.sv-element[data-element-name="modifierId"]')).toHaveCount(0);
    await expect(
      page.locator('.sv-element[data-element-name="createModifierButtons"]'),
    ).toHaveClass(/selected/);

    const msgs = await page.evaluate(
      () =>
        (
          window as unknown as {
            __svHarness: {
              getOutgoingMessages: () => Array<{ type: string; xpath?: string }>;
            };
          }
        ).__svHarness.getOutgoingMessages(),
    );
    expect(
      msgs.some(
        (m) => m.type === 'copyXPath' && m.xpath === '/modifierDisplay/createModifierButtons/modifierId',
      ),
    ).toBe(true);
  });

  test('arrow keys reach attributes boxes and collapsed nested choice compositors, and +/- toggles them', async ({
    page,
  }) => {
    // Load modifier with its attributes box (@id) + a nested collapsed choice compositor
    const rootWithChoice = createModifierDisplayRoot();
    const dropDown = rootWithChoice.compositor!.children.find(
      (c) => c.itemKind === 'element' && c.element.id === 'el:dropDownMenuDisplayOrder',
    );
    if (dropDown && dropDown.itemKind === 'element') {
      const mod = dropDown.element.compositor!.children[0];
      if (mod.itemKind === 'element') {
        mod.element.compositor!.children.push({
          itemKind: 'compositor',
          compositor: {
            id: 'comp:modifier:choice0',
            kind: 'choice',
            minOccurs: 1,
            maxOccurs: 1,
            children: [
              {
                itemKind: 'element',
                element: {
                  id: 'el:choiceBranchA',
                  name: 'choiceBranchA',
                  prefix: 'fews',
                  typeName: 'string',
                  isSimpleContent: true,
                  minOccurs: 1,
                  maxOccurs: 1,
                  hasChildren: false,
                },
              },
            ],
          },
        });
      }
    }

    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto(getSchemaHarnessUrl());
    await page.evaluate(
      ({ overview, rootNode }) => {
        (
          window as unknown as {
            __svHarness: {
              loadSchema: (o: unknown, r: unknown, e?: string[], s?: string) => void;
            };
          }
        ).__svHarness.loadSchema(
          overview,
          rootNode,
          [
            'el:modifierDisplay',
            'comp:modifierDisplay:seq',
            'el:dropDownMenuDisplayOrder',
            'comp:dropDownMenuDisplayOrder:seq',
            'el:modifier',
            'comp:modifier:seq',
            // Note: comp:modifier:choice0 is intentionally COLLAPSED!
          ],
          'el:parameterId',
        );
      },
      { overview: MODIFIER_DISPLAY_OVERVIEW, rootNode: rootWithChoice },
    );

    // ArrowUp from parameterId lands directly on the `attributes (1)` box above it
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.sv-attr-box[data-attr-box-id="attrs-el:modifier"]')).toHaveClass(
      /selected/,
    );

    // ArrowDown twice: attributes -> parameterId -> collapsed choice compositor
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.sv-element[data-element-name="parameterId"]')).toHaveClass(
      /selected/,
    );
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.sv-compositor[data-compositor-id="comp:modifier:choice0"]')).toHaveClass(
      /selected/,
    );
    await expect(page.locator('.sv-element[data-element-name="choiceBranchA"]')).toHaveCount(0);

    // Press + to expand the collapsed choice compositor, then ArrowRight to enter choiceBranchA
    await page.keyboard.press('+');
    await expect(page.locator('.sv-element[data-element-name="choiceBranchA"]')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.sv-element[data-element-name="choiceBranchA"]')).toHaveClass(
      /selected/,
    );
  });
});
