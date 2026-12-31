import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { resolveBatchInputFiles } from './batch-file-discovery';

export type BatchFormatMode = 'prettyPrint' | 'linearize' | 'stripWhitespace';

export interface BatchFormatFileResult {
  filePath: string;
  status: 'formatted' | 'unchanged' | 'skipped' | 'error';
  reason?: string;
}

export interface BatchFormatSummary {
  mode: BatchFormatMode;
  totalFiles: number;
  formattedCount: number;
  unchangedCount: number;
  skippedCount: number;
  errorCount: number;
  cancelled: boolean;
  results: BatchFormatFileResult[];
}

interface WellFormednessResponse {
  diagnostics?: Array<{ line: number; column: number; message: string; severity: string }>;
}

interface FormatRpcResponse {
  content?: string;
}

/** Resolves the configured Pretty-Print indentation string from workspace settings. */
export function resolveBatchIndentString(resourceUri?: vscode.Uri): string {
  const xveSetting = vscode.workspace
    .getConfiguration('xmlVisualEditor', resourceUri)
    .get<string>('indentation', 'editor');
  switch (xveSetting) {
    case '2':
      return '  ';
    case '4':
      return '    ';
    case 'tab':
      return '\t';
    default: {
      const editorCfg = vscode.workspace.getConfiguration('editor', resourceUri);
      const insertSpaces = editorCfg.get<boolean>('insertSpaces', true);
      const tabSize = editorCfg.get<number>('tabSize', 2);
      return insertSpaces ? ' '.repeat(Math.max(1, tabSize)) : '\t';
    }
  }
}

/**
 * Formats a batch of XML files (multi-selected files and/or nested directories)
 * via the C++ engine. Always verifies XML well-formedness first so broken files
 * are safely skipped rather than corrupted.
 */
export async function runBatchXmlFormat(
  engineClient: EngineClient,
  primaryUri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
  explicitMode?: BatchFormatMode,
): Promise<BatchFormatSummary | undefined> {
  if (!engineClient.isReady()) {
    void vscode.window.showWarningMessage('XML Visual Editor: Engine is not ready yet.');
    return undefined;
  }

  const discovered = await resolveBatchInputFiles(
    primaryUri,
    selectedUris,
    ['.xml'],
    'Select folder to batch-format XML files',
  );
  if (!discovered) return undefined;

  const { files, baseDir } = discovered;
  if (files.length === 0) {
    void vscode.window.showInformationMessage('XML Visual Editor: No .xml files found to format.');
    return {
      mode: explicitMode ?? 'prettyPrint',
      totalFiles: 0,
      formattedCount: 0,
      unchangedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      cancelled: false,
      results: [],
    };
  }

  let mode = explicitMode;
  if (!mode) {
    const items: Array<vscode.QuickPickItem & { mode: BatchFormatMode }> = [
      {
        label: 'Pretty-Print',
        description: 'Format with configured indentation across all selected XML files',
        mode: 'prettyPrint',
      },
      {
        label: 'Linearize (Single Line)',
        description: 'Collapse inter-element whitespace onto a single line',
        mode: 'linearize',
      },
      {
        label: 'Strip Whitespace',
        description: 'Remove trailing whitespace on every line',
        mode: 'stripWhitespace',
      },
    ];
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: `Choose formatting action for ${files.length} XML file(s)`,
    });
    if (!picked) return undefined;
    mode = picked.mode;
  }

  const batchDocId = 'xve-batch-format://scratch.xml';
  const results: BatchFormatFileResult[] = [];
  let formattedCount = 0;
  let unchangedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  let cancelled = false;

  const openDocsByPath = new Map<string, vscode.TextDocument>();
  for (const doc of vscode.workspace.textDocuments) {
    if (doc.uri.scheme === 'file') {
      openDocsByPath.set(path.resolve(doc.uri.fsPath).toLowerCase(), doc);
    }
  }

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Batch Formatting ${files.length} XML file${files.length === 1 ? '' : 's'}`,
      cancellable: true,
    },
    async (progress, token) => {
      const inc = 100 / files.length;
      for (let i = 0; i < files.length; i++) {
        if (token.isCancellationRequested) {
          cancelled = true;
          break;
        }
        const uri = files[i];
        progress.report({
          increment: inc,
          message: `(${i + 1}/${files.length}) ${path.basename(uri.fsPath)}`,
        });

        try {
          const openDoc = openDocsByPath.get(path.resolve(uri.fsPath).toLowerCase());
          const originalText = openDoc
            ? openDoc.getText()
            : await fs.promises.readFile(uri.fsPath, 'utf-8');

          if (originalText.trim().length === 0) {
            skippedCount++;
            results.push({ filePath: uri.fsPath, status: 'skipped', reason: 'Empty file' });
            continue;
          }

          const wfRes = (await engineClient.sendRequest(
            'validation.validateWellFormedness',
            { content: originalText },
            15000,
          )) as WellFormednessResponse | null;
          const wfErrors = (wfRes?.diagnostics ?? []).filter((d) => d.severity === 'error');
          if (wfErrors.length > 0) {
            skippedCount++;
            results.push({
              filePath: uri.fsPath,
              status: 'skipped',
              reason: `Not well-formed (line ${wfErrors[0].line}): ${wfErrors[0].message}`,
            });
            continue;
          }

          let formatted: string | undefined;
          if (mode === 'stripWhitespace') {
            formatted = originalText
              .split('\n')
              .map((line) => line.replace(/[ \t]+$/, ''))
              .join('\n');
          } else {
            await engineClient.sendRequest(
              'document.update',
              { doc_id: batchDocId, content: originalText },
              15000,
            );
            const rpcMethod =
              mode === 'linearize' ? 'document.linearize' : 'document.prettyPrint';
            const rpcParams =
              mode === 'prettyPrint'
                ? { doc_id: batchDocId, indent: resolveBatchIndentString(uri) }
                : { doc_id: batchDocId };

            const fmtRes = (await engineClient.sendRequest(
              rpcMethod,
              rpcParams,
              30000,
            )) as FormatRpcResponse | null;
            formatted = fmtRes?.content;
          }
          if (typeof formatted !== 'string') {
            errorCount++;
            results.push({ filePath: uri.fsPath, status: 'error', reason: 'No formatted output returned' });
            continue;
          }

          if (formatted === originalText) {
            unchangedCount++;
            results.push({ filePath: uri.fsPath, status: 'unchanged' });
            continue;
          }

          if (openDoc) {
            const edit = new vscode.WorkspaceEdit();
            edit.replace(
              openDoc.uri,
              new vscode.Range(openDoc.positionAt(0), openDoc.positionAt(originalText.length)),
              formatted,
            );
            await vscode.workspace.applyEdit(edit);
          } else {
            await fs.promises.writeFile(uri.fsPath, formatted, 'utf-8');
          }
          formattedCount++;
          results.push({ filePath: uri.fsPath, status: 'formatted' });
        } catch (err) {
          errorCount++;
          results.push({
            filePath: uri.fsPath,
            status: 'error',
            reason: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
  );

  const summary: BatchFormatSummary = {
    mode,
    totalFiles: results.length,
    formattedCount,
    unchangedCount,
    skippedCount,
    errorCount,
    cancelled,
    results,
  };

  const prefix = cancelled ? 'Batch Format (cancelled)' : 'Batch Format';
  const detailsParts = [
    `${formattedCount} formatted`,
    `${unchangedCount} unchanged`,
    ...(skippedCount > 0 ? [`${skippedCount} skipped`] : []),
    ...(errorCount > 0 ? [`${errorCount} error${errorCount === 1 ? '' : 's'}`] : []),
  ];
  const msg = `${prefix}: ${detailsParts.join(', ')}.`;
  const hasIssues = skippedCount > 0 || errorCount > 0;
  const choice = hasIssues
    ? await vscode.window.showWarningMessage(msg, 'Show Details')
    : await vscode.window.showInformationMessage(msg, 'Show Details');

  if (choice === 'Show Details') {
    const channel = vscode.window.createOutputChannel('XVE Batch Format');
    channel.clear();
    channel.appendLine(`=== XML Visual Editor Batch Format (${mode}) ===`);
    channel.appendLine(`Base folder: ${baseDir}`);
    channel.appendLine(`Summary: ${detailsParts.join(', ')}\n`);
    for (const r of results) {
      const rel = path.relative(baseDir, r.filePath) || path.basename(r.filePath);
      const suffix = r.reason ? ` — ${r.reason}` : '';
      channel.appendLine(`[${r.status.toUpperCase()}] ${rel}${suffix}`);
    }
    channel.show(true);
  }

  return summary;
}
