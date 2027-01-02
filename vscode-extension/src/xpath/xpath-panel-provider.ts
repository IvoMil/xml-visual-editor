import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import {
  HostToXPathMessage,
  SavedXPathQuery,
  XPathEngineMode,
  XPathEvalResponse,
  XPathMatchItem,
  XPathScopeMode,
  XPathToHostMessage,
} from '../shared-protocol/xpath-protocol';
import { XPathHighlightService } from './xpath-highlight-service';
import { evaluateXPath31, looksLikeXPath31 } from './xpath3-evaluator';
import { collectXmlFilesForQuery, FolderQueryTarget, runMultiFileXPathQuery } from './xpath-folder-runner';
import { getHiddenToolbarButtons, handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';
import {
  parseSavedQueriesJson, removeSavedQuery, serializeSavedQueriesJson, upsertSavedQuery,
} from './xpath-query-library';

const HISTORY_STATE_KEY = 'xmlVisualEditor.xpathHistory';
const USER_QUERIES_STATE_KEY = 'xmlVisualEditor.savedXPathQueries';
const MAX_HISTORY = 15;

/**
 * Extension Host provider for the Interactive XPath Evaluator bottom panel.
 * Supports dual XPath 1.0 (C++ pugixml) and XPath 3.1 (fontoxpath) engines,
 * single-file / open-tabs / folder-wide scopes, and `.vscode/xve-queries.json`.
 */
export class XPathPanelProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  public static readonly viewType = 'xmlvisualeditor.xpathPanel';

  private view: vscode.WebviewView | undefined;
  private lastExpression = '';
  private highlightEnabled = true;
  private engineMode: XPathEngineMode = 'auto';
  private scopeMode: XPathScopeMode = 'file';
  private folderPath = '';
  private folderGlob = '**/*.xml';
  private lastMatches: XPathMatchItem[] = [];
  private activeUri: vscode.Uri | undefined;
  private activeIsGrid = false;
  private evalSeq = 0;
  private cancelledSeq = -1;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private readonly highlightService: XPathHighlightService,
    private readonly gridViewProvider: GridViewPanel,
  ) {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
    this.engineMode = cfg.get<XPathEngineMode>('xpath.engine', 'auto');
  }

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _resolveContext: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;
    const roots = [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webviews')];
    webviewView.webview.options = { enableScripts: true, localResourceRoots: roots };
    webviewView.webview.html = buildBundledWebviewHtml({
      extensionUri: this.context.extensionUri,
      webview: webviewView.webview,
      scriptFile: 'xpath-panel.js',
      styleFile: 'xpath-panel.css',
      rootId: 'xpath-panel-root',
    });

    webviewView.webview.onDidReceiveMessage((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      void this.handleMessage(raw as XPathToHostMessage);
    });

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) {
        this.syncActiveDocument();
        this.pushSavedQueries();
      }
    });
  }

  /** Opens the XPath panel pre-scoped to a chosen Explorer folder. */
  async openWithFolder(folderUri?: vscode.Uri): Promise<void> {
    if (folderUri?.fsPath) {
      this.folderPath = fs.existsSync(folderUri.fsPath) && fs.statSync(folderUri.fsPath).isDirectory()
        ? folderUri.fsPath
        : path.dirname(folderUri.fsPath);
    } else if (!this.folderPath) {
      const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (ws) this.folderPath = ws;
    }
    this.scopeMode = 'folder';
    await vscode.commands.executeCommand('xmlvisualeditor.xpathPanel.focus');
    this.pushConfig();
    this.pushSavedQueries();
  }

  /** Command Palette flow to save the current expression into workspace/user library. */
  async promptSaveCurrentQuery(): Promise<void> {
    const expr = this.lastExpression.trim() || (await vscode.window.showInputBox({
      prompt: 'XPath 1.0 / 3.1 expression to save',
      placeHolder: '//station[matches(@id, "^[A-Z]+")]',
    }))?.trim();
    if (!expr) return;
    const name = (await vscode.window.showInputBox({
      prompt: 'Name for saved XPath query',
      placeHolder: 'Uppercase station IDs',
    }))?.trim();
    if (!name) return;
    const pick = await vscode.window.showQuickPick(
      [
        { label: 'Workspace (.vscode/xve-queries.json)', target: 'workspace' as const },
        { label: 'User (Global)', target: 'user' as const },
      ],
      { placeHolder: 'Where should this query be saved?' },
    );
    if (!pick) return;
    await this.saveQuery({
      name,
      expression: expr,
      engine: this.engineMode,
      scope: this.scopeMode,
      glob: this.scopeMode === 'folder' ? this.folderGlob : undefined,
      source: pick.target,
    });
  }

  /** Called when active XML Text Editor or Grid View tab changes. */
  syncActiveDocument(): void {
    const resolved = this.resolveTargetDocument();
    if (resolved) {
      const uriChanged = this.activeUri?.toString() !== resolved.uri.toString();
      const viewChanged = this.activeIsGrid !== resolved.isGrid;
      this.activeUri = resolved.uri;
      this.activeIsGrid = resolved.isGrid;
      this.post({
        type: 'activeDocument',
        fileName: path.basename(resolved.uri.fsPath || resolved.uri.path) || 'Untitled.xml',
        uri: resolved.uri.toString(),
        isGrid: resolved.isGrid,
        hasDocument: true,
      });
      if (this.scopeMode === 'file' && uriChanged && this.lastExpression.trim()) {
        void this.evaluateExpression(this.lastExpression, false);
      } else if (viewChanged && this.lastMatches.length > 0 && this.scopeMode === 'file') {
        this.syncHighlights();
      }
    } else {
      this.activeUri = undefined;
      this.activeIsGrid = false;
      this.post({ type: 'activeDocument', fileName: '', uri: '', isGrid: false, hasDocument: false });
    }
  }

  onDocumentChanged(uri: vscode.Uri): void {
    if (!this.view?.visible || !this.lastExpression.trim() || this.scopeMode !== 'file') return;
    if (this.activeUri?.toString() !== uri.toString()) return;
    void this.evaluateExpression(this.lastExpression, false);
  }

  clearAllHighlights(): void {
    this.lastMatches = [];
    this.highlightService.clearAll();
    this.gridViewProvider.clearAllXPathHighlights();
  }

  dispose(): void {
    this.clearAllHighlights();
  }

  private post(msg: HostToXPathMessage): void {
    if (this.view) void this.view.webview.postMessage(msg);
  }

  pushConfig(): void {
    this.post({
      type: 'config', engine: this.engineMode, scope: this.scopeMode,
      folderPath: this.folderPath, folderGlob: this.folderGlob,
      hiddenToolbarButtons: getHiddenToolbarButtons(),
    });
  }

  private getWorkspaceQueriesPath(): string | undefined {
    const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!ws) return undefined;
    const rel = vscode.workspace
      .getConfiguration('xmlVisualEditor', null)
      .get<string>('xpath.queriesFile', '.vscode/xve-queries.json');
    return path.isAbsolute(rel) ? rel : path.join(ws, rel);
  }

  private loadAllSavedQueries(): { queries: SavedXPathQuery[]; wsPath: string } {
    const wsPath = this.getWorkspaceQueriesPath() ?? '';
    let wsQueries: SavedXPathQuery[] = [];
    if (wsPath && fs.existsSync(wsPath)) {
      try {
        const res = parseSavedQueriesJson(fs.readFileSync(wsPath, 'utf-8'), 'workspace');
        wsQueries = res.queries;
        if (res.error) void vscode.window.showWarningMessage(`XVE Saved Queries: ${res.error}`);
      } catch {
        wsQueries = [];
      }
    }
    const userQueries = this.context.globalState.get<SavedXPathQuery[]>(USER_QUERIES_STATE_KEY, []);
    return { queries: [...wsQueries, ...userQueries.map((q) => ({ ...q, source: 'user' as const }))], wsPath };
  }

  private pushSavedQueries(): void {
    const { queries, wsPath } = this.loadAllSavedQueries();
    this.post({ type: 'savedQueries', queries, queriesFilePath: wsPath });
  }

  private async saveQuery(input: Omit<SavedXPathQuery, 'id'>): Promise<void> {
    if (input.source === 'workspace') {
      const wsPath = this.getWorkspaceQueriesPath();
      if (!wsPath) {
        void vscode.window.showWarningMessage('Open a workspace folder to save workspace queries.');
        return;
      }
      const existing = fs.existsSync(wsPath)
        ? parseSavedQueriesJson(fs.readFileSync(wsPath, 'utf-8'), 'workspace').queries
        : [];
      const next = upsertSavedQuery(existing, input);
      fs.mkdirSync(path.dirname(wsPath), { recursive: true });
      fs.writeFileSync(wsPath, serializeSavedQueriesJson(next), 'utf-8');
    } else {
      const existing = this.context.globalState.get<SavedXPathQuery[]>(USER_QUERIES_STATE_KEY, []);
      await this.context.globalState.update(USER_QUERIES_STATE_KEY, upsertSavedQuery(existing, input));
    }
    this.pushSavedQueries();
    void vscode.window.setStatusBarMessage(`XPath: Saved query "${input.name}"`, 2500);
  }

  private async deleteQuery(id: string, source: 'workspace' | 'user'): Promise<void> {
    if (source === 'workspace') {
      const wsPath = this.getWorkspaceQueriesPath();
      if (!wsPath || !fs.existsSync(wsPath)) return;
      const existing = parseSavedQueriesJson(fs.readFileSync(wsPath, 'utf-8'), 'workspace').queries;
      fs.writeFileSync(wsPath, serializeSavedQueriesJson(removeSavedQuery(existing, id)), 'utf-8');
    } else {
      const existing = this.context.globalState.get<SavedXPathQuery[]>(USER_QUERIES_STATE_KEY, []);
      await this.context.globalState.update(USER_QUERIES_STATE_KEY, removeSavedQuery(existing, id));
    }
    this.pushSavedQueries();
  }

  private getHistory(): string[] {
    return this.context.globalState.get<string[]>(HISTORY_STATE_KEY, []);
  }

  private async recordHistory(expr: string): Promise<void> {
    const clean = expr.trim();
    if (!clean) return;
    const next = [clean, ...this.getHistory().filter((item) => item !== clean)].slice(0, MAX_HISTORY);
    await this.context.globalState.update(HISTORY_STATE_KEY, next);
    this.post({ type: 'history', items: next });
  }

  private resolveTargetDocument(): { uri: vscode.Uri; isGrid: boolean } | undefined {
    const gridTarget = this.gridViewProvider.getActiveGridTarget();
    if (this.gridViewProvider.isGridViewTabActive() && gridTarget) {
      return { uri: gridTarget.document.uri, isGrid: true };
    }
    const ed = vscode.window.activeTextEditor;
    if (ed && ed.document.languageId === 'xml') return { uri: ed.document.uri, isGrid: false };
    if (gridTarget) return { uri: gridTarget.document.uri, isGrid: true };
    const visibleXml = vscode.window.visibleTextEditors.find((e) => e.document.languageId === 'xml');
    return visibleXml ? { uri: visibleXml.document.uri, isGrid: false } : undefined;
  }

  private async handleMessage(msg: XPathToHostMessage): Promise<void> {
    switch (msg.type) {
      case 'ready':
        this.post({ type: 'history', items: this.getHistory() });
        this.pushConfig();
        this.pushSavedQueries();
        this.syncActiveDocument();
        break;
      case 'evaluate':
        this.highlightEnabled = msg.highlight;
        this.lastExpression = msg.expression;
        if (msg.engine) this.engineMode = msg.engine;
        if (msg.scope) this.scopeMode = msg.scope;
        if (typeof msg.folderGlob === 'string') this.folderGlob = msg.folderGlob;
        await this.evaluateExpression(msg.expression, true);
        break;
      case 'setEngine':
        this.engineMode = msg.engine;
        break;
      case 'setScope':
        this.scopeMode = msg.scope;
        if (typeof msg.folderGlob === 'string') this.folderGlob = msg.folderGlob;
        if (msg.scope === 'folder' && !this.folderPath) {
          const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
          if (ws) this.folderPath = ws;
        }
        this.pushConfig();
        break;
      case 'pickFolder': {
        const picked = await vscode.window.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
          defaultUri: this.folderPath ? vscode.Uri.file(this.folderPath) : undefined,
          openLabel: 'Select Folder for XPath Query',
        });
        if (picked?.[0]) {
          this.folderPath = picked[0].fsPath;
          this.pushConfig();
        }
        break;
      }
      case 'cancelQuery':
        this.cancelledSeq = this.evalSeq;
        this.post({ type: 'progress', running: false, message: 'Cancelled' });
        break;
      case 'saveQuery':
        await this.saveQuery(msg.query);
        break;
      case 'deleteQuery':
        await this.deleteQuery(msg.id, msg.source);
        break;
      case 'toggleHighlight':
        this.highlightEnabled = msg.highlight;
        this.syncHighlights();
        break;
      case 'clearHighlights':
        this.lastExpression = '';
        this.clearAllHighlights();
        break;
      case 'jumpToMatch':
        await this.jumpToMatch(msg.line, msg.column, msg.nodeId, msg.filePath);
        break;
      case 'copyResults':
        await vscode.env.clipboard.writeText(msg.text);
        void vscode.window.setStatusBarMessage(
          `XPath: Copied ${msg.mode.toUpperCase()} results`,
          2500,
        );
        break;
      case 'exportResults': {
        const ext = msg.format === 'json' ? 'json' : 'csv';
        const saveUri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(path.join(this.folderPath || '', `xpath-results.${ext}`)),
          saveLabel: `Export XPath ${ext.toUpperCase()}`,
        });
        if (saveUri) await fs.promises.writeFile(saveUri.fsPath, msg.text, 'utf-8');
        break;
      }
      case 'disableFeature': void handleDisableXveFeature(msg.payload); break;
      case 'openSettings': void openXveSettings(msg.query); break;
    }
  }

  private async evaluateSingleContent(
    content: string,
    expression: string,
    mode: XPathEngineMode,
    maxResults: number,
  ): Promise<XPathEvalResponse> {
    if (mode === '3.1' || (mode === 'auto' && looksLikeXPath31(expression))) {
      return evaluateXPath31(content, expression, maxResults);
    }
    if (!this.engineClient.isReady()) {
      return evaluateXPath31(content, expression, maxResults);
    }
    const cppRes = (await this.engineClient.sendRequest(
      'document.evaluateXPath',
      { content, expression, max_results: maxResults },
      10000,
    )) as XPathEvalResponse;
    if (cppRes.success) return { ...cppRes, engineUsed: '1.0' };
    if (mode === 'auto') {
      const fxRes = evaluateXPath31(content, expression, maxResults);
      if (fxRes.success) return fxRes;
    }
    return { ...cppRes, engineUsed: '1.0' };
  }

  private async evaluateExpression(expression: string, saveToHistory: boolean): Promise<void> {
    const trimmed = expression.trim();
    if (!trimmed) {
      this.clearAllHighlights();
      return;
    }
    const seq = ++this.evalSeq;
    try {
      let res: XPathEvalResponse;
      if (this.scopeMode === 'file') {
        const target = this.resolveTargetDocument();
        if (!target) {
          this.post({
            type: 'evalResult',
            expression: trimmed,
            result: { success: false, resultType: '', scalarValue: '', matches: [], totalMatches: 0, truncated: false, error: 'No active XML document open.' },
          });
          return;
        }
        this.activeUri = target.uri;
        this.activeIsGrid = target.isGrid;
        const doc = await vscode.workspace.openTextDocument(target.uri);
        res = { ...(await this.evaluateSingleContent(doc.getText(), trimmed, this.engineMode, 500)), scopeUsed: 'file' };
      } else {
        const targets = this.collectScopeTargets();
        this.post({ type: 'progress', running: true, message: `Scanning ${targets.length} file(s)...` });
        res = await runMultiFileXPathQuery({
          targets,
          expression: trimmed,
          engine: this.engineMode,
          scope: this.scopeMode,
          evaluateSingle: (c, e, m, rem) => this.evaluateSingleContent(c, e, m, rem),
          isCancelled: () => this.cancelledSeq === seq || seq !== this.evalSeq,
          onProgress: (scanned, total, matched) => {
            this.post({ type: 'progress', running: true, message: `${scanned}/${total} scanned · ${matched} matched` });
          },
        });
        this.post({ type: 'progress', running: false, message: '' });
      }
      if (seq !== this.evalSeq) return;
      this.lastMatches = res.success && this.scopeMode === 'file' ? res.matches : [];
      this.post({ type: 'evalResult', expression: trimmed, result: res });
      this.syncHighlights();
      if (saveToHistory && res.success) await this.recordHistory(trimmed);
    } catch (err) {
      if (seq !== this.evalSeq) return;
      this.post({ type: 'progress', running: false, message: '' });
      this.lastMatches = [];
      this.syncHighlights();
      this.post({
        type: 'evalResult',
        expression: trimmed,
        result: { success: false, resultType: '', scalarValue: '', matches: [], totalMatches: 0, truncated: false, error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  private collectScopeTargets(): FolderQueryTarget[] {
    if (this.scopeMode === 'open') {
      return vscode.workspace.textDocuments
        .filter((d) => d.languageId === 'xml' && d.uri.scheme === 'file')
        .map((d) => ({
          filePath: d.uri.fsPath,
          relativePath: path.basename(d.uri.fsPath),
          content: d.getText(),
        }));
    }
    const maxFiles = vscode.workspace
      .getConfiguration('xmlVisualEditor', null)
      .get<number>('xpath.maxFolderFiles', 2000);
    const root = this.folderPath || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
    if (!root) return [];
    const files = collectXmlFilesForQuery(root, this.folderGlob, maxFiles);
    return files.map((filePath) => ({
      filePath,
      relativePath: path.relative(root, filePath).replace(/\\/g, '/'),
      content: fs.readFileSync(filePath, 'utf-8'),
    }));
  }

  private syncHighlights(): void {
    const uriStr = this.activeUri?.toString();
    if (!uriStr || !this.highlightEnabled || this.scopeMode !== 'file' || this.lastMatches.length === 0) {
      this.highlightService.clearAll();
      this.gridViewProvider.clearAllXPathHighlights();
      return;
    }
    this.highlightService.applyMatches(uriStr, this.lastMatches);
    const nodeIds = Array.from(new Set(this.lastMatches.map((m) => m.nodeId).filter((id) => id.length > 0)));
    this.gridViewProvider.setXPathHighlights(uriStr, nodeIds);
  }

  private async jumpToMatch(line: number, column: number, nodeId: string, filePath?: string): Promise<void> {
    const targetUri = filePath ? vscode.Uri.file(filePath) : this.activeUri;
    if (!targetUri) return;
    if (!filePath && this.activeIsGrid && nodeId) {
      const ok = this.gridViewProvider.focusNodeInOpenPanel(targetUri.toString(), nodeId);
      if (ok) return;
    }
    await this.highlightService.jumpToTextMatch(targetUri, line, column);
  }
}
