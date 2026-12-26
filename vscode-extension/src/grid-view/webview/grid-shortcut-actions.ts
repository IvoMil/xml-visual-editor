import { GridShortcutAction } from '../../shared-protocol/grid-protocol';
import { GridWebviewStore } from '../model/grid-store';
import { resolveGridElementPath } from '../model/grid-cell-path';
import { collectOrderedColumnIds } from './grid-keyboard';
import { InlineEditSession } from './GridInlineEditor';

function resolveParentPathForNodeId(nodeId: string): string[] {
  const clean = nodeId.replace(/#group$/, '').replace(/\/#text$/, '');
  const parts = clean.split('/').filter(Boolean).map((seg) => seg.replace(/\[\d+\]$/, ''));
  return parts.length > 1 ? parts.slice(0, -1) : parts;
}

function resolveSelfPathForNodeId(nodeId: string): string[] {
  const clean = nodeId.replace(/#group$/, '').replace(/\/#text$/, '');
  return clean.split('/').filter(Boolean).map((seg) => seg.replace(/\[\d+\]$/, ''));
}

function getAnchorRect(container: HTMLElement, rowNodeId: string): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const esc = rowNodeId.replace(/"/g, '\\"');
  const el =
    container.querySelector<HTMLElement>(`.g-row[data-node-id="${esc}"] > .c-name`) ??
    container.querySelector<HTMLElement>(`.g-row[data-node-id="${esc}"] .t-cell`);
  if (el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.bottom + 2, width: Math.max(180, r.width), height: 24 };
  }
  return { left: 48, top: 48, width: 200, height: 24 };
}

/**
 * Execute an Altova XMLSpy Grid View shortcut action (from direct keydown OR
 * Extension Host `triggerAction` command override).
 */
export function runGridShortcutAction(
  action: GridShortcutAction,
  container: HTMLElement,
  store: GridWebviewStore,
  onOpenInlineSession?: (session: InlineEditSession) => void,
): boolean {
  const snap = store.getSelectionSnapshot();
  const root = store.model.getRoot();

  if (action === 'copyValues') {
    const text = store.copySelection('values');
    if (text.length > 0) {
      void navigator.clipboard?.writeText(text).catch(() => {});
      return true;
    }
    return false;
  }

  if (store.isReadOnly()) return false;

  const activeRowId =
    store.cellSelection.activeCell?.rowNodeId ??
    snap.focusedCell?.rowNodeId ??
    snap.activeCursor ??
    root?.nodeId;
  const activeColId =
    store.cellSelection.activeCell?.columnId ??
    snap.columnActiveCursor ??
    snap.focusedCell?.columnId;

  // Insert After (Ctrl+Enter), Insert Before (Ctrl+Shift+Enter), Append (Ctrl+Alt+A)
  if (action === 'insertAfter' || action === 'insertBefore' || action === 'append') {
    if (!activeRowId || (root && activeRowId === root.nodeId)) return false;
    const esc = activeRowId.replace(/"/g, '\\"');
    const rowEl = container.querySelector<HTMLElement>(`.g-row[data-node-id="${esc}"]`);
    const isTableRow = Boolean(
      rowEl?.classList.contains('r-trow') ||
        rowEl?.classList.contains('r-tregion-label') ||
        store.cellSelection.activeCell,
    );
    const pos = action === 'insertBefore' ? 'before' : action === 'append' ? 'append' : 'after';
    if (isTableRow) {
      store.insertRow(activeRowId, pos);
      return true;
    }
    // Non-table tree element -> open schema autocomplete inline input to insert sibling
    if (onOpenInlineSession) {
      const parentPath = resolveParentPathForNodeId(activeRowId);
      store.requestRenameHints(activeRowId, undefined, parentPath, false);
      onOpenInlineSession({
        kind: 'insert',
        insertPosition: pos === 'before' ? 'before' : 'after',
        rowNodeId: activeRowId,
        initialValue: '',
        allowFreeText: true,
        enumValues: store.getRenameHints(activeRowId, undefined),
        rect: getAnchorRect(container, activeRowId),
      });
      return true;
    }
    return false;
  }

  // Add Child (Ctrl+Alt+Enter)
  if (action === 'addChild') {
    if (!activeRowId || !onOpenInlineSession) return false;
    const targetNodeId =
      activeColId && activeColId.includes('#col/') && !activeColId.includes('#col/@')
        ? `${activeRowId.replace(/#group$/, '')}/${activeColId.split('#col/')[1]}[1]`
        : activeRowId;
    const selfPath =
      activeColId && activeColId.includes('#col/')
        ? resolveGridElementPath(activeRowId, activeColId).elementPath.filter((p) => !p.startsWith('@'))
        : resolveSelfPathForNodeId(activeRowId);
    store.requestRenameHints(targetNodeId, undefined, selfPath, false);
    onOpenInlineSession({
      kind: 'insert',
      insertPosition: 'child',
      rowNodeId: targetNodeId,
      initialValue: '',
      allowFreeText: true,
      enumValues: store.getRenameHints(targetNodeId, undefined),
      rect: getAnchorRect(container, activeRowId),
    });
    return true;
  }

  // Insert Comment (Ctrl+K) before the selected element or table cell
  if (action === 'insertComment') {
    if (!activeRowId) return false;
    store.insertComment(activeRowId, activeColId, 'comment');
    return true;
  }

  // Move Up (Alt+Up) / Move Down (Alt+Down) — always sort selected siblings in document order!
  if (action === 'moveUp' || action === 'moveDown') {
    if (!activeRowId || (root && activeRowId === root.nodeId)) return false;
    let rawIds: string[];
    const cellRange = store.cellSelection.range;
    if (cellRange && cellRange.rowNodeIds.length > 0) {
      rawIds = cellRange.rowNodeIds.slice();
    } else if (snap.nodeIds.length > 0 && snap.nodeIds.includes(activeRowId)) {
      rawIds = snap.nodeIds.slice();
    } else {
      rawIds = [activeRowId];
    }
    const cleanAnchor = rawIds[0].replace(/#group$/, '');
    const parentPath = cleanAnchor.slice(0, cleanAnchor.lastIndexOf('/'));
    const parentNode = parentPath ? store.model.findNode(parentPath) : null;
    if (!parentNode) return false;
    const siblings = parentNode.children.filter((c) => c.type === 'element' || c.type === 'comment');
    const siblingIdxById = new Map<string, number>();
    siblings.forEach((s, i) => siblingIdxById.set(s.nodeId, i));

    // Filter to siblings under the same parent and sort strictly in document order
    const ordered = rawIds
      .filter((id) => siblingIdxById.has(id.replace(/#group$/, '')))
      .sort(
        (a, b) =>
          (siblingIdxById.get(a.replace(/#group$/, '')) ?? 0) -
          (siblingIdxById.get(b.replace(/#group$/, '')) ?? 0),
      );
    if (ordered.length === 0) return false;

    const minIdx = siblingIdxById.get(ordered[0].replace(/#group$/, '')) ?? -1;
    const lastRaw = ordered[ordered.length - 1];
    let maxIdx = siblingIdxById.get(lastRaw.replace(/#group$/, '')) ?? -1;
    if (lastRaw.endsWith('#group') && maxIdx >= 0) {
      const grpTag = siblings[maxIdx].name;
      while (
        maxIdx + 1 < siblings.length &&
        siblings[maxIdx + 1].type === 'element' &&
        siblings[maxIdx + 1].name === grpTag
      ) {
        maxIdx += 1;
      }
    }

    if (action === 'moveUp') {
      if (minIdx <= 0) return false;
      store.moveNodes(ordered, siblings[minIdx - 1].nodeId, 'before', false);
      return true;
    }
    if (maxIdx < 0 || maxIdx >= siblings.length - 1) return false;
    store.moveNodes(ordered, siblings[maxIdx + 1].nodeId, 'after', false);
    return true;
  }

  // Move Left (Alt+Left) / Move Right (Alt+Right)
  if (action === 'moveLeft' || action === 'moveRight') {
    if (!activeColId || !activeColId.includes('#col/')) return false;
    const tableParentId = activeColId.split('#col/')[0];
    const ordered = collectOrderedColumnIds(container, activeColId);
    const sourceCols =
      snap.columnIds.length > 0 && snap.columnIds.includes(activeColId)
        ? ordered.filter((id) => snap.columnIds.includes(id))
        : [activeColId];
    if (sourceCols.length === 0) return false;
    if (action === 'moveLeft') {
      const firstIdx = ordered.indexOf(sourceCols[0]);
      if (firstIdx <= 0) return false;
      store.moveColumns(tableParentId, sourceCols, ordered[firstIdx - 1], 'before', false);
      return true;
    }
    const lastIdx = ordered.indexOf(sourceCols[sourceCols.length - 1]);
    if (lastIdx < 0 || lastIdx >= ordered.length - 1) return false;
    store.moveColumns(tableParentId, sourceCols, ordered[lastIdx + 1], 'after', false);
    return true;
  }

  return false;
}
