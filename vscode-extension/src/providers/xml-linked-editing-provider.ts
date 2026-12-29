import * as vscode from 'vscode';
import { findMatchingTagPair } from './xml-tag-match';

/**
 * Synchronously renames matching opening and closing XML tags as you edit either
 * one (toggleable via `xmlVisualEditor.editor.enableLinkedTagRename`).
 */
export class XmlLinkedEditingProvider implements vscode.LinkedEditingRangeProvider {
  provideLinkedEditingRanges(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): vscode.LinkedEditingRanges | null {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('editor.enableLinkedTagRename', true)) return null;

    const pair = findMatchingTagPair(document.getText(), document.offsetAt(position));
    if (!pair) return null;

    const openRange = new vscode.Range(
      document.positionAt(pair.openNameStart),
      document.positionAt(pair.openNameEnd),
    );
    const closeRange = new vscode.Range(
      document.positionAt(pair.closeNameStart),
      document.positionAt(pair.closeNameEnd),
    );
    return new vscode.LinkedEditingRanges([openRange, closeRange], /[\w:.-]*/);
  }
}
