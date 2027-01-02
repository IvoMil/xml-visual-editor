import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { getHarnessUrl } from './fixtures';

function getSchemaHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'schema-viewer.html'),
  ).toString();
}

const NESTED_GROUP_TABLE_TREE = {
  nodeId: '/schema[1]',
  name: 'schema',
  type: 'element' as const,
  value: '',
  line: 1,
  column: 1,
  isTableCandidate: true,
  isHybridTableCandidate: false,
  childCount: 2,
  siblingIndex: 1,
  siblingCount: 1,
  attributes: [],
  tableRuns: [],
  children: [
    {
      nodeId: '/schema[1]/complexType[1]',
      name: 'complexType',
      type: 'element' as const,
      value: '',
      line: 2,
      column: 3,
      isTableCandidate: false,
      isHybridTableCandidate: true,
      childCount: 1,
      siblingIndex: 1,
      siblingCount: 2,
      attributes: [{ name: 'name', value: 'OuterComplexType' }],
      tableRuns: [],
      children: [
        {
          nodeId: '/schema[1]/complexType[1]/sequence[1]',
          name: 'sequence',
          type: 'element' as const,
          value: '',
          line: 3,
          column: 5,
          isTableCandidate: false,
          isHybridTableCandidate: false,
          childCount: 0,
          siblingIndex: 1,
          siblingCount: 1,
          attributes: [],
          tableRuns: [],
          children: [],
        },
      ],
    },
    {
      nodeId: '/schema[1]/complexType[2]',
      name: 'complexType',
      type: 'element' as const,
      value: '',
      line: 5,
      column: 3,
      isTableCandidate: false,
      isHybridTableCandidate: true,
      childCount: 1,
      siblingIndex: 2,
      siblingCount: 2,
      attributes: [{ name: 'name', value: 'SecondComplexType' }],
      tableRuns: [],
      children: [
        {
          nodeId: '/schema[1]/complexType[2]/sequence[1]',
          name: 'sequence',
          type: 'element' as const,
          value: '',
          line: 6,
          column: 5,
          isTableCandidate: true,
          isHybridTableCandidate: false,
          childCount: 2,
          siblingIndex: 1,
          siblingCount: 1,
          attributes: [],
          tableRuns: [],
          children: [
            {
              nodeId: '/schema[1]/complexType[2]/sequence[1]/group[1]',
              name: 'group',
              type: 'element' as const,
              value: '',
              line: 7,
              column: 7,
              isTableCandidate: false,
              isHybridTableCandidate: true,
              childCount: 0,
              siblingIndex: 1,
              siblingCount: 2,
              attributes: [
                { name: 'ref', value: 'app:PrimaryGroup' },
                { name: 'minOccurs', value: '0' },
                { name: 'maxOccurs', value: 'unbounded' },
              ],
              tableRuns: [],
              children: [],
            },
            {
              nodeId: '/schema[1]/complexType[2]/sequence[1]/group[2]',
              name: 'group',
              type: 'element' as const,
              value: '',
              line: 8,
              column: 7,
              isTableCandidate: false,
              isHybridTableCandidate: true,
              childCount: 0,
              siblingIndex: 2,
              siblingCount: 2,
              attributes: [
                { name: 'ref', value: 'app:SecondaryGroup' },
                { name: 'minOccurs', value: '0' },
              ],
              tableRuns: [],
              children: [],
            },
          ],
        },
      ],
    },
  ],
};

function makeTallSchemaFixture() {
  const kids = Array.from({ length: 18 }, (_, i) => ({
    itemKind: 'element',
    element: {
      id: `el:/root/item${i}`,
      name: `item${i}`,
      typeName: i === 12 ? 'DeepType' : 'xs:string',
      isSimpleContent: i !== 12,
      minOccurs: 0,
      maxOccurs: 1,
      hasChildren: i === 12,
      documentation: `Field number ${i}`,
    },
  }));
  return {
    overview: {
      schemaId: 'tall',
      title: 'tall.xsd',
      files: ['tall.xsd'],
      rootElements: [{ id: 'el:/root', name: 'root', kind: 'element' }],
      complexTypes: [],
      simpleTypes: [],
      listEntries: [{ id: 'el:/root', kind: 'element', name: 'root', canOpenDiagram: true }],
    },
    rootNode: {
      id: 'el:/root',
      name: 'root',
      typeName: 'RootType',
      isSimpleContent: false,
      minOccurs: 1,
      maxOccurs: 1,
      hasChildren: true,
      compositor: { id: 'comp:root', kind: 'sequence', minOccurs: 1, maxOccurs: 1, children: kids },
    },
    initialExpandedIds: ['el:/root', 'comp:root'],
    selectedNodeId: 'el:/root',
  };
}

test.describe('UX Feedback Polish — XSD Switcher, Viewport Anchor, Toolbar Menus & Nested MD Copy', () => {
  test('SchemaToolbar uses List-Diagram-Grid-Text order, 100% reset, right-click hide menu, and keeps expanded node in view', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 520 });
    await page.goto(getSchemaHarnessUrl());
    await page.waitForFunction(() => Boolean((window as unknown as { __svHarness?: unknown }).__svHarness));
    await page.evaluate((p) => {
      (
        window as unknown as {
          __svHarness: {
            loadSchema: (
              o: unknown,
              r: unknown,
              e?: string[],
              s?: string,
            ) => void;
          };
        }
      ).__svHarness.loadSchema(p.overview, p.rootNode, p.initialExpandedIds, p.selectedNodeId);
    }, makeTallSchemaFixture());

    const modes = await page.locator('.sv-mode-switcher button[data-view-mode]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-view-mode')),
    );
    expect(modes).toEqual(['list', 'diagram', 'grid', 'text']);

    // Zoom out then click 100% reset button
    await page.locator('button[title="Zoom out"]').click();
    await expect(page.locator('.sv-zoom-readout')).not.toHaveText('100%');
    await page.locator('button[data-sv-action="zoom-reset"]').click();
    await expect(page.locator('.sv-zoom-readout')).toHaveText('100%');

    // Text mode switcher sends switchXsdView('text')
    await page.locator('button[data-view-mode="text"]').click();
    // Right-click Sample XML and Docs buttons -> custom disable/hide menu
    await page.locator('button[data-action="generate-sample-xml"]').click({ button: 'right' });
    await expect(page.locator('.xve-tb-context-menu')).toContainText('xmlVisualEditor.ui.hiddenToolbarButtons');
    await page.locator('.xve-tb-context-menu button[data-action="disable-xve-feature"]').click();

    await page.locator('button[data-sv-action="toggle-docs"]').click({ button: 'right' });
    await expect(page.locator('.xve-tb-context-menu')).toContainText('xmlVisualEditor.schemaViewer.showInlineDocs');
    await page.locator('.xve-tb-context-menu button[data-action="disable-xve-feature"]').click();

    // Expand deep node item12 and assert viewport keeps it visible
    const toggle = page.locator('.sv-toggle-btn[data-target-id="el:/root/item12"]');
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await page.evaluate(() => {
      (
        window as unknown as {
          __svHarness: {
            expandNodeResult: (nodeId: string, compositor: unknown) => void;
          };
        }
      ).__svHarness.expandNodeResult('el:/root/item12', {
        id: 'comp:item12',
        kind: 'sequence',
        minOccurs: 1,
        maxOccurs: 1,
        children: Array.from({ length: 10 }, (_, j) => ({
          itemKind: 'element',
          element: {
            id: `el:/root/item12/sub${j}`,
            name: `sub${j}`,
            isSimpleContent: true,
            minOccurs: 0,
            maxOccurs: 1,
            hasChildren: false,
          },
        })),
      });
    });
    await expect(page.locator('.sv-element[data-node-id="el:/root/item12/sub0"]')).toBeVisible();

    const vpRect = await page.locator('.sv-canvas-viewport').boundingBox();
    const nodeRect = await page.locator('.sv-element[data-node-id="el:/root/item12"] > rect').first().boundingBox();
    expect(vpRect && nodeRect).toBeTruthy();
    expect(nodeRect!.y).toBeGreaterThanOrEqual(vpRect!.y - 2);
    expect(nodeRect!.y + nodeRect!.height).toBeLessThanOrEqual(vpRect!.y + vpRect!.height + 2);

    const msgs = await page.evaluate(() =>
      (window as unknown as { __svHarness: { getOutgoingMessages: () => Array<{ type: string; targetView?: string; payload?: { settingKey?: string } }> } }).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'switchXsdView' && m.targetView === 'text')).toBe(true);
    expect(msgs.some((m) => m.type === 'disableFeature' && m.payload?.settingKey === 'xmlVisualEditor.ui.hiddenToolbarButtons')).toBe(true);
    expect(msgs.some((m) => m.type === 'disableFeature' && m.payload?.settingKey === 'xmlVisualEditor.schemaViewer.showInlineDocs')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Nested <group> (2) Copy as Markdown Table (context menu & MD toolbar button) copies inner table', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t, 'file:///harness/schema.xsd', true), NESTED_GROUP_TABLE_TREE);

    // Expand <schema> root if collapsed so complexType (2) table is visible
    const schemaToggle = page.locator('.g-row[data-node-id="/schema[1]"] .expand-toggle[data-expanded="false"]');
    if ((await schemaToggle.count()) > 0) await schemaToggle.click();

    // Expand complexType (2) group header if collapsed
    const ctGroupToggle = page.locator(
      '.g-row[data-node-id="/schema[1]/complexType[1]#group"] .expand-toggle[data-expanded="false"]',
    );
    if ((await ctGroupToggle.count()) > 0) await ctGroupToggle.click();

    // Expand sequence drill-cell inside SecondComplexType
    const seqToggle = page.locator(
      '.g-row.r-trow[data-node-id="/schema[1]/complexType[2]"] .t-cell .expand-toggle[data-expanded="false"]',
    );
    if ((await seqToggle.count()) > 0) await seqToggle.first().click();

    const groupHeader = page.locator(
      '.g-row.r-tregion-label[data-node-id="/schema[1]/complexType[2]/sequence[1]/group[1]#group"]',
    );
    await expect(groupHeader).toBeVisible();

    // Expand group (2) header if collapsed so inner rows are rendered
    const groupToggle = groupHeader.locator('.expand-toggle[data-expanded="false"]');
    if ((await groupToggle.count()) > 0) await groupToggle.click();

    // 1. Context menu Copy as Markdown Table on nested group header
    await groupHeader.click({ button: 'right' });
    await page.locator('.g-context-menu [data-action="copy-table-markdown"]').click();
    let msgs = (await page.evaluate(() => window.__harness.getMessages())) as Array<{
      type: string;
      mode?: string;
      text?: string;
    }>;
    const ctxMd = [...msgs].reverse().find((m) => m.type === 'copyToClipboard' && m.mode === 'markdown');
    expect(ctxMd?.text).toContain('@ref');
    expect(ctxMd?.text).toContain('app:PrimaryGroup');
    expect(ctxMd?.text).toContain('app:SecondaryGroup');
    expect(ctxMd?.text).not.toContain('OuterComplexType');

    // 2. Toolbar MD button copies the same inner group table
    await groupHeader.click();
    await page.locator('button[data-tb-action="copy-markdown"]').click();
    msgs = (await page.evaluate(() => window.__harness.getMessages())) as Array<{
      type: string;
      mode?: string;
      text?: string;
    }>;
    const tbMd = [...msgs].reverse().find((m) => m.type === 'copyToClipboard' && m.mode === 'markdown');
    expect(tbMd?.text).toContain('app:PrimaryGroup');
    expect(tbMd?.text).not.toContain('OuterComplexType');

    // 3. Right-click Pin Headers in GridToolbar opens disable menu with exact setting key
    await page.locator('button[data-tb-action="toggle-sticky-headers"]').click({ button: 'right' });
    await expect(page.locator('.xve-tb-context-menu')).toContainText('xmlVisualEditor.grid.stickyHeaders');
    expect(errors).toEqual([]);
  });

  test('Read-Only XSD GridToolbar renders List-Diagram-Grid-Text order with SchemaToolbar styling', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t, 'file:///schema.xsd', true), NESTED_GROUP_TABLE_TREE);
    const modes = await page.locator('.g-toolbar .sv-mode-switcher button[data-xsd-view]').evaluateAll((els) =>
      els.map((el) => ({
        view: el.getAttribute('data-xsd-view'),
        cls: el.className,
      })),
    );
    expect(modes.map((m) => m.view)).toEqual(['list', 'diagram', 'grid', 'text']);
    expect(modes.every((m) => m.cls.includes('sv-btn') && m.cls.includes('sv-icon-btn'))).toBe(true);
    const activeBg = await page.locator('.g-toolbar .sv-btn.active[data-xsd-view="grid"]').evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(activeBg).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('Grid drill-box arrow navigation unsticks after + -> Down and supports XMLSpy row/cell arrows', async ({ page }) => {
    const nestedTableTree = {
      nodeId: '/cfg[1]',
      name: 'cfg',
      type: 'element' as const,
      value: '',
      line: 1,
      column: 1,
      isTableCandidate: true,
      isHybridTableCandidate: false,
      childCount: 2,
      siblingIndex: 1,
      siblingCount: 1,
      attributes: [],
      tableRuns: [],
      children: [
        {
          nodeId: '/cfg[1]/activity[1]',
          name: 'activity',
          type: 'element' as const,
          value: '',
          line: 2,
          column: 3,
          isTableCandidate: false,
          isHybridTableCandidate: true,
          childCount: 2,
          siblingIndex: 1,
          siblingCount: 2,
          attributes: [],
          tableRuns: [],
          children: [
            {
              nodeId: '/cfg[1]/activity[1]/props[1]',
              name: 'props',
              type: 'element' as const,
              value: '',
              line: 3,
              column: 5,
              isTableCandidate: true,
              isHybridTableCandidate: false,
              childCount: 2,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              tableRuns: [],
              children: [
                {
                  nodeId: '/cfg[1]/activity[1]/props[1]/entry[1]',
                  name: 'entry',
                  type: 'element' as const,
                  value: '',
                  line: 4,
                  column: 7,
                  isTableCandidate: false,
                  isHybridTableCandidate: false,
                  childCount: 0,
                  siblingIndex: 1,
                  siblingCount: 2,
                  attributes: [{ name: 'key', value: 'k1' }, { name: 'value', value: 'v1' }],
                  tableRuns: [],
                  children: [],
                },
                {
                  nodeId: '/cfg[1]/activity[1]/props[1]/entry[2]',
                  name: 'entry',
                  type: 'element' as const,
                  value: '',
                  line: 5,
                  column: 7,
                  isTableCandidate: false,
                  isHybridTableCandidate: false,
                  childCount: 0,
                  siblingIndex: 2,
                  siblingCount: 2,
                  attributes: [{ name: 'key', value: 'k2' }, { name: 'value', value: 'v2' }],
                  tableRuns: [],
                  children: [],
                },
              ],
            },
            {
              nodeId: '/cfg[1]/activity[1]/enabled[1]',
              name: 'enabled',
              type: 'element' as const,
              value: 'true',
              line: 7,
              column: 5,
              isTableCandidate: false,
              isHybridTableCandidate: false,
              childCount: 0,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              tableRuns: [],
              children: [],
            },
          ],
        },
        {
          nodeId: '/cfg[1]/activity[2]',
          name: 'activity',
          type: 'element' as const,
          value: '',
          line: 9,
          column: 3,
          isTableCandidate: false,
          isHybridTableCandidate: true,
          childCount: 2,
          siblingIndex: 2,
          siblingCount: 2,
          attributes: [],
          tableRuns: [],
          children: [
            {
              nodeId: '/cfg[1]/activity[2]/props[1]',
              name: 'props',
              type: 'element' as const,
              value: '',
              line: 10,
              column: 5,
              isTableCandidate: false,
              isHybridTableCandidate: false,
              childCount: 0,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              tableRuns: [],
              children: [],
            },
            {
              nodeId: '/cfg[1]/activity[2]/enabled[1]',
              name: 'enabled',
              type: 'element' as const,
              value: 'false',
              line: 11,
              column: 5,
              isTableCandidate: false,
              isHybridTableCandidate: false,
              childCount: 0,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              tableRuns: [],
              children: [],
            },
          ],
        },
      ],
    };

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), nestedTableTree);
    const rootToggle = page.locator('.g-row[data-node-id="/cfg[1]"] .expand-toggle[data-expanded="false"]');
    if ((await rootToggle.count()) > 0) await rootToggle.click();
    const grpToggle = page.locator('.g-row[data-node-id="/cfg[1]/activity[1]#group"] .expand-toggle[data-expanded="false"]');
    if ((await grpToggle.count()) > 0) await grpToggle.click();

    // Row -> Right enters first cell; Left from leftmost cell returns to whole row
    await page.locator('.g-row.r-trow[data-node-id="/cfg[1]/activity[1]"] > .t-rowid').click();
    await page.keyboard.press('ArrowRight');
    let sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange?.activeColumnId).toBe('/cfg[1]#col/props');

    await page.keyboard.press('ArrowLeft');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange).toBeNull();
    expect(sel.nodeIds).toContain('/cfg[1]/activity[1]');

    // Enter props cell, expand with +, ArrowDown into drill-box, ArrowDown again (must NOT stay stuck!)
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('+');
    await page.keyboard.press('ArrowDown');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange).toBeNull();
    expect(sel.nodeIds).toEqual(['/cfg[1]/activity[1]/props[1]/entry[1]#group']);

    // Expand inner table, step into entry[1] row -> Right -> @key -> Right -> @value -> Right -> jumps to outer `enabled` col!
    await page.keyboard.press('+');
    await page.keyboard.press('ArrowDown');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.nodeIds).toEqual(['/cfg[1]/activity[1]/props[1]/entry[1]']);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange?.activeColumnId).toBe('/cfg[1]/activity[1]/props[1]#col/@value');

    await page.keyboard.press('ArrowRight');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange?.activeColumnId).toBe('/cfg[1]#col/enabled');

    // Outermost rightmost cell -> Right stays put
    await page.keyboard.press('ArrowRight');
    sel = await page.evaluate(() => window.__harness.getSelectionSnapshot());
    expect(sel.cellRange?.activeColumnId).toBe('/cfg[1]#col/enabled');
  });

  test('Table Mode OFF section selection shades indent rail including off-gutter icon', async ({ page }) => {
    const locTree = {
      nodeId: '/locations[1]',
      name: 'locations',
      type: 'element' as const,
      value: '',
      line: 1,
      column: 1,
      isTableCandidate: false,
      isHybridTableCandidate: false,
      childCount: 1,
      siblingIndex: 1,
      siblingCount: 1,
      attributes: [],
      tableRuns: [],
      children: [
        {
          nodeId: '/locations[1]/location[1]',
          name: 'location',
          type: 'element' as const,
          value: '',
          line: 2,
          column: 3,
          isTableCandidate: false,
          isHybridTableCandidate: false,
          childCount: 2,
          siblingIndex: 1,
          siblingCount: 1,
          attributes: [{ name: 'id', value: 'all_catchments' }],
          tableRuns: [],
          children: [
            {
              nodeId: '/locations[1]/location[1]/x[1]',
              name: 'x',
              type: 'element' as const,
              value: '0',
              line: 3,
              column: 5,
              isTableCandidate: false,
              isHybridTableCandidate: false,
              childCount: 0,
              siblingIndex: 1,
              siblingCount: 1,
              attributes: [],
              tableRuns: [],
              children: [],
            },
          ],
        },
      ],
    };
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), locTree);
    await page.locator('.g-row[data-node-id="/locations[1]"] .expand-toggle').click();
    await page.locator('.g-row[data-node-id="/locations[1]/location[1]"] .expand-toggle').click();
    // Single container opens with Table Mode OFF; click its header to select entire section
    await page.locator('.g-row[data-node-id="/locations[1]/location[1]"] > .c-name').click();

    const gutter = page.locator('.g-row[data-node-id="/locations[1]/location[1]/@id"] > .g-tm-off-gutter');
    await expect(gutter).toHaveClass(/in-section-selected/);
    await expect(gutter).toHaveClass(/in-section-left-edge/);
    const iconBg = await gutter.locator('.toggle-icon').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(iconBg).toBe('rgba(0, 0, 0, 0)');
  });

  test('Empty Grid View lets user type root element name or paste XML directly', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.goto(getHarnessUrl());
    await page.evaluate(() => window.__harness.deliverMessage({ type: 'clearTree', reason: 'empty', readOnly: false }));

    const input = page.locator('[data-testid="empty-root-input"]');
    await expect(input).toBeVisible();
    await input.fill('stations');
    await input.press('Enter');

    let msgs = (await page.evaluate(() => window.__harness.getMessages())) as Array<{
      type: string;
      rootName?: string;
      includeXmlDecl?: boolean;
      text?: string;
    }>;
    expect(msgs.some((m) => m.type === 'createRootElement' && m.rootName === 'stations' && m.includeXmlDecl === true)).toBe(true);

    // Pasting XML directly inside the empty root input dispatches pasteRequest
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="empty-root-input"]') as HTMLInputElement;
      const dt = new DataTransfer();
      dt.setData('text/plain', '<root><item/></root>');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    msgs = (await page.evaluate(() => window.__harness.getMessages())) as Array<{
      type: string;
      text?: string;
    }>;
    expect(msgs.some((m) => m.type === 'pasteRequest' && m.text === '<root><item/></root>')).toBe(true);
  });

  test('HTML Docs dialog supports Compact / Comfortable layout density toggle', async ({ page }) => {
    const dialogUrl = pathToFileURL(
      path.resolve(__dirname, '..', '..', '..', 'test-harness', 'html-docs-dialog.html'),
    ).toString();
    await page.setViewportSize({ width: 900, height: 760 });
    await page.goto(dialogUrl);
    await page.waitForFunction(() => Boolean((window as unknown as { __htmlDocsDialogHarness?: unknown }).__htmlDocsDialogHarness));
    await page.evaluate(() => {
      (window as unknown as { __htmlDocsDialogHarness: { init: (d: unknown) => void } }).__htmlDocsDialogHarness.init({
        schemaFileName: 'sample.xsd',
        schemaBaseName: 'sample',
        schemaFilePath: 'C:/schemas/sample.xsd',
        defaultDiagramTheme: 'xmlspyClassic',
        activeVsCodeThemeKind: 'light',
        defaultScope: 'full',
        defaultIncludeDiagrams: true,
        defaultIncludeChildDiagrams: true,
        defaultLayoutDensity: 'comfortable',
      });
    });

    await expect(page.locator('input[name="layoutDensity"][value="comfortable"]')).toBeChecked();
    await page.locator('input[name="layoutDensity"][value="compact"]').check();
    await page.locator('button[data-action="export-html"]').click();
    const msgs = await page.evaluate(() =>
      (window as unknown as { __htmlDocsDialogHarness: { getOutgoingMessages: () => Array<{ type: string; selection?: { layoutDensity?: string } }> } }).__htmlDocsDialogHarness.getOutgoingMessages(),
    );
    const submit = msgs.find((m) => m.type === 'submit');
    expect(submit?.selection?.layoutDensity).toBe('compact');
  });
});
