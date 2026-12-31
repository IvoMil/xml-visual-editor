import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import type { EngineClient, EngineDiagnosticsSnapshot } from '../engine/engine-client';
import type { XmlStatusBarController } from './xml-status-bar';

export interface DiagnosticsReportInput {
  extensionVersion: string;
  vscodeVersion: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  activeSchemaName: string;
  engine: EngineDiagnosticsSnapshot;
  homeDir?: string;
}

/** Replaces user home directory prefixes so copied bug reports stay privacy-safe. */
export function sanitizeDiagnosticText(text: string, homeDir = os.homedir()): string {
  if (!text || !homeDir) return text;
  const escaped = homeDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(escaped, 'gi'), '~');
}

/**
 * Formats a concise, privacy-safe Markdown diagnostics block (never includes
 * XML document contents) ready to paste into a GitHub issue.
 */
export function formatDiagnosticsMarkdown(input: DiagnosticsReportInput): string {
  const home = input.homeDir ?? os.homedir();
  const safeEnginePath = sanitizeDiagnosticText(input.engine.enginePath || '(unresolved)', home);
  const stderrLines =
    input.engine.recentStderr.length > 0
      ? input.engine.recentStderr
          .slice(-20)
          .map((l) => sanitizeDiagnosticText(l, home))
          .join('\n')
      : '(none)';

  return [
    '### XML Visual Editor Diagnostics',
    `- **XVE Version**: ${input.extensionVersion}`,
    `- **VS Code Version**: ${input.vscodeVersion}`,
    `- **OS / Arch**: ${input.platform} (${input.arch})`,
    `- **Node Runtime**: ${input.nodeVersion}`,
    `- **Engine Ready**: ${input.engine.ready ? 'yes' : 'no'}`,
    `- **Engine Binary**: \`${safeEnginePath}\` (${input.engine.engineExists ? 'found' : 'missing'})`,
    `- **Restarts**: ${input.engine.totalRestarts} total (${input.engine.recentCrashes} in last 60s)`,
    `- **Last RPC Method**: ${input.engine.lastRpcMethod || '(none)'}`,
    `- **Active Schema**: ${input.activeSchemaName || '(none)'}`,
    '',
    '#### Recent Engine Log Tail',
    '```text',
    stderrLines,
    '```',
  ].join('\n');
}

/**
 * Copies privacy-safe XML Visual Editor diagnostics to the clipboard.
 */
export async function copyDiagnosticsInfoCommand(
  context: vscode.ExtensionContext,
  engineClient: EngineClient,
  statusBar: XmlStatusBarController,
): Promise<string> {
  const pkg = context.extension?.packageJSON as { version?: string } | undefined;
  const status = statusBar.getSnapshot();
  const markdown = formatDiagnosticsMarkdown({
    extensionVersion: pkg?.version ?? 'unknown',
    vscodeVersion: vscode.version ?? 'unknown',
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    activeSchemaName: status.schemaName ? path.basename(status.schemaName) : '(none)',
    engine: engineClient.getDiagnosticsSnapshot(),
  });

  await vscode.env.clipboard.writeText(markdown);
  const choice = await vscode.window.showInformationMessage(
    'XML Visual Editor: Diagnostics info copied to clipboard (no XML contents included).',
    'Show Engine Output',
  );
  if (choice === 'Show Engine Output') {
    engineClient.showOutput();
  }
  return markdown;
}
