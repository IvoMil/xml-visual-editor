import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import {
  ConversionOptions,
  convertDataToXml,
  convertXmlToJson,
  convertXmlToYaml,
  SchemaConversionHints,
} from '../services/xml-data-converter';

function readIndentString(uri?: vscode.Uri): string {
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', uri);
  const setting = cfg.get<string>('indentation', 'editor');
  if (setting === '2') return '  ';
  if (setting === '4') return '    ';
  if (setting === 'tab') return '\t';
  const ed = vscode.window.activeTextEditor;
  const insertSpaces = ed?.options.insertSpaces ?? true;
  const tabSize = typeof ed?.options.tabSize === 'number' ? ed.options.tabSize : 2;
  return insertSpaces ? ' '.repeat(tabSize) : '\t';
}

function readConversionOptions(uri?: vscode.Uri): ConversionOptions {
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', uri);
  return {
    attributePrefix: cfg.get<string>('conversion.attributePrefix', '@'),
    textKey: cfg.get<string>('conversion.textKey', '#text'),
    typedPrimitives: cfg.get<boolean>('conversion.typedPrimitives', true),
    indent: readIndentString(uri),
  };
}

async function fetchSchemaHints(
  engineClient: EngineClient,
  schemaService: SchemaService,
  doc: vscode.TextDocument,
): Promise<SchemaConversionHints | undefined> {
  const schemaId = schemaService.getSchemaIdForDocument(doc.uri.toString());
  if (!schemaId || !engineClient.isReady()) return undefined;
  try {
    const raw = (await engineClient.sendRequest(
      'schema.getConversionHints',
      { schema_id: schemaId },
      5000,
    )) as {
      repeatable_elements?: Array<{ parent: string; child: string }>;
      element_types?: Record<string, string>;
      attribute_types?: Record<string, string>;
    };
    return {
      repeatableElements: raw.repeatable_elements ?? [],
      elementTypes: raw.element_types ?? {},
      attributeTypes: raw.attribute_types ?? {},
    };
  } catch {
    return undefined;
  }
}

async function openUntitled(content: string, language: string): Promise<void> {
  const doc = await vscode.workspace.openTextDocument({ content, language });
  await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
}

export function registerConversionCommands(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  schemaService: SchemaService,
): void {
  const runXmlTo = async (format: 'json' | 'yaml', argUri?: vscode.Uri): Promise<void> => {
    const doc =
      argUri && argUri.scheme === 'file'
        ? await vscode.workspace.openTextDocument(argUri)
        : vscode.window.activeTextEditor?.document.languageId === 'xml'
          ? vscode.window.activeTextEditor.document
          : undefined;
    if (!doc) {
      void vscode.window.showWarningMessage(`Open an XML file to convert to ${format.toUpperCase()}.`);
      return;
    }
    const opts = readConversionOptions(doc.uri);
    const hints = await fetchSchemaHints(engineClient, schemaService, doc);
    const res =
      format === 'json'
        ? convertXmlToJson(doc.getText(), opts, hints)
        : convertXmlToYaml(doc.getText(), opts, hints);
    if (!res.ok) {
      void vscode.window.showErrorMessage(`XML to ${format.toUpperCase()} failed: ${res.error}`);
      return;
    }
    await openUntitled(res.output, format);
    void vscode.window.setStatusBarMessage(
      hints
        ? `Converted XML → ${format.toUpperCase()} (schema-aware)`
        : `Converted XML → ${format.toUpperCase()}`,
      3000,
    );
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('xmlVisualEditor.convertXmlToJson', (uri?: vscode.Uri) =>
      runXmlTo('json', uri),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.convertXmlToYaml', (uri?: vscode.Uri) =>
      runXmlTo('yaml', uri),
    ),
    vscode.commands.registerCommand('xmlVisualEditor.convertDataToXml', async (uri?: vscode.Uri) => {
      const doc =
        uri && uri.scheme === 'file'
          ? await vscode.workspace.openTextDocument(uri)
          : vscode.window.activeTextEditor?.document;
      if (!doc) {
        void vscode.window.showWarningMessage('Open a JSON or YAML file to convert to XML.');
        return;
      }
      const isYaml =
        doc.languageId === 'yaml' || /\.(ya?ml)$/i.test(doc.uri.fsPath || doc.uri.path);
      const opts = readConversionOptions(doc.uri);
      const res = convertDataToXml(doc.getText(), isYaml ? 'yaml' : 'json', opts);
      if (!res.ok) {
        void vscode.window.showErrorMessage(`Convert to XML failed: ${res.error}`);
        return;
      }
      await openUntitled(res.output, 'xml');
      void vscode.window.setStatusBarMessage(
        `Converted ${isYaml ? 'YAML' : 'JSON'} → XML`,
        3000,
      );
    }),
  );
}
