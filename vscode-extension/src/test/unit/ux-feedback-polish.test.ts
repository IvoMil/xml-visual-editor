import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  isExtensionCachePath,
  LAST_HTML_DOCS_DIR_KEY,
  resolveDefaultHtmlDocsDir,
} from '../../schema-viewer/xsd-html-export-command';
import {
  getDiagramThemePalette,
  normalizeDiagramThemeId,
  resolveDiagramThemeId,
} from '../../schema-viewer/model/diagram-theme-palette';
import { handleDisableXveFeature, syncUnhiddenButtonsOnSettingEnable } from '../../services/toolbar-settings-handler';
import { renderStandaloneXsdHtml } from '../../schema-viewer/xsd-html-exporter';
import { GridWebviewStore } from '../../grid-view/model/grid-store';
import { detectXmlDoubleClickTarget } from '../../providers/xml-double-click-suggest';
import { buildDoubleClickCompletionList } from '../../providers/double-click-completion';
import type { EngineClient } from '../../engine/engine-client';

function makeDoc(content: string): vscode.TextDocument {
  const lines = content.split('\n');
  const offsets: number[] = [];
  let acc = 0;
  for (const l of lines) {
    offsets.push(acc);
    acc += l.length + 1;
  }
  const offsetAt = (pos: vscode.Position): number => (offsets[pos.line] ?? 0) + pos.character;
  const positionAt = (offset: number): vscode.Position => {
    const clamped = Math.max(0, Math.min(offset, content.length));
    for (let i = lines.length - 1; i >= 0; i--) {
      if (clamped >= offsets[i]) return new vscode.Position(i, clamped - offsets[i]);
    }
    return new vscode.Position(0, 0);
  };
  return {
    uri: vscode.Uri.file('/workspace/sample.xml'),
    languageId: 'xml',
    getText: (range?: vscode.Range) =>
      range ? content.slice(offsetAt(range.start), offsetAt(range.end)) : content,
    lineAt: (line: number) => ({ text: lines[line] ?? '' }),
    offsetAt,
    positionAt,
  } as unknown as vscode.TextDocument;
}

describe('UX Feedback Polish — Export Dir, Theme Compat, Toolbar Disable & Double-Click Suggest', () => {
  describe('Remembered HTML Docs & SVG export directory', () => {
    it('detects schema-cache and globalStorage paths and remembers last chosen dir', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-export-dir-'));
      const savedDir = path.join(tmpRoot, 'docs-out');
      const cacheDir = path.join(tmpRoot, 'schema-cache', 'v1');
      const storageDir = path.join(tmpRoot, 'global-storage');
      fs.mkdirSync(savedDir, { recursive: true });
      fs.mkdirSync(cacheDir, { recursive: true });

      assert.strictEqual(isExtensionCachePath(cacheDir), true);
      assert.strictEqual(isExtensionCachePath(path.join(storageDir, 'sub'), storageDir), true);
      assert.strictEqual(isExtensionCachePath(savedDir, storageDir), false);

      const store = new Map<string, unknown>([[LAST_HTML_DOCS_DIR_KEY, savedDir]]);
      const memento = {
        get: <T>(k: string): T | undefined => store.get(k) as T | undefined,
        update: (k: string, v: unknown): Promise<void> => {
          store.set(k, v);
          return Promise.resolve();
        },
        keys: () => Array.from(store.keys()),
      } as unknown as vscode.Memento;

      assert.strictEqual(
        resolveDefaultHtmlDocsDir(memento, path.join(cacheDir, 'app.xsd'), tmpRoot, storageDir),
        savedDir,
      );

      // Ignores saved cache dir and falls back to workspace dir instead of schema-cache
      store.set(LAST_HTML_DOCS_DIR_KEY, cacheDir);
      assert.strictEqual(
        resolveDefaultHtmlDocsDir(memento, path.join(cacheDir, 'app.xsd'), tmpRoot, storageDir),
        tmpRoot,
      );

      fs.rmSync(tmpRoot, { recursive: true, force: true });
    });
  });

  describe('Diagram theme XMLSpy Classic rename & legacy compatibility', () => {
    it('maps legacy delftFewsClassic identically to xmlspyClassic', () => {
      assert.strictEqual(normalizeDiagramThemeId('delftFewsClassic'), 'xmlspyClassic');
      assert.strictEqual(normalizeDiagramThemeId('xmlspyClassic'), 'xmlspyClassic');
      assert.strictEqual(resolveDiagramThemeId('delftFewsClassic', 'dark'), 'xmlspyClassic');
      const pal = getDiagramThemePalette('delftFewsClassic');
      assert.strictEqual(pal.label, 'XMLSpy Classic');
      assert.strictEqual(pal.canvasBg, '#FEFDE0');
    });
  });

  describe('Toolbar right-click disable/hide & package.json XSD ordering', () => {
    it('declares new settings and orders .xsd editor/title as List -> Diagram -> Grid -> Text', () => {
      const pkgPath = path.resolve(__dirname, '..', '..', '..', 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        contributes: {
          menus: { 'editor/title': Array<{ command: string; when?: string; group?: string }> };
          configuration: Array<{ properties: Record<string, unknown> }>;
        };
      };
      const allProps = Object.assign({}, ...pkg.contributes.configuration.map((c) => c.properties));
      assert.ok('xmlVisualEditor.schemaViewer.showInlineDocs' in allProps);
      assert.ok('xmlVisualEditor.schemaViewer.showAttributes' in allProps);
      assert.ok('xmlVisualEditor.ui.hiddenToolbarButtons' in allProps);
      assert.ok('xmlVisualEditor.editor.suggestOnDoubleClick' in allProps);

      const title = pkg.contributes.menus['editor/title'];
      const xsdOrder = [
        'xmlVisualEditor.openXsdListView',
        'xmlVisualEditor.openXsdDiagramView',
        'xmlVisualEditor.openXsdGridView',
      ].map((cmd) => title.find((m) => m.command === cmd)?.group ?? '');
      assert.deepStrictEqual(xsdOrder, ['navigation@01', 'navigation@02', 'navigation@03']);
      const xsdText = title.find(
        (m) => m.command === 'xmlVisualEditor.openTextView' && (m.when ?? '').includes('schemaDiagramView'),
      );
      assert.strictEqual(xsdText?.group, 'navigation@04');
    });

    it('updates hiddenToolbarButtons without duplicates and turns off boolean settings', async () => {
      const updates: Array<{ k: string; v: unknown }> = [];
      const origGetCfg = vscode.workspace.getConfiguration;
      const origInfo = vscode.window.showInformationMessage;
      (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = () =>
        ({
          get: <T>(k: string, def?: T): T =>
            k === 'ui.hiddenToolbarButtons' ? (['grid.copyCsv'] as unknown as T) : (def as T),
          update: (k: string, v: unknown): Promise<void> => {
            updates.push({ k, v });
            return Promise.resolve();
          },
        }) as unknown as vscode.WorkspaceConfiguration;
      (vscode.window as unknown as { showInformationMessage: typeof origInfo }).showInformationMessage =
        () => Promise.resolve(undefined);

      try {
        await handleDisableXveFeature({
          label: 'MD Button',
          settingKey: 'xmlVisualEditor.ui.hiddenToolbarButtons',
          actionKind: 'hideButton',
          buttonId: 'grid.copyMarkdown',
        });
        await handleDisableXveFeature({
          label: 'MD Button',
          settingKey: 'xmlVisualEditor.ui.hiddenToolbarButtons',
          actionKind: 'hideButton',
          buttonId: 'grid.copyCsv',
        });
        await handleDisableXveFeature({
          label: 'Pin Headers',
          settingKey: 'xmlVisualEditor.grid.stickyHeaders',
          actionKind: 'disableSetting',
        });
      } finally {
        (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = origGetCfg;
        (vscode.window as unknown as { showInformationMessage: typeof origInfo }).showInformationMessage = origInfo;
      }

      assert.deepStrictEqual(updates[0], { k: 'ui.hiddenToolbarButtons', v: ['grid.copyCsv', 'grid.copyMarkdown'] });
      assert.deepStrictEqual(updates[1], { k: 'ui.hiddenToolbarButtons', v: ['grid.copyCsv'] });
      assert.deepStrictEqual(updates[2], { k: 'grid.stickyHeaders', v: false });
    });

    it('turns off boolean setting AND hides buttonId together, and Undo restores both', async () => {
      const updates: Array<{ k: string; v: unknown }> = [];
      const origGetCfg = vscode.workspace.getConfiguration;
      const origInfo = vscode.window.showInformationMessage;
      (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = () =>
        ({
          get: <T>(k: string, def?: T): T =>
            k === 'ui.hiddenToolbarButtons'
              ? ([] as unknown as T)
              : k === 'grid.freezeFirstColumn'
                ? (true as unknown as T)
                : (def as T),
          inspect: (k: string) => ({
            key: k,
            globalValue: k === 'ui.hiddenToolbarButtons' ? [] : true,
          }),
          update: (k: string, v: unknown): Promise<void> => {
            updates.push({ k, v });
            return Promise.resolve();
          },
        }) as unknown as vscode.WorkspaceConfiguration;
      (vscode.window as unknown as { showInformationMessage: typeof origInfo }).showInformationMessage =
        () => Promise.resolve('Undo' as unknown as vscode.MessageItem);

      try {
        await handleDisableXveFeature({
          label: 'Freeze ID Column',
          settingKey: 'xmlVisualEditor.grid.freezeFirstColumn',
          actionKind: 'disableSetting',
          buttonId: 'grid.freezeId',
        });
      } finally {
        (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = origGetCfg;
        (vscode.window as unknown as { showInformationMessage: typeof origInfo }).showInformationMessage = origInfo;
      }

      assert.deepStrictEqual(updates[0], { k: 'grid.freezeFirstColumn', v: false });
      assert.deepStrictEqual(updates[1], { k: 'ui.hiddenToolbarButtons', v: ['grid.freezeId'] });
      assert.deepStrictEqual(updates[2], { k: 'grid.freezeFirstColumn', v: true });
      assert.deepStrictEqual(updates[3], { k: 'ui.hiddenToolbarButtons', v: [] });
    });

    it('syncUnhiddenButtonsOnSettingEnable removes buttonId when backing setting is re-enabled', async () => {
      const updates: Array<{ k: string; v: unknown }> = [];
      const origGetCfg = vscode.workspace.getConfiguration;
      (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = () =>
        ({
          get: <T>(k: string, def?: T): T => {
            if (k === 'ui.hiddenToolbarButtons') return ['grid.dirtyMarkers', 'grid.copyCsv'] as unknown as T;
            if (k === 'grid.showDirtyMarkers') return true as unknown as T;
            return def as T;
          },
          inspect: (k: string) => ({ key: k, globalValue: k === 'ui.hiddenToolbarButtons' ? ['grid.dirtyMarkers', 'grid.copyCsv'] : true }),
          update: (k: string, v: unknown): Promise<void> => {
            updates.push({ k, v });
            return Promise.resolve();
          },
        }) as unknown as vscode.WorkspaceConfiguration;

      try {
        await syncUnhiddenButtonsOnSettingEnable({
          affectsConfiguration: (s: string) => s === 'xmlVisualEditor.grid.showDirtyMarkers',
        });
      } finally {
        (vscode.workspace as unknown as { getConfiguration: typeof origGetCfg }).getConfiguration = origGetCfg;
      }

      assert.deepStrictEqual(updates, [{ k: 'ui.hiddenToolbarButtons', v: ['grid.copyCsv'] }]);
    });

    it('renders compact HTML schema docs with data-density="compact" and live toggleDensity()', () => {
      const html = renderStandaloneXsdHtml(
        {
          schemaId: 's',
          title: 'sample.xsd',
          files: ['sample.xsd'],
          rootElements: [{ id: 'el:/root', name: 'root', kind: 'element' }],
          complexTypes: [],
          simpleTypes: [],
          listEntries: [],
        },
        {
          id: 'el:/root',
          name: 'root',
          isSimpleContent: true,
          minOccurs: 1,
          maxOccurs: 1,
          hasChildren: false,
        },
        {
          includeDiagrams: false,
          includeChildDiagrams: false,
          diagramTheme: 'xmlspyClassic',
          scope: 'full',
          layoutDensity: 'compact',
        },
      );
      assert.ok(html.includes('<body data-density="compact">'));
      assert.ok(html.includes('function toggleDensity()'));
      assert.ok(html.includes('Comfortable Spacing'));
    });

    it('clears cellSelection on selectSingle and handles clearTree empty state + createRootElement', () => {
      const sent: Array<{ type: string; rootName?: string; includeXmlDecl?: boolean }> = [];
      const store = new GridWebviewStore((m) => sent.push(m));
      store.cellSelection.selectCell({ tableParentId: '/r', rowNodeId: '/r/a[1]', columnId: '/r#col/@id' });
      assert.strictEqual(store.cellSelection.isActive, true);
      store.selectSingle('/r/a[1]/child[1]', 'element');
      assert.strictEqual(store.cellSelection.isActive, false);
      assert.strictEqual(store.getFocusedCell()?.rowNodeId, '/r/a[1]/child[1]');

      store.clearTree('empty');
      assert.strictEqual(store.model.getRoot(), null);
      assert.strictEqual(store.getEmptyState().reason, 'empty');
      store.createRootElement('stations', true);
      assert.ok(sent.some((m) => m.type === 'createRootElement' && m.rootName === 'stations' && m.includeXmlDecl === true));
    });
  });

  describe('Text View double-click target detection & completions', () => {
    it('detects element tag, attribute name, attribute value, and leaf text value while skipping xmlns/comments', () => {
      const xml = [
        '<root xmlns="https://example.com">',
        '  <!-- commentTag -->',
        '  <item mode="fast">true</item>',
        '</root>',
      ].join('\n');
      const doc = makeDoc(xml);

      const elemTarget = detectXmlDoubleClickTarget(doc, new vscode.Selection(2, 3, 2, 7));
      assert.strictEqual(elemTarget?.kind, 'element-name');
      assert.strictEqual(elemTarget.kind === 'element-name' ? elemTarget.name : '', 'item');
      assert.deepStrictEqual(elemTarget.kind === 'element-name' ? elemTarget.parentPath : [], ['root']);

      const closeTarget = detectXmlDoubleClickTarget(doc, new vscode.Selection(2, 26, 2, 30));
      assert.strictEqual(closeTarget?.kind, 'element-name');
      assert.strictEqual(closeTarget.kind === 'element-name' ? closeTarget.isClosing : false, true);

      const attrName = detectXmlDoubleClickTarget(doc, new vscode.Selection(2, 8, 2, 12));
      assert.strictEqual(attrName?.kind, 'attribute-name');
      assert.strictEqual(attrName.kind === 'attribute-name' ? attrName.name : '', 'mode');

      const attrVal = detectXmlDoubleClickTarget(doc, new vscode.Selection(2, 14, 2, 18));
      assert.strictEqual(attrVal?.kind, 'attribute-value');
      assert.strictEqual(attrVal.kind === 'attribute-value' ? attrVal.value : '', 'fast');

      const textVal = detectXmlDoubleClickTarget(doc, new vscode.Selection(2, 20, 2, 24));
      assert.strictEqual(textVal?.kind, 'text-value');
      assert.strictEqual(textVal.kind === 'text-value' ? textVal.value : '', 'true');

      // xmlns attribute and comments must never trigger
      assert.strictEqual(detectXmlDoubleClickTarget(doc, new vscode.Selection(0, 6, 0, 11)), null);
      assert.strictEqual(detectXmlDoubleClickTarget(doc, new vscode.Selection(1, 7, 1, 17)), null);
    });

    it('builds preselected completions with paired closing tag rename and skips non-enum values', async () => {
      const xml = '<root><alpha mode="fast">true</alpha></root>';
      const doc = makeDoc(xml);
      const token = { isCancellationRequested: false } as vscode.CancellationToken;
      const engine = {
        sendRequest: (method: string) => {
          if (method === 'helper.getElementsPanelData') {
            return Promise.resolve({
              content_model: [
                { node_type: 'element', name: 'alpha', min_occurs: 0, max_occurs: 1, current_count: 1, children: [] },
                { node_type: 'element', name: 'beta', min_occurs: 0, max_occurs: 1, current_count: 0, children: [] },
              ],
            });
          }
          if (method === 'helper.getAttributesPanelData') {
            return Promise.resolve({
              attributes: [
                { name: 'mode', use: 'optional', is_set: true, type_name: 'string', enum_values: ['slow', 'fast'] },
                { name: 'note', use: 'optional', is_set: false, type_name: 'string', enum_values: [] },
              ],
            });
          }
          return Promise.resolve({ type_name: 'xs:boolean', enum_values: [] });
        },
      } as unknown as EngineClient;

      const elemTarget = detectXmlDoubleClickTarget(doc, new vscode.Selection(0, 7, 0, 12))!;
      const elemList = await buildDoubleClickCompletionList(engine, 'd', 's', doc, elemTarget, token);
      assert.ok(elemList);
      const alpha = elemList.items.find((i) => i.label === 'alpha');
      const beta = elemList.items.find((i) => i.label === 'beta');
      assert.strictEqual(alpha?.preselect, true);
      assert.strictEqual(beta?.additionalTextEdits?.length, 1);
      assert.strictEqual(beta?.additionalTextEdits?.[0].newText, 'beta');

      const attrValTarget = detectXmlDoubleClickTarget(doc, new vscode.Selection(0, 19, 0, 23))!;
      const valList = await buildDoubleClickCompletionList(engine, 'd', 's', doc, attrValTarget, token);
      assert.strictEqual(valList?.items.length, 2);
      assert.strictEqual(valList?.items.find((i) => i.label === 'fast')?.preselect, true);

      const textTarget = detectXmlDoubleClickTarget(doc, new vscode.Selection(0, 25, 0, 29))!;
      const textList = await buildDoubleClickCompletionList(engine, 'd', 's', doc, textTarget, token);
      assert.deepStrictEqual(textList?.items.map((i) => i.label), ['true', 'false']);
      assert.strictEqual(textList?.items.find((i) => i.label === 'true')?.preselect, true);

      const nonEnum = await buildDoubleClickCompletionList(
        engine, 'd', 's', doc,
        { kind: 'attribute-value', attrName: 'note', value: 'abc', range: new vscode.Range(0, 0, 0, 3), elementPath: ['root', 'alpha'] },
        token,
      );
      assert.strictEqual(nonEnum, null);
    });
  });
});
