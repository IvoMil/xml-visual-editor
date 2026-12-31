import * as crypto from 'crypto';
import * as vscode from 'vscode';

export interface BundledWebviewHtmlOptions {
  extensionUri: vscode.Uri;
  webview: vscode.Webview;
  scriptFile: string;
  styleFile: string;
  rootId: string;
  title?: string;
  allowInlineStyles?: boolean;
  initialBodyHtml?: string;
  extraHeadStyle?: string;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Build a uniform, CSP-hardened HTML shell for esbuild-bundled Preact webviews.
 * Always enforces cryptographic script nonces (`script-src 'nonce-...'`) with zero `'unsafe-inline'` scripts.
 */
export function buildBundledWebviewHtml(opts: BundledWebviewHtmlOptions): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const base = vscode.Uri.joinPath(opts.extensionUri, 'dist', 'webviews');
  const scriptUri = opts.webview.asWebviewUri(vscode.Uri.joinPath(base, opts.scriptFile));
  const styleUri = opts.webview.asWebviewUri(vscode.Uri.joinPath(base, opts.styleFile));

  const styleSrc = opts.allowInlineStyles
    ? `${opts.webview.cspSource} 'unsafe-inline'`
    : opts.webview.cspSource;
  const csp = `default-src 'none'; img-src ${opts.webview.cspSource} data:; style-src ${styleSrc}; script-src 'nonce-${nonce}';`;
  const titleTag = opts.title ? `\n  <title>${escapeHtmlAttr(opts.title)}</title>` : '';
  const extraStyleTag = opts.extraHeadStyle ? `\n  <style>${opts.extraHeadStyle}</style>` : '';
  const innerBody = opts.initialBodyHtml ?? '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <link rel="stylesheet" href="${styleUri.toString()}" />${extraStyleTag}${titleTag}
</head>
<body>
  <div id="${escapeHtmlAttr(opts.rootId)}">${innerBody}</div>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}
