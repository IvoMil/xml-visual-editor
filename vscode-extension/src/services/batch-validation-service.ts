import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { SchemaService } from './schema-service';
import { ValidationService } from './validation-service';

export interface BatchFileValidationRow {
  filePath: string;
  relativePath: string;
  schema: string;
  status: 'valid' | 'invalid' | 'skipped' | 'error';
  errors: number;
  warnings: number;
  firstMessage: string;
}

export interface BatchValidationSummary {
  folderPath: string;
  totalFiles: number;
  validFiles: number;
  invalidFiles: number;
  skippedFiles: number;
  totalErrors: number;
  totalWarnings: number;
  cancelled: boolean;
  rows: BatchFileValidationRow[];
}

const EXCLUDE_GLOB = '{**/node_modules/**,**/.git/**,**/build/**,**/out/**,**/dist/**}';

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatBatchValidationCsv(rows: readonly BatchFileValidationRow[]): string {
  const header = 'File,Status,Errors,Warnings,Schema,First Issue';
  const lines = rows.map((r) =>
    [
      csvEscape(r.relativePath),
      r.status,
      String(r.errors),
      String(r.warnings),
      csvEscape(r.schema),
      csvEscape(r.firstMessage),
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

async function resolveTargetFolder(folderUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (folderUri && fs.existsSync(folderUri.fsPath)) {
    const stat = fs.statSync(folderUri.fsPath);
    return stat.isDirectory() ? folderUri : vscode.Uri.file(path.dirname(folderUri.fsPath));
  }
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      openLabel: 'Validate XML Files in Folder',
    });
    return picked?.[0];
  }
  if (folders.length === 1) return folders[0].uri;
  const pick = await vscode.window.showQuickPick(
    folders.map((f) => ({ label: f.name, description: f.uri.fsPath, uri: f.uri })),
    { placeHolder: 'Select workspace folder to validate all XML files' },
  );
  return pick?.uri;
}

/**
 * Validates every `*.xml` file inside a folder or workspace using cached XSD
 * resolution (including OASIS XML Catalogs & offline schema mappings), populates
 * the VS Code Problems panel, and offers one-click CSV summary export.
 */
export async function runBatchXmlValidation(
  schemaService: SchemaService,
  validationService: ValidationService,
  folderUri?: vscode.Uri,
): Promise<BatchValidationSummary | undefined> {
  const targetFolder = await resolveTargetFolder(folderUri);
  if (!targetFolder) return undefined;

  const pattern = new vscode.RelativePattern(targetFolder, '**/*.xml');
  const files = await vscode.workspace.findFiles(pattern, EXCLUDE_GLOB);
  if (files.length === 0) {
    void vscode.window.showInformationMessage(
      `XML Visual Editor: No .xml files found in ${path.basename(targetFolder.fsPath)}.`,
    );
    return {
      folderPath: targetFolder.fsPath,
      totalFiles: 0,
      validFiles: 0,
      invalidFiles: 0,
      skippedFiles: 0,
      totalErrors: 0,
      totalWarnings: 0,
      cancelled: false,
      rows: [],
    };
  }

  files.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  const rows: BatchFileValidationRow[] = [];
  let validFiles = 0;
  let invalidFiles = 0;
  let skippedFiles = 0;
  let totalErrors = 0;
  let totalWarnings = 0;
  let cancelled = false;

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Validating ${files.length} XML file${files.length === 1 ? '' : 's'}`,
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
        const rel = path.relative(targetFolder.fsPath, uri.fsPath);
        progress.report({
          increment: inc,
          message: `(${i + 1}/${files.length}) ${path.basename(uri.fsPath)}`,
        });

        try {
          const doc = await vscode.workspace.openTextDocument(uri);
          if (doc.languageId !== 'xml') continue;
          if (doc.getText().trim().length === 0) {
            validationService.clearDiagnostics(uri);
            skippedFiles++;
            rows.push({
              filePath: uri.fsPath,
              relativePath: rel,
              schema: '(empty file)',
              status: 'skipped',
              errors: 0,
              warnings: 0,
              firstMessage: 'Skipped empty XML file',
            });
            continue;
          }
          await schemaService.loadSchemaForDocument(doc);
          const schemaPath = schemaService.getSchemaFilePathForDocument(uri.toString());
          const xsdName = schemaPath ? path.basename(schemaPath) : '(well-formedness only)';
          await validationService.validateFull(doc);
          const schNames = validationService.getAppliedSchematronNames(doc);
          const schemaName =
            schNames.length > 0 ? `${xsdName} + ${schNames.join(', ')}` : xsdName;

          const diags = vscode.languages
            .getDiagnostics(uri)
            .filter((d) => d.source === 'XML Visual Editor');
          const errs = diags.filter((d) => d.severity === vscode.DiagnosticSeverity.Error).length;
          const warns = diags.filter((d) => d.severity === vscode.DiagnosticSeverity.Warning).length;
          totalErrors += errs;
          totalWarnings += warns;
          if (errs === 0 && warns === 0) {
            validFiles++;
            rows.push({
              filePath: uri.fsPath,
              relativePath: rel,
              schema: schemaName,
              status: 'valid',
              errors: 0,
              warnings: 0,
              firstMessage: '',
            });
          } else {
            invalidFiles++;
            rows.push({
              filePath: uri.fsPath,
              relativePath: rel,
              schema: schemaName,
              status: 'invalid',
              errors: errs,
              warnings: warns,
              firstMessage: diags[0]?.message ?? '',
            });
          }
        } catch (err) {
          invalidFiles++;
          totalErrors++;
          rows.push({
            filePath: uri.fsPath,
            relativePath: rel,
            schema: '',
            status: 'error',
            errors: 1,
            warnings: 0,
            firstMessage: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
  );

  const summary: BatchValidationSummary = {
    folderPath: targetFolder.fsPath,
    totalFiles: rows.length,
    validFiles,
    invalidFiles,
    skippedFiles,
    totalErrors,
    totalWarnings,
    cancelled,
    rows,
  };

  const prefix = cancelled ? 'Batch Validation (cancelled)' : 'Batch Validation';
  const checkedFiles = validFiles + invalidFiles;
  const skippedNote = skippedFiles > 0 ? `, ${skippedFiles} empty skipped` : '';
  const msg = `${prefix}: ${validFiles}/${checkedFiles} valid (${totalErrors} error${totalErrors === 1 ? '' : 's'}, ${totalWarnings} warning${totalWarnings === 1 ? '' : 's'}${skippedNote}).`;
  const actions = invalidFiles > 0 ? ['Show Problems', 'Export CSV Report…'] : ['Export CSV Report…'];
  const picked =
    invalidFiles > 0
      ? await vscode.window.showWarningMessage(msg, ...actions)
      : await vscode.window.showInformationMessage(msg, ...actions);

  if (picked === 'Show Problems') {
    await vscode.commands.executeCommand('workbench.actions.view.problems');
  } else if (picked === 'Export CSV Report…') {
    const defaultUri = vscode.Uri.file(
      path.join(targetFolder.fsPath, 'xml-validation-report.csv'),
    );
    const csvFilters: Record<string, string[]> = {};
    csvFilters['CSV Files'] = ['csv'];
    const saveUri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: csvFilters,
      saveLabel: 'Export Validation CSV',
    });
    if (saveUri) {
      await fs.promises.writeFile(saveUri.fsPath, formatBatchValidationCsv(rows), 'utf-8');
      void vscode.window.showInformationMessage(
        `Saved XML validation report to ${path.basename(saveUri.fsPath)}.`,
      );
    }
  }

  return summary;
}
