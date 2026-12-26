import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { ValidationService } from '../services/validation-service';
import { SchemaService } from '../services/schema-service';
import { CursorContext, CursorTrackingService } from '../services/cursor-tracking-service';
import { EditorOperations } from '../services/editor-operations';
import { ElementsPanelProvider } from '../panels/elements-panel';
import { AttributesPanelProvider } from '../panels/attributes-panel';
import { InfoPanelProvider } from '../panels/info-panel';
import { XmlActionsProvider } from '../panels/xml-actions-provider';
import { GutterDecorationService } from '../services/gutter-decoration-service';
import { TagAutoCloseService } from '../services/tag-autoclose';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { SchemaViewerPanel } from '../schema-viewer/schema-viewer-panel';
import { syncXsdDefaultViewAssociation } from '../schema-viewer/schema-viewer-providers';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { resolveThemeColors, invalidateThemeColorCache } from '../shared/panel-utils';
import { handleDocumentOpen, updateStatusBar, type DocumentHandlerDeps } from './document-handlers';
import { isXsdDocumentUri, syncXsdHelperPanels } from './xsd-helper-sync';

export interface ExtensionState {
  engineClient: EngineClient;
  gutterService: GutterDecorationService;
  validationService: ValidationService;
  schemaService: SchemaService;
  statusBarItem: vscode.StatusBarItem;
  cursorTrackingService: CursorTrackingService;
  elementsPanelProvider: ElementsPanelProvider;
  attributesPanelProvider: AttributesPanelProvider;
  infoPanelProvider: InfoPanelProvider;
  xmlActionsProvider: XmlActionsProvider;
  autoCloseService: TagAutoCloseService;
  editorOps: EditorOperations;
  activeElementTracker: ActiveElementTracker;
  gridViewProvider: GridViewPanel;
  schemaViewerProvider: SchemaViewerPanel;
  docHandlerDeps: DocumentHandlerDeps;
  lastCursorContext?: CursorContext;
  insertRequiredMode: boolean;
  suppressAutoReveal: boolean;
}

export function registerEngineLifecycleHandlers(state: ExtensionState): void {
  const {
    engineClient,
    statusBarItem,
    xmlActionsProvider,
    cursorTrackingService,
    docHandlerDeps,
  } = state;

  engineClient.onReady(() => {
    updateStatusBar(statusBarItem, 'ready');
    if (vscode.window.activeTextEditor?.document.languageId === 'xml') {
      xmlActionsProvider.setActiveFile(vscode.window.activeTextEditor.document.uri.fsPath);
    }

    const opens = vscode.workspace.textDocuments
      .filter((doc) => doc.languageId === 'xml')
      .map((doc) => handleDocumentOpen(doc, docHandlerDeps).catch(() => {}));

    void Promise.allSettled(opens).then(async () => {
      const isXml = vscode.window.activeTextEditor?.document.languageId === 'xml';
      if (isXml) {
        await vscode.commands.executeCommand('setContext', 'xmlvisualeditor.isXmlFileOpen', true);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const cfg = vscode.workspace.getConfiguration('xmlVisualEditor');
        if (cfg.get<boolean>('panels.autoReveal', true)) {
          if (cfg.get<boolean>('panels.showElements', true)) {
            await vscode.commands.executeCommand('xmlvisualeditor.elementsPanel.focus');
          } else if (cfg.get<boolean>('panels.showAttributes', true)) {
            await vscode.commands.executeCommand('xmlvisualeditor.attributesPanel.focus');
          } else if (cfg.get<boolean>('panels.showInfo', true)) {
            await vscode.commands.executeCommand('xmlvisualeditor.infoPanel.focus');
          }
        }
        await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
      }
      cursorTrackingService.forceRefresh();
    }).catch(() => undefined);
  });

  engineClient.onError((err) => {
    updateStatusBar(statusBarItem, 'error');
    console.error(`Engine error: ${err.message}`);
  });
  engineClient.onExit((code) => {
    if (code !== 0 && code !== null) {
      updateStatusBar(statusBarItem, 'error');
    }
  });
}

export function registerWorkspaceEventHandlers(
  context: vscode.ExtensionContext,
  state: ExtensionState,
): void {
  const {
    engineClient,
    gutterService,
    validationService,
    schemaService,
    cursorTrackingService,
    elementsPanelProvider,
    attributesPanelProvider,
    infoPanelProvider,
    xmlActionsProvider,
    autoCloseService,
    editorOps,
    activeElementTracker,
    gridViewProvider,
    docHandlerDeps,
  } = state;

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('xmlVisualEditor.panels.fontSize') ||
        e.affectsConfiguration('xmlVisualEditor.panels.fontFamily')
      ) {
        if (state.lastCursorContext) {
          void elementsPanelProvider.update(state.lastCursorContext);
          void attributesPanelProvider.update(state.lastCursorContext);
          void infoPanelProvider.update(state.lastCursorContext);
        }
      }
      if (e.affectsConfiguration('xmlVisualEditor.validation')) {
        const editor = vscode.window.activeTextEditor;
        if (editor?.document.languageId === 'xml') {
          void validationService.validateFull(editor.document);
        }
      }
      if (e.affectsConfiguration('xmlVisualEditor.validation.showGutterWarnings')) {
        const editor = vscode.window.activeTextEditor;
        if (editor?.document.languageId === 'xml') {
          gutterService.updateDecorations(editor);
        }
      }
      if (e.affectsConfiguration('xmlVisualEditor.xsd.defaultView')) {
        void syncXsdDefaultViewAssociation(true);
      }
      if (e.affectsConfiguration('xmlVisualEditor.autoCloseTag')) {
        const enabled = vscode.workspace
          .getConfiguration('xmlVisualEditor', vscode.window.activeTextEditor?.document.uri)
          .get<boolean>('autoCloseTag', true);
        void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.autoCloseActive', enabled);
        xmlActionsProvider.setAutoCloseActive(enabled);
        if (enabled) {
          autoCloseService.enable();
        } else {
          autoCloseService.disable();
        }
      }
    }),
  );

  cursorTrackingService.onCursorContextChanged((ctx) => {
    state.lastCursorContext = ctx;
    if (ctx.documentUri && ctx.elementPath.length > 0 && !isXsdDocumentUri(ctx.documentUri)) {
      activeElementTracker.setPath(ctx.documentUri, ctx.elementPath);
    }
    if (ctx.documentText && ctx.documentUri && engineClient.isReady()) {
      void engineClient
        .sendRequest('document.update', { doc_id: ctx.documentUri, content: ctx.documentText })
        .catch(() => {
          /* ignore sync errors */
        });
    }
    if (isXsdDocumentUri(ctx.documentUri) && ctx.elementName) {
      void syncXsdHelperPanels(
        vscode.Uri.parse(ctx.documentUri),
        ctx.documentText,
        ctx.cursorOffset,
        ctx.elementName,
        {
          engineClient,
          schemaService,
          elementsPanelProvider,
          attributesPanelProvider,
          infoPanelProvider,
          xmlActionsProvider,
          activeElementTracker,
        },
      );
      return;
    }
    void elementsPanelProvider.update(ctx);
    void attributesPanelProvider.update(ctx);
    void infoPanelProvider.update(ctx);
  });

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (doc.languageId !== 'xml') return;
      const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', doc.uri);
      if (cfg.get<boolean>('validateOnOpen', true)) {
        void handleDocumentOpen(doc, docHandlerDeps);
      }
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.languageId !== 'xml') return;
      const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', doc.uri);
      if (cfg.get<boolean>('validateOnSave', true)) {
        void validationService.validateFull(doc);
      }
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      validationService.scheduleValidation(event.document);
      editorOps.scheduleDocumentSync(event.document);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      validationService.clearDiagnostics(doc.uri);
      const uriKey = doc.uri.toString();
      state.activeElementTracker.clear(uriKey);
      if (doc.languageId === 'xml' && engineClient.isReady()) {
        void engineClient.sendRequest('document.close', { doc_id: uriKey }).catch(() => undefined);
      }
    }),
  );

  const updateXmlContext = (): void => {
    const hasXmlOpen = vscode.workspace.textDocuments.some(
      (doc) =>
        doc.languageId === 'xml' && (doc.uri.scheme === 'file' || doc.uri.scheme === 'untitled'),
    );
    void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.isXmlFileOpen', hasXmlOpen);
  };

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      updateXmlContext();
      xmlActionsProvider.setActiveFile(
        editor?.document.languageId === 'xml' ? editor.document.uri.fsPath : '',
      );
      if (editor?.document.languageId === 'xml') {
        gutterService.updateDecorations(editor);
      }
      if (editor?.document.languageId === 'xml' && engineClient.isReady()) {
        const cfg = vscode.workspace.getConfiguration('xmlVisualEditor');
        if (cfg.get<boolean>('panels.autoReveal', true) && !state.suppressAutoReveal) {
          void vscode.commands
            .executeCommand('xmlvisualeditor.elementsPanel.focus')
            .then(() => vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup'));
        }
        void handleDocumentOpen(editor.document, docHandlerDeps)
          .then(() => {
            cursorTrackingService.forceRefresh();
          })
          .catch(() => undefined);
      }
    }),
  );
  updateXmlContext();

  context.subscriptions.push(
    vscode.window.onDidChangeActiveColorTheme(() => {
      setTimeout(() => {
        invalidateThemeColorCache();
        void resolveThemeColors().then(() => {
          elementsPanelProvider.sendColors();
          attributesPanelProvider.sendColors();
          infoPanelProvider.sendColors();
          if (state.lastCursorContext) {
            void elementsPanelProvider.update(state.lastCursorContext);
            void attributesPanelProvider.update(state.lastCursorContext);
            void infoPanelProvider.update(state.lastCursorContext);
          }
        });
      }, 500);
    }),
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (
        event.kind !== vscode.TextEditorSelectionChangeKind.Mouse &&
        event.kind !== vscode.TextEditorSelectionChangeKind.Keyboard
      ) {
        return;
      }
      const editor = event.textEditor;
      if (editor.document.languageId !== 'xml') return;
      const pos = event.selections[0]?.active;
      if (!pos || pos.character === 0) return;
      const charBefore = editor.document.getText(
        new vscode.Range(pos.line, pos.character - 1, pos.line, pos.character),
      );
      if (charBefore === '<') {
        void vscode.commands.executeCommand('editor.action.triggerSuggest');
      }
    }),
    vscode.languages.onDidChangeDiagnostics((e) => {
      for (const uri of e.uris) {
        gridViewProvider.pushDiagnosticsForDocument(uri);
      }
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      if (e.uris.some((uri) => uri.toString() === editor.document.uri.toString())) {
        gutterService.updateDecorations(editor);
      }
    }),
  );
}
