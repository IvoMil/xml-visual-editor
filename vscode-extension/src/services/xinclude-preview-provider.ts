import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { Diagnostic as EngineDiagnostic } from '../engine/types';

export const XINCLUDE_PREVIEW_SCHEME = 'xve-xinclude';

export interface XIncludeRpcResponse {
  success: boolean;
  had_includes: boolean;
  resolved_xml: string;
  included_files: string[];
  diagnostics: EngineDiagnostic[];
}

/**
 * Virtual document provider for read-only resolved XInclude 1.0 previews.
 */
export class XIncludePreviewProvider implements vscode.TextDocumentContentProvider, vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  private readonly contentMap = new Map<string, string>();
  readonly onDidChange = this.emitter.event;

  setContent(uri: vscode.Uri, xml: string): void {
    this.contentMap.set(uri.toString(), xml);
    this.emitter.fire(uri);
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contentMap.get(uri.toString()) ?? '';
  }

  dispose(): void {
    this.emitter.dispose();
    this.contentMap.clear();
  }
}

/** Checks quickly whether XML text references the W3C XInclude 1.0 namespace. */
export function containsXInclude(xmlContent: string): boolean {
  return xmlContent.includes('http://www.w3.org/2001/XInclude');
}

/** Calls the C++ engine `document.resolveXInclude` RPC safely. */
export async function resolveXIncludeViaEngine(
  engineClient: EngineClient,
  content: string,
  documentFsPath?: string,
): Promise<XIncludeRpcResponse> {
  if (!engineClient.isReady() || !containsXInclude(content)) {
    return {
      success: true,
      had_includes: false,
      resolved_xml: content,
      included_files: [],
      diagnostics: [],
    };
  }
  return (await engineClient.sendRequest(
    'document.resolveXInclude',
    {
      content,
      base_path: documentFsPath || '',
    },
    15000,
  )) as XIncludeRpcResponse;
}

/**
 * Inserts a comment banner AFTER an optional leading `<?xml ...?>` declaration
 * so the XML declaration remains on line 1 (valid XML 1.0).
 */
export function insertBannerAfterXmlDecl(xml: string, banner: string): string {
  const m = /^(\uFEFF?<\?xml\b[\s\S]*?\?>)([ \t]*\r?\n)?/.exec(xml);
  if (m) {
    const rest = xml.slice(m[0].length);
    return `${m[1]}\n${banner}${rest}`;
  }
  return banner + xml;
}

/** Opens a read-only resolved XInclude preview tab beside the active XML editor. */
export async function previewResolvedXInclude(
  engineClient: EngineClient,
  provider: XIncludePreviewProvider,
  argUri?: vscode.Uri,
): Promise<void> {
  const targetDoc =
    argUri && argUri.scheme === 'file'
      ? await vscode.workspace.openTextDocument(argUri)
      : vscode.window.activeTextEditor?.document.languageId === 'xml'
        ? vscode.window.activeTextEditor.document
        : undefined;

  if (!targetDoc) {
    void vscode.window.showWarningMessage('Open an XML document containing xi:include elements.');
    return;
  }
  if (!engineClient.isReady()) {
    void vscode.window.showWarningMessage('XML engine is still starting. Try again in a moment.');
    return;
  }

  const res = await resolveXIncludeViaEngine(engineClient, targetDoc.getText(), targetDoc.uri.fsPath);
  const baseName = path.basename(targetDoc.uri.fsPath || 'document.xml', '.xml');
  const previewUri = vscode.Uri.parse(`${XINCLUDE_PREVIEW_SCHEME}:/${baseName}.resolved.xml`);
  const banner = res.had_includes
    ? `<!-- XVE Resolved XInclude Preview: ${res.included_files.length} file(s) included${res.diagnostics.length > 0 ? `, ${res.diagnostics.length} diagnostic(s)` : ''} -->\n`
    : '<!-- XVE Resolved XInclude Preview: No xi:include directives found -->\n';

  provider.setContent(previewUri, insertBannerAfterXmlDecl(res.resolved_xml, banner));
  const doc = await vscode.workspace.openTextDocument(previewUri);
  await vscode.languages.setTextDocumentLanguage(doc, 'xml');
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
    preserveFocus: false,
  });

  if (res.diagnostics.length > 0) {
    void vscode.window.showWarningMessage(
      `XInclude preview completed with ${res.diagnostics.length} issue(s): ${res.diagnostics[0].message}`,
    );
  } else {
    void vscode.window.setStatusBarMessage(
      `XInclude: Resolved ${res.included_files.length} included file(s)`,
      3500,
    );
  }
}
