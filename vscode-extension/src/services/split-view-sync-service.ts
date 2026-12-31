import * as vscode from 'vscode';
import { GridViewPanel, type GridSelectionContext } from '../grid-view/grid-view-panel';
import {
  findXmlExactTokenSpan,
  findXmlNodeIdAtOffset,
  resolveGridCellTargetNodeId,
} from '../utils/xml-node-locator';

/**
 * Pure helper: locates the 0-based line index of an engine nodeId (e.g.
 * `/grids/regular[2]/rows` or `/grids/regular[2]/@locationId`) in XML text.
 */
export function locateGridNodeLineInXml(xmlText: string, nodeId: string): number {
  if (!xmlText || !nodeId) return -1;
  const clean = nodeId.replace(/#group$/, '').replace(/\/#text$/, '');
  const attrMatch = clean.match(/^(.*)\/@([^/]+)$/);
  const targetAttr = attrMatch ? attrMatch[2] : undefined;
  const elemPathStr = attrMatch ? attrMatch[1] : clean;
  const segments = elemPathStr
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      const m = seg.match(/^([^[]+)(?:\[(\d+)\])?$/);
      return { name: m ? m[1] : seg, index: m && m[2] ? parseInt(m[2], 10) : 1 };
    });
  if (segments.length === 0) return -1;

  // Walk opening/closing tags tracking stack of (tagName, siblingCountPerParent)
  const tagRegex = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)(\s[^<>]*?)?(\/?)>/g;
  const stack: Array<{ name: string; index: number; childCounts: Map<string, number> }> = [];
  const rootCounts = new Map<string, number>();

  let matchedOffset = -1;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xmlText)) !== null) {
    const closeName = match[1];
    const openName = match[2];
    const attrsText = match[3] ?? '';
    const isSelfClose = match[4] === '/';

    if (closeName) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === closeName) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (!openName) continue;

    const parentCounts = stack.length > 0 ? stack[stack.length - 1].childCounts : rootCounts;
    const nextIdx = (parentCounts.get(openName) ?? 0) + 1;
    parentCounts.set(openName, nextIdx);

    const curFrame = { name: openName, index: nextIdx, childCounts: new Map<string, number>() };
    stack.push(curFrame);

    if (stack.length === segments.length) {
      let ok = true;
      for (let i = 0; i < segments.length; i++) {
        if (stack[i].name !== segments[i].name || stack[i].index !== segments[i].index) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matchedOffset = match.index;
        if (targetAttr) {
          const attrIdx = attrsText.indexOf(`${targetAttr}=`);
          if (attrIdx >= 0) matchedOffset = match.index + openName.length + 1 + attrIdx;
        }
        break;
      }
    }
    if (isSelfClose) stack.pop();
  }

  if (matchedOffset < 0) return -1;
  let line = 0;
  for (let i = 0; i < matchedOffset; i++) {
    if (xmlText.charCodeAt(i) === 10) line++;
  }
  return line;
}

function isSplitSyncEnabled(): boolean {
  return vscode.workspace
    .getConfiguration('xmlVisualEditor', null)
    .get<boolean>('splitView.syncSelection', true);
}

/**
 * Coordinates Live Synchronized Split View (Text View + Grid View side-by-side)
 * with non-focus-stealing bidirectional cursor/cell highlight sync.
 */
export class SplitViewSyncService implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly highlightDecoration: vscode.TextEditorDecorationType;
  private readonly tokenHighlightDecoration: vscode.TextEditorDecorationType;
  private textDebounce?: ReturnType<typeof setTimeout>;
  private suppressGridToTextUntil = 0;
  private suppressTextToGridUntil = 0;

  constructor(private readonly gridViewProvider: GridViewPanel) {
    this.highlightDecoration = vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: new vscode.ThemeColor('editor.rangeHighlightBackground'),
      overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.selectionHighlightForeground'),
      overviewRulerLane: vscode.OverviewRulerLane.Center,
    });
    this.tokenHighlightDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: new vscode.ThemeColor('editor.wordHighlightStrongBackground'),
      border: '1px solid',
      borderColor: new vscode.ThemeColor('focusBorder'),
      borderRadius: '2px',
    });

    this.disposables.push(
      this.highlightDecoration,
      this.tokenHighlightDecoration,
      vscode.window.onDidChangeTextEditorSelection((ev) => this.handleTextSelection(ev)),
      this.gridViewProvider.onDidChangeGridSelection((ev) => this.handleGridSelection(ev)),
      vscode.window.onDidChangeActiveTextEditor((ed) => {
        if (ed) {
          ed.setDecorations(this.highlightDecoration, []);
          ed.setDecorations(this.tokenHighlightDecoration, []);
        }
      }),
    );
  }

  /** Open the active XML document in Text View (left) and Grid View (beside/right). */
  async openSplitView(argUri?: vscode.Uri): Promise<void> {
    let uri = argUri;
    if (!uri) {
      const activeText = vscode.window.activeTextEditor;
      if (activeText && activeText.document.languageId === 'xml') {
        uri = activeText.document.uri;
      } else {
        const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
        uri = (activeTab?.input as { uri?: vscode.Uri } | undefined)?.uri;
      }
    }
    if (!uri) {
      void vscode.window.showWarningMessage('Open an XML file first to launch Split View.');
      return;
    }
    const ext = (uri.fsPath || uri.path).toLowerCase();
    if (ext.endsWith('.xsd')) {
      void vscode.window.showInformationMessage(
        'Synchronized Split View is designed for XML files (Text + Grid).',
      );
      return;
    }

    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.One,
      preserveFocus: false,
    });
    await vscode.commands.executeCommand('vscode.openWith', uri, GridViewPanel.viewType, {
      viewColumn: vscode.ViewColumn.Beside,
      preserveFocus: true,
    });
  }

  private handleTextSelection(ev: vscode.TextEditorSelectionChangeEvent): void {
    if (!isSplitSyncEnabled() || Date.now() < this.suppressTextToGridUntil) return;
    const doc = ev.textEditor.document;
    if (doc.languageId !== 'xml') return;
    const uriStr = doc.uri.toString();
    if (!this.gridViewProvider.hasOpenPanel(uriStr)) return;

    // Clear Grid->Text passive highlights once user actively navigates in Text View
    ev.textEditor.setDecorations(this.highlightDecoration, []);
    ev.textEditor.setDecorations(this.tokenHighlightDecoration, []);

    if (this.textDebounce) clearTimeout(this.textDebounce);
    const offset = doc.offsetAt(ev.selections[0].active);
    this.textDebounce = setTimeout(() => {
      this.syncTextCursorToGrid(doc, offset);
    }, 80);
  }

  private syncTextCursorToGrid(doc: vscode.TextDocument, offset: number): void {
    const uriStr = doc.uri.toString();
    if (!this.gridViewProvider.hasOpenPanel(uriStr)) return;
    const nodeId = findXmlNodeIdAtOffset(doc.getText(), offset);
    if (nodeId) {
      this.suppressGridToTextUntil = Date.now() + 350;
      this.gridViewProvider.syncFocusFromText(uriStr, nodeId);
    }
  }

  private handleGridSelection(ev: GridSelectionContext): void {
    if (!isSplitSyncEnabled() || Date.now() < this.suppressGridToTextUntil) return;
    const uriStr = ev.document.uri.toString();
    const textEditor = vscode.window.visibleTextEditors.find(
      (ed) => ed.document.uri.toString() === uriStr,
    );
    if (!textEditor || !ev.nodeId) return;

    const docText = textEditor.document.getText();
    const targetNodeId = resolveGridCellTargetNodeId(ev.nodeId, ev.columnId);
    const tokenSpan = findXmlExactTokenSpan(docText, targetNodeId, ev.elementPath);
    if (tokenSpan) {
      this.suppressTextToGridUntil = Date.now() + 300;
      const startPos = textEditor.document.positionAt(tokenSpan.startOffset);
      const endPos = textEditor.document.positionAt(tokenSpan.endOffset);
      const tokenRange = new vscode.Range(startPos, endPos);
      const lineRange = textEditor.document.lineAt(startPos.line).range;
      textEditor.setDecorations(this.highlightDecoration, [lineRange]);
      textEditor.setDecorations(this.tokenHighlightDecoration, [tokenRange]);
      textEditor.revealRange(tokenRange, vscode.TextEditorRevealType.InCenter);
      return;
    }

    const line = locateGridNodeLineInXml(docText, targetNodeId);
    if (line < 0 || line >= textEditor.document.lineCount) return;

    this.suppressTextToGridUntil = Date.now() + 300;
    const range = textEditor.document.lineAt(line).range;
    textEditor.setDecorations(this.highlightDecoration, [range]);
    textEditor.setDecorations(this.tokenHighlightDecoration, []);
    textEditor.revealRange(range, vscode.TextEditorRevealType.InCenter);
  }

  dispose(): void {
    if (this.textDebounce) clearTimeout(this.textDebounce);
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
  }
}
