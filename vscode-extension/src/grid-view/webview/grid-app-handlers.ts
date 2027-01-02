import { GridWebviewStore } from '../model/grid-store';
import { resolveGridElementPath } from '../model/grid-cell-path';
import { readCellValue } from '../model/grid-clipboard';
import {
  collectOrderedColumnIds,
  collectTableMatrix,
  snapshotVisibleRows,
} from './grid-keyboard';
import {
  CellDragCoord,
  applyCellDragTransfer,
  beginColumnPointerDrag,
  beginFillHandleDrag,
  beginRowPointerDrag,
} from './grid-drag-fill';
import { GridContextMenuState } from './GridContextMenu';
import { InlineEditSession } from './GridInlineEditor';

export function tryEnterExpandedDrillBox(
  container: HTMLElement,
  store: GridWebviewStore,
  rowNodeId: string,
  columnId: string,
): boolean {
  const escRow = rowNodeId.replace(/"/g, '\\"');
  const escCol = columnId.replace(/"/g, '\\"');
  const drillBox = container.querySelector<HTMLElement>(
    `.g-drill-box[data-parent-row-id="${escRow}"][data-cell-column-id="${escCol}"]`,
  );
  if (!drillBox) return false;
  const firstChild = drillBox.querySelector<HTMLElement>('.g-row[data-node-id]');
  const childId = firstChild?.getAttribute('data-node-id');
  if (!childId) return false;
  store.selectSingle(childId, firstChild?.getAttribute('data-node-type') ?? 'element');
  return true;
}

export function tryExitDrillBoxUp(store: GridWebviewStore, activeRowEl: HTMLElement): boolean {
  const drillBox = activeRowEl.closest<HTMLElement>('.g-drill-box[data-parent-row-id]');
  if (!drillBox) return false;
  const firstInDrill = drillBox.querySelector<HTMLElement>('.g-row[data-node-id]');
  if (firstInDrill !== activeRowEl) return false;
  const parentRowId = drillBox.getAttribute('data-parent-row-id');
  const hostColId = drillBox.getAttribute('data-cell-column-id');
  const tableBox = drillBox.closest<HTMLElement>('.g-table-box');
  if (!parentRowId || !hostColId || !tableBox) return false;
  const matrix = collectTableMatrix(tableBox);
  if (!matrix) return false;
  store.onTableCellClick({ tableParentId: matrix.tableParentId, rowNodeId: parentRowId, columnId: hostColId }, matrix);
  return true;
}

export function toggleTableModeForSelection(
  container: HTMLElement,
  store: GridWebviewStore,
): boolean {
  const snap = store.getSelectionSnapshot();
  const toggleFromIcon = (icon: HTMLElement | null): boolean => {
    const parentId = icon?.getAttribute('data-parent-node-id');
    if (!parentId) return false;
    store.setToggleState(parentId, 'tableMode', icon?.getAttribute('data-state') !== 'on');
    return true;
  };

  const activeCell = store.cellSelection.activeCell;
  if (activeCell) {
    const esc = activeCell.tableParentId.replace(/"/g, '\\"');
    const hdr = container.querySelector<HTMLElement>(
      `.g-table-box > .g-row.t-header > [data-column-id^="${esc}#col/"]`,
    );
    const wrap = hdr?.closest<HTMLElement>('.r-tbox-wrap');
    if (toggleFromIcon(wrap?.querySelector<HTMLElement>('.toggle-icon[data-action="toggle-table-mode"]') ?? null)) {
      return true;
    }
  }

  if (snap.columnActiveCursor) {
    const escCol = snap.columnActiveCursor.replace(/"/g, '\\"');
    const hdr = container.querySelector<HTMLElement>(`[data-column-id="${escCol}"]`);
    const wrap = hdr?.closest<HTMLElement>('.r-tbox-wrap');
    if (toggleFromIcon(wrap?.querySelector<HTMLElement>('.toggle-icon[data-action="toggle-table-mode"]') ?? null)) {
      return true;
    }
  }

  const cursorId = snap.activeCursor ?? snap.focusedCell?.rowNodeId;
  if (!cursorId) return false;
  const escRow = cursorId.replace(/"/g, '\\"');
  const rowEl = container.querySelector<HTMLElement>(`.g-row[data-node-id="${escRow}"]`);
  if (rowEl) {
    const wrap = rowEl.closest<HTMLElement>('.r-tbox-wrap');
    if (toggleFromIcon(wrap?.querySelector<HTMLElement>('.toggle-icon[data-action="toggle-table-mode"]') ?? null)) {
      return true;
    }
    if (rowEl.classList.contains('r-tregion-label')) {
      const nextWrap = rowEl.nextElementSibling as HTMLElement | null;
      if (toggleFromIcon(nextWrap?.querySelector<HTMLElement>('.toggle-icon[data-action="toggle-table-mode"]') ?? null)) {
        return true;
      }
    }
    const ownIcon = container.querySelector<HTMLElement>(
      `.toggle-icon[data-action="toggle-table-mode"][data-parent-node-id="${escRow}"]`,
    );
    if (toggleFromIcon(ownIcon)) return true;
  }

  const node = store.model.findNode(cursorId.replace(/#group$/, ''));
  if (node && (node.hasChildren || node.hasAttributes || node.isTableLike)) {
    if (!node.isExpanded) store.toggleExpand(node.nodeId);
    store.setToggleState(node.nodeId, 'tableMode', !store.toggleState.isTableModeOn(node.nodeId, node.isTableLike));
    return true;
  }
  return false;
}

export function extractCellColumnId(target: HTMLElement): string | null {
  const cellEl = target.closest<HTMLElement>('.t-cell[data-cell-column-id]');
  return cellEl ? cellEl.getAttribute('data-cell-column-id') : null;
}

export function buildInlineValueEditSession(
  container: HTMLElement,
  store: GridWebviewStore,
  seedText?: string,
): InlineEditSession | null {
  const active = store.cellSelection.activeCell;
  const fc = store.getFocusedCell();
  const rowNodeId = active?.rowNodeId ?? fc?.rowNodeId;
  const columnId = active?.columnId ?? fc?.columnId;
  if (!rowNodeId) return null;

  const escapedRow = rowNodeId.replace(/"/g, '\\"');
  let cellEl: HTMLElement | null = null;
  if (columnId) {
    const escapedCol = columnId.replace(/"/g, '\\"');
    cellEl = container.querySelector<HTMLElement>(
      `.g-row[data-node-id="${escapedRow}"] .t-cell.g-editable[data-cell-column-id="${escapedCol}"]`,
    );
  } else {
    cellEl =
      container.querySelector<HTMLElement>(
        `.g-row[data-node-id="${escapedRow}"] > .c-value.g-editable`,
      ) ??
      container.querySelector<HTMLElement>(
        `.g-row[data-node-id="${escapedRow}"] > .c-comment.g-editable`,
      );
  }
  if (!cellEl) return null;

  const cleanRowId = rowNodeId.replace(/#group$/, '').replace(/\/#text$/, '');
  const attrIdx = cleanRowId.lastIndexOf('/@');
  const isCommentCell =
    cellEl.classList.contains('c-comment') ||
    Boolean(columnId && columnId.includes('#col/#comment'));
  let initialValue = isCommentCell
    ? cellEl.querySelector<HTMLElement>('.comment-text')?.textContent ?? cellEl.textContent ?? ''
    : cellEl.textContent ?? '';
  if (!columnId && attrIdx > 0) {
    const owner = store.model.findNode(cleanRowId.slice(0, attrIdx));
    const attr = owner?.attributes.find((a) => a.name === cleanRowId.slice(attrIdx + 2));
    if (attr) initialValue = attr.value;
  } else {
    const row = store.model.findNode(cleanRowId);
    if (row) initialValue = columnId ? readCellValue(row, columnId) : row.value;
  }
  const r = cellEl.getBoundingClientRect();
  return {
    kind: 'value',
    rowNodeId,
    columnId,
    initialValue,
    seedText,
    enumValues: isCommentCell ? undefined : store.getCellHints(rowNodeId, columnId),
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
  };
}

export function buildDoubleClickEditSession(
  e: MouseEvent,
  container: HTMLElement,
  store: GridWebviewStore,
): InlineEditSession | null {
  const target = e.target as HTMLElement | null;
  if (!target || target.closest('.g-col-resizer')) return null;

  const colHeader = target.closest<HTMLElement>('.g-col-header[data-column-id]');
  if (
    colHeader &&
    !colHeader.classList.contains('text-col-header') &&
    !colHeader.classList.contains('comment-col-header')
  ) {
    const colId = colHeader.getAttribute('data-column-id');
    if (colId && colId.includes('#col/')) {
      const idx = colId.indexOf('#col/');
      const tableParentId = colId.slice(0, idx);
      const suffix = colId.slice(idx + 5);
      const isAttr = suffix.startsWith('@');
      const r = colHeader.getBoundingClientRect();
      // Determine parent element path of the column cells (the table row element!)
      const tableBox = colHeader.closest<HTMLElement>('.g-table-box');
      const firstRowEl = tableBox?.querySelector<HTMLElement>(':scope > .g-row.r-trow[data-node-id]');
      const sampleRowId = firstRowEl?.getAttribute('data-node-id') ?? tableParentId;
      const parentPath = sampleRowId
        .replace(/#group$/, '')
        .split('/')
        .filter(Boolean)
        .map((seg) => seg.replace(/\[\d+\]$/, ''));
      store.requestRenameHints(tableParentId, colId, parentPath, isAttr);
      return {
        kind: 'rename',
        rowNodeId: tableParentId,
        columnId: colId,
        initialValue: isAttr ? suffix.slice(1) : suffix,
        allowFreeText: true,
        enumValues: store.getRenameHints(tableParentId, colId),
        rect: { left: r.left, top: r.top, width: Math.max(130, r.width), height: r.height },
      };
    }
  }

  if (target.closest('.g-editable')) {
    return buildInlineValueEditSession(container, store);
  }

  const nameCell = !target.closest('.expand-toggle') ? target.closest<HTMLElement>('.c-name') : null;
  const nameEl = target.closest<HTMLElement>('.c-name .node-name') ?? nameCell?.querySelector<HTMLElement>('.node-name') ?? null;
  const rowEl = nameEl?.closest<HTMLElement>('.g-row[data-node-id]');
  if (nameEl && rowEl && !rowEl.classList.contains('r-comment')) {
    const nodeId = rowEl.getAttribute('data-node-id');
    const curName = nameEl.textContent?.trim() ?? '';
    if (nodeId && curName) {
      const isAttr = rowEl.classList.contains('r-attr') || nodeId.includes('/@');
      const cleanId = nodeId.replace(/#group$/, '');
      const segments = (isAttr ? cleanId.slice(0, cleanId.lastIndexOf('/@')) : cleanId)
        .split('/')
        .filter(Boolean)
        .map((seg) => seg.replace(/\[\d+\]$/, ''));
      const parentPath = isAttr ? segments : segments.slice(0, -1);
      store.requestRenameHints(nodeId, undefined, parentPath, isAttr);
      const r = (nameCell ?? nameEl).getBoundingClientRect();
      return {
        kind: 'rename',
        rowNodeId: nodeId,
        initialValue: curName,
        allowFreeText: true,
        enumValues: store.getRenameHints(nodeId, undefined),
        rect: { left: r.left, top: r.top, width: Math.max(140, r.width), height: Math.max(22, r.height) },
      };
    }
  }
  return null;
}

export function beginCellPointerDrag(
  e: MouseEvent,
  container: HTMLElement,
  store: GridWebviewStore,
  onApplied: () => void,
): void {
  if (e.button !== 0 || e.shiftKey) return;
  const target = e.target as HTMLElement | null;
  if (!target || target.closest('.g-col-resizer, .expand-toggle, .toggle-icon, .g-toolbar')) return;

  // 0. Excel-style '+' series auto-fill handle drag
  const fillHandle = target.closest<HTMLElement>('.g-fill-handle');
  if (fillHandle) {
    beginFillHandleDrag(e, fillHandle, store, onApplied);
    return;
  }

  // 1. Column header drag -> reorder/copy column(s)
  const colHeader = target.closest<HTMLElement>('.g-col-header[data-column-id]');
  if (
    colHeader &&
    !colHeader.classList.contains('text-col-header') &&
    !colHeader.classList.contains('comment-col-header')
  ) {
    beginColumnPointerDrag(e, colHeader, container, store, onApplied);
    return;
  }

  // 2. Table cell / 2D cell-block drag -> move/copy-fill cell(s)
  const cellEl = target.closest<HTMLElement>('.t-cell.g-editable[data-cell-column-id]');
  const cellRowEl = cellEl?.closest<HTMLElement>('.g-row.r-trow[data-node-id]');
  const tableBox = cellRowEl?.closest<HTMLElement>('.g-table-box');
  if (cellEl && cellRowEl && tableBox) {
    const rowNodeId = cellRowEl.getAttribute('data-node-id');
    const columnId = cellEl.getAttribute('data-cell-column-id');
    if (!rowNodeId || !columnId) return;

      const drag: CellDragCoord = { rowNodeId, columnId, tableBox, sourceEl: cellEl, startX: e.clientX, startY: e.clientY };
    let activeHover: HTMLElement | null = null;
    let movedEnough = false;

    const onMove = (mv: MouseEvent): void => {
      if (!movedEnough) {
        if (Math.hypot(mv.clientX - drag.startX, mv.clientY - drag.startY) < 6) return;
        movedEnough = true;
        drag.sourceEl.classList.add('g-drag-source');
      }
      const under = document.elementFromPoint(mv.clientX, mv.clientY) as HTMLElement | null;
      const hoverCell = under?.closest<HTMLElement>('.t-cell.g-editable[data-cell-column-id]');
      if (activeHover && activeHover !== hoverCell) activeHover.classList.remove('g-drag-target');
      if (hoverCell && hoverCell.closest('.g-table-box') === drag.tableBox) {
        hoverCell.classList.add('g-drag-target');
        activeHover = hoverCell;
      } else {
        activeHover = null;
      }
    };

    const onUp = (up: MouseEvent): void => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      drag.sourceEl.classList.remove('g-drag-source');
      if (activeHover) activeHover.classList.remove('g-drag-target');
      if (!movedEnough || !activeHover) return;
      const targetRowEl = activeHover.closest<HTMLElement>('.g-row.r-trow[data-node-id]');
      const tRowId = targetRowEl?.getAttribute('data-node-id');
      const tColId = activeHover.getAttribute('data-cell-column-id');
      if (tRowId && tColId) {
        if (applyCellDragTransfer(store, drag, tRowId, tColId, up.ctrlKey || up.metaKey)) {
          onApplied();
        }
      }
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return;
  }

  // 3. Row index (.t-rowid), tree/section row (.c-name), or comment row (.c-comment) drag -> move/copy
  const rowHandle = target.closest<HTMLElement>(
    '.t-rowid:not(.g-flip-corner), .g-row > .c-name, .g-row.r-comment > .c-comment',
  );
  const rowEl = rowHandle?.closest<HTMLElement>('.g-row[data-node-id]');
  if (rowEl) {
    beginRowPointerDrag(e, rowEl, container, store, onApplied);
  }
}

export function handleGridClickEvent(
  e: MouseEvent,
  container: HTMLElement,
  store: GridWebviewStore,
): void {
  const target = e.target as HTMLElement | null;
  if (!target || target.closest('.g-fill-handle')) return;

  const toggleIcon = target.closest<HTMLElement>('.toggle-icon');
  if (toggleIcon) {
    e.preventDefault();
    e.stopPropagation();
    const parentNodeId = toggleIcon.getAttribute('data-parent-node-id');
    const action = toggleIcon.getAttribute('data-action');
    const currentlyOn = toggleIcon.getAttribute('data-state') === 'on';
    if (parentNodeId && action) {
      store.setToggleState(parentNodeId, action === 'toggle-table-mode' ? 'tableMode' : 'flip', !currentlyOn);
    }
    return;
  }

  const toggle = target.closest<HTMLElement>('.expand-toggle');
  if (toggle) {
    const nodeId = toggle.getAttribute('data-node-id');
    if (nodeId) store.toggleExpand(nodeId);
    return;
  }

  const mods = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };

  const rowClickCell = target.closest<HTMLElement>('[data-row-click-id]');
  if (rowClickCell) {
    const rowClickId = rowClickCell.getAttribute('data-row-click-id');
    if (rowClickId) {
      const scope = rowClickCell.closest<HTMLElement>('.r-flipped') ?? container;
      const ordered = Array.from(scope.querySelectorAll<HTMLElement>('[data-row-click-id]'))
        .map((n) => n.getAttribute('data-row-click-id'))
        .filter((x): x is string => Boolean(x));
      if (mods.shift) store.extendRowRangeTo(rowClickId, ordered);
      else store.onRowClick(rowClickId, ordered, false, mods);
      return;
    }
  }

  const colCell = target.closest<HTMLElement>('[data-column-id]');
  if (colCell) {
    const columnId = colCell.getAttribute('data-column-id');
    if (columnId) {
      store.onColumnClick(columnId, collectOrderedColumnIds(container, columnId), mods);
      return;
    }
  }

  const rowEl = target.closest<HTMLElement>('.g-row[data-node-id]');
  if (!rowEl) return;
  const nodeId = rowEl.getAttribute('data-node-id');
  if (!nodeId) return;

  const cellColumnId = extractCellColumnId(target);
  if (cellColumnId && rowEl.classList.contains('r-trow')) {
    const tableBox = rowEl.closest<HTMLElement>('.g-table-box');
    const matrix = tableBox ? collectTableMatrix(tableBox) : null;
    if (matrix) {
      store.onTableCellClick({ tableParentId: matrix.tableParentId, rowNodeId: nodeId, columnId: cellColumnId }, matrix, mods);
      return;
    }
  }

  const orderedRows = snapshotVisibleRows(container).map((r) => r.id);
  store.onRowClick(nodeId, orderedRows, rowEl.classList.contains('r-comment'), mods, cellColumnId);
}

export function buildContextMenuState(
  e: MouseEvent,
  container: HTMLElement,
  store: GridWebviewStore,
): GridContextMenuState | null {
  const target = e.target as HTMLElement | null;
  if (!target) return null;

  const rowEl = target.closest<HTMLElement>('.g-row[data-node-id]');
  const colHeaderEl = target.closest<HTMLElement>('[data-column-id]');
  let cell = store.getFocusedCell();
  let inTableRow = false;
  let tableParentId: string | undefined;
  let colIdForMenu: string | undefined;

  if (rowEl) {
    const nodeId = rowEl.getAttribute('data-node-id');
    const isComment = rowEl.classList.contains('r-comment');
    if (nodeId) {
      const cellColumnId = extractCellColumnId(target);
      inTableRow = rowEl.classList.contains('r-trow');
      if (cellColumnId && cellColumnId.includes('#col/')) {
        tableParentId = cellColumnId.split('#col/')[0];
        colIdForMenu = cellColumnId;
      }
      const alreadyInRange = cellColumnId !== null && store.cellSelection.hasCell(nodeId, cellColumnId);
      const alreadySelectedRow = !cellColumnId && store.selection.hasRow(nodeId);
      if (!alreadyInRange && !alreadySelectedRow) {
        if (cellColumnId && inTableRow) {
          const tb = rowEl.closest<HTMLElement>('.g-table-box');
          const matrix = tb ? collectTableMatrix(tb) : null;
          if (matrix) store.onTableCellClick({ tableParentId: matrix.tableParentId, rowNodeId: nodeId, columnId: cellColumnId }, matrix);
        } else {
          store.onRowClick(nodeId, snapshotVisibleRows(container).map((r) => r.id), isComment, {}, cellColumnId);
        }
      }
      cell = isComment
        ? { rowNodeId: nodeId, targetNodeId: nodeId, elementPath: resolveGridElementPath(nodeId.replace(/\/#comment\[\d+\]$/, '')).elementPath, label: '<!--' }
        : resolveGridElementPath(nodeId, cellColumnId);
    }
  } else if (colHeaderEl) {
    const colId = colHeaderEl.getAttribute('data-column-id');
    if (colId) {
      tableParentId = colId.split('#col/')[0];
      colIdForMenu = colId;
      if (!store.selection.hasColumn(colId)) {
        store.onColumnClick(colId, collectOrderedColumnIds(container, colId), {});
      }
      cell = resolveGridElementPath(tableParentId, colId);
    }
  } else if (!cell) {
    const root = store.model.getRoot();
    if (root) cell = resolveGridElementPath(root.nodeId);
  }

  if (!cell) return null;
  let tableBox: HTMLElement | null = null;
  if (rowEl?.classList.contains('r-tregion-label')) {
    tableBox = (rowEl.nextElementSibling as HTMLElement | null)?.querySelector<HTMLElement>(':scope > .g-table-box') ?? null;
    const firstColId = tableBox?.querySelector<HTMLElement>(':scope > .g-row.t-header > [data-column-id]')?.getAttribute('data-column-id');
    tableParentId = firstColId?.includes('#col/') ? firstColId.split('#col/')[0] : undefined;
    colIdForMenu = undefined;
  } else {
    tableBox = target.closest<HTMLElement>('.g-table-box');
    if (!tableParentId && tableBox) {
      const firstColId = tableBox.querySelector<HTMLElement>(':scope > .g-row.t-header > [data-column-id]')?.getAttribute('data-column-id');
      if (firstColId?.includes('#col/')) tableParentId = firstColId.split('#col/')[0];
    }
  }
  const rowTagName = tableBox?.getAttribute('data-row-tag') ?? undefined;
  const tableKey = tableBox?.getAttribute('data-table-key') ?? undefined;
  return { x: e.clientX, y: e.clientY, cell, inTableRow, tableParentId, tableKey, columnId: colIdForMenu, rowTagName };
}
