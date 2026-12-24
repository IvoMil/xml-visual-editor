/**
 * Pure TypeScript 2D rectangular cell-block selection model for Grid View tables.
 *
 * Supports spreadsheet-grade selection inside any table region:
 * - Single cell click (`selectCell`)
 * - 2D rectangular Shift+Click / Shift+Arrow range (`extendToCell`)
 * - Arrow key cell movement (`moveCell`)
 * - Ctrl+Arrow jump to table boundary & Ctrl+Shift+Arrow range-to-edge
 * - Table-scoped Ctrl+A (`selectEntireTable`)
 */

export interface TableMatrix {
  readonly tableParentId: string;
  readonly rowNodeIds: readonly string[];
  readonly columnIds: readonly string[];
}

export interface CellCoord {
  readonly tableParentId: string;
  readonly rowNodeId: string;
  readonly columnId: string;
}

export interface CellRangeRect {
  readonly tableParentId: string;
  readonly rowNodeIds: string[];
  readonly columnIds: string[];
  readonly anchor: CellCoord;
  readonly active: CellCoord;
}

export function cellKey(rowNodeId: string, columnId: string): string {
  return `${rowNodeId}\u0000${columnId}`;
}

export class GridCellSelectionModel {
  private anchor: CellCoord | null = null;
  private active: CellCoord | null = null;
  private rect: CellRangeRect | null = null;
  private cellKeys = new Set<string>();

  get isActive(): boolean {
    return this.rect !== null;
  }

  get activeCell(): CellCoord | null {
    return this.active;
  }

  get anchorCell(): CellCoord | null {
    return this.anchor;
  }

  get range(): CellRangeRect | null {
    return this.rect;
  }

  hasCell(rowNodeId: string, columnId: string): boolean {
    return this.cellKeys.has(cellKey(rowNodeId, columnId));
  }

  isFocusedCell(rowNodeId: string, columnId: string): boolean {
    return (
      this.active !== null &&
      this.active.rowNodeId === rowNodeId &&
      this.active.columnId === columnId
    );
  }

  clear(): void {
    this.anchor = null;
    this.active = null;
    this.rect = null;
    this.cellKeys.clear();
  }

  selectCell(coord: CellCoord): void {
    this.anchor = coord;
    this.active = coord;
    this.rect = {
      tableParentId: coord.tableParentId,
      rowNodeIds: [coord.rowNodeId],
      columnIds: [coord.columnId],
      anchor: coord,
      active: coord,
    };
    this.cellKeys = new Set([cellKey(coord.rowNodeId, coord.columnId)]);
  }

  extendToCell(target: CellCoord, matrix: TableMatrix): void {
    if (!this.anchor || this.anchor.tableParentId !== target.tableParentId) {
      this.selectCell(target);
      return;
    }

    const r1 = matrix.rowNodeIds.indexOf(this.anchor.rowNodeId);
    const r2 = matrix.rowNodeIds.indexOf(target.rowNodeId);
    const c1 = matrix.columnIds.indexOf(this.anchor.columnId);
    const c2 = matrix.columnIds.indexOf(target.columnId);

    if (r1 === -1 || r2 === -1 || c1 === -1 || c2 === -1) {
      this.selectCell(target);
      return;
    }

    const rowLo = Math.min(r1, r2);
    const rowHi = Math.max(r1, r2);
    const colLo = Math.min(c1, c2);
    const colHi = Math.max(c1, c2);

    const rowNodeIds = matrix.rowNodeIds.slice(rowLo, rowHi + 1);
    const columnIds = matrix.columnIds.slice(colLo, colHi + 1);
    const keys = new Set<string>();
    for (const rId of rowNodeIds) {
      for (const cId of columnIds) {
        keys.add(cellKey(rId, cId));
      }
    }

    this.active = target;
    this.rect = {
      tableParentId: matrix.tableParentId,
      rowNodeIds,
      columnIds,
      anchor: this.anchor,
      active: target,
    };
    this.cellKeys = keys;
  }

  move(
    direction: 'up' | 'down' | 'left' | 'right',
    matrix: TableMatrix,
    opts: { shift?: boolean; ctrl?: boolean } = {},
  ): CellCoord | null {
    if (!this.active || this.active.tableParentId !== matrix.tableParentId) return null;
    const rIdx = matrix.rowNodeIds.indexOf(this.active.rowNodeId);
    const cIdx = matrix.columnIds.indexOf(this.active.columnId);
    if (rIdx === -1 || cIdx === -1) return null;

    let nextR = rIdx;
    let nextC = cIdx;

    if (direction === 'up') {
      nextR = opts.ctrl ? 0 : Math.max(0, rIdx - 1);
    } else if (direction === 'down') {
      nextR = opts.ctrl ? matrix.rowNodeIds.length - 1 : Math.min(matrix.rowNodeIds.length - 1, rIdx + 1);
    } else if (direction === 'left') {
      nextC = opts.ctrl ? 0 : Math.max(0, cIdx - 1);
    } else {
      nextC = opts.ctrl ? matrix.columnIds.length - 1 : Math.min(matrix.columnIds.length - 1, cIdx + 1);
    }

    const target: CellCoord = {
      tableParentId: matrix.tableParentId,
      rowNodeId: matrix.rowNodeIds[nextR],
      columnId: matrix.columnIds[nextC],
    };

    if (opts.shift) {
      this.extendToCell(target, matrix);
    } else {
      this.selectCell(target);
    }
    return target;
  }

  selectEntireTable(matrix: TableMatrix): void {
    if (matrix.rowNodeIds.length === 0 || matrix.columnIds.length === 0) return;
    const first: CellCoord = {
      tableParentId: matrix.tableParentId,
      rowNodeId: matrix.rowNodeIds[0],
      columnId: matrix.columnIds[0],
    };
    const last: CellCoord = {
      tableParentId: matrix.tableParentId,
      rowNodeId: matrix.rowNodeIds[matrix.rowNodeIds.length - 1],
      columnId: matrix.columnIds[matrix.columnIds.length - 1],
    };
    this.anchor = first;
    this.extendToCell(last, matrix);
  }
}
