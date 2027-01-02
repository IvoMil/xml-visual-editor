import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { renderStandaloneXsdHtml } from '../../schema-viewer/xsd-html-exporter';
import { renderBatchHtmlDocsIndex } from '../../schema-viewer/xsd-html-index-builder';
import { getHarnessUrl, INTERACTION_TREE } from './fixtures';

function getSchemaHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'schema-viewer.html'),
  ).toString();
}

function getHtmlDocsDialogHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'html-docs-dialog.html'),
  ).toString();
}

test.describe('One-Click Table CSV Export & XSD HTML Docs Export', () => {
  test('Grid View context menu exports visible table rows as RFC 4180 CSV', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]').click();

    const firstRowCell = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    await firstRowCell.click({ button: 'right' });

    const exportBtn = page.locator('.g-context-item[data-action="export-table-csv"]');
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    const msgs = await page.evaluate(() => window.__harness.getMessages());
    const csvMsg = msgs.find(
      (m: unknown) => (m as { type?: string }).type === 'exportTableCsv',
    ) as { tableName?: string; csvContent?: string } | undefined;
    expect(csvMsg).toBeDefined();
    expect(csvMsg?.tableName).toBe('item');
    expect(csvMsg?.csvContent).toContain('label');
    expect(csvMsg?.csvContent).toContain('Alpha');
    expect(csvMsg?.csvContent).toContain('Beta');
    expect(errors).toEqual([]);
  });

  test('Schema Viewer toolbar exposes HTML Docs export button and emits exportHtmlDocs', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getSchemaHarnessUrl());
    await page.waitForFunction(() => Boolean((window as unknown as { __svHarness?: unknown }).__svHarness));

    await page.evaluate(() => {
      const h = (
        window as unknown as {
          __svHarness: { loadSchema: (o: unknown, r: unknown, e?: string[]) => void };
        }
      ).__svHarness;
      h.loadSchema(
        {
          schemaId: 's1',
          title: 'grids.xsd',
          rootElements: [{ id: 'el:/grids', name: 'grids', kind: 'element' }],
          complexTypes: [],
          simpleTypes: [],
          files: ['grids.xsd'],
          listEntries: [],
        },
        {
          id: 'el:/grids',
          name: 'grids',
          minOccurs: 1,
          maxOccurs: 1,
          isSimpleContent: false,
          hasChildren: false,
          attributes: [],
        },
        ['el:/grids'],
      );
    });

    const htmlBtn = page.locator('[data-sv-action="export-html-docs"]');
    await expect(htmlBtn).toBeVisible();
    await htmlBtn.click();

    const themeSelect = page.locator('[data-sv-action="diagram-theme"]');
    await expect(themeSelect).toBeVisible();
    await page.evaluate(() => document.body.classList.add('vscode-light'));
    await themeSelect.selectOption('xmlspyClassic');
    await expect(page.locator('.sv-app')).toHaveAttribute('data-diagram-theme', 'xmlspyClassic');
    const canvasBg = await page.locator('.sv-app').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(canvasBg).toBe('rgb(254, 253, 224)');

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __svHarness: { getOutgoingMessages: () => Array<{ type: string; theme?: string }> };
        }
      ).__svHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'exportHtmlDocs')).toBe(true);
    expect(msgs.some((m) => m.type === 'setDiagramTheme' && m.theme === 'xmlspyClassic')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('HTML Docs pop-up dialog pre-selects active theme, updates filename preview live, and emits selection', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 900, height: 760 });
    await page.goto(getHtmlDocsDialogHarnessUrl());
    await page.waitForFunction(() =>
      Boolean((window as unknown as { __htmlDocsDialogHarness?: unknown }).__htmlDocsDialogHarness),
    );

    await page.evaluate(() => {
      const h = (
        window as unknown as {
          __htmlDocsDialogHarness: { init: (d: unknown) => void };
        }
      ).__htmlDocsDialogHarness;
      h.init({
        schemaFileName: 'grids.xsd',
        schemaBaseName: 'grids',
        schemaFilePath: 'C:/schemas/grids.xsd',
        partialContext: {
          elementName: 'firstCellCenter',
          elementPath: ['grids', 'regular', 'firstCellCenter'],
          sourceFile: 'grids.xsd',
          sourceLine: 294,
        },
        defaultDiagramTheme: 'xmlspyClassic',
        activeVsCodeThemeKind: 'light',
        defaultScope: 'subtree',
        defaultIncludeDiagrams: true,
        defaultIncludeChildDiagrams: true,
      });
    });

    await expect(page.locator('[data-testid="suggested-filename"]')).toHaveText(
      'grids-firstCellCenter-docs-diagrams-xve.html',
    );
    await expect(
      page.locator('input[name="diagramTheme"][value="xmlspyClassic"]'),
    ).toBeChecked();

    await page.locator('input[name="scope"][value="full"]').check();
    await expect(page.locator('[data-testid="suggested-filename"]')).toHaveText(
      'grids-docs-diagrams-xve.html',
    );

    await page.locator('input[data-option="includeChildDiagrams"]').uncheck();
    await expect(page.locator('[data-testid="suggested-filename"]')).toHaveText(
      'grids-docs-root-diagram-xve.html',
    );

    await page.locator('input[data-option="includeDiagrams"]').uncheck();
    await expect(page.locator('input[data-option="includeChildDiagrams"]')).toBeDisabled();
    await expect(page.locator('[data-testid="suggested-filename"]')).toHaveText(
      'grids-docs-nodiagrams-xve.html',
    );

    await page.locator('input[data-option="includeDiagrams"]').check();
    await page.locator('input[name="diagramTheme"][value="visualStudioDark"]').check();
    await page.locator('[data-action="export-html"]').click();

    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __htmlDocsDialogHarness: {
            getOutgoingMessages: () => Array<{
              type: string;
              selection?: {
                scope: string;
                includeDiagrams: boolean;
                includeChildDiagrams: boolean;
                diagramTheme: string;
              };
            }>;
          };
        }
      ).__htmlDocsDialogHarness.getOutgoingMessages(),
    );
    const submitMsg = msgs.find((m) => m.type === 'submit');
    expect(submitMsg?.selection).toEqual({
      scope: 'full',
      includeDiagrams: true,
      includeChildDiagrams: false,
      diagramTheme: 'visualStudioDark',
      layoutDensity: 'comfortable',
    });

    await page.keyboard.press('Escape');
    const afterEsc = await page.evaluate(() =>
      (
        window as unknown as {
          __htmlDocsDialogHarness: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__htmlDocsDialogHarness.getOutgoingMessages(),
    );
    expect(afterEsc.some((m) => m.type === 'cancel')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Generated HTML docs cross-reference links expand and highlight the documented element', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const html = renderStandaloneXsdHtml(
      {
        schemaId: 's1',
        title: 'grids.xsd',
        rootElements: [{ id: 'el:/grids', name: 'grids', kind: 'element' }],
        complexTypes: [{ id: 'ct:GridCornersComplexType', name: 'GridCornersComplexType', kind: 'complexType' }],
        simpleTypes: [],
        files: ['grids.xsd', 'sharedTypes.xsd'],
        listEntries: [
          { id: 'ct:GridCornersComplexType', name: 'GridCornersComplexType', kind: 'complexType' },
          { id: 'ct:IrregularGridComplexType', name: 'IrregularGridComplexType', kind: 'complexType' },
        ],
      },
      {
        id: 'el:/gridCorners',
        name: 'gridCorners',
        typeName: 'GridCornersComplexType',
        minOccurs: 1,
        maxOccurs: 1,
        isSimpleContent: false,
        hasChildren: true,
        attributes: [],
        compositor: {
          id: 'cmp:0',
          kind: 'sequence',
          minOccurs: 1,
          maxOccurs: 1,
          children: [
            {
              itemKind: 'element',
              element: {
                id: 'el:/gridCorners/upperLeft',
                name: 'upperLeft',
                typeName: 'GeoPointComplexType',
                minOccurs: 1,
                maxOccurs: 1,
                isSimpleContent: false,
                hasChildren: true,
                attributes: [],
                compositor: {
                  id: 'cmp:1',
                  kind: 'sequence',
                  minOccurs: 1,
                  maxOccurs: 1,
                  children: [
                    {
                      itemKind: 'element',
                      element: {
                        id: 'el:/gridCorners/upperLeft/x',
                        name: 'x',
                        typeName: 'double',
                        minOccurs: 1,
                        maxOccurs: 1,
                        isSimpleContent: true,
                        hasChildren: false,
                        attributes: [],
                      },
                    },
                  ],
                },
              },
            },
            {
              itemKind: 'element',
              element: {
                id: 'el:/gridCorners/lowerRight',
                name: 'lowerRight',
                typeName: 'GeoPointComplexType',
                minOccurs: 1,
                maxOccurs: 1,
                isSimpleContent: false,
                hasChildren: true,
                attributes: [],
              },
            },
          ],
        },
      },
      {
        includeDiagrams: true,
        includeChildDiagrams: true,
        diagramTheme: 'visualStudioLight',
        scope: 'subtree',
        parentXPath: '/grids/regular/gridCorners',
        sourceSchemaFile: 'grids.xsd',
        sourceSchemaLine: 28,
      },
    );

    await page.setViewportSize({ width: 1200, height: 760 });
    await page.setContent(html);

    // Collapse upperLeft first, then click the cross-reference link inside lowerRight
    await page.evaluate(() => {
      const d = document.querySelector('#element-gridcorners-upperleft > details') as HTMLDetailsElement | null;
      if (d) d.open = false;
    });
    const upperLeftDetails = page.locator('#element-gridcorners-upperleft > details');
    await expect(upperLeftDetails).not.toHaveAttribute('open', '');

    const refLink = page.locator('#element-gridcorners-lowerright .ref-jump-link');
    await expect(refLink).toBeVisible();
    await expect(refLink).toContainText('upperLeft');
    await expect(refLink).toContainText('GeoPointComplexType');
    await refLink.click();

    await expect(upperLeftDetails).toHaveAttribute('open', '');
    await expect(page.locator('#element-gridcorners-upperleft')).toHaveClass(/xve-jump-highlight/);
    expect(errors).toEqual([]);
  });

  test('Batch HTML Docs dialog locks scope to complete schema, supports folder browse, and emits batch payload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 900, height: 760 });
    await page.goto(getHtmlDocsDialogHarnessUrl());
    await page.waitForFunction(() =>
      Boolean((window as unknown as { __htmlDocsDialogHarness?: unknown }).__htmlDocsDialogHarness),
    );

    await page.evaluate(() => {
      const h = (
        window as unknown as {
          __htmlDocsDialogHarness: { init: (d: unknown) => void };
        }
      ).__htmlDocsDialogHarness;
      h.init({
        schemaFileName: 'grids.xsd',
        schemaBaseName: 'grids',
        schemaFilePath: 'C:/schemas',
        batchMode: {
          schemaCount: 4,
          sourceFileCount: 12,
          defaultOutputDir: 'C:/schemas/xve-schema-docs',
          schemaNames: ['grids.xsd', 'locationSets.xsd'],
          skippedXmlFiles: [
            {
              fileName: 'RunErlauf1BEnsemble.xml',
              reason: 'Schema could not be loaded: http://nffs.wldelft.nl/schemas/pi-schemas/pi_parameters.xsd',
            },
          ],
        },
        defaultDiagramTheme: 'xmlspyClassic',
        activeVsCodeThemeKind: 'light',
        defaultScope: 'full',
        defaultIncludeDiagrams: true,
        defaultIncludeChildDiagrams: true,
      });
    });

    await expect(page.locator('[data-testid="batch-output-section"]')).toBeVisible();
    await expect(page.locator('[data-testid="batch-schema-list"]')).toContainText('locationSets.xsd');
    await expect(page.locator('[data-testid="batch-skipped-warning"]')).toContainText('RunErlauf1BEnsemble.xml');
    await expect(page.locator('[data-testid="suggested-filename"]')).toHaveText(
      '<schema>-docs-diagrams-xve.html (+ index.html)',
    );
    await expect(page.locator('input[name="scope"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="batch-output-dir"]')).toHaveValue(
      'C:/schemas/xve-schema-docs',
    );

    await page.locator('[data-action="browse-output-dir"]').click();
    await page.evaluate(() => {
      const h = (
        window as unknown as {
          __htmlDocsDialogHarness: { deliverMessage: (m: unknown) => void };
        }
      ).__htmlDocsDialogHarness;
      h.deliverMessage({ type: 'outputDirSelected', path: 'D:/exported-docs' });
    });
    await expect(page.locator('[data-testid="batch-output-dir"]')).toHaveValue('D:/exported-docs');
    await expect(page.locator('input[data-option="generateIndex"]')).toBeChecked();

    await page.locator('[data-action="export-html"]').click();
    const msgs = await page.evaluate(() =>
      (
        window as unknown as {
          __htmlDocsDialogHarness: {
            getOutgoingMessages: () => Array<{ type: string; selection?: Record<string, unknown> }>;
          };
        }
      ).__htmlDocsDialogHarness.getOutgoingMessages(),
    );
    expect(msgs.some((m) => m.type === 'browseOutputDir')).toBe(true);
    const submitMsg = msgs.find((m) => m.type === 'submit');
    expect(submitMsg?.selection).toEqual({
      scope: 'full',
      includeDiagrams: true,
      includeChildDiagrams: true,
      diagramTheme: 'xmlspyClassic',
      layoutDensity: 'comfortable',
      outputDir: 'D:/exported-docs',
      generateIndex: true,
    });
    expect(errors).toEqual([]);
  });

  test('Batch HTML Docs index.html portal filters schema cards live in Dark and Light themes', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    for (const themeId of ['visualStudioDark', 'visualStudioLight'] as const) {
      const html = renderBatchHtmlDocsIndex(
        [
          {
            schemaFileName: 'grids.xsd',
            outputFileName: 'grids-docs-diagrams-xve.html',
            title: 'Grids Schema',
            targetNamespace: 'http://example.org/grids',
            elementCount: 18,
            typeCount: 9,
            sourceXmlCount: 4,
          },
          {
            schemaFileName: 'filters.xsd',
            outputFileName: 'filters-docs-diagrams-xve.html',
            title: 'Filters Schema',
            targetNamespace: 'http://example.org/filters',
            elementCount: 7,
            typeCount: 3,
            sourceXmlCount: 1,
          },
        ],
        themeId,
      );

      await page.setViewportSize({ width: 1100, height: 700 });
      await page.setContent(html);

      await expect(page.locator('#schemaGrid .card:not(.hidden)')).toHaveCount(2);
      await expect(page.locator('#filterCount')).toHaveText('2 shown');

      await page.locator('#schemaFilter').fill('grids');
      await expect(page.locator('#schemaGrid .card:not(.hidden)')).toHaveCount(1);
      await expect(page.locator('#filterCount')).toHaveText('1 shown');
      await expect(page.locator('#schemaGrid .card:not(.hidden)')).toContainText('grids.xsd');

      await page.locator('#schemaFilter').fill('');
      await expect(page.locator('#schemaGrid .card:not(.hidden)')).toHaveCount(2);
    }
    expect(errors).toEqual([]);
  });

  test('Grid Editor displays validation banner, inline error badge, and Smart Fix lightbulb popover', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]').click();

    await page.evaluate(() => {
      const h = window.__harness as unknown as {
        setDiagnostics: (d: unknown[]) => void;
      };
      h.setDiagnostics([
        {
          line: 4,
          column: 5,
          message: "Element 'label' is out of sequence order in 'item'",
          severity: 'error',
          hasFix: true,
        },
      ]);
    });

    await expect(page.locator('[data-testid="grid-validation-banner"]')).toBeVisible();
    await expect(page.locator('[data-testid="grid-validation-banner"]')).toContainText('1 error');

    const bulb = page.locator('.g-smartfix-btn[data-fix-line="4"]').first();
    await expect(bulb).toBeVisible();
    await bulb.click();

    await expect(page.locator('[data-testid="grid-smartfix-popover"]')).toBeVisible();
    await page.evaluate(() => {
      const h = window.__harness as unknown as {
        setSmartFixOptions: (line: number, nodeId: string, fixes: unknown[]) => void;
      };
      h.setSmartFixOptions(4, '/root[1]/items[1]/item[1]/label[1]', [
        {
          id: 'qf-0',
          title: "Reorder children of '<item>' to match XSD sequence",
          isPreferred: true,
          kind: 'quickfix',
        },
      ]);
    });

    const fixBtn = page.locator('[data-testid="grid-smartfix-popover"] [data-fix-id="qf-0"]');
    await expect(fixBtn).toBeVisible();
    await fixBtn.click();

    const msgs = await page.evaluate(() => window.__harness.getMessages());
    expect(msgs.some((m: unknown) => (m as { type?: string }).type === 'requestSmartFixes')).toBe(true);
    expect(
      msgs.some(
        (m: unknown) =>
          (m as { type?: string; fixId?: string }).type === 'applySmartFix' &&
          (m as { fixId?: string }).fixId === 'qf-0',
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Compact HTML Docs toggles compact borderless SVG diagrams with reduced height', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const html = renderStandaloneXsdHtml(
      {
        schemaId: 's2',
        title: 'rules.xsd',
        rootElements: [{ id: 'el:/rules', name: 'rules', kind: 'element' }],
        complexTypes: [{ id: 'ct:RulesType', name: 'RulesType', kind: 'complexType' }],
        simpleTypes: [],
        files: ['rules.xsd'],
        listEntries: [{ id: 'ct:RulesType', name: 'RulesType', kind: 'complexType' }],
      },
      {
        id: 'el:/rules',
        name: 'rules',
        typeName: 'RulesType',
        minOccurs: 1,
        maxOccurs: 1,
        isSimpleContent: false,
        hasChildren: true,
        attributes: [
          { name: 'timeZone', type: 'string', use: 'required' },
          { name: 'validationRuleSetId', type: 'cfg:stringType', use: 'optional' },
        ],
        compositor: {
          id: 'cmp:r',
          kind: 'sequence',
          minOccurs: 1,
          maxOccurs: 1,
          children: [
            {
              itemKind: 'element',
              element: {
                id: 'el:/rules/logLevel',
                name: 'logLevel',
                typeName: 'string',
                minOccurs: 1,
                maxOccurs: 1,
                isSimpleContent: true,
                hasChildren: false,
                attributes: [],
              },
            },
            {
              itemKind: 'element',
              element: {
                id: 'el:/rules/unit',
                name: 'unit',
                typeName: 'string',
                minOccurs: 1,
                maxOccurs: 1,
                isSimpleContent: true,
                hasChildren: false,
                attributes: [],
              },
            },
          ],
        },
      },
      {
        includeDiagrams: true,
        includeChildDiagrams: true,
        diagramTheme: 'xmlspyClassic',
        scope: 'full',
        layoutDensity: 'compact',
      },
    );

    await page.setContent(html);
    const compactSvg = page.locator('.xve-svg-compact').first();
    const normalSvg = page.locator('.xve-svg-diagram').first();
    const diagBox = page.locator('.diagram-box').first();

    await expect(compactSvg).toBeVisible();
    await expect(normalSvg).toBeHidden();
    const compactBorder = await diagBox.evaluate((el) => getComputedStyle(el).borderTopWidth);
    expect(compactBorder).toBe('0px');
    const compactBox = await compactSvg.boundingBox();
    expect(compactBox).not.toBeNull();

    // Switch live to Comfortable Spacing
    await page.locator('#density-toggle').click();
    await expect(normalSvg).toBeVisible();
    await expect(compactSvg).toBeHidden();
    const normalBox = await normalSvg.boundingBox();
    expect(normalBox).not.toBeNull();
    expect(compactBox!.height).toBeLessThan(normalBox!.height);
    expect(errors).toEqual([]);
  });
});
