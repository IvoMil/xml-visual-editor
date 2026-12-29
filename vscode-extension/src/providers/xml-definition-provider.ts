import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { getXmlTokenAtOffset } from './xml-tag-match';

interface SourceLocResp {
  source_file?: string;
  source_line?: number;
}

interface AttrsLocResp {
  attributes?: Array<{
    name: string;
    source_file?: string;
    source_line?: number;
  }>;
}

/**
 * Resolves `F12` / `Ctrl+Click` Go-to-Definition on XML elements and attributes
 * to their exact XSD declaration file and line (including recursive `xs:include` /
 * `xs:import` files). Toggleable via `xmlVisualEditor.editor.enableGoToDefinition`.
 */
export class XmlDefinitionProvider implements vscode.DefinitionProvider {
  constructor(
    private readonly engineClient: EngineClient,
    private readonly schemaService: SchemaService,
  ) {}

  async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): Promise<vscode.Location | null> {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('editor.enableGoToDefinition', true)) return null;
    if (!this.engineClient.isReady()) return null;
    if (document.uri.fsPath.toLowerCase().endsWith('.xsd')) return null;

    const docUri = document.uri.toString();
    const schemaId = this.schemaService.getSchemaIdForDocument(docUri);
    if (!schemaId) return null;

    const token = getXmlTokenAtOffset(document.getText(), document.offsetAt(position));
    if (!token) return null;

    try {
      let sourceFile = '';
      let sourceLine = 0;

      if (token.kind === 'attribute' && token.attributeName) {
        const resp = (await this.engineClient.sendRequest(
          'helper.getAttributesPanelData',
          {
            schema_id: schemaId,
            element_name: token.elementLocalName,
            element_path: token.elementPath,
            doc_id: docUri,
          },
          3000,
        )) as AttrsLocResp | null;
        const attr = resp?.attributes?.find((a) => a.name === token.attributeName);
        if (attr?.source_file) {
          sourceFile = attr.source_file;
          sourceLine = attr.source_line ?? 1;
        }
      }

      if (!sourceFile) {
        const details = (await this.engineClient.sendRequest(
          'helper.getNodeDetails',
          {
            schema_id: schemaId,
            element_name: token.elementLocalName,
            element_path: token.elementPath,
            doc_id: docUri,
          },
          3000,
        )) as SourceLocResp | null;
        if (details?.source_file) {
          sourceFile = details.source_file;
          sourceLine = details.source_line ?? 1;
        }
      }

      if (!sourceFile) {
        const fallback = this.schemaService.getSchemaFilePathForDocument(docUri);
        if (!fallback) return null;
        sourceFile = fallback;
        sourceLine = 1;
      }

      const line0 = Math.max(0, sourceLine - 1);
      return new vscode.Location(vscode.Uri.file(sourceFile), new vscode.Position(line0, 0));
    } catch {
      return null;
    }
  }
}
