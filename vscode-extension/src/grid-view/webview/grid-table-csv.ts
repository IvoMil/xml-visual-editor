import { buildGridTableMarkdown } from '../../services/table-markdown-export';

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
): HTMLElement | null {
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
): { tableName: string; headers: string[]; rows: string[][] } | null {
  const tableBox = findTargetTableBox(container, tableParentId, rowTagName);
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
): { tableName: string; csvContent: string } | null {
  const mat = extractTableMatrixFromDom(container, tableParentId, rowTagName);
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
): { tableName: string; markdown: string } | null {
  const tableBox = findTargetTableBox(container, tableParentId, rowTagName);
  if (!tableBox) return null;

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
