function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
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
  const escaped = tableParentId.replace(/"/g, '\\"');
  const headerCell = container.querySelector<HTMLElement>(
    `.g-table-box > .g-row.t-header > [data-column-id^="${escaped}#col/"]`,
  );
  const tableBox = headerCell?.closest<HTMLElement>('.g-table-box');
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

  const lines: string[] = [];
  if (headers.length > 0) lines.push(headers.map(escapeCsvField).join(','));
  for (const r of rows) lines.push(r.map(escapeCsvField).join(','));

  const name = rowTagName || tableBox.getAttribute('data-row-tag') || 'table';
  return { tableName: name, csvContent: `\uFEFF${lines.join('\r\n')}\r\n` };
}
