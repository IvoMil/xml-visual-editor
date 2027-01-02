import * as vscode from 'vscode';
import type { EngineClient } from '../engine/engine-client';
import type { SchemaService } from '../services/schema-service';
import { buildParentPathWithSibling } from './xml-completion-context';
import { getXmlTokenAtOffset } from './xml-tag-match';
import type { AttributesPanelData, ElementsPanelData } from './xml-completion-types';

export type DoubleClickXmlTarget =
  | {
      kind: 'element-name';
      name: string;
      range: vscode.Range;
      isClosing: boolean;
      parentPath: string[];
      elementPath: string[];
    }
  | {
      kind: 'attribute-name';
      name: string;
      range: vscode.Range;
      elementPath: string[];
    }
  | {
      kind: 'attribute-value';
      attrName: string;
      value: string;
      range: vscode.Range;
      elementPath: string[];
    }
  | {
      kind: 'text-value';
      value: string;
      range: vscode.Range;
      elementPath: string[];
    };

function isInsideCommentPiOrCdata(textBefore: string): boolean {
  const checks: Array<[string, string]> = [
    ['<!--', '-->'],
    ['<![CDATA[', ']]>'],
    ['<?', '?>'],
  ];
  for (const [open, close] of checks) {
    const lastOpen = textBefore.lastIndexOf(open);
    if (lastOpen >= 0) {
      const lastClose = textBefore.lastIndexOf(close);
      if (lastClose < lastOpen) return true;
    }
  }
  return false;
}

/**
 * Pure detector for single-token mouse selections (e.g. double-click) on XML
 * element tag names, attribute names, quoted attribute values, or leaf text values.
 */
export function detectXmlDoubleClickTarget(
  document: vscode.TextDocument,
  selection: vscode.Selection,
): DoubleClickXmlTarget | null {
  if (selection.isEmpty || selection.start.line !== selection.end.line) return null;
  const selectedText = document.getText(selection);
  if (!selectedText || /\s/.test(selectedText)) return null;

  const fullText = document.getText();
  const selStart = document.offsetAt(selection.start);
  const selEnd = document.offsetAt(selection.end);
  const textBefore = fullText.slice(0, selStart);
  if (isInsideCommentPiOrCdata(textBefore)) return null;

  // 1. Opening/closing tag name OR attribute name
  const token = getXmlTokenAtOffset(fullText, selStart);
  if (token && token.rangeStart === selStart && token.rangeEnd === selEnd) {
    if (token.kind === 'element') {
      const ltPos = fullText.lastIndexOf('<', selStart);
      if (ltPos < 0) return null;
      const isClosing = fullText[ltPos + 1] === '/';
      const parentPath = isClosing
        ? token.elementPath.slice(0, -1)
        : buildParentPathWithSibling(fullText.slice(0, ltPos)).parentPath;
      if (parentPath.length === 0) return null;
      return {
        kind: 'element-name',
        name: token.elementLocalName,
        range: new vscode.Range(selection.start, selection.end),
        isClosing,
        parentPath,
        elementPath: token.elementPath,
      };
    }
    if (token.kind === 'attribute' && token.attributeName) {
      return {
        kind: 'attribute-name',
        name: token.attributeName,
        range: new vscode.Range(selection.start, selection.end),
        elementPath: token.elementPath,
      };
    }
  }

  // 2. Quoted attribute value: attrName="value" or attrName='value'
  const lineText = document.lineAt(selection.start.line).text;
  const lineStartChar = selection.start.character;
  const lineEndChar = selection.end.character;
  const beforeOnLine = lineText.slice(0, lineStartChar);
  const afterOnLine = lineText.slice(lineEndChar);

  const openQuoteIdx = Math.max(beforeOnLine.lastIndexOf('"'), beforeOnLine.lastIndexOf("'"));
  if (openQuoteIdx >= 0 && !beforeOnLine.slice(openQuoteIdx + 1).includes('<') && !beforeOnLine.slice(openQuoteIdx + 1).includes('>')) {
    const q = beforeOnLine[openQuoteIdx];
    const closeQuoteRel = afterOnLine.indexOf(q);
    if (closeQuoteRel >= 0 && !afterOnLine.slice(0, closeQuoteRel).includes('<') && !afterOnLine.slice(0, closeQuoteRel).includes('>')) {
      const attrMatch = beforeOnLine.slice(0, openQuoteIdx).match(/([\w.:-]+)\s*=\s*$/);
      if (attrMatch) {
        const attrRaw = attrMatch[1];
        if (attrRaw === 'xmlns' || attrRaw.startsWith('xmlns:') || attrRaw.startsWith('xsi:')) {
          return null;
        }
        const attrName = attrRaw.includes(':') ? attrRaw.slice(attrRaw.indexOf(':') + 1) : attrRaw;
        const valStartChar = openQuoteIdx + 1;
        const valEndChar = lineEndChar + closeQuoteRel;
        const fullVal = lineText.slice(valStartChar, valEndChar);
        if (fullVal.trim() === selectedText) {
          const ltOffset = fullText.lastIndexOf('<', selStart);
          const tagToken = ltOffset >= 0 ? getXmlTokenAtOffset(fullText, ltOffset + 1) : null;
          if (tagToken && tagToken.kind === 'element') {
            return {
              kind: 'attribute-value',
              attrName,
              value: fullVal,
              range: new vscode.Range(selection.start.line, valStartChar, selection.start.line, valEndChar),
              elementPath: tagToken.elementPath,
            };
          }
        }
      }
    }
  }

  // 3. Leaf element text value: <tag>value</tag>
  const lastGt = beforeOnLine.lastIndexOf('>');
  const nextLt = afterOnLine.indexOf('<');
  if (
    lastGt >= 0 &&
    nextLt >= 0 &&
    !beforeOnLine.slice(lastGt + 1).includes('<') &&
    afterOnLine.slice(nextLt).startsWith('</')
  ) {
    const rawBetween = lineText.slice(lastGt + 1, lineEndChar + nextLt);
    const trimmed = rawBetween.trim();
    if (trimmed === selectedText) {
      const leading = rawBetween.length - rawBetween.trimStart().length;
      const startCol = lastGt + 1 + leading;
      const endCol = startCol + trimmed.length;
      const elemPath = buildParentPathWithSibling(fullText.slice(0, selStart)).parentPath;
      if (elemPath.length > 0) {
        return {
          kind: 'text-value',
          value: trimmed,
          range: new vscode.Range(selection.start.line, startCol, selection.start.line, endCol),
          elementPath: elemPath,
        };
      }
    }
  }

  return null;
}

export interface DoubleClickSuggestSink {
  setPendingDoubleClickTarget(uri: string, target: DoubleClickXmlTarget): void;
}

export class XmlDoubleClickSuggestController implements vscode.Disposable {
  private readonly disposable: vscode.Disposable;
  private suppressNextSelection = false;
  private seq = 0;

  constructor(
    private readonly engineClient: EngineClient,
    private readonly schemaService: SchemaService,
    private readonly sink: DoubleClickSuggestSink,
  ) {
    this.disposable = vscode.window.onDidChangeTextEditorSelection((event) => {
      void this.onSelectionChange(event);
    });
  }

  dispose(): void {
    this.disposable.dispose();
  }

  private async onSelectionChange(event: vscode.TextEditorSelectionChangeEvent): Promise<void> {
    if (this.suppressNextSelection) {
      this.suppressNextSelection = false;
      return;
    }
    if (event.kind !== vscode.TextEditorSelectionChangeKind.Mouse) return;
    if (event.selections.length !== 1) return;
    const editor = event.textEditor;
    const doc = editor.document;
    if (doc.languageId !== 'xml' || doc.uri.fsPath.toLowerCase().endsWith('.xsd')) return;
    const enabled = vscode.workspace
      .getConfiguration('xmlVisualEditor', doc.uri)
      .get<boolean>('editor.suggestOnDoubleClick', true);
    if (!enabled || !this.engineClient.isReady()) return;

    const schemaId = this.schemaService.getSchemaIdForDocument(doc.uri.toString());
    if (!schemaId) return;

    const target = detectXmlDoubleClickTarget(doc, event.selections[0]);
    if (!target) return;

    const mySeq = ++this.seq;
    const docId = doc.uri.toString();
    const hasOptions = await this.checkHasSchemaOptions(doc, docId, schemaId, target);
    if (!hasOptions || mySeq !== this.seq) return;
    if (vscode.window.activeTextEditor !== editor) return;

    this.sink.setPendingDoubleClickTarget(docId, target);
    // Keep full token highlighted while placing active cursor at start so VS Code shows all options
    this.suppressNextSelection = true;
    editor.selection = new vscode.Selection(target.range.end, target.range.start);
    await vscode.commands.executeCommand('editor.action.triggerSuggest');
  }

  private async checkHasSchemaOptions(
    doc: vscode.TextDocument,
    docId: string,
    schemaId: string,
    target: DoubleClickXmlTarget,
  ): Promise<boolean> {
    try {
      await this.engineClient.sendRequest('document.update', { doc_id: docId, content: doc.getText() });
    } catch {
      /* ignore sync error */
    }
    const stripIdx = (s: string): string => s.replace(/\[\d+\]$/, '');
    try {
      if (target.kind === 'element-name') {
        const res = (await this.engineClient.sendRequest('helper.getElementsPanelData', {
          schema_id: schemaId,
          element_name: stripIdx(target.parentPath[target.parentPath.length - 1]),
          element_path: target.parentPath,
          doc_id: docId,
        })) as ElementsPanelData | null;
        return Boolean(res?.content_model && res.content_model.length > 0);
      }
      if (target.kind === 'attribute-name') {
        const res = (await this.engineClient.sendRequest('helper.getAttributesPanelData', {
          schema_id: schemaId,
          element_name: stripIdx(target.elementPath[target.elementPath.length - 1]),
          element_path: target.elementPath,
          doc_id: docId,
        })) as AttributesPanelData | null;
        return Boolean(res?.attributes && res.attributes.length > 0);
      }
      if (target.kind === 'attribute-value') {
        const res = (await this.engineClient.sendRequest('helper.getAttributesPanelData', {
          schema_id: schemaId,
          element_name: stripIdx(target.elementPath[target.elementPath.length - 1]),
          element_path: target.elementPath,
          doc_id: docId,
        })) as AttributesPanelData | null;
        const attr = res?.attributes?.find((a) => a.name === target.attrName);
        if (!attr) return false;
        if (attr.enum_values && attr.enum_values.length > 0) return true;
        return Boolean(attr.type_name && (attr.type_name === 'boolean' || attr.type_name.endsWith(':boolean')));
      }
      const details = (await this.engineClient.sendRequest('helper.getNodeDetails', {
        schema_id: schemaId,
        element_name: stripIdx(target.elementPath[target.elementPath.length - 1]),
        element_path: target.elementPath,
        doc_id: docId,
      })) as { type_name?: string; enum_values?: string[] } | null;
      if (details?.enum_values && details.enum_values.length > 0) return true;
      return Boolean(details?.type_name && (details.type_name === 'boolean' || details.type_name.endsWith(':boolean')));
    } catch {
      return false;
    }
  }
}
