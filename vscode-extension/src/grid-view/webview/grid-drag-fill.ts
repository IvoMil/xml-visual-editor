import { GridWebviewStore } from '../model/grid-store';
import { readCellValue } from '../model/grid-clipboard';
import { collectOrderedColumnIds, collectTableMatrix } from './grid-keyboard';

/** Begin dragging a table column border to adjust its pixel width. */
export function startColumnBorderResize(
  startEvent: MouseEvent,
  columnId: string,
  headerEl: HTMLElement,
  onWidthChange: (columnId: string, widthPx: number) => void,
): void {
  startEvent.preventDefault();
  startEvent.stopPropagation();
  const startX = startEvent.clientX;
  const startW = Math.max(48, Math.round(headerEl.getBoundingClientRect().width));
  const onMove = (mv: MouseEvent): void => {
    const nextW = Math.max(48, Math.round(startW + (mv.clientX - startX)));
    onWidthChange(columnId, nextW);
  };
  const onUp = (): void => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

export interface CellDragCoord {
  rowNodeId: string;
  columnId: string;
  tableBox: HTMLElement;
  sourceEl: HTMLElement;
  startX: number;
  startY: number;
}

/**
 * Apply pointer drag-and-drop move or Ctrl+Drag copy-fill for a single cell
 * OR an entire selected 2D cell block inside a table.
 */
export function applyCellDragTransfer(
  store: GridWebviewStore,
  source: CellDragCoord,
  targetRowNodeId: string,
  targetColumnId: string,
  copyMode: boolean,
): boolean {
  if (source.rowNodeId === targetRowNodeId && source.columnId === targetColumnId) {
    return false;
  }
  const matrix = collectTableMatrix(source.tableBox);
  const range = store.cellSelection.range;
  const draggingSelectedBlock =
    range !== null &&
    store.cellSelection.hasCell(source.rowNodeId, source.columnId) &&
    (range.rowNodeIds.length > 1 || range.columnIds.length > 1);

  if (draggingSelectedBlock && range && matrix) {
    // Emit single atomic moveCellBlock RPC for multi-cell drag
    store.moveCellBlock(
      matrix.tableParentId,
      range.rowNodeIds,
      range.columnIds,
      targetRowNodeId,
      targetColumnId,
      matrix.columnIds,
      copyMode,
    );
    return true;
  }

  const srcNode = store.model.findNode(source.rowNodeId.replace(/#group$/, ''));
  if (!srcNode) return false;
  const srcVal = readCellValue(srcNode, source.columnId);

  if (copyMode) {
    if (matrix) {
      const r1 = matrix.rowNodeIds.indexOf(source.rowNodeId);
      const r2 = matrix.rowNodeIds.indexOf(targetRowNodeId);
      const c1 = matrix.columnIds.indexOf(source.columnId);
      const c2 = matrix.columnIds.indexOf(targetColumnId);
      if (r1 >= 0 && r2 >= 0 && c1 >= 0 && c2 >= 0) {
        const minR = Math.min(r1, r2);
        const maxR = Math.max(r1, r2);
        const minC = Math.min(c1, c2);
        const maxC = Math.max(c1, c2);
        for (let r = minR; r <= maxR; r++) {
          for (let c = minC; c <= maxC; c++) {
            const rid = matrix.rowNodeIds[r];
            const cid = matrix.columnIds[c];
            if (rid === source.rowNodeId && cid === source.columnId) continue;
            store.commitCellEdit(rid, cid, srcVal);
          }
        }
        return true;
      }
    }
    store.commitCellEdit(targetRowNodeId, targetColumnId, srcVal);
    return true;
  }

  // Plain single-cell drag = atomic moveCellBlock (1 Ctrl+Z undoes move!) + optimistic UI
  if (matrix) {
    store.moveCellBlock(
      matrix.tableParentId,
      [source.rowNodeId],
      [source.columnId],
      targetRowNodeId,
      targetColumnId,
      matrix.columnIds,
      false,
    );
    return true;
  }
  store.commitCellEdit(targetRowNodeId, targetColumnId, srcVal);
  store.commitCellEdit(source.rowNodeId, source.columnId, '');
  return true;
}

/** Pointer drag-and-drop reorder/copy for columns (single or multi-column selection). */
export function beginColumnPointerDrag(
  e: MouseEvent,
  colHeader: HTMLElement,
  container: HTMLElement,
  store: GridWebviewStore,
  onApplied: () => void,
): void {
  const columnId = colHeader.getAttribute('data-column-id');
  if (!columnId || !columnId.includes('#col/')) return;
  const tableParentId = columnId.split('#col/')[0];
  const tableBox = colHeader.closest<HTMLElement>('.g-table-box');
  if (!tableBox) return;

  const startX = e.clientX;
  const startY = e.clientY;
  let movedEnough = false;
  let hoverHdr: HTMLElement | null = null;
  let hoverPos: 'before' | 'after' = 'before';

  const clearHover = (): void => {
    if (hoverHdr) hoverHdr.classList.remove('g-drop-col-before', 'g-drop-col-after');
    hoverHdr = null;
  };

  const onMove = (mv: MouseEvent): void => {
    if (!movedEnough) {
      if (Math.hypot(mv.clientX - startX, mv.clientY - startY) < 6) return;
      movedEnough = true;
      colHeader.classList.add('g-drag-source');
    }
    const under = document.elementFromPoint(mv.clientX, mv.clientY) as HTMLElement | null;
    const nextHdr = under?.closest<HTMLElement>('.g-col-header[data-column-id]') ?? null;
    clearHover();
    if (nextHdr && nextHdr.closest('.g-table-box') === tableBox && !nextHdr.classList.contains('text-col-header')) {
      const rect = nextHdr.getBoundingClientRect();
      hoverPos = mv.clientX >= rect.left + rect.width / 2 ? 'after' : 'before';
      nextHdr.classList.add(hoverPos === 'before' ? 'g-drop-col-before' : 'g-drop-col-after');
      hoverHdr = nextHdr;
    }
  };

  const onUp = (up: MouseEvent): void => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    colHeader.classList.remove('g-drag-source');
    const dropHdr = hoverHdr;
    const dropPos = hoverPos;
    clearHover();
    if (!movedEnough || !dropHdr) return;
    const targetColId = dropHdr.getAttribute('data-column-id');
    if (!targetColId || targetColId === columnId) return;

    const ordered = collectOrderedColumnIds(container, columnId);
    const selectedCols = store.selection.hasColumn(columnId)
      ? ordered.filter((id) => store.selection.hasColumn(id))
      : [columnId];
    store.moveColumns(tableParentId, selectedCols, targetColId, dropPos, up.ctrlKey || up.metaKey);
    onApplied();
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

/** Pointer drag-and-drop move/copy for rows, multi-row selections, and #group sections. */
export function beginRowPointerDrag(
  e: MouseEvent,
  rowEl: HTMLElement,
  container: HTMLElement,
  store: GridWebviewStore,
  onApplied: () => void,
): void {
  const rowNodeId = rowEl.getAttribute('data-node-id');
  if (!rowNodeId) return;
  const startX = e.clientX;
  const startY = e.clientY;
  let movedEnough = false;
  let hoverRow: HTMLElement | null = null;
  let hoverPos: 'before' | 'after' = 'before';

  const clearHover = (): void => {
    if (hoverRow) hoverRow.classList.remove('g-drop-before', 'g-drop-after');
    hoverRow = null;
  };

  const onMove = (mv: MouseEvent): void => {
    if (!movedEnough) {
      if (Math.hypot(mv.clientX - startX, mv.clientY - startY) < 6) return;
      movedEnough = true;
      rowEl.classList.add('g-drag-source');
    }
    const under = document.elementFromPoint(mv.clientX, mv.clientY) as HTMLElement | null;
    const nextRow = under?.closest<HTMLElement>('.g-row[data-node-id]') ?? null;
    clearHover();
    if (nextRow && nextRow !== rowEl) {
      const rect = nextRow.getBoundingClientRect();
      hoverPos = mv.clientY >= rect.top + rect.height / 2 ? 'after' : 'before';
      nextRow.classList.add(hoverPos === 'before' ? 'g-drop-before' : 'g-drop-after');
      hoverRow = nextRow;
    }
  };

  const onUp = (up: MouseEvent): void => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    rowEl.classList.remove('g-drag-source');
    const dropRow = hoverRow;
    const dropPos = hoverPos;
    clearHover();
    if (!movedEnough || !dropRow) return;
    const targetNodeId = dropRow.getAttribute('data-node-id');
    if (!targetNodeId || targetNodeId === rowNodeId) return;

    // Preserve DOM order if dragging a multi-row selection
    let sourceIds = [rowNodeId];
    if (store.selection.hasRow(rowNodeId) && store.selection.size > 1) {
      const domOrdered = Array.from(container.querySelectorAll<HTMLElement>('.g-row[data-node-id]'))
        .map((n) => n.getAttribute('data-node-id'))
        .filter((id): id is string => Boolean(id && store.selection.hasRow(id)));
      if (domOrdered.length > 0) sourceIds = domOrdered;
    }
    store.moveNodes(sourceIds, targetNodeId, dropPos, up.ctrlKey || up.metaKey);
    onApplied();
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

/** Highlight all cells or row names matching `query` inside `container`. */
export function applySearchHighlights(
  container: HTMLElement,
  query: string,
  activeIdx: number,
): HTMLElement[] {
  container
    .querySelectorAll('.g-search-match, .g-search-active')
    .forEach((el) => el.classList.remove('g-search-match', 'g-search-active'));

  const q = query.trim().toLowerCase();
  if (!q) return [];

  const candidates = container.querySelectorAll<HTMLElement>(
    '.t-cell.g-editable, .c-value.g-editable, .c-name .node-name',
  );
  const matches: HTMLElement[] = [];
  for (const el of Array.from(candidates)) {
    const txt = (el.textContent ?? '').toLowerCase();
    if (txt.includes(q)) {
      el.classList.add('g-search-match');
      matches.push(el);
    }
  }
  if (matches.length > 0) {
    const clamped = ((activeIdx % matches.length) + matches.length) % matches.length;
    matches[clamped].classList.add('g-search-active');
    matches[clamped].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  return matches;
}
