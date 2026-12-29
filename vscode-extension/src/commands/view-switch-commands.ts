import * as vscode from 'vscode';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { SchemaViewerPanel } from '../schema-viewer/schema-viewer-panel';
import {
  SCHEMA_DIAGRAM_VIEW_TYPE,
  SCHEMA_LIST_VIEW_TYPE,
  XSD_GRID_VIEW_TYPE,
} from '../schema-viewer/schema-viewer-providers';
import {
  resolveXsdCursorTarget,
  resolveXsdLineOffset,
} from '../schema-viewer/model/xsd-cursor-resolver';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { CursorContext } from '../services/cursor-tracking-service';
import { SchemaService } from '../services/schema-service';
import { getElementAtCursor } from '../utils/xml-cursor-parser';
import { findXmlNodeIdAtOffset, findXmlNodeOffset } from '../utils/xml-node-locator';

export interface ViewSwitchDeps {
  activeElementTracker: ActiveElementTracker;
  getLastCursorContext: () => CursorContext | undefined;
  gridViewProvider: GridViewPanel;
  schemaViewerProvider: SchemaViewerPanel;
  schemaService: SchemaService;
}

function getActiveTabUri(): vscode.Uri | undefined {
  if (vscode.window.activeTextEditor) {
    return vscode.window.activeTextEditor.document.uri;
  }
  const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = activeTab?.input as { uri?: vscode.Uri } | undefined;
  return input?.uri;
}

/**
 * Synchronously compute the XML element path at the active Text Editor cursor
 * or selection (avoiding the 150ms debounce and handling selected opening/closing tags).
 */
export function resolveTextEditorElementPath(editor: vscode.TextEditor): string[] {
  const doc = editor.document;
  const text = doc.getText();
  const sel = editor.selection;
  let offset = doc.offsetAt(sel.active);

  if (!sel.isEmpty) {
    const startOff = doc.offsetAt(sel.start);
    const trimmed = text.slice(startOff, doc.offsetAt(sel.end)).trimStart();
    const leadingWs = text.slice(startOff, doc.offsetAt(sel.end)).length - trimmed.length;
    offset = startOff + leadingWs + (trimmed.startsWith('<') ? 1 : 0);
  }

  const info = getElementAtCursor(text, offset);
  const path = info.elementPath.slice();

  if (info.cursorContext === 'G' && info.precedingSiblingName) {
    path.push(info.precedingSiblingName);
  }
  return path;
}

function isActiveTabForUri(uriStr: string): boolean {
  const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (!activeTab) return false;
  if (activeTab.input instanceof vscode.TabInputText) {
    return activeTab.input.uri.toString() === uriStr;
  }
  if (activeTab.input instanceof vscode.TabInputCustom) {
    return activeTab.input.uri.toString() === uriStr;
  }
  return false;
}

async function openInPlaceOrNew(uri: vscode.Uri, viewType: string): Promise<void> {
  if (isActiveTabForUri(uri.toString())) {
    await vscode.commands.executeCommand('reopenActiveEditorWith', viewType);
  } else {
    await vscode.commands.executeCommand('vscode.openWith', uri, viewType);
  }
}

function isUriLike(value: unknown): value is vscode.Uri {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<vscode.Uri>;
  return typeof candidate.scheme === 'string' && typeof candidate.fsPath === 'string';
}

function extractOpenSchemaArgs(
  argUri: unknown,
  explicitPath: unknown,
): { uri?: vscode.Uri; path?: string[] } {
  if (argUri && typeof argUri === 'object' && !isUriLike(argUri)) {
    const opts = argUri as { uri?: unknown; elementPath?: unknown };
    const uri =
      typeof opts.uri === 'string' && opts.uri.length > 0
        ? vscode.Uri.parse(opts.uri)
        : isUriLike(opts.uri)
          ? opts.uri
          : getActiveTabUri();
    return { uri, path: asStringArray(opts.elementPath) ?? asStringArray(explicitPath) };
  }
  return { uri: resolveCommandUri(argUri), path: asStringArray(explicitPath) };
}

function resolveCommandUri(argUri: unknown): vscode.Uri | undefined {
  return isUriLike(argUri) ? argUri : getActiveTabUri();
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter((item): item is string => typeof item === 'string');
  return strings.length > 0 && strings.length === value.length ? strings : undefined;
}

export function registerViewSwitchCommands(
  context: vscode.ExtensionContext,
  deps: ViewSwitchDeps,
): void {
  const {
    activeElementTracker,
    getLastCursorContext,
    gridViewProvider,
    schemaViewerProvider,
    schemaService,
  } = deps;

  context.subscriptions.push(
    vscode.commands.registerCommand('xmlVisualEditor.toggleGridView', async (argUri?: unknown) => {
      const uri = resolveCommandUri(argUri);
      if (!uri) return;
      const uriStr = uri.toString();
      const activeEd = vscode.window.activeTextEditor;
      const isActiveTextForUri = Boolean(activeEd && activeEd.document.uri.toString() === uriStr);

      // Capture exact element / attribute / comment under Text Editor cursor BEFORE switching
      if (isActiveTextForUri && activeEd) {
        const doc = activeEd.document;
        const text = doc.getText();
        const sel = activeEd.selection;
        let offset = doc.offsetAt(sel.active);
        if (!sel.isEmpty) {
          const startOff = doc.offsetAt(sel.start);
          const slice = text.slice(startOff, doc.offsetAt(sel.end));
          const leadingWs = slice.length - slice.trimStart().length;
          offset = startOff + leadingWs + (slice.trimStart().startsWith('<') ? 1 : 0);
        }
        const targetNodeId = findXmlNodeIdAtOffset(text, offset);
        if (targetNodeId) {
          gridViewProvider.setPendingFocusNode(uriStr, targetNodeId);
        }
      }

      // Use VS Code's native `reopenActiveEditorWith` to replace the active editor tab IN-PLACE
      // via `editorService.replaceEditors` — zero save prompt on dirty files, unsaved edits &
      // dirty indicator stay 100% intact!
      const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
      const isActiveTabSameUri =
        activeTab &&
        activeTab.input instanceof vscode.TabInputText &&
        activeTab.input.uri.toString() === uriStr;
      if (isActiveTabSameUri) {
        await vscode.commands.executeCommand('reopenActiveEditorWith', GridViewPanel.viewType);
      } else {
        await vscode.commands.executeCommand('vscode.openWith', uri, GridViewPanel.viewType);
      }
    }),

    vscode.commands.registerCommand(
      'xmlVisualEditor.openSchemaViewer',
      async (argUri?: unknown, explicitPath?: unknown) => {
        const { uri, path: safePath } = extractOpenSchemaArgs(argUri, explicitPath);
        if (!uri) return;
        const uriStr = uri.toString();
        const isXsd = uri.fsPath.toLowerCase().endsWith('.xsd');

        // Case A: Invoked from an `.xsd` file -> open in XSD Diagram View in-place
        if (isXsd) {
          await vscode.commands.executeCommand('xmlVisualEditor.openXsdDiagramView', uri);
          return;
        }

        // Case B: Invoked from an `.xml` Text Editor or Grid View -> open the referenced `.xsd`
        // as its own `*.xsd` tab focused at the selected XML element!
        let elementPath: string[] = [];
        if (safePath && safePath.length > 0) {
          elementPath = safePath.slice();
        } else if (
          vscode.window.activeTextEditor &&
          vscode.window.activeTextEditor.document.uri.toString() === uriStr
        ) {
          elementPath = resolveTextEditorElementPath(vscode.window.activeTextEditor);
        } else {
          const gridSel = gridViewProvider.getLastSelection(uriStr);
          if (gridSel.focusedCell && gridSel.focusedCell.elementPath.length > 0) {
            elementPath = gridSel.focusedCell.elementPath.slice();
          } else {
            const ctx = getLastCursorContext();
            if (ctx && ctx.documentUri === uriStr && ctx.elementPath.length > 0) {
              elementPath = ctx.elementPath.slice();
            }
          }
        }

        const doc = await vscode.workspace.openTextDocument(uri);
        const xsdPath = await schemaService.resolveSchemaFilePathForDocument(doc);
        if (!xsdPath) {
          const pick = await vscode.window.showWarningMessage(
            'No XSD schema is associated with this XML document yet.',
            'Load XSD Schema…',
          );
          if (pick) {
            await vscode.commands.executeCommand('xmlVisualEditor.loadSchema');
          }
          return;
        }

        const targetXsdUri = vscode.Uri.file(xsdPath);
        const xsdUriStr = targetXsdUri.toString();
        if (elementPath.length > 0) {
          activeElementTracker.setPath(uriStr, elementPath);
          activeElementTracker.setPath(xsdUriStr, elementPath);
        }

        const focusedExisting = await schemaViewerProvider.focusElementPath(
          xsdUriStr,
          elementPath,
          'diagram',
        );
        if (!focusedExisting) {
          await vscode.commands.executeCommand(
            'vscode.openWith',
            targetXsdUri,
            SCHEMA_DIAGRAM_VIEW_TYPE,
          );
        }
      },
    ),

    vscode.commands.registerCommand(
      'xmlVisualEditor.openXsdDiagramView',
      async (argUri?: unknown) => {
        const uri = resolveCommandUri(argUri);
        if (!uri) return;
        const uriStr = uri.toString();
        const activeEd = vscode.window.activeTextEditor;
        if (activeEd && activeEd.document.uri.toString() === uriStr) {
          const text = activeEd.document.getText();
          const off = activeEd.document.offsetAt(activeEd.selection.active);
          const lineNum = activeEd.selection.active.line + 1;
          const nid = findXmlNodeIdAtOffset(text, off);
          if (nid) activeElementTracker.setGridNodeId(uriStr, nid);
          activeElementTracker.setXsdLine(uriStr, lineNum);
          if (activeElementTracker.matchesIncludedAnchor(uriStr, lineNum, nid ?? undefined)) {
            const anchor = activeElementTracker.getIncludedAnchor(uriStr);
            if (anchor) activeElementTracker.setPath(uriStr, anchor.elementPath);
          } else {
            activeElementTracker.setIncludedAnchor(uriStr, undefined);
            const xsdTarget = resolveXsdCursorTarget(text, off);
            if (xsdTarget.typeName || xsdTarget.elementName) {
              activeElementTracker.setXsdTarget(uriStr, xsdTarget);
            }
          }
        }
        await openInPlaceOrNew(uri, SCHEMA_DIAGRAM_VIEW_TYPE);
      },
    ),

    vscode.commands.registerCommand(
      'xmlVisualEditor.openXsdListView',
      async (argUri?: unknown) => {
        const uri = resolveCommandUri(argUri);
        if (!uri) return;
        const uriStr = uri.toString();
        const activeEd = vscode.window.activeTextEditor;
        if (activeEd && activeEd.document.uri.toString() === uriStr) {
          const text = activeEd.document.getText();
          const off = activeEd.document.offsetAt(activeEd.selection.active);
          const xsdTarget = resolveXsdCursorTarget(text, off);
          if (xsdTarget.typeName || xsdTarget.elementName) {
            activeElementTracker.setXsdTarget(uriStr, xsdTarget);
          }
          const nid = findXmlNodeIdAtOffset(text, off);
          if (nid) activeElementTracker.setGridNodeId(uriStr, nid);
          activeElementTracker.setXsdLine(uriStr, activeEd.selection.active.line + 1);
        }
        await openInPlaceOrNew(uri, SCHEMA_LIST_VIEW_TYPE);
      },
    ),

    vscode.commands.registerCommand(
      'xmlVisualEditor.openXsdGridView',
      async (argUri?: unknown) => {
        const uri = resolveCommandUri(argUri);
        if (!uri) return;
        const uriStr = uri.toString();
        const activeEd = vscode.window.activeTextEditor;
        if (activeEd && activeEd.document.uri.toString() === uriStr) {
          const offset = activeEd.document.offsetAt(activeEd.selection.active);
          const targetNodeId = findXmlNodeIdAtOffset(activeEd.document.getText(), offset);
          if (targetNodeId) {
            activeElementTracker.setGridNodeId(uriStr, targetNodeId);
            gridViewProvider.setPendingFocusNode(uriStr, targetNodeId);
          }
        } else {
          let targetNodeId = activeElementTracker.getGridNodeId(uriStr);
          if (!targetNodeId) {
            const line =
              schemaViewerProvider.getLastSelection(uriStr)?.source?.line ??
              activeElementTracker.getXsdLine(uriStr);
            if (line) {
              const doc = await vscode.workspace.openTextDocument(uri);
              const off = resolveXsdLineOffset(doc.getText(), line);
              targetNodeId = findXmlNodeIdAtOffset(doc.getText(), off) ?? undefined;
            }
          }
          if (targetNodeId) gridViewProvider.setPendingFocusNode(uriStr, targetNodeId);
        }
        await openInPlaceOrNew(uri, XSD_GRID_VIEW_TYPE);
      },
    ),

    vscode.commands.registerCommand(
      'xmlVisualEditor.openTextView',
      async (argUri?: unknown, explicitNodeId?: unknown, explicitPath?: unknown) => {
        const uri = resolveCommandUri(argUri);
        if (!uri) return;
        const uriStr = uri.toString();
        // If switching from an active Schema Viewer tab, replace in-place at the selected element's line
        const switchedFromSchema = await schemaViewerProvider.switchActiveToTextView(uriStr);
        if (switchedFromSchema) return;

        // Capture active Grid View tab & focused element BEFORE switching
        const prevTab = vscode.window.tabGroups.activeTabGroup.activeTab;
        const column = prevTab?.group.viewColumn ?? vscode.ViewColumn.Active;
        const gridSel = gridViewProvider.getLastSelection(uriStr);
        const fc = gridSel.focusedCell;
        // VS Code passes `{ groupId, ... }` as the 2nd arg for editor/title commands — accept only strings.
        let targetNodeId = typeof explicitNodeId === 'string' ? explicitNodeId : '';
        if (!targetNodeId && fc) {
          if (fc.rowNodeId && fc.columnId && fc.columnId.includes('#col/')) {
            const suf = fc.columnId.slice(fc.columnId.indexOf('#col/') + 5);
            const cleanRow = fc.rowNodeId.replace(/#group$/, '');
            if (suf === '#comment' || suf.startsWith('#comment@')) targetNodeId = `${cleanRow}/#comment[1]`;
            else if (suf.startsWith('@')) targetNodeId = `${cleanRow}/${suf}`;
            else if (suf && suf !== 'Abc' && suf !== '(value)') targetNodeId = `${cleanRow}/${suf}`;
            else targetNodeId = cleanRow;
          } else {
            targetNodeId = fc.targetNodeId || fc.rowNodeId;
          }
        }
        if (!targetNodeId) {
          targetNodeId = gridSel.activeCursor ?? gridSel.nodeIds[0] ?? '';
        }
        const safeExplicitPath = asStringArray(explicitPath);
        const targetPath =
          safeExplicitPath && safeExplicitPath.length > 0
            ? safeExplicitPath
            : fc?.elementPath && fc.elementPath.length > 0
              ? fc.elementPath
              : activeElementTracker.getPath(uriStr) ?? [];

        // Use VS Code's native `workbench.action.reopenTextEditor` (which calls
        // `editorService.replaceEditors` with `'default'`) to replace the active Grid View
        // tab IN-PLACE — zero save prompt on dirty files, preserving all unsaved edits & dirty indicator!
        const isActiveCustomForUri =
          prevTab &&
          prevTab.input instanceof vscode.TabInputCustom &&
          prevTab.input.uri.toString() === uriStr;
        if (isActiveCustomForUri) {
          await vscode.commands.executeCommand('workbench.action.reopenTextEditor');
        }

        let editor = vscode.window.activeTextEditor;
        if (!editor || editor.document.uri.toString() !== uriStr) {
          const doc = await vscode.workspace.openTextDocument(uri);
          editor = await vscode.window.showTextDocument(doc, {
            viewColumn: column,
            preview: false,
          });
        }

        const span = findXmlNodeOffset(editor.document.getText(), targetNodeId, targetPath);
        if (span) {
          const startPos = editor.document.positionAt(span.startOffset);
          const endPos = editor.document.positionAt(span.endOffset);
          editor.selection = new vscode.Selection(startPos, endPos);
          editor.revealRange(new vscode.Range(startPos, endPos), vscode.TextEditorRevealType.InCenter);
        }
      },
    ),
  );
}
