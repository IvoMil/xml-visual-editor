import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { CursorContext } from '../services/cursor-tracking-service';
import { getPanelFontCss, getXmlTokenColors } from '../shared/panel-utils';
import { getAttributesPanelHtml } from './attributes-panel-html';

interface AttributesPanelData {
  element_name: string;
  attributes: AttributeInstanceInfo[];
  min_occurs?: number;
}

interface AttributeInstanceInfo {
  name: string;
  type_name: string;
  use: string;
  is_set: boolean;
  current_value: string;
  default_value: string;
  fixed_value: string;
  enum_values: string[];
  documentation: string;
}

export class AttributesPanelProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private lastContext: CursorContext | undefined;
  private readOnlyMode = false;
  private updateGeneration = 0;

  constructor(
    private readonly engineClient: EngineClient,
    private readonly onAttributeEditCallback: (
      name: string,
      value: string,
      remove: boolean,
    ) => Promise<void>,
  ) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;

    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.getWebviewHtml();

    webviewView.webview.onDidReceiveMessage(
      async (message: { type: string; name: string; value: string }) => {
        if (this.readOnlyMode) return;
        switch (message.type) {
          case 'updateAttribute':
            await this.onAttributeEditCallback(message.name, message.value, false);
            break;
          case 'removeAttribute':
            await this.onAttributeEditCallback(message.name, '', true);
            break;
        }
      },
    );

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible && this.lastContext) {
        void this.update(this.lastContext);
      }
    });

    // If a cursor context was received before the view was ready, update now
    if (this.lastContext) {
      void this.update(this.lastContext);
    }
  }

  /** Render precomputed read-only attributes (used for XSD 1.0 construct metadata inspection). */
  showReadOnlyAttributes(elementName: string, attributes: AttributeInstanceInfo[]): void {
    ++this.updateGeneration;
    this.readOnlyMode = true;
    if (this.view) {
      void this.view.webview.postMessage({
        type: 'updateAttributes',
        elementName,
        attributes,
        minOccurs: 1,
        readOnly: true,
        cursorContext: null,
        currentAttribute: null,
      });
    }
  }

  async showElementAttributes(
    elementName: string,
    schemaId: string,
    elementPath: string[],
    readOnly = false,
  ): Promise<void> {
    this.readOnlyMode = readOnly;
    if (!this.view || !this.engineClient.isReady()) {
      return;
    }

    void this.view.webview.postMessage({
      type: 'loading',
      message: 'Loading attributes...',
    });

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

      void this.view.webview.postMessage({
        type: 'updateAttributes',
        elementName: result?.element_name ?? elementName,
        attributes: result?.attributes ?? [],
        minOccurs: result?.min_occurs ?? 1,
        readOnly,
        cursorContext: null,
        currentAttribute: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      void this.view.webview.postMessage({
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

    if (!this.view) {
      return;
    }

    if (!context.schemaId) {
      void this.view.webview.postMessage({ type: 'clear' });
      return;
    }

    if (!context.elementName) {
      void this.view.webview.postMessage({ type: 'clear' });
      return;
    }

    if (!this.engineClient.isReady()) {
      void this.view.webview.postMessage({ type: 'clear' });
      return;
    }

    void this.view.webview.postMessage({
      type: 'loading',
      message: 'Loading attributes...',
    });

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

      if (generation !== this.updateGeneration) return; // superseded by newer update

      void this.view.webview.postMessage({
        type: 'updateAttributes',
        elementName: result?.element_name ?? context.elementName,
        attributes: result?.attributes ?? [],
        minOccurs: result?.min_occurs ?? 1,
        cursorContext: context.cursorContext ?? null,
        currentAttribute: context.currentAttribute ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      void this.view.webview.postMessage({
        type: isTimeout ? 'info' : 'error',
        message: isTimeout
          ? 'Loading attributes — schema may still be processing. Try again shortly.'
          : message,
      });
    }
  }

  sendMessage(message: Record<string, unknown>): void {
    if (this.view) {
      void this.view.webview.postMessage(message);
    }
  }

  sendColors(): void {
    if (this.view) {
      const colors = getXmlTokenColors();
      void this.view.webview.postMessage({
        type: 'updateColors',
        tagColor: colors.tagColor,
        attrColor: colors.attrColor,
        attrValueColor: colors.attrValueColor,
      });
    }
  }

  private getWebviewHtml(): string {
    return getAttributesPanelHtml(getXmlTokenColors(), getPanelFontCss());
  }
}
