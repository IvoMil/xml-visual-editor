import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { ValidationService } from '../services/validation-service';
import {
  buildInsertChildEdit,
  escapeRegex,
  findAttributeSpan,
  findOpeningTagCloseOffset,
} from './xml-fix-helpers';

export interface FixAllResult {
  changed: boolean;
  reorderedParents: number;
  fixedIssues: number;
  summary: string;
}

/**
 * Computes deterministic, non-destructive text fixes for common XML 1.0
 * well-formedness errors (bare '&', duplicate attributes, inner '--' in comments).
 */
export function applyDeterministicWellFormednessFixes(xml: string): { text: string; fixCount: number } {
  let fixCount = 0;

  // 1. Replace inner '--' inside comments with '- -' and trailing '-' before '-->'.
  let updated = xml.replace(/<!--([\s\S]*?)-->/g, (full, body: string) => {
    let fixedBody = body;
    if (fixedBody.includes('--')) {
      fixedBody = fixedBody.replace(/--+/g, (dashes) => dashes.split('').join(' '));
    }
    if (fixedBody.endsWith('-')) {
      fixedBody = `${fixedBody} `;
    }
    if (fixedBody !== body) {
      fixCount++;
      return `<!--${fixedBody}-->`;
    }
    return full;
  });

  // 2. Escape bare ampersands outside CDATA and valid entity references.
  const cdataParts = updated.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/g);
  updated = cdataParts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/&(?!(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z_][\w.-]*);)/g, () => {
        fixCount++;
        return '&amp;';
      });
    })
    .join('');

  return { text: updated, fixCount };
}

/**
 * Finds the second (duplicate) occurrence span of an attribute on the given line.
 */
export function findDuplicateAttributeSpan(
  document: vscode.TextDocument,
  line: number,
  attrName: string,
): { start: number; end: number } | null {
  const openInfo = findOpeningTagCloseOffset(document, line);
  if (!openInfo) return null;
  const text = document.getText();
  const lineStart = document.offsetAt(new vscode.Position(line, 0));
  const lt = text.indexOf('<', lineStart);
  if (lt < 0) return null;
  const tagText = text.slice(lt, openInfo.tagEnd);
  const re = new RegExp(`(\\s+)(${escapeRegex(attrName)})\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g');
  const matches: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(tagText)) !== null) {
    matches.push({ start: lt + m.index, end: lt + m.index + m[0].length });
  }
  return matches.length >= 2 ? matches[1] : null;
}

/**
 * Executes `XVE: Reorder Children to Match XSD Sequence` for an element path
 * (or the entire document when `elementPath` is empty).
 */
export async function reorderSequenceChildrenCommand(
  engineClient: EngineClient,
  schemaService: SchemaService,
  validationService: ValidationService,
  document?: vscode.TextDocument,
  elementPath: string[] = [],
): Promise<{ changed: boolean; reorderedParents: number }> {
  const doc = document ?? vscode.window.activeTextEditor?.document;
  if (!doc || doc.languageId !== 'xml' || !engineClient.isReady()) {
    return { changed: false, reorderedParents: 0 };
  }
  const uriStr = doc.uri.toString();
  const schemaId =
    schemaService.getSchemaIdForDocument(uriStr) ?? (await schemaService.loadSchemaForDocument(doc));
  if (!schemaId) {
    void vscode.window.showWarningMessage('XVE: No XSD schema is loaded for this XML document.');
    return { changed: false, reorderedParents: 0 };
  }

  await engineClient.sendRequest(
    'document.update',
    { doc_id: uriStr, content: doc.getText() },
    15000,
  );
  const res = (await engineClient.sendRequest(
    'helper.reorderSequenceChildren',
    { doc_id: uriStr, schema_id: schemaId, element_path: elementPath },
    15000,
  )) as { success?: boolean; changed?: boolean; reordered_parents?: number; new_content?: string } | null;

  if (!res?.success || !res.changed || typeof res.new_content !== 'string') {
    return { changed: false, reorderedParents: 0 };
  }

  const edit = new vscode.WorkspaceEdit();
  const fullRange = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
  edit.replace(doc.uri, fullRange, res.new_content);
  await vscode.workspace.applyEdit(edit);
  await validationService.validateFull(doc);
  return { changed: true, reorderedParents: res.reordered_parents ?? 1 };
}

/**
 * Applies all deterministic, non-destructive XML fixes in sequence:
 * 1. Well-formedness fixes (comment '--', bare '&', duplicate attributes)
 * 2. XSD `<xs:sequence>` auto-reorder via C++ engine
 * 3. Missing required attributes & unambiguous missing required child elements
 */
export async function runFixAllSafeXmlIssues(
  engineClient: EngineClient,
  schemaService: SchemaService,
  validationService: ValidationService,
  document?: vscode.TextDocument,
): Promise<FixAllResult> {
  const doc = document ?? vscode.window.activeTextEditor?.document;
  if (!doc || doc.languageId !== 'xml') {
    return { changed: false, reorderedParents: 0, fixedIssues: 0, summary: 'No active XML document.' };
  }

  let fixedIssues = 0;
  let reorderedParents = 0;

  // Step 1: Deterministic well-formedness fixes (bare &, invalid comment --)
  const wf = applyDeterministicWellFormednessFixes(doc.getText());
  if (wf.fixCount > 0) {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      doc.uri,
      new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)),
      wf.text,
    );
    await vscode.workspace.applyEdit(edit);
    fixedIssues += wf.fixCount;
  }

  // Re-validate to inspect remaining diagnostics.
  if (engineClient.isReady()) {
    await validationService.validateFull(doc);
  }

  // Step 2: Remove duplicate attributes flagged by well-formedness checker (bottom-up).
  const dupDiags = vscode.languages
    .getDiagnostics(doc.uri)
    .filter((d) => d.source === 'XML Visual Editor' && /Duplicate attribute\s+'([^']+)'/.test(d.message))
    .sort((a, b) => b.range.start.line - a.range.start.line);
  if (dupDiags.length > 0) {
    const dupEdit = new vscode.WorkspaceEdit();
    for (const d of dupDiags) {
      const m = d.message.match(/Duplicate attribute\s+'([^']+)'/);
      if (!m) continue;
      const span = findDuplicateAttributeSpan(doc, d.range.start.line, m[1]);
      if (span) {
        dupEdit.delete(doc.uri, new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end)));
        fixedIssues++;
      }
    }
    if (dupEdit.size > 0) {
      await vscode.workspace.applyEdit(dupEdit);
    }
  }

  // Step 3: XSD sequence auto-reorder (whole document).
  if (engineClient.isReady()) {
    const reorder = await reorderSequenceChildrenCommand(
      engineClient,
      schemaService,
      validationService,
      doc,
      [],
    );
    if (reorder.changed) {
      reorderedParents = reorder.reorderedParents;
      fixedIssues += reorder.reorderedParents;
    }
    await validationService.validateFull(doc);
  }

  // Step 4: Insert missing required attributes & unambiguous required elements (bottom-up).
  const schemaDiags = vscode.languages
    .getDiagnostics(doc.uri)
    .filter((d) => d.source === 'XML Visual Editor')
    .sort((a, b) => b.range.start.line - a.range.start.line);

  const insertedPerLine = new Set<string>();
  for (const d of schemaDiags) {
    const attrMatch = d.message.match(/Missing required attribute\s+'([^']+)'\s+on element\s+'([^']+)'/);
    if (attrMatch) {
      const key = `attr:${d.range.start.line}:${attrMatch[1]}`;
      if (insertedPerLine.has(key)) continue;
      const existing = findAttributeSpan(doc, d.range.start.line, attrMatch[1]);
      const openEnd = findOpeningTagCloseOffset(doc, d.range.start.line);
      if (!existing && openEnd) {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(doc.uri, doc.positionAt(openEnd.insertOffset), ` ${attrMatch[1]}=""`);
        await vscode.workspace.applyEdit(edit);
        insertedPerLine.add(key);
        fixedIssues++;
      }
      continue;
    }

    const elemMatch = d.message.match(/Element\s+'([^']+)'\s+is required in\s+'([^']+)'/);
    if (elemMatch) {
      const key = `elem:${d.range.start.line}:${elemMatch[1]}`;
      if (insertedPerLine.has(key)) continue;
      const edit = buildInsertChildEdit(doc, d.range.start.line, elemMatch[1]);
      if (edit) {
        await vscode.workspace.applyEdit(edit);
        insertedPerLine.add(key);
        fixedIssues++;
      }
    }
  }

  if (fixedIssues > 0 && engineClient.isReady()) {
    await validationService.validateFull(doc);
  }

  const changed = fixedIssues > 0;
  const summary = changed
    ? `XVE Fix All: applied ${fixedIssues} safe fix${fixedIssues === 1 ? '' : 'es'}${reorderedParents > 0 ? ` (${reorderedParents} sequence${reorderedParents === 1 ? '' : 's'} reordered)` : ''}.`
    : 'XVE Fix All: no safe auto-fixable issues found.';
  void vscode.window.showInformationMessage(summary);
  return { changed, reorderedParents, fixedIssues, summary };
}
