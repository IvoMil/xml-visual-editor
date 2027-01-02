import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { CursorContext } from '../services/cursor-tracking-service';
import { ContentModelNode } from '../shared/schema-table-renderer';
import { getPanelFontCss, getXmlTokenColors } from '../shared/panel-utils';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import {
  ElementsPanelStatus, ElementsToHostMessage, HostToElementsMessage,
} from '../shared-protocol/helper-panels-protocol';
import { handleDisableXveFeature, openXveSettings } from '../services/toolbar-settings-handler';

const ALLOWED_STATUS_COMMANDS = new Set<string>([
  'xmlVisualEditor.validateDocument',
  'xmlVisualEditor.validationStatusInvalid',
  'xmlVisualEditor.openSchemaViewer',
  'xmlVisualEditor.openXsdDiagramView',
  'xmlVisualEditor.loadSchema',
  'xmlVisualEditor.openSettings',
  'workbench.actions.view.problems',
]);
import {
  markCursorPosition,
  computeFocusedChild,
  extractSimpleTextContent,
} from './elements-cursor-utils';

export {
  markCursorPosition,
  computeFocusedChild,
  nodeContainsElement,
  markSubtreeBeforeCursor,
  markCursorPositionInBranch,
  extractSimpleTextContent,
} from './elements-cursor-utils';

interface ElementsPanelData {
  anchor_element: string | null;
  anchor_path: string[];
  content_model: ContentModelNode[];
  content_complete: boolean;
  missing_required: string[];
  focused_child?: string | null;
}

export class ElementsPanelProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private lastContext: CursorContext | undefined;
  private lastMessage: HostToElementsMessage | undefined;
  private lastStatus: ElementsPanelStatus | undefined;
  private readOnlyMode = false;
  private schemaModeSchemaId: string | undefined;
  private updateGeneration = 0;

  private readonly _onElementSelected = new vscode.EventEmitter<{ name: string; schemaId: string }>();
  readonly onElementSelected = this._onElementSelected.event;
  private readonly _onInsertElement = new vscode.EventEmitter<{ name: string; compositorInsert: boolean }>();
  readonly onInsertElement = this._onInsertElement.event;
  private readonly _onFocusedChildChanged = new vscode.EventEmitter<{ name: string; schemaId: string; parentPath: string[] } | null>();
  readonly onFocusedChildChanged = this._onFocusedChildChanged.event;
  private readonly _onRequestRefresh = new vscode.EventEmitter<void>();
  readonly onRequestRefresh = this._onRequestRefresh.event;
  private readonly _onSelectEnumValue = new vscode.EventEmitter<string>();
  readonly onSelectEnumValue = this._onSelectEnumValue.event;

  constructor(
    private readonly engineClient: EngineClient,
    private readonly extensionUri?: vscode.Uri,
  ) {}

  setInsertMode(_active: boolean): void {
    // Toggle text is shown via view/title menu commands in package.json
  }

  setStatus(status: ElementsPanelStatus): void {
    this.lastStatus = status;
    if (this.view) {
      void this.view.webview.postMessage({ type: 'updateStatus', status });
    }
  }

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
        scriptFile: 'elements-panel.js',
        styleFile: 'elements-panel.css',
        rootId: 'elements-panel-root',
        allowInlineStyles: true,
        extraHeadStyle,
      });
    }

    webviewView.webview.onDidReceiveMessage(
      (message: ElementsToHostMessage) => {
        switch (message.type) {
          case 'disableFeature':
            void handleDisableXveFeature(message.payload);
            break;
          case 'openSettings':
            void openXveSettings(message.query);
            break;
          case 'ready':
            this.sendColors();
            if (this.lastStatus) {
              void webviewView.webview.postMessage({
                type: 'updateStatus',
                status: this.lastStatus,
              });
            }
            if (this.lastMessage) {
              void webviewView.webview.postMessage(this.lastMessage);
            } else if (this.lastContext) {
              void this.update(this.lastContext);
            }
            break;
          case 'runCommand':
            if (message.command && ALLOWED_STATUS_COMMANDS.has(message.command)) {
              void vscode.commands.executeCommand(message.command);
            }
            break;
          case 'selectNode': {
            const activeSchemaId = this.readOnlyMode
              ? this.schemaModeSchemaId
              : this.lastContext?.schemaId;
            if (message.name && message.nodeType === 'element' && activeSchemaId) {
              this._onElementSelected.fire({ name: message.name, schemaId: activeSchemaId });
            }
            break;
          }
          case 'insertElement':
            if (!this.readOnlyMode && message.name) {
              this._onInsertElement.fire({
                name: message.name,
                compositorInsert: Boolean(message.compositorInsert),
              });
            }
            break;
          case 'selectEnumValue':
            if (!this.readOnlyMode && message.value !== undefined) {
              const isCustomTab =
                vscode.window.tabGroups.activeTabGroup?.activeTab?.input instanceof vscode.TabInputCustom;
              if (!isCustomTab && vscode.window.activeTextEditor?.document.languageId === 'xml') {
                void this.applyEnumValueEdit(message.value);
              } else {
                this._onSelectEnumValue.fire(message.value);
              }
            }
            break;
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

  /** Render structured read-only W3C XSD 1.0 construct children. */
  showReadOnlyXsdMeta(tag: string, allowedChildren: string[]): void {
    ++this.updateGeneration;
    this.readOnlyMode = true;
    this.post({ type: 'updateXsdMeta', tag, allowedChildren });
  }

  /** Show read-only schema structure & enumerations for an element selected in Schema Viewer. */
  async showSchemaElement(
    elementName: string,
    schemaId: string,
    elementPath: string[],
  ): Promise<void> {
    const generation = ++this.updateGeneration;
    this.readOnlyMode = true;
    this.schemaModeSchemaId = schemaId;

    if (!this.view || !this.engineClient.isReady()) return;

    this.post({ type: 'status', kind: 'loading', message: 'Loading schema structure...' });

    try {
      const result = (await this.engineClient.sendRequest(
        'helper.getElementsPanelData',
        { schema_id: schemaId, element_name: elementName, element_path: elementPath },
        30000,
      )) as ElementsPanelData;

      if (generation !== this.updateGeneration) return;

      if (!result?.content_model || result.content_model.length === 0) {
        const fakeCtx: CursorContext = {
          elementName,
          elementPath,
          cursorContext: 'E',
          currentAttribute: null,
          schemaId,
          documentUri: '',
          documentText: '',
          cursorOffset: 0,
          precedingSiblingName: null,
        };
        const enumData = await this.fetchEnumValues(fakeCtx);
        if (generation !== this.updateGeneration) return;
        if (enumData) {
          this.post({
            type: 'updateEnums',
            elementName,
            values: enumData.values,
            currentValue: enumData.currentValue,
            readOnly: true,
          });
          return;
        }
        this.post({
          type: 'status',
          kind: 'empty',
          message: `<${elementName}> has simple content (no child elements).`,
        });
        return;
      }

      this.post({
        type: 'updateModel',
        contentModel: result.content_model,
        readOnly: true,
      });
    } catch (err) {
      if (generation !== this.updateGeneration) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.post({ type: 'status', kind: 'error', message: msg });
    }
  }

  async update(context: CursorContext): Promise<void> {
    const generation = ++this.updateGeneration;
    this.lastContext = context;
    this.readOnlyMode = false;

    if (!this.view) return;
    if (!context.schemaId) {
      this.post({ type: 'status', kind: 'empty', message: 'No schema loaded' });
      return;
    }
    if (!context.elementName) {
      this.post({ type: 'status', kind: 'empty', message: 'No element at cursor' });
      return;
    }
    if (!this.engineClient.isReady()) {
      this.post({ type: 'status', kind: 'empty', message: 'Engine not ready' });
      return;
    }

    this.post({ type: 'status', kind: 'loading', message: 'Loading elements...' });

    try {
      const result = (await this.engineClient.sendRequest(
        'helper.getElementsPanelData',
        {
          schema_id: context.schemaId,
          element_name: context.elementName,
          element_path: context.elementPath,
          doc_id: context.documentUri,
        },
        30000,
      )) as ElementsPanelData;

      if (generation !== this.updateGeneration) return;

      if (!result?.content_model || result.content_model.length === 0) {
        const enumData = await this.fetchEnumValues(context);
        if (generation !== this.updateGeneration) return;
        if (enumData) {
          this.post({
            type: 'updateEnums',
            elementName: context.elementName,
            values: enumData.values,
            currentValue: enumData.currentValue,
            readOnly: false,
          });
          return;
        }

        const msg = !result?.content_model
          ? `<${context.elementName}> has simple content (text only). Use the Attributes panel to edit attributes.`
          : `<${context.elementName}> has no child elements. Use the Attributes panel to edit attributes.`;
        this.post({ type: 'status', kind: 'empty', message: msg });
        return;
      }

      const precedingSibling = context.precedingSiblingName;
      if (
        precedingSibling &&
        (context.cursorContext === 'F' || context.cursorContext === 'G') &&
        result.content_model.length > 0
      ) {
        markCursorPosition(result.content_model, precedingSibling);
      }

      const focused = computeFocusedChild(
        result.content_model,
        precedingSibling,
        context.cursorContext,
      );

      if (focused && context.schemaId) {
        this._onFocusedChildChanged.fire({
          name: focused,
          schemaId: context.schemaId,
          parentPath: context.elementPath,
        });
      } else {
        this._onFocusedChildChanged.fire(null);
      }

      this.post({
        type: 'updateModel',
        contentModel: result.content_model,
        focusedChild: focused,
        readOnly: false,
      });
    } catch (err) {
      if (generation !== this.updateGeneration) return;
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out');
      this.post({
        type: 'status',
        kind: isTimeout ? 'empty' : 'error',
        message: isTimeout
          ? `\u23F3 ${message}. Data may still be loading — try moving cursor again.`
          : message,
      });
    }
  }

  private async fetchEnumValues(
    context: CursorContext,
  ): Promise<{ values: string[]; currentValue: string } | null> {
    if (!context.schemaId || !context.elementName || !this.engineClient.isReady()) return null;
    try {
      const details = (await this.engineClient.sendRequest('helper.getNodeDetails', {
        schema_id: context.schemaId,
        element_name: context.elementName,
        element_path: context.elementPath,
        doc_id: context.documentUri,
      })) as { type_name?: string; enum_values?: string[] };

      const typeName = details?.type_name;
      let values = details?.enum_values ?? [];
      if (values.length === 0) {
        if (typeName && (typeName === 'boolean' || typeName.endsWith(':boolean'))) {
          values = ['true', 'false'];
        } else {
          return null;
        }
      }
      const currentValue = extractSimpleTextContent(
        context.documentText,
        context.cursorOffset,
        context.elementName,
      );
      return { values, currentValue };
    } catch {
      return null;
    }
  }

  private async applyEnumValueEdit(value: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !this.lastContext?.elementName) return;

    const doc = editor.document;
    const text = doc.getText();
    const offset = doc.offsetAt(editor.selection.active);
    const elementName = this.lastContext.elementName;

    const openTag = '<' + elementName;
    let tagStart = -1;
    for (let i = Math.min(offset, text.length - 1); i >= 0; i--) {
      if (text[i] === '<') {
        if (i + 1 < text.length && text[i + 1] === '/') continue;
        if (text.startsWith(openTag, i)) {
          const ch = text[i + openTag.length];
          if (ch === undefined || /[\s>/]/.test(ch)) {
            tagStart = i;
            break;
          }
        }
        break;
      }
    }
    if (tagStart === -1) return;

    let gtPos = -1;
    for (let i = tagStart + openTag.length; i < text.length; i++) {
      if (text[i] === '>') {
        if (i > 0 && text[i - 1] === '/') return;
        gtPos = i;
        break;
      }
    }
    if (gtPos === -1) return;

    const closeTagStart = text.indexOf('</' + elementName, gtPos + 1);
    if (closeTagStart === -1) return;

    await editor.edit((editBuilder) => {
      editBuilder.replace(new vscode.Range(doc.positionAt(gtPos + 1), doc.positionAt(closeTagStart)), value);
    });
    this._onRequestRefresh.fire();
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
    });
  }

  dispose(): void {
    this._onElementSelected.dispose();
    this._onInsertElement.dispose();
    this._onFocusedChildChanged.dispose();
    this._onRequestRefresh.dispose();
    this._onSelectEnumValue.dispose();
  }

  private post(msg: HostToElementsMessage): void {
    this.lastMessage = msg;
    if (this.view) void this.view.webview.postMessage(msg);
  }
}
