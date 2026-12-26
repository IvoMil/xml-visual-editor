import * as vscode from 'vscode';
import { EngineClient } from './engine/engine-client';
import { ValidationService } from './services/validation-service';
import { SchemaService } from './services/schema-service';
import { CursorTrackingService } from './services/cursor-tracking-service';
import { EditorOperations } from './services/editor-operations';
import { ElementsPanelProvider } from './panels/elements-panel';
import { AttributesPanelProvider } from './panels/attributes-panel';
import { InfoPanelProvider } from './panels/info-panel';
import { XmlActionsProvider } from './panels/xml-actions-provider';
import { XmlCompletionProvider } from './providers/xml-completion-provider';
import { GutterDecorationService } from './services/gutter-decoration-service';
import { XmlFixProvider } from './providers/xml-fix-provider';
import { resolveThemeColors } from './shared/panel-utils';
import { TagAutoCloseService } from './services/tag-autoclose';
import { registerElementInsertionCommands } from './commands/element-insertion-commands';
import { registerXmlCommands } from './commands/xml-commands';
import { registerViewSwitchCommands } from './commands/view-switch-commands';
import { GridViewPanel } from './grid-view/grid-view-panel';
import { SchemaViewerPanel } from './schema-viewer/schema-viewer-panel';
import {
  registerAllCustomEditors,
  syncXsdDefaultViewAssociation,
} from './schema-viewer/schema-viewer-providers';
import { ActiveElementTracker } from './services/active-element-tracker';
import { updateStatusBar, type DocumentHandlerDeps } from './extension/document-handlers';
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
  const xmlActionsProvider = new XmlActionsProvider(context.extensionUri);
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
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.text = '$(loading~spin) XVE: Starting...';
  statusBarItem.show();

  const docHandlerDeps: DocumentHandlerDeps = {
    schemaService,
    xmlActionsProvider,
    engineClient,
    cursorTrackingService,
    validationService,
  };

  const state: ExtensionState = {
    engineClient,
    gutterService,
    validationService,
    schemaService,
    statusBarItem,
    cursorTrackingService,
    elementsPanelProvider,
    attributesPanelProvider,
    infoPanelProvider,
    xmlActionsProvider,
    autoCloseService,
    editorOps,
    activeElementTracker,
    gridViewProvider,
    schemaViewerProvider,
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
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      xmlDocSelector,
      new XmlFixProvider(),
      XmlFixProvider.metadata,
    ),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.actionsPanel', xmlActionsProvider, retain),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.elementsPanel', elementsPanelProvider, retain),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.attributesPanel', attributesPanelProvider, retain),
    vscode.window.registerWebviewViewProvider('xmlvisualeditor.infoPanel', infoPanelProvider, retain),
    vscode.languages.registerCompletionItemProvider(
      xmlDocSelector,
      new XmlCompletionProvider(engineClient, schemaService, (uri) => uri, () => state.insertRequiredMode),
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
    xmlActionsProvider,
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
  xmlActionsProvider.setAutoCloseActive(autoCloseDefault);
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
    xmlActionsProvider.setInsertRequiredActive(state.insertRequiredMode);
    void vscode.commands.executeCommand('editor.action.triggerSuggest');
  };

  registerXmlCommands(context, {
    getEngine: () => state.engineClient,
    getValidation: () => state.validationService,
    getSchema: () => state.schemaService,
    getXmlActions: () => state.xmlActionsProvider,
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
  context.subscriptions.push(
    vscode.commands.registerCommand('xmlVisualEditor.toggleInsertRequired', toggleInsertRequired),
    vscode.commands.registerCommand('xmlVisualEditor.toggleInsertRequiredActive', toggleInsertRequired),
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
    statusBarItem,
    cursorTrackingService,
    elementsPanelProvider,
    gutterService,
    autoCloseService,
  );

  void engineClient.start().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed to start engine: ${message}`);
    updateStatusBar(statusBarItem, 'error');
    void vscode.window.showErrorMessage(`XML Visual Editor: Failed to start engine — ${message}`);
  });
}

export function deactivate(): void {
  void extensionState?.engineClient.stop();
  extensionState = undefined;
}
