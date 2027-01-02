import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { ValidationService } from '../services/validation-service';
import { SchemaService } from '../services/schema-service';
import { CursorContext, CursorTrackingService } from '../services/cursor-tracking-service';
import { EditorOperations } from '../services/editor-operations';
import { ElementsPanelProvider } from '../panels/elements-panel';
import { AttributesPanelProvider } from '../panels/attributes-panel';
import { InfoPanelProvider } from '../panels/info-panel';
import { XmlStatusBarController } from '../services/xml-status-bar';
import { GutterDecorationService } from '../services/gutter-decoration-service';
import { TagAutoCloseService } from '../services/tag-autoclose';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { SchemaViewerPanel } from '../schema-viewer/schema-viewer-panel';
import { XPathHighlightService } from '../xpath/xpath-highlight-service';
import { XPathPanelProvider } from '../xpath/xpath-panel-provider';
import { syncXsdDefaultViewAssociation } from '../schema-viewer/schema-viewer-providers';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { syncUnhiddenButtonsOnSettingEnable } from '../services/toolbar-settings-handler';
import { resolveThemeColors, invalidateThemeColorCache } from '../shared/panel-utils';
import { handleDocumentOpen, type DocumentHandlerDeps } from './document-handlers';
import { isXsdDocumentUri, syncXsdHelperPanels } from './xsd-helper-sync';

export interface ExtensionState {
  engineClient: EngineClient;
  gutterService: GutterDecorationService;
  validationService: ValidationService;
  schemaService: SchemaService;
  statusBar: XmlStatusBarController;
  cursorTrackingService: CursorTrackingService;
  elementsPanelProvider: ElementsPanelProvider;
  attributesPanelProvider: AttributesPanelProvider;
  infoPanelProvider: InfoPanelProvider;
  autoCloseService: TagAutoCloseService;
  editorOps: EditorOperations;
  activeElementTracker: ActiveElementTracker;
  gridViewProvider: GridViewPanel;
  schemaViewerProvider: SchemaViewerPanel;
  xpathHighlightService: XPathHighlightService;
  xpathPanelProvider: XPathPanelProvider;
  docHandlerDeps: DocumentHandlerDeps;
  lastCursorContext?: CursorContext;
  insertRequiredMode: boolean;
  suppressAutoReveal: boolean;
}

export function registerEngineLifecycleHandlers(state: ExtensionState): void {
  const { engineClient, statusBar, cursorTrackingService, docHandlerDeps } = state;

  engineClient.onReady(() => {
    statusBar.setEngineState('ready');
    if (vscode.window.activeTextEditor?.document.languageId === 'xml') {
      statusBar.setActiveFile(vscode.window.activeTextEditor.document.uri.fsPath);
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
    statusBar.setEngineState('error');
    console.error(`Engine error: ${err.message}`);
  });
  engineClient.onExit((code) => {
    if (code !== 0 && code !== null) {
      statusBar.setEngineState('error');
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
    statusBar,
    cursorTrackingService,
    elementsPanelProvider,
    attributesPanelProvider,
    infoPanelProvider,
    autoCloseService,
    editorOps,
    activeElementTracker,
    gridViewProvider,
    schemaViewerProvider,
    xpathHighlightService,
    xpathPanelProvider,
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
      if (
        e.affectsConfiguration('xmlVisualEditor.xmlCatalogs') ||
        e.affectsConfiguration('xmlVisualEditor.schemaMappings')
      ) {
        schemaService.clearDocumentAssociations();
        const editor = vscode.window.activeTextEditor;
        if (editor?.document.languageId === 'xml' && engineClient.isReady()) {
          void handleDocumentOpen(editor.document, docHandlerDeps);
        }
      }
      if (e.affectsConfiguration('xmlVisualEditor.xpath.enabled')) {
        const xpathOn = vscode.workspace
          .getConfiguration('xmlVisualEditor', null)
          .get<boolean>('xpath.enabled', true);
        void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.xpathEnabled', xpathOn);
        if (!xpathOn) xpathPanelProvider.clearAllHighlights();
      }
      if (
        e.affectsConfiguration('xmlVisualEditor.ui.hiddenToolbarButtons') ||
        e.affectsConfiguration('xmlVisualEditor.schemaViewer.showInlineDocs') ||
        e.affectsConfiguration('xmlVisualEditor.schemaViewer.showAttributes')
      ) {
        schemaViewerProvider.syncUiConfig();
        xpathPanelProvider.pushConfig();
      }
      void syncUnhiddenButtonsOnSettingEnable(e);
      if (e.affectsConfiguration('xmlVisualEditor.autoCloseTag')) {
        const enabled = vscode.workspace
          .getConfiguration('xmlVisualEditor', vscode.window.activeTextEditor?.document.uri)
          .get<boolean>('autoCloseTag', true);
        void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.autoCloseActive', enabled);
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
          statusBar,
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
      xpathPanelProvider.onDocumentChanged(event.document.uri);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      validationService.clearDiagnostics(doc.uri);
      const uriKey = doc.uri.toString();
      xpathHighlightService.clearUri(uriKey);
      state.activeElementTracker.clear(uriKey);
      if (doc.languageId === 'xml' && engineClient.isReady()) {
        void engineClient.sendRequest('document.close', { doc_id: uriKey }).catch(() => undefined);
      }
    }),
    gridViewProvider.onDidChangeGridSelection(() => {
      xpathPanelProvider.syncActiveDocument();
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
      statusBar.setActiveFile(
        editor?.document.languageId === 'xml' ? editor.document.uri.fsPath : '',
      );
      if (editor?.document.languageId === 'xml') {
        gutterService.updateDecorations(editor);
        xpathHighlightService.refreshEditor(editor);
      }
      xpathPanelProvider.syncActiveDocument();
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
        if (editor.document.languageId === 'xml') {
          statusBar.setValidationStatus(vscode.languages.getDiagnostics(editor.document.uri).length);
        }
      }
    }),
  );
}
