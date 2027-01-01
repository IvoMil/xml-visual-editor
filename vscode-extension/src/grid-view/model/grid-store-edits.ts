import { GridModel } from './grid-model';
import { GridNode } from './grid-node';
import { GridSelectionModel } from './grid-selection';
import {
  CellCoord,
  CellRangeRect,
  GridCellSelectionModel,
} from './grid-cell-selection';
import { GridColumnPastePayload } from '../../shared-protocol/grid-protocol';
import {
  findRowCommentForSuffix,
  parseCommentColumnKey,
} from './hybrid-columns';
import {
  expandRowOrGroupNodes,
  extractCopiedColumns,
  parseTsvMatrix,
  serializeSelectionAsCsv,
  serializeSelectionAsTsv,
  serializeSelectionAsXml,
} from './grid-clipboard';
import { collectRenderableIds } from './collect-renderable-ids';
import { RowDepthEntry, pickInnermostExpanded } from './batch-expand-helpers';

export interface PendingPasteSelection {
  tableParentId: string;
  anchorRowId: string;
  anchorColId: string;
  rowCount: number;
  colCount: number;
  columnOrder?: string[];
}

export function computePendingPasteSelection(
  anchor: CellCoord,
  payload: string,
  isTsv: boolean,
  columnOrder?: string[],
): PendingPasteSelection | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  if (!isTsv && trimmed.startsWith('<') && trimmed.endsWith('>')) {
    const matches = trimmed.match(/<[A-Za-z_:][^/>]*?(?:\/>|>[\s\S]*?<\/[A-Za-z_:][^>]*>)/g);
    const count = matches ? matches.length : 1;
    return {
      tableParentId: anchor.tableParentId,
      anchorRowId: anchor.rowNodeId,
      anchorColId: anchor.columnId,
      rowCount: Math.max(1, count),
      colCount: 1,
      columnOrder,
    };
  }
  const matrix = parseTsvMatrix(payload);
  if (matrix.length === 0) return null;
  const colCount = Math.max(1, ...matrix.map((r) => r.length));
  return {
    tableParentId: anchor.tableParentId,
    anchorRowId: anchor.rowNodeId,
    anchorColId: anchor.columnId,
    rowCount: matrix.length,
    colCount,
    columnOrder,
  };
}

export function applyPendingPasteSelection(
  model: GridModel,
  cellSelection: GridCellSelectionModel,
  pending: PendingPasteSelection,
): CellCoord | null {
  const parent = model.findNode(pending.tableParentId);
  const anchorNode = model.findNode(pending.anchorRowId);
  if (!parent || !anchorNode) return null;

  const sameTagRows = parent.children
    .filter((c) => c.type === 'element' && c.name === anchorNode.name)
    .map((c) => c.nodeId);
  const rowNodeIds = sameTagRows.length > 0 ? sameTagRows : [anchorNode.nodeId];
  const rStart = rowNodeIds.indexOf(pending.anchorRowId);
  if (rStart < 0) return null;

  const colIds =
    pending.columnOrder && pending.columnOrder.length > 0
      ? pending.columnOrder
      : [pending.anchorColId];
  const cStart = colIds.indexOf(pending.anchorColId);
  if (cStart < 0) return null;

  const rEnd = Math.min(rowNodeIds.length - 1, rStart + pending.rowCount - 1);
  const cEnd = Math.min(colIds.length - 1, cStart + pending.colCount - 1);
  const startCoord: CellCoord = {
    tableParentId: pending.tableParentId,
    rowNodeId: rowNodeIds[rStart],
    columnId: colIds[cStart],
  };
  const endCoord: CellCoord = {
    tableParentId: pending.tableParentId,
    rowNodeId: rowNodeIds[rEnd],
    columnId: colIds[cEnd],
  };
  cellSelection.selectCell(startCoord);
  cellSelection.extendToCell(endCoord, {
    tableParentId: pending.tableParentId,
    rowNodeIds,
    columnIds: colIds,
  });
  return endCoord;
}

export interface InternalCopyRecord {
  text: string;
  kind: 'cells' | 'columns' | 'rows';
  tsvMatrix?: string;
  columns?: GridColumnPastePayload[];
}

export function buildClipboardCopy(
  model: GridModel,
  mode: 'xml' | 'values',
  opts: {
    cellRange: CellRangeRect | null;
    rowNodeIds: readonly string[];
    columnIds: readonly string[];
  },
): { text: string; record: InternalCopyRecord | null } {
  const text =
    mode === 'xml'
      ? serializeSelectionAsXml(model, opts)
      : serializeSelectionAsCsv(model, opts);
  if (text.length === 0) return { text: '', record: null };
  if (opts.cellRange) {
    return {
      text,
      record: { text, kind: 'cells', tsvMatrix: serializeSelectionAsTsv(model, opts) },
    };
  }
  if (opts.columnIds.length > 0) {
    return {
      text,
      record: {
        text,
        kind: 'columns',
        columns: extractCopiedColumns(model, opts.columnIds),
        tsvMatrix: serializeSelectionAsTsv(model, opts),
      },
    };
  }
  return { text, record: { text, kind: 'rows' } };
}

const COL_MARKER = '#col/';

/**
 * Batch expand (`+`) or innermost-first collapse (`-`) across all selected rows.
 * On `+`, newly revealed row IDs join the selection so repeated `+` drills deeper.
 */
export function runBatchExpandOrCollapse(
  model: GridModel,
  selection: GridSelectionModel,
  direction: '+' | '-',
  visibleRows: readonly RowDepthEntry[],
): boolean {
  const selected = Array.from(selection.nodeIds);
  if (selected.length === 0) return false;

  const visibleMap = new Map<string, RowDepthEntry>();
  for (const r of visibleRows) visibleMap.set(r.id, r);

  const visibleSelected = selected.filter((id) => visibleMap.has(id));
  if (visibleSelected.length === 0) return false;

  const beforeIds = new Set(visibleRows.map((r) => r.id));
  const targetIds: string[] = [];

  if (direction === '+') {
    for (const id of visibleSelected) {
      const entry = visibleMap.get(id);
      if (!entry) continue;
      if (entry.isTableRow && entry.cellChevrons) {
        for (const ch of entry.cellChevrons) {
          if (!ch.isExpanded) targetIds.push(ch.childId);
        }
      } else {
        targetIds.push(id);
      }
    }
  } else {
    const treeIds: string[] = [];
    for (const id of visibleSelected) {
      const entry = visibleMap.get(id);
      if (!entry) continue;
      if (entry.isTableRow && entry.cellChevrons) {
        for (const ch of entry.cellChevrons) {
          if (ch.isExpanded) targetIds.push(ch.childId);
        }
      } else {
        treeIds.push(id);
      }
    }
    targetIds.push(...pickInnermostExpanded(visibleRows, treeIds));
  }

  let changed = 0;
  for (const raw of targetIds) {
    const actualId = raw.replace(/#group$/, '');
    const node = model.findNode(actualId);
    if (!node || node.type === 'comment') continue;
    const expandable = node.hasChildren || node.hasAttributes;
    if (!expandable) continue;
    if (direction === '+' && !node.isExpanded) {
      node.toggleExpanded();
      changed += 1;
    } else if (direction === '-' && node.isExpanded) {
      node.toggleExpanded();
      changed += 1;
    }
  }

  if (changed === 0) return false;

  if (direction === '+') {
    const root = model.getRoot();
    if (root) {
      const afterIds = collectRenderableIds(root);
      const newlyRevealed = afterIds.filter((id) => !beforeIds.has(id));
      if (newlyRevealed.length > 0) {
        selection.addIds(newlyRevealed);
      }
    }
  }
  return true;
}

/** Optimistically apply an edited cell value to the local GridModel for instant UI feedback. */
export function applyOptimisticCellValue(
  model: GridModel,
  rowNodeId: string,
  columnId: string | undefined,
  value: string,
): void {
  const attrMarker = rowNodeId.lastIndexOf('/@');
  if (!columnId && attrMarker > 0) {
    const parentId = rowNodeId.slice(0, attrMarker);
    const attrName = rowNodeId.slice(attrMarker + 2);
    const owner = model.findNode(parentId);
    const attr = owner?.attributes.find((a) => a.name === attrName);
    if (attr) attr.value = value;
    return;
  }

  const cleanId = rowNodeId.replace(/#group$/, '').replace(/\/#text$/, '');
  const row = model.findNode(cleanId);
  if (!row) return;

  const idx = columnId ? columnId.indexOf(COL_MARKER) : -1;
  const suffix = idx >= 0 && columnId ? columnId.slice(idx + COL_MARKER.length) : '';
  if (parseCommentColumnKey(suffix)) {
    const cm = findRowCommentForSuffix(row, suffix);
    if (cm) cm.value = value;
  } else if (!suffix || suffix === '(value)' || suffix === 'Abc') {
    row.value = value;
  } else if (suffix.startsWith('@')) {
    const attrName = suffix.slice(1);
    const attr = row.attributes.find((a) => a.name === attrName);
    if (attr) attr.value = value;
  } else {
    const child = row.children.find((c) => c.type === 'element' && c.name === suffix);
    if (child) child.value = value;
  }
}

/** Recursively expand the target node/group (or entire tree from root) and all descendants. */
export function expandNodeTreeFully(model: GridModel, targetNodeId?: string | null): boolean {
  const root = model.getRoot();
  if (!root) return false;
  let changed = false;
  const expandSubtree = (node: GridNode): void => {
    if (node.type !== 'comment' && (node.hasChildren || node.hasAttributes || node.isTableLike)) {
      if (!node.isExpanded) {
        node.isExpanded = true;
        changed = true;
      }
    }
    for (const ch of node.children) expandSubtree(ch);
  };

  if (!targetNodeId || targetNodeId === root.nodeId) {
    expandSubtree(root);
    return changed;
  }
  const cleanId = targetNodeId.replace(/#group$/, '').replace(/\/#text$/, '').replace(/\/@[^/]+$/, '');
  const isGroup = targetNodeId.endsWith('#group');
  const node = model.findNode(cleanId);
  if (!node) {
    expandSubtree(root);
    return changed;
  }
  if (isGroup) {
    const parentId = cleanId.slice(0, cleanId.lastIndexOf('/'));
    const parent = parentId ? model.findNode(parentId) : null;
    if (parent) {
      const start = parent.children.indexOf(node);
      for (let i = Math.max(0, start); i < parent.children.length; i++) {
        const ch = parent.children[i];
        if (ch.type !== 'element' || ch.name !== node.name) break;
        expandSubtree(ch);
      }
      return changed;
    }
  }
  expandSubtree(node);
  return changed;
}

/** Collapse every expandable node NOT in the selected set or its ancestor chain. */
export function collapseUnselectedNodes(
  model: GridModel,
  selectedRowIds: readonly string[],
  activeRowId?: string | null,
): boolean {
  const root = model.getRoot();
  if (!root) return false;

  const keepIds = new Set<string>([root.nodeId]);
  const seeds = selectedRowIds.length > 0 ? selectedRowIds.slice() : activeRowId ? [activeRowId] : [];
  const addNodeAndAncestors = (rawId: string): void => {
    const clean = rawId.replace(/#group$/, '').replace(/\/#text$/, '').replace(/\/@[^/]+$/, '');
    if (!clean) return;
    keepIds.add(clean);
    if (rawId.endsWith('#group')) {
      const pId = clean.slice(0, clean.lastIndexOf('/'));
      const parent = pId ? model.findNode(pId) : null;
      const first = model.findNode(clean);
      if (parent && first) {
        const start = parent.children.indexOf(first);
        for (let i = Math.max(0, start); i < parent.children.length; i++) {
          const ch = parent.children[i];
          if (ch.type !== 'element' || ch.name !== first.name) break;
          keepIds.add(ch.nodeId);
        }
      }
    }
    let cur = clean;
    while (cur.includes('/')) {
      const slash = cur.lastIndexOf('/');
      if (slash <= 0) break;
      cur = cur.slice(0, slash);
      keepIds.add(cur);
    }
  };
  for (const id of seeds) addNodeAndAncestors(id);

  let changed = false;
  const walk = (n: GridNode): void => {
    if (n.type !== 'comment' && (n.hasChildren || n.hasAttributes || n.isTableLike)) {
      if (!keepIds.has(n.nodeId) && n.isExpanded) {
        n.isExpanded = false;
        changed = true;
      }
    }
    for (const ch of n.children) walk(ch);
  };
  walk(root);
  return changed;
}

/** Optimistically rename an element, attribute, or table column in the local GridModel. */
export function applyOptimisticNodeRename(
  model: GridModel,
  rowNodeId: string,
  columnId: string | undefined,
  oldName: string,
  newName: string,
): void {
  if (!newName || newName === oldName) return;

  if (columnId && columnId.includes(COL_MARKER)) {
    const idx = columnId.indexOf(COL_MARKER);
    const parentId = columnId.slice(0, idx);
    const suffix = columnId.slice(idx + COL_MARKER.length);
    const parent = model.findNode(parentId);
    if (!parent) return;

    const isAttr = suffix.startsWith('@');
    const cleanOld = isAttr ? suffix.slice(1) : suffix;
    const rows = parent.isTableLike ? parent.children : [parent];
    for (const r of rows) {
      if (isAttr) {
        const attr = r.attributes.find((a) => a.name === cleanOld);
        if (attr) attr.name = newName;
      } else {
        for (const ch of r.children) {
          if (ch.type === 'element' && ch.name === cleanOld) {
            ch.name = newName;
          }
        }
      }
    }
    for (const run of parent.tableRuns) {
      if (isAttr) {
        const ai = run.attrUnion.indexOf(cleanOld);
        if (ai >= 0) run.attrUnion[ai] = newName;
      } else {
        const ei = run.childUnion.indexOf(cleanOld);
        if (ei >= 0) run.childUnion[ei] = newName;
      }
    }
    return;
  }

  const attrMarker = rowNodeId.lastIndexOf('/@');
  if (attrMarker > 0) {
    const owner = model.findNode(rowNodeId.slice(0, attrMarker));
    const attrName = rowNodeId.slice(attrMarker + 2);
    const attr = owner?.attributes.find((a) => a.name === attrName);
    if (attr) attr.name = newName;
    return;
  }

  if (rowNodeId.endsWith('#group')) {
    for (const member of expandRowOrGroupNodes(model, rowNodeId)) {
      member.name = newName;
    }
    return;
  }
  const node = model.findNode(rowNodeId);
  if (node) {
    node.name = newName;
  }
}
