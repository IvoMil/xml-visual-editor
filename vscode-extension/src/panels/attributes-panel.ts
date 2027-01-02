import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { CursorContext } from '../services/cursor-tracking-service';
import { getPanelFontCss, getXmlTokenColors } from '../shared/panel-utils';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import {
  AttributesToHostMessage,
  HelperAttributeRow,
  HostToAttributesMessage,
} from '../shared-protocol/helper-panels-protocol';
import { handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';

interface AttributesPanelData {
  element_name: string;
  attributes: HelperAttributeRow[];
  min_occurs?: number;
}

export class AttributesPanelProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private lastContext: CursorContext | undefined;
  private lastMessage: HostToAttributesMessage | undefined;
  private readOnlyMode = false;
  private updateGeneration = 0;

  constructor(
    private readonly engineClient: EngineClient,
    private readonly onAttributeEditCallback: (
      name: string,
      value: string,
      remove: boolean,
    ) => Promise<void>,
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
      const extraHeadStyle =
        `:root{--xve-tag-color:${colors.tagColor};--xve-attr-color:${colors.attrColor};` +
        `--xve-attr-value-color:${colors.attrValueColor};}\n${getPanelFontCss()}`;
      webviewView.webview.html = buildBundledWebviewHtml({
        extensionUri: this.extensionUri,
        webview: webviewView.webview,
        scriptFile: 'attributes-panel.js',
        styleFile: 'attributes-panel.css',
        rootId: 'attributes-panel-root',
        allowInlineStyles: true,
        extraHeadStyle,
      });
    }

    webviewView.webview.onDidReceiveMessage(
      async (message: AttributesToHostMessage) => {
        if (message.type === 'disableFeature') {
          void handleDisableXveFeature(message.payload);
          return;
        }
        if (message.type === 'openSettings') {
          void openXveSettings(message.query);
          return;
        }
        if (message.type === 'ready') {
          this.sendColors();
          if (this.lastMessage) {
            void webviewView.webview.postMessage(this.lastMessage);
          } else if (this.lastContext) {
            void this.update(this.lastContext);
          }
          return;
        }
        if (this.readOnlyMode || !message.name) return;
        try {
          switch (message.type) {
            case 'updateAttribute':
              await this.onAttributeEditCallback(message.name, message.value ?? '', false);
              break;
            case 'removeAttribute':
              await this.onAttributeEditCallback(message.name, '', true);
              break;
          }
        } catch (err) {
          console.error('[XVE AttributesPanel] Attribute edit failed:', err);
        }
      },
    );

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible && this.lastContext) {
        void this.update(this.lastContext);
      }
    });

    if (this.lastContext) {
      void this.update(this.lastContext);
    }
  }

  /** Render precomputed read-only attributes (used for XSD 1.0 construct metadata inspection). */
  showReadOnlyAttributes(elementName: string, attributes: HelperAttributeRow[]): void {
    ++this.updateGeneration;
    this.readOnlyMode = true;
    this.post({
      type: 'updateAttributes',
      elementName,
      attributes,
      minOccurs: 1,
      readOnly: true,
      cursorContext: null,
      currentAttribute: null,
    });
  }

  async showElementAttributes(
    elementName: string,
    schemaId: string,
    elementPath: string[],
    readOnly = false,
  ): Promise<void> {
    const generation = ++this.updateGeneration;
    this.readOnlyMode = readOnly;
    if (!this.view || !this.engineClient.isReady()) return;

    this.post({ type: 'loading', message: 'Loading attributes...' });

    try {
      const result = (await this.engineClient.sendRequest(
        'helper.getAttributesPanelData',
        {
          schema_id: schemaId,
          element_name: elementName,
          element_path: elementPath,
          ...(readOnly ? {} : { doc_id: this.lastContext?.documentUri }),
        },
        30000,
      )) as AttributesPanelData;

      if (generation !== this.updateGeneration) return;

      this.post({
        type: 'updateAttributes',
        elementName: result?.element_name ?? elementName,
        attributes: result?.attributes ?? [],
        minOccurs: result?.min_occurs ?? 1,
        readOnly,
        cursorContext: null,
        currentAttribute: null,
      });
    } catch (err) {
      if (generation !== this.updateGeneration) return;
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      this.post({
        type: isTimeout ? 'info' : 'error',
        message: isTimeout
          ? 'Loading attributes — schema may still be processing. Try again shortly.'
          : message,
      });
    }
  }

  async update(context: CursorContext): Promise<void> {
    const generation = ++this.updateGeneration;
    this.lastContext = context;
    this.readOnlyMode = false;

    if (!this.view) return;
    if (!context.schemaId || !context.elementName || !this.engineClient.isReady()) {
      this.post({ type: 'clear' });
      return;
    }

    this.post({ type: 'loading', message: 'Loading attributes...' });

    try {
      const result = (await this.engineClient.sendRequest(
        'helper.getAttributesPanelData',
        {
          schema_id: context.schemaId,
          element_name: context.elementName,
          element_path: context.elementPath,
          doc_id: context.documentUri,
        },
        30000,
      )) as AttributesPanelData;

      if (generation !== this.updateGeneration) return;

      this.post({
        type: 'updateAttributes',
        elementName: result?.element_name ?? context.elementName,
        attributes: result?.attributes ?? [],
        minOccurs: result?.min_occurs ?? 1,
        cursorContext: context.cursorContext ?? null,
        currentAttribute: context.currentAttribute ?? null,
      });
    } catch (err) {
      if (generation !== this.updateGeneration) return;
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      this.post({
        type: isTimeout ? 'info' : 'error',
        message: isTimeout
          ? 'Loading attributes — schema may still be processing. Try again shortly.'
          : message,
      });
    }
  }

  sendMessage(message: Record<string, unknown>): void {
    if (this.view) void this.view.webview.postMessage(message);
  }

  sendColors(): void {
    if (!this.view) return;
    const colors = getXmlTokenColors();
    void this.view.webview.postMessage({
      type: 'updateColors',
      tagColor: colors.tagColor,
      attrColor: colors.attrColor,
      attrValueColor: colors.attrValueColor,
    });
  }

  private post(msg: HostToAttributesMessage): void {
    this.lastMessage = msg;
    if (this.view) void this.view.webview.postMessage(msg);
  }
}
