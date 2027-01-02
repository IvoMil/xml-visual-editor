import * as vscode from 'vscode';
import type { EngineClient } from '../engine/engine-client';
import { flattenContentModel, stripPathIndex } from './completion-helpers';
import { findMatchingTagPair } from './xml-tag-match';
import type { DoubleClickXmlTarget } from './xml-double-click-suggest';
import type { AttributesPanelData, ElementsPanelData } from './xml-completion-types';

function resolveEnumValues(enumValues?: string[], typeName?: string): string[] {
  if (enumValues && enumValues.length > 0) return enumValues;
  if (typeName && (typeName === 'boolean' || typeName.endsWith(':boolean'))) {
    return ['true', 'false'];
  }
  return [];
}

/**
 * Builds replacement-safe CompletionList entries for a double-clicked XML element
 * tag name (with paired opening/closing tag rename), attribute name, attribute enum
 * value, or leaf element enum/boolean value.
 */
export async function buildDoubleClickCompletionList(
  engineClient: EngineClient,
  docId: string,
  schemaId: string,
  document: vscode.TextDocument,
  target: DoubleClickXmlTarget,
  token: vscode.CancellationToken,
): Promise<vscode.CompletionList | null> {
  if (target.kind === 'element-name') {
    const res = (await engineClient.sendRequest('helper.getElementsPanelData', {
      schema_id: schemaId,
      element_name: stripPathIndex(target.parentPath[target.parentPath.length - 1]),
      element_path: target.parentPath,
      doc_id: docId,
    })) as ElementsPanelData | null;
    if (token.isCancellationRequested || !res?.content_model?.length) return null;

    const flat = flattenContentModel(res.content_model, 0).filter((e) => e.type === 'element');
    const seen = new Set<string>();
    const fullText = document.getText();
    const pair = findMatchingTagPair(fullText, document.offsetAt(target.range.start));
    const partnerRange = pair
      ? target.isClosing
        ? new vscode.Range(document.positionAt(pair.openNameStart), document.positionAt(pair.openNameEnd))
        : new vscode.Range(document.positionAt(pair.closeNameStart), document.positionAt(pair.closeNameEnd))
      : undefined;

    const items: vscode.CompletionItem[] = [];
    for (const entry of flat) {
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      const isCurrent = entry.name === target.name;
      const item = new vscode.CompletionItem(
        entry.name,
        isCurrent ? vscode.CompletionItemKind.Reference : vscode.CompletionItemKind.Class,
      );
      item.detail = isCurrent ? '(current)' : entry.node.type_name || 'element';
      if (entry.node.documentation) {
        item.documentation = new vscode.MarkdownString(entry.node.documentation);
      }
      item.insertText = entry.name;
      item.filterText = entry.name;
      item.range = target.range;
      item.sortText = String(entry.schemaOrder).padStart(5, '0');
      if (isCurrent) item.preselect = true;
      if (partnerRange) {
        item.additionalTextEdits = [vscode.TextEdit.replace(partnerRange, entry.name)];
      }
      items.push(item);
    }
    return items.length > 0 ? new vscode.CompletionList(items, false) : null;
  }

  if (target.kind === 'attribute-name') {
    const res = (await engineClient.sendRequest('helper.getAttributesPanelData', {
      schema_id: schemaId,
      element_name: stripPathIndex(target.elementPath[target.elementPath.length - 1]),
      element_path: target.elementPath,
      doc_id: docId,
    })) as AttributesPanelData | null;
    if (token.isCancellationRequested || !res?.attributes?.length) return null;

    const candidates = res.attributes.filter((a) => !a.is_set || a.name === target.name);
    if (candidates.length === 0) return null;
    const items = candidates.map((attr) => {
      const isCurrent = attr.name === target.name;
      const isReq = attr.use === 'required';
      const item = new vscode.CompletionItem(
        { label: attr.name, description: isCurrent ? '(current)' : isReq ? '@ (required)' : '@ (optional)' },
        vscode.CompletionItemKind.Property,
      );
      if (attr.type_name) item.detail = attr.type_name;
      if (attr.documentation) item.documentation = new vscode.MarkdownString(attr.documentation);
      item.insertText = attr.name;
      item.filterText = attr.name;
      item.range = target.range;
      item.sortText = (isReq ? '0' : '1') + attr.name;
      if (isCurrent) item.preselect = true;
      return item;
    });
    return new vscode.CompletionList(items, false);
  }

  if (target.kind === 'attribute-value') {
    const res = (await engineClient.sendRequest('helper.getAttributesPanelData', {
      schema_id: schemaId,
      element_name: stripPathIndex(target.elementPath[target.elementPath.length - 1]),
      element_path: target.elementPath,
      doc_id: docId,
    })) as AttributesPanelData | null;
    if (token.isCancellationRequested) return null;
    const attr = res?.attributes?.find((a) => a.name === target.attrName);
    const values = resolveEnumValues(attr?.enum_values, attr?.type_name);
    if (values.length === 0) return null;
    const items = values.map((value, idx) => {
      const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.EnumMember);
      item.sortText = String(idx).padStart(5, '0');
      item.range = target.range;
      item.insertText = value;
      if (value === target.value) item.preselect = true;
      return item;
    });
    return new vscode.CompletionList(items, false);
  }

  const details = (await engineClient.sendRequest('helper.getNodeDetails', {
    schema_id: schemaId,
    element_name: stripPathIndex(target.elementPath[target.elementPath.length - 1]),
    element_path: target.elementPath,
    doc_id: docId,
  })) as { type_name?: string; enum_values?: string[] } | null;
  if (token.isCancellationRequested) return null;
  const values = resolveEnumValues(details?.enum_values, details?.type_name);
  if (values.length === 0) return null;
  const items = values.map((value, idx) => {
    const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.EnumMember);
    item.sortText = String(idx).padStart(5, '0');
    item.range = target.range;
    item.insertText = value;
    if (value === target.value) item.preselect = true;
    return item;
  });
  return new vscode.CompletionList(items, false);
}
