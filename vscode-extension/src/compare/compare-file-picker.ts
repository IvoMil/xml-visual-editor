import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import type { GridTreeNodeData } from '../grid-view/grid-view-types';
import {
  DEFAULT_XML_COMPARE_SETTINGS,
  type XmlCompareSettings,
} from '../shared-protocol/compare-protocol';

const execFileAsync = promisify(execFile);
const SETTINGS_STATE_KEY = 'xve.compare.settings.v1';
const RECENT_COMPARE_KEY = 'xve.compare.recentFiles.v1';

export interface CompareSide {
  kind: 'document' | 'readonly';
  uri?: vscode.Uri;
  label: string;
  staticContent?: string;
}

export function loadCompareSettings(context: vscode.ExtensionContext): XmlCompareSettings {
  const saved = context.globalState.get<Partial<XmlCompareSettings>>(SETTINGS_STATE_KEY, {});
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
  const cfgDefaultView = cfg.get<'grid' | 'text'>('compare.defaultView');
  const cfgShowBefore = cfg.get<boolean>('compare.showSettingsBeforeCompare');
  return {
    ...DEFAULT_XML_COMPARE_SETTINGS,
    ...saved,
    viewMode: saved.viewMode ?? cfgDefaultView ?? DEFAULT_XML_COMPARE_SETTINGS.viewMode,
    showSettingsBeforeCompare:
      cfgShowBefore ??
      saved.showSettingsBeforeCompare ??
      DEFAULT_XML_COMPARE_SETTINGS.showSettingsBeforeCompare,
  };
}

export async function saveCompareSettings(
  context: vscode.ExtensionContext,
  settings: XmlCompareSettings,
): Promise<void> {
  await context.globalState.update(SETTINGS_STATE_KEY, settings);
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
  await cfg.update('compare.defaultView', settings.viewMode, vscode.ConfigurationTarget.Global);
  await cfg.update(
    'compare.showSettingsBeforeCompare',
    settings.showSettingsBeforeCompare,
    vscode.ConfigurationTarget.Global,
  );
}

export async function recordRecentCompareFile(
  context: vscode.ExtensionContext,
  fsPath: string,
): Promise<void> {
  const prev = context.globalState.get<string[]>(RECENT_COMPARE_KEY, []);
  const next = [fsPath, ...prev.filter((p) => p.toLowerCase() !== fsPath.toLowerCase())].slice(0, 6);
  await context.globalState.update(RECENT_COMPARE_KEY, next);
}

export function collectOpenXmlUris(excludeUri: vscode.Uri): vscode.Uri[] {
  const seen = new Set<string>([excludeUri.toString()]);
  const out: vscode.Uri[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const input = tab.input as { uri?: vscode.Uri } | undefined;
      const u = input?.uri;
      if (!u || seen.has(u.toString())) continue;
      const ext = path.extname(u.fsPath || u.path).toLowerCase();
      if (ext === '.xml' || ext === '.xsd' || u.scheme === 'untitled') {
        seen.add(u.toString());
        out.push(u);
      }
    }
  }
  return out;
}

export function resolveActiveCompareUri(argUri?: vscode.Uri): vscode.Uri | undefined {
  if (argUri && (argUri.scheme === 'file' || argUri.scheme === 'untitled')) return argUri;
  const active = vscode.window.activeTextEditor;
  if (active && (active.document.languageId === 'xml' || active.document.uri.fsPath.endsWith('.xml'))) {
    return active.document.uri;
  }
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = tab?.input as { uri?: vscode.Uri } | undefined;
  return input?.uri;
}

export async function readGitHeadContent(filePath: string): Promise<string> {
  const cwd = path.dirname(filePath);
  const { stdout: topLevelRaw } = await execFileAsync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    maxBuffer: 1024 * 1024,
  });
  const repoRoot = topLevelRaw.trim();
  const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
  const { stdout } = await execFileAsync('git', ['show', `HEAD:${relPath}`], {
    cwd: repoRoot,
    maxBuffer: 25 * 1024 * 1024,
  });
  return stdout;
}

export async function readSideText(side: CompareSide): Promise<string> {
  if (side.kind === 'readonly' || !side.uri) {
    return side.staticContent ?? '';
  }
  const openDoc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === side.uri?.toString());
  if (openDoc) return openDoc.getText();
  const doc = await vscode.workspace.openTextDocument(side.uri);
  return doc.getText();
}

interface ComparePickItem extends vscode.QuickPickItem {
  action?: 'open-window' | 'browse' | 'git-head' | 'recent';
  uri?: vscode.Uri;
}

export async function pickCompareTarget(
  context: vscode.ExtensionContext,
  activeUri: vscode.Uri,
): Promise<{ kind: 'git-head' } | { kind: 'file'; uri: vscode.Uri } | undefined> {
  const openUris = collectOpenXmlUris(activeUri);
  const recentPaths = context.globalState
    .get<string[]>(RECENT_COMPARE_KEY, [])
    .filter((p) => p.toLowerCase() !== activeUri.fsPath.toLowerCase() && fs.existsSync(p));

  const items: ComparePickItem[] = [];
  if (openUris.length > 0) {
    items.push({ label: 'Other Open XML Windows', kind: vscode.QuickPickItemKind.Separator });
    for (const u of openUris) {
      items.push({
        label: `$(file-code) ${path.basename(u.fsPath || u.path)}`,
        description: u.scheme === 'file' ? path.dirname(u.fsPath) : u.scheme,
        detail: 'Open editor window',
        action: 'open-window',
        uri: u,
      });
    }
  }

  items.push({ label: 'Choose File', kind: vscode.QuickPickItemKind.Separator });
  items.push({
    label: '$(folder-opened) Browse file on disk…',
    description: 'Select an XML or XSD file from disk',
    action: 'browse',
  });
  if (activeUri.scheme === 'file') {
    items.push({
      label: '$(git-compare) Compare against Git HEAD',
      description: `Compare ${path.basename(activeUri.fsPath)} with HEAD revision`,
      action: 'git-head',
    });
  }

  if (recentPaths.length > 0) {
    items.push({ label: 'Recent Compare Files', kind: vscode.QuickPickItemKind.Separator });
    for (const p of recentPaths) {
      items.push({
        label: `$(history) ${path.basename(p)}`,
        description: path.dirname(p),
        action: 'recent',
        uri: vscode.Uri.file(p),
      });
    }
  }

  const picked = await vscode.window.showQuickPick(items, {
    title: `Compare "${path.basename(activeUri.fsPath || activeUri.path)}" with…`,
    placeHolder: 'Choose an open XML window, browse disk, or compare against Git HEAD',
    matchOnDescription: true,
  });
  if (!picked?.action) return undefined;
  if (picked.action === 'git-head') return { kind: 'git-head' };

  let targetUri = picked.uri;
  if (picked.action === 'browse') {
    const xmlFilters: Record<string, string[]> = {};
    xmlFilters['XML Files'] = ['xml', 'xsd'];
    const chosen = await vscode.window.showOpenDialog({
      canSelectMany: false,
      defaultUri: activeUri.scheme === 'file' ? vscode.Uri.file(path.dirname(activeUri.fsPath)) : undefined,
      filters: xmlFilters,
      openLabel: 'Compare With XML File',
    });
    targetUri = chosen?.[0];
  }
  if (!targetUri) return undefined;
  if (targetUri.scheme === 'file') await recordRecentCompareFile(context, targetUri.fsPath);
  return { kind: 'file', uri: targetUri };
}

export function buildCompareHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview
    .asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webviews', 'compare-view.js'))
    .toString();
  const styleUri = webview
    .asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webviews', 'compare-view.css'))
    .toString();
  const csp = `default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource}; font-src ${webview.cspSource};`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>XML Compare</title>
</head>
<body>
  <div id="root"></div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
}

export async function fetchCompareGridTree(
  engineClient: EngineClient,
  xml: string,
): Promise<GridTreeNodeData | undefined> {
  if (!xml.trim()) return undefined;
  let docId: string | undefined;
  try {
    const opened = (await engineClient.sendRequest(
      'document.openFromString',
      { content: xml },
      15000,
    )) as { doc_id?: string } | null;
    docId = opened?.doc_id;
    if (!docId) return undefined;
    const tree = (await engineClient.sendRequest(
      'gridView.getTreeData',
      { documentId: docId },
      15000,
    )) as GridTreeNodeData | null;
    return tree ?? undefined;
  } catch {
    return undefined;
  } finally {
    if (docId) {
      void engineClient.sendRequest('document.close', { doc_id: docId }, 5000).catch(() => undefined);
    }
  }
}

export async function replaceDocumentContent(
  uri: vscode.Uri,
  nextContent: string,
): Promise<string | null> {
  const doc = await vscode.workspace.openTextDocument(uri);
  const prev = doc.getText();
  const fullRange = new vscode.Range(doc.positionAt(0), doc.positionAt(prev.length));
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, fullRange, nextContent);
  const ok = await vscode.workspace.applyEdit(edit);
  return ok ? prev : null;
}

export function sideDisplayPath(side: CompareSide): string {
  if (side.uri && side.uri.scheme === 'file') return side.uri.fsPath;
  return side.label;
}
