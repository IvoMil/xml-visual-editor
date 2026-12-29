import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Pure RFC 4180 CSV serializer with UTF-8 BOM so Microsoft Excel opens
 * non-ASCII characters cleanly without manual encoding import.
 */
export function buildGridTableCsv(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines: string[] = [];
  if (headers.length > 0) {
    lines.push(headers.map(escapeCsvCell).join(','));
  }
  for (const row of rows) {
    lines.push(row.map((c) => escapeCsvCell(c ?? '')).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Save an exported Grid View table CSV to disk with an "Open CSV" toast action. */
export async function saveGridTableCsv(
  documentUri: vscode.Uri,
  tableName: string,
  csvContent: string,
): Promise<void> {
  const safeBase = (tableName || 'table').replace(/[^\w.-]/g, '_');
  const defaultDir =
    documentUri.scheme === 'file' ? path.dirname(documentUri.fsPath) : undefined;
  const defaultUri = defaultDir
    ? vscode.Uri.file(path.join(defaultDir, `${safeBase}.csv`))
    : undefined;

  const csvFilters: Record<string, string[]> = {};
  csvFilters['CSV Files'] = ['csv'];
  const target = await vscode.window.showSaveDialog({
    defaultUri,
    filters: csvFilters,
    saveLabel: 'Export Table CSV',
    title: `Export "${tableName}" Table to CSV`,
  });
  if (!target) return;

  await fs.promises.writeFile(target.fsPath, csvContent, 'utf8');
  const openBtn = await vscode.window.showInformationMessage(
    `Exported table "${tableName}" to ${path.basename(target.fsPath)}.`,
    'Open CSV',
  );
  if (openBtn === 'Open CSV') {
    const doc = await vscode.workspace.openTextDocument(target);
    await vscode.window.showTextDocument(doc);
  }
}
