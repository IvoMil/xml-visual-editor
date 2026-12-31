/**
 * Pure GitHub-Flavored Markdown table serializer for Grid Editor tables.
 */

const NUMERIC_CELL_RE = /^[-+]?\d+(?:\.\d+)?$/;

function escapeMdCell(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>')
    .trim();
}

function isNumericColumn(rows: readonly (readonly string[])[], colIdx: number): boolean {
  let hasNonEmpty = false;
  for (const row of rows) {
    const v = (row[colIdx] ?? '').trim();
    if (!v) continue;
    hasNonEmpty = true;
    if (!NUMERIC_CELL_RE.test(v)) return false;
  }
  return hasNonEmpty;
}

export function buildGridTableMarkdown(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  if (headers.length === 0) return '';
  const headLine = `| ${headers.map(escapeMdCell).join(' | ')} |`;
  const sepCells = headers.map((_, idx) => (isNumericColumn(rows, idx) ? '---:' : '---'));
  const sepLine = `| ${sepCells.join(' | ')} |`;
  const bodyLines = rows.map(
    (row) => `| ${headers.map((_, idx) => escapeMdCell(row[idx] ?? '')).join(' | ')} |`,
  );
  return [headLine, sepLine, ...bodyLines].join('\n');
}
