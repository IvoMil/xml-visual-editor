import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { resolveBatchInputFiles } from '../services/batch-file-discovery';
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
  getActiveVsCodeThemeKind,
  isExtensionCachePath,
  LAST_BATCH_HTML_DOCS_DIR_KEY,
} from './xsd-html-export-command';
import {
  buildSuggestedHtmlFilename,
  collectDirectChildElements,
  renderStandaloneXsdHtml,
  type HtmlDocExportOptions,
} from './xsd-html-exporter';
import {
  renderBatchHtmlDocsIndex,
  type BatchHtmlDocsIndexEntry,
} from './xsd-html-index-builder';

export interface ResolvedBatchSchemaTarget {
  schemaPath: string;
  schemaFileName: string;
  schemaBaseName: string;
  sourceXmlCount: number;
}

async function expandTree(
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
    await expandTree(engineClient, schemaId, ch, visitedTypes, depth + 1);
  }
}

function promptBatchHtmlDocsOptions(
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
      'xmlVisualEditor.batchHtmlDocsDialog',
      'Batch Export XSD HTML Documentation',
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
      title: 'Batch Export XSD HTML Documentation',
      allowInlineStyles: true,
    });

    panel.onDidDispose(() => finish(undefined));

    panel.webview.onDidReceiveMessage(async (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const msg = raw as HtmlDocsDialogToHostMessage;
      if (msg.type === 'ready') {
        const initMsg: HostToHtmlDocsDialogMessage = { type: 'init', data: initData };
        await panel.webview.postMessage(initMsg);
      } else if (msg.type === 'browseOutputDir') {
        const picked = await vscode.window.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
          defaultUri: initData.batchMode?.defaultOutputDir
            ? vscode.Uri.file(initData.batchMode.defaultOutputDir)
            : undefined,
          openLabel: 'Select Output Folder',
        });
        if (picked && picked[0]) {
          const resp: HostToHtmlDocsDialogMessage = {
            type: 'outputDirSelected',
            path: picked[0].fsPath,
          };
          await panel.webview.postMessage(resp);
        }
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

export interface SkippedBatchXmlFile {
  fileName: string;
  reason: string;
}

/**
 * Deduplicates schema targets from a list of `.xsd` and `.xml` file URIs.
 */
export async function resolveUniqueSchemasFromFiles(
  files: readonly vscode.Uri[],
  schemaService: SchemaService,
): Promise<{
  schemas: ResolvedBatchSchemaTarget[];
  skippedXml: number;
  skippedDetails: SkippedBatchXmlFile[];
}> {
  const byKey = new Map<string, ResolvedBatchSchemaTarget>();
  let skippedXml = 0;
  const skippedDetails: SkippedBatchXmlFile[] = [];

  for (const uri of files) {
    const lower = uri.fsPath.toLowerCase();
    if (lower.endsWith('.xsd')) {
      const key = path.resolve(uri.fsPath).toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, {
          schemaPath: uri.fsPath,
          schemaFileName: path.basename(uri.fsPath),
          schemaBaseName: path.basename(uri.fsPath, path.extname(uri.fsPath)),
          sourceXmlCount: 0,
        });
      }
    } else if (lower.endsWith('.xml')) {
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        const resolved = await schemaService.resolveSchemaFilePathForDocument(doc);
        if (!resolved) {
          skippedXml++;
          const ref =
            typeof schemaService.getDetectedSchemaRef === 'function'
              ? schemaService.getDetectedSchemaRef(doc)
              : null;
          skippedDetails.push({
            fileName: path.basename(uri.fsPath),
            reason: ref
              ? `Schema could not be loaded: ${ref}`
              : 'No XSD schema reference declared',
          });
          continue;
        }
        const key = path.resolve(resolved).toLowerCase();
        const existing = byKey.get(key);
        if (existing) {
          existing.sourceXmlCount++;
        } else {
          byKey.set(key, {
            schemaPath: resolved,
            schemaFileName: path.basename(resolved),
            schemaBaseName: path.basename(resolved, path.extname(resolved)),
            sourceXmlCount: 1,
          });
        }
      } catch (err) {
        skippedXml++;
        skippedDetails.push({
          fileName: path.basename(uri.fsPath),
          reason: err instanceof Error ? err.message : 'Failed to inspect XML file',
        });
      }
    }
  }

  const schemas = Array.from(byKey.values()).sort((a, b) =>
    a.schemaFileName.localeCompare(b.schemaFileName),
  );
  return { schemas, skippedXml, skippedDetails };
}

/**
 * Batch-exports complete standalone offline HTML documentation for all unique
 * schemas resolved from selected `.xsd`/`.xml` files or folders, into a chosen
 * output directory with an optional searchable `index.html` landing page.
 */
export async function exportBatchXsdHtmlDocumentation(
  extensionUri: vscode.Uri,
  engineClient: EngineClient,
  schemaService: SchemaService,
  primaryUri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
  storageState?: vscode.Memento,
  globalStoragePath?: string,
): Promise<void> {
  if (!engineClient.isReady()) {
    void vscode.window.showWarningMessage('XML Visual Editor: Engine is not ready yet.');
    return;
  }

  const discovered = await resolveBatchInputFiles(
    primaryUri,
    selectedUris,
    ['.xsd', '.xml'],
    'Select folder containing XSD or XML files for batch HTML documentation',
  );
  if (!discovered) return;
  if (discovered.files.length === 0) {
    void vscode.window.showInformationMessage(
      'XML Visual Editor: No .xsd or .xml files found in selection.',
    );
    return;
  }

  const { schemas, skippedXml, skippedDetails } = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Resolving schemas across ${discovered.files.length} file(s)...`,
    },
    () => resolveUniqueSchemasFromFiles(discovered.files, schemaService),
  );

  if (schemas.length === 0) {
    const firstHint = skippedDetails[0]
      ? ` (${skippedDetails[0].fileName}: ${skippedDetails[0].reason})`
      : '';
    void vscode.window.showWarningMessage(
      `XML Visual Editor: No XSD schemas could be resolved from the selected files${firstHint}.`,
    );
    return;
  }

  const configuredTheme = normalizeDiagramThemeId(
    vscode.workspace
      .getConfiguration('xmlVisualEditor', null)
      .get<string>('schemaViewer.diagramTheme', 'auto'),
  );
  const activeThemeKind = getActiveVsCodeThemeKind();
  const cfgDensity = vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<string>('schemaViewer.htmlDocsDensity', 'comfortable');
  const savedDensity = storageState?.get<string>('xve.htmlDocs.lastDensity');
  const defaultLayoutDensity: 'comfortable' | 'compact' =
    (savedDensity ?? cfgDensity) === 'compact' ? 'compact' : 'comfortable';
  const savedBatchDir = storageState?.get<string>(LAST_BATCH_HTML_DOCS_DIR_KEY);
  const wsDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const fallbackBase = isExtensionCachePath(discovered.baseDir, globalStoragePath)
    ? wsDir || os.homedir()
    : discovered.baseDir;
  const defaultOutputDir =
    savedBatchDir && !isExtensionCachePath(savedBatchDir, globalStoragePath) && fs.existsSync(savedBatchDir)
      ? savedBatchDir
      : path.join(fallbackBase, 'xve-schema-docs');

  const selection = await promptBatchHtmlDocsOptions(extensionUri, {
    schemaFileName: schemas[0].schemaFileName,
    schemaBaseName: schemas[0].schemaBaseName,
    schemaFilePath: discovered.baseDir,
    batchMode: {
      schemaCount: schemas.length,
      sourceFileCount: discovered.files.length,
      defaultOutputDir,
      schemaNames: schemas.map((s) => s.schemaFileName),
      skippedXmlFiles: skippedDetails,
    },
    defaultDiagramTheme: configuredTheme,
    activeVsCodeThemeKind: activeThemeKind,
    defaultScope: 'full',
    defaultIncludeDiagrams: true,
    defaultIncludeChildDiagrams: true,
    defaultLayoutDensity,
  });
  if (!selection) return;
  const chosenDensity: 'comfortable' | 'compact' =
    selection.layoutDensity === 'compact' ? 'compact' : 'comfortable';
  await storageState?.update('xve.htmlDocs.lastDensity', chosenDensity);

  const targetDir = (selection.outputDir || defaultOutputDir).trim();
  await fs.promises.mkdir(targetDir, { recursive: true });
  await storageState?.update(LAST_BATCH_HTML_DOCS_DIR_KEY, targetDir);
  const resolvedTheme = resolveDiagramThemeId(selection.diagramTheme, activeThemeKind);

  const indexEntries: BatchHtmlDocsIndexEntry[] = [];
  const usedNames = new Set<string>();
  let failedCount = 0;

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Exporting ${schemas.length} XSD HTML doc${schemas.length === 1 ? '' : 's'}`,
      cancellable: true,
    },
    async (progress, token) => {
      const inc = 100 / schemas.length;
      for (let i = 0; i < schemas.length; i++) {
        if (token.isCancellationRequested) break;
        const target = schemas[i];
        progress.report({
          increment: inc,
          message: `(${i + 1}/${schemas.length}) ${target.schemaFileName}`,
        });
        try {
          const schemaId = await schemaService.loadSchemaFromFile(target.schemaPath);
          if (!schemaId) {
            failedCount++;
            continue;
          }
          const res = (await engineClient.sendRequest(
            'schema.getGraphOverview',
            { schema_id: schemaId, root_name: '', root_kind: 'element', target_path: [] },
            20000,
          )) as { overview?: SchemaOverview; rootNode?: SchemaElementNode } | null;
          if (!res?.overview || !res.rootNode) {
            failedCount++;
            continue;
          }
          await expandTree(engineClient, schemaId, res.rootNode, new Set<string>());
          const exportOpts: HtmlDocExportOptions = {
            includeDiagrams: selection.includeDiagrams,
            includeChildDiagrams: selection.includeDiagrams && selection.includeChildDiagrams,
            diagramTheme: resolvedTheme,
            scope: 'full',
            layoutDensity: chosenDensity,
            sourceSchemaFile: target.schemaFileName,
          };
          const html = renderStandaloneXsdHtml(res.overview, res.rootNode, exportOpts);
          let fileName = buildSuggestedHtmlFilename(target.schemaBaseName, exportOpts);
          let counter = 2;
          while (usedNames.has(fileName.toLowerCase())) {
            fileName = buildSuggestedHtmlFilename(`${target.schemaBaseName}_${counter++}`, exportOpts);
          }
          usedNames.add(fileName.toLowerCase());

          await fs.promises.writeFile(path.join(targetDir, fileName), html, 'utf8');
          const listEntries = res.overview.listEntries ?? [];
          const elementCount = listEntries.filter((e) => e.kind === 'element').length;
          const typeCount = listEntries.filter(
            (e) => e.kind === 'complexType' || e.kind === 'simpleType',
          ).length;

          indexEntries.push({
            schemaFileName: target.schemaFileName,
            outputFileName: fileName,
            title: res.overview.title || target.schemaFileName,
            targetNamespace: res.overview.targetNamespace || '',
            elementCount,
            typeCount,
            sourceXmlCount: target.sourceXmlCount,
          });
        } catch {
          failedCount++;
        }
      }
    },
  );

  let indexPath: string | undefined;
  if (selection.generateIndex !== false && indexEntries.length > 0) {
    indexPath = path.join(targetDir, 'index.html');
    await fs.promises.writeFile(
      indexPath,
      renderBatchHtmlDocsIndex(indexEntries, resolvedTheme),
      'utf8',
    );
  }

  const skippedNote = skippedXml > 0 ? ` (${skippedXml} XML without schema skipped)` : '';
  const failNote = failedCount > 0 ? `, ${failedCount} failed` : '';
  const msg = `Exported ${indexEntries.length} XSD HTML doc${indexEntries.length === 1 ? '' : 's'} to ${targetDir}${failNote}${skippedNote}.`;
  const buttons = indexPath ? ['Open index.html', 'Open Folder'] : ['Open Folder'];
  const choice = await vscode.window.showInformationMessage(msg, ...buttons);
  if (choice === 'Open index.html' && indexPath) {
    await vscode.env.openExternal(vscode.Uri.file(indexPath));
  } else if (choice === 'Open Folder') {
    await vscode.env.openExternal(vscode.Uri.file(targetDir));
  }
}
