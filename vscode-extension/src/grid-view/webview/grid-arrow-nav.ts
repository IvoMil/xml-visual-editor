import { GridWebviewStore } from '../model/grid-store';
import { CellCoord, TableMatrix } from '../model/grid-cell-selection';

/** Collect the `TableMatrix` for a `.g-table-box` element. */
export function buildTableMatrixFromBox(tableBox: HTMLElement): {
  tableParentId: string;
  rowNodeIds: string[];
  columnIds: string[];
} | null {
  const headerCells = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.t-header > [data-column-id]'),
  );
  const columnIds = headerCells
    .map((el) => el.getAttribute('data-column-id'))
    .filter((id): id is string => Boolean(id));
  if (columnIds.length === 0) return null;

  const marker = columnIds[0].indexOf('#col/');
  const tableParentId = marker >= 0 ? columnIds[0].slice(0, marker) : '';
  const dataRows = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.r-trow[data-node-id]'),
  );
  const rowNodeIds = dataRows
    .map((el) => el.getAttribute('data-node-id'))
    .filter((id): id is string => Boolean(id));
  if (rowNodeIds.length === 0) return null;

  return { tableParentId, rowNodeIds, columnIds };
}

/**
 * Resolve the exact `.g-table-box` containing `activeCell`, preferring the active row
 * element first so nested drill-box tables never collide with an outer table.
 */
export function findActiveTableBox(
  container: HTMLElement,
  activeCell: CellCoord,
): HTMLElement | null {
  const escRow = activeCell.rowNodeId.replace(/"/g, '\\"');
  const escCol = activeCell.columnId.replace(/"/g, '\\"');
  const exactCell = container.querySelector<HTMLElement>(
    `.g-row.r-trow[data-node-id="${escRow}"] > .t-cell[data-cell-column-id="${escCol}"]`,
  );
  const exactBox = exactCell?.closest<HTMLElement>('.g-table-box');
  if (exactBox) return exactBox;

  const escParent = activeCell.tableParentId.replace(/"/g, '\\"');
  const header = container.querySelector<HTMLElement>(
    `.g-table-box > .g-row.t-header > [data-column-id^="${escParent}#col/"]`,
  );
  return header?.closest<HTMLElement>('.g-table-box') ?? null;
}

/** Left Arrow on the leftmost cell of a table row selects the whole row. */
export function tryExitLeftmostCellToRow(
  store: GridWebviewStore,
  activeCell: CellCoord,
  matrix: TableMatrix,
): boolean {
  if (matrix.columnIds.indexOf(activeCell.columnId) !== 0) return false;
  store.selectSingle(activeCell.rowNodeId, 'element');
  return true;
}

/** Walk enclosing `.g-drill-box` ancestors to jump to the next outer table column to the right. */
function jumpToNextOuterColumn(store: GridWebviewStore, startEl: HTMLElement | null): boolean {
  let cursor: HTMLElement | null = startEl;
  while (cursor) {
    const drillBox: HTMLElement | null = cursor.closest<HTMLElement>(
      '.g-drill-box[data-parent-row-id][data-cell-column-id]',
    );
    if (!drillBox) break;
    const parentRowId = drillBox.getAttribute('data-parent-row-id');
    const hostColId = drillBox.getAttribute('data-cell-column-id');
    const outerTableBox = drillBox.closest<HTMLElement>('.g-table-box');
    if (parentRowId && hostColId && outerTableBox) {
      const outerMatrix = buildTableMatrixFromBox(outerTableBox);
      if (outerMatrix) {
        const hostIdx = outerMatrix.columnIds.indexOf(hostColId);
        if (hostIdx >= 0 && hostIdx + 1 < outerMatrix.columnIds.length) {
          store.onTableCellClick(
            {
              tableParentId: outerMatrix.tableParentId,
              rowNodeId: parentRowId,
              columnId: outerMatrix.columnIds[hostIdx + 1],
            },
            outerMatrix,
          );
          return true;
        }
      }
    }
    cursor = outerTableBox?.parentElement ?? drillBox.parentElement;
  }
  return false;
}

/**
 * Right Arrow on the rightmost cell of a table row walks up enclosing `.g-drill-box`
 * ancestors to focus the next column to the right in the outer table, or keeps focus put.
 */
export function tryStepRightFromCellToOuterTable(
  store: GridWebviewStore,
  activeCell: CellCoord,
  matrix: TableMatrix,
  tableBox: HTMLElement,
): boolean {
  if (matrix.columnIds.indexOf(activeCell.columnId) !== matrix.columnIds.length - 1) {
    return false;
  }
  jumpToNextOuterColumn(store, tableBox.parentElement);
  return true;
}

/** Right Arrow on a selected table row enters and focuses its first cell. */
export function tryEnterTableRowFirstCell(
  store: GridWebviewStore,
  rowEl: HTMLElement,
): boolean {
  if (!rowEl.classList.contains('r-trow') || rowEl.classList.contains('t-header')) {
    return false;
  }
  const tableBox = rowEl.closest<HTMLElement>('.g-table-box');
  const rowId = rowEl.getAttribute('data-node-id');
  const matrix = tableBox ? buildTableMatrixFromBox(tableBox) : null;
  if (!matrix || !rowId || matrix.columnIds.length === 0) return false;
  store.onTableCellClick(
    { tableParentId: matrix.tableParentId, rowNodeId: rowId, columnId: matrix.columnIds[0] },
    matrix,
  );
  return true;
}

/** Right Arrow on a non-expandable row inside a drill-box jumps to the next outer table column. */
export function tryStepRightFromDrillRowToOuterTable(
  store: GridWebviewStore,
  rowEl: HTMLElement,
): boolean {
  return jumpToNextOuterColumn(store, rowEl);
}
