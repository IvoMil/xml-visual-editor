import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { locateGridNodeLineInXml } from '../../services/split-view-sync-service';
import { findXmlNodeIdAtOffset } from '../../utils/xml-node-locator';
import { buildGridTableCsv } from '../../services/table-csv-export';
import {
  buildSuggestedHtmlFilename,
  renderStandaloneXsdHtml,
} from '../../schema-viewer/xsd-html-exporter';
import { formatAttrColumns, renderStaticSchemaSvg } from '../../schema-viewer/xsd-html-svg';
import { computeSchemaLayout } from '../../schema-viewer/model/schema-layout';
import { measureAttributesBox } from '../../schema-viewer/model/schema-layout-measure';
import { resolveDiagramThemeId } from '../../schema-viewer/model/diagram-theme-palette';
import type {
  SchemaElementNode,
  SchemaOverview,
} from '../../shared-protocol/schema-viewer-protocol';

describe('Split View Sync, Grid Table CSV Export & Standalone XSD HTML Docs', () => {
  describe('Bidirectional Split View sync helpers (Text <-> Grid)', () => {
    const sampleXml = [
      '<?xml version="1.0"?>',
      '<!-- <regular locationId="fake"/> -->',
      '<grids>',
      '  <regular locationId="AWRA">',
      '    <rows>61</rows>',
      '  </regular>',
      '  <regular locationId="Brisbane">',
      '    <rows>19</rows>',
      '  </regular>',
      '</grids>',
    ].join('\n');

    it('locates exact indexed elements and attributes in both directions', () => {
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids'), 2);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/regular[1]'), 3);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/regular[1]/@locationId'), 3);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/regular[1]/rows'), 4);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/regular[2]'), 6);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/regular[2]/rows'), 7);
      assert.strictEqual(locateGridNodeLineInXml(sampleXml, '/grids/missing'), -1);

      // Text -> Grid sync via findXmlNodeIdAtOffset
      const brisbaneRowsOff = sampleXml.indexOf('<rows>19</rows>') + 2;
      assert.strictEqual(findXmlNodeIdAtOffset(sampleXml, brisbaneRowsOff), '/grids[1]/regular[2]/rows[1]');
    });

    it('uses a distinct custom SVG icon for Split View and exposes it in both Text View and Grid View', () => {
      const pkgPath = path.resolve(__dirname, '../../../package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        contributes: {
          commands: Array<{ command: string; icon?: unknown }>;
          menus: { 'editor/title': Array<{ command?: string; when?: string; group?: string }> };
        };
      };
      const splitCmd = pkg.contributes.commands.find((c) => c.command === 'xmlVisualEditor.openSplitView');
      assert.ok(splitCmd && typeof splitCmd.icon === 'object', 'Split View must use custom light/dark SVG icons');
      const titleEntries = pkg.contributes.menus['editor/title'].filter(
        (m) => m.command === 'xmlVisualEditor.openSplitView' && m.group?.startsWith('navigation@'),
      );
      assert.ok(
        titleEntries.some((m) => m.when?.includes('editorLangId == xml')),
        'Split View icon must appear in Text View navigation bar',
      );
      assert.ok(
        titleEntries.some((m) => m.when?.includes('xmlVisualEditor.gridView')),
        'Split View icon must appear in Grid View navigation bar',
      );
    });
  });

  describe('buildGridTableCsv (One-Click Table CSV Export)', () => {
    it('emits UTF-8 BOM and RFC 4180 quoted fields for Excel compatibility', () => {
      const csv = buildGridTableCsv(
        ['@locationId', 'description', 'rows'],
        [
          ['AWRA', 'Grid, "North" Region', '61'],
          ['Brisbane', 'Line1\nLine2', '19'],
        ],
      );
      assert.ok(csv.startsWith('\uFEFF'), 'CSV should begin with UTF-8 BOM');
      assert.strictEqual(
        csv,
        '\uFEFF@locationId,description,rows\r\nAWRA,"Grid, ""North"" Region",61\r\nBrisbane,"Line1\nLine2",19\r\n',
      );
    });
  });

  describe('DelftFEWS-style Standalone XSD HTML Docs & Diagram Themes', () => {
    const rootNode: SchemaElementNode = {
      id: 'el:/grids',
      name: 'grids',
      typeName: 'GridsComplexType',
      minOccurs: 1,
      maxOccurs: 1,
      isSimpleContent: false,
      hasChildren: true,
      documentation: 'Root container for spatial grids.',
      attributes: [{ name: 'version', type: 'xs:string', use: 'optional' }],
      source: { file: 'grids.xsd', line: 10 },
      compositor: {
        id: 'cmp:0',
        kind: 'sequence',
        minOccurs: 1,
        maxOccurs: 1,
        children: [
          {
            itemKind: 'element',
            element: {
              id: 'el:/grids/regular',
              name: 'regular',
              typeName: 'RegularGridComplexType',
              minOccurs: 0,
              maxOccurs: null,
              isSimpleContent: false,
              hasChildren: true,
              attributes: [{ name: 'locationId', type: 'idStringType', use: 'required' }],
              compositor: {
                id: 'cmp:1',
                kind: 'sequence',
                minOccurs: 1,
                maxOccurs: 1,
                children: [
                  {
                    itemKind: 'element',
                    element: {
                      id: 'el:/grids/regular/rows',
                      name: 'rows',
                      typeName: 'int',
                      minOccurs: 1,
                      maxOccurs: 1,
                      isSimpleContent: true,
                      hasChildren: false,
                      documentation: 'Number of rows in grid',
                      attributes: [],
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    };

    const overview: SchemaOverview = {
      schemaId: 's1',
      title: 'grids.xsd',
      targetNamespace: 'http://fews.wldelft.nl/fews',
      rootElements: [{ id: 'el:/grids', name: 'grids', kind: 'element' }],
      complexTypes: [{ id: 'ct:GridsComplexType', name: 'GridsComplexType', kind: 'complexType' }],
      simpleTypes: [],
      files: ['grids.xsd', 'sharedTypes.xsd'],
      listEntries: [
        {
          id: 'el:/grids',
          name: 'grids',
          kind: 'element',
          typeName: 'GridsComplexType',
          documentation: 'Root container <grids> & metadata.',
          source: { file: 'grids.xsd', line: 12 },
        },
      ],
    };

    it('builds descriptive -xve default filenames reflecting scope & diagram choices', () => {
      assert.strictEqual(
        buildSuggestedHtmlFilename('grids', {
          scope: 'full',
          includeDiagrams: true,
          includeChildDiagrams: true,
        }),
        'grids-docs-diagrams-xve.html',
      );
      assert.strictEqual(
        buildSuggestedHtmlFilename('grids', {
          scope: 'full',
          includeDiagrams: true,
          includeChildDiagrams: false,
        }),
        'grids-docs-root-diagram-xve.html',
      );
      assert.strictEqual(
        buildSuggestedHtmlFilename('grids', {
          scope: 'full',
          includeDiagrams: false,
          includeChildDiagrams: false,
        }),
        'grids-docs-nodiagrams-xve.html',
      );
      assert.strictEqual(
        buildSuggestedHtmlFilename(
          'grids',
          { scope: 'subtree', includeDiagrams: true, includeChildDiagrams: true },
          'firstCellCenter',
        ),
        'grids-firstCellCenter-docs-diagrams-xve.html',
      );
    });

    it('renders Document Outline before Components Overview, Expand/Collapse controls, child diagrams, partial XPath, and theme palettes', () => {
      const svg = renderStaticSchemaSvg(rootNode);
      assert.ok(svg.includes('<svg ') && svg.includes('grids') && svg.includes('regular'));

      const fullHtml = renderStandaloneXsdHtml(overview, rootNode, {
        includeDiagrams: true,
        includeChildDiagrams: true,
        diagramTheme: 'xmlspyClassic',
        scope: 'full',
        sourceSchemaFile: 'grids.xsd',
      });
      assert.ok(fullHtml.includes('<!DOCTYPE html>'));
      assert.ok(fullHtml.indexOf('Document Outline') < fullHtml.indexOf('Components Overview'));
      assert.ok(fullHtml.includes('Expand All') && fullHtml.includes('Collapse All') && fullHtml.includes('Expand to Level 2'));
      assert.ok(fullHtml.includes('#FEFDE0'), 'XMLSpy Classic theme uses pale-yellow diagram canvas');
      assert.ok((fullHtml.match(/class="xve-svg-diagram"/g) ?? []).length === 2, 'Root + child complex element diagrams included');
      assert.ok(!fullHtml.includes('<img src="diagrams/'), 'Must be 100% self-contained with inline SVGs');

      const noDiagHtml = renderStandaloneXsdHtml(overview, rootNode, {
        includeDiagrams: false,
        includeChildDiagrams: false,
        diagramTheme: resolveDiagramThemeId('auto', 'dark'),
        scope: 'subtree',
        parentXPath: '/grids/regular/firstCellCenter',
        sourceSchemaFile: 'grids.xsd',
        sourceSchemaLine: 294,
      });
      assert.strictEqual((noDiagHtml.match(/class="xve-svg-diagram"/g) ?? []).length, 0);
      assert.ok(noDiagHtml.includes('/grids/regular/firstCellCenter'));
      assert.ok(noDiagHtml.includes('grids.xsd:294'));
      assert.ok(noDiagHtml.includes('--page-bg: #1E1E1E'), 'Dark theme styles full HTML page background');
      assert.ok(noDiagHtml.includes('--sidebar-bg: #252526'), 'Dark theme styles sidebar surface');
      assert.ok(noDiagHtml.includes('--text-color: #D4D4D4'), 'Dark theme styles body text');

      const hcHtml = renderStandaloneXsdHtml(overview, rootNode, {
        includeDiagrams: true,
        includeChildDiagrams: false,
        diagramTheme: 'highContrast',
        scope: 'full',
        sourceSchemaFile: 'grids.xsd',
      });
      assert.ok(hcHtml.includes('--page-bg: #000000'), 'High Contrast theme uses pure black page bg');
      assert.ok(hcHtml.includes('--border-color: #6FC3DF'), 'High Contrast theme uses high-contrast borders');
    });

    it('renders tighter compact SVG layouts, borderless compact HTML CSS, and non-overlapping attribute columns', () => {
      const expandedIds = new Set<string>([rootNode.id, rootNode.compositor!.id]);
      const normalLayout = computeSchemaLayout(rootNode, {
        expandedIds,
        showInlineDocs: false,
        showAttributes: true,
        compact: false,
      });
      const compactLayout = computeSchemaLayout(rootNode, {
        expandedIds,
        showInlineDocs: false,
        showAttributes: true,
        compact: true,
      });
      assert.ok(compactLayout.height < normalLayout.height, `Expected compact height ${compactLayout.height} < normal ${normalLayout.height}`);
      assert.ok(compactLayout.width < normalLayout.width, `Expected compact width ${compactLayout.width} < normal ${normalLayout.width}`);

      const compactSvg = renderStaticSchemaSvg(rootNode, false, true);
      assert.ok(compactSvg.includes('class="xve-svg-compact"'));

      const longAttrs = [
        { name: 'timeZone', type: 'string', use: 'required' as const },
        { name: 'validationRuleSetId', type: 'cfg:stringType', use: 'optional' as const },
      ];
      const box = measureAttributesBox(longAttrs, false);
      assert.ok(box.width > 168, `Expected attribute box to widen for long name/type, got ${box.width}`);
      const cols = formatAttrColumns(longAttrs[1], box.width, false);
      const totalChars = cols.nameText.length + cols.typeText.length;
      assert.ok(totalChars * 6.4 < box.width - 20, `Expected non-overlapping attribute columns, got "${cols.nameText}" / "${cols.typeText}" in ${box.width}px`);

      const compactHtml = renderStandaloneXsdHtml(overview, rootNode, {
        includeDiagrams: true,
        includeChildDiagrams: true,
        diagramTheme: 'xmlspyClassic',
        scope: 'full',
        layoutDensity: 'compact',
      });
      assert.ok(compactHtml.includes('data-density="compact"'));
      assert.ok(compactHtml.includes('class="xve-svg-diagram"'));
      assert.ok(compactHtml.includes('class="xve-svg-compact"'));
      assert.ok(compactHtml.includes('body[data-density="compact"] .diagram-box { border: none;'));
    });

    it('links repeated complex types directly to the first documented element, avoids duplicate IDs, and filters subtree Components Overview', () => {
      const geoPointChild = (name: string, includeChildren: boolean): SchemaElementNode => ({
        id: `el:/gridCorners/${name}`,
        name,
        typeName: 'GeoPointComplexType',
        minOccurs: 1,
        maxOccurs: 1,
        isSimpleContent: false,
        hasChildren: true,
        attributes: [],
        source: { file: 'grids.xsd', line: name === 'upperLeft' ? 335 : 340 },
        compositor: includeChildren
          ? {
              id: `cmp:${name}`,
              kind: 'sequence',
              minOccurs: 1,
              maxOccurs: 1,
              children: [
                {
                  itemKind: 'element',
                  element: {
                    id: `el:/gridCorners/${name}/x`,
                    name: 'x',
                    typeName: 'double',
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
                    id: `el:/gridCorners/${name}/y`,
                    name: 'y',
                    typeName: 'double',
                    minOccurs: 1,
                    maxOccurs: 1,
                    isSimpleContent: true,
                    hasChildren: false,
                    attributes: [],
                  },
                },
              ],
            }
          : undefined,
      });

      const gridCornersRoot: SchemaElementNode = {
        id: 'el:/gridCorners',
        name: 'gridCorners',
        typeName: 'GridCornersComplexType',
        minOccurs: 1,
        maxOccurs: 1,
        isSimpleContent: false,
        hasChildren: true,
        attributes: [],
        source: { file: 'grids.xsd', line: 28 },
        compositor: {
          id: 'cmp:corners',
          kind: 'sequence',
          minOccurs: 1,
          maxOccurs: 1,
          children: [
            { itemKind: 'element', element: geoPointChild('upperLeft', true) },
            { itemKind: 'element', element: geoPointChild('lowerRight', false) },
          ],
        },
      };

      const subOverview: SchemaOverview = {
        ...overview,
        listEntries: [
          { id: 'ct:IrregularGridComplexType', name: 'IrregularGridComplexType', kind: 'complexType' },
          { id: 'ct:GridCornersComplexType', name: 'GridCornersComplexType', kind: 'complexType' },
        ],
      };

      const html = renderStandaloneXsdHtml(subOverview, gridCornersRoot, {
        includeDiagrams: true,
        includeChildDiagrams: true,
        diagramTheme: 'visualStudioLight',
        scope: 'subtree',
        parentXPath: '/grids/regular/gridCorners',
        sourceSchemaFile: 'grids.xsd',
        sourceSchemaLine: 28,
      });

      assert.ok(
        html.includes('href="#element-gridcorners-upperleft"><strong>upperLeft</strong> (<code>GeoPointComplexType</code>)</a>'),
        'Repeated type ref-notice must link directly to the first documented element',
      );
      assert.strictEqual(
        (html.match(/id="type-geopointcomplextype"/g) ?? []).length,
        1,
        'Each complex type anchor ID must appear exactly once',
      );
      assert.strictEqual(
        (html.match(/id="type-double"/g) ?? []).length,
        0,
        'Simple built-in types must not emit duplicate type-* anchors',
      );
      assert.ok(
        html.includes('GridCornersComplexType') && html.includes('GeoPointComplexType'),
        'Subtree Components Overview includes referenced subtree types',
      );
      assert.ok(
        !html.includes('IrregularGridComplexType'),
        'Subtree Components Overview omits unrelated schema types',
      );
    });
  });
});
