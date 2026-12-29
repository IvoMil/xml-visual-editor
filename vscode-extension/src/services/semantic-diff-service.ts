import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';

const execFileAsync = promisify(execFile);

export const CANONICAL_DIFF_SCHEME = 'xve-canonical';

interface CanonicalizeRpcResponse {
  success?: boolean;
  content?: string;
  error?: string;
}

/**
 * Virtual read-only document provider powering VS Code's native side-by-side
 * Diff Editor for Semantic XML-Aware Diff (`xve-canonical:` scheme).
 */
export class CanonicalXmlContentProvider implements vscode.TextDocumentContentProvider {
  private readonly store = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;
  private seq = 0;

  registerContent(label: string, content: string): vscode.Uri {
    const safeName = label.replace(/[^\w.-]/g, '_');
    const id = ++this.seq;
    const uri = vscode.Uri.parse(`${CANONICAL_DIFF_SCHEME}:/${id}/${safeName}`);
    this.store.set(uri.toString(), content);
    this.emitter.fire(uri);
    // Keep memory bounded across repeated diffs
    if (this.store.size > 40) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    return uri;
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.store.get(uri.toString()) ?? '';
  }

  dispose(): void {
    this.store.clear();
    this.emitter.dispose();
  }
}

async function canonicalizeWithEngine(
  engineClient: EngineClient,
  content: string,
  ignoreComments: boolean,
): Promise<string> {
  if (!engineClient.isReady()) {
    throw new Error('XML engine is not ready yet.');
  }
  const res = (await engineClient.sendRequest(
    'document.canonicalize',
    {
      content,
      ignore_comments: ignoreComments,
      sort_attributes: true,
      normalize_whitespace: true,
      indent: '  ',
    },
    30000,
  )) as CanonicalizeRpcResponse | null;
  if (!res?.success || res.content == null) {
    throw new Error(res?.error || 'Failed to canonicalize XML document.');
  }
  return res.content;
}

async function readGitHeadContent(filePath: string): Promise<string> {
  const cwd = path.dirname(filePath);
  const { stdout: topLevelRaw } = await execFileAsync(
    'git',
    ['rev-parse', '--show-toplevel'],
    { cwd, maxBuffer: 1024 * 1024 },
  );
  const repoRoot = topLevelRaw.trim();
  const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
  const { stdout } = await execFileAsync('git', ['show', `HEAD:${relPath}`], {
    cwd: repoRoot,
    maxBuffer: 25 * 1024 * 1024,
  });
  return stdout;
}

async function openCanonicalDiff(
  engineClient: EngineClient,
  provider: CanonicalXmlContentProvider,
  leftTitle: string,
  leftXml: string,
  rightTitle: string,
  rightXml: string,
  diffTitle: string,
): Promise<void> {
  const ignoreComments = vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<boolean>('diff.ignoreComments', false);

  const [leftCanon, rightCanon] = await Promise.all([
    canonicalizeWithEngine(engineClient, leftXml, ignoreComments),
    canonicalizeWithEngine(engineClient, rightXml, ignoreComments),
  ]);

  const leftUri = provider.registerContent(leftTitle, leftCanon);
  const rightUri = provider.registerContent(rightTitle, rightCanon);

  if (leftCanon === rightCanon) {
    const choice = await vscode.window.showInformationMessage(
      `Semantic XML Diff: "${leftTitle}" and "${rightTitle}" are semantically identical` +
        (ignoreComments ? ' (ignoring formatting, attribute order, and comments).' : ' (ignoring formatting and attribute order).'),
      'Open Diff Anyway',
    );
    if (choice !== 'Open Diff Anyway') return;
  }

  await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, diffTitle);
}

function resolveActiveXmlUri(argUri?: vscode.Uri): vscode.Uri | undefined {
  if (argUri && argUri.scheme === 'file') return argUri;
  const active = vscode.window.activeTextEditor;
  if (active && active.document.languageId === 'xml') return active.document.uri;
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = tab?.input as { uri?: vscode.Uri } | undefined;
  return input?.uri;
}

export async function runSemanticDiffWithGitHead(
  engineClient: EngineClient,
  provider: CanonicalXmlContentProvider,
  argUri?: vscode.Uri,
): Promise<void> {
  const uri = resolveActiveXmlUri(argUri);
  if (!uri || uri.scheme !== 'file') {
    void vscode.window.showWarningMessage('Open a saved XML file inside a Git repository to compare with HEAD.');
    return;
  }
  const baseName = path.basename(uri.fsPath);
  try {
    const doc = await vscode.workspace.openTextDocument(uri);
    const headXml = await readGitHeadContent(uri.fsPath);
    await openCanonicalDiff(
      engineClient,
      provider,
      `${baseName}.HEAD.xml`,
      headXml,
      `${baseName}.Working.xml`,
      doc.getText(),
      `Semantic XML Diff: ${baseName} (HEAD ↔ Working Tree)`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showWarningMessage(`Semantic XML Diff (Git HEAD) failed: ${message}`);
  }
}

export async function runSemanticDiffWithFile(
  engineClient: EngineClient,
  provider: CanonicalXmlContentProvider,
  argUri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
): Promise<void> {
  let leftUri: vscode.Uri | undefined;
  let rightUri: vscode.Uri | undefined;

  if (Array.isArray(selectedUris) && selectedUris.length >= 2) {
    leftUri = selectedUris[0];
    rightUri = selectedUris[1];
  } else {
    rightUri = resolveActiveXmlUri(argUri);
    if (!rightUri) {
      void vscode.window.showWarningMessage('Open or select an XML file first.');
      return;
    }
    const xmlFilters: Record<string, string[]> = {};
    xmlFilters['XML Files'] = ['xml', 'xsd'];
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      defaultUri: rightUri.scheme === 'file' ? vscode.Uri.file(path.dirname(rightUri.fsPath)) : undefined,
      filters: xmlFilters,
      openLabel: 'Compare With XML File',
    });
    leftUri = picked?.[0];
  }
  if (!leftUri || !rightUri) return;

  try {
    const [leftText, rightText] = await Promise.all([
      leftUri.scheme === 'file'
        ? fs.promises.readFile(leftUri.fsPath, 'utf-8')
        : vscode.workspace.openTextDocument(leftUri).then((d) => d.getText()),
      vscode.workspace.openTextDocument(rightUri).then((d) => d.getText()),
    ]);
    const leftName = path.basename(leftUri.fsPath || leftUri.path);
    const rightName = path.basename(rightUri.fsPath || rightUri.path);
    await openCanonicalDiff(
      engineClient,
      provider,
      leftName,
      leftText,
      rightName,
      rightText,
      `Semantic XML Diff: ${leftName} ↔ ${rightName}`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showWarningMessage(`Semantic XML Diff failed: ${message}`);
  }
}
