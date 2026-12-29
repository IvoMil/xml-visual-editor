import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { openGenerateSampleXmlDialog } from './sample-xml-controller';

const RECENT_SCHEMAS_KEY = 'xmlVisualEditor.recentSchemas';
const MAX_RECENT_SCHEMAS = 8;

interface SchemaPickItem extends vscode.QuickPickItem {
  schemaPath?: string;
  isBrowse?: boolean;
}

export function getRecentSchemas(context: vscode.ExtensionContext): string[] {
  const saved = context.globalState.get<string[]>(RECENT_SCHEMAS_KEY, []);
  return saved.filter((p) => typeof p === 'string' && fs.existsSync(p));
}

export async function recordRecentSchema(
  context: vscode.ExtensionContext,
  schemaPath: string,
): Promise<void> {
  if (!schemaPath || !schemaPath.toLowerCase().endsWith('.xsd')) return;
  const normalized = path.normalize(schemaPath);
  const existing = context.globalState
    .get<string[]>(RECENT_SCHEMAS_KEY, [])
    .filter((p) => p.toLowerCase() !== normalized.toLowerCase());
  const updated = [normalized, ...existing].slice(0, MAX_RECENT_SCHEMAS);
  await context.globalState.update(RECENT_SCHEMAS_KEY, updated);
}

/**
 * Interactive "New XML File from XSD Schema..." wizard: lets the user pick a
 * recent schema, a workspace `.xsd`, or browse disk, then launches the XMLSpy-style
 * Generate Sample XML File dialog directly.
 */
export async function openNewXmlFromSchemaWizard(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  schemaService: SchemaService,
): Promise<void> {
  const recent = getRecentSchemas(context);
  const recentLower = new Set(recent.map((p) => p.toLowerCase()));

  const wsUris = await vscode.workspace.findFiles('**/*.xsd', '**/node_modules/**', 100);
  const wsPaths = wsUris
    .map((u) => u.fsPath)
    .filter((p) => !recentLower.has(p.toLowerCase()))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)));

  const items: SchemaPickItem[] = [];
  if (recent.length > 0) {
    items.push({ label: 'Recent Schemas', kind: vscode.QuickPickItemKind.Separator });
    for (const p of recent) {
      items.push({
        label: `$(history) ${path.basename(p)}`,
        description: path.dirname(p),
        schemaPath: p,
      });
    }
  }
  if (wsPaths.length > 0) {
    items.push({ label: 'Workspace Schemas', kind: vscode.QuickPickItemKind.Separator });
    for (const p of wsPaths) {
      items.push({
        label: `$(file-code) ${path.basename(p)}`,
        description: vscode.workspace.asRelativePath(p),
        schemaPath: p,
      });
    }
  }
  items.push({ label: 'Other', kind: vscode.QuickPickItemKind.Separator });
  items.push({
    label: '$(folder-opened) Browse for XSD Schema...',
    description: 'Select an .xsd file from disk',
    isBrowse: true,
  });

  const picked = await vscode.window.showQuickPick(items, {
    title: 'New XML File from XSD Schema',
    placeHolder: 'Select an XSD schema to generate a new XML document from...',
    matchOnDescription: true,
  });
  if (!picked) return;

  let targetPath = picked.schemaPath;
  if (picked.isBrowse) {
    const selected = await vscode.window.showOpenDialog({
      canSelectMany: false,
      // eslint-disable-next-line @typescript-eslint/naming-convention
      filters: { 'XSD Schema': ['xsd'] },
      openLabel: 'Use Schema',
    });
    if (!selected || selected.length === 0) return;
    targetPath = selected[0].fsPath;
  }
  if (!targetPath) return;

  await recordRecentSchema(context, targetPath);
  await openGenerateSampleXmlDialog(
    context.extensionUri,
    engineClient,
    schemaService,
    vscode.Uri.file(targetPath),
  );
}
