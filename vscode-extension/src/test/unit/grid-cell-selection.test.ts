import * as assert from 'assert';
import {
  GridCellSelectionModel,
  TableMatrix,
} from '../../grid-view/model/grid-cell-selection';

const MATRIX: TableMatrix = {
  tableParentId: '/library[1]',
  rowNodeIds: ['/library[1]/book[1]', '/library[1]/book[2]', '/library[1]/book[3]'],
  columnIds: [
    '/library[1]#col/@id',
    '/library[1]#col/title',
    '/library[1]#col/author',
    '/library[1]#col/year',
  ],
};

describe('GridCellSelectionModel — 2D spreadsheet cell & block selection', () => {
  it('selects single cell and extends 2D rectangular range with Shift+Click', () => {
    const sel = new GridCellSelectionModel();
    sel.selectCell({
      tableParentId: MATRIX.tableParentId,
      rowNodeId: MATRIX.rowNodeIds[0],
      columnId: MATRIX.columnIds[1],
    });
    assert.strictEqual(sel.range?.rowNodeIds.length, 1);
    assert.strictEqual(sel.range?.columnIds.length, 1);

    // Shift+Click row 2, col 3 -> 2x3 rectangle (rows 0..1, cols 1..3)
    sel.extendToCell(
      {
        tableParentId: MATRIX.tableParentId,
        rowNodeId: MATRIX.rowNodeIds[1],
        columnId: MATRIX.columnIds[3],
      },
      MATRIX,
    );
    assert.deepStrictEqual(sel.range?.rowNodeIds, [MATRIX.rowNodeIds[0], MATRIX.rowNodeIds[1]]);
    assert.deepStrictEqual(sel.range?.columnIds, [
      MATRIX.columnIds[1],
      MATRIX.columnIds[2],
      MATRIX.columnIds[3],
    ]);
    assert.strictEqual(sel.hasCell(MATRIX.rowNodeIds[1], MATRIX.columnIds[2]), true);
    assert.strictEqual(sel.hasCell(MATRIX.rowNodeIds[0], MATRIX.columnIds[0]), false);
  });

  it('supports Arrow, Ctrl+Arrow boundary jump, Ctrl+Shift+Arrow extend, and Ctrl+A table select', () => {
    const sel = new GridCellSelectionModel();
    sel.selectCell({
      tableParentId: MATRIX.tableParentId,
      rowNodeId: MATRIX.rowNodeIds[0],
      columnId: MATRIX.columnIds[0],
    });

    // Ctrl+ArrowRight jumps to last column
    sel.move('right', MATRIX, { ctrl: true });
    assert.strictEqual(sel.activeCell?.columnId, MATRIX.columnIds[3]);

    // Ctrl+Shift+ArrowDown extends down to last row in col 3
    sel.move('down', MATRIX, { ctrl: true, shift: true });
    assert.strictEqual(sel.range?.rowNodeIds.length, 3);
    assert.strictEqual(sel.range?.columnIds.length, 1);

    // Ctrl+A selects all 3x4 cells in table
    sel.selectEntireTable(MATRIX);
    assert.strictEqual(sel.range?.rowNodeIds.length, 3);
    assert.strictEqual(sel.range?.columnIds.length, 4);
  });
});
