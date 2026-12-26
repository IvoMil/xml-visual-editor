import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  buildContentModelRows,
  ContentModelNode,
  getElementsScript,
  getStyles,
  getTableHtml,
} from '../../shared/schema-table-renderer';
import { getAttributesPanelHtml } from '../../panels/attributes-panel-html';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../../schema-viewer/mock/location-sets-fixture';

function getHarnessUrl(fileName: string): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', fileName),
  ).toString();
}

test.describe('Helper Panel Double-Click Insert, 250ms Hover Annotation Pop-up & Sample XML Dialog', () => {
  test('Elements Helper Panel supports double-click insert and 250ms delayed hover annotation tooltip when Doc is hidden', async ({
    page,
  }) => {
    const zNode: ContentModelNode = {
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
    };
    const rows = buildContentModelRows(zNode, 0, { rowIndex: 0 });
    const tableHtml = getTableHtml(rows, { v2Mode: true, showFilter: true });
    const fullDoc = `<!DOCTYPE html><html><head><style>${getStyles()}</style></head><body>
      <div id="contentRoot"></div>
      <div id="docTooltip" class="doc-tooltip" role="tooltip"></div>
      <script>
        window.__posted = [];
        window.__state = {};
        window.acquireVsCodeApi = () => ({
          postMessage: (m) => window.__posted.push(m),
          getState: () => window.__state,
          setState: (s) => { window.__state = s; },
        });
      </script>
      <script>${getElementsScript()}</script>
    </body></html>`;

    await page.setViewportSize({ width: 420, height: 520 });
    await page.setContent(fullDoc);
    await page.evaluate((html) => {
      window.postMessage({ type: 'updateContent', html }, '*');
    }, tableHtml);

    const zRow = page.locator('tr.schema-row[data-name="z"]');
    await expect(zRow).toBeVisible();

    // 1. Double-clicking the row inserts <z>
    await zRow.dblclick();
    const posted = await page.evaluate(
      () => (window as unknown as { __posted: Array<{ type: string; name?: string }> }).__posted,
    );
    expect(posted.some((m) => m.type === 'insertElement' && m.name === 'z')).toBe(true);

    // 2. With Doc column ON, hovering 350ms does NOT open floating tooltip
    await zRow.hover();
    await page.waitForTimeout(350);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);

    // 3. Toggle Doc column OFF -> hovering < 120ms stays hidden, hovering > 300ms reveals tooltip
    await page.mouse.move(1, 1);
    await page.evaluate(() => window.postMessage({ type: 'toggleDocColumn' }, '*'));
    await expect(page.locator('body')).toHaveClass(/hide-doc/);

    await zRow.hover();
    await page.waitForTimeout(100);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    await page.waitForTimeout(250);
    await expect(page.locator('#docTooltip')).toHaveClass(/visible/);
    await expect(page.locator('#docTooltip')).toContainText('<z>');
    await expect(page.locator('#docTooltip')).toContainText('Elevation of each cell');

    // Moving mouse away hides tooltip immediately
    await page.mouse.move(1, 1);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
  });

  test('Attributes Helper Panel shows 250ms delayed hover annotation tooltip when Doc column is OFF', async ({
    page,
  }) => {
    const rawHtml = getAttributesPanelHtml(
      { tagColor: '#4EC9B0', attrColor: '#9CDCFE', attrValueColor: '#CE9178' },
      '',
    ).replace(
      'const vscode = acquireVsCodeApi();',
      'window.__state = {}; window.__posted = []; const vscode = { postMessage: (m) => window.__posted.push(m), getState: () => window.__state, setState: (s) => { window.__state = s; } };',
    );

    await page.setViewportSize({ width: 420, height: 420 });
    await page.setContent(rawHtml);
    await page.evaluate(() => {
      window.postMessage(
        {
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
        },
        '*',
      );
    });

    const attrRow = page.locator('tr.attr-row').first();
    await expect(attrRow).toBeVisible();

    // Doc column visible -> no custom hover pop-up
    await attrRow.hover();
    await page.waitForTimeout(350);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);

    // Toggle Doc column OFF -> tooltip appears only after 250ms delay
    await page.mouse.move(1, 1);
    await page.evaluate(() => window.postMessage({ type: 'toggleDocColumn' }, '*'));
    await attrRow.hover();
    await page.waitForTimeout(100);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
    await page.waitForTimeout(250);
    await expect(page.locator('#docTooltip')).toHaveClass(/visible/);
    await expect(page.locator('#docTooltip')).toContainText('@locationId');
    await expect(page.locator('#docTooltip')).toContainText('Unique grid location identifier.');

    await page.mouse.move(1, 1);
    await expect(page.locator('#docTooltip')).not.toHaveClass(/visible/);
  });

  test('Generate Sample XML File dialog renders all XMLSpy options and emits configured payload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 720, height: 860 });
    await page.goto(getHarnessUrl('sample-xml-dialog.html'));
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

    // Configure options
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
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(getHarnessUrl('schema-viewer.html'));
    await page.evaluate(
      ({ overview, rootNode }) => {
        (
          window as unknown as {
            __svHarness: {
              loadSchema: (o: unknown, r: unknown, e?: string[], s?: string, m?: 'diagram' | 'list') => void;
            };
          }
        ).__svHarness.loadSchema(overview, rootNode, undefined, undefined, 'diagram');
      },
      { overview: LOCATION_SETS_OVERVIEW, rootNode: createLocationSetsRoot() },
    );

    await page.locator('button[data-action="generate-sample-xml"]').click();
    await page.locator('.sv-element').first().click({ button: 'right' });
    await expect(page.locator('.sv-context-menu [data-action="generate-sample-xml"]')).toBeVisible();
    await page.locator('.sv-context-menu [data-action="generate-sample-xml"]').click();

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.filter((m) => m.type === 'generateSampleXml').length).toBe(2);
  });
});
