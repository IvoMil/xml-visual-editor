import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { ValidationService } from '../services/validation-service';
import { runBatchXmlFormat } from '../services/batch-format-service';
import { runBatchLookupReplaceCommand } from '../services/batch-lookup-replace-service';
import { exportBatchXsdHtmlDocumentation } from '../schema-viewer/batch-html-docs-command';
import {
  reorderSequenceChildrenCommand,
  runFixAllSafeXmlIssues,
} from '../providers/xml-fix-all-service';

export interface BatchAndFixCommandDeps {
  context: vscode.ExtensionContext;
  engineClient: EngineClient;
  schemaService: SchemaService;
  validationService: ValidationService;
}

/**
 * Registers batch XML formatting, batch XSD HTML documentation export,
 * XSD sequence auto-reorder, and Fix All Safe XML Issues commands.
 */
export function registerBatchAndFixCommands(deps: BatchAndFixCommandDeps): void {
  const { context, engineClient, schemaService, validationService } = deps;

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'xmlVisualEditor.batchFormatXml',
      (primaryUri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        runBatchXmlFormat(engineClient, primaryUri, selectedUris),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.batchLookupReplace',
      (primaryUri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        runBatchLookupReplaceCommand(engineClient, primaryUri, selectedUris),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.batchExportXsdHtmlDocs',
      (primaryUri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        exportBatchXsdHtmlDocumentation(
          context.extensionUri,
          engineClient,
          schemaService,
          primaryUri,
          selectedUris,
          context.globalState,
          context.globalStorageUri.fsPath,
        ),
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.reorderSequenceChildren',
      async (argDocUri?: vscode.Uri, elementPath?: string[]) => {
        const doc = argDocUri
          ? await vscode.workspace.openTextDocument(argDocUri)
          : vscode.window.activeTextEditor?.document;
        const result = await reorderSequenceChildrenCommand(
          engineClient,
          schemaService,
          validationService,
          doc,
          Array.isArray(elementPath) ? elementPath : [],
        );
        if (!argDocUri) {
          if (result.changed) {
            void vscode.window.showInformationMessage(
              `XVE: Reordered children in ${result.reorderedParents} sequence container${result.reorderedParents === 1 ? '' : 's'}.`,
            );
          } else {
            void vscode.window.showInformationMessage(
              'XVE: All XSD sequence children are already in schema order.',
            );
          }
        }
      },
    ),
    vscode.commands.registerCommand(
      'xmlVisualEditor.fixAllSafeIssues',
      async (argDocUri?: vscode.Uri) => {
        const doc = argDocUri
          ? await vscode.workspace.openTextDocument(argDocUri)
          : vscode.window.activeTextEditor?.document;
        await runFixAllSafeXmlIssues(engineClient, schemaService, validationService, doc);
      },
    ),
  );
}
