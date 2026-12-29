import * as vscode from 'vscode';
import { XPathMatchItem } from '../shared-protocol/xpath-protocol';

/**
 * Manages live XPath match decorations in XML Text Editors and click-to-jump
 * navigation with smooth viewport centering.
 */
export class XPathHighlightService implements vscode.Disposable {
  private readonly matchDecoration: vscode.TextEditorDecorationType;
  private readonly activeMatchesByUri = new Map<string, XPathMatchItem[]>();

  constructor() {
    this.matchDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
      border: '1px solid',
      borderColor: new vscode.ThemeColor('editor.findMatchHighlightBorder'),
      borderRadius: '2px',
      overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.findMatchForeground'),
      overviewRulerLane: vscode.OverviewRulerLane.Center,
    });
  }

  applyMatches(uriStr: string, matches: readonly XPathMatchItem[]): void {
    this.activeMatchesByUri.set(uriStr, matches.slice());
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uriStr) {
        this.decorateEditor(editor, matches);
      }
    }
  }

  refreshEditor(editor: vscode.TextEditor): void {
    const matches = this.activeMatchesByUri.get(editor.document.uri.toString());
    if (matches && matches.length > 0) {
      this.decorateEditor(editor, matches);
    } else {
      editor.setDecorations(this.matchDecoration, []);
    }
  }

  clearUri(uriStr: string): void {
    this.activeMatchesByUri.delete(uriStr);
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uriStr) {
        editor.setDecorations(this.matchDecoration, []);
      }
    }
  }

  clearAll(): void {
    this.activeMatchesByUri.clear();
    for (const editor of vscode.window.visibleTextEditors) {
      editor.setDecorations(this.matchDecoration, []);
    }
  }

  async jumpToTextMatch(uri: vscode.Uri, line: number, column: number): Promise<boolean> {
    const existing = vscode.window.visibleTextEditors.find(
      (e) => e.document.uri.toString() === uri.toString(),
    );
    const editor = existing
      ? await vscode.window.showTextDocument(existing.document, {
          viewColumn: existing.viewColumn,
          preserveFocus: false,
        })
      : await vscode.window.showTextDocument(uri, { preserveFocus: false });
    const zeroLine = Math.max(0, Math.min(editor.document.lineCount - 1, line - 1));
    const lineText = editor.document.lineAt(zeroLine).text;
    const zeroCol = Math.max(0, Math.min(lineText.length, column - 1));
    const pos = new vscode.Position(zeroLine, zeroCol);
    const wordRange = editor.document.getWordRangeAtPosition(pos);
    const selRange = wordRange ?? new vscode.Range(pos, pos);
    editor.selection = new vscode.Selection(selRange.start, selRange.end);
    editor.revealRange(selRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    return true;
  }

  dispose(): void {
    this.activeMatchesByUri.clear();
    this.matchDecoration.dispose();
  }

  private decorateEditor(editor: vscode.TextEditor, matches: readonly XPathMatchItem[]): void {
    const doc = editor.document;
    const ranges: vscode.DecorationOptions[] = [];
    for (const m of matches) {
      if (m.line <= 0) continue;
      const zeroLine = Math.min(doc.lineCount - 1, Math.max(0, m.line - 1));
      const text = doc.lineAt(zeroLine).text;
      const zeroCol = Math.min(text.length, Math.max(0, m.column - 1));
      const start = new vscode.Position(zeroLine, zeroCol);
      let end = start.translate(0, Math.max(1, m.name.replace(/^@/, '').length));
      if (end.character > text.length) {
        end = new vscode.Position(zeroLine, text.length);
      }
      const range =
        start.isEqual(end) && text.trim().length > 0
          ? new vscode.Range(zeroLine, text.search(/\S/), zeroLine, text.trimEnd().length)
          : new vscode.Range(start, end);
      ranges.push({
        range,
        hoverMessage: new vscode.MarkdownString(`**XPath Match:** \`${m.xpath}\``),
      });
    }
    editor.setDecorations(this.matchDecoration, ranges);
  }
}
