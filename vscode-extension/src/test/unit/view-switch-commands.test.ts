import { strict as assert } from 'assert';
import * as vscode from 'vscode';
import {
  registerViewSwitchCommands,
  resolveTextEditorElementPath,
} from '../../commands/view-switch-commands';
import { buildGridCursorContext } from '../../extension/grid-cursor-context';
import { findXmlNodeOffset } from '../../utils/xml-node-locator';
import { ActiveElementTracker } from '../../services/active-element-tracker';
import { GridViewPanel } from '../../grid-view/grid-view-panel';
import { SchemaViewerPanel } from '../../schema-viewer/schema-viewer-panel';
import { SchemaService } from '../../services/schema-service';

type AnyRecord = Record<string, unknown>;

describe('View Switch Commands & VS Code Titlebar Argument Guards (F5 nodeId.trim regression)', () => {
  const registered = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const executed: Array<{ command: string; args: unknown[] }> = [];
  const origRegister = vscode.commands.registerCommand;
  const origExecute = vscode.commands.executeCommand;
  const origWindow = vscode.window as unknown as AnyRecord;
  const origWorkspace = vscode.workspace as unknown as AnyRecord;
  let savedTabGroups: unknown;
  let savedActiveEditor: unknown;
  let savedOpenTextDoc: unknown;
  let savedShowTextDoc: unknown;

  beforeEach(() => {
    registered.clear();
    executed.length = 0;
    savedTabGroups = origWindow.tabGroups;
    savedActiveEditor = origWindow.activeTextEditor;
    savedOpenTextDoc = origWorkspace.openTextDocument;
    savedShowTextDoc = origWindow.showTextDocument;

    (vscode.commands as unknown as AnyRecord).registerCommand = (
      id: string,
      handler: (...args: unknown[]) => Promise<unknown>,
    ) => {
      registered.set(id, handler);
      return { dispose: () => undefined };
    };
    (vscode.commands as unknown as AnyRecord).executeCommand = (
      command: string,
      ...args: unknown[]
    ) => {
      executed.push({ command, args });
      return Promise.resolve();
    };
  });

  afterEach(() => {
    (vscode.commands as unknown as AnyRecord).registerCommand = origRegister;
    (vscode.commands as unknown as AnyRecord).executeCommand = origExecute;
    origWindow.tabGroups = savedTabGroups;
    origWindow.activeTextEditor = savedActiveEditor;
    origWorkspace.openTextDocument = savedOpenTextDoc;
    origWindow.showTextDocument = savedShowTextDoc;
  });

  it('guards non-string nodeId in findXmlNodeOffset and buildGridCursorContext', () => {
    const xml = '<grids><regular locationId="A"><rows>10</rows></regular></grids>';
    const fakeArg2 = { groupId: 1, editorIndex: 0 } as unknown as string;

    const span = findXmlNodeOffset(xml, fakeArg2, ['grids', 'regular', 'rows']);
    assert.ok(span, 'should fall back to elementPath when nodeId is a non-string object');
    assert.strictEqual(xml.slice(span.startOffset, span.startOffset + 4), 'rows');

    const ctx = buildGridCursorContext(
      {
        documentUri: 'file:///Grids.xml',
        documentText: xml,
        nodeId: fakeArg2,
        elementPath: ['grids', 'regular'],
      },
      'schema_1',
    );
    assert.strictEqual(ctx.elementName, 'regular');
    assert.deepStrictEqual(ctx.elementPath, ['grids', 'regular']);
  });

  it('openTextView handles VS Code titlebar { groupId } arg2 without throwing nodeId.trim error', async () => {
    const xml = '<grids>\n  <regular locationId="A">\n    <rows>10</rows>\n  </regular>\n</grids>';
    const uri = vscode.Uri.file('/workspace/Grids.xml');
    const doc = {
      uri,
      languageId: 'xml',
      getText: () => xml,
      offsetAt: () => 0,
      positionAt: (offset: number) => {
        const before = xml.slice(0, offset);
        const lines = before.split('\n');
        return new vscode.Position(lines.length - 1, lines[lines.length - 1].length);
      },
    };
    const editor = {
      document: doc,
      selection: new vscode.Selection(0, 0, 0, 0),
      revealRange: () => undefined,
    };

    origWindow.activeTextEditor = undefined;
    origWindow.tabGroups = {
      activeTabGroup: {
        viewColumn: 1,
        activeTab: {
          group: { viewColumn: 1 },
          input: new vscode.TabInputCustom(uri, 'xmlVisualEditor.gridView'),
        },
      },
    };
    origWorkspace.openTextDocument = () => Promise.resolve(doc);
    origWindow.showTextDocument = () => Promise.resolve(editor);

    const tracker = new ActiveElementTracker();
    const fakeGrid = {
      getLastSelection: () => ({
        focusedCell: {
          rowNodeId: '/grids/regular/rows',
          targetNodeId: '/grids/regular/rows',
          elementPath: ['grids', 'regular', 'rows'],
        },
      }),
      setPendingFocusNode: () => undefined,
    } as unknown as GridViewPanel;
    const fakeSchemaViewer = {
      getLastSelection: () => undefined,
      focusElementPath: () => Promise.resolve(false),
      switchActiveToTextView: () => Promise.resolve(false),
    } as unknown as SchemaViewerPanel;
    const fakeSchemaService = {
      resolveSchemaFilePathForDocument: () => Promise.resolve('/workspace/grids.xsd'),
    } as unknown as SchemaService;

    const fakeCtx = { subscriptions: [] as vscode.Disposable[] } as unknown as vscode.ExtensionContext;
    registerViewSwitchCommands(fakeCtx, {
      activeElementTracker: tracker,
      getLastCursorContext: () => undefined,
      gridViewProvider: fakeGrid,
      schemaViewerProvider: fakeSchemaViewer,
      schemaService: fakeSchemaService,
    });

    const openTextView = registered.get('xmlVisualEditor.openTextView');
    assert.ok(openTextView, 'openTextView must be registered');

    // Simulate VS Code editor/title invocation: (uri, { groupId: 1 })
    await openTextView(uri, { groupId: 1, editorIndex: 0 });
    assert.ok(
      executed.some((e) => e.command === 'workbench.action.reopenTextEditor'),
      'should reopen active custom editor in default text view',
    );
    assert.strictEqual(editor.selection.active.line, 2, 'should focus <rows> from Grid selection');

    // Also verify openSchemaViewer ignores non-array arg2 ({ groupId: 1 })
    const openSchemaViewer = registered.get('xmlVisualEditor.openSchemaViewer');
    assert.ok(openSchemaViewer);
    await openSchemaViewer(uri, { groupId: 1 });
    assert.ok(
      executed.some((e) => e.command === 'vscode.openWith'),
      'openSchemaViewer should open associated XSD cleanly when arg2 is a VS Code context object',
    );
  });

  it('resolveTextEditorElementPath resolves selected opening tag synchronously', () => {
    const xml = '<grids><regular><rows>61</rows></regular></grids>';
    const rowsStart = xml.indexOf('<rows>');
    const doc = {
      uri: vscode.Uri.file('/workspace/Grids.xml'),
      getText: () => xml,
      offsetAt: (pos: vscode.Position) => pos.character,
    };
    const editor = {
      document: doc,
      selection: {
        isEmpty: false,
        start: new vscode.Position(0, rowsStart),
        end: new vscode.Position(0, rowsStart + 6),
        active: new vscode.Position(0, rowsStart),
      },
    } as unknown as vscode.TextEditor;

    const path = resolveTextEditorElementPath(editor);
    assert.deepStrictEqual(path, ['grids', 'regular', 'rows']);
  });
});
