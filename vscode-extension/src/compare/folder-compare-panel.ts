import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { GridViewPanel } from '../grid-view/grid-view-panel';
import type {
  FolderCompareEntry,
  FolderCompareOptions,
  FolderCompareState,
  FolderCompareToHostMessage,
  FolderSyncPlanItem,
  HostToFolderCompareMessage,
} from '../shared-protocol/folder-compare-protocol';
import { DEFAULT_FOLDER_COMPARE_OPTIONS } from '../shared-protocol/folder-compare-protocol';
import { buildBundledWebviewHtml } from '../shared/webview-html';
import { CompareViewSession } from './compare-view-panel';
import {
  buildFolderCompareCsvReport,
  buildFolderCompareHtmlReport,
  scanFolderComparisonDetailed,
} from './folder-compare-scanner';

interface CompareRpcCountResult {
  success?: boolean;
  error?: string;
  diffs?: unknown[];
}

export class FolderComparePanel {
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private leftDir: string;
  private rightDir: string;
  private options: FolderCompareOptions = { ...DEFAULT_FOLDER_COMPARE_OPTIONS };
  private entries: FolderCompareEntry[] = [];
  private scanGen = 0;
  private cancelledGen = 0;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    leftDir: string,
    rightDir: string,
  ) {
    this.leftDir = leftDir;
    this.rightDir = rightDir;

    this.panel = vscode.window.createWebviewPanel(
      'xve.folderCompare',
      `Folder Compare: ${path.basename(leftDir) || 'Left'} ↔ ${path.basename(rightDir) || 'Right'}`,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist', 'webviews')],
      },
    );
    this.panel.webview.html = buildBundledWebviewHtml({
      extensionUri: context.extensionUri,
      webview: this.panel.webview,
      scriptFile: 'folder-compare.js',
      styleFile: 'folder-compare.css',
      rootId: 'root',
      title: 'XML Folder Semantic Compare',
      allowInlineStyles: true,
    });

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((msg: FolderCompareToHostMessage) => {
        void this.handleMessage(msg);
      }),
      this.panel.onDidDispose(() => this.dispose()),
    );
  }

  private post(msg: HostToFolderCompareMessage): void {
    void this.panel.webview.postMessage(msg);
  }

  private postState(extra: Partial<FolderCompareState> = {}): void {
    this.post({
      type: 'setState',
      state: {
        leftDir: this.leftDir,
        rightDir: this.rightDir,
        options: this.options,
        scanning: false,
        entries: this.entries,
        totalScanned: this.entries.length,
        ...extra,
      },
    });
  }

  private async handleMessage(msg: FolderCompareToHostMessage): Promise<void> {
    switch (msg.type) {
      case 'ready':
        this.postState({ progressText: 'Ready — click Compare to scan folders.' });
        break;
      case 'browseDir':
        await this.handleBrowse(msg.side);
        break;
      case 'swapDirs':
        [this.leftDir, this.rightDir] = [this.rightDir, this.leftDir];
        this.entries = [];
        this.updateTitle();
        this.postState({ entries: [], progressText: 'Folders swapped — click Compare to scan.' });
        break;
      case 'updateOptions':
        this.options = msg.options;
        this.postState();
        break;
      case 'runCompare':
        this.leftDir = msg.leftDir.trim();
        this.rightDir = msg.rightDir.trim();
        this.options = msg.options;
        this.updateTitle();
        await this.runScan();
        break;
      case 'abortCompare':
        this.cancelledGen = this.scanGen;
        this.post({ type: 'setProgress', text: 'Stopping comparison…' });
        break;
      case 'openFileCompare':
        this.handleOpenFileCompare(msg.relPath, msg.mode);
        break;
      case 'viewFile':
        await this.handleOpenFile(msg.side, msg.relPath, false);
        break;
      case 'editFile':
        await this.handleOpenFile(msg.side, msg.relPath, true);
        break;
      case 'renameFile':
        await this.handleRenameFile(msg.side, msg.relPath);
        break;
      case 'revealFile':
        await this.handleRevealFile(msg.side, msg.relPath);
        break;
      case 'deleteFiles':
        await this.handleDeleteFiles(msg.side, msg.relPaths);
        break;
      case 'copySingle':
        await this.handleCopySingle(msg.relPath, msg.direction);
        break;
      case 'synchronize':
        await this.handleSynchronize(msg.plan);
        break;
      case 'exportReport':
        await this.handleExportReport(msg.format);
        break;
    }
  }

  private updateTitle(): void {
    this.panel.title = `Folder Compare: ${path.basename(this.leftDir) || 'Left'} ↔ ${path.basename(this.rightDir) || 'Right'}`;
  }

  private async handleBrowse(side: 'left' | 'right'): Promise<void> {
    const cur = side === 'left' ? this.leftDir : this.rightDir;
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      defaultUri: cur && fs.existsSync(cur) ? vscode.Uri.file(cur) : undefined,
      openLabel: side === 'left' ? 'Select Left Folder' : 'Select Right Folder',
    });
    if (!picked || picked.length === 0) return;
    if (side === 'left') this.leftDir = picked[0].fsPath;
    else this.rightDir = picked[0].fsPath;
    this.updateTitle();
    this.postState();
  }

  private async runScan(): Promise<void> {
    if (!this.leftDir || !this.rightDir) {
      this.postState({ error: 'Select both Left and Right folders first.' });
      return;
    }
    if (!fs.existsSync(this.leftDir) || !fs.existsSync(this.rightDir)) {
      this.postState({ error: 'One or both selected folders do not exist on disk.' });
      return;
    }

    const gen = ++this.scanGen;
    this.postState({ scanning: true, aborted: false, progressText: 'Scanning folders…', error: undefined });

    try {
      const semanticCallback = this.engineClient.isReady()
        ? async (
            leftXml: string,
            rightXml: string,
            opts: FolderCompareOptions,
          ): Promise<{ success: boolean; diffCount: number; error?: string }> => {
            const res = (await this.engineClient.sendRequest(
              'xml.compare',
              {
                leftXml,
                rightXml,
                options: {
                  whitespaceMode: opts.whitespaceMode,
                  ignoreComments: opts.ignoreComments,
                  ignoreAttributeOrder: opts.ignoreAttributeOrder,
                  ignoreCase: false,
                  preserveNodeNameCase: true,
                  ignoreNamespace: false,
                  ignorePrefixes: true,
                  ignoreChildOrder: false,
                  resolveEntities: true,
                  ignoreText: false,
                  ignoreDepth: false,
                  ignoreAttributes: false,
                  ignoreCData: false,
                  ignorePI: true,
                  ignoreDoctype: false,
                  ignoreXmlDeclaration: false,
                },
              },
              20000,
            )) as CompareRpcCountResult | null;
            return {
              success: Boolean(res?.success),
              diffCount: res?.diffs?.length ?? 0,
              error: res?.error,
            };
          }
        : undefined;

      const result = await scanFolderComparisonDetailed(
        this.leftDir,
        this.rightDir,
        this.options,
        semanticCallback,
        (text) => {
          if (this.scanGen === gen) this.post({ type: 'setProgress', text });
        },
        () => this.scanGen !== gen || this.cancelledGen === gen,
      );
      if (this.scanGen !== gen) return;
      this.entries = result.entries;
      this.postState({
        scanning: false,
        aborted: result.aborted,
        entries: result.entries,
        totalScanned: result.totalFound,
        progressText: result.aborted
          ? `Stopped at ${result.entries.length} / ${result.totalFound} file(s)`
          : undefined,
      });
    } catch (err) {
      if (this.scanGen !== gen) return;
      this.postState({
        scanning: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private resolveSidePath(side: 'left' | 'right', relPath: string): string | undefined {
    const entry = this.entries.find((e) => e.relPath === relPath);
    const p = side === 'left' ? entry?.leftPath : entry?.rightPath;
    return p && fs.existsSync(p) ? p : undefined;
  }

  private handleOpenFileCompare(relPath: string, mode: 'grid' | 'text'): void {
    const leftPath = this.resolveSidePath('left', relPath);
    const rightPath = this.resolveSidePath('right', relPath);
    if (!leftPath || !rightPath) return;
    new CompareViewSession(
      this.context,
      this.engineClient,
      { kind: 'document', uri: vscode.Uri.file(leftPath), label: path.basename(leftPath) },
      { kind: 'document', uri: vscode.Uri.file(rightPath), label: path.basename(rightPath) },
      {
        viewMode: mode,
        skipSettingsModal: true,
        settingsPatch: {
          ignoreComments: this.options.ignoreComments,
          ignoreAttributeOrder: this.options.ignoreAttributeOrder,
          whitespaceMode: this.options.whitespaceMode,
          textualOnly: this.options.compareAsText && mode === 'text',
        },
      },
    );
  }

  private async handleOpenFile(side: 'left' | 'right', relPath: string, editMode: boolean): Promise<void> {
    const targetPath = this.resolveSidePath(side, relPath);
    if (!targetPath) return;
    const uri = vscode.Uri.file(targetPath);
    if (editMode && targetPath.toLowerCase().endsWith('.xml')) {
      await vscode.commands.executeCommand('vscode.openWith', uri, GridViewPanel.viewType);
      return;
    }
    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc, { preview: !editMode });
  }

  private async handleRenameFile(side: 'left' | 'right', relPath: string): Promise<void> {
    const targetPath = this.resolveSidePath(side, relPath);
    if (!targetPath) return;
    const oldName = path.basename(targetPath);
    const nextName = await vscode.window.showInputBox({
      prompt: `Rename ${side} file`,
      value: oldName,
      validateInput: (v) => (!v.trim() || /[\\/:*?"<>|]/.test(v) ? 'Invalid file name' : null),
    });
    if (!nextName || nextName.trim() === oldName) return;
    const nextPath = path.join(path.dirname(targetPath), nextName.trim());
    await vscode.workspace.fs.rename(vscode.Uri.file(targetPath), vscode.Uri.file(nextPath), { overwrite: false });
    await this.runScan();
  }

  private async handleRevealFile(side: 'left' | 'right', relPath: string): Promise<void> {
    const targetPath = this.resolveSidePath(side, relPath);
    if (!targetPath) return;
    await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(targetPath));
  }

  private async handleDeleteFiles(side: 'left' | 'right' | 'both', relPaths: string[]): Promise<void> {
    const targets: string[] = [];
    for (const rel of relPaths) {
      if (side === 'left' || side === 'both') {
        const p = this.resolveSidePath('left', rel);
        if (p) targets.push(p);
      }
      if (side === 'right' || side === 'both') {
        const p = this.resolveSidePath('right', rel);
        if (p) targets.push(p);
      }
    }
    if (targets.length === 0) return;
    const label = side === 'both' ? 'on BOTH sides' : `on the ${side} side`;
    const ans = await vscode.window.showWarningMessage(
      `Move ${targets.length} file(s) ${label} to Recycle Bin / Trash?`,
      { modal: true },
      'Delete',
    );
    if (ans !== 'Delete') return;
    for (const p of targets) {
      await vscode.workspace.fs.delete(vscode.Uri.file(p), { useTrash: true });
    }
    await this.runScan();
  }

  private async copyRelFile(relPath: string, direction: 'leftToRight' | 'rightToLeft'): Promise<boolean> {
    const src = path.join(direction === 'leftToRight' ? this.leftDir : this.rightDir, relPath);
    const dst = path.join(direction === 'leftToRight' ? this.rightDir : this.leftDir, relPath);
    if (!fs.existsSync(src)) return false;
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(dst)));
    await vscode.workspace.fs.copy(vscode.Uri.file(src), vscode.Uri.file(dst), { overwrite: true });
    return true;
  }

  private async handleCopySingle(relPath: string, direction: 'leftToRight' | 'rightToLeft'): Promise<void> {
    if (await this.copyRelFile(relPath, direction)) {
      void vscode.window.setStatusBarMessage(
        `Copied ${relPath} (${direction === 'leftToRight' ? 'Left → Right' : 'Right → Left'})`,
        3000,
      );
      await this.runScan();
    }
  }

  private async handleSynchronize(plan: FolderSyncPlanItem[]): Promise<void> {
    let copied = 0;
    let deleted = 0;
    for (const item of plan) {
      if (item.action === 'l2r') {
        if (await this.copyRelFile(item.relPath, 'leftToRight')) copied++;
      } else if (item.action === 'r2l') {
        if (await this.copyRelFile(item.relPath, 'rightToLeft')) copied++;
      } else if (item.action === 'delete-right') {
        const p = this.resolveSidePath('right', item.relPath);
        if (p) {
          await vscode.workspace.fs.delete(vscode.Uri.file(p), { useTrash: true });
          deleted++;
        }
      }
    }
    void vscode.window.showInformationMessage(
      `Folder Synchronize complete: ${copied} file(s) copied, ${deleted} file(s) deleted.`,
    );
    await this.runScan();
  }

  private async handleExportReport(format: 'html' | 'csv'): Promise<void> {
    const ext = format === 'html' ? 'html' : 'csv';
    const filters: Record<string, string[]> = {};
    filters[format === 'html' ? 'HTML Report' : 'CSV Report'] = [ext];
    const targetUri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(this.leftDir || process.cwd(), `folder-diff-report.${ext}`)),
      filters,
      saveLabel: `Export ${ext.toUpperCase()} Report`,
    });
    if (!targetUri) return;
    const isDark =
      vscode.window.activeColorTheme?.kind === vscode.ColorThemeKind.Dark ||
      vscode.window.activeColorTheme?.kind === vscode.ColorThemeKind.HighContrast;
    const content =
      format === 'html'
        ? buildFolderCompareHtmlReport(this.leftDir, this.rightDir, this.entries, isDark ? 'dark' : 'light')
        : buildFolderCompareCsvReport(this.leftDir, this.rightDir, this.entries);
    await vscode.workspace.fs.writeFile(targetUri, Buffer.from(content, 'utf8'));
    const open = await vscode.window.showInformationMessage(
      `Folder diff report exported: ${path.basename(targetUri.fsPath)}`,
      'Open Report',
    );
    if (open === 'Open Report') {
      if (format === 'html') void vscode.env.openExternal(targetUri);
      else void vscode.window.showTextDocument(targetUri);
    }
  }

  dispose(): void {
    this.cancelledGen = this.scanGen;
    while (this.disposables.length > 0) this.disposables.pop()?.dispose();
  }
}

export async function launchFolderSemanticCompare(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  primaryUri?: unknown,
  selectedUris?: unknown,
): Promise<void> {
  const candidates: vscode.Uri[] = [];
  if (Array.isArray(selectedUris)) {
    for (const u of selectedUris) {
      if (u && typeof u === 'object' && typeof (u as vscode.Uri).fsPath === 'string') {
        candidates.push(u as vscode.Uri);
      }
    }
  } else if (primaryUri && typeof primaryUri === 'object' && typeof (primaryUri as vscode.Uri).fsPath === 'string') {
    candidates.push(primaryUri as vscode.Uri);
  }

  const dirs = candidates.filter((u) => fs.existsSync(u.fsPath) && fs.statSync(u.fsPath).isDirectory());
  let defaultDir: string | undefined;
  if (dirs.length === 0 && candidates[0]?.fsPath && fs.existsSync(candidates[0].fsPath)) {
    defaultDir = path.dirname(candidates[0].fsPath);
  } else if (!defaultDir && vscode.window.activeTextEditor?.document.uri.scheme === 'file') {
    defaultDir = path.dirname(vscode.window.activeTextEditor.document.uri.fsPath);
  } else if (!defaultDir && vscode.workspace.workspaceFolders?.[0]) {
    defaultDir = vscode.workspace.workspaceFolders[0].uri.fsPath;
  }

  let leftDir = dirs[0]?.fsPath ?? '';
  let rightDir = dirs[1]?.fsPath ?? '';

  if (!leftDir) {
    const pickL = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      defaultUri: defaultDir ? vscode.Uri.file(defaultDir) : undefined,
      openLabel: 'Select Left Folder to Compare',
    });
    if (!pickL || pickL.length === 0) return;
    leftDir = pickL[0].fsPath;
  }

  if (!rightDir) {
    const pickR = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      defaultUri: vscode.Uri.file(path.dirname(leftDir)),
      openLabel: 'Select Right Folder to Compare',
    });
    if (!pickR || pickR.length === 0) return;
    rightDir = pickR[0].fsPath;
  }

  new FolderComparePanel(context, engineClient, leftDir, rightDir);
}
