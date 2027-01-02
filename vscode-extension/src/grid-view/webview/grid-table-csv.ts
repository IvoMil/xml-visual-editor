import { buildGridTableMarkdown } from '../../services/table-markdown-export';
import type { GridWebviewStore } from '../model/grid-store';

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function findTargetTableBox(
  container: HTMLElement,
  tableParentId: string,
  rowTagName?: string,
  tableKey?: string,
): HTMLElement | null {
  if (tableKey) {
    const escapedKey = tableKey.replace(/"/g, '\\"');
    const byKey = container.querySelector<HTMLElement>(`.g-table-box[data-table-key="${escapedKey}"]`);
    if (byKey) return byKey;
  }
  const escaped = tableParentId.replace(/"/g, '\\"');
  if (rowTagName) {
    const escapedTag = rowTagName.replace(/"/g, '\\"');
    const tagged = container.querySelector<HTMLElement>(
      `.g-table-box[data-row-tag="${escapedTag}"] > .g-row.t-header > [data-column-id^="${escaped}#col/"]`,
    );
    if (tagged) return tagged.closest<HTMLElement>('.g-table-box');
  }
  const headerCell = container.querySelector<HTMLElement>(
    `.g-table-box > .g-row.t-header > [data-column-id^="${escaped}#col/"]`,
  );
  return headerCell?.closest<HTMLElement>('.g-table-box') ?? null;
}

function extractTableMatrixFromDom(
  container: HTMLElement,
  tableParentId: string,
  rowTagName?: string,
  tableKey?: string,
): { tableName: string; headers: string[]; rows: string[][] } | null {
  const tableBox = findTargetTableBox(container, tableParentId, rowTagName, tableKey);
  if (!tableBox) return null;

  const headerEls = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.t-header > [data-column-id]'),
  );
  const headers = headerEls.map((el) => {
    const cid = el.getAttribute('data-column-id') ?? '';
    const idx = cid.indexOf('#col/');
    return idx >= 0 ? cid.slice(idx + 5) : (el.textContent ?? '').trim();
  });

  const dataRows = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.r-trow[data-node-id]'),
  );
  const rows: string[][] = dataRows.map((rowEl) => {
    const cells = Array.from(rowEl.querySelectorAll<HTMLElement>(':scope > .t-cell[data-cell-column-id]'));
    return headerEls.map((hdr) => {
      const cid = hdr.getAttribute('data-column-id') ?? '';
      const cell = cells.find((c) => c.getAttribute('data-cell-column-id') === cid);
      return (cell?.textContent ?? '').trim();
    });
  });

  const name = rowTagName || tableBox.getAttribute('data-row-tag') || 'table';
  return { tableName: name, headers, rows };
}

/**
 * Extracts visible column headers and visible rows (respecting active filters
 * and sort order) from the DOM `.g-table-box` belonging to `tableParentId`
 * and serializes them as Excel-compatible RFC 4180 CSV with UTF-8 BOM.
 */
export function extractTableCsvFromDom(
  container: HTMLElement,
  tableParentId: string,
  rowTagName?: string,
  tableKey?: string,
): { tableName: string; csvContent: string } | null {
  const mat = extractTableMatrixFromDom(container, tableParentId, rowTagName, tableKey);
  if (!mat) return null;
  const lines: string[] = [];
  if (mat.headers.length > 0) lines.push(mat.headers.map(escapeCsvField).join(','));
  for (const r of mat.rows) lines.push(r.map(escapeCsvField).join(','));
  return { tableName: mat.tableName, csvContent: `\uFEFF${lines.join('\r\n')}\r\n` };
}

export interface TableMarkdownSelectionScope {
  rowNodeIds?: readonly string[];
  columnIds?: readonly string[];
  cellRange?: { rowNodeIds: readonly string[]; columnIds: readonly string[] } | null;
}

/** Extracts a GitHub-Flavored Markdown table directly from a resolved `.g-table-box` element. */
export function extractTableMarkdownFromBox(
  tableBox: HTMLElement,
  selection?: TableMarkdownSelectionScope,
  rowTagName?: string,
): { tableName: string; markdown: string } | null {
  let headerEls = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.t-header > [data-column-id]'),
  );
  let dataRows = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.r-trow[data-node-id]'),
  );

  const range = selection?.cellRange;
  const hasMultiCellRange =
    Boolean(range && (range.rowNodeIds.length > 1 || range.columnIds.length > 1));
  if (hasMultiCellRange && range) {
    const rSet = new Set(range.rowNodeIds);
    const cSet = new Set(range.columnIds);
    const filteredRows = dataRows.filter((r) => rSet.has(r.getAttribute('data-node-id') ?? ''));
    const filteredCols = headerEls.filter((h) => cSet.has(h.getAttribute('data-column-id') ?? ''));
    if (filteredRows.length > 0 && filteredCols.length > 0) {
      dataRows = filteredRows;
      headerEls = filteredCols;
    }
  } else {
    if (selection?.rowNodeIds && selection.rowNodeIds.length > 0) {
      const rSet = new Set(selection.rowNodeIds);
      const filteredRows = dataRows.filter((r) => rSet.has(r.getAttribute('data-node-id') ?? ''));
      if (filteredRows.length > 0) dataRows = filteredRows;
    }
    if (selection?.columnIds && selection.columnIds.length > 0) {
      const cSet = new Set(selection.columnIds);
      const filteredCols = headerEls.filter((h) => cSet.has(h.getAttribute('data-column-id') ?? ''));
      if (filteredCols.length > 0) headerEls = filteredCols;
    }
  }

  const headers = headerEls.map((el) => {
    const cid = el.getAttribute('data-column-id') ?? '';
    const idx = cid.indexOf('#col/');
    return idx >= 0 ? cid.slice(idx + 5) : (el.textContent ?? '').trim();
  });
  const rows: string[][] = dataRows.map((rowEl) => {
    const cells = Array.from(rowEl.querySelectorAll<HTMLElement>(':scope > .t-cell[data-cell-column-id]'));
    return headerEls.map((hdr) => {
      const cid = hdr.getAttribute('data-column-id') ?? '';
      const cell = cells.find((c) => c.getAttribute('data-cell-column-id') === cid);
      return (cell?.textContent ?? '').trim();
    });
  });

  if (headers.length === 0) return null;
  const tableName = rowTagName || tableBox.getAttribute('data-row-tag') || 'table';
  return { tableName, markdown: buildGridTableMarkdown(headers, rows) };
}

/**
 * Extracts table rows as a GitHub-Flavored Markdown table.
 * Respects an active multi-cell range, selected rows, or selected columns
 * belonging to the target table; otherwise exports the entire visible table.
 */
export function extractTableMarkdownFromDom(
  container: HTMLElement,
  tableParentId: string,
  rowTagName?: string,
  selection?: TableMarkdownSelectionScope,
  tableKey?: string,
): { tableName: string; markdown: string } | null {
  const tableBox = findTargetTableBox(container, tableParentId, rowTagName, tableKey);
  if (!tableBox) return null;
  return extractTableMarkdownFromBox(tableBox, selection, rowTagName);
}

/** Resolves the active Grid selection (nested cell range, column, group header, or rows) to Markdown. */
export function resolveActiveTableMarkdownFromDom(
  container: HTMLElement,
  store: GridWebviewStore,
): { tableName: string; markdown: string } | null {
  const snap = store.getSelectionSnapshot();
  const esc = (s: string): string => s.replace(/"/g, '\\"');

  if (store.cellSelection.activeCell) {
    const rowEl = container.querySelector<HTMLElement>(
      `.g-row.r-trow[data-node-id="${esc(store.cellSelection.activeCell.rowNodeId)}"]`,
    );
    const box = rowEl?.closest<HTMLElement>('.g-table-box');
    if (box) return extractTableMarkdownFromBox(box, { cellRange: snap.cellRange });
  }

  if (snap.columnActiveCursor) {
    const hdr = container.querySelector<HTMLElement>(
      `[data-column-id="${esc(snap.columnActiveCursor)}"]`,
    );
    const box = hdr?.closest<HTMLElement>('.g-table-box');
    if (box) return extractTableMarkdownFromBox(box, { columnIds: snap.columnIds });
  }

  const cursorId = snap.activeCursor ?? snap.nodeIds[0];
  if (cursorId) {
    const rowEl = container.querySelector<HTMLElement>(`.g-row[data-node-id="${esc(cursorId)}"]`);
    if (rowEl?.classList.contains('r-tregion-label')) {
      const box = (rowEl.nextElementSibling as HTMLElement | null)?.querySelector<HTMLElement>(
        ':scope > .g-table-box',
      );
      if (box) return extractTableMarkdownFromBox(box);
    }
    if (rowEl?.classList.contains('r-trow')) {
      const box = rowEl.closest<HTMLElement>('.g-table-box');
      if (box) return extractTableMarkdownFromBox(box, { rowNodeIds: snap.nodeIds });
    }
    if (rowEl?.classList.contains('r-tree')) {
      const box = (rowEl.nextElementSibling as HTMLElement | null)?.querySelector<HTMLElement>(
        ':scope > .g-table-box',
      );
      if (box) return extractTableMarkdownFromBox(box);
    }
  }

  if (snap.nodeIds.length > 0) {
    const pairs: string[][] = [];
    for (const id of snap.nodeIds) {
      const rEl = container.querySelector<HTMLElement>(`.g-row[data-node-id="${esc(id)}"]`);
      if (!rEl) continue;
      const name = (rEl.querySelector('.node-name')?.textContent ?? id.split('/').pop() ?? '').trim();
      const val = (rEl.querySelector('.c-value, .comment-text')?.textContent ?? '').trim();
      if (name || val) pairs.push([name, val]);
    }
    if (pairs.length > 0) {
      return { tableName: 'selection', markdown: buildGridTableMarkdown(['Node', 'Value'], pairs) };
    }
  }
  return null;
}
