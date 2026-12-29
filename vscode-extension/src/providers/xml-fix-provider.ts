import * as vscode from 'vscode';
import {
  buildInsertChildEdit,
  escapeRegex,
  expandToFullLineRange,
  findAttributeSpan,
  findElementSpan,
  findOpeningTagCloseOffset,
  levenshteinDistance,
  parseBracketList,
  rankClosestCandidates,
} from './xml-fix-helpers';

export { levenshteinDistance } from './xml-fix-helpers';

/**
 * Provides XMLSpy-style Smart Fix / Quick Fix code actions for XSD validation
 * diagnostics emitted by the C++ SchemaValidator.
 */
export class XmlFixProvider implements vscode.CodeActionProvider {
  static readonly metadata: vscode.CodeActionProviderMetadata = {
    providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
  };

  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    _token: vscode.CancellationToken,
  ): vscode.CodeAction[] {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('validation.showFixSuggestions', true)) {
      return [];
    }

    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of context.diagnostics) {
      if (diagnostic.source !== 'XML Visual Editor') continue;

      this.addMissingElementFix(document, diagnostic, actions);
      this.addMissingChoiceFixes(document, diagnostic, actions);
      this.addMissingAttributeFix(document, diagnostic, actions);
      this.addUnknownAttributeFixes(document, diagnostic, actions);
      this.addDisallowedElementFixes(document, diagnostic, actions);
      this.addInvalidEnumValueFixes(document, diagnostic, actions);
      this.addTooManyOccurrencesFix(document, diagnostic, actions);
    }

    return actions;
  }

  private addMissingElementFix(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match =
      diagnostic.message.match(/Element\s+'([^']+)'\s+is required in\s+'([^']+)'/) ||
      diagnostic.message.match(
        /[Mm]issing required (?:child )?element[:\s]+['"]?(\w[\w:.-]*)['"]?/,
      );
    if (!match) return;

    const childName = match[1];
    const edit = buildInsertChildEdit(document, diagnostic.range.start.line, childName);
    if (!edit) return;

    const action = new vscode.CodeAction(
      `Insert missing required element '<${childName}>'`,
      vscode.CodeActionKind.QuickFix,
    );
    action.diagnostics = [diagnostic];
    action.isPreferred = true;
    action.edit = edit;
    actions.push(action);
  }

  private addMissingChoiceFixes(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Missing required choice in\s+'([^']+)':\s+expected one of\s+\[([^\]]+)\]/,
    );
    if (!match) return;

    const options = parseBracketList(match[2]).slice(0, 6);
    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      const edit = buildInsertChildEdit(document, diagnostic.range.start.line, opt);
      if (!edit) continue;
      const action = new vscode.CodeAction(
        `Insert choice element '<${opt}>'`,
        vscode.CodeActionKind.QuickFix,
      );
      action.diagnostics = [diagnostic];
      if (i === 0) action.isPreferred = true;
      action.edit = edit;
      actions.push(action);
    }
  }

  private addMissingAttributeFix(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Missing required attribute\s+'([^']+)'\s+on element\s+'([^']+)'/,
    );
    if (!match) return;

    const attrName = match[1];
    const openEnd = findOpeningTagCloseOffset(document, diagnostic.range.start.line);
    if (!openEnd) return;

    const action = new vscode.CodeAction(
      `Add required attribute '${attrName}=""'`,
      vscode.CodeActionKind.QuickFix,
    );
    action.diagnostics = [diagnostic];
    action.isPreferred = true;
    action.edit = new vscode.WorkspaceEdit();
    action.edit.insert(document.uri, document.positionAt(openEnd.insertOffset), ` ${attrName}=""`);
    actions.push(action);
  }

  private addUnknownAttributeFixes(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Unknown attribute\s+'([^']+)'\s+on element\s+'([^']+)'(?:\.\s*Allowed:\s*\[([^\]]*)\])?/,
    );
    if (!match) return;

    const badAttr = match[1];
    const allowed = match[3] ? parseBracketList(match[3]) : [];
    const span = findAttributeSpan(document, diagnostic.range.start.line, badAttr);
    if (!span) return;

    const suggestions = rankClosestCandidates(badAttr, allowed, 3);
    for (let i = 0; i < suggestions.length; i++) {
      const candidate = suggestions[i];
      const rename = new vscode.CodeAction(
        `Rename attribute '${badAttr}' to '${candidate}'`,
        vscode.CodeActionKind.QuickFix,
      );
      rename.diagnostics = [diagnostic];
      if (i === 0) rename.isPreferred = true;
      rename.edit = new vscode.WorkspaceEdit();
      rename.edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(span.nameStart),
          document.positionAt(span.nameEnd),
        ),
        candidate,
      );
      actions.push(rename);
    }

    const remove = new vscode.CodeAction(
      `Remove unknown attribute '${badAttr}'`,
      vscode.CodeActionKind.QuickFix,
    );
    remove.diagnostics = [diagnostic];
    remove.edit = new vscode.WorkspaceEdit();
    remove.edit.delete(
      document.uri,
      new vscode.Range(document.positionAt(span.fullStart), document.positionAt(span.fullEnd)),
    );
    actions.push(remove);
  }

  private addDisallowedElementFixes(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Element\s+'([^']+)'\s+is not allowed as child of\s+'([^']+)'(?:\.\s*Allowed:\s*\[([^\]]*)\])?/,
    );
    if (!match) return;

    const badName = match[1];
    const allowed = match[3] ? parseBracketList(match[3]).filter((n) => n !== '*') : [];
    const elemSpan = findElementSpan(document, diagnostic.range.start.line, badName);
    if (!elemSpan) return;

    const suggestions = rankClosestCandidates(badName, allowed, 3);
    for (let i = 0; i < suggestions.length; i++) {
      const candidate = suggestions[i];
      const rename = new vscode.CodeAction(
        `Rename '<${badName}>' to '<${candidate}>'`,
        vscode.CodeActionKind.QuickFix,
      );
      rename.diagnostics = [diagnostic];
      if (i === 0) rename.isPreferred = true;
      rename.edit = new vscode.WorkspaceEdit();
      rename.edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(elemSpan.openNameStart),
          document.positionAt(elemSpan.openNameEnd),
        ),
        candidate,
      );
      if (elemSpan.closeNameStart !== undefined && elemSpan.closeNameEnd !== undefined) {
        rename.edit.replace(
          document.uri,
          new vscode.Range(
            document.positionAt(elemSpan.closeNameStart),
            document.positionAt(elemSpan.closeNameEnd),
          ),
          candidate,
        );
      }
      actions.push(rename);
    }

    const remove = new vscode.CodeAction(
      `Remove disallowed element '<${badName}>'`,
      vscode.CodeActionKind.QuickFix,
    );
    remove.diagnostics = [diagnostic];
    remove.edit = new vscode.WorkspaceEdit();
    remove.edit.delete(
      document.uri,
      expandToFullLineRange(document, elemSpan.fullStart, elemSpan.fullEnd),
    );
    actions.push(remove);
  }

  private addInvalidEnumValueFixes(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Value\s+'([^']*)'\s+is not allowed for element\s+'([^']+)'\.\s*Allowed values:\s*\[([^\]]+)\]/,
    );
    if (!match) return;

    const badValue = match[1];
    const elemName = match[2];
    const allowed = parseBracketList(match[3]);
    const elemSpan = findElementSpan(document, diagnostic.range.start.line, elemName);
    if (!elemSpan || elemSpan.contentStart === undefined || elemSpan.contentEnd === undefined) {
      return;
    }

    const ranked = [...allowed]
      .sort(
        (a, b) =>
          levenshteinDistance(badValue.toLowerCase(), a.toLowerCase()) -
          levenshteinDistance(badValue.toLowerCase(), b.toLowerCase()),
      )
      .slice(0, 5);

    for (let i = 0; i < ranked.length; i++) {
      const val = ranked[i];
      const replace = new vscode.CodeAction(
        `Replace '${badValue}' with '${val}'`,
        vscode.CodeActionKind.QuickFix,
      );
      replace.diagnostics = [diagnostic];
      if (i === 0) replace.isPreferred = true;
      replace.edit = new vscode.WorkspaceEdit();
      replace.edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(elemSpan.contentStart),
          document.positionAt(elemSpan.contentEnd),
        ),
        val,
      );
      actions.push(replace);
    }
  }

  private addTooManyOccurrencesFix(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    actions: vscode.CodeAction[],
  ): void {
    const match = diagnostic.message.match(
      /Too many\s+'([^']+)'\s+elements in\s+'([^']+)'/,
    );
    if (!match) return;

    const childName = match[1];
    const parentSpan = findElementSpan(document, diagnostic.range.start.line, match[2]);
    if (!parentSpan) return;

    const text = document.getText();
    const regionStart = parentSpan.contentStart ?? parentSpan.fullStart;
    const regionEnd = parentSpan.contentEnd ?? parentSpan.fullEnd;
    const region = text.slice(regionStart, regionEnd);
    const re = new RegExp(`<${escapeRegex(childName)}(?=[\\s/>])`, 'g');
    let lastMatchIdx = -1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(region)) !== null) {
      lastMatchIdx = regionStart + m.index;
    }
    if (lastMatchIdx < 0) return;

    const childLine = document.positionAt(lastMatchIdx).line;
    const childSpan = findElementSpan(document, childLine, childName);
    if (!childSpan) return;

    const remove = new vscode.CodeAction(
      `Remove extra '<${childName}>' element`,
      vscode.CodeActionKind.QuickFix,
    );
    remove.diagnostics = [diagnostic];
    remove.edit = new vscode.WorkspaceEdit();
    remove.edit.delete(
      document.uri,
      expandToFullLineRange(document, childSpan.fullStart, childSpan.fullEnd),
    );
    actions.push(remove);
  }
}
