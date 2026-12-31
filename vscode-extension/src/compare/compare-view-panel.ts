import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import type {
  CompareDiffItem,
  CompareGridRow,
  CompareSessionState,
  CompareToHostMessage,
  HostToCompareMessage,
  XmlCompareSettings,
} from '../shared-protocol/compare-protocol';
import {
  buildCompareHtml,
  fetchCompareGridTree,
  loadCompareSettings,
  pickCompareTarget,
  readGitHeadContent,
  readSideText,
  replaceDocumentContent,
  resolveActiveCompareUri,
  saveCompareSettings,
  sideDisplayPath,
  type CompareSide,
} from './compare-file-picker';
import { buildCompareCsvReport, buildCompareHtmlReport } from './compare-report-exporter';

interface CompareRpcResult {
  success?: boolean;
  error?: string;
  gridRows?: CompareGridRow[];
  diffs?: CompareDiffItem[];
  leftText?: string;
  rightText?: string;
}

interface MergeRpcResult {
  success?: boolean;
  content?: string;
  error?: string;
}

interface UndoSnapshot {
  uri: vscode.Uri;
  previousContent: string;
}

export class CompareViewSession {
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private settings: XmlCompareSettings;
  private isInitialSetup: boolean;
  private lastDiffs: CompareDiffItem[] = [];
  private undoStack: UndoSnapshot[] = [];
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private isMerging = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly engineClient: EngineClient,
    private left: CompareSide,
    private right: CompareSide,
    overrides?: { viewMode?: 'grid' | 'text'; skipSettingsModal?: boolean; settingsPatch?: Partial<XmlCompareSettings> },
  ) {
    this.settings = { ...loadCompareSettings(context), ...(overrides?.settingsPatch ?? {}) };
    if (overrides?.viewMode) this.settings.viewMode = overrides.viewMode;
    this.isInitialSetup = overrides?.skipSettingsModal ? false : this.settings.showSettingsBeforeCompare;

    this.panel = vscode.window.createWebviewPanel(
      'xve.compareView',
      `Compare: ${left.label} ↔ ${right.label}`,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist', 'webviews')],
      },
    );
    this.panel.webview.html = buildCompareHtml(this.panel.webview, context.extensionUri);

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((msg: CompareToHostMessage) => {
        void this.handleMessage(msg);
      }),
      vscode.workspace.onDidChangeTextDocument((ev) => {
        if (this.isInitialSetup || this.isMerging) return;
        const u = ev.document.uri.toString();
        if (u === this.left.uri?.toString() || u === this.right.uri?.toString()) {
          this.scheduleRefresh();
        }
      }),
      this.panel.onDidDispose(() => this.dispose()),
    );
  }

  private post(msg: HostToCompareMessage): void {
    void this.panel.webview.postMessage(msg);
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      void this.runCompare(-1);
    }, 250);
  }

  private async handleMessage(msg: CompareToHostMessage): Promise<void> {
    switch (msg.type) {
      case 'ready':
        if (this.isInitialSetup) {
          this.post({
            type: 'setState',
            state: this.buildState({
              loading: false,
              showSettingsModal: true,
              isInitialSetup: true,
              gridRows: [],
              diffs: [],
              leftText: '',
              rightText: '',
              activeDiffIndex: -1,
            }),
          });
        } else {
          await this.runCompare(0);
        }
        break;
      case 'cancelInitialSettings':
      case 'done':
        this.panel.dispose();
        break;
      case 'refreshCompare':
        await this.runCompare(0);
        break;
      case 'selectFile':
        await this.handleSelectSideFile(msg.side);
        break;
      case 'swapSides':
        [this.left, this.right] = [this.right, this.left];
        this.panel.title = `Compare: ${this.left.label} ↔ ${this.right.label}`;
        await this.runCompare(0);
        break;
      case 'applySettings':
        this.settings = msg.settings;
        this.isInitialSetup = false;
        await saveCompareSettings(this.context, this.settings);
        await this.runCompare(0);
        break;
      case 'mergeDiff':
        await this.applyMergeBatch([msg.diffIndex], msg.direction);
        break;
      case 'mergeDiffBatch':
        await this.applyMergeBatch(msg.diffIndices, msg.direction);
        break;
      case 'applyTextContent':
        await this.applyDirectTextMerge(msg.targetSide, msg.content);
        break;
      case 'undoMerge':
        await this.applyUndo();
        break;
      case 'exportReport':
        await this.handleExportReport(msg.format);
        break;
    }
  }

  private async handleExportReport(format: 'html' | 'csv'): Promise<void> {
    const ext = format === 'html' ? 'html' : 'csv';
    const baseL = path.basename(this.left.label, path.extname(this.left.label));
    const baseR = path.basename(this.right.label, path.extname(this.right.label));
    const dir = this.left.uri ? path.dirname(this.left.uri.fsPath) : process.cwd();
    const filters: Record<string, string[]> = {};
    filters[format === 'html' ? 'HTML Report' : 'CSV Report'] = [ext];
    const targetUri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(dir, `diff-${baseL}-vs-${baseR}.${ext}`)),
      filters,
      saveLabel: `Export ${ext.toUpperCase()} Report`,
    });
    if (!targetUri) return;
    const meta = {
      leftLabel: this.left.label, rightLabel: this.right.label,
      leftPath: sideDisplayPath(this.left), rightPath: sideDisplayPath(this.right),
      generatedAtIso: new Date().toISOString(), settings: this.settings,
    };
    const isDark = vscode.window.activeColorTheme?.kind === vscode.ColorThemeKind.Dark ||
      vscode.window.activeColorTheme?.kind === vscode.ColorThemeKind.HighContrast;
    const content = format === 'html'
      ? buildCompareHtmlReport(meta, this.lastDiffs, isDark ? 'dark' : 'light')
      : buildCompareCsvReport(meta, this.lastDiffs);
    await vscode.workspace.fs.writeFile(targetUri, Buffer.from(content, 'utf8'));
    const pick = await vscode.window.showInformationMessage(`Diff report exported: ${path.basename(targetUri.fsPath)}`, 'Open Report');
    if (pick === 'Open Report') {
      if (format === 'html') void vscode.env.openExternal(targetUri);
      else void vscode.window.showTextDocument(targetUri);
    }
  }

  private async handleSelectSideFile(side: 'left' | 'right'): Promise<void> {
    const otherSide = side === 'left' ? this.right : this.left;
    const anchorUri = otherSide.uri ?? vscode.Uri.file(process.cwd());
    const choice = await pickCompareTarget(this.context, anchorUri);
    if (!choice) return;

    let nextSide: CompareSide;
    if (choice.kind === 'git-head') {
      if (!otherSide.uri || otherSide.uri.scheme !== 'file') return;
      try {
        const headXml = await readGitHeadContent(otherSide.uri.fsPath);
        nextSide = {
          kind: 'readonly',
          label: `${path.basename(otherSide.uri.fsPath)} (Git HEAD)`,
          staticContent: headXml,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        void vscode.window.showWarningMessage(`Failed to load Git HEAD: ${message}`);
        return;
      }
    } else {
      nextSide = {
        kind: 'document',
        uri: choice.uri,
        label: path.basename(choice.uri.fsPath || choice.uri.path),
      };
    }

    if (side === 'left') this.left = nextSide;
    else this.right = nextSide;
    this.undoStack = [];
    this.panel.title = `Compare: ${this.left.label} ↔ ${this.right.label}`;
    await this.runCompare(0);
  }

  private buildState(
    partial: Omit<
      CompareSessionState,
      | 'leftLabel'
      | 'rightLabel'
      | 'leftPath'
      | 'rightPath'
      | 'leftReadOnly'
      | 'rightReadOnly'
      | 'canUndo'
      | 'settings'
    >,
  ): CompareSessionState {
    return {
      leftLabel: this.left.label,
      rightLabel: this.right.label,
      leftPath: sideDisplayPath(this.left),
      rightPath: sideDisplayPath(this.right),
      leftReadOnly: this.left.kind === 'readonly',
      rightReadOnly: this.right.kind === 'readonly',
      canUndo: this.undoStack.length > 0,
      settings: this.settings,
      ...partial,
    };
  }

  private async runCompare(preferredDiffIndex: number): Promise<void> {
    if (!this.engineClient.isReady()) {
      this.post({ type: 'setError', error: 'XML engine is not ready yet.' });
      return;
    }
    try {
      const [leftXml, rightXml] = await Promise.all([readSideText(this.left), readSideText(this.right)]);
      const [res, leftGridTree, rightGridTree] = await Promise.all([
        this.engineClient.sendRequest(
          'xml.compare',
          {
            leftXml,
            rightXml,
            options: {
              whitespaceMode: this.settings.whitespaceMode,
              ignoreCase: this.settings.ignoreCase,
              preserveNodeNameCase: this.settings.preserveNodeNameCase,
              ignoreNamespace: this.settings.ignoreNamespace,
              ignorePrefixes: this.settings.ignorePrefixes,
              ignoreChildOrder: this.settings.ignoreChildOrder,
              ignoreAttributeOrder: this.settings.ignoreAttributeOrder,
              resolveEntities: this.settings.resolveEntities,
              ignoreText: this.settings.ignoreText,
              ignoreDepth: this.settings.ignoreDepth,
              ignoreAttributes: this.settings.ignoreAttributes,
              ignoreCData: this.settings.ignoreCData,
              ignoreComments: this.settings.ignoreComments,
              ignorePI: this.settings.ignorePI,
              ignoreDoctype: this.settings.ignoreDoctype,
              ignoreXmlDeclaration: this.settings.ignoreXmlDeclaration,
            },
          },
          30000,
        ) as Promise<CompareRpcResult | null>,
        this.settings.viewMode === 'grid'
          ? fetchCompareGridTree(this.engineClient, leftXml)
          : Promise.resolve(undefined),
        this.settings.viewMode === 'grid'
          ? fetchCompareGridTree(this.engineClient, rightXml)
          : Promise.resolve(undefined),
      ]);

      if (!res?.success) {
        if (this.settings.viewMode === 'text' && this.settings.textualOnly) {
          this.lastDiffs = [];
          this.post({
            type: 'setState',
            state: this.buildState({
              loading: false,
              showSettingsModal: false,
              isInitialSetup: false,
              gridRows: [],
              diffs: [],
              leftText: leftXml,
              rightText: rightXml,
              activeDiffIndex: -1,
            }),
          });
          return;
        }
        this.post({ type: 'setError', error: res?.error || 'XML compare failed.' });
        return;
      }

      const diffs = res.diffs ?? [];
      this.lastDiffs = diffs;
      const nextIdx =
        diffs.length === 0
          ? -1
          : preferredDiffIndex >= 0
            ? Math.min(preferredDiffIndex, diffs.length - 1)
            : 0;

      this.post({
        type: 'setState',
        state: this.buildState({
          loading: false,
          showSettingsModal: false,
          isInitialSetup: false,
          gridRows: res.gridRows ?? [],
          leftGridTree,
          rightGridTree,
          diffs,
          leftText: res.leftText ?? leftXml,
          rightText: res.rightText ?? rightXml,
          activeDiffIndex: nextIdx,
        }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.post({ type: 'setError', error: message });
    }
  }

  private async applyMergeBatch(
    diffIndices: number[],
    direction: 'leftToRight' | 'rightToLeft',
  ): Promise<void> {
    const targetSide = direction === 'leftToRight' ? this.right : this.left;
    if (diffIndices.length === 0 || targetSide.kind === 'readonly' || !targetSide.uri) return;

    // Apply in descending diffIndex order so sibling insert/delete positions stay stable
    const uniqueSorted = Array.from(new Set(diffIndices)).sort((a, b) => b - a);
    this.isMerging = true;
    try {
      const targetDoc = await vscode.workspace.openTextDocument(targetSide.uri);
      let workingXml = targetDoc.getText();
      const originalXml = workingXml;

      for (const idx of uniqueSorted) {
        const diff = this.lastDiffs[idx];
        if (!diff) continue;
        const res = (await this.engineClient.sendRequest(
          'xml.mergeDiff',
          { targetXml: workingXml, diff, leftToRight: direction === 'leftToRight' },
          15000,
        )) as MergeRpcResult | null;
        if (!res?.success || res.content == null) {
          void vscode.window.showWarningMessage(`XML Merge failed: ${res?.error || 'Unknown error'}`);
          return;
        }
        workingXml = res.content;
      }

      const prev = await replaceDocumentContent(targetSide.uri, workingXml);
      if (prev === null) {
        void vscode.window.showWarningMessage('XML Merge: Could not apply edit to target document.');
        return;
      }
      this.undoStack.push({ uri: targetSide.uri, previousContent: originalXml });
      await this.runCompare(uniqueSorted[uniqueSorted.length - 1] ?? 0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      void vscode.window.showWarningMessage(`XML Merge failed: ${message}`);
    } finally {
      this.isMerging = false;
    }
  }

  private async applyDirectTextMerge(
    targetSideKey: 'left' | 'right',
    nextContent: string,
  ): Promise<void> {
    const targetSide = targetSideKey === 'left' ? this.left : this.right;
    if (targetSide.kind === 'readonly' || !targetSide.uri) return;
    this.isMerging = true;
    try {
      const prev = await replaceDocumentContent(targetSide.uri, nextContent);
      if (prev === null) {
        void vscode.window.showWarningMessage('XML Merge: Could not apply text edit.');
        return;
      }
      this.undoStack.push({ uri: targetSide.uri, previousContent: prev });
      await this.runCompare(0);
    } finally {
      this.isMerging = false;
    }
  }

  private async applyUndo(): Promise<void> {
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.isMerging = true;
    try {
      await replaceDocumentContent(snap.uri, snap.previousContent);
      await this.runCompare(0);
    } finally {
      this.isMerging = false;
    }
  }

  dispose(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
  }
}

export async function launchCompareWithFile(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  argUri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
): Promise<void> {
  if (Array.isArray(selectedUris) && selectedUris.length >= 2) {
    const leftUri = selectedUris[0];
    const rightUri = selectedUris[1];
    new CompareViewSession(
      context,
      engineClient,
      { kind: 'document', uri: leftUri, label: path.basename(leftUri.fsPath || leftUri.path) },
      { kind: 'document', uri: rightUri, label: path.basename(rightUri.fsPath || rightUri.path) },
    );
    return;
  }

  const activeUri = resolveActiveCompareUri(argUri);
  if (!activeUri) {
    void vscode.window.showWarningMessage('Open or select an XML file first.');
    return;
  }

  const choice = await pickCompareTarget(context, activeUri);
  if (!choice) return;
  if (choice.kind === 'git-head') {
    await launchCompareWithGitHead(context, engineClient, activeUri);
    return;
  }

  new CompareViewSession(
    context,
    engineClient,
    { kind: 'document', uri: activeUri, label: path.basename(activeUri.fsPath || activeUri.path) },
    { kind: 'document', uri: choice.uri, label: path.basename(choice.uri.fsPath || choice.uri.path) },
  );
}

export async function launchCompareWithGitHead(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  argUri?: vscode.Uri,
): Promise<void> {
  const activeUri = resolveActiveCompareUri(argUri);
  if (!activeUri || activeUri.scheme !== 'file') {
    void vscode.window.showWarningMessage('Open a saved XML file inside a Git repository to compare with HEAD.');
    return;
  }
  const baseName = path.basename(activeUri.fsPath);
  try {
    const headXml = await readGitHeadContent(activeUri.fsPath);
    new CompareViewSession(
      context,
      engineClient,
      { kind: 'readonly', label: `${baseName} (Git HEAD)`, staticContent: headXml },
      { kind: 'document', uri: activeUri, label: `${baseName} (Working Tree)` },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showWarningMessage(`Compare XML with Git HEAD failed: ${message}`);
  }
}
