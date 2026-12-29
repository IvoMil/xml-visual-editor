import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import {
  HostToXPathMessage,
  XPathEvalResponse,
  XPathMatchItem,
  XPathToHostMessage,
} from '../shared-protocol/xpath-protocol';
import { XPathHighlightService } from './xpath-highlight-service';

const HISTORY_STATE_KEY = 'xmlVisualEditor.xpathHistory';
const MAX_HISTORY = 15;

/**
 * Extension Host provider for the Interactive XPath Evaluator bottom panel.
 * Evaluates XPath 1.0 queries through the C++ `document.evaluateXPath` RPC,
 * syncs live highlights to both Text View and Grid View, and supports click-to-jump.
 */
export class XPathPanelProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  public static readonly viewType = 'xmlvisualeditor.xpathPanel';

  private view: vscode.WebviewView | undefined;
  private lastExpression = '';
  private highlightEnabled = true;
  private lastMatches: XPathMatchItem[] = [];
  private activeUri: vscode.Uri | undefined;
  private activeIsGrid = false;
  private evalSeq = 0;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private readonly highlightService: XPathHighlightService,
    private readonly gridViewProvider: GridViewPanel,
  ) {}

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
      }
    });
  }

  /** Called when active XML Text Editor or Grid View tab changes. */
  syncActiveDocument(): void {
    const resolved = this.resolveTargetDocument();
    if (resolved) {
      const prevUri = this.activeUri?.toString();
      const nextUri = resolved.uri.toString();
      const uriChanged = prevUri !== nextUri;
      const viewChanged = this.activeIsGrid !== resolved.isGrid;
      this.activeUri = resolved.uri;
      this.activeIsGrid = resolved.isGrid;
      this.post({
        type: 'activeDocument',
        fileName: path.basename(resolved.uri.fsPath || resolved.uri.path) || 'Untitled.xml',
        uri: nextUri,
        isGrid: resolved.isGrid,
        hasDocument: true,
      });
      if (uriChanged && this.lastExpression.trim()) {
        void this.evaluateExpression(this.lastExpression, false);
      } else if (viewChanged && this.lastMatches.length > 0) {
        this.syncHighlights();
      }
    } else {
      this.activeUri = undefined;
      this.activeIsGrid = false;
      this.post({
        type: 'activeDocument',
        fileName: '',
        uri: '',
        isGrid: false,
        hasDocument: false,
      });
    }
  }

  /** Re-run the active XPath expression when the open XML document changes. */
  onDocumentChanged(uri: vscode.Uri): void {
    if (!this.view?.visible || !this.lastExpression.trim()) return;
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
    if (this.view) {
      void this.view.webview.postMessage(msg);
    }
  }

  private getHistory(): string[] {
    return this.context.globalState.get<string[]>(HISTORY_STATE_KEY, []);
  }

  private async recordHistory(expr: string): Promise<void> {
    const clean = expr.trim();
    if (!clean) return;
    const prev = this.getHistory().filter((item) => item !== clean);
    const next = [clean, ...prev].slice(0, MAX_HISTORY);
    await this.context.globalState.update(HISTORY_STATE_KEY, next);
    this.post({ type: 'history', items: next });
  }

  private resolveTargetDocument(): { uri: vscode.Uri; isGrid: boolean } | undefined {
    const gridTarget = this.gridViewProvider.getActiveGridTarget();
    if (this.gridViewProvider.isGridViewTabActive() && gridTarget) {
      return { uri: gridTarget.document.uri, isGrid: true };
    }
    const ed = vscode.window.activeTextEditor;
    if (ed && ed.document.languageId === 'xml') {
      return { uri: ed.document.uri, isGrid: false };
    }
    if (gridTarget) {
      return { uri: gridTarget.document.uri, isGrid: true };
    }
    const visibleXml = vscode.window.visibleTextEditors.find(
      (e) => e.document.languageId === 'xml',
    );
    if (visibleXml) {
      return { uri: visibleXml.document.uri, isGrid: false };
    }
    return undefined;
  }

  private async handleMessage(msg: XPathToHostMessage): Promise<void> {
    switch (msg.type) {
      case 'ready':
        this.post({ type: 'history', items: this.getHistory() });
        this.syncActiveDocument();
        break;
      case 'evaluate':
        this.highlightEnabled = msg.highlight;
        this.lastExpression = msg.expression;
        await this.evaluateExpression(msg.expression, true);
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
        await this.jumpToMatch(msg.line, msg.column, msg.nodeId);
        break;
      case 'copyResults':
        await vscode.env.clipboard.writeText(msg.text);
        void vscode.window.setStatusBarMessage(
          `XPath: Copied ${msg.mode === 'xml' ? 'XML matches' : 'CSV results'}`,
          2500,
        );
        break;
    }
  }

  private async evaluateExpression(expression: string, saveToHistory: boolean): Promise<void> {
    const trimmed = expression.trim();
    if (!trimmed) {
      this.clearAllHighlights();
      return;
    }
    const target = this.resolveTargetDocument();
    if (!target) {
      this.post({
        type: 'evalResult',
        expression: trimmed,
        result: {
          success: false,
          resultType: '',
          scalarValue: '',
          matches: [],
          totalMatches: 0,
          truncated: false,
          error: 'No active XML document open.',
        },
      });
      return;
    }
    this.activeUri = target.uri;
    this.activeIsGrid = target.isGrid;

    if (!this.engineClient.isReady()) {
      this.post({
        type: 'evalResult',
        expression: trimmed,
        result: {
          success: false,
          resultType: '',
          scalarValue: '',
          matches: [],
          totalMatches: 0,
          truncated: false,
          error: 'XML engine is starting up. Try again in a moment.',
        },
      });
      return;
    }

    const seq = ++this.evalSeq;
    try {
      const doc = await vscode.workspace.openTextDocument(target.uri);
      const res = (await this.engineClient.sendRequest(
        'document.evaluateXPath',
        {
          content: doc.getText(),
          expression: trimmed,
          max_results: 500,
        },
        10000,
      )) as XPathEvalResponse;
      if (seq !== this.evalSeq) return;
      this.lastMatches = res.success ? res.matches : [];
      this.post({ type: 'evalResult', expression: trimmed, result: res });
      this.syncHighlights();
      if (saveToHistory && res.success) {
        await this.recordHistory(trimmed);
      }
    } catch (err) {
      if (seq !== this.evalSeq) return;
      this.lastMatches = [];
      this.syncHighlights();
      this.post({
        type: 'evalResult',
        expression: trimmed,
        result: {
          success: false,
          resultType: '',
          scalarValue: '',
          matches: [],
          totalMatches: 0,
          truncated: false,
          error: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  private syncHighlights(): void {
    const uriStr = this.activeUri?.toString();
    if (!uriStr || !this.highlightEnabled || this.lastMatches.length === 0) {
      this.highlightService.clearAll();
      this.gridViewProvider.clearAllXPathHighlights();
      return;
    }
    this.highlightService.applyMatches(uriStr, this.lastMatches);
    const nodeIds = Array.from(
      new Set(this.lastMatches.map((m) => m.nodeId).filter((id) => id.length > 0)),
    );
    this.gridViewProvider.setXPathHighlights(uriStr, nodeIds);
  }

  private async jumpToMatch(line: number, column: number, nodeId: string): Promise<void> {
    if (!this.activeUri) return;
    if (this.activeIsGrid && nodeId) {
      const ok = this.gridViewProvider.focusNodeInOpenPanel(this.activeUri.toString(), nodeId);
      if (ok) return;
    }
    await this.highlightService.jumpToTextMatch(this.activeUri, line, column);
  }
}
