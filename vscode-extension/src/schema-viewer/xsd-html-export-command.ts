import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import type {
  HostToHtmlDocsDialogMessage,
  HtmlDocsDialogInitData,
  HtmlDocsDialogSelection,
  HtmlDocsDialogToHostMessage,
} from '../shared-protocol/html-docs-dialog-protocol';
import type {
  SchemaAttributeInfo,
  SchemaCompositorNode,
  SchemaElementNode,
  SchemaOverview,
} from '../shared-protocol/schema-viewer-protocol';
import {
  normalizeDiagramThemeId,
  resolveDiagramThemeId,
} from './model/diagram-theme-palette';
import {
  buildSuggestedHtmlFilename,
  collectDirectChildElements,
  renderStandaloneXsdHtml,
  type HtmlDocExportOptions,
  type PartialExportContext,
} from './xsd-html-exporter';

async function expandNodeTreeRecursively(
  engineClient: EngineClient,
  schemaId: string,
  node: SchemaElementNode,
  visitedTypes: Set<string>,
  depth = 0,
): Promise<void> {
  if (depth > 5 || node.isRecursive) return;
  if (!node.compositor && node.hasChildren) {
    if (node.typeName && visitedTypes.has(node.typeName)) return;
    if (node.typeName) visitedTypes.add(node.typeName);
    try {
      const resp = (await engineClient.sendRequest(
        'schema.expandGraphNode',
        {
          schema_id: schemaId,
          node_id: node.id,
          element_name: node.name,
          type_name: node.typeName ?? '',
          ancestor_types: Array.from(visitedTypes),
        },
        15000,
      )) as {
        compositor?: SchemaCompositorNode;
        attributes?: SchemaAttributeInfo[];
        enclosureTypeName?: string;
      } | null;
      if (resp?.compositor) node.compositor = resp.compositor;
      if (resp?.attributes && (!node.attributes || node.attributes.length === 0)) {
        node.attributes = resp.attributes;
      }
      if (resp?.enclosureTypeName) node.enclosureTypeName = resp.enclosureTypeName;
    } catch {
      return;
    }
  } else if (node.typeName) {
    visitedTypes.add(node.typeName);
  }
  for (const ch of collectDirectChildElements(node)) {
    await expandNodeTreeRecursively(engineClient, schemaId, ch, visitedTypes, depth + 1);
  }
}

function findNodeByPath(root: SchemaElementNode, elementPath: string[]): SchemaElementNode | undefined {
  if (elementPath.length === 0) return root;
  const targetName = elementPath[elementPath.length - 1];
  const queue: SchemaElementNode[] = [root];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.name === targetName && cur !== root) return cur;
    for (const ch of collectDirectChildElements(cur)) queue.push(ch);
  }
  return undefined;
}

export function getActiveVsCodeThemeKind(): 'light' | 'dark' | 'highContrast' | 'highContrastLight' {
  const k = vscode.window.activeColorTheme?.kind;
  if (k === vscode.ColorThemeKind.Dark) return 'dark';
  if (k === vscode.ColorThemeKind.HighContrast) return 'highContrast';
  if (k === vscode.ColorThemeKind.HighContrastLight) return 'highContrastLight';
  return 'light';
}

function promptHtmlDocsExportOptions(
  extensionUri: vscode.Uri,
  initData: HtmlDocsDialogInitData,
): Promise<HtmlDocsDialogSelection | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: HtmlDocsDialogSelection | undefined): void => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const panel = vscode.window.createWebviewPanel(
      'xmlVisualEditor.htmlDocsDialog',
      `Export XSD HTML Docs — ${initData.schemaFileName}`,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist', 'webviews')],
      },
    );

    panel.webview.html = buildBundledWebviewHtml({
      extensionUri,
      webview: panel.webview,
      scriptFile: 'html-docs-dialog.js',
      styleFile: 'html-docs-dialog.css',
      rootId: 'html-docs-dialog-root',
      title: 'Export XSD HTML Documentation',
      allowInlineStyles: true,
    });

    panel.onDidDispose(() => finish(undefined));

    panel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const msg = raw as HtmlDocsDialogToHostMessage;
      if (msg.type === 'ready') {
        const initMsg: HostToHtmlDocsDialogMessage = { type: 'init', data: initData };
        void panel.webview.postMessage(initMsg);
      } else if (msg.type === 'cancel') {
        finish(undefined);
        panel.dispose();
      } else if (msg.type === 'submit') {
        finish(msg.selection);
        panel.dispose();
      }
    });
  });
}

export const LAST_HTML_DOCS_DIR_KEY = 'xve.htmlDocs.lastExportDir';
export const LAST_BATCH_HTML_DOCS_DIR_KEY = 'xve.htmlDocs.lastBatchExportDir';
export const LAST_HTML_DOCS_DENSITY_KEY = 'xve.htmlDocs.lastDensity';

/** Returns true when `targetPath` points inside VS Code extension storage or a `schema-cache` folder. */
export function isExtensionCachePath(targetPath: string, globalStoragePath?: string): boolean {
  if (!targetPath) return false;
  const norm = path.resolve(targetPath).toLowerCase();
  if (globalStoragePath) {
    const storageNorm = path.resolve(globalStoragePath).toLowerCase();
    if (norm === storageNorm || norm.startsWith(storageNorm + path.sep)) return true;
  }
  return norm.split(path.sep).includes('schema-cache');
}

/** Resolves the default directory for HTML/SVG export, remembering the last user choice and skipping cache dirs. */
export function resolveDefaultHtmlDocsDir(
  state?: vscode.Memento,
  schemaPath?: string,
  workspaceFallbackDir?: string,
  globalStoragePath?: string,
  storageKey = LAST_HTML_DOCS_DIR_KEY,
): string | undefined {
  const saved = state?.get<string>(storageKey);
  if (saved && !isExtensionCachePath(saved, globalStoragePath) && fs.existsSync(saved)) {
    return saved;
  }
  if (schemaPath) {
    const schemaDir = path.dirname(schemaPath);
    if (!isExtensionCachePath(schemaDir, globalStoragePath)) return schemaDir;
  }
  return workspaceFallbackDir || os.homedir();
}

export async function exportXsdHtmlDocumentation(
  extensionUri: vscode.Uri,
  engineClient: EngineClient,
  schemaService: SchemaService,
  argUri?: vscode.Uri,
  knownSchemaId?: string,
  knownSchemaPath?: string,
  partialContext?: PartialExportContext,
  storageState?: vscode.Memento,
  globalStoragePath?: string,
): Promise<void> {
  if (!engineClient.isReady()) {
    void vscode.window.showWarningMessage('XML engine is not ready yet.');
    return;
  }

  let schemaPath = knownSchemaPath;
  let schemaId = knownSchemaId;
  if (!schemaId) {
    const uri =
      argUri ??
      vscode.window.activeTextEditor?.document.uri ??
      (vscode.window.tabGroups.activeTabGroup.activeTab?.input as { uri?: vscode.Uri } | undefined)?.uri;
    if (!uri) {
      void vscode.window.showWarningMessage('Open or select an XSD (or schema-linked XML) file first.');
      return;
    }
    if (uri.fsPath.toLowerCase().endsWith('.xsd')) {
      schemaPath = uri.fsPath;
      schemaId = await schemaService.loadSchemaFromFile(schemaPath);
    } else {
      const doc = await vscode.workspace.openTextDocument(uri);
      schemaPath = await schemaService.resolveSchemaFilePathForDocument(doc);
      if (schemaPath) schemaId = await schemaService.loadSchemaFromFile(schemaPath);
    }
  }
  if (!schemaId) {
    void vscode.window.showWarningMessage('Could not load an XSD schema for HTML documentation export.');
    return;
  }

  const schemaFileName = schemaPath ? path.basename(schemaPath) : 'schema.xsd';
  const baseName = schemaPath ? path.basename(schemaPath, path.extname(schemaPath)) : 'schema';
  const configuredTheme = normalizeDiagramThemeId(
    vscode.workspace
      .getConfiguration('xmlVisualEditor', null)
      .get<string>('schemaViewer.diagramTheme', 'auto'),
  );
  const activeThemeKind = getActiveVsCodeThemeKind();
  const hasSubtree = Boolean(partialContext && partialContext.elementPath.length > 1);
  const cfgDensity = vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<string>('schemaViewer.htmlDocsDensity', 'comfortable');
  const savedDensity = storageState?.get<string>(LAST_HTML_DOCS_DENSITY_KEY);
  const defaultLayoutDensity: 'comfortable' | 'compact' =
    (savedDensity ?? cfgDensity) === 'compact' ? 'compact' : 'comfortable';

  const selection = await promptHtmlDocsExportOptions(extensionUri, {
    schemaFileName,
    schemaBaseName: baseName,
    schemaFilePath: schemaPath ?? schemaFileName,
    partialContext: hasSubtree ? partialContext : undefined,
    defaultDiagramTheme: configuredTheme,
    activeVsCodeThemeKind: activeThemeKind,
    defaultScope: hasSubtree ? 'subtree' : 'full',
    defaultIncludeDiagrams: true,
    defaultIncludeChildDiagrams: true,
    defaultLayoutDensity,
  });
  if (!selection) return;
  const chosenDensity: 'comfortable' | 'compact' =
    selection.layoutDensity === 'compact' ? 'compact' : 'comfortable';
  await storageState?.update(LAST_HTML_DOCS_DENSITY_KEY, chosenDensity);

  const resolvedTheme = resolveDiagramThemeId(selection.diagramTheme, activeThemeKind);
  const scope = hasSubtree ? selection.scope : 'full';
  const targetPath = scope === 'subtree' && partialContext ? partialContext.elementPath : [];
  const res = (await engineClient.sendRequest(
    'schema.getGraphOverview',
    { schema_id: schemaId, root_name: '', root_kind: 'element', target_path: targetPath },
    20000,
  )) as { overview?: SchemaOverview; rootNode?: SchemaElementNode; error?: string } | null;

  if (!res?.overview || !res.rootNode) {
    void vscode.window.showWarningMessage(`HTML export failed: ${res?.error || 'No schema overview returned.'}`);
    return;
  }

  let docRoot = res.rootNode;
  if (scope === 'subtree' && partialContext) {
    const found = findNodeByPath(res.rootNode, partialContext.elementPath);
    if (found) docRoot = found;
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `Generating XSD HTML documentation for ${docRoot.name}...` },
    async () => {
      await expandNodeTreeRecursively(engineClient, schemaId, docRoot, new Set<string>());
    },
  );

  const exportOpts: HtmlDocExportOptions = {
    includeDiagrams: selection.includeDiagrams,
    includeChildDiagrams: selection.includeDiagrams && selection.includeChildDiagrams,
    diagramTheme: resolvedTheme,
    scope,
    layoutDensity: chosenDensity,
    parentXPath: scope === 'subtree' && partialContext ? `/${partialContext.elementPath.join('/')}` : undefined,
    sourceSchemaFile:
      (scope === 'subtree' ? partialContext?.sourceFile ?? docRoot.source?.file : undefined) ??
      (schemaPath ? path.basename(schemaPath) : undefined),
    sourceSchemaLine: scope === 'subtree' ? partialContext?.sourceLine ?? docRoot.source?.line : undefined,
  };

  const html = renderStandaloneXsdHtml(res.overview, docRoot, exportOpts);
  const defaultFileName = buildSuggestedHtmlFilename(baseName, exportOpts, docRoot.name);
  const wsDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const defaultDir = resolveDefaultHtmlDocsDir(
    storageState,
    schemaPath,
    wsDir,
    globalStoragePath,
    LAST_HTML_DOCS_DIR_KEY,
  );
  const htmlFilters: Record<string, string[]> = {};
  htmlFilters['HTML Documentation'] = ['html', 'htm'];

  const target = await vscode.window.showSaveDialog({
    defaultUri: defaultDir ? vscode.Uri.file(path.join(defaultDir, defaultFileName)) : undefined,
    filters: htmlFilters,
    saveLabel: 'Export HTML Documentation',
    title: `Export XSD Documentation (${res.overview.title})`,
  });
  if (!target) return;

  await fs.promises.writeFile(target.fsPath, html, 'utf8');
  await storageState?.update(LAST_HTML_DOCS_DIR_KEY, path.dirname(target.fsPath));
  const choice = await vscode.window.showInformationMessage(
    `Exported standalone XSD documentation to ${path.basename(target.fsPath)}.`,
    'Open in Browser',
    'Open in VS Code',
  );
  if (choice === 'Open in Browser') {
    await vscode.env.openExternal(target);
  } else if (choice === 'Open in VS Code') {
    const doc = await vscode.workspace.openTextDocument(target);
    await vscode.window.showTextDocument(doc);
  }
}
