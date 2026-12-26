import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import { SchemaSourceLocation, SchemaViewMode } from '../shared-protocol/schema-viewer-protocol';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { resolveXsdCursorTarget, resolveXsdLineOffset } from './model/xsd-cursor-resolver';
import { findXmlNodeIdAtOffset } from '../utils/xml-node-locator';
import { SchemaViewerPanel } from './schema-viewer-panel';

export const SCHEMA_DIAGRAM_VIEW_TYPE = 'xmlVisualEditor.schemaDiagramView';
export const SCHEMA_LIST_VIEW_TYPE = 'xmlVisualEditor.schemaListView';
export const XSD_GRID_VIEW_TYPE = 'xmlVisualEditor.xsdGridView';

export type XsdDefaultViewSetting = 'diagram' | 'list' | 'grid' | 'text';

/** Map the `xmlVisualEditor.xsd.defaultView` setting to a VS Code editor association ID. */
export function resolveXsdDefaultViewType(setting: string | undefined): string {
  switch (setting) {
    case 'diagram':
      return SCHEMA_DIAGRAM_VIEW_TYPE;
    case 'list':
      return SCHEMA_LIST_VIEW_TYPE;
    case 'grid':
      return XSD_GRID_VIEW_TYPE;
    case 'text':
    default:
      return 'default';
  }
}

/**
 * Keep VS Code's `workbench.editorAssociations["*.xsd"]` in sync with
 * `xmlVisualEditor.xsd.defaultView` when the user configures a custom default.
 */
export async function syncXsdDefaultViewAssociation(forceSync = false): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor');
  const inspected = cfg.inspect<XsdDefaultViewSetting>('xsd.defaultView');
  const explicit = inspected?.workspaceValue ?? inspected?.globalValue;
  if (!forceSync && explicit === undefined) return;

  const targetViewType = resolveXsdDefaultViewType(explicit ?? cfg.get('xsd.defaultView', 'text'));
  const wbCfg = vscode.workspace.getConfiguration('workbench');
  const existing = wbCfg.get<Record<string, string>>('editorAssociations') ?? {};
  if (existing['*.xsd'] === targetViewType) return;

  const updated: Record<string, string> = { ...existing };
  updated['*.xsd'] = targetViewType;
  await wbCfg.update('editorAssociations', updated, vscode.ConfigurationTarget.Global);
}

export function isXsdCustomEditorViewType(viewType: string | undefined): boolean {
  return (
    viewType === SCHEMA_DIAGRAM_VIEW_TYPE ||
    viewType === SCHEMA_LIST_VIEW_TYPE ||
    viewType === XSD_GRID_VIEW_TYPE ||
    viewType === SchemaViewerPanel.viewType
  );
}

export function findLocalLineForIncludedSymbol(
  docText: string,
  elementPath: string[],
  source: SchemaSourceLocation | undefined,
): number | undefined {
  // Determine enclosing complexType scope in this .xsd file from the nearest parent element in elementPath
  let searchStart = 0;
  let searchEnd = docText.length;
  for (let i = elementPath.length - 2; i >= 0; i--) {
    const parentEsc = elementPath[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declRe = new RegExp(`<[^>]*\\bname\\s*=\\s*["']${parentEsc}["'][^>]*\\btype\\s*=\\s*["'](?:[^"']*:)?([^"']+)["']`);
    const dm = declRe.exec(docText);
    if (dm) {
      const ctEsc = dm[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const ctMatch = new RegExp(`<[^>]*complexType[^>]*\\bname\\s*=\\s*["']${ctEsc}["']`).exec(docText);
      if (ctMatch) {
        const closeCt = docText.indexOf('</', ctMatch.index);
        const endMatch = /<\/[^>]*complexType\s*>/.exec(docText.slice(ctMatch.index));
        searchStart = ctMatch.index;
        searchEnd = endMatch ? ctMatch.index + endMatch.index : closeCt > 0 ? docText.length : docText.length;
        break;
      }
    }
  }

  // If the symbol lives in an included XSD (e.g. sharedTypes.xsd), find its enclosing group/type name
  // and locate `<group ref="..."/>` or `type="..."` inside this .xsd file (preferring the parent complexType scope)
  if (source?.fullPath && fs.existsSync(source.fullPath) && source.line > 0) {
    try {
      const incText = fs.readFileSync(source.fullPath, 'utf-8');
      const incTarget = resolveXsdCursorTarget(incText, resolveXsdLineOffset(incText, source.line));
      const refName = incTarget.typeName ?? incTarget.elementName;
      if (refName) {
        const escRef = refName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const refRe = new RegExp(`\\b(?:ref|type)\\s*=\\s*["'](?:[^"']*:)?${escRef}["']`);
        const scopedMatch = refRe.exec(docText.slice(searchStart, searchEnd));
        if (scopedMatch) {
          return docText.slice(0, searchStart + scopedMatch.index).split('\n').length;
        }
        const globalMatch = refRe.exec(docText);
        if (globalMatch) {
          return docText.slice(0, globalMatch.index).split('\n').length;
        }
      }
    } catch {
      // Ignore file read errors and fall back to name lookup below
    }
  }
  return undefined;
}

/** Persist Diagram/List selection into ActiveElementTracker for 4-way XSD focus handoff. */
export function recordSchemaSelectionInTracker(
  tracker: ActiveElementTracker,
  document: vscode.TextDocument,
  elementName: string,
  elementPath: string[],
  typeName: string | undefined,
  source: SchemaSourceLocation | undefined,
): void {
  const uriKey = document.uri.toString();
  if (elementPath.length > 0) {
    tracker.setPath(uriKey, elementPath);
  } else if (typeName || elementName) {
    tracker.setXsdTarget(uriKey, { typeName, elementName });
  }

  const docText = document.getText();
  const isLocal =
    Boolean(source?.fullPath) &&
    path.resolve(source!.fullPath!).toLowerCase() === path.resolve(document.uri.fsPath).toLowerCase();

  let localLine = isLocal && source?.line ? source.line : undefined;
  if (!localLine && source?.fullPath) {
    localLine = findLocalLineForIncludedSymbol(docText, elementPath, source);
  }
  if (!localLine) {
    // Walk deepest-first across elementPath/typeName to find nearest local declaration in this .xsd file
    const candidates = [...elementPath].reverse();
    if (typeName) candidates.unshift(typeName);
    for (const sym of candidates) {
      const escaped = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(`\\bname\\s*=\\s*["']${escaped}["']`).exec(docText);
      if (m) {
        localLine = docText.slice(0, m.index).split('\n').length;
        break;
      }
    }
  }
  if (localLine) {
    tracker.setXsdLine(uriKey, localLine);
    const off = resolveXsdLineOffset(docText, localLine);
    const nodeId = findXmlNodeIdAtOffset(docText, off);
    if (nodeId) tracker.setGridNodeId(uriKey, nodeId);
    if (!isLocal && elementPath.length > 0) {
      tracker.setIncludedAnchor(uriKey, {
        elementPath,
        localLine,
        localGridNodeId: nodeId ?? undefined,
        sourceFile: source?.file,
        sourceLine: source?.line,
      });
    } else {
      tracker.setIncludedAnchor(uriKey, undefined);
    }
  } else {
    tracker.setIncludedAnchor(uriKey, undefined);
  }
}

/** Resolve an `<xs:include>` or `<xs:import>` relative `schemaLocation` to a local file path. */
export function resolveIncludedXsdPath(location: string, baseDir: string): string | undefined {
  if (!location || /^https?:\/\//i.test(location)) return undefined;
  const candidate = path.isAbsolute(location) ? location : path.resolve(baseDir, location);
  return fs.existsSync(candidate) ? candidate : undefined;
}

/** Open an XSD source file at a specific 1-based line (either beside or in active column). */
export async function openXsdSourceFileAtLine(
  file: string,
  line: number,
  fullPath: string | undefined,
  baseDir: string,
  beside: boolean,
): Promise<void> {
  let targetPath = fullPath;
  if (!targetPath || !fs.existsSync(targetPath)) {
    const candidate = path.resolve(baseDir, file);
    if (fs.existsSync(candidate)) targetPath = candidate;
  }
  if (!targetPath || !fs.existsSync(targetPath)) {
    void vscode.window.showWarningMessage(`XSD source file not found: ${file}`);
    return;
  }
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(targetPath));
  const zeroLine = Math.max(0, Math.min(doc.lineCount - 1, (line || 1) - 1));
  const pos = new vscode.Position(zeroLine, 0);
  const editor = await vscode.window.showTextDocument(doc, {
    viewColumn: beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
    selection: new vscode.Range(pos, pos),
  });
  editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
}

/** Replace the active custom editor tab in-place with VS Code's Text Editor at a 1-based line (zero save prompt). */
export async function replaceWithTextEditorAtLine(
  targetPath: string,
  line: number,
  viewColumn: vscode.ViewColumn | undefined,
  replaceInPlace: boolean,
): Promise<void> {
  const targetUri = vscode.Uri.file(targetPath);
  const col = viewColumn ?? vscode.ViewColumn.Active;
  if (replaceInPlace) {
    await vscode.commands.executeCommand('workbench.action.reopenTextEditor');
  }
  let editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.uri.toString() !== targetUri.toString()) {
    const doc = await vscode.workspace.openTextDocument(targetUri);
    editor = await vscode.window.showTextDocument(doc, { viewColumn: col, preview: false });
  }
  const zeroLine = Math.max(0, Math.min(editor.document.lineCount - 1, (line || 1) - 1));
  const lineText = editor.document.lineAt(zeroLine).text;
  const firstNonWs = lineText.search(/\S/);
  const colChar = firstNonWs >= 0 ? (lineText[firstNonWs] === '<' ? firstNonWs + 1 : firstNonWs) : 0;
  const pos = new vscode.Position(zeroLine, colChar);
  const range = new vscode.Range(pos, pos);
  editor.selection = new vscode.Selection(pos, pos);
  editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
}

/** Escape and wrap a safe CSP-protected fallback HTML notice when an XML has no associated XSD. */
export function buildNoSchemaFallbackHtml(xmlFilePath: string): string {
  const safeName = path
    .basename(xmlFilePath)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"></head><body style="padding:24px;font-family:var(--vscode-font-family);color:var(--vscode-foreground);"><p>No XSD schema is associated with <b>${safeName}</b>. Use <b>XML Visual Editor: Load XSD Schema</b> first.</p></body></html>`;
}

/** Build the CSP-hardened HTML shell for the bundled Schema Viewer webview. */
export function buildSchemaViewerHtml(extensionUri: vscode.Uri, webview: vscode.Webview): string {
  return buildBundledWebviewHtml({
    extensionUri,
    webview,
    scriptFile: 'schema-viewer.js',
    styleFile: 'schema-viewer.css',
    rootId: 'schema-viewer-root',
    title: 'XSD Schema Viewer',
    allowInlineStyles: false,
  });
}

/** Create a thin CustomTextEditorProvider wrapper that opens `SchemaViewerPanel` in Diagram or List mode. */
export function createSchemaModeProvider(
  panel: SchemaViewerPanel,
  initialMode: SchemaViewMode,
  viewType: string,
): vscode.CustomTextEditorProvider {
  return {
    resolveCustomTextEditor(
      document: vscode.TextDocument,
      webviewPanel: vscode.WebviewPanel,
      token: vscode.CancellationToken,
    ): void {
      panel.resolveCustomTextEditorWithMode(document, webviewPanel, token, initialMode, viewType);
    },
  };
}

/** Create a thin CustomTextEditorProvider wrapper that opens `GridViewPanel` in read-only XSD mode. */
export function createReadOnlyXsdGridProvider(
  panel: GridViewPanel,
): vscode.CustomTextEditorProvider {
  return {
    resolveCustomTextEditor(
      document: vscode.TextDocument,
      webviewPanel: vscode.WebviewPanel,
      token: vscode.CancellationToken,
    ): void {
      panel.resolveReadOnlyXsdEditor(document, webviewPanel, token);
    },
  };
}

/** Register all XML and XSD custom editor providers (cleanly separating XML vs XSD views). */
export function registerAllCustomEditors(
  context: vscode.ExtensionContext,
  gridViewProvider: GridViewPanel,
  schemaViewerProvider: SchemaViewerPanel,
): void {
  const opts = {
    supportsMultipleEditorsPerDocument: true,
    webviewOptions: { retainContextWhenHidden: true },
  };
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(GridViewPanel.viewType, gridViewProvider, opts),
    vscode.window.registerCustomEditorProvider(
      SchemaViewerPanel.viewType,
      schemaViewerProvider,
      opts,
    ),
    vscode.window.registerCustomEditorProvider(
      SCHEMA_DIAGRAM_VIEW_TYPE,
      createSchemaModeProvider(schemaViewerProvider, 'diagram', SCHEMA_DIAGRAM_VIEW_TYPE),
      opts,
    ),
    vscode.window.registerCustomEditorProvider(
      SCHEMA_LIST_VIEW_TYPE,
      createSchemaModeProvider(schemaViewerProvider, 'list', SCHEMA_LIST_VIEW_TYPE),
      opts,
    ),
    vscode.window.registerCustomEditorProvider(
      XSD_GRID_VIEW_TYPE,
      createReadOnlyXsdGridProvider(gridViewProvider),
      opts,
    ),
  );
}
