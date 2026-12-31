import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { resolveBatchInputFiles } from './batch-file-discovery';
import { parseLookupTableText } from '../shared-protocol/lookup-table-parser';
import type { GridLookupMappingItem } from '../shared-protocol/grid-protocol';

export interface BatchLookupSummary {
  totalFiles: number;
  updatedFiles: number;
  totalCellsReplaced: number;
  unchangedFiles: number;
  skippedMalformed: number;
}

export async function runBatchLookupReplaceOnFiles(
  engineClient: EngineClient,
  fileUris: readonly vscode.Uri[],
  mappings: readonly GridLookupMappingItem[],
  options: { caseSensitive: boolean; wholeCell: boolean; scopeTag?: string; scopeAttr?: string },
  log?: (line: string) => void,
  token?: vscode.CancellationToken,
): Promise<BatchLookupSummary> {
  const summary: BatchLookupSummary = {
    totalFiles: fileUris.length,
    updatedFiles: 0,
    totalCellsReplaced: 0,
    unchangedFiles: 0,
    skippedMalformed: 0,
  };

  for (const uri of fileUris) {
    if (token?.isCancellationRequested) break;
    const rawBytes = await vscode.workspace.fs.readFile(uri);
    const original = Buffer.from(rawBytes).toString('utf8');
    const docId = `batch-lookup:${uri.toString()}`;

    const upd = (await engineClient.sendRequest('document.update', {
      doc_id: docId,
      content: original,
    })) as { success?: boolean } | null;

    const wf = (await engineClient.sendRequest('validation.validateWellFormedness', {
      doc_id: docId,
    })) as { valid?: boolean } | null;
    if (!upd?.success || wf?.valid === false) {
      summary.skippedMalformed += 1;
      log?.(`[SKIP malformed] ${uri.fsPath}`);
      continue;
    }

    const res = (await engineClient.sendRequest('gridEdit.lookupReplace', {
      documentId: docId,
      targets: [],
      mappings,
      caseSensitive: options.caseSensitive,
      wholeCell: options.wholeCell,
      scopeTag: options.scopeTag ?? '',
      scopeAttr: options.scopeAttr ?? '',
      dryRun: false,
    })) as { success?: boolean; replacedCount?: number; content?: string; error?: string } | null;

    if (!res?.success || !res.content || !res.replacedCount || res.content === original) {
      summary.unchangedFiles += 1;
      continue;
    }

    const openDoc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    if (openDoc) {
      const fullRange = new vscode.Range(
        openDoc.positionAt(0),
        openDoc.positionAt(openDoc.getText().length),
      );
      const edit = new vscode.WorkspaceEdit();
      edit.replace(uri, fullRange, res.content);
      await vscode.workspace.applyEdit(edit);
    } else {
      await vscode.workspace.fs.writeFile(uri, Buffer.from(res.content, 'utf8'));
    }

    summary.updatedFiles += 1;
    summary.totalCellsReplaced += res.replacedCount;
    log?.(`[UPDATED ${res.replacedCount} cell(s)] ${uri.fsPath}`);
  }

  return summary;
}

export async function runBatchLookupReplaceCommand(
  engineClient: EngineClient,
  uri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
): Promise<void> {
  if (!engineClient.isReady()) {
    void vscode.window.showWarningMessage('XML Visual Editor engine is still starting.');
    return;
  }

  const resolved = await resolveBatchInputFiles(
    uri,
    selectedUris,
    ['.xml'],
    'Select Folder for Batch Lookup-Table Replace',
  );
  if (!resolved) return;
  const targets = resolved.files;
  if (targets.length === 0) {
    void vscode.window.showInformationMessage('No XML files found in the selected folder(s).');
    return;
  }

  const dialogFilters: Record<string, string[]> = {};
  dialogFilters['Lookup Tables (CSV/TSV/TXT)'] = ['csv', 'tsv', 'txt'];
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: 'Select 2-Column Lookup CSV/TSV',
    filters: dialogFilters,
  });
  if (!picked || picked.length === 0) return;

  const rawMap = Buffer.from(await vscode.workspace.fs.readFile(picked[0])).toString('utf8');
  const { mappings } = parseLookupTableText(rawMap);
  if (mappings.length === 0) {
    void vscode.window.showWarningMessage('No valid key/value pairs found in the selected lookup file.');
    return;
  }

  const scopeInput = await vscode.window.showInputBox({
    prompt: `Apply ${mappings.length} lookup pair(s) to ${targets.length} XML file(s). Optional scope (leave blank for all cells, or enter @attrName or tagName):`,
    placeHolder: 'e.g. @locationId or geoDatum (empty = all cells)',
  });
  if (scopeInput === undefined) return;
  const cleanScope = scopeInput.trim();
  const scopeAttr = cleanScope.startsWith('@') ? cleanScope.slice(1) : '';
  const scopeTag = !cleanScope.startsWith('@') ? cleanScope : '';

  const channel = vscode.window.createOutputChannel('XVE Batch Lookup Replace');
  channel.appendLine(
    `Batch Lookup Replace (${path.basename(picked[0].fsPath)}, ${mappings.length} pairs, ${targets.length} files)`,
  );

  const summary = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'XVE: Batch Lookup-Table Replace',
      cancellable: true,
    },
    async (progress, token) => {
      progress.report({ message: `Processing ${targets.length} XML file(s)…` });
      return runBatchLookupReplaceOnFiles(
        engineClient,
        targets,
        mappings,
        { caseSensitive: false, wholeCell: true, scopeTag, scopeAttr },
        (line) => channel.appendLine(line),
        token,
      );
    },
  );

  const msg = `Lookup Replace updated ${summary.totalCellsReplaced} cell(s) across ${summary.updatedFiles} file(s) (${summary.unchangedFiles} unchanged, ${summary.skippedMalformed} skipped).`;
  const choice = await vscode.window.showInformationMessage(msg, 'Show Details');
  if (choice === 'Show Details') channel.show(true);
}
