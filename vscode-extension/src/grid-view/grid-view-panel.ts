import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { ValidationService } from '../services/validation-service';
import { GridTreeNodeData } from './grid-view-types';
import {
  GridSelectionSnapshot,
  GridShortcutAction,
  GridToHostMessage,
  HostToGridMessage,
  createEmptySelectionSnapshot,
} from '../shared-protocol/grid-protocol';
import { GridSmartFixBridge, buildGridDiagnosticsPayload } from './grid-smart-fix-bridge';
import { GridErgonomicsController } from './grid-ergonomics-controller';
import { handleGridLookupReplace, handleGridPopulateByXPath } from './grid-pro-edit-handlers';
import { GridSessionRegistry } from './grid-session';
import { GridViewEditController } from './grid-view-edit-controller';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { recordReadOnlyXsdGridSelection } from '../extension/xsd-helper-sync';
import { saveGridTableCsv } from '../services/table-csv-export';
import { handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';
import { buildBundledWebviewHtml } from '../shared/webview-html';

export { snapshotExpansionState, applyExpansionState } from './model/expansion-state';

export interface GridSelectionContext {
  document: vscode.TextDocument;
  nodeId: string;
  columnId?: string;
  elementPath: string[];
}

interface ActivePanelEntry {
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  readOnly: boolean;
}

let gridViewOutputChannel: vscode.OutputChannel | undefined;
function getGridViewOutputChannel(): vscode.OutputChannel {
  return (gridViewOutputChannel ??= vscode.window.createOutputChannel('XML Grid View'));
}

/**
 * Custom Editor Provider for the XML Grid View.
 *
 * Acts as a thin, per-URI Extension Host bridge:
 * - Stores session state in `GridSessionRegistry` keyed by `document.uri.toString()`.
 * - Loads the `esbuild`-bundled Preact webview (`dist/webviews/grid-view.js` + `.css`).
 * - Routes atomic edits & Excel/XML paste via `GridViewEditController` -> C++ `IGridEditService`.
 * - Broadcasts live selection changes to Helper Panels (Elements, Attributes, Info, XML Actions).
 */
export class GridViewPanel implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'xmlVisualEditor.gridView';
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public static readonly LIVE_EDIT_DEBOUNCE_MS = 220;

  private readonly sessions = new GridSessionRegistry();
  private readonly panelsByUri = new Map<string, Set<ActivePanelEntry>>();
  private readonly pendingFocusByUri = new Map<string, string>();
  private readonly requestGenByUri = new Map<string, number>();
  private readonly syncedVersionByUri = new Map<string, number>();
  private readonly editController: GridViewEditController;
  private readonly smartFixBridge = new GridSmartFixBridge();
  private readonly ergonomics: GridErgonomicsController;
  private lastActiveUri: string | undefined;

  private getPrimaryEntry(uriKey: string): ActivePanelEntry | undefined {
    const set = this.panelsByUri.get(uriKey);
    if (!set || set.size === 0) return undefined;
    for (const e of set) if (e.panel.active) return e;
    for (const e of set) if (e.panel.visible) return e;
    return set.values().next().value;
  }

  private readonly _onDidChangeGridSelection = new vscode.EventEmitter<GridSelectionContext>();
  readonly onDidChangeGridSelection: vscode.Event<GridSelectionContext> =
    this._onDidChangeGridSelection.event;

  constructor(
    private readonly extensionContext: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private readonly activeElementTracker?: ActiveElementTracker,
    schemaService?: SchemaService,
    private readonly validationService?: ValidationService,
  ) {
    this.editController = new GridViewEditController(engineClient, schemaService);
    this.ergonomics = new GridErgonomicsController(extensionContext.workspaceState);
  }

  get extensionUri(): vscode.Uri {
    return this.extensionContext.extensionUri;
  }

  /** Queue an XML nodeId to auto-expand & focus as soon as Grid View finishes loading `uriKey`. */
  setPendingFocusNode(uriKey: string, nodeId: string): void {
    if (!nodeId) return;
    const existing = this.getPrimaryEntry(uriKey);
    if (existing && this.sessions.get(uriKey)?.isWebviewReady) {
      const msg: HostToGridMessage = { type: 'selectNode', nodeId };
      void existing.panel.webview.postMessage(msg);
      return;
    }
    this.pendingFocusByUri.set(uriKey, nodeId);
  }

  /** Read-only access to the most recent selection for a document URI (or active tab). */
  getLastSelection(documentUri?: string): GridSelectionSnapshot {
    const key = documentUri ?? this.lastActiveUri;
    if (!key) return createEmptySelectionSnapshot();
    return this.sessions.getLastSelection(key) ?? createEmptySelectionSnapshot();
  }

  /** True when the active VS Code editor tab is an editable XML Grid View tab. */
  isGridViewTabActive(): boolean {
    const activeInput = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
    if (activeInput instanceof vscode.TabInputCustom) {
      return activeInput.viewType === GridViewPanel.viewType;
    }
    if (!this.lastActiveUri) return false;
    const entry = this.getPrimaryEntry(this.lastActiveUri);
    return Boolean(entry && !entry.readOnly && entry.panel.visible && !vscode.window.activeTextEditor);
  }

  /** Returns the currently active Grid View tab & selection target (works even when focus is in Helper Panel sidebar). */
  getActiveGridTarget(): GridSelectionContext | undefined {
    let uriKey = this.lastActiveUri;
    const activeInput = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
    if (activeInput instanceof vscode.TabInputCustom && activeInput.viewType === GridViewPanel.viewType) {
      uriKey = activeInput.uri.toString();
    }
    if (!uriKey) return undefined;
    const entry = this.getPrimaryEntry(uriKey);
    if (!entry || entry.readOnly || !entry.panel.visible) return undefined;
    const sel = this.getLastSelection(uriKey);
    const fc = sel.focusedCell;
    const elementPath = fc?.elementPath ?? this.activeElementTracker?.getPath(uriKey) ?? [];
    let nodeId = fc?.targetNodeId ?? fc?.rowNodeId ?? sel.activeCursor ?? '';
    // If focused cell is a child element column (not attribute/@ or Abc), resolve child node path
    if (fc?.rowNodeId && fc.columnId && fc.columnId.includes('#col/')) {
      const suf = fc.columnId.slice(fc.columnId.indexOf('#col/') + 5);
      if (suf && !suf.startsWith('@') && suf !== 'Abc' && suf !== '(value)') {
        nodeId = `${fc.rowNodeId.replace(/#group$/, '')}/${suf}[1]`;
      } else {
        nodeId = fc.rowNodeId;
      }
    }
    if (!nodeId && elementPath.length > 0) {
      nodeId = `/${elementPath[0]}[1]`;
    }
    return {
      document: entry.document,
      nodeId,
      columnId: fc?.columnId,
      elementPath,
    };
  }

  async insertElementFromHelperPanel(elementName: string, insertRequired: boolean): Promise<boolean> {
    const target = this.getActiveGridTarget();
    if (!target || !target.nodeId) return false;
    const ok = await this.editController.insertElementFromHelper(target.document, target.nodeId, elementName, insertRequired);
    if (ok) this.emitCurrentSelection(target.document);
    return ok;
  }
  async setAttributeFromHelperPanel(attrName: string, value: string, remove: boolean): Promise<boolean> {
    const target = this.getActiveGridTarget();
    if (!target || !target.nodeId) return false;
    const ok = await this.editController.setAttributeFromHelper(target.document, target.nodeId, attrName, value, remove);
    if (ok) this.emitCurrentSelection(target.document);
    return ok;
  }
  async setValueFromHelperPanel(value: string): Promise<boolean> {
    const target = this.getActiveGridTarget();
    if (!target || !target.nodeId) return false;
    const ok = await this.editController.setValueFromHelper(target.document, target.nodeId, target.columnId, value);
    if (ok) this.emitCurrentSelection(target.document);
    return ok;
  }

  /** Dispatch a VS Code keybinding action (e.g. Ctrl+Shift+C, Ctrl+Enter, Alt+Up) to the active Grid View webview. */
  postActionToActivePanel(action: GridShortcutAction): void {
    const activeInput = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
    const isAnyGrid =
      activeInput instanceof vscode.TabInputCustom &&
      (activeInput.viewType === GridViewPanel.viewType ||
        activeInput.viewType === 'xmlVisualEditor.xsdGridView');
    const uriKey = isAnyGrid ? activeInput.uri.toString() : this.lastActiveUri;
    if (!uriKey) return;
    const entry = this.getPrimaryEntry(uriKey);
    if (!entry || (entry.readOnly && action !== 'copyValues')) return;
    const payload: HostToGridMessage = { type: 'triggerAction', action };
    void entry.panel.webview.postMessage(payload);
  }

  /** Forward VS Code validation diagnostics for a document into all open Grid View panes for it. */
  pushDiagnosticsForDocument(uri: vscode.Uri): void {
    const entries = this.panelsByUri.get(uri.toString());
    if (!entries || entries.size === 0) return;
    const first = entries.values().next().value;
    if (!first) return;
    const diagnostics = buildGridDiagnosticsPayload(first.document, vscode.languages.getDiagnostics(uri));
    const payload: HostToGridMessage = { type: 'validationDiagnostics', diagnostics };
    for (const entry of entries) void entry.panel.webview.postMessage(payload);
  }

  resolveCustomTextEditor(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel, token: vscode.CancellationToken): void {
    this.resolveEditorInternal(document, webviewPanel, token, false);
  }
  resolveReadOnlyXsdEditor(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel, token: vscode.CancellationToken): void {
    this.resolveEditorInternal(document, webviewPanel, token, true);
  }

  private resolveEditorInternal(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
    readOnly: boolean,
  ): void {
    const uriKey = document.uri.toString();
    const session = this.sessions.get(uriKey) ?? this.sessions.createOrReplace(uriKey);
    const entry: ActivePanelEntry = { panel: webviewPanel, document, readOnly };
    const uriSet = this.panelsByUri.get(uriKey) ?? new Set<ActivePanelEntry>();
    uriSet.add(entry);
    this.panelsByUri.set(uriKey, uriSet);
    this.lastActiveUri = uriKey;
    if (readOnly && !this.pendingFocusByUri.has(uriKey)) {
      const trackedNodeId = this.activeElementTracker?.getGridNodeId(uriKey);
      if (trackedNodeId) this.pendingFocusByUri.set(uriKey, trackedNodeId);
    }

    const webviewRoot = vscode.Uri.joinPath(this.extensionContext.extensionUri, 'dist', 'webviews');
    webviewPanel.webview.options = { enableScripts: true, localResourceRoots: [webviewRoot] };
    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

    const changeDocSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== uriKey) return;
      if (session.liveEditTimer !== undefined) clearTimeout(session.liveEditTimer);
      session.liveEditTimer = setTimeout(() => {
        session.liveEditTimer = undefined;
        void this.updateWebview(webviewPanel.webview, document);
      }, GridViewPanel.LIVE_EDIT_DEBOUNCE_MS);
    });
    const saveDocSub = vscode.workspace.onDidSaveTextDocument((saved) => {
      if (saved.uri.toString() !== uriKey) return;
      this.ergonomics.markSaved(uriKey, saved.getText());
      void webviewPanel.webview.postMessage(this.ergonomics.buildPreferencesMessage(uriKey, saved.getText(), false));
    });
    const cfgSub = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('xmlVisualEditor.grid') || e.affectsConfiguration('xmlVisualEditor.ui.hiddenToolbarButtons')) {
        void webviewPanel.webview.postMessage(this.ergonomics.buildPreferencesMessage(uriKey, document.getText(), false));
      }
    });

    const msgSub = webviewPanel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const msg = raw as GridToHostMessage;
      this.handleWebviewMessage(webviewPanel, document, session, msg, readOnly);
    });

    const viewStateSub = webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active) {
        this.lastActiveUri = uriKey;
        this.emitCurrentSelection(document);
      }
      if (webviewPanel.visible && session.revision === 0 && session.isWebviewReady) {
        void this.updateWebview(webviewPanel.webview, document);
      }
    });

    webviewPanel.onDidDispose(() => {
      changeDocSub.dispose();
      saveDocSub.dispose();
      cfgSub.dispose();
      msgSub.dispose();
      viewStateSub.dispose();
      const set = this.panelsByUri.get(uriKey);
      set?.delete(entry);
      if (!set || set.size === 0) {
        this.panelsByUri.delete(uriKey);
        this.sessions.dispose(uriKey);
        this.smartFixBridge.clearUri(uriKey);
        this.ergonomics.clearUri(uriKey);
        if (this.lastActiveUri === uriKey) this.lastActiveUri = undefined;
      }
    });
  }

  private handleWebviewMessage(
    webviewPanel: vscode.WebviewPanel,
    document: vscode.TextDocument,
    session: { isWebviewReady: boolean },
    msg: GridToHostMessage,
    readOnly: boolean,
  ): void {
    const uriKey = document.uri.toString();
    switch (msg.type) {
      case 'ready': {
        session.isWebviewReady = true;
        this.ergonomics.captureBaseline(uriKey, document.getText());
        void webviewPanel.webview.postMessage(this.ergonomics.buildPreferencesMessage(uriKey, document.getText(), true));
        void this.updateWebview(webviewPanel.webview, document);
        if (!readOnly && this.validationService && vscode.languages.getDiagnostics(document.uri).length === 0) {
          void this.validationService.validateFull(document).then(() => this.pushDiagnosticsForDocument(document.uri));
        } else {
          this.pushDiagnosticsForDocument(document.uri);
        }
        break;
      }
      case 'selectionChanged': {
        this.sessions.updateSelection(uriKey, msg.selection);
        this.lastActiveUri = uriKey;
        const fc = msg.selection.focusedCell;
        if (readOnly) {
          const nid = fc?.targetNodeId ?? fc?.rowNodeId ?? msg.selection.activeCursor ?? '';
          recordReadOnlyXsdGridSelection(this.activeElementTracker, document, nid, fc?.elementPath ?? []);
        } else if (fc && fc.elementPath.length > 0) {
          this.activeElementTracker?.setPath(uriKey, fc.elementPath);
        }
        if (webviewPanel.active) {
          this.emitCurrentSelection(document);
        }
        break;
      }
      case 'requestCellHints':
        if (!readOnly) void this.editController.handleRequestCellHints(webviewPanel.webview, document, msg);
        break;
      case 'requestRenameHints':
        if (!readOnly) void this.editController.handleRequestRenameHints(webviewPanel.webview, document, msg);
        break;
      case 'commitCellEdit': if (!readOnly) void this.editController.handleCommitCellEdit(document, msg); break;
      case 'renameNode': if (!readOnly) void this.editController.handleRenameNode(document, msg); break;
      case 'insertElement': if (!readOnly) void this.editController.handleInsertElement(document, msg); break;
      case 'deleteSelection': if (!readOnly) void this.editController.handleDeleteSelection(document, msg); break;
      case 'insertRow': if (!readOnly) void this.editController.handleInsertRow(document, msg); break;
      case 'insertComment': if (!readOnly) void this.editController.handleInsertComment(document, msg); break;
      case 'sortTableColumn': if (!readOnly) void this.editController.handleSortTableColumn(document, msg); break;
      case 'replaceValues': if (!readOnly) void this.editController.handleReplaceValues(document, msg); break;
      case 'lookupReplace': if (!readOnly) void handleGridLookupReplace(this.engineClient, webviewPanel.webview, document, msg); break;
      case 'populateByXPath': if (!readOnly) void handleGridPopulateByXPath(this.engineClient, webviewPanel.webview, document, msg); break;
      case 'updateGridPreference':
        void this.ergonomics.updatePreference(msg.key, msg.value);
        break;
      case 'saveColumnWidths':
        void this.ergonomics.saveColumnWidths(uriKey, msg.widths);
        break;
      case 'pasteRequest': if (!readOnly) void this.editController.handlePasteRequest(document, msg); break;
      case 'moveNodes': if (!readOnly) void this.editController.handleMoveNodes(document, msg); break;
      case 'moveColumns': if (!readOnly) void this.editController.handleMoveColumns(document, msg); break;
      case 'moveCellBlock': if (!readOnly) void this.editController.handleMoveCellBlock(document, msg); break;
      case 'validateDocument':
        void this.validationService?.validateFull(document).then(() => {
          this.pushDiagnosticsForDocument(document.uri);
          const n = vscode.languages.getDiagnostics(document.uri).length;
          void vscode.window.setStatusBarMessage(n === 0 ? 'XML Visual Editor: Document is valid' : `XML Visual Editor: ${n} validation issue(s)`, 3500);
        });
        break;
      case 'requestSmartFixes': if (!readOnly) this.smartFixBridge.requestFixes(webviewPanel.webview, document, msg.line, msg.nodeId); break;
      case 'createRootElement': if (!readOnly) void this.editController.handleCreateRootElement(document, msg.rootName, msg.includeXmlDecl !== false); break;
      case 'applySmartFix': if (!readOnly) void this.smartFixBridge.applyFix(document, msg.fixId, this.validationService, () => this.pushDiagnosticsForDocument(document.uri)); break;
      case 'openProblemsPanel': void vscode.commands.executeCommand('workbench.actions.view.problems'); break;
      case 'exportTableCsv': void saveGridTableCsv(document.uri, msg.tableName, msg.csvContent); break;
      case 'copyToClipboard': void vscode.env.clipboard.writeText(msg.text).then(() => { const label = msg.mode === 'xml' ? 'Copied XML' : msg.mode === 'markdown' ? 'Copied Markdown Table' : 'Copied Values'; void vscode.window.setStatusBarMessage(`Grid Editor: ${label}`, 2000); }); break;
      case 'disableFeature': void handleDisableXveFeature(msg.payload); break;
      case 'openSettings': void openXveSettings(msg.query); break;
      case 'openInSchemaViewer': this.activeElementTracker?.setPath(uriKey, msg.elementPath); void vscode.commands.executeCommand('xmlVisualEditor.openSchemaViewer', document.uri, msg.elementPath); break;
      case 'openXsdView': void vscode.commands.executeCommand(msg.view === 'list' ? 'xmlVisualEditor.openXsdListView' : 'xmlVisualEditor.openXsdDiagramView', document.uri); break;
      case 'generateSampleXml': void vscode.commands.executeCommand('xmlVisualEditor.generateSampleXml', document.uri); break;
      case 'switchToTextView': this.activeElementTracker?.setPath(uriKey, msg.elementPath); void vscode.commands.executeCommand('xmlVisualEditor.openTextView', document.uri, msg.nodeId, msg.elementPath); break;
      case 'nodeSelected': this.lastActiveUri = uriKey; break;
      case 'toggleStateChanged': getGridViewOutputChannel().appendLine(`[grid-view] toggleStateChanged uri=${uriKey} parent=${msg.parentNodeId} kind=${msg.kind} value=${String(msg.value)}`); break;
      case 'log': getGridViewOutputChannel().appendLine(`[grid-view] ${msg.message}`); break;
    }
  }

  /** Highlight XPath match nodeIds live inside any open Grid View tab for `uriStr`. */
  setXPathHighlights(uriStr: string, nodeIds: string[]): void {
    const msg: HostToGridMessage = { type: 'xpathHighlights', nodeIds };
    for (const entry of this.panelsByUri.get(uriStr) ?? []) void entry.panel.webview.postMessage(msg);
  }
  clearAllXPathHighlights(): void {
    const msg: HostToGridMessage = { type: 'xpathHighlights', nodeIds: [] };
    for (const set of this.panelsByUri.values()) for (const entry of set) void entry.panel.webview.postMessage(msg);
  }
  hasOpenPanel(uriStr: string): boolean { return (this.panelsByUri.get(uriStr)?.size ?? 0) > 0; }
  syncFocusFromText(uriStr: string, nodeId: string): void {
    for (const e of this.panelsByUri.get(uriStr) ?? []) void e.panel.webview.postMessage({ type: 'selectNode', nodeId } satisfies HostToGridMessage);
  }
  focusNodeInOpenPanel(uriStr: string, nodeId: string): boolean {
    const entry = this.getPrimaryEntry(uriStr);
    if (!entry) return false;
    entry.panel.reveal(undefined, true);
    void entry.panel.webview.postMessage({ type: 'selectNode', nodeId } satisfies HostToGridMessage);
    return true;
  }

  private emitCurrentSelection(document: vscode.TextDocument): void {
    const uriKey = document.uri.toString();
    const sel = this.getLastSelection(uriKey);
    const fc = sel.focusedCell;
    const nodeId = fc?.rowNodeId ?? sel.activeCursor ?? '';
    const elementPath =
      fc?.elementPath ?? this.activeElementTracker?.getPath(uriKey) ?? [];
    if (elementPath.length === 0 && !nodeId) return;
    this._onDidChangeGridSelection.fire({
      document,
      nodeId,
      columnId: fc?.columnId,
      elementPath,
    });
  }

  async requestGridData(
    webview: vscode.Webview,
    documentId: string,
    documentContent: string,
    docVersion?: number,
    retryCount = 0,
  ): Promise<void> {
    const reqGen = (this.requestGenByUri.get(documentId) ?? 0) + 1;
    this.requestGenByUri.set(documentId, reqGen);
    if (!this.engineClient.isReady()) {
      try { await this.engineClient.waitUntilReady(); } catch { return; }
    }
    if (this.requestGenByUri.get(documentId) !== reqGen) return;

    if (docVersion === undefined || this.syncedVersionByUri.get(documentId) !== docVersion) {
      try {
        await this.engineClient.sendRequest('document.update', { doc_id: documentId, content: documentContent }, 60000);
        if (docVersion !== undefined) this.syncedVersionByUri.set(documentId, docVersion);
      } catch { /* Engine may already hold the document. */ }
    }

    const isReadOnly = this.getPrimaryEntry(documentId)?.readOnly ?? false;
    if (documentContent.trim().length === 0) {
      if (this.panelsByUri.has(documentId)) {
        void webview.postMessage({ type: 'clearTree', reason: 'empty', readOnly: isReadOnly } satisfies HostToGridMessage);
      }
      return;
    }

    try {
      const t0 = Date.now();
      const treeData = (await this.engineClient.sendRequest('gridView.getTreeData', { documentId }, 60000)) as GridTreeNodeData | null;
      const elapsed = Date.now() - t0;
      if (this.requestGenByUri.get(documentId) !== reqGen || !this.panelsByUri.has(documentId)) return;
      if (!treeData) {
        void webview.postMessage({ type: 'clearTree', reason: 'invalid', message: 'Fix XML syntax in Text View to view this document in Grid Editor.', readOnly: isReadOnly } satisfies HostToGridMessage);
        return;
      }

      const revision = this.sessions.nextRevision(documentId);
      void webview.postMessage({ type: 'setTreeData', tree: treeData, documentUri: documentId, revision, readOnly: isReadOnly } satisfies HostToGridMessage);
      const pendingNodeId = this.pendingFocusByUri.get(documentId);
      if (pendingNodeId) {
        this.pendingFocusByUri.delete(documentId);
        void webview.postMessage({ type: 'selectNode', nodeId: pendingNodeId } satisfies HostToGridMessage);
      }
      getGridViewOutputChannel().appendLine(`[grid-view] fetch=${elapsed}ms revision=${revision} uri=${documentId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      getGridViewOutputChannel().appendLine(`[grid-view] fetch failed (${msg}) uri=${documentId}`);
      if (retryCount < 1 && (this.sessions.get(documentId)?.revision ?? 0) === 0 && this.panelsByUri.has(documentId)) {
        this.syncedVersionByUri.delete(documentId);
        setTimeout(() => {
          if (this.requestGenByUri.get(documentId) === reqGen && this.panelsByUri.has(documentId)) {
            void this.requestGridData(webview, documentId, documentContent, docVersion, retryCount + 1);
          }
        }, 500);
      } else if (this.panelsByUri.has(documentId)) {
        void webview.postMessage({ type: 'clearTree', reason: 'invalid', message: msg, readOnly: isReadOnly } satisfies HostToGridMessage);
      }
    }
  }

  private async updateWebview(webview: vscode.Webview, document: vscode.TextDocument): Promise<void> {
    await this.requestGridData(webview, document.uri.toString(), document.getText(), document.version);
    void webview.postMessage(this.ergonomics.buildPreferencesMessage(document.uri.toString(), document.getText(), false));
    this.pushDiagnosticsForDocument(document.uri);
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    return buildBundledWebviewHtml({
      extensionUri: this.extensionContext.extensionUri, webview,
      scriptFile: 'grid-view.js', styleFile: 'grid-view.css', rootId: 'grid-root-mount', allowInlineStyles: true,
      initialBodyHtml: '<div id="grid-container"><div class="loading">Grid Editor loading...</div></div>',
    });
  }
}
