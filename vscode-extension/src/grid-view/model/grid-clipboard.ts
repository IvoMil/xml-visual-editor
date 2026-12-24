import { GridModel } from './grid-model';
import { GridNode } from './grid-node';
import { CellRangeRect } from './grid-cell-selection';
import { GridColumnPastePayload } from '../../shared-protocol/grid-protocol';
import {
  findRowCommentForSuffix,
  parseCommentColumnKey,
} from '../view/emit-hybrid-helpers';

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlAttr(text: string): string {
  return escapeXmlText(text).replace(/"/g, '&quot;');
}

/** Serialize a `GridNode` subtree back into well-formed, indented XML. */
export function serializeGridNodeXml(node: GridNode, indent = ''): string {
  if (node.type === 'comment') {
    return `${indent}<!--${node.value}-->`;
  }
  const attrs = node.attributes
    .map((a) => ` ${a.name}="${escapeXmlAttr(a.value)}"`)
    .join('');

  if (node.children.length === 0) {
    if (!node.value) {
      return `${indent}<${node.name}${attrs}/>`;
    }
    return `${indent}<${node.name}${attrs}>${escapeXmlText(node.value)}</${node.name}>`;
  }

  const lines: string[] = [`${indent}<${node.name}${attrs}>`];
  for (const child of node.children) {
    lines.push(serializeGridNodeXml(child, `${indent}  `));
  }
  lines.push(`${indent}</${node.name}>`);
  return lines.join('\n');
}

function parseColumnSuffix(columnId: string): string {
  const marker = '#col/';
  const idx = columnId.indexOf(marker);
  return idx >= 0 ? columnId.slice(idx + marker.length) : columnId;
}

function findParentOf(root: GridNode | null, targetId: string): GridNode | null {
  if (!root) return null;
  for (const ch of root.children) {
    if (ch.nodeId === targetId) return root;
    const found = findParentOf(ch, targetId);
    if (found) return found;
  }
  return null;
}

/**
 * Expand a `#group` section ID (e.g. `/grids[1]/irregular[1]#group`) into ALL
 * contiguous same-tag sibling nodes in that table run; for regular node IDs
 * returns the single matching node.
 */
export function expandRowOrGroupNodes(model: GridModel, rawId: string): GridNode[] {
  const isGroup = rawId.endsWith('#group');
  const cleanId = isGroup ? rawId.slice(0, -'#group'.length) : rawId;
  const first = model.findNode(cleanId);
  if (!first) return [];
  if (!isGroup) return [first];

  const parent = findParentOf(model.getRoot(), first.nodeId);
  if (!parent) return [first];
  const startIdx = parent.children.indexOf(first);
  if (startIdx < 0) return [first];

  const out: GridNode[] = [];
  for (let i = startIdx; i < parent.children.length; i++) {
    const ch = parent.children[i];
    if (ch.type !== 'element' || ch.name !== first.name) break;
    out.push(ch);
  }
  return out.length > 0 ? out : [first];
}

function resolveRowsForColumns(model: GridModel, columnIds: readonly string[]): GridNode[] {
  if (columnIds.length === 0) return [];
  const parentId = columnIds[0].split('#col/')[0];
  const parent = model.findNode(parentId);
  if (!parent) return [];
  if (!parent.isTableLike) return [parent];

  const firstSuffix = parseColumnSuffix(columnIds[0]);
  const isAttr = firstSuffix.startsWith('@');
  const colName = isAttr ? firstSuffix.slice(1) : firstSuffix;

  // Match the contiguous same-tag sibling run that owns this column
  let run: GridNode[] = [];
  let firstRun: GridNode[] = [];
  const matchesCol = (nodes: GridNode[]): boolean =>
    nodes.some((n) =>
      isAttr
        ? n.attributes.some((a) => a.name === colName)
        : n.children.some((c) => c.type === 'element' && c.name === colName),
    );

  for (const ch of parent.children) {
    if (ch.type !== 'element') {
      if (run.length >= 2) {
        if (firstRun.length === 0) firstRun = run;
        if (matchesCol(run)) return run;
      }
      run = [];
      continue;
    }
    if (run.length === 0 || run[0].name === ch.name) {
      run.push(ch);
    } else {
      if (run.length >= 2) {
        if (firstRun.length === 0) firstRun = run;
        if (matchesCol(run)) return run;
      }
      run = [ch];
    }
  }
  if (run.length >= 2) {
    if (firstRun.length === 0) firstRun = run;
    if (matchesCol(run)) return run;
  }
  return firstRun.length > 0 ? firstRun : parent.children.filter((c) => c.type === 'element');
}

/** Extract column header + row values for selected columns (for Excel-style column paste). */
export function extractCopiedColumns(
  model: GridModel,
  columnIds: readonly string[],
): GridColumnPastePayload[] {
  const rows = resolveRowsForColumns(model, columnIds);
  if (rows.length === 0) return [];
  const out: GridColumnPastePayload[] = [];
  for (const cid of columnIds) {
    const suffix = parseColumnSuffix(cid);
    if (!suffix || suffix === '(value)' || suffix === 'Abc') continue;
    const isAttr = suffix.startsWith('@');
    const name = isAttr ? suffix.slice(1) : suffix;
    const values = rows.map((row) => readCellValue(row, cid));
    out.push({ name, isAttr, values });
  }
  return out;
}

/** Read the plain scalar text value of a table cell (`rowNode` + `columnId`). */
export function readCellValue(rowNode: GridNode, columnId: string): string {
  const suffix = parseColumnSuffix(columnId);
  if (parseCommentColumnKey(suffix)) {
    const cm = findRowCommentForSuffix(rowNode, suffix);
    return cm ? cm.value : '';
  }
  if (suffix === '(value)' || suffix === 'Abc') {
    return rowNode.value;
  }
  if (suffix.startsWith('@')) {
    const attrName = suffix.slice(1);
    return rowNode.attributes.find((a) => a.name === attrName)?.value ?? '';
  }
  const child = rowNode.children.find((c) => c.type === 'element' && c.name === suffix);
  if (!child) return '';
  if (child.value) return child.value;
  if (child.children.length > 0) {
    return child.children.map((c) => c.value).filter(Boolean).join(', ');
  }
  return '';
}

/** Serialize a single table cell as an XML fragment (`<col>val</col>` or `attr="val"`). */
export function serializeCellXml(rowNode: GridNode, columnId: string): string {
  const suffix = parseColumnSuffix(columnId);
  if (parseCommentColumnKey(suffix)) {
    const cm = findRowCommentForSuffix(rowNode, suffix);
    return cm ? `<!--${cm.value}-->` : '';
  }
  if (suffix === '(value)' || suffix === 'Abc') {
    return serializeGridNodeXml(rowNode);
  }
  if (suffix.startsWith('@')) {
    const attrName = suffix.slice(1);
    const val = rowNode.attributes.find((a) => a.name === attrName)?.value ?? '';
    return `${attrName}="${escapeXmlAttr(val)}"`;
  }
  const child = rowNode.children.find((c) => c.type === 'element' && c.name === suffix);
  if (!child) return `<${suffix}/>`;
  return serializeGridNodeXml(child);
}

/** Copy selection as XML (`Ctrl+C`, XMLSpy-style). */
export function serializeSelectionAsXml(
  model: GridModel,
  opts: {
    cellRange: CellRangeRect | null;
    rowNodeIds: readonly string[];
    columnIds: readonly string[];
  },
): string {
  if (opts.cellRange) {
    const lines: string[] = [];
    for (const rId of opts.cellRange.rowNodeIds) {
      const row = model.findNode(rId);
      if (!row) continue;
      for (const cId of opts.cellRange.columnIds) {
        lines.push(serializeCellXml(row, cId));
      }
    }
    return lines.join('\n');
  }

  if (opts.columnIds.length > 0) {
    const rows = resolveRowsForColumns(model, opts.columnIds);
    const lines: string[] = [];
    for (const row of rows) {
      for (const cId of opts.columnIds) {
        lines.push(serializeCellXml(row, cId));
      }
    }
    return lines.join('\n');
  }

  const parts: string[] = [];
  const seen = new Set<string>();
  for (const id of opts.rowNodeIds) {
    if (id.includes('/@')) {
      const [ownerId, attrPart] = id.split('/@');
      const owner = model.findNode(ownerId);
      const attr = owner?.attributes.find((a) => a.name === attrPart);
      if (attr) parts.push(`${attr.name}="${escapeXmlAttr(attr.value)}"`);
      continue;
    }
    if (id.endsWith('/#text')) {
      const owner = model.findNode(id.slice(0, -'/#text'.length));
      if (owner) parts.push(escapeXmlText(owner.value));
      continue;
    }
    for (const node of expandRowOrGroupNodes(model, id)) {
      if (seen.has(node.nodeId)) continue;
      seen.add(node.nodeId);
      parts.push(serializeGridNodeXml(node));
    }
  }
  return parts.join('\n');
}

function formatCsvCell(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function readNodePlainValue(node: GridNode): string {
  if (node.value) return node.value;
  if (node.children.length > 0) {
    return node.children
      .filter((c) => c.type === 'element')
      .map((c) => readNodePlainValue(c))
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

function formatValuesMatrix(
  model: GridModel,
  opts: {
    cellRange: CellRangeRect | null;
    rowNodeIds: readonly string[];
    columnIds: readonly string[];
  },
  delimiter: '\t' | ',',
): string {
  const joinRow = (cells: string[]): string => {
    if (cells.length <= 1) return cells[0] ?? '';
    return delimiter === ',' ? cells.map(formatCsvCell).join(',') : cells.join('\t');
  };

  if (opts.cellRange) {
    const rows: string[] = [];
    for (const rId of opts.cellRange.rowNodeIds) {
      const row = model.findNode(rId);
      if (!row) continue;
      rows.push(joinRow(opts.cellRange.columnIds.map((cId) => readCellValue(row, cId))));
    }
    return rows.join('\n');
  }

  if (opts.columnIds.length > 0) {
    const tableRows = resolveRowsForColumns(model, opts.columnIds);
    return tableRows
      .map((row) => joinRow(opts.columnIds.map((cId) => readCellValue(row, cId))))
      .join('\n');
  }

  const lines: string[] = [];
  const seen = new Set<string>();
  for (const id of opts.rowNodeIds) {
    if (id.includes('/@')) {
      const [ownerId, attrPart] = id.split('/@');
      const owner = model.findNode(ownerId);
      const attr = owner?.attributes.find((a) => a.name === attrPart);
      if (attr) lines.push(attr.value);
      continue;
    }
    if (id.endsWith('/#text')) {
      const owner = model.findNode(id.slice(0, -'/#text'.length));
      if (owner) lines.push(owner.value);
      continue;
    }
    for (const node of expandRowOrGroupNodes(model, id)) {
      if (seen.has(node.nodeId)) continue;
      seen.add(node.nodeId);
      if (node.children.length === 0 && node.attributes.length === 0) {
        lines.push(node.value);
      } else {
        const vals = [
          ...node.attributes.map((a) => a.value),
          ...node.children.filter((c) => c.type === 'element').map((c) => readNodePlainValue(c)),
        ];
        lines.push(joinRow(vals));
      }
    }
  }
  return lines.join('\n');
}

/** Copy selection as Values Only (tab-separated TSV matrix). */
export function serializeSelectionAsTsv(
  model: GridModel,
  opts: {
    cellRange: CellRangeRect | null;
    rowNodeIds: readonly string[];
    columnIds: readonly string[];
  },
): string {
  return formatValuesMatrix(model, opts, '\t');
}

/** Copy selection as Values Only in clean CSV format (plain lines with no comma for single-column copy). */
export function serializeSelectionAsCsv(
  model: GridModel,
  opts: {
    cellRange: CellRangeRect | null;
    rowNodeIds: readonly string[];
    columnIds: readonly string[];
  },
): string {
  return formatValuesMatrix(model, opts, ',');
}

/** Parse clipboard TSV/Excel text into a 2D matrix of strings. */
export function parseTsvMatrix(text: string): string[][] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const trimmed = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  if (trimmed.length === 0) return [];
  return trimmed.split('\n').map((line) => line.split('\t'));
}
