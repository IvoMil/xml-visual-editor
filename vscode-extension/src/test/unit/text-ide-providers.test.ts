import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { findMatchingTagPair, getXmlTokenAtOffset } from '../../providers/xml-tag-match';
import { XmlHoverProvider } from '../../providers/xml-hover-provider';
import { XmlLinkedEditingProvider } from '../../providers/xml-linked-editing-provider';
import { XmlDefinitionProvider } from '../../providers/xml-definition-provider';
import {
  XmlDocumentSymbolProvider,
  XmlFoldingRangeProvider,
  parseXmlOutline,
} from '../../providers/xml-symbol-provider';
import { EngineClient } from '../../engine/engine-client';
import { SchemaService } from '../../services/schema-service';

function makeDoc(content: string, fsPath = '/workspace/Grids.xml'): vscode.TextDocument {
  const lines = content.split('\n');
  const starts: number[] = [];
  let acc = 0;
  for (const line of lines) {
    starts.push(acc);
    acc += line.length + 1;
  }
  const offsetAt = (pos: vscode.Position): number => starts[pos.line] + pos.character;
  const positionAt = (offset: number): vscode.Position => {
    for (let i = starts.length - 1; i >= 0; i--) {
      if (offset >= starts[i]) return new vscode.Position(i, offset - starts[i]);
    }
    return new vscode.Position(0, 0);
  };
  return {
    uri: vscode.Uri.file(fsPath),
    languageId: 'xml',
    lineCount: lines.length,
    getText: () => content,
    offsetAt,
    positionAt,
    lineAt: (line: number) => ({
      text: lines[line] ?? '',
      range: new vscode.Range(line, 0, line, (lines[line] ?? '').length),
    }),
  } as unknown as vscode.TextDocument;
}

describe('Text View IDE Providers (Hover, Linked Tag Rename, Go-to-XSD, Outline & Folding)', () => {
  let origGetConfig: typeof vscode.workspace.getConfiguration;
  const configValues = new Map<string, unknown>();

  beforeEach(() => {
    configValues.clear();
    origGetConfig = vscode.workspace.getConfiguration;
    (vscode.workspace as unknown as { getConfiguration: unknown }).getConfiguration = () => ({
      get: (key: string, def: unknown) => (configValues.has(key) ? configValues.get(key) : def),
    });
  });

  afterEach(() => {
    (vscode.workspace as unknown as { getConfiguration: unknown }).getConfiguration = origGetConfig;
  });

  describe('xml-tag-match helpers', () => {
    it('detects element names and attribute names with accurate elementPath', () => {
      const xml = '<grids><regular locationId="AWRA"><rows>61</rows></regular></grids>';
      const regToken = getXmlTokenAtOffset(xml, xml.indexOf('regular') + 2);
      assert.strictEqual(regToken?.kind, 'element');
      assert.strictEqual(regToken?.elementLocalName, 'regular');
      assert.deepStrictEqual(regToken?.elementPath, ['grids', 'regular']);

      const attrToken = getXmlTokenAtOffset(xml, xml.indexOf('locationId') + 3);
      assert.strictEqual(attrToken?.kind, 'attribute');
      assert.strictEqual(attrToken?.attributeName, 'locationId');
      assert.deepStrictEqual(attrToken?.elementPath, ['grids', 'regular']);
    });

    it('matches nested same-name opening and closing tags cleanly in both directions', () => {
      const xml = '<box><box id="inner">hi</box></box>';
      const outerOpen = xml.indexOf('<box>') + 2;
      const outerPair = findMatchingTagPair(xml, outerOpen);
      assert.ok(outerPair);
      assert.strictEqual(xml.slice(outerPair.openNameStart, outerPair.openNameEnd), 'box');
      assert.strictEqual(outerPair.closeNameStart, xml.lastIndexOf('</box>') + 2);

      const innerClose = xml.indexOf('</box>') + 3;
      const innerPair = findMatchingTagPair(xml, innerClose);
      assert.ok(innerPair);
      assert.strictEqual(innerPair.openNameStart, xml.indexOf('<box id="inner">') + 1);

      assert.strictEqual(findMatchingTagPair('<self/>', 2), null);
    });
  });

  describe('XmlHoverProvider', () => {
    it('renders element type, cardinality, docs, enums, and XSD link; respects disable toggle', async () => {
      const xml = '<grids>\n  <geoDatum>WGS 1984</geoDatum>\n</grids>';
      const doc = makeDoc(xml);
      const fakeEngine = {
        isReady: () => true,
        sendRequest: () =>
          Promise.resolve({
            name: 'geoDatum',
            type_name: 'geoDatumEnumStringType',
            documentation: 'Coordinate system of the grid.',
            min_occurs: 1,
            max_occurs: 1,
            enum_values: ['LOCAL', 'WGS 1984'],
            source_file: '/schemas/grids.xsd',
            source_line: 142,
          }),
      } as unknown as EngineClient;
      const fakeSchema = {
        getSchemaIdForDocument: () => 'schema_1',
      } as unknown as SchemaService;

      const provider = new XmlHoverProvider(fakeEngine, fakeSchema);
      const pos = new vscode.Position(1, 5);
      const hover = await provider.provideHover(doc, pos, {} as vscode.CancellationToken);
      assert.ok(hover);
      const md = (hover.contents as unknown as vscode.MarkdownString).value;
      assert.ok(md.includes('<geoDatum>'));
      assert.ok(md.includes('geoDatumEnumStringType'));
      assert.ok(md.includes('Coordinate system of the grid.'));
      assert.ok(md.includes('WGS 1984'));
      assert.ok(md.includes('grids.xsd:142'));
      const openMatch = md.match(/command:xmlVisualEditor\.openSchemaViewer\?([^)]+)/);
      assert.ok(openMatch, 'Open in XSD Diagram link should encode hovered elementPath');
      const openArgs = JSON.parse(decodeURIComponent(openMatch[1])) as Array<{
        uri: string;
        elementPath: string[];
      }>;
      assert.deepStrictEqual(openArgs[0].elementPath, ['grids', 'geoDatum']);

      configValues.set('editor.enableHoverDocs', false);
      const disabled = await provider.provideHover(doc, pos, {} as vscode.CancellationToken);
      assert.strictEqual(disabled, null);
    });
  });

  describe('XmlLinkedEditingProvider', () => {
    it('returns matching open/close ranges (incl. 1-char tags & comment skipping) and respects disable toggle', () => {
      const xml = '<regular>\n  <!-- <y>comment</y> -->\n  <y>0.0</y>\n</regular>';
      const doc = makeDoc(xml);
      const provider = new XmlLinkedEditingProvider();
      const pos = new vscode.Position(2, 3);

      const res = provider.provideLinkedEditingRanges(doc, pos, {} as vscode.CancellationToken);
      assert.ok(res);
      assert.strictEqual(res.ranges.length, 2);
      assert.ok(res.wordPattern?.test(''), 'wordPattern must allow empty intermediate edit for 1-char tag rename');
      assert.ok(res.wordPattern?.test('z'));

      configValues.set('editor.enableLinkedTagRename', false);
      assert.strictEqual(
        provider.provideLinkedEditingRanges(doc, pos, {} as vscode.CancellationToken),
        null,
      );
    });
  });

  describe('XmlDefinitionProvider', () => {
    it('jumps to XSD source_file and source_line and respects disable toggle', async () => {
      const xml = '<grids>\n  <regular locationId="AWRA"/>\n</grids>';
      const doc = makeDoc(xml);
      const fakeEngine = {
        isReady: () => true,
        sendRequest: (method: string) => {
          if (method === 'helper.getAttributesPanelData') {
            return Promise.resolve({
              attributes: [{ name: 'locationId', source_file: '/schemas/sharedTypes.xsd', source_line: 88 }],
            });
          }
          return Promise.resolve({ source_file: '/schemas/grids.xsd', source_line: 24 });
        },
      } as unknown as EngineClient;
      const fakeSchema = {
        getSchemaIdForDocument: () => 'schema_1',
        getSchemaFilePathForDocument: () => '/schemas/grids.xsd',
      } as unknown as SchemaService;

      const provider = new XmlDefinitionProvider(fakeEngine, fakeSchema);
      const attrLoc = await provider.provideDefinition(
        doc,
        new vscode.Position(1, 14),
        {} as vscode.CancellationToken,
      );
      assert.ok(attrLoc);
      assert.strictEqual(attrLoc.uri.fsPath, '/schemas/sharedTypes.xsd');
      assert.strictEqual((attrLoc.range as unknown as vscode.Position).line, 87);

      configValues.set('editor.enableGoToDefinition', false);
      assert.strictEqual(
        await provider.provideDefinition(doc, new vscode.Position(1, 4), {} as vscode.CancellationToken),
        null,
      );
    });
  });

  describe('XmlDocumentSymbolProvider & XmlFoldingRangeProvider', () => {
    it('builds hierarchical outline with locationId/text details and comment/element folds', () => {
      const xml = [
        '<!-- Header',
        '     Comment -->',
        '<grids>',
        '  <regular locationId="AWRA">',
        '    <rows>61</rows>',
        '  </regular>',
        '</grids>',
      ].join('\n');
      const doc = makeDoc(xml);

      const { roots } = parseXmlOutline(xml);
      assert.strictEqual(roots.length, 1);
      assert.strictEqual(roots[0].name, 'grids');
      assert.strictEqual(roots[0].children[0].detail, 'locationId="AWRA"');
      assert.strictEqual(roots[0].children[0].children[0].detail, '61');

      const symProvider = new XmlDocumentSymbolProvider();
      const syms = symProvider.provideDocumentSymbols(doc, {} as vscode.CancellationToken);
      assert.strictEqual(syms.length, 1);
      assert.strictEqual(syms[0].children[0].detail, 'locationId="AWRA"');

      const foldProvider = new XmlFoldingRangeProvider();
      const folds = foldProvider.provideFoldingRanges(doc, {}, {} as vscode.CancellationToken);
      assert.ok(folds.some((f) => f.start === 0 && f.end === 1 && f.kind === vscode.FoldingRangeKind.Comment));
      assert.ok(folds.some((f) => f.start === 2 && f.end === 6));
      assert.ok(folds.some((f) => f.start === 3 && f.end === 5));

      configValues.set('editor.enableOutlineAndBreadcrumbs', false);
      assert.deepStrictEqual(symProvider.provideDocumentSymbols(doc, {} as vscode.CancellationToken), []);
      assert.deepStrictEqual(
        foldProvider.provideFoldingRanges(doc, {}, {} as vscode.CancellationToken),
        [],
      );
    });
  });

  describe('package.json manifest invariants', () => {
    it('names Tools submenu "XML Visual Editor Tools", aligns More Actions order, and enables [xml] linkedEditing', () => {
      const pkgPath = path.resolve(__dirname, '../../../package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        contributes: {
          submenus: Array<{ id: string; label: string }>;
          menus: {
            'editor/title': Array<{ command?: string; submenu?: string; group?: string }>;
            'xmlVisualEditor.editorTitleTools': Array<{
              command?: string;
              submenu?: string;
              group?: string;
            }>;
          };
          configurationDefaults: { '[xml]': Record<string, unknown> };
        };
      };

      const toolsSub = pkg.contributes.submenus.find(
        (s) => s.id === 'xmlVisualEditor.editorTitleTools',
      );
      assert.strictEqual(toolsSub?.label, 'XML Visual Editor Tools');

      assert.strictEqual(
        pkg.contributes.configurationDefaults['[xml]']['editor.linkedEditing'],
        true,
        '[xml] configurationDefaults must enable editor.linkedEditing',
      );

      const toolsEntries = pkg.contributes.menus['xmlVisualEditor.editorTitleTools'];
      const toolsCmds = toolsEntries.map((m) => m.command ?? m.submenu);
      const overflowCmds = pkg.contributes.menus['editor/title']
        .filter((m) => m.group?.startsWith('0_xve_'))
        .map((m) => m.command ?? m.submenu);
      assert.deepStrictEqual(
        overflowCmds,
        toolsCmds,
        'More Actions overflow XML Visual Editor commands must match XML Visual Editor Tools in exact order',
      );

      const topCommon = toolsEntries
        .filter((m) => m.group?.startsWith('1_common@'))
        .map((m) => m.command);
      assert.deepStrictEqual(topCommon, [
        'xmlVisualEditor.prettyPrint',
        'xmlVisualEditor.checkWellFormedness',
        'xmlVisualEditor.fixAllSafeIssues',
        'xmlVisualEditor.loadSchema',
        'xmlVisualEditor.openXPathEvaluator',
        'xmlVisualEditor.semanticDiffWithGitHead',
      ]);
    });
  });
});
