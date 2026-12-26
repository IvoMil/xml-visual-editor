import * as vscode from 'vscode';
import * as path from 'path';
import {
  HostToXmlActionsMessage,
  XmlActionButton,
  XmlActionsState,
} from '../shared-protocol/helper-panels-protocol';
import { buildBundledWebviewHtml } from '../shared/webview-html';

const ALLOWED_ACTION_COMMANDS = new Set<string>([
  'xmlVisualEditor.checkWellFormedness',
  'xmlVisualEditor.validateDocument',
  'xmlVisualEditor.loadSchema',
  'xmlVisualEditor.openSchemaViewer',
  'xmlVisualEditor.toggleGridView',
  'xmlVisualEditor.toggleInsertRequired',
  'xmlVisualEditor.toggleInsertRequiredActive',
  'xmlVisualEditor.prettyPrint',
  'xmlVisualEditor.linearize',
  'xmlVisualEditor.stripWhitespace',
  'xmlVisualEditor.toggleAutoClose',
  'xmlVisualEditor.toggleAutoCloseActive',
  'xmlVisualEditor.copyXmlPath',
  'xmlVisualEditor.copyXmlPathWithPredicates',
  'xmlVisualEditor.openSettings',
]);

export class XmlActionsProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private activeFileName = '';
  private schemaName = '';
  private schemaPath = '';
  private validationIssueCount = -1;
  private insertRequiredActive = true;
  private autoCloseActive = true;

  constructor(private readonly extensionUri?: vscode.Uri) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;
    const roots = this.extensionUri
      ? [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webviews')]
      : [];
    webviewView.webview.options = { enableScripts: true, localResourceRoots: roots };
    if (this.extensionUri) {
      webviewView.webview.html = buildBundledWebviewHtml({
        extensionUri: this.extensionUri,
        webview: webviewView.webview,
        scriptFile: 'xml-actions-panel.js',
        styleFile: 'xml-actions-panel.css',
        rootId: 'xml-actions-root',
        allowInlineStyles: true,
      });
    }

    webviewView.webview.onDidReceiveMessage((message: { type?: unknown; command?: unknown }) => {
      if (message?.type === 'ready') {
        this.pushState();
        return;
      }
      if (typeof message?.command === 'string' && ALLOWED_ACTION_COMMANDS.has(message.command)) {
        void vscode.commands.executeCommand(message.command);
      }
    });

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) this.pushState();
    });

    this.pushState();
  }

  setActiveFile(filePath: string): void {
    this.activeFileName = filePath ? path.basename(filePath) : '';
    this.schemaName = '';
    this.schemaPath = '';
    this.validationIssueCount = -1;
    this.pushState();
  }

  setSchema(name: string, schemaPath?: string): void {
    this.schemaName = name;
    this.schemaPath = schemaPath ?? '';
    this.pushState();
  }

  setValidationStatus(issueCount: number): void {
    this.validationIssueCount = issueCount;
    this.pushState();
  }

  setInsertRequiredActive(active: boolean): void {
    this.insertRequiredActive = active;
    this.pushState();
  }

  setAutoCloseActive(active: boolean): void {
    this.autoCloseActive = active;
    this.pushState();
  }

  private pushState(): void {
    if (!this.view) return;
    const msg: HostToXmlActionsMessage = { type: 'updateState', state: this.buildState() };
    void this.view.webview.postMessage(msg);
  }

  private buildState(): XmlActionsState {
    const irCmd = this.insertRequiredActive
      ? 'xmlVisualEditor.toggleInsertRequiredActive'
      : 'xmlVisualEditor.toggleInsertRequired';
    const acCmd = this.autoCloseActive
      ? 'xmlVisualEditor.toggleAutoCloseActive'
      : 'xmlVisualEditor.toggleAutoClose';
    const btns: XmlActionButton[] = [
      { command: 'xmlVisualEditor.checkWellFormedness', icon: '\u2713', title: 'Check Well-Formedness' },
      { command: 'xmlVisualEditor.validateDocument', icon: '\u2611', title: 'Validate with Schema' },
      { command: 'xmlVisualEditor.loadSchema', icon: '\u2295', title: 'Load Schema' },
      { command: 'xmlVisualEditor.openSchemaViewer', icon: '\u25C8', title: 'Open XSD Schema Viewer' },
      { command: 'xmlVisualEditor.toggleGridView', icon: '\u229E', title: 'Switch to Grid View' },
      {
        command: irCmd,
        icon: this.insertRequiredActive ? '\u2605' : '\u2606',
        title: 'Toggle Insert Required',
        active: this.insertRequiredActive,
      },
      { command: 'xmlVisualEditor.prettyPrint', icon: '\u2261', title: 'Pretty Print' },
      { command: 'xmlVisualEditor.linearize', icon: '\u2015', title: 'Linearize' },
      { command: 'xmlVisualEditor.stripWhitespace', icon: '\u2422', title: 'Strip Whitespace' },
      {
        command: acCmd,
        icon: this.autoCloseActive ? '\u27E8/\u27E9' : '\u27E8\u27E9',
        title: 'Toggle Auto-Close Tags',
        active: this.autoCloseActive,
      },
      { command: 'xmlVisualEditor.copyXmlPath', icon: '/', title: 'Copy XML Path' },
      {
        command: 'xmlVisualEditor.copyXmlPathWithPredicates',
        icon: '/[]',
        title: 'Copy XML Path with Predicates',
      },
      { command: 'xmlVisualEditor.openSettings', icon: '\u2699', title: 'Settings' },
    ];

    return {
      activeFileName: this.activeFileName,
      schemaName: this.schemaName,
      schemaPath: this.schemaPath,
      validationIssueCount: this.validationIssueCount,
      groups: [
        btns.slice(0, 3),
        btns.slice(3, 5),
        [btns[5]],
        btns.slice(6, 9),
        [btns[9]],
        btns.slice(10, 12),
        [btns[12]],
      ],
    };
  }
}
