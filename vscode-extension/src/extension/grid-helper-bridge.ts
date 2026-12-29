import * as vscode from 'vscode';
import * as path from 'path';
import { CursorContext, CursorTrackingService } from '../services/cursor-tracking-service';
import { SchemaService } from '../services/schema-service';
import { EditorOperations } from '../services/editor-operations';
import { ElementsPanelProvider } from '../panels/elements-panel';
import { AttributesPanelProvider } from '../panels/attributes-panel';
import { InfoPanelProvider } from '../panels/info-panel';
import { XmlStatusBarController } from '../services/xml-status-bar';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { SchemaViewerPanel } from '../schema-viewer/schema-viewer-panel';
import { EngineClient } from '../engine/engine-client';
import { buildGridCursorContext } from './grid-cursor-context';
import { isXsdDocumentUri, syncXsdHelperPanels } from './xsd-helper-sync';
import { findXmlNodeOffset } from '../utils/xml-node-locator';
import { openGenerateSampleXmlDialog } from '../sample-xml/sample-xml-controller';

export { buildGridCursorContext } from './grid-cursor-context';

export interface GridHelperBridgeDeps {
  engineClient: EngineClient;
  gridViewProvider: GridViewPanel;
  schemaViewerProvider: SchemaViewerPanel;
  schemaService: SchemaService;
  cursorTrackingService: CursorTrackingService;
  editorOps: EditorOperations;
  elementsPanelProvider: ElementsPanelProvider;
  attributesPanelProvider: AttributesPanelProvider;
  infoPanelProvider: InfoPanelProvider;
  statusBar: XmlStatusBarController;
  getLastCursorContext: () => CursorContext | undefined;
  getInsertRequiredMode: () => boolean;
  onCursorContextUpdated: (ctx: CursorContext) => void;
}

/**
 * Registers bidirectional synchronization between Custom Editors (Grid View &
 * Schema Viewer) and the 4 Helper Panels (XML Actions, Elements, Attributes, Info),
 * plus routes Helper Panel insert/enum actions cleanly to Text View or Grid View.
 */
export function registerCustomEditorHelperBridge(
  context: vscode.ExtensionContext,
  deps: GridHelperBridgeDeps,
): void {
  const {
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
    getLastCursorContext,
    getInsertRequiredMode,
    onCursorContextUpdated,
  } = deps;

  let gridSelGen = 0;

  context.subscriptions.push(
    schemaViewerProvider.onDidSelectSchemaElement((sel) => {
      void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.isXmlFileOpen', true);
      statusBar.setActiveFile(sel.schemaFilePath, true);
      statusBar.setSchema(
        path.basename(sel.schemaFilePath),
        sel.schemaFilePath,
      );
      void infoPanelProvider.showSchemaElement(sel.elementName, sel.schemaId, sel.elementPath);
      void attributesPanelProvider.showElementAttributes(
        sel.elementName,
        sel.schemaId,
        sel.elementPath,
        true,
      );
      void elementsPanelProvider.showSchemaElement(sel.elementName, sel.schemaId, sel.elementPath);
    }),

    gridViewProvider.onDidChangeGridSelection(async (sel) => {
      const myGen = ++gridSelGen;
      try {
        const uriKey = sel.document.uri.toString();
        if (isXsdDocumentUri(sel.document.uri.fsPath)) {
          const text = sel.document.getText();
          const span = findXmlNodeOffset(text, sel.nodeId, sel.elementPath);
          const tag = sel.elementPath[sel.elementPath.length - 1] ?? 'schema';
          await syncXsdHelperPanels(sel.document.uri, text, span?.startOffset ?? 0, tag, {
            engineClient,
            schemaService,
            elementsPanelProvider,
            attributesPanelProvider,
            infoPanelProvider,
            statusBar,
          });
          return;
        }

        void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.isXmlFileOpen', true);
        statusBar.setActiveFile(sel.document.uri.fsPath, false);

        let schemaId = schemaService.getSchemaIdForDocument(uriKey);
        if (!schemaId) {
          await schemaService.loadSchemaForDocument(sel.document).catch(() => 'no-reference');
          if (myGen !== gridSelGen) return;
          schemaId = schemaService.getSchemaIdForDocument(uriKey);
        }
        const schemaPath = schemaService.getSchemaFilePathForDocument(uriKey);
        statusBar.setSchema(schemaPath ? path.basename(schemaPath) : (schemaId ?? ''), schemaPath);
        statusBar.setValidationStatus(vscode.languages.getDiagnostics(sel.document.uri).length);

        const ctx = buildGridCursorContext(
          {
            documentUri: uriKey,
            documentText: sel.document.getText(),
            nodeId: sel.nodeId,
            columnId: sel.columnId,
            elementPath: sel.elementPath,
          },
          schemaId,
        );
        onCursorContextUpdated(ctx);
        void elementsPanelProvider.update(ctx);
        void attributesPanelProvider.update(ctx);
        void infoPanelProvider.update(ctx);
      } catch (err) {
        console.error('[XVE GridHelperBridge] Selection sync failed:', err);
      }
    }),

    elementsPanelProvider.onElementSelected((selection) => {
      void infoPanelProvider.showElementInfo(selection.name, selection.schemaId);
      const lastCtx = getLastCursorContext();
      if (lastCtx?.elementPath) {
        void attributesPanelProvider.showElementAttributes(selection.name, selection.schemaId, [
          ...lastCtx.elementPath,
          selection.name,
        ]);
      }
    }),

    elementsPanelProvider.onInsertElement((data) => {
      if (gridViewProvider.isGridViewTabActive()) {
        void gridViewProvider.insertElementFromHelperPanel(data.name, getInsertRequiredMode());
      } else if (vscode.window.activeTextEditor?.document.languageId === 'xml') {
        void editorOps.handleInsertElement(data.name, data.compositorInsert);
      } else if (gridViewProvider.getActiveGridTarget()) {
        void gridViewProvider.insertElementFromHelperPanel(data.name, getInsertRequiredMode());
      }
    }),

    elementsPanelProvider.onSelectEnumValue((val) => {
      if (gridViewProvider.isGridViewTabActive() || gridViewProvider.getActiveGridTarget()) {
        void gridViewProvider.setValueFromHelperPanel(val);
      }
    }),

    elementsPanelProvider.onFocusedChildChanged((focusedChild) => {
      if (focusedChild) {
        void infoPanelProvider.showElementInfo(focusedChild.name, focusedChild.schemaId);
        void attributesPanelProvider.showElementAttributes(
          focusedChild.name,
          focusedChild.schemaId,
          [...focusedChild.parentPath, focusedChild.name],
        );
      }
    }),

    elementsPanelProvider.onRequestRefresh(() => {
      cursorTrackingService.forceRefresh();
    }),

    vscode.commands.registerCommand('xmlVisualEditor.gridCopyValues', () =>
      gridViewProvider.postActionToActivePanel('copyValues'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridInsertAfter', () =>
      gridViewProvider.postActionToActivePanel('insertAfter'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridInsertBefore', () =>
      gridViewProvider.postActionToActivePanel('insertBefore'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridAppend', () =>
      gridViewProvider.postActionToActivePanel('append'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridAddChild', () =>
      gridViewProvider.postActionToActivePanel('addChild'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridMoveUp', () =>
      gridViewProvider.postActionToActivePanel('moveUp'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridMoveDown', () =>
      gridViewProvider.postActionToActivePanel('moveDown'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridMoveLeft', () =>
      gridViewProvider.postActionToActivePanel('moveLeft'),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.gridMoveRight', () =>
      gridViewProvider.postActionToActivePanel('moveRight'),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.generateSampleXml',
      (uri?: vscode.Uri, preferredRoot?: string) =>
        openGenerateSampleXmlDialog(
          context.extensionUri,
          engineClient,
          schemaService,
          uri,
          preferredRoot,
        ),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.insertComment', async () => {
      if (gridViewProvider.isGridViewTabActive()) {
        gridViewProvider.postActionToActivePanel('insertComment');
        return;
      }
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== 'xml') return;
      const doc = editor.document;
      const text = doc.getText();
      let offset = doc.offsetAt(editor.selection.active);
      // If cursor is inside an opening tag `<tag ...>`, place comment right before `<`
      const lastLt = text.lastIndexOf('<', offset);
      const lastGt = text.lastIndexOf('>', Math.max(0, offset - 1));
      if (lastLt >= 0 && lastLt > lastGt && text[lastLt + 1] !== '/' && text[lastLt + 1] !== '!') {
        offset = lastLt;
      }
      const pos = doc.positionAt(offset);
      const inserted = await editor.edit((eb) => {
        eb.insert(pos, '<!--  -->');
      });
      if (inserted) {
        const inner = doc.positionAt(offset + 5);
        editor.selection = new vscode.Selection(inner, inner);
        editor.revealRange(new vscode.Range(inner, inner));
      }
    }),
  );
}
