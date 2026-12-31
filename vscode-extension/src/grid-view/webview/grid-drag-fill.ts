import { GridWebviewStore } from '../model/grid-store';
import { readCellValue } from '../model/grid-clipboard';
import { extrapolateSeries } from '../model/grid-series-autofill';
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

function selectCellBlockRange(
  store: GridWebviewStore,
  matrix: { tableParentId: string; rowNodeIds: string[]; columnIds: string[] },
  startRowId: string,
  startColId: string,
  endRowId: string,
  endColId: string,
): void {
  store.onTableCellClick({ tableParentId: matrix.tableParentId, rowNodeId: startRowId, columnId: startColId }, matrix);
  store.onTableCellClick(
    { tableParentId: matrix.tableParentId, rowNodeId: endRowId, columnId: endColId },
    matrix,
    { shift: true },
  );
}

function getSeriesSeedsForSelection(
  store: GridWebviewStore,
  matrix: { tableParentId: string; rowNodeIds: string[]; columnIds: string[] },
  fallbackRowId: string,
  fallbackColId: string,
): { seedRowIds: string[]; colIds: string[]; lastSeedIdx: number } | null {
  const range = store.cellSelection.range;
  const seedRowIds = range && range.rowNodeIds.length > 0 ? range.rowNodeIds : [fallbackRowId];
  const colIds = range && range.columnIds.length > 0 ? range.columnIds : [fallbackColId];
  const lastSeedIdx = matrix.rowNodeIds.indexOf(seedRowIds[seedRowIds.length - 1]);
  if (lastSeedIdx < 0) return null;
  return { seedRowIds, colIds, lastSeedIdx };
}

/** Auto-fills selected seed cell(s) down to `targetRowIdx` and selects the entire affected range. */
export function applySeriesAutoFillToIndex(
  store: GridWebviewStore,
  tableBox: HTMLElement,
  fallbackRowId: string,
  fallbackColId: string,
  targetRowIdx: number,
  incrementSingle: boolean,
): boolean {
  const matrix = collectTableMatrix(tableBox);
  if (!matrix) return false;
  const ctx = getSeriesSeedsForSelection(store, matrix, fallbackRowId, fallbackColId);
  if (!ctx || targetRowIdx <= ctx.lastSeedIdx) return false;

  const fillCount = targetRowIdx - ctx.lastSeedIdx;
  for (const colId of ctx.colIds) {
    const seeds = ctx.seedRowIds.map((rid) => {
      const n = store.model.findNode(rid.replace(/#group$/, ''));
      return n ? readCellValue(n, colId) : '';
    });
    const generated = extrapolateSeries(seeds, fillCount, incrementSingle);
    for (let k = 0; k < generated.length; k++) {
      const destRow = matrix.rowNodeIds[ctx.lastSeedIdx + 1 + k];
      if (destRow) store.commitCellEdit(destRow, colId, generated[k]);
    }
  }
  const endRowId = matrix.rowNodeIds[targetRowIdx];
  if (endRowId) {
    selectCellBlockRange(
      store,
      matrix,
      ctx.seedRowIds[0],
      ctx.colIds[0],
      endRowId,
      ctx.colIds[ctx.colIds.length - 1],
    );
  }
  return true;
}

/** Double-click on the '+' fill handle: auto-fill down to the last visible row of the table. */
export function applyFillHandleToBottom(store: GridWebviewStore, handleEl: HTMLElement): boolean {
  const cellEl = handleEl.closest<HTMLElement>('.t-cell[data-cell-column-id]');
  const rowEl = cellEl?.closest<HTMLElement>('.g-row.r-trow[data-node-id]');
  const tableBox = rowEl?.closest<HTMLElement>('.g-table-box');
  const rowId = rowEl?.getAttribute('data-node-id');
  const colId = cellEl?.getAttribute('data-cell-column-id');
  if (!tableBox || !rowId || !colId) return false;
  const matrix = collectTableMatrix(tableBox);
  if (!matrix || matrix.rowNodeIds.length === 0) return false;
  return applySeriesAutoFillToIndex(store, tableBox, rowId, colId, matrix.rowNodeIds.length - 1, true);
}

/** Drag the '+' fill handle downward with live floating series preview badge. */
export function beginFillHandleDrag(
  e: MouseEvent,
  handleEl: HTMLElement,
  store: GridWebviewStore,
  onApplied: () => void,
): void {
  const cellEl = handleEl.closest<HTMLElement>('.t-cell[data-cell-column-id]');
  const rowEl = cellEl?.closest<HTMLElement>('.g-row.r-trow[data-node-id]');
  const tableBox = rowEl?.closest<HTMLElement>('.g-table-box');
  const rowId = rowEl?.getAttribute('data-node-id');
  const colId = cellEl?.getAttribute('data-cell-column-id');
  if (!tableBox || !rowId || !colId) return;
  const matrix = collectTableMatrix(tableBox);
  if (!matrix) return;
  const ctx = getSeriesSeedsForSelection(store, matrix, rowId, colId);
  if (!ctx) return;

  e.preventDefault();
  e.stopPropagation();

  const startY = e.clientY;
  let movedEnough = false;
  let targetRowIdx = ctx.lastSeedIdx;
  const badge = document.createElement('div');
  badge.className = 'g-series-badge';
  let badgeMounted = false;
  const previewHighlights: HTMLElement[] = [];

  const clearPreview = (): void => {
    for (const el of previewHighlights) el.classList.remove('g-drag-target');
    previewHighlights.length = 0;
  };

  const onMove = (mv: MouseEvent): void => {
    if (!movedEnough) {
      if (Math.abs(mv.clientY - startY) < 6) return;
      movedEnough = true;
    }
    const under = document.elementFromPoint(mv.clientX, mv.clientY) as HTMLElement | null;
    const hoverRow = under?.closest<HTMLElement>('.g-row.r-trow[data-node-id]');
    if (!hoverRow || hoverRow.closest('.g-table-box') !== tableBox) return;
    const hoverRowId = hoverRow.getAttribute('data-node-id');
    const idx = hoverRowId ? matrix.rowNodeIds.indexOf(hoverRowId) : -1;
    if (idx <= ctx.lastSeedIdx) return;

    targetRowIdx = idx;
    clearPreview();
    for (let r = ctx.lastSeedIdx + 1; r <= targetRowIdx; r++) {
      const escR = matrix.rowNodeIds[r].replace(/"/g, '\\"');
      for (const c of ctx.colIds) {
        const escC = c.replace(/"/g, '\\"');
        const cEl = tableBox.querySelector<HTMLElement>(
          `.g-row[data-node-id="${escR}"] [data-cell-column-id="${escC}"]`,
        );
        if (cEl) {
          cEl.classList.add('g-drag-target');
          previewHighlights.push(cEl);
        }
      }
    }

    const firstCol = ctx.colIds[0];
    const seeds = ctx.seedRowIds.map((rid) => {
      const n = store.model.findNode(rid.replace(/#group$/, ''));
      return n ? readCellValue(n, firstCol) : '';
    });
    const gen = extrapolateSeries(seeds, targetRowIdx - ctx.lastSeedIdx, true);
    badge.textContent =
      gen.length === 1 ? `Fill: ${gen[0]}` : `Fill (${gen.length}): ${gen[0]} \u2192 ${gen[gen.length - 1]}`;
    badge.style.left = `${Math.min(mv.clientX + 14, window.innerWidth - 220)}px`;
    badge.style.top = `${Math.min(mv.clientY + 14, window.innerHeight - 36)}px`;
    if (!badgeMounted) {
      document.body.appendChild(badge);
      badgeMounted = true;
    }
  };

  const onUp = (): void => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    clearPreview();
    if (badgeMounted) badge.remove();
    if (!movedEnough || targetRowIdx <= ctx.lastSeedIdx) return;
    if (applySeriesAutoFillToIndex(store, tableBox, rowId, colId, targetRowIdx, true)) {
      onApplied();
    }
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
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
    // Excel-style series auto-fill when Ctrl+Dragging a 2+ row single-column selection vertically
    if (copyMode && range.columnIds.length === 1 && range.rowNodeIds.length >= 2 && targetColumnId === range.columnIds[0]) {
      const targetIdx = matrix.rowNodeIds.indexOf(targetRowNodeId);
      if (applySeriesAutoFillToIndex(store, source.tableBox, source.rowNodeId, source.columnId, targetIdx, false)) {
        return true;
      }
    }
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
        selectCellBlockRange(
          store,
          matrix,
          matrix.rowNodeIds[minR],
          matrix.columnIds[minC],
          matrix.rowNodeIds[maxR],
          matrix.columnIds[maxC],
        );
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
  useRegex = false,
  caseSensitive = false,
): HTMLElement[] {
  container
    .querySelectorAll('.g-search-match, .g-search-active')
    .forEach((el) => el.classList.remove('g-search-match', 'g-search-active'));

  const raw = query.trim();
  if (!raw) return [];

  let re: RegExp | null = null;
  if (useRegex) {
    try {
      re = new RegExp(raw, caseSensitive ? '' : 'i');
    } catch {
      return [];
    }
  }
  const needle = caseSensitive ? raw : raw.toLowerCase();

  const candidates = container.querySelectorAll<HTMLElement>(
    '.t-cell.g-editable, .c-value.g-editable, .c-name .node-name',
  );
  const matches: HTMLElement[] = [];
  for (const el of Array.from(candidates)) {
    const txt = el.textContent ?? '';
    const hit = re ? re.test(txt) : (caseSensitive ? txt : txt.toLowerCase()).includes(needle);
    if (hit) {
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
