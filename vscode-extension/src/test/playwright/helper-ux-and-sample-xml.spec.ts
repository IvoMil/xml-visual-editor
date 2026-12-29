import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../fixtures/schema-viewer/location-sets-fixture';

function getHarnessUrl(fileName: string): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', fileName),
  ).toString();
}

test.describe('Bundled Preact Helper Panels & Sample XML Dialog', () => {
  test('Elements Helper Panel bundle supports double-click insert and 250ms delayed hover annotation tooltip when Doc is hidden', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 420, height: 520 });
    await page.goto(getHarnessUrl('elements-panel.html'));
    await page.waitForFunction(() => {
      const h = (window as unknown as { __xveElementsHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
        .__xveElementsHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });

    await page.evaluate(() => {
      (window as unknown as { __xveElementsHarness: { deliver: (m: unknown) => void } })
        .__xveElementsHarness.deliver({
          type: 'updateModel',
          contentModel: [
            {
              name: 'z',
              node_type: 'element',
              min_occurs: 0,
              max_occurs: 'unbounded',
              current_count: 0,
              is_satisfied: true,
              is_exhausted: false,
              can_insert: true,
              type_name: 'double',
              documentation: 'Elevation of each cell from upper left to bottom right.',
              children: [],
            },
          ],
          readOnly: false,
        });
    });

    const zRow = page.locator('tr.schema-row[data-name="z"]');
    await expect(zRow).toBeVisible();

    // 1. Double-clicking the row emits insertElement for <z>
    await zRow.dblclick();
    const posted = await page.evaluate(
      () =>
        (
          window as unknown as {
            __xveElementsHarness: { getOutgoingMessages: () => Array<{ type: string; name?: string }> };
          }
        ).__xveElementsHarness.getOutgoingMessages(),
    );
    expect(posted.some((m) => m.type === 'insertElement' && m.name === 'z')).toBe(true);

    // 2. With Doc column ON, hovering 350ms does NOT open floating tooltip
    await zRow.hover();
    await page.waitForTimeout(350);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);

    // 3. Toggle Doc column OFF -> hovering < 120ms stays hidden, hovering > 300ms reveals shared DocTooltip
    await page.mouse.move(1, 1);
    await page.evaluate(() => {
      (window as unknown as { __xveElementsHarness: { deliver: (m: unknown) => void } })
        .__xveElementsHarness.deliver({ type: 'toggleDocColumn' });
    });
    await expect(page.locator('body')).toHaveClass(/hide-doc/);

    await zRow.hover();
    await page.waitForTimeout(100);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    await page.waitForTimeout(250);
    await expect(page.locator('#docTooltip')).toHaveClass(/visible/);
    await expect(page.locator('#docTooltip')).toContainText('<z>');
    await expect(page.locator('#docTooltip')).toContainText('Elevation of each cell');

    await page.mouse.move(1, 1);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    // Deliver status strip update and verify compact 22px Valid + schema.xsd pills
    await page.evaluate(() => {
      (window as unknown as { __xveElementsHarness: { deliver: (m: unknown) => void } })
        .__xveElementsHarness.deliver({
          type: 'updateStatus',
          status: {
            hasFile: true,
            isXsd: false,
            schemaName: 'modifierDisplay.xsd',
            schemaPath: '/schemas/modifierDisplay.xsd',
            validationIssueCount: 0,
          },
        });
    });
    const strip = page.locator('#elementsStatusStrip');
    await expect(strip).toBeVisible();
    await expect(strip.locator('[data-status-action="validation"]')).toContainText('Valid');
    await expect(strip.locator('[data-status-action="schema"]')).toHaveText('modifierDisplay.xsd');
    await strip.locator('[data-status-action="schema"]').click();
    const statusMsgs = await page.evaluate(() =>
      (
        window as unknown as {
          __xveElementsHarness: { getOutgoingMessages: () => Array<{ type: string; command?: string }> };
        }
      ).__xveElementsHarness.getOutgoingMessages(),
    );
    expect(statusMsgs.some((m) => m.type === 'runCommand' && m.command === 'xmlVisualEditor.openSchemaViewer')).toBe(
      true,
    );

    // Verify nested compositor tree connector lines (solid for required, dotted for optional)
    await page.evaluate(() => {
      (window as unknown as { __xveElementsHarness: { deliver: (m: unknown) => void } })
        .__xveElementsHarness.deliver({
          type: 'updateModel',
          contentModel: [
            {
              name: null,
              node_type: 'choice',
              min_occurs: 1,
              max_occurs: 1,
              current_count: 1,
              is_satisfied: true,
              is_exhausted: false,
              can_insert: false,
              type_name: '',
              documentation: '',
              children: [
                {
                  name: 'firstCellCenter',
                  node_type: 'element',
                  min_occurs: 1,
                  max_occurs: 1,
                  current_count: 1,
                  is_satisfied: true,
                  is_exhausted: true,
                  can_insert: false,
                  type_name: 'PointType',
                  documentation: 'Required choice branch',
                  children: [],
                },
                {
                  name: 'optionalNote',
                  node_type: 'element',
                  min_occurs: 0,
                  max_occurs: 1,
                  current_count: 0,
                  is_satisfied: true,
                  is_exhausted: false,
                  can_insert: true,
                  type_name: 'string',
                  documentation: 'Optional branch',
                  children: [],
                },
              ],
            },
          ],
          readOnly: false,
        });
    });
    await expect(
      page.locator('tr.schema-row[data-name="firstCellCenter"] svg.tree-guides-svg'),
    ).toHaveAttribute('data-guide-style', 'solid');
    await expect(
      page.locator('tr.schema-row[data-name="optionalNote"] svg.tree-guides-svg'),
    ).toHaveAttribute('data-guide-style', 'dotted');

    expect(errors).toEqual([]);
  });

  test('Attributes Helper Panel bundle shows 250ms delayed hover annotation tooltip when Doc column is OFF', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 420, height: 420 });
    await page.goto(getHarnessUrl('attributes-panel.html'));
    await page.waitForFunction(() => {
      const h = (window as unknown as { __xveAttributesHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
        .__xveAttributesHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });

    await page.evaluate(() => {
      (window as unknown as { __xveAttributesHarness: { deliver: (m: unknown) => void } })
        .__xveAttributesHarness.deliver({
          type: 'updateAttributes',
          elementName: 'regular',
          minOccurs: 1,
          attributes: [
            {
              name: 'locationId',
              type_name: 'idStringType',
              use: 'required',
              is_set: true,
              current_value: 'STEPS_BriM',
              default_value: '',
              fixed_value: '',
              enum_values: [],
              documentation: 'Unique grid location identifier.',
            },
          ],
        });
    });

    const attrRow = page.locator('tr.attr-row').first();
    await expect(attrRow).toBeVisible();

    await attrRow.hover();
    await page.waitForTimeout(350);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);

    await page.mouse.move(1, 1);
    await page.evaluate(() => {
      (window as unknown as { __xveAttributesHarness: { deliver: (m: unknown) => void } })
        .__xveAttributesHarness.deliver({ type: 'toggleDocColumn' });
    });

    await attrRow.hover();
    await page.waitForTimeout(100);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    await page.waitForTimeout(250);
    await expect(page.locator('#docTooltip')).toHaveClass(/visible/);
    await expect(page.locator('#docTooltip')).toContainText('@locationId');
    await expect(page.locator('#docTooltip')).toContainText('Unique grid location identifier.');

    await page.mouse.move(1, 1);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    expect(errors).toEqual([]);
  });

  test('Info & XML Actions Helper Panel bundles render cleanly without double-escaping or HTML teardown', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // Info Panel: verify special characters (&) are rendered cleanly once, never double-escaped
    await page.setViewportSize({ width: 420, height: 420 });
    await page.goto(getHarnessUrl('info-panel.html'));
    await page.waitForFunction(() => {
      const h = (window as unknown as { __xveInfoPanelHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
        .__xveInfoPanelHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });
    await page.evaluate(() => {
      (window as unknown as { __xveInfoPanelHarness: { deliver: (m: unknown) => void } })
        .__xveInfoPanelHarness.deliver({
          type: 'updateInfo',
          details: {
            name: 'A&B',
            type_name: 'T&1',
            documentation: 'Docs with <angle> & ampersand',
            xpath: '/root/A&B',
            min_occurs: 1,
            max_occurs: 1,
          },
        });
    });
    await expect(page.locator('h1')).toContainText('<A&B>');
    await expect(page.locator('h1 .badge-type')).toHaveText('T&1');
    await expect(page.locator('.doc-text')).toHaveText('Docs with <angle> & ampersand');
    expect(errors).toEqual([]);
  });

  test('Generate Sample XML File dialog renders all XMLSpy options and emits configured payload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 720, height: 860 });
    await page.goto(getHarnessUrl('sample-xml-dialog.html'));
    await page.waitForFunction(() => {
      const h = (
        window as unknown as {
          __sampleXmlHarness?: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__sampleXmlHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });
    await page.evaluate(() => {
      (
        window as unknown as {
          __sampleXmlHarness: { init: (d: unknown) => void };
        }
      ).__sampleXmlHarness.init({
        schemaFileName: 'grids.xsd',
        schemaFilePath: 'C:/schemas/grids.xsd',
        targetNamespace: 'http://www.wldelft.nl/fews',
        rootElements: ['grids', 'secondaryRoot'],
        defaultRootElement: 'grids',
      });
    });

    await expect(page.locator('.sx-title')).toContainText('Generate Sample XML File');
    await expect(page.locator('.sx-tree-item[data-root-element="grids"]')).toHaveClass(/selected/);

    await page.locator('input[name="choiceStrategy"][value="smallest"]').check();
    await page.locator('input[aria-label="Repeatable element count"]').fill('3');
    await page.getByLabel('Generate non-mandatory elements up to a maximum nesting level of:').check();
    await page.locator('input[aria-label="Maximum nesting level"]').fill('6');
    await page.getByLabel('Generate non-mandatory attributes').check();
    await page.locator('input[name="schemaPathMode"][value="absolute"]').check();
    await page.locator('input[name="sampleValueMode"][value="cycle"]').check();
    await page.locator('.sx-tree-item[data-root-element="secondaryRoot"]').click();

    await page.locator('button[data-action="generate-ok"]').click();

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __sampleXmlHarness: {
            getOutgoingMessages: () => Array<{ type: string; options?: Record<string, unknown> }>;
          };
        }
      ).__sampleXmlHarness.getOutgoingMessages(),
    );
    const gen = msgs.find((m) => m.type === 'generate');
    expect(gen).toBeTruthy();
    expect(gen?.options?.rootElement).toBe('secondaryRoot');
    expect(gen?.options?.choiceStrategy).toBe('smallest');
    expect(gen?.options?.repeatCount).toBe(3);
    expect(gen?.options?.generateOptionalElements).toBe(true);
    expect(gen?.options?.maxNestingDepth).toBe(6);
    expect(gen?.options?.generateOptionalAttributes).toBe(true);
    expect(gen?.options?.schemaPathMode).toBe('absolute');
    expect(gen?.options?.sampleValueMode).toBe('cycle');
    expect(errors).toEqual([]);
  });

  test('Schema Viewer toolbar and context menu expose Generate Sample XML triggers', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl('schema-viewer.html'));
    const overview = LOCATION_SETS_OVERVIEW;
    const rootNode = createLocationSetsRoot();

    await page.evaluate(
      ({ ov, rn }) => {
        (
          window as unknown as {
            __svHarness: {
              loadSchema: (o: unknown, r: unknown, e?: string[]) => void;
            };
          }
        ).__svHarness.loadSchema(ov, rn, [rn.id, rn.compositor?.id ?? '']);
      },
      { ov: overview, rn: rootNode },
    );

    const tbBtn = page.locator('button[data-action="generate-sample-xml"]');
    await expect(tbBtn).toBeVisible();
    await tbBtn.click();

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'generateSampleXml')).toBe(true);
  });
});
