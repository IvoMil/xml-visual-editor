import * as path from 'path';
import * as vscode from 'vscode';
import { Diagnostic as EngineDiagnostic } from '../engine/types';
import { evaluateSchematron } from './schematron-evaluator';
import { loadSchematronFileCached, resolveSchematronRefs } from './schematron-resolver';

export interface SchematronValidationRun {
  diagnostics: EngineDiagnostic[];
  schemaNames: string[];
}

/**
 * Coordinates ISO Schematron (`.sch`) discovery, caching, auto-validation hooks
 * for `ValidationService`, and the explicit `XVE: Validate Against Schematron (.sch)...` command.
 */
export class SchematronService {
  validateDocumentAuto(document: vscode.TextDocument): SchematronValidationRun {
    const config = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!config.get<boolean>('schematron.enabled', true)) {
      return { diagnostics: [], schemaNames: [] };
    }
    const mappings = config.get<Record<string, string | string[]>>('schematron.mappings', {});
    const defaultPhase = config.get<string>('schematron.defaultPhase', '') || undefined;
    const workspaceRoot = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
    const xmlContent = document.getText();
    const refs = resolveSchematronRefs({
      xmlContent,
      documentFsPath: document.uri.fsPath,
      mappings,
      workspaceRoot,
    });
    if (refs.length === 0) return { diagnostics: [], schemaNames: [] };

    const diagnostics: EngineDiagnostic[] = [];
    const schemaNames: string[] = [];

    for (const ref of refs) {
      const loaded = loadSchematronFileCached(ref.filePath);
      if (!loaded.ok) {
        diagnostics.push({
          line: 1,
          column: 1,
          severity: 'warning',
          message: `[Schematron] ${loaded.error}`,
          element_path: '/',
        });
        continue;
      }
      schemaNames.push(path.basename(ref.filePath));
      const found = evaluateSchematron(xmlContent, loaded.schema, ref.phase || defaultPhase);
      for (const d of found) {
        diagnostics.push({
          line: d.line,
          column: d.column,
          severity: d.severity,
          message: d.message,
          element_path: d.element_path,
        });
      }
    }
    return { diagnostics, schemaNames };
  }

  validateDocumentWithFile(
    document: vscode.TextDocument,
    schFilePath: string,
    phase?: string,
  ): SchematronValidationRun {
    const loaded = loadSchematronFileCached(schFilePath);
    if (!loaded.ok) {
      return {
        diagnostics: [
          {
            line: 1,
            column: 1,
            severity: 'error',
            message: `[Schematron] ${loaded.error}`,
            element_path: '/',
          },
        ],
        schemaNames: [],
      };
    }
    const found = evaluateSchematron(document.getText(), loaded.schema, phase);
    return {
      diagnostics: found.map((d) => ({
        line: d.line,
        column: d.column,
        severity: d.severity,
        message: d.message,
        element_path: d.element_path,
      })),
      schemaNames: [path.basename(schFilePath)],
    };
  }

  async runValidateWithPicker(
    argUri: vscode.Uri | undefined,
    applyDiagnostics: (doc: vscode.TextDocument, extra: EngineDiagnostic[]) => void,
  ): Promise<void> {
    let xmlDoc: vscode.TextDocument | undefined;
    let schPath: string | undefined;

    if (argUri?.fsPath && /\.sch$/i.test(argUri.fsPath)) {
      schPath = argUri.fsPath;
    } else if (argUri?.fsPath && /\.xml$/i.test(argUri.fsPath)) {
      xmlDoc = await vscode.workspace.openTextDocument(argUri);
    }

    if (!xmlDoc) {
      const ed = vscode.window.activeTextEditor;
      if (ed && ed.document.languageId === 'xml') xmlDoc = ed.document;
    }
    if (!xmlDoc) {
      void vscode.window.showWarningMessage('Open an XML document to validate against Schematron.');
      return;
    }

    if (!schPath) {
      const defaultDir = path.dirname(xmlDoc.uri.fsPath);
      const schFilters: Record<string, string[]> = {};
      schFilters['Schematron Rules'] = ['sch', 'xml'];
      const picked = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        defaultUri: vscode.Uri.file(defaultDir),
        filters: schFilters,
        openLabel: 'Validate with Schematron',
      });
      if (!picked?.[0]) return;
      schPath = picked[0].fsPath;
    }

    const run = this.validateDocumentWithFile(xmlDoc, schPath);
    applyDiagnostics(xmlDoc, run.diagnostics);
    if (run.diagnostics.length === 0) {
      void vscode.window.showInformationMessage(
        `Schematron (${path.basename(schPath)}): Passed with 0 issues.`,
      );
    } else {
      void vscode.window.showWarningMessage(
        `Schematron (${path.basename(schPath)}): ${run.diagnostics.length} issue(s) found.`,
      );
      await vscode.commands.executeCommand('workbench.actions.view.problems');
    }
  }
}
