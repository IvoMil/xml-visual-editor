import * as vscode from 'vscode';
import { EngineClient } from './engine/engine-client';
import { ValidationService } from './services/validation-service';
import { SchemaService } from './services/schema-service';
import { CursorTrackingService } from './services/cursor-tracking-service';
import { EditorOperations } from './services/editor-operations';
import { ElementsPanelProvider } from './panels/elements-panel';
import { AttributesPanelProvider } from './panels/attributes-panel';
import { InfoPanelProvider } from './panels/info-panel';
import { XmlStatusBarController } from './services/xml-status-bar';
import { XmlCompletionProvider } from './providers/xml-completion-provider';
import { XmlDoubleClickSuggestController } from './providers/xml-double-click-suggest';
import { GutterDecorationService } from './services/gutter-decoration-service';
import { XmlFixProvider } from './providers/xml-fix-provider';
import { XmlHoverProvider } from './providers/xml-hover-provider';
import { XmlLinkedEditingProvider } from './providers/xml-linked-editing-provider';
import { XmlDefinitionProvider } from './providers/xml-definition-provider';
import {
  XmlDocumentSymbolProvider,
  XmlFoldingRangeProvider,
} from './providers/xml-symbol-provider';
import { openNewXmlFromSchemaWizard, recordRecentSchema } from './sample-xml/new-xml-wizard';
import { XPathHighlightService } from './xpath/xpath-highlight-service';
import { XPathPanelProvider } from './xpath/xpath-panel-provider';
import { SchematronService } from './schematron/schematron-service';
import { runBatchXmlValidation } from './services/batch-validation-service';
import {
  CANONICAL_DIFF_SCHEME,
  CanonicalXmlContentProvider,
} from './services/semantic-diff-service';
import {
  launchCompareWithFile,
  launchCompareWithGitHead,
} from './compare/compare-view-panel';
import { launchFolderSemanticCompare } from './compare/folder-compare-panel';
import { SplitViewSyncService } from './services/split-view-sync-service';
import { exportXsdHtmlDocumentation } from './schema-viewer/xsd-html-export-command';
import { resolveThemeColors } from './shared/panel-utils';
import { TagAutoCloseService } from './services/tag-autoclose';
import { registerElementInsertionCommands } from './commands/element-insertion-commands';
import { registerXmlCommands } from './commands/xml-commands';
import { registerViewSwitchCommands } from './commands/view-switch-commands';
import { registerBatchAndFixCommands } from './commands/batch-and-fix-commands';
import { registerQolCommands } from './commands/qol-commands';
import { registerConversionCommands } from './commands/conversion-commands';
import {
  previewResolvedXInclude,
  XINCLUDE_PREVIEW_SCHEME,
  XIncludePreviewProvider,
} from './services/xinclude-preview-provider';
import { GridViewPanel } from './grid-view/grid-view-panel';
import { SchemaViewerPanel } from './schema-viewer/schema-viewer-panel';
import {
  registerAllCustomEditors,
  syncXsdDefaultViewAssociation,
} from './schema-viewer/schema-viewer-providers';
import { ActiveElementTracker } from './services/active-element-tracker';
import { type DocumentHandlerDeps } from './extension/document-handlers';
import { registerCustomEditorHelperBridge } from './extension/grid-helper-bridge';
import {
  registerEngineLifecycleHandlers,
  registerWorkspaceEventHandlers,
  type ExtensionState,
} from './extension/lifecycle-handlers';

let extensionState: ExtensionState | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  await resolveThemeColors();
  const engineClient = new EngineClient(context);
  const gutterService = new GutterDecorationService(context.extensionPath);
  const schemaService = new SchemaService(engineClient, context.globalStorageUri);
  const validationService = new ValidationService(engineClient, (docUri) =>
    schemaService.getSchemaIdForDocument(docUri),
  );
  const schematronService = new SchematronService();
  validationService.setSchematronService(schematronService);
  const cursorTrackingService = new CursorTrackingService(schemaService);
  const autoCloseService = new TagAutoCloseService();
  const editorOps = new EditorOperations(
    () => extensionState?.engineClient,
    () => extensionState?.cursorTrackingService,
    () => extensionState?.lastCursorContext,
    () => extensionState?.insertRequiredMode ?? true,
    () => extensionState?.autoCloseService,
  );

  const elementsPanelProvider = new ElementsPanelProvider(engineClient, context.extensionUri);
  const attributesPanelProvider = new AttributesPanelProvider(
    engineClient,
    async (name, value, remove) => {
      const grid = extensionState?.gridViewProvider;
      if (grid?.isGridViewTabActive()) {
        await grid.setAttributeFromHelperPanel(name, value, remove);
      } else if (vscode.window.activeTextEditor?.document.languageId === 'xml') {
        await editorOps.applyAttributeEdit(name, value, remove);
      } else if (grid?.getActiveGridTarget()) {
        await grid.setAttributeFromHelperPanel(name, value, remove);
      }
    },
    context.extensionUri,
  );
  const infoPanelProvider = new InfoPanelProvider(engineClient, context.extensionUri);
  const statusBar = new XmlStatusBarController();
  context.subscriptions.push(
    statusBar.onDidChangeStatus((s) => {
      elementsPanelProvider.setStatus(s);
      if (s.schemaPath) void recordRecentSchema(context, s.schemaPath);
    }),
  );
  const activeElementTracker = new ActiveElementTracker();
  const gridViewProvider = new GridViewPanel(
    context,
    engineClient,
    activeElementTracker,
    schemaService,
    validationService,
  );
  const schemaViewerProvider = new SchemaViewerPanel(
    context,
    engineClient,
    schemaService,
    activeElementTracker,
  );
  const xpathHighlightService = new XPathHighlightService();
  const xpathPanelProvider = new XPathPanelProvider(
    context,
    engineClient,
    xpathHighlightService,
    gridViewProvider,
  );
  const canonicalDiffProvider = new CanonicalXmlContentProvider();
  const xincludePreviewProvider = new XIncludePreviewProvider();
  const splitViewSync = new SplitViewSyncService(gridViewProvider);

  const docHandlerDeps: DocumentHandlerDeps = {
    schemaService,
    statusBar,
    engineClient,
    cursorTrackingService,
    validationService,
  };

  const state: ExtensionState = {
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
    insertRequiredMode: true,
    suppressAutoReveal: false,
  };
  extensionState = state;

  const xmlDocSelector: vscode.DocumentSelector = [
    { language: 'xml', scheme: 'file' },
    { language: 'xml', scheme: 'untitled' },
  ];
  const retain = { webviewOptions: { retainContextWhenHidden: true } };
  const completionProvider = new XmlCompletionProvider(engineClient, schemaService, (uri) => uri, () => state.insertRequiredMode);
  const doubleClickSuggest = new XmlDoubleClickSuggestController(engineClient, schemaService, completionProvider);
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      xmlDocSelector,
      new XmlFixProvider(),
      XmlFixProvider.metadata,
    ),
    vscode.languages.registerHoverProvider(
      xmlDocSelector,
      new XmlHoverProvider(engineClient, schemaService),
    ),
    vscode.languages.registerLinkedEditingRangeProvider(
      xmlDocSelector,
      new XmlLinkedEditingProvider(),
    ),
    vscode.languages.registerDefinitionProvider(
      xmlDocSelector,
      new XmlDefinitionProvider(engineClient, schemaService),
    ),
    vscode.languages.registerDocumentSymbolProvider(
      xmlDocSelector,
      new XmlDocumentSymbolProvider(),
    ),
    vscode.languages.registerFoldingRangeProvider(
      xmlDocSelector,
      new XmlFoldingRangeProvider(),
    ),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.elementsPanel', elementsPanelProvider, retain),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.attributesPanel', attributesPanelProvider, retain),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.infoPanel', infoPanelProvider, retain),
    vscode.window.registerWebviewViewProvider(XPathPanelProvider.viewType, xpathPanelProvider, retain),
    vscode.workspace.registerTextDocumentContentProvider(CANONICAL_DIFF_SCHEME, canonicalDiffProvider),
    vscode.workspace.registerTextDocumentContentProvider(XINCLUDE_PREVIEW_SCHEME, xincludePreviewProvider),
    doubleClickSuggest,
    vscode.languages.registerCompletionItemProvider(
      xmlDocSelector,
      completionProvider,
      '<',
      ' ',
      '"',
      "'",
    ),
  );

  registerAllCustomEditors(context, gridViewProvider, schemaViewerProvider);
  void syncXsdDefaultViewAssociation(false);
  registerCustomEditorHelperBridge(context, {
    engineClient,
    gridViewProvider,
    schemaViewerProvider,
    schemaService,
    cursorTrackingService,
    editorOps,
    elementsPanelProvider,
    attributesPanelProvider,
    infoPanelProvider,
    statusBar,
    getLastCursorContext: () => state.lastCursorContext,
    getInsertRequiredMode: () => state.insertRequiredMode,
    onCursorContextUpdated: (ctx) => {
      state.lastCursorContext = ctx;
    },
  });

  void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.insertRequiredActive', true);
  const autoCloseDefault = vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<boolean>('autoCloseTag', true);
  void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.autoCloseActive', autoCloseDefault);
  const xpathEnabledDefault = vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<boolean>('xpath.enabled', true);
  void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.xpathEnabled', xpathEnabledDefault);
  if (autoCloseDefault) {
    autoCloseService.enable();
  }

  registerEngineLifecycleHandlers(state);
  registerWorkspaceEventHandlers(context, state);

  const toggleInsertRequired = (): void => {
    state.insertRequiredMode = !state.insertRequiredMode;
    void vscode.commands.executeCommand(
      'setContext',
      'xmlvisualeditor.insertRequiredActive',
      state.insertRequiredMode,
    );
    elementsPanelProvider.setInsertMode(state.insertRequiredMode);
    void vscode.commands.executeCommand('editor.action.triggerSuggest');
  };

  registerXmlCommands(context, {
    getEngine: () => state.engineClient,
    getValidation: () => state.validationService,
    getSchema: () => state.schemaService,
    getStatusBar: () => state.statusBar,
    getGutter: () => state.gutterService,
    getCursorTracking: () => state.cursorTrackingService,
    editorOps,
    getElementsPanel: () => state.elementsPanelProvider,
    getAttributesPanel: () => state.attributesPanelProvider,
    getAutoClose: () => state.autoCloseService,
  });
  registerElementInsertionCommands(
    context,
    () => state.engineClient,
    () => state.cursorTrackingService,
    () => state.insertRequiredMode,
    () => state.autoCloseService,
  );
  registerViewSwitchCommands(context, {
    activeElementTracker,
    getLastCursorContext: () => state.lastCursorContext,
    gridViewProvider,
    schemaViewerProvider,
    schemaService,
  });
  registerBatchAndFixCommands({
    context,
    engineClient,
    schemaService,
    validationService,
  });
  registerQolCommands({
    context,
    engineClient,
    statusBar,
  });
  registerConversionCommands(context, engineClient, schemaService);
  context.subscriptions.push(
    vscode.commands.registerCommand('xmlVisualEditor.toggleInsertRequired', toggleInsertRequired),
    vscode.commands.registerCommand('xmlVisualEditor.toggleInsertRequiredActive', toggleInsertRequired),
    vscode.commands.registerCommand('xmlVisualEditor.validationStatusValid', () =>
      vscode.commands.executeCommand('xmlVisualEditor.validateDocument'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.validationStatusInvalid', async () => {
      await vscode.commands.executeCommand('xmlVisualEditor.validateDocument');
      const editor =
        vscode.window.activeTextEditor?.document.languageId === 'xml'
          ? vscode.window.activeTextEditor
          : vscode.window.visibleTextEditors.find((e) => e.document.languageId === 'xml');
      if (editor && vscode.languages.getDiagnostics(editor.document.uri).length > 0) {
        await vscode.commands.executeCommand('workbench.actions.view.problems');
      }
    }),
    vscode.commands.registerCommand('xmlVisualEditor.validationStatusUnknown', () =>
      vscode.commands.executeCommand('xmlVisualEditor.validateDocument'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.editorTitleSep', () => undefined),
    vscode.commands.registerCommand('xmlVisualEditor.editorTitleSep2', () => undefined),
    vscode.commands.registerCommand('xmlVisualEditor.newXmlFromSchema', () =>
      openNewXmlFromSchemaWizard(context, engineClient, schemaService),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.openXPathEvaluator', async () => {
      const enabled = vscode.workspace
        .getConfiguration('xmlVisualEditor', null)
        .get<boolean>('xpath.enabled', true);
      if (!enabled) {
        void vscode.window.showInformationMessage(
          'XPath Evaluator is disabled. Enable "xmlVisualEditor.xpath.enabled" in Settings.',
        );
        return;
      }
      await vscode.commands.executeCommand('xmlvisualeditor.xpathPanel.focus');
      xpathPanelProvider.syncActiveDocument();
    }),
    vscode.commands.registerCommand('xmlVisualEditor.queryXPathFolder', (folderUri?: vscode.Uri) =>
      xpathPanelProvider.openWithFolder(folderUri),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.saveXPathQuery', () =>
      xpathPanelProvider.promptSaveCurrentQuery(),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.validateSchematron', (argUri?: vscode.Uri) =>
      schematronService.runValidateWithPicker(argUri, (doc, extra) =>
        validationService.appendDiagnostics(doc, extra),
      ),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.previewXInclude', (argUri?: vscode.Uri) =>
      previewResolvedXInclude(engineClient, xincludePreviewProvider, argUri),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.validateWorkspaceFolder',
      (folderUri?: vscode.Uri) => runBatchXmlValidation(schemaService, validationService, folderUri),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.semanticDiffWithGitHead',
      (argUri?: vscode.Uri) => launchCompareWithGitHead(context, engineClient, argUri),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.semanticDiffWithFile',
      (argUri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        launchCompareWithFile(context, engineClient, argUri, selectedUris),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.compareFolders',
      (argUri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        launchFolderSemanticCompare(context, engineClient, argUri, selectedUris),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.openSplitView', (argUri?: vscode.Uri) =>
      splitViewSync.openSplitView(argUri),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.exportXsdHtmlDocs', (argUri?: vscode.Uri) =>
      exportXsdHtmlDocumentation(context.extensionUri, engineClient, schemaService, argUri, undefined, undefined, undefined, context.globalState, context.globalStorageUri.fsPath),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.openSettings', () => {
      state.suppressAutoReveal = true;
      void vscode.commands.executeCommand(
        'workbench.action.openSettings',
        '@ext:IvoSoft.xml-visual-editor',
      );
      setTimeout(() => {
        state.suppressAutoReveal = false;
      }, 1000);
    }),
    engineClient,
    validationService,
    schemaService,
    statusBar,
    cursorTrackingService,
    elementsPanelProvider,
    gutterService,
    autoCloseService,
    xpathHighlightService,
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('xmlVisualEditor.schemaViewer.diagramTheme')) {
        schemaViewerProvider.syncDiagramTheme();
      }
    }),
    vscode.window.onDidChangeActiveColorTheme(() => {
      schemaViewerProvider.syncDiagramTheme();
    }),
    xpathPanelProvider,
    canonicalDiffProvider,
    xincludePreviewProvider,
    splitViewSync,
  );

  void engineClient.start().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed to start engine: ${message}`);
    statusBar.setEngineState('error');
    void vscode.window.showErrorMessage(`XML Visual Editor: Failed to start engine — ${message}`);
  });
}

export function deactivate(): void {
  void extensionState?.engineClient.stop();
  extensionState = undefined;
}
