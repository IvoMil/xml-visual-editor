import * as path from 'path';
import * as vscode from 'vscode';
import type { EngineClient } from '../engine/engine-client';
import type { XmlStatusBarController } from '../services/xml-status-bar';
import { copyDiagnosticsInfoCommand } from '../services/diagnostics-report-service';

export interface SchemaQuickActionItem extends vscode.QuickPickItem {
  actionId:
    | 'diagram'
    | 'list'
    | 'grid'
    | 'text'
    | 'htmlDocs'
    | 'sampleXml'
    | 'loadSchema';
}

/** Builds the Status Bar Schema Quick-Menu items for an active schema. */
export function buildSchemaQuickMenuItems(hasSchemaFile: boolean): SchemaQuickActionItem[] {
  const items: SchemaQuickActionItem[] = [
    {
      label: '$(type-hierarchy) Open in XSD Diagram View',
      description: 'Interactive XMLSpy-style visual structure diagram',
      actionId: 'diagram',
    },
    {
      label: '$(list-flat) Open in XSD List View',
      description: 'Filterable table of global elements, types, and groups',
      actionId: 'list',
    },
    {
      label: '$(table) Open in Read-Only XSD Grid View',
      description: 'Structured hierarchical table inspection of the XSD',
      actionId: 'grid',
    },
    {
      label: '$(code) Open XSD Source (Text View)',
      description: 'View the raw XSD schema file in VS Code editor',
      actionId: 'text',
    },
    {
      label: '$(book) Export XSD Documentation (HTML)...',
      description: 'Generate standalone offline HTML schema documentation',
      actionId: 'htmlDocs',
    },
    {
      label: '$(file-code) Generate Sample XML File...',
      description: 'Create a valid sample XML document from this schema',
      actionId: 'sampleXml',
    },
    {
      label: '$(folder-opened) Reload / Load Different Schema...',
      description: 'Choose another local .xsd file for the active XML document',
      actionId: 'loadSchema',
    },
  ];
  return hasSchemaFile ? items : items.filter((i) => i.actionId === 'diagram' || i.actionId === 'loadSchema');
}

export interface QolCommandDeps {
  context: vscode.ExtensionContext;
  engineClient: EngineClient;
  statusBar: XmlStatusBarController;
}

/**
 * Registers Status Bar Schema Quick-Menu and Copy Diagnostics Info commands.
 */
export function registerQolCommands(deps: QolCommandDeps): void {
  const { context, engineClient, statusBar } = deps;

  context.subscriptions.push(
    vscode.commands.registerCommand('xmlVisualEditor.openSchemaQuickMenu', async () => {
      const snap = statusBar.getSnapshot();
      if (!snap.schemaName) {
        await vscode.commands.executeCommand('xmlVisualEditor.loadSchema');
        return;
      }

      const schemaUri = snap.schemaPath ? vscode.Uri.file(snap.schemaPath) : undefined;
      const items = buildSchemaQuickMenuItems(Boolean(schemaUri));
      const picked = await vscode.window.showQuickPick(items, {
        title: `XSD Schema: ${path.basename(snap.schemaPath || snap.schemaName)}`,
        placeHolder: snap.schemaPath || snap.schemaName,
      });
      if (!picked) return;

      switch (picked.actionId) {
        case 'diagram':
          await vscode.commands.executeCommand(
            snap.isXsd ? 'xmlVisualEditor.openXsdDiagramView' : 'xmlVisualEditor.openSchemaViewer',
            schemaUri,
          );
          break;
        case 'list':
          if (schemaUri) {
            await vscode.commands.executeCommand('xmlVisualEditor.openXsdListView', schemaUri);
          }
          break;
        case 'grid':
          if (schemaUri) {
            await vscode.commands.executeCommand('xmlVisualEditor.openXsdGridView', schemaUri);
          }
          break;
        case 'text':
          if (schemaUri) {
            await vscode.commands.executeCommand('xmlVisualEditor.openTextView', schemaUri);
          }
          break;
        case 'htmlDocs':
          await vscode.commands.executeCommand('xmlVisualEditor.exportXsdHtmlDocs', schemaUri);
          break;
        case 'sampleXml':
          await vscode.commands.executeCommand('xmlVisualEditor.generateSampleXml', schemaUri);
          break;
        case 'loadSchema':
          await vscode.commands.executeCommand('xmlVisualEditor.loadSchema');
          break;
      }
    }),
    vscode.commands.registerCommand('xmlVisualEditor.copyDiagnosticsInfo', () =>
      copyDiagnosticsInfoCommand(context, engineClient, statusBar),
    ),
  );
}
