import * as vscode from 'vscode';
import { XmlFixProvider } from '../providers/xml-fix-provider';
import { ValidationService } from '../services/validation-service';
import type {
  GridQuickFixItem,
  GridValidationDiagnostic,
  HostToGridMessage,
} from '../shared-protocol/grid-protocol';

const FIXABLE_DIAG_PATTERN =
  /out of sequence order|is required in|Missing required|Unknown attribute|not allowed as child|Invalid value|Duplicate attribute|must not contain '--'|must not end with '-'|Too many|ampersand|entity/i;

/**
 * Converts VS Code diagnostics for a document into Grid Editor diagnostics,
 * annotating each entry with `hasFix` so the Grid can display the Smart Fix lightbulb.
 */
export function buildGridDiagnosticsPayload(
  doc: vscode.TextDocument,
  raw: readonly vscode.Diagnostic[],
): GridValidationDiagnostic[] {
  return raw.map((d) => {
    const safeLine = Math.min(Math.max(0, d.range.start.line), Math.max(0, doc.lineCount - 1));
    const lineRange = doc.lineAt(safeLine).range;
    return {
      line: safeLine + 1,
      column: d.range.start.character + 1,
      message: d.message,
      severity: d.severity === vscode.DiagnosticSeverity.Warning ? 'warning' : 'error',
      lineStartOffset: doc.offsetAt(lineRange.start),
      lineEndOffset: doc.offsetAt(lineRange.end),
      hasFix: FIXABLE_DIAG_PATTERN.test(d.message),
    };
  });
}

/**
 * Bridges Grid Editor Smart Fix (`💡` / `Ctrl+.`) requests to `XmlFixProvider`
 * and applies chosen fixes atomically to the underlying VS Code `TextDocument`.
 */
export class GridSmartFixBridge {
  private readonly fixProvider = new XmlFixProvider();
  private readonly pendingByUri = new Map<string, Map<string, vscode.CodeAction>>();

  requestFixes(
    webview: vscode.Webview,
    doc: vscode.TextDocument,
    lineOneBased: number,
    nodeId: string,
  ): void {
    const allDiags = vscode.languages.getDiagnostics(doc.uri);
    const targetLine = Math.max(0, lineOneBased - 1);
    const lineDiags = allDiags.filter((d) => d.range.start.line === targetLine);
    const range = new vscode.Range(targetLine, 0, targetLine, 0);

    const actions = this.fixProvider.provideCodeActions(
      doc,
      range,
      {
        diagnostics: lineDiags.length > 0 ? lineDiags : allDiags,
        triggerKind: 1,
      } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );

    const map = new Map<string, vscode.CodeAction>();
    const items: GridQuickFixItem[] = [];
    actions.forEach((act, idx) => {
      const id = `qf-${idx}`;
      map.set(id, act);
      items.push({
        id,
        title: act.title,
        isPreferred: act.isPreferred,
        kind: 'quickfix',
      });
    });

    if (allDiags.length > 0) {
      const fixAll = new vscode.CodeAction(
        'XVE: Fix All Safe XML Issues',
        vscode.CodeActionKind.SourceFixAll.append('xmlVisualEditor'),
      );
      fixAll.command = {
        command: 'xmlVisualEditor.fixAllSafeIssues',
        title: 'XVE: Fix All Safe XML Issues',
        arguments: [doc.uri],
      };
      map.set('fix-all', fixAll);
      items.push({
        id: 'fix-all',
        title: fixAll.title,
        kind: 'fixAll',
      });
    }

    this.pendingByUri.set(doc.uri.toString(), map);
    const msg: HostToGridMessage = {
      type: 'smartFixOptions',
      line: lineOneBased,
      nodeId,
      fixes: items,
    };
    void webview.postMessage(msg);
  }

  async applyFix(
    doc: vscode.TextDocument,
    fixId: string,
    validationService: ValidationService | undefined,
    onAfterFix: () => void,
  ): Promise<void> {
    const map = this.pendingByUri.get(doc.uri.toString());
    const action = map?.get(fixId);
    if (!action) return;

    if (action.edit) {
      await vscode.workspace.applyEdit(action.edit);
    }
    if (action.command) {
      const args: unknown[] = Array.isArray(action.command.arguments)
        ? (action.command.arguments as unknown[])
        : [];
      await vscode.commands.executeCommand(action.command.command, ...args);
    }
    if (validationService) {
      await validationService.validateFull(doc);
    }
    onAfterFix();
  }

  clearUri(uriKey: string): void {
    this.pendingByUri.delete(uriKey);
  }
}
