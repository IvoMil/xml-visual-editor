import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { getXmlTokenAtOffset } from './xml-tag-match';

interface NodeDetailsRpc {
  name: string;
  type_name?: string;
  documentation?: string;
  min_occurs?: number;
  max_occurs?: number | 'unbounded';
  enum_values?: string[];
  restrictions?: {
    min_inclusive?: string;
    max_inclusive?: string;
    min_exclusive?: string;
    max_exclusive?: string;
    min_length?: number;
    max_length?: number;
    pattern?: string;
  };
  source_file?: string;
  source_line?: number;
}

interface AttributesPanelRpc {
  attributes?: Array<{
    name: string;
    type_name?: string;
    use?: string;
    default_value?: string;
    fixed_value?: string;
    enum_values?: string[];
    documentation?: string;
    source_file?: string;
    source_line?: number;
  }>;
}

/**
 * Provides schema-driven Hover Documentation for XML elements and attributes
 * in Text View (toggleable via `xmlVisualEditor.editor.enableHoverDocs`).
 */
export class XmlHoverProvider implements vscode.HoverProvider {
  constructor(
    private readonly engineClient: EngineClient,
    private readonly schemaService: SchemaService,
  ) {}

  async provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): Promise<vscode.Hover | null> {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('editor.enableHoverDocs', true)) return null;
    if (!this.engineClient.isReady()) return null;
    if (document.uri.fsPath.toLowerCase().endsWith('.xsd')) return null;

    const schemaId = this.schemaService.getSchemaIdForDocument(document.uri.toString());
    if (!schemaId) return null;

    const text = document.getText();
    const offset = document.offsetAt(position);
    const token = getXmlTokenAtOffset(text, offset);
    if (!token) return null;

    const range = new vscode.Range(
      document.positionAt(token.rangeStart),
      document.positionAt(token.rangeEnd),
    );

    try {
      if (token.kind === 'attribute' && token.attributeName) {
        return await this.buildAttributeHover(
          schemaId,
          document.uri.toString(),
          token.elementLocalName,
          token.elementPath,
          token.attributeName,
          range,
        );
      }
      return await this.buildElementHover(
        schemaId,
        document.uri.toString(),
        token.elementLocalName,
        token.elementPath,
        range,
      );
    } catch {
      return null;
    }
  }

  private async buildElementHover(
    schemaId: string,
    docId: string,
    elementName: string,
    elementPath: string[],
    range: vscode.Range,
  ): Promise<vscode.Hover | null> {
    const details = (await this.engineClient.sendRequest(
      'helper.getNodeDetails',
      { schema_id: schemaId, element_name: elementName, element_path: elementPath, doc_id: docId },
      3000,
    )) as NodeDetailsRpc | null;
    if (!details) return null;

    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    const min = details.min_occurs ?? 1;
    const max = details.max_occurs === 'unbounded' ? '∞' : String(details.max_occurs ?? 1);
    const reqLabel = min > 0 ? 'required' : 'optional';
    const typePart = details.type_name ? ` — \`${details.type_name}\`` : '';
    md.appendMarkdown(`**\`<${details.name}>\`**${typePart} *(${min}..${max}, ${reqLabel})*\n\n`);

    if (details.documentation) {
      md.appendMarkdown(`${details.documentation.trim()}\n\n`);
    }
    if (details.enum_values && details.enum_values.length > 0) {
      const shown = details.enum_values.slice(0, 10).map((v) => `\`${v}\``).join(', ');
      const extra =
        details.enum_values.length > 10 ? ` *(+${details.enum_values.length - 10} more)*` : '';
      md.appendMarkdown(`**Allowed values:** ${shown}${extra}\n\n`);
    }
    const facets = formatRestrictions(details.restrictions);
    if (facets) {
      md.appendMarkdown(`**Facets:** ${facets}\n\n`);
    }
    const links = [buildOpenSchemaViewerLink(docId, elementPath)];
    if (details.source_file) {
      const line = Math.max(1, details.source_line ?? 1);
      const uri = vscode.Uri.file(details.source_file).with({ fragment: `L${line}` });
      links.push(`[${path.basename(details.source_file)}:${line}](${uri.toString()})`);
    }
    md.appendMarkdown(links.join(' · '));
    return new vscode.Hover(md, range);
  }

  private async buildAttributeHover(
    schemaId: string,
    docId: string,
    elementName: string,
    elementPath: string[],
    attrName: string,
    range: vscode.Range,
  ): Promise<vscode.Hover | null> {
    const resp = (await this.engineClient.sendRequest(
      'helper.getAttributesPanelData',
      { schema_id: schemaId, element_name: elementName, element_path: elementPath, doc_id: docId },
      3000,
    )) as AttributesPanelRpc | null;
    const attr = resp?.attributes?.find((a) => a.name === attrName);
    if (!attr) return null;

    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    const typePart = attr.type_name ? ` — \`${attr.type_name}\`` : '';
    const usePart = attr.use ? ` *(${attr.use})*` : '';
    md.appendMarkdown(`**\`@${attr.name}\`**${typePart}${usePart}\n\n`);
    if (attr.documentation) {
      md.appendMarkdown(`${attr.documentation.trim()}\n\n`);
    }
    if (attr.fixed_value) {
      md.appendMarkdown(`**Fixed value:** \`${attr.fixed_value}\`\n\n`);
    } else if (attr.default_value) {
      md.appendMarkdown(`**Default:** \`${attr.default_value}\`\n\n`);
    }
    if (attr.enum_values && attr.enum_values.length > 0) {
      const shown = attr.enum_values.slice(0, 10).map((v) => `\`${v}\``).join(', ');
      const extra =
        attr.enum_values.length > 10 ? ` *(+${attr.enum_values.length - 10} more)*` : '';
      md.appendMarkdown(`**Allowed values:** ${shown}${extra}\n\n`);
    }
    const links = [buildOpenSchemaViewerLink(docId, elementPath)];
    if (attr.source_file) {
      const line = Math.max(1, attr.source_line ?? 1);
      const uri = vscode.Uri.file(attr.source_file).with({ fragment: `L${line}` });
      links.push(`[${path.basename(attr.source_file)}:${line}](${uri.toString()})`);
    }
    md.appendMarkdown(links.join(' · '));
    return new vscode.Hover(md, range);
  }
}

function buildOpenSchemaViewerLink(docId: string, elementPath: string[]): string {
  const args = encodeURIComponent(JSON.stringify([{ uri: docId, elementPath }]));
  return `[Open in XSD Diagram](command:xmlVisualEditor.openSchemaViewer?${args})`;
}

function formatRestrictions(r?: NodeDetailsRpc['restrictions']): string {
  if (!r) return '';
  const parts: string[] = [];
  if (r.min_length !== undefined) parts.push(`minLength=${r.min_length}`);
  if (r.max_length !== undefined) parts.push(`maxLength=${r.max_length}`);
  if (r.min_inclusive !== undefined) parts.push(`min=${r.min_inclusive}`);
  if (r.max_inclusive !== undefined) parts.push(`max=${r.max_inclusive}`);
  if (r.min_exclusive !== undefined) parts.push(`>${r.min_exclusive}`);
  if (r.max_exclusive !== undefined) parts.push(`<${r.max_exclusive}`);
  if (r.pattern !== undefined) parts.push(`pattern=\`${r.pattern}\``);
  return parts.join(', ');
}
