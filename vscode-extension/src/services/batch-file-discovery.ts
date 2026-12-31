import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

export const BATCH_EXCLUDE_GLOB = '{**/node_modules/**,**/.git/**,**/build/**,**/out/**,**/dist/**}';

const SKIP_DIR_NAMES = new Set(['node_modules', '.git', 'build', 'out', 'dist']);

/**
 * Recursively collects files matching `extensions` (e.g. `['.xml']`) under `dirPath`.
 */
export function collectFilesRecursively(dirPath: string, extensions: readonly string[]): string[] {
  const lowered = new Set(extensions.map((e) => e.toLowerCase()));
  const results: string[] = [];

  const walk = (current: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIR_NAMES.has(entry.name)) {
          walk(path.join(current, entry.name));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (lowered.has(ext)) {
          results.push(path.join(current, entry.name));
        }
      }
    }
  };

  walk(dirPath);
  return results;
}

/**
 * Resolves a deduplicated, sorted list of files from Explorer multi-selection,
 * a single folder/file URI, or an interactive folder/workspace prompt.
 */
export async function resolveBatchInputFiles(
  primaryUri: vscode.Uri | undefined,
  selectedUris: vscode.Uri[] | undefined,
  extensions: readonly string[],
  promptLabel: string,
): Promise<{ files: vscode.Uri[]; baseDir: string } | undefined> {
  const inputs: vscode.Uri[] =
    selectedUris && selectedUris.length > 0
      ? selectedUris
      : primaryUri
        ? [primaryUri]
        : [];

  let resolvedInputs = inputs;
  if (resolvedInputs.length === 0) {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      const picked = await vscode.window.showOpenDialog({
        canSelectFolders: true,
        canSelectFiles: false,
        canSelectMany: false,
        openLabel: promptLabel,
      });
      if (!picked || picked.length === 0) return undefined;
      resolvedInputs = [picked[0]];
    } else if (folders.length === 1) {
      resolvedInputs = [folders[0].uri];
    } else {
      const pick = await vscode.window.showQuickPick(
        folders.map((f) => ({ label: f.name, description: f.uri.fsPath, uri: f.uri })),
        { placeHolder: promptLabel },
      );
      if (!pick) return undefined;
      resolvedInputs = [pick.uri];
    }
  }

  const extSet = new Set(extensions.map((e) => e.toLowerCase()));
  const seen = new Set<string>();
  const collected: vscode.Uri[] = [];
  let baseDir = '';

  for (const uri of resolvedInputs) {
    if (!uri?.fsPath || !fs.existsSync(uri.fsPath)) continue;
    const stat = fs.statSync(uri.fsPath);
    if (stat.isDirectory()) {
      if (!baseDir) baseDir = uri.fsPath;
      for (const filePath of collectFilesRecursively(uri.fsPath, extensions)) {
        const key = path.resolve(filePath).toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          collected.push(vscode.Uri.file(filePath));
        }
      }
    } else if (stat.isFile()) {
      if (!baseDir) baseDir = path.dirname(uri.fsPath);
      if (extSet.has(path.extname(uri.fsPath).toLowerCase())) {
        const key = path.resolve(uri.fsPath).toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          collected.push(uri);
        }
      }
    }
  }

  collected.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  return { files: collected, baseDir: baseDir || process.cwd() };
}
