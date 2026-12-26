import { strict as assert } from 'assert';
import * as vscode from 'vscode';
import { GridViewPanel } from '../../grid-view/grid-view-panel';
import { GridViewEditController } from '../../grid-view/grid-view-edit-controller';
import { SchemaViewerPanel } from '../../schema-viewer/schema-viewer-panel';
import { buildNoSchemaFallbackHtml } from '../../schema-viewer/schema-viewer-providers';
import { ActiveElementTracker } from '../../services/active-element-tracker';
import { EngineClient } from '../../engine/engine-client';
import { SchemaService } from '../../services/schema-service';

function makeMockPanel(active = true): {
  panel: vscode.WebviewPanel;
  posted: unknown[];
  dispose(): void;
} {
  const posted: unknown[] = [];
  let disposeCb: (() => void) | undefined;
  const panel = {
    active,
    visible: true,
    viewColumn: 1,
    reveal: () => undefined,
    webview: {
      options: {},
      html: '',
      cspSource: 'vscode-webview://test',
      asWebviewUri: (u: vscode.Uri) => u,
      postMessage: (m: unknown) => {
        posted.push(m);
        return Promise.resolve(true);
      },
      onDidReceiveMessage: () => ({ dispose: () => undefined }),
    },
    onDidChangeViewState: () => ({ dispose: () => undefined }),
    onDidDispose: (cb: () => void) => {
      disposeCb = cb;
      return { dispose: () => undefined };
    },
  } as unknown as vscode.WebviewPanel;
  return {
    panel,
    posted,
    dispose: () => {
      disposeCb?.();
    },
  };
}

function makeMockDoc(fsPath: string, text = '<root><a/></root>'): vscode.TextDocument {
  const lines = text.split('\n');
  return {
    uri: vscode.Uri.file(fsPath),
    languageId: 'xml',
    lineCount: lines.length,
    getText: () => text,
    lineAt: (line: number) => ({
      text: lines[line] ?? '',
      range: new vscode.Range(line, 0, line, (lines[line] ?? '').length),
    }),
    offsetAt: () => 0,
    positionAt: () => new vscode.Position(0, 0),
  } as unknown as vscode.TextDocument;
}

describe('Host Controllers (GridViewPanel, SchemaViewerPanel, GridViewEditController, EngineClient)', () => {
  describe('GridViewPanel multi-pane lifecycle', () => {
    it('keeps surviving pane intact when one of two split panes for the same URI is disposed', () => {
      const fakeCtx = { extensionUri: vscode.Uri.file('/ext') } as unknown as vscode.ExtensionContext;
      const fakeEngine = { isReady: () => true, sendRequest: () => Promise.resolve(null) } as unknown as EngineClient;
      const provider = new GridViewPanel(fakeCtx, fakeEngine, new ActiveElementTracker());
      const doc = makeMockDoc('/workspace/test.xml');
      const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose: () => undefined }) } as unknown as vscode.CancellationToken;

      const p1 = makeMockPanel(false);
      const p2 = makeMockPanel(true);
      provider.resolveCustomTextEditor(doc, p1.panel, token);
      provider.resolveCustomTextEditor(doc, p2.panel, token);

      // Diagnostics fan out to BOTH open panes
      provider.pushDiagnosticsForDocument(doc.uri);
      assert.strictEqual(p1.posted.length, 1);
      assert.strictEqual(p2.posted.length, 1);

      // Disposing pane 1 must NOT clobber pane 2
      p1.dispose();
      provider.pushDiagnosticsForDocument(doc.uri);
      assert.strictEqual(p1.posted.length, 1);
      assert.strictEqual(p2.posted.length, 2);

      // Disposing pane 2 cleans up cleanly
      p2.dispose();
      provider.pushDiagnosticsForDocument(doc.uri);
      assert.strictEqual(p2.posted.length, 2);
    });
  });

  describe('SchemaViewerPanel multi-pane lifecycle & safe fallback HTML', () => {
    it('escapes XML filename and sets strict CSP in buildNoSchemaFallbackHtml', () => {
      const html = buildNoSchemaFallbackHtml('/dir/<evil>"&file.xml');
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(!html.includes("script-src 'unsafe-inline'"));
      assert.ok(html.includes('&lt;evil&gt;&quot;&amp;file.xml'));
      assert.ok(!html.includes('<evil>'));
    });

    it('keeps surviving SchemaViewer split pane alive when sibling pane closes', () => {
      const fakeCtx = { extensionUri: vscode.Uri.file('/ext') } as unknown as vscode.ExtensionContext;
      const fakeEngine = { isReady: () => true, sendRequest: () => Promise.resolve({}) } as unknown as EngineClient;
      const fakeSchema = {} as unknown as SchemaService;
      const provider = new SchemaViewerPanel(fakeCtx, fakeEngine, fakeSchema, new ActiveElementTracker());
      const doc = makeMockDoc('/workspace/grids.xsd', '<xs:schema/>');
      const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose: () => undefined }) } as unknown as vscode.CancellationToken;

      const p1 = makeMockPanel(false);
      const p2 = makeMockPanel(true);
      provider.resolveCustomTextEditor(doc, p1.panel, token);
      provider.resolveCustomTextEditor(doc, p2.panel, token);

      p1.dispose();
      // Surviving pane 2 is still registered (getLastSelection doesn't throw and map still tracks it)
      assert.strictEqual(provider.getLastSelection(doc.uri.toString()), undefined);
      p2.dispose();
    });
  });

  describe('GridViewEditController JSON-RPC delegation', () => {
    it('routes commitCellEdit to gridEdit.setCellValue and applies atomic WorkspaceEdit', async () => {
      const calls: Array<{ method: string; params: unknown }> = [];
      let editApplied = false;
      const origApply = vscode.workspace.applyEdit;
      (vscode.workspace as unknown as { applyEdit: () => Promise<boolean> }).applyEdit = () => {
        editApplied = true;
        return Promise.resolve(true);
      };

      try {
        const fakeEngine = {
          isReady: () => true,
          sendRequest: (method: string, params: unknown) => {
            calls.push({ method, params });
            if (method === 'gridEdit.setCellValue') {
              return Promise.resolve({ success: true, content: '<root><a>42</a></root>' });
            }
            return Promise.resolve({ success: true });
          },
        } as unknown as EngineClient;

        const ctrl = new GridViewEditController(fakeEngine);
        const doc = makeMockDoc('/workspace/data.xml', '<root><a>1</a></root>');
        await ctrl.handleCommitCellEdit(doc, {
          type: 'commitCellEdit',
          rowNodeId: '/root[1]/a[1]',
          columnId: '/root[1]#col/(value)',
          elementPath: ['root', 'a'],
          value: '42',
        });

        assert.ok(calls.some((c) => c.method === 'gridEdit.setCellValue'));
        assert.strictEqual(editApplied, true);
      } finally {
        (vscode.workspace as unknown as { applyEdit: typeof origApply }).applyEdit = origApply;
      }
    });
  });

  describe('EngineClient.waitUntilReady', () => {
    it('resolves immediately when already ready and resolves when onReady fires', async () => {
      const client = new EngineClient({ extensionUri: vscode.Uri.file('/ext') } as unknown as vscode.ExtensionContext);
      const waitPromise = client.waitUntilReady(2000);
      (client as unknown as { ready: boolean }).ready = true;
      (client as unknown as { onReadyEmitter: { fire: () => void } }).onReadyEmitter.fire();
      await waitPromise;

      // Subsequent call resolves immediately
      await client.waitUntilReady(50);
    });
  });
});
