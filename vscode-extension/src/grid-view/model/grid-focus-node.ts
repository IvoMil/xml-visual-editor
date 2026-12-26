import { GridFocusedCell } from '../../shared-protocol/grid-protocol';
import { commentColumnKey } from '../view/emit-hybrid-helpers';
import { resolveGridElementPath } from './grid-cell-path';
import { GridCellSelectionModel } from './grid-cell-selection';
import { GridModel } from './grid-model';
import { GridNode } from './grid-node';
import { GridSelectionModel } from './grid-selection';
import { attrColumnId, elemColumnId } from './grid-selection-entry';
import { ToggleState } from './toggle-state';

/**
 * Resolve an indexed XML nodeId (from Text Editor cursor or direct `selectNode`),
 * expand all ancestor containers / table groups, and select the exact cell or row.
 */
export function focusNodeByIdInStore(
  model: GridModel,
  selection: GridSelectionModel,
  cellSelection: GridCellSelectionModel,
  toggleState: ToggleState,
  rawNodeId: string,
): GridFocusedCell | null {
  const root = model.getRoot();
  if (!root || !rawNodeId) return null;

  let clean = rawNodeId.trim().replace(/#group$/, '').replace(/\/#text$/, '');
  let attrName: string | null = null;
  const attrPos = clean.lastIndexOf('/@');
  if (attrPos > 0) {
    attrName = clean.slice(attrPos + 2);
    clean = clean.slice(0, attrPos);
  }

  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  // Handle document-level pre/post-root comment
  if (parts.length === 1 && parts[0].startsWith('#comment')) {
    const found =
      root.preRootComments.find((c) => c.nodeId === clean) ??
      root.postRootComments.find((c) => c.nodeId === clean);
    if (found) {
      cellSelection.clear();
      selection.replaceWith(found.nodeId);
      return {
        rowNodeId: found.nodeId,
        targetNodeId: found.nodeId,
        elementPath: [root.name],
        label: '<!--',
      };
    }
    return null;
  }

  const parseSeg = (seg: string): { name: string; ord: number } => {
    const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(seg);
    return { name: m ? m[1] : seg, ord: m && m[2] ? Math.max(1, parseInt(m[2], 10)) : 1 };
  };
  const sameTag = (a: string, b: string): boolean => {
    if (a === b) return true;
    const la = a.includes(':') ? a.slice(a.indexOf(':') + 1) : a;
    const lb = b.includes(':') ? b.slice(b.indexOf(':') + 1) : b;
    return la === lb;
  };
  const rootSeg = parseSeg(parts[0]);
  if (!sameTag(rootSeg.name, root.name)) return null;

  const chain: GridNode[] = [root];
  let cur = root;
  for (let i = 1; i < parts.length; i++) {
    const { name, ord } = parseSeg(parts[i]);
    let seen = 0;
    let next: GridNode | undefined;
    for (const ch of cur.children) {
      if (name === '#comment') {
        if (ch.type !== 'comment') continue;
        if (++seen === ord) { next = ch; break; }
      } else {
        if (ch.type !== 'element' || !sameTag(ch.name, name)) continue;
        if (++seen === ord) { next = ch; break; }
      }
    }
    if (!next) break;
    chain.push(next);
    cur = next;
  }

  // Expand every ancestor along the chain (and exact contiguous table-group representative!)
  for (let i = 0; i < chain.length - 1; i++) {
    const anc = chain[i];
    if (anc.type !== 'comment' && (anc.hasChildren || anc.hasAttributes || anc.isTableLike)) {
      anc.isExpanded = true;
    }
    const child = chain[i + 1];
    if (child.siblingCount > 1 && child.type === 'element') {
      let runStartIdx = anc.children.indexOf(child);
      while (
        runStartIdx > 0 &&
        anc.children[runStartIdx - 1].type === 'element' &&
        anc.children[runStartIdx - 1].name === child.name
      ) {
        runStartIdx--;
      }
      if (runStartIdx >= 0) anc.children[runStartIdx].isExpanded = true;
    }
  }
  if (
    cur.type === 'element' &&
    (cur.hasChildren || cur.hasAttributes || cur.isTableLike)
  ) {
    cur.isExpanded = true;
  }

  // Check if target is a table cell (direct child element, comment, or attribute of a table row)
  const parent = chain.length >= 2 ? chain[chain.length - 2] : null;
  const grand = chain.length >= 3 ? chain[chain.length - 3] : null;

  // Case 1: Attribute on a table row (e.g. `/grids/regular[2]/@locationId`)
  if (
    attrName &&
    parent &&
    cur.siblingCount > 1 &&
    toggleState.isTableModeOn(parent.nodeId, parent.isTableLike)
  ) {
    const colId = attrColumnId(parent.nodeId, attrName);
    selection.clear();
    cellSelection.selectCell({
      tableParentId: parent.nodeId,
      rowNodeId: cur.nodeId,
      columnId: colId,
    });
    return resolveGridElementPath(cur.nodeId, colId);
  }

  // Case 2: Direct single-child element or comment inside a table row (e.g. `/grids/regular[2]/description`)
  // Note: repeated-sibling elements (`cur.siblingCount > 1`) render as rows inside their own nested table!
  if (
    !attrName &&
    parent &&
    grand &&
    parent.siblingCount > 1 &&
    (cur.type === 'comment' || cur.siblingCount <= 1) &&
    toggleState.isTableModeOn(grand.nodeId, grand.isTableLike)
  ) {
    let colId: string | null = null;
    if (cur.type === 'element') {
      colId = elemColumnId(grand.nodeId, cur.name);
    } else if (cur.type === 'comment') {
      const idx = parent.children.indexOf(cur);
      let anchor = '';
      for (let j = idx + 1; j < parent.children.length; j++) {
        if (parent.children[j].type === 'element') { anchor = parent.children[j].name; break; }
      }
      let slot = 0;
      for (let j = 0; j <= idx; j++) {
        if (parent.children[j].type !== 'comment') continue;
        let a2 = '';
        for (let k = j + 1; k < parent.children.length; k++) {
          if (parent.children[k].type === 'element') { a2 = parent.children[k].name; break; }
        }
        if (a2 === anchor) slot++;
      }
      colId = elemColumnId(grand.nodeId, commentColumnKey(anchor, Math.max(1, slot)));
    }
    if (colId) {
      selection.clear();
      cellSelection.selectCell({
        tableParentId: grand.nodeId,
        rowNodeId: parent.nodeId,
        columnId: colId,
      });
      return resolveGridElementPath(parent.nodeId, colId);
    }
  }

  // Case 3: Tree element, tree attribute row, drill-box leaf, or table row itself
  const targetRowId = attrName ? `${cur.nodeId}/@${attrName}` : cur.nodeId;
  cellSelection.clear();
  selection.replaceWith(targetRowId);
  return cur.type === 'comment'
    ? {
        rowNodeId: targetRowId,
        targetNodeId: targetRowId,
        elementPath: chain.slice(0, -1).map((n) => n.name),
        label: '<!--',
      }
    : resolveGridElementPath(targetRowId);
}
