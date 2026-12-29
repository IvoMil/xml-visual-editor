import * as vscode from 'vscode';
import type { ContentModelNode } from '../shared/schema-table-renderer';
import { getFirstInsertableElement } from '../shared/schema-table-renderer';
import type { FlatCompletionEntry } from './xml-completion-types';

export function stripPathIndex(segment: string): string {
  return segment.replace(/\[\d+\]$/, '');
}

export function flattenContentModel(
  nodes: ContentModelNode[],
  schemaOrderStart: number,
  parentActiveBranch?: string,
  depth = 0,
): FlatCompletionEntry[] {
  const entries: FlatCompletionEntry[] = [];
  let order = schemaOrderStart;

  for (const node of nodes) {
    if (node.node_type === 'choice') {
      entries.push({
        type: 'choice_header',
        name: 'choice',
        node,
        inChoiceGroup: false,
        isInactiveBranch: false,
        schemaOrder: order++,
        depth,
      });
      const ab = node.active_branch;
      for (const child of node.children) {
        let inactive: boolean;
        if (!ab) {
          inactive = false;
        } else if (child.node_type === 'element') {
          inactive = child.name !== ab;
        } else {
          // Sequence/all branch: active if any child element matches active_branch
          inactive = !(child.children ?? []).some((c) => c.name === ab);
        }
        if (child.node_type === 'element' && child.name && !child.is_wildcard) {
          entries.push({
            type: 'element',
            name: child.name,
            node: child,
            inChoiceGroup: true,
            isInactiveBranch: inactive,
            schemaOrder: order++,
            depth: depth + 1,
            parentChoiceExhausted: node.is_exhausted,
            parentChoiceNode: node,
          });
        } else if (child.node_type === 'sequence' || child.node_type === 'all') {
          const nested = flattenContentModel([child], order, inactive ? ab : undefined, depth + 1);
          for (const n of nested) {
            n.inChoiceGroup = true;
            n.parentChoiceExhausted = node.is_exhausted;
            n.parentChoiceNode = node;
            if (inactive) n.isInactiveBranch = true;
          }
          entries.push(...nested);
          order += nested.length;
        }
      }
    } else if (node.node_type === 'element' && node.name && !node.is_wildcard) {
      const inactive = !!parentActiveBranch && node.name !== parentActiveBranch;
      entries.push({
        type: 'element',
        name: node.name,
        node,
        inChoiceGroup: false,
        isInactiveBranch: inactive,
        schemaOrder: order++,
        depth,
      });
    } else if (node.node_type === 'sequence' || node.node_type === 'all') {
      if (depth > 0 && node.children.length > 1) {
        entries.push({
          type: 'sequence_header',
          name: 'sequence',
          node,
          inChoiceGroup: false,
          isInactiveBranch: false,
          schemaOrder: order++,
          depth,
        });
      }
      const nested = flattenContentModel(node.children, order, parentActiveBranch, depth + 1);
      entries.push(...nested);
      order += nested.length;
    }
  }

  return entries;
}

export function collectElementNames(nodes: ContentModelNode[]): string[] {
  return nodes.flatMap((n) =>
    n.node_type === 'element' && n.name && !n.is_wildcard
      ? [n.name]
      : n.children
        ? collectElementNames(n.children)
        : [],
  );
}

/**
 * Computes compact, clean Unicode tree connector prefixes over the filtered
 * flat completion list:
 * - Root items (`vDepth === 0`): no leading stub (clean next to VS Code kind icon)
 * - Nested items (`vDepth >= 1`): `│ ` ancestor trunks + `├ ` / `└ ` branches
 */
export function computeCompletionTreePrefixes(flat: readonly FlatCompletionEntry[]): string[] {
  const parentOf: number[] = new Array<number>(flat.length).fill(-1);
  const vDepthOf: number[] = new Array<number>(flat.length).fill(0);
  const childrenByParent = new Map<number, number[]>();
  const stack: number[] = [];

  for (let i = 0; i < flat.length; i++) {
    const entry = flat[i];
    while (stack.length > 0 && flat[stack[stack.length - 1]].depth >= entry.depth) {
      stack.pop();
    }
    const parentIdx = stack.length > 0 ? stack[stack.length - 1] : -1;
    parentOf[i] = parentIdx;
    vDepthOf[i] = stack.length;
    if (parentIdx >= 0) {
      let list = childrenByParent.get(parentIdx);
      if (!list) {
        list = [];
        childrenByParent.set(parentIdx, list);
      }
      list.push(i);
    }
    if (entry.type === 'choice_header' || entry.type === 'sequence_header') {
      stack.push(i);
    }
  }

  return flat.map((_entry, idx) => {
    if (vDepthOf[idx] === 0) return '';

    const ancCols: string[] = [];
    let cur = parentOf[idx];
    while (cur >= 0) {
      const ancParent = parentOf[cur];
      if (ancParent >= 0) {
        const ancSibs = childrenByParent.get(ancParent) ?? [];
        const pos = ancSibs.indexOf(cur);
        const hasMore = pos >= 0 && pos < ancSibs.length - 1;
        ancCols.push(hasMore ? '\u2502\u00A0' : '\u00A0\u00A0');
      }
      cur = ancParent;
    }
    ancCols.reverse();

    const sibs = childrenByParent.get(parentOf[idx]) ?? [];
    const sibPos = sibs.indexOf(idx);
    const hasNext = sibPos >= 0 && sibPos < sibs.length - 1;
    const branch = hasNext ? '\u251C ' : '\u2514 ';
    return ancCols.join('') + branch;
  });
}

export function buildHeaderItem(
  entry: FlatCompletionEntry,
  replaceRange: vscode.Range | undefined,
  parentPath: string[],
  schemaId: string,
  docId: string,
  treePrefix?: string,
): vscode.CompletionItem {
  let label: string;
  let detail: string;
  let desc: string;
  const prefix = treePrefix ?? '';
  const maxStr = entry.node.max_occurs === 'unbounded' ? '\u221E' : String(entry.node.max_occurs);
  const cardinality = `${entry.node.min_occurs}..${maxStr}`;
  const isSatisfied = entry.node.is_exhausted || entry.node.current_count > 0;
  desc = isSatisfied
    ? `\u2713 ${cardinality}`
    : entry.node.min_occurs > 0
      ? `${cardinality} req`
      : cardinality;

  if (entry.type === 'choice_header') {
    const count = entry.node.children.length;
    label = `${prefix}\u25C7`;
    detail = entry.node.active_branch
      ? ` choice (active: ${entry.node.active_branch})`
      : ` choice (${count} options)`;
  } else {
    const isAll = entry.node.node_type === 'all';
    label = `${prefix}${isAll ? '\u2295' : '\u25B7'}`;
    detail = ` ${isAll ? 'all' : 'sequence'} (${entry.node.children.length})`;
  }
  const kind =
    entry.type === 'choice_header'
      ? vscode.CompletionItemKind.Enum
      : vscode.CompletionItemKind.Constant;
  const item = new vscode.CompletionItem({ label, detail, description: desc }, kind);
  item.sortText = '1' + String(entry.schemaOrder).padStart(5, '0');
  item.insertText = '';
  const nameFilter = collectElementNames(entry.node.children).join(' ');
  item.filterText = replaceRange ? '<' + nameFilter : nameFilter;
  if (replaceRange) item.range = replaceRange;

  const firstElement = getFirstInsertableElement(entry.node);
  if (firstElement) {
    item.command = {
      command: 'xmlVisualEditor.completionInsertElement',
      title: 'Insert Element',
      arguments: [firstElement, parentPath, schemaId, docId, true],
    };
  }

  return item;
}

export function detectElementReplaceRange(
  document: vscode.TextDocument,
  position: vscode.Position,
): vscode.Range | undefined {
  const line = document.lineAt(position.line).text;
  const textBefore = line.substring(0, position.character);
  let ltPos = -1;
  for (let i = textBefore.length - 1; i >= 0; i--) {
    const ch = textBefore[i];
    if (ch === '<') {
      ltPos = i;
      break;
    }
    if (!/[a-zA-Z0-9_\-.:]/i.test(ch)) {
      break;
    }
  }
  if (ltPos >= 0) {
    const range = new vscode.Range(new vscode.Position(position.line, ltPos), position);
    return range;
  }
  return undefined;
}

export function detectAttributeValueRange(
  document: vscode.TextDocument,
  position: vscode.Position,
): vscode.Range | undefined {
  const line = document.lineAt(position.line).text;
  let start = position.character;
  let end = position.character;

  // Scan backward for opening quote
  let i = position.character - 1;
  while (i >= 0) {
    const ch = line[i];
    if (ch === '"' || ch === "'") {
      start = i + 1;
      break;
    }
    if (ch === '<' || ch === '>') {
      return undefined;
    }
    i--;
  }

  // Scan forward for closing quote
  const quoteChar = i >= 0 ? line[i] : '"';
  let j = position.character;
  while (j < line.length) {
    if (line[j] === quoteChar) {
      end = j;
      break;
    }
    if (line[j] === '<' || line[j] === '>') {
      end = j;
      break;
    }
    j++;
  }

  if (start <= end) {
    return new vscode.Range(position.line, start, position.line, end);
  }
  return undefined;
}

export function detectTextContentRange(
  document: vscode.TextDocument,
  position: vscode.Position,
): vscode.Range | undefined {
  const text = document.getText();
  const offset = document.offsetAt(position);

  let startOffset = -1;
  for (let i = offset - 1; i >= 0; i--) {
    if (text[i] === '>') {
      startOffset = i + 1;
      break;
    }
    if (text[i] === '<') return undefined;
  }

  let endOffset = offset;
  for (let i = offset; i < text.length - 1; i++) {
    if (text[i] === '<' && text[i + 1] === '/') {
      endOffset = i;
      break;
    }
  }

  if (startOffset >= 0) {
    return new vscode.Range(document.positionAt(startOffset), document.positionAt(endOffset));
  }
  return undefined;
}
