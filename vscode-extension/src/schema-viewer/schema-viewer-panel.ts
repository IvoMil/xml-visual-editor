import * as vscode from 'vscode';
import * as path from 'path';
import * as crypto from 'crypto';
import * as fs from 'fs';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { XsdCursorTarget } from './model/xsd-cursor-resolver';
import {
  HostToSchemaViewerMessage,
  SchemaAttributeInfo,
  SchemaCompositorNode,
  SchemaElementNode,
  SchemaOverview,
  SchemaSourceLocation,
  SchemaViewerToHostMessage,
} from '../shared-protocol/schema-viewer-protocol';

interface GraphOverviewResponse {
  overview?: SchemaOverview;
  rootNode?: SchemaElementNode;
  initialExpandedIds?: string[];
  selectedNodeId?: string;
  error?: string;
}

interface ExpandNodeResponse {
  nodeId?: string;
  compositor?: SchemaCompositorNode;
  attributes?: SchemaAttributeInfo[];
  enclosureTypeName?: string;
  error?: string;
}

export interface SchemaElementSelectionEvent {
  schemaId: string;
  schemaFilePath: string;
  elementName: string;
  elementPath: string[];
  typeName?: string;
  source?: SchemaSourceLocation;
}

interface SchemaSession {
  readonly documentUri: string;
  readonly webviewPanel: vscode.WebviewPanel;
  schemaId?: string;
  schemaFilePath?: string;
  schemaBaseDir?: string;
  lastSelection?: SchemaElementSelectionEvent;
}

/**
 * Custom Text Editor Provider for the Interactive XSD Schema Viewer.
 *
 * Opens `.xsd` files directly in visual diagram mode. When invoked on an `.xml`
 * file via VS Code's "Reopen Editor With..." dropdown, automatically resolves
 * the referenced `.xsd` file and opens it in its own `*.xsd` Schema Viewer tab.
 */
export class SchemaViewerPanel implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'xmlVisualEditor.schemaViewer';

  private readonly sessions = new Map<string, SchemaSession>();
  private readonly _onDidSelectSchemaElement =
    new vscode.EventEmitter<SchemaElementSelectionEvent>();
  readonly onDidSelectSchemaElement = this._onDidSelectSchemaElement.event;

  constructor(
    private readonly extensionContext: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private readonly schemaService: SchemaService,
    private readonly activeElementTracker: ActiveElementTracker,
  ) {}

  /** If an `.xsd` Schema Viewer tab is already open, immediately expand & focus `elementPath`. */
  async focusElementPath(xsdUriStr: string, elementPath: string[]): Promise<boolean> {
    const session = this.sessions.get(xsdUriStr);
    if (!session || !session.schemaId) return false;
    session.webviewPanel.reveal(undefined, false);
    await this.sendOverviewForSchema(
      session.webviewPanel.webview,
      session.schemaId,
      '',
      'element',
      elementPath,
    );
    return true;
  }

  /** If an `.xsd` Schema Viewer tab is already open, immediately expand & focus an XSD target. */
  async focusXsdTarget(xsdUriStr: string, target: XsdCursorTarget): Promise<boolean> {
    const session = this.sessions.get(xsdUriStr);
    if (!session || !session.schemaId) return false;
    session.webviewPanel.reveal(undefined, false);
    await this.sendOverviewForSchema(
      session.webviewPanel.webview,
      session.schemaId,
      '',
      'element',
      [],
      target.typeName ?? '',
      target.elementName ?? '',
    );
    return true;
  }

  /** Switch an open Schema Viewer tab in-place to XSD Text View at the selected element's line. */
  async switchActiveToTextView(xsdUriStr: string): Promise<boolean> {
    const session = this.sessions.get(xsdUriStr);
    if (!session) return false;
    const src = session.lastSelection?.source;
    const targetPath =
      src?.fullPath && fs.existsSync(src.fullPath)
        ? src.fullPath
        : session.schemaFilePath ?? vscode.Uri.parse(xsdUriStr).fsPath;
    const targetLine = src?.line ?? 1;
    await this.replaceWithTextEditorAtLine(
      targetPath,
      targetLine,
      session.webviewPanel.viewColumn,
      targetPath === (session.schemaFilePath ?? vscode.Uri.parse(xsdUriStr).fsPath),
    );
    return true;
  }

  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): void {
    const uriKey = document.uri.toString();
    const isXsd = document.uri.fsPath.toLowerCase().endsWith('.xsd');

    // If opened on an .xml file via VS Code's Reopen Editor With... dropdown,
    // redirect cleanly to open the real .xsd file as its own tab while restoring the .xml tab.
    if (!isXsd) {
      void this.redirectXmlToXsdTab(document, webviewPanel);
      return;
    }

    const session: SchemaSession = {
      documentUri: uriKey,
      webviewPanel,
      schemaFilePath: document.uri.fsPath,
      schemaBaseDir: path.dirname(document.uri.fsPath),
    };
    this.sessions.set(uriKey, session);

    const webviewRoot = vscode.Uri.joinPath(
      this.extensionContext.extensionUri,
      'dist',
      'webviews',
    );
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [webviewRoot],
    };
    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

    const msgSub = webviewPanel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const msg = raw as SchemaViewerToHostMessage;
      void this.handleMessage(msg, document, webviewPanel.webview, session);
    });

    const viewStateSub = webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active && session.lastSelection) {
        this._onDidSelectSchemaElement.fire(session.lastSelection);
      }
    });

    webviewPanel.onDidDispose(() => {
      msgSub.dispose();
      viewStateSub.dispose();
      this.sessions.delete(uriKey);
    });
  }

  private async redirectXmlToXsdTab(
    xmlDocument: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    const xmlUri = xmlDocument.uri;
    const elementPath = this.activeElementTracker.getPath(xmlUri.toString());
    const xsdPath = await this.schemaService.resolveSchemaFilePathForDocument(xmlDocument);
    if (!xsdPath) {
      webviewPanel.webview.html = `<!DOCTYPE html><html><body style="padding:24px;font-family:var(--vscode-font-family);color:var(--vscode-foreground);">
        <p>No XSD schema is associated with <b>${path.basename(xmlUri.fsPath)}</b>. Use <b>XML Visual Editor: Load XSD Schema</b> first.</p>
      </body></html>`;
      return;
    }

    const xsdUri = vscode.Uri.file(xsdPath);
    if (elementPath.length > 0) {
      this.activeElementTracker.setPath(xsdUri.toString(), elementPath);
    }

    // Restore the .xml tab in Text Editor and open the real .xsd file in Schema Viewer
    await vscode.commands.executeCommand('vscode.openWith', xmlUri, 'default');
    const focused = await this.focusElementPath(xsdUri.toString(), elementPath);
    if (!focused) {
      await vscode.commands.executeCommand('vscode.openWith', xsdUri, SchemaViewerPanel.viewType);
    }
  }

  private async handleMessage(
    msg: SchemaViewerToHostMessage,
    document: vscode.TextDocument,
    webview: vscode.Webview,
    session: SchemaSession,
  ): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        await this.loadAndSendGraph(document, webview, session);
        break;
      }
      case 'elementSelected': {
        if (!session.schemaId) return;
        const ev: SchemaElementSelectionEvent = {
          schemaId: session.schemaId,
          schemaFilePath: session.schemaFilePath ?? document.uri.fsPath,
          elementName: msg.elementName,
          elementPath: msg.elementPath,
          typeName: msg.typeName,
          source: msg.source,
        };
        session.lastSelection = ev;
        this._onDidSelectSchemaElement.fire(ev);
        break;
      }
      case 'requestExpand': {
        if (!session.schemaId) return;
        try {
          const resp = (await this.engineClient.sendRequest('schema.expandGraphNode', {
            schema_id: session.schemaId,
            node_id: msg.nodeId,
            element_name: msg.elementName,
            type_name: msg.typeName ?? '',
            ancestor_types: msg.ancestorTypes ?? [],
          })) as ExpandNodeResponse;
          if (!resp.error) {
            this.postMessage(webview, {
              type: 'expandNodeResult',
              nodeId: resp.nodeId ?? msg.nodeId,
              compositor: resp.compositor,
              attributes: resp.attributes,
              enclosureTypeName: resp.enclosureTypeName,
            });
          }
        } catch (err) {
          console.error('[XVE SchemaViewer] expandGraphNode failed:', err);
        }
        break;
      }
      case 'selectRootSymbol': {
        if (!session.schemaId) return;
        await this.sendOverviewForSchema(webview, session.schemaId, msg.symbolId, msg.kind, []);
        break;
      }
      case 'copyXPath': {
        await vscode.env.clipboard.writeText(msg.xpath);
        void vscode.window.setStatusBarMessage(`Copied XPath: ${msg.xpath}`, 2500);
        break;
      }
      case 'openSourceLocation': {
        await this.openSourceFile(msg.file, msg.line, msg.fullPath, document, session, true);
        break;
      }
      case 'switchToTextView': {
        const line = msg.line ?? session.lastSelection?.source?.line ?? 1;
        const targetPath =
          msg.fullPath && fs.existsSync(msg.fullPath) ? msg.fullPath : document.uri.fsPath;
        const isSameFile =
          path.resolve(targetPath).toLowerCase() === path.resolve(document.uri.fsPath).toLowerCase();
        await this.replaceWithTextEditorAtLine(
          targetPath,
          line,
          session.webviewPanel.viewColumn,
          isSameFile,
        );
        break;
      }
      case 'requestLoadSchema': {
        await vscode.commands.executeCommand('xmlVisualEditor.loadSchema');
        await this.loadAndSendGraph(document, webview, session);
        break;
      }
      case 'exportSvg': {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(
            path.join(path.dirname(document.uri.fsPath), msg.suggestedFilename || 'schema.svg'),
          ),
          // eslint-disable-next-line @typescript-eslint/naming-convention
          filters: { 'SVG Image': ['svg'] },
        });
        if (uri) {
          await fs.promises.writeFile(uri.fsPath, msg.svgContent, 'utf-8');
          void vscode.window.showInformationMessage(
            `Exported schema diagram to ${path.basename(uri.fsPath)}`,
          );
        }
        break;
      }
    }
  }

  private async loadAndSendGraph(
    document: vscode.TextDocument,
    webview: vscode.Webview,
    session: SchemaSession,
  ): Promise<void> {
    if (!this.engineClient.isReady()) {
      try {
        await this.waitForEngineReady();
      } catch {
        this.postMessage(webview, {
          type: 'showMessage',
          message: 'XML Visual Editor engine is still starting. Please try reopening shortly.',
        });
        return;
      }
    }

    let schemaId: string | undefined;
    try {
      schemaId = await this.schemaService.loadSchemaFromFile(document.uri.fsPath);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      this.postMessage(webview, {
        type: 'showMessage',
        message: `Failed to load XSD schema: ${text}`,
      });
      return;
    }

    session.schemaId = schemaId;
    const uriStr = document.uri.toString();
    const xsdTarget = this.activeElementTracker.consumeXsdTarget(uriStr);
    const elementPath = xsdTarget ? [] : this.activeElementTracker.getPath(uriStr);
    await this.sendOverviewForSchema(
      webview,
      schemaId,
      '',
      'element',
      elementPath,
      xsdTarget?.typeName ?? '',
      xsdTarget?.elementName ?? '',
    );
  }

  private async sendOverviewForSchema(
    webview: vscode.Webview,
    schemaId: string,
    rootSymbol: string,
    symbolKind: string,
    elementPath: string[],
    targetType = '',
    targetElement = '',
  ): Promise<void> {
    try {
      const resp = (await this.engineClient.sendRequest('schema.getGraphOverview', {
        schema_id: schemaId,
        root_symbol: rootSymbol,
        symbol_kind: symbolKind,
        element_path: elementPath,
        target_type: targetType,
        target_element: targetElement,
      })) as GraphOverviewResponse;

      if (resp.error || !resp.overview || !resp.rootNode) {
        this.postMessage(webview, {
          type: 'showMessage',
          message: resp.error ?? 'Schema contains no displayable elements or types.',
        });
        return;
      }

      this.postMessage(webview, {
        type: 'loadSchema',
        overview: resp.overview,
        rootNode: resp.rootNode,
        initialExpandedIds: resp.initialExpandedIds,
        selectedNodeId: resp.selectedNodeId,
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      this.postMessage(webview, {
        type: 'showMessage',
        message: `Failed to build schema diagram: ${text}`,
      });
    }
  }

  private async openSourceFile(
    file: string,
    line: number,
    fullPath: string | undefined,
    document: vscode.TextDocument,
    session: SchemaSession,
    beside: boolean,
  ): Promise<void> {
    let targetPath = fullPath;
    if (!targetPath || !fs.existsSync(targetPath)) {
      const baseDir = session.schemaBaseDir ?? path.dirname(document.uri.fsPath);
      const candidate = path.resolve(baseDir, file);
      if (fs.existsSync(candidate)) {
        targetPath = candidate;
      }
    }
    if (!targetPath || !fs.existsSync(targetPath)) {
      void vscode.window.showWarningMessage(`XSD source file not found: ${file}`);
      return;
    }
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(targetPath));
    const zeroLine = Math.max(0, (line || 1) - 1);
    const pos = new vscode.Position(zeroLine, 0);
    const editor = await vscode.window.showTextDocument(doc, {
      viewColumn: beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
      selection: new vscode.Range(pos, pos),
    });
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
  }

  private async replaceWithTextEditorAtLine(
    targetPath: string,
    line: number,
    viewColumn: vscode.ViewColumn | undefined,
    closeActiveSchemaTab: boolean,
  ): Promise<void> {
    const targetUri = vscode.Uri.file(targetPath);
    const col = viewColumn ?? vscode.ViewColumn.Active;
    if (closeActiveSchemaTab) {
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
    const doc = await vscode.workspace.openTextDocument(targetUri);
    const zeroLine = Math.max(0, Math.min(doc.lineCount - 1, (line || 1) - 1));
    const pos = new vscode.Position(zeroLine, 0);
    const range = new vscode.Range(pos, pos);
    const editor = await vscode.window.showTextDocument(doc, {
      viewColumn: col,
      preview: false,
      selection: range,
    });
    editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
  }

  private postMessage(webview: vscode.Webview, msg: HostToSchemaViewerMessage): void {
    void webview.postMessage(msg);
  }

  private waitForEngineReady(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        disposable.dispose();
        reject(new Error('Engine startup timeout'));
      }, 30000);
      const disposable = this.engineClient.onReady(() => {
        clearTimeout(timer);
        disposable.dispose();
        resolve();
      });
    });
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.extensionContext.extensionUri,
        'dist',
        'webviews',
        'schema-viewer.js',
      ),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.extensionContext.extensionUri,
        'dist',
        'webviews',
        'schema-viewer.css',
      ),
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';" />
  <link rel="stylesheet" href="${styleUri.toString()}" />
  <title>XML Schema Viewer</title>
</head>
<body>
  <div id="schema-viewer-root"></div>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
  }
}
