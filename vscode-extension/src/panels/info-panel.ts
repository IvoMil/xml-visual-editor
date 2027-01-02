import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { CursorContext } from '../services/cursor-tracking-service';
import { getPanelFontCss, getXmlTokenColors } from '../shared/panel-utils';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import { HostToInfoMessage, InfoNodeDetails, InfoToHostMessage } from '../shared-protocol/helper-panels-protocol';
import { handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';

export class InfoPanelProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private lastContext: CursorContext | undefined;
  private lastMessage: HostToInfoMessage | undefined;
  private previewMode = false;
  private updateGeneration = 0;

  constructor(
    private readonly engineClient: EngineClient,
    private readonly extensionUri?: vscode.Uri,
  ) {}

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
      const colors = getXmlTokenColors();
      const extraHeadStyle = `:root{--xve-tag-color:${colors.tagColor};--xve-attr-color:${colors.attrColor};}\n${getPanelFontCss()}`;
      webviewView.webview.html = buildBundledWebviewHtml({
        extensionUri: this.extensionUri,
        webview: webviewView.webview,
        scriptFile: 'info-panel.js',
        styleFile: 'info-panel.css',
        rootId: 'info-panel-root',
        allowInlineStyles: true,
        extraHeadStyle,
      });
    }

    webviewView.webview.onDidReceiveMessage((msg: InfoToHostMessage) => {
      if (msg?.type === 'disableFeature') {
        void handleDisableXveFeature(msg.payload);
        return;
      }
      if (msg?.type === 'openSettings') {
        void openXveSettings(msg.query);
        return;
      }
      if (msg?.type === 'ready') {
        this.sendColors();
        if (this.lastMessage) {
          void webviewView.webview.postMessage(this.lastMessage);
        } else if (this.lastContext) {
          void this.update(this.lastContext);
        }
      }
    });

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible && this.lastContext) {
        void this.update(this.lastContext);
      }
    });

    if (this.lastContext) {
      void this.update(this.lastContext);
    }
  }

  async update(context: CursorContext): Promise<void> {
    ++this.updateGeneration;
    this.lastContext = context;
    this.previewMode = false;

    if (!this.view) return;
    if (!context.schemaId) {
      this.post({ type: 'noSchema' });
      return;
    }
    if (!context.elementName) {
      this.post({ type: 'clear' });
      return;
    }

    await this.fetchAndDisplay(
      context.elementName,
      context.schemaId,
      context.elementPath,
      context.documentUri,
    );
  }

  async showElementInfo(elementName: string, schemaId: string): Promise<void> {
    ++this.updateGeneration;
    this.previewMode = true;
    const elementPath = this.lastContext
      ? [...this.lastContext.elementPath, elementName]
      : [elementName];
    await this.fetchAndDisplay(elementName, schemaId, elementPath, this.lastContext?.documentUri);
  }

  /** Render precomputed read-only details (used for XSD 1.0 construct metadata inspection). */
  showReadOnlyDetails(details: Record<string, unknown>): void {
    ++this.updateGeneration;
    this.previewMode = false;
    this.post({
      type: 'updateInfo',
      details: details as unknown as InfoNodeDetails,
      isPreview: false,
    });
  }

  /** Display pure XSD schema details for an element selected in the Schema Viewer. */
  async showSchemaElement(
    elementName: string,
    schemaId: string,
    elementPath: string[],
  ): Promise<void> {
    ++this.updateGeneration;
    this.previewMode = false;
    await this.fetchAndDisplay(elementName, schemaId, elementPath, undefined);
  }

  private async fetchAndDisplay(
    elementName: string,
    schemaId: string,
    elementPath: string[],
    docId?: string,
  ): Promise<void> {
    if (!this.view || !this.engineClient.isReady()) return;

    const generation = this.updateGeneration;
    this.post({ type: 'loading', message: 'Loading element details...' });

    try {
      const result = (await this.engineClient.sendRequest(
        'helper.getNodeDetails',
        {
          schema_id: schemaId,
          element_name: elementName,
          element_path: elementPath,
          ...(docId ? { doc_id: docId } : {}),
        },
        30000,
      )) as InfoNodeDetails;

      if (generation !== this.updateGeneration) return;
      if (!result) {
        this.post({ type: 'error', message: 'No details returned for this element' });
        return;
      }

      this.post({ type: 'updateInfo', details: result, isPreview: this.previewMode });
    } catch (err) {
      if (generation !== this.updateGeneration) return;
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      this.post({
        type: isTimeout ? 'info' : 'error',
        message: isTimeout
          ? 'Loading element details — schema may still be processing. Try again shortly.'
          : message,
      });
    }
  }

  sendColors(): void {
    if (!this.view) return;
    const colors = getXmlTokenColors();
    void this.view.webview.postMessage({
      type: 'updateColors',
      tagColor: colors.tagColor,
      attrColor: colors.attrColor,
    });
  }

  private post(msg: HostToInfoMessage): void {
    this.lastMessage = msg;
    if (this.view) void this.view.webview.postMessage(msg);
  }
}
