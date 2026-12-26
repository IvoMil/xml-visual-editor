import { strict as assert } from 'assert';
import { extractSchemaImportLocations } from '../../services/schema-service';
import { XmlActionsProvider } from '../../panels/xml-actions-provider';
import { AttributesPanelProvider } from '../../panels/attributes-panel';
import { buildBundledWebviewHtml } from '../../shared/webview-html';
import { EngineClient } from '../../engine/engine-client';
import * as vscode from 'vscode';

describe('Security & Correctness Regression Guards', () => {
  describe('extractSchemaImportLocations (re-entrancy & quote safety)', () => {
    it('extracts double-quoted and single-quoted include/import locations cleanly across nested calls', () => {
      const xsdA = `
        <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
          <xs:include schemaLocation="sharedTypes.xsd"/>
          <xsd:import namespace="urn:b" schemaLocation = 'sub/extra.xsd' />
          <include schemaLocation="plain.xsd"/>
        </xs:schema>
      `;
      const xsdB = `<xs:schema><xs:include schemaLocation="nested.xsd"/></xs:schema>`;

      const first = extractSchemaImportLocations(xsdA);
      const nested = extractSchemaImportLocations(xsdB);
      const second = extractSchemaImportLocations(xsdA);

      assert.deepStrictEqual(first, ['sharedTypes.xsd', 'sub/extra.xsd', 'plain.xsd']);
      assert.deepStrictEqual(nested, ['nested.xsd']);
      assert.deepStrictEqual(second, ['sharedTypes.xsd', 'sub/extra.xsd', 'plain.xsd']);
    });
  });

  describe('buildBundledWebviewHtml (strict nonce CSP)', () => {
    it('generates distinct cryptographic nonces and never allows unsafe-inline scripts', () => {
      const fakeWebview = {
        cspSource: 'vscode-webview://test',
        asWebviewUri: (u: vscode.Uri) => u,
      } as unknown as vscode.Webview;
      const extUri = vscode.Uri.file('/ext');

      const html1 = buildBundledWebviewHtml({
        extensionUri: extUri,
        webview: fakeWebview,
        scriptFile: 'grid-view.js',
        styleFile: 'grid-view.css',
        rootId: 'grid-root-mount',
        title: '<script>xss</script>',
        allowInlineStyles: true,
      });
      const html2 = buildBundledWebviewHtml({
        extensionUri: extUri,
        webview: fakeWebview,
        scriptFile: 'schema-viewer.js',
        styleFile: 'schema-viewer.css',
        rootId: 'schema-viewer-root',
        allowInlineStyles: false,
      });

      const n1 = /script-src 'nonce-([0-9a-f]{32})'/.exec(html1)?.[1];
      const n2 = /script-src 'nonce-([0-9a-f]{32})'/.exec(html2)?.[1];
      assert.ok(n1, 'html1 must include a 32-hex-char script nonce');
      assert.ok(n2, 'html2 must include a 32-hex-char script nonce');
      assert.notStrictEqual(n1, n2, 'nonces must be unique per render');
      assert.ok(!html1.includes("script-src 'unsafe-inline'"));
      assert.ok(html1.includes('<title>&lt;script&gt;xss&lt;/script&gt;</title>'));
      assert.ok(html1.includes("style-src vscode-webview://test 'unsafe-inline'"));
      assert.ok(html2.includes('style-src vscode-webview://test;'));
    });
  });

  describe('XmlActionsProvider command allowlist', () => {
    it('executes allowlisted XML commands and drops arbitrary unknown commands', () => {
      const executed: string[] = [];
      const origExec = vscode.commands.executeCommand;
      (vscode.commands as unknown as { executeCommand: (cmd: string) => Promise<void> }).executeCommand =
        (cmd: string) => {
          executed.push(cmd);
          return Promise.resolve();
        };

      try {
        let onMsg: ((m: { command?: unknown }) => void) | undefined;
        const fakeView = {
          visible: true,
          webview: {
            options: {},
            html: '',
            postMessage: () => Promise.resolve(true),
            onDidReceiveMessage: (cb: (m: { command?: unknown }) => void) => {
              onMsg = cb;
              return { dispose: () => undefined };
            },
          },
          onDidChangeVisibility: () => ({ dispose: () => undefined }),
        } as unknown as vscode.WebviewView;

        const provider = new XmlActionsProvider();
        provider.resolveWebviewView(
          fakeView,
          {} as vscode.WebviewViewResolveContext,
          {} as vscode.CancellationToken,
        );

        assert.ok(onMsg, 'message handler must be registered');
        onMsg({ command: 'xmlVisualEditor.validateDocument' });
        onMsg({ command: 'workbench.action.terminal.new' });
        onMsg({ command: 12345 });

        assert.deepStrictEqual(executed, ['xmlVisualEditor.validateDocument']);
      } finally {
        (vscode.commands as unknown as { executeCommand: typeof origExec }).executeCommand = origExec;
      }
    });
  });

  describe('AttributesPanelProvider generation guard', () => {
    it('drops stale showElementAttributes response when superseded by a newer update', async () => {
      let resolveFirst!: (val: unknown) => void;
      let callCount = 0;
      const fakeEngine = {
        isReady: () => true,
        sendRequest: () => {
          callCount++;
          if (callCount === 1) {
            return new Promise((r) => {
              resolveFirst = r;
            });
          }
          return Promise.resolve({ element_name: 'newer', attributes: [], min_occurs: 1 });
        },
      } as unknown as EngineClient;

      const posted: Array<Record<string, unknown>> = [];
      const provider = new AttributesPanelProvider(fakeEngine, () => Promise.resolve());
      (provider as unknown as { view: unknown }).view = {
        webview: {
          postMessage: (m: Record<string, unknown>) => {
            posted.push(m);
            return Promise.resolve(true);
          },
        },
      };

      const p1 = provider.showElementAttributes('stale', 's1', ['root', 'stale'], true);
      const p2 = provider.showElementAttributes('newer', 's1', ['root', 'newer'], true);
      await p2;
      resolveFirst({ element_name: 'stale', attributes: [], min_occurs: 1 });
      await p1;

      const updates = posted.filter((m) => m.type === 'updateAttributes');
      assert.strictEqual(updates.length, 1);
      assert.strictEqual(updates[0].elementName, 'newer');
    });
  });
});
