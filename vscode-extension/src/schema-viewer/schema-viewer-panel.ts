import * as vscode from 'vscode';
import * as path from 'path';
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
  SchemaViewMode,
  SchemaViewerToHostMessage,
} from '../shared-protocol/schema-viewer-protocol';
import { exportXsdHtmlDocumentation, resolveDefaultHtmlDocsDir } from './xsd-html-export-command';
import { normalizeDiagramThemeId } from './model/diagram-theme-palette';
import { getHiddenToolbarButtons, handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';
import {
  buildNoSchemaFallbackHtml,
  buildSchemaViewerHtml,
  openXsdSourceFileAtLine,
  recordSchemaSelectionInTracker,
  replaceWithTextEditorAtLine,
  resolveIncludedXsdPath,
  SCHEMA_DIAGRAM_VIEW_TYPE,
  SCHEMA_LIST_VIEW_TYPE,
} from './schema-viewer-providers';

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
  readonly initialMode: SchemaViewMode;
  readonly viewType: string;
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

  private readonly sessions = new Map<string, Set<SchemaSession>>();
  private readonly _onDidSelectSchemaElement =
    new vscode.EventEmitter<SchemaElementSelectionEvent>();
  readonly onDidSelectSchemaElement = this._onDidSelectSchemaElement.event;

  private getPrimarySession(uriKey: string): SchemaSession | undefined {
    const set = this.sessions.get(uriKey);
    if (!set || set.size === 0) return undefined;
    for (const s of set) if (s.webviewPanel.active) return s;
    for (const s of set) if (s.webviewPanel.visible) return s;
    return set.values().next().value;
  }

  constructor(
    private readonly extensionContext: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private readonly schemaService: SchemaService,
    private readonly activeElementTracker: ActiveElementTracker,
  ) {}

  /** If an `.xsd` Schema Viewer tab is already open, immediately switch mode and focus `elementPath`. */
  async focusElementPath(xsdUriStr: string, elementPath: string[], mode?: SchemaViewMode): Promise<boolean> {
    const session = this.getPrimarySession(xsdUriStr);
    if (!session || !session.schemaId) return false;
    session.webviewPanel.reveal(undefined, false);
    if (mode) this.postMessage(session.webviewPanel.webview, { type: 'setViewMode', mode });
    await this.sendOverviewForSchema(
      session.webviewPanel.webview,
      session.schemaId,
      '',
      'element',
      elementPath,
      '',
      '',
      mode,
    );
    return true;
  }

  /** If an `.xsd` Schema Viewer tab is already open, immediately expand & focus an XSD target. */
  async focusXsdTarget(xsdUriStr: string, target: XsdCursorTarget): Promise<boolean> {
    const session = this.getPrimarySession(xsdUriStr);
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
      'diagram',
    );
    return true;
  }

  /** Read the most recent selection made in Diagram or List View for an `.xsd` URI. */
  getLastSelection(xsdUriStr: string): SchemaElementSelectionEvent | undefined {
    return this.getPrimarySession(xsdUriStr)?.lastSelection;
  }

  /** Switch an open Schema Viewer tab in-place to XSD Text View at the selected element's line. */
  async switchActiveToTextView(xsdUriStr: string): Promise<boolean> {
    const session = this.getPrimarySession(xsdUriStr);
    if (!session) return false;
    const docPath = session.schemaFilePath ?? vscode.Uri.parse(xsdUriStr).fsPath;
    const src = session.lastSelection?.source;
    const isLocalSrc =
      Boolean(src?.fullPath) &&
      path.resolve(src!.fullPath!).toLowerCase() === path.resolve(docPath).toLowerCase();
    const targetLine = isLocalSrc
      ? src!.line
      : this.activeElementTracker.getXsdLine(xsdUriStr) ?? 1;
    if (!isLocalSrc && src?.file) {
      const sym = session.lastSelection?.elementName ?? 'element';
      void vscode.window.setStatusBarMessage(`$(info) '${sym}' is declared in ${src.file}:${src.line} — focused reference in ${path.basename(docPath)}`, 5000);
    }
    await replaceWithTextEditorAtLine(docPath, targetLine, session.webviewPanel.viewColumn, true);
    return true;
  }

  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    token: vscode.CancellationToken,
  ): void {
    this.resolveCustomTextEditorWithMode(
      document,
      webviewPanel,
      token,
      'diagram',
      SCHEMA_DIAGRAM_VIEW_TYPE,
    );
  }

  resolveCustomTextEditorWithMode(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
    initialMode: SchemaViewMode,
    viewType: string,
  ): void {
    const uriKey = document.uri.toString();
    if (!document.uri.fsPath.toLowerCase().endsWith('.xsd')) {
      void this.redirectXmlToXsdTab(document, webviewPanel);
      return;
    }

    const session: SchemaSession = {
      documentUri: uriKey,
      webviewPanel,
      initialMode,
      viewType,
      schemaFilePath: document.uri.fsPath,
      schemaBaseDir: path.dirname(document.uri.fsPath),
    };
    const uriSet = this.sessions.get(uriKey) ?? new Set<SchemaSession>();
    uriSet.add(session);
    this.sessions.set(uriKey, uriSet);

    const webviewRoot = vscode.Uri.joinPath(this.extensionContext.extensionUri, 'dist', 'webviews');
    webviewPanel.webview.options = { enableScripts: true, localResourceRoots: [webviewRoot] };
    webviewPanel.webview.html = buildSchemaViewerHtml(this.extensionContext.extensionUri, webviewPanel.webview);

    const msgSub = webviewPanel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      void this.handleMessage(raw as SchemaViewerToHostMessage, document, webviewPanel.webview, session);
    });
    const viewStateSub = webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active && session.lastSelection) this._onDidSelectSchemaElement.fire(session.lastSelection);
    });
    webviewPanel.onDidDispose(() => {
      msgSub.dispose();
      viewStateSub.dispose();
      const set = this.sessions.get(uriKey);
      set?.delete(session);
      if (!set || set.size === 0) this.sessions.delete(uriKey);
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
      webviewPanel.webview.html = buildNoSchemaFallbackHtml(xmlUri.fsPath);
      return;
    }

    const xsdUri = vscode.Uri.file(xsdPath);
    if (elementPath.length > 0) {
      this.activeElementTracker.setPath(xsdUri.toString(), elementPath);
    }

    // Restore the .xml tab in Text Editor and open the real .xsd file in XSD Diagram View
    await vscode.commands.executeCommand('vscode.openWith', xmlUri, 'default');
    const focused = await this.focusElementPath(xsdUri.toString(), elementPath, 'diagram');
    if (!focused) {
      await vscode.commands.executeCommand('vscode.openWith', xsdUri, SCHEMA_DIAGRAM_VIEW_TYPE);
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
        this.sendDiagramThemeTo(webview);
        this.sendUiConfigTo(webview);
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
        recordSchemaSelectionInTracker(
          this.activeElementTracker,
          document,
          msg.elementName,
          msg.elementPath,
          msg.typeName,
          msg.source,
        );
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
      case 'openSourceLocation':
        await openXsdSourceFileAtLine(msg.file, msg.line, msg.fullPath, session.schemaBaseDir ?? path.dirname(document.uri.fsPath), true);
        break;
      case 'switchToTextView': {
        const src = msg.fullPath ? { fullPath: msg.fullPath, line: msg.line } : session.lastSelection?.source;
        const isLocal = Boolean(src?.fullPath) && path.resolve(src!.fullPath!).toLowerCase() === path.resolve(document.uri.fsPath).toLowerCase();
        const line = isLocal ? src?.line ?? 1 : this.activeElementTracker.getXsdLine(document.uri.toString()) ?? 1;
        await replaceWithTextEditorAtLine(document.uri.fsPath, line, session.webviewPanel.viewColumn, true);
        break;
      }
      case 'openIncludeFile': {
        const resolved = resolveIncludedXsdPath(msg.location, session.schemaBaseDir ?? path.dirname(document.uri.fsPath));
        if (!resolved) { void vscode.window.showWarningMessage(`Included XSD file not found: ${msg.location}`); return; }
        await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(resolved), session.viewType || SCHEMA_LIST_VIEW_TYPE);
        break;
      }
      case 'switchXsdView': {
        if (msg.targetView === 'text') {
          await replaceWithTextEditorAtLine(document.uri.fsPath, msg.line ?? session.lastSelection?.source?.line ?? 1, session.webviewPanel.viewColumn, true);
          break;
        }
        const cmdMap: Record<string, string> = { grid: 'xmlVisualEditor.openXsdGridView', list: 'xmlVisualEditor.openXsdListView', diagram: 'xmlVisualEditor.openXsdDiagramView' };
        if (cmdMap[msg.targetView]) await vscode.commands.executeCommand(cmdMap[msg.targetView], document.uri);
        break;
      }
      case 'requestLoadSchema':
        await vscode.commands.executeCommand('xmlVisualEditor.loadSchema');
        await this.loadAndSendGraph(document, webview, session);
        break;
      case 'exportSvg': {
        const wsDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const svgDir = resolveDefaultHtmlDocsDir(this.extensionContext.globalState, document.uri.fsPath, wsDir, this.extensionContext.globalStorageUri.fsPath, 'xve.svg.lastExportDir');
        const uri = await vscode.window.showSaveDialog({
          defaultUri: svgDir ? vscode.Uri.file(path.join(svgDir, msg.suggestedFilename || 'schema.svg')) : undefined,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          filters: { 'SVG Image': ['svg'] },
        });
        if (uri) {
          await fs.promises.writeFile(uri.fsPath, msg.svgContent, 'utf-8');
          await this.extensionContext.globalState.update('xve.svg.lastExportDir', path.dirname(uri.fsPath));
          void vscode.window.showInformationMessage(`Exported schema diagram to ${path.basename(uri.fsPath)}`);
        }
        break;
      }
      case 'exportHtmlDocs': {
        const s = session.lastSelection;
        const partial = s ? { elementName: s.elementName, elementPath: s.elementPath, typeName: s.typeName, sourceFile: s.source?.file, sourceLine: s.source?.line } : undefined;
        void exportXsdHtmlDocumentation(this.extensionContext.extensionUri, this.engineClient, this.schemaService, document.uri, session.schemaId, session.schemaFilePath, partial, this.extensionContext.globalState, this.extensionContext.globalStorageUri.fsPath);
        break;
      }
      case 'setDiagramTheme': {
        await vscode.workspace.getConfiguration('xmlVisualEditor', null).update('schemaViewer.diagramTheme', normalizeDiagramThemeId(msg.theme), vscode.ConfigurationTarget.Global);
        this.syncDiagramTheme();
        break;
      }
      case 'generateSampleXml':
        void vscode.commands.executeCommand('xmlVisualEditor.generateSampleXml', document.uri, msg.rootElement);
        break;
      case 'disableFeature':
        void handleDisableXveFeature(msg.payload);
        break;
      case 'openSettings':
        void openXveSettings(msg.query);
        break;
    }
  }

  private async loadAndSendGraph(
    document: vscode.TextDocument,
    webview: vscode.Webview,
    session: SchemaSession,
  ): Promise<void> {
    if (!this.engineClient.isReady()) {
      try {
        await this.engineClient.waitUntilReady();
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
    const xsdTarget = this.activeElementTracker.getXsdTarget(uriStr);
    const elementPath = xsdTarget ? [] : this.activeElementTracker.getPath(uriStr);
    await this.sendOverviewForSchema(
      webview,
      schemaId,
      '',
      'element',
      elementPath,
      xsdTarget?.typeName ?? '',
      xsdTarget?.elementName ?? '',
      session.initialMode,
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
    initialViewMode?: SchemaViewMode,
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
        this.postMessage(webview, { type: 'showMessage', message: resp.error ?? 'Schema contains no displayable elements or types.' });
        return;
      }
      this.postMessage(webview, {
        type: 'loadSchema', overview: resp.overview, rootNode: resp.rootNode,
        initialExpandedIds: resp.initialExpandedIds, selectedNodeId: resp.selectedNodeId, initialViewMode,
      });
    } catch (err) {
      this.postMessage(webview, { type: 'showMessage', message: `Failed to build schema diagram: ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  syncDiagramTheme(): void {
    for (const set of this.sessions.values()) for (const s of set) this.sendDiagramThemeTo(s.webviewPanel.webview);
  }
  syncUiConfig(): void {
    for (const set of this.sessions.values()) for (const s of set) this.sendUiConfigTo(s.webviewPanel.webview);
  }
  private sendDiagramThemeTo(webview: vscode.Webview): void {
    const raw = vscode.workspace.getConfiguration('xmlVisualEditor', null).get<string>('schemaViewer.diagramTheme', 'auto');
    this.postMessage(webview, { type: 'setDiagramTheme', theme: normalizeDiagramThemeId(raw) });
  }
  private sendUiConfigTo(webview: vscode.Webview): void {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
    this.postMessage(webview, {
      type: 'uiConfig',
      hiddenToolbarButtons: getHiddenToolbarButtons(),
      showInlineDocs: cfg.get<boolean>('schemaViewer.showInlineDocs', true),
      showAttributes: cfg.get<boolean>('schemaViewer.showAttributes', true),
    });
  }
  private postMessage(webview: vscode.Webview, msg: HostToSchemaViewerMessage): void {
    void webview.postMessage(msg);
  }
}
