import * as fs from 'fs';
import * as path from 'path';
import type {
  FolderCompareEntry,
  FolderCompareOptions,
  FolderEntryStatus,
} from '../shared-protocol/folder-compare-protocol';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'build', 'out', 'dist']);

function globPatternToRegex(pattern: string): RegExp {
  const escaped = pattern
    .trim()
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, 'i');
}

export function matchesFileFilter(fileName: string, filterSpec: string): boolean {
  const raw = filterSpec.trim();
  if (!raw || raw === '*' || raw === '*.*') return true;
  const parts = raw.split(/[;,]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return true;
  return parts.some((p) => globPatternToRegex(p).test(fileName));
}

function formatMtime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(-2)}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface ScannedFile {
  relPath: string;
  dirPath: string;
  fileName: string;
  fullPath: string;
  size: number;
  mtimeMs: number;
  mtimeLabel: string;
}

export function crawlFolderFiles(
  rootDir: string,
  filterSpec: string,
  subdirs: boolean,
): { files: Map<string, ScannedFile>; emptyDirs: Set<string> } {
  const files = new Map<string, ScannedFile>();
  const emptyDirs = new Set<string>();
  if (!rootDir || !fs.existsSync(rootDir)) return { files, emptyDirs };

  const walk = (cur: string, relDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    let hasChild = false;
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name)) continue;
        hasChild = true;
        if (subdirs) {
          const nextRel = relDir ? `${relDir}/${ent.name}` : ent.name;
          walk(path.join(cur, ent.name), nextRel);
        }
      } else if (ent.isFile()) {
        hasChild = true;
        if (!matchesFileFilter(ent.name, filterSpec)) continue;
        const full = path.join(cur, ent.name);
        const rel = relDir ? `${relDir}/${ent.name}` : ent.name;
        try {
          const st = fs.statSync(full);
          files.set(rel.toLowerCase(), {
            relPath: rel,
            dirPath: relDir,
            fileName: ent.name,
            fullPath: full,
            size: st.size,
            mtimeMs: st.mtimeMs,
            mtimeLabel: formatMtime(st.mtimeMs),
          });
        } catch {
          // Skip unreadable files
        }
      }
    }
    if (!hasChild && relDir) emptyDirs.add(relDir);
  };

  walk(rootDir, '');
  return { files, emptyDirs };
}

export type SemanticCompareCallback = (
  leftXml: string,
  rightXml: string,
  options: FolderCompareOptions,
) => Promise<{ success: boolean; diffCount: number; error?: string }>;

function normalizeTextForMode(text: string, wsMode: FolderCompareOptions['whitespaceMode']): string {
  const unified = text.replace(/\r\n/g, '\n');
  if (wsMode === 'strip') return unified.replace(/\s+/g, '');
  if (wsMode === 'normalize') return unified.replace(/[ \t]+/g, ' ').trim();
  return unified;
}

export interface FolderScanResult {
  entries: FolderCompareEntry[];
  aborted: boolean;
  totalFound: number;
}

/**
 * Compares two folders using Total Commander Synchronize semantics plus optional
 * C++ XML semantic diff classification (`≠` semantic diff vs `≈` formatting-only).
 * Supports cooperative cancellation via `isCancelled`.
 */
export async function scanFolderComparison(
  leftDir: string,
  rightDir: string,
  options: FolderCompareOptions,
  semanticCompare?: SemanticCompareCallback,
  onProgress?: (text: string) => void,
  isCancelled?: () => boolean,
): Promise<FolderCompareEntry[]> {
  const res = await scanFolderComparisonDetailed(
    leftDir,
    rightDir,
    options,
    semanticCompare,
    onProgress,
    isCancelled,
  );
  return res.entries;
}

export async function scanFolderComparisonDetailed(
  leftDir: string,
  rightDir: string,
  options: FolderCompareOptions,
  semanticCompare?: SemanticCompareCallback,
  onProgress?: (text: string) => void,
  isCancelled?: () => boolean,
): Promise<FolderScanResult> {
  const left = crawlFolderFiles(leftDir, options.fileFilter, options.subdirs);
  const right = crawlFolderFiles(rightDir, options.fileFilter, options.subdirs);
  const allKeys = Array.from(new Set([...left.files.keys(), ...right.files.keys()])).sort();
  const entries: FolderCompareEntry[] = [];
  let aborted = false;

  for (let i = 0; i < allKeys.length; i++) {
    if (isCancelled?.()) {
      aborted = true;
      break;
    }
    if (i > 0 && i % 8 === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (isCancelled?.()) {
        aborted = true;
        break;
      }
    }
    const key = allKeys[i];
    const lf = left.files.get(key);
    const rf = right.files.get(key);
    if (i % 10 === 0) {
      onProgress?.(`Comparing ${i + 1} / ${allKeys.length}: ${lf?.relPath ?? rf?.relPath ?? ''}`);
    }

    if (lf && !rf) {
      entries.push({
        relPath: lf.relPath,
        dirPath: lf.dirPath,
        fileName: lf.fileName,
        status: 'unique-left',
        diffCount: 0,
        summary: 'Unique left',
        leftPath: lf.fullPath,
        leftSize: lf.size,
        leftMtime: lf.mtimeLabel,
      });
      continue;
    }
    if (!lf && rf) {
      entries.push({
        relPath: rf.relPath,
        dirPath: rf.dirPath,
        fileName: rf.fileName,
        status: 'unique-right',
        diffCount: 0,
        summary: options.asymmetric ? 'Unique right (delete in asymmetric)' : 'Unique right',
        rightPath: rf.fullPath,
        rightSize: rf.size,
        rightMtime: rf.mtimeLabel,
      });
      continue;
    }
    if (!lf || !rf) continue;

    let status: FolderEntryStatus = 'identical';
    let diffCount = 0;
    let summary = 'Identical';

    if (!options.byContent) {
      const sameSize = lf.size === rf.size;
      const sameDate = options.ignoreDate || Math.abs(lf.mtimeMs - rf.mtimeMs) < 2000;
      if (!sameSize || !sameDate) {
        status = 'different';
        diffCount = 1;
        summary = !sameSize ? 'Size differs' : 'Date differs';
      }
    } else {
      const lBuf = fs.readFileSync(lf.fullPath);
      const rBuf = fs.readFileSync(rf.fullPath);
      if (lBuf.equals(rBuf)) {
        status = 'identical';
        summary = 'Identical';
      } else {
        const lText = lBuf.toString('utf8');
        const rText = rBuf.toString('utf8');
        const isXmlLike = /\.(xml|xsd|xsl|xslt|svg|config)$/i.test(lf.fileName);

        if (!options.compareAsText && isXmlLike && semanticCompare) {
          const sem = await semanticCompare(lText, rText, options);
          if (sem.success) {
            if (sem.diffCount === 0) {
              status = 'format-only';
              summary = 'Formatting/comments only (0 semantic diffs)';
            } else {
              status = 'different';
              diffCount = sem.diffCount;
              summary = `${sem.diffCount} XML diff${sem.diffCount === 1 ? '' : 's'}`;
            }
          } else {
            status = 'different';
            diffCount = 1;
            summary = sem.error ? `Text differs (${sem.error.slice(0, 40)})` : 'Differs';
          }
        } else {
          const lNorm = normalizeTextForMode(lText, options.whitespaceMode);
          const rNorm = normalizeTextForMode(rText, options.whitespaceMode);
          if (lNorm === rNorm) {
            status = 'format-only';
            summary = 'Whitespace/line-ending only';
          } else {
            status = 'different';
            diffCount = 1;
            summary = 'Text differs';
          }
        }
      }
    }

    entries.push({
      relPath: lf.relPath,
      dirPath: lf.dirPath,
      fileName: lf.fileName,
      status,
      diffCount,
      summary,
      leftPath: lf.fullPath,
      leftSize: lf.size,
      leftMtime: lf.mtimeLabel,
      rightPath: rf.fullPath,
      rightSize: rf.size,
      rightMtime: rf.mtimeLabel,
    });
  }

  if (options.emptyDirs) {
    const dirs = Array.from(new Set([...left.emptyDirs, ...right.emptyDirs])).sort();
    for (const d of dirs) {
      const inL = left.emptyDirs.has(d);
      const inR = right.emptyDirs.has(d);
      if (inL && inR) continue;
      entries.push({
        relPath: `${d}/`,
        dirPath: d,
        fileName: `${path.basename(d)}/`,
        isDirectory: true,
        status: inL ? 'unique-left' : 'unique-right',
        diffCount: 0,
        summary: inL ? 'Empty dir (left only)' : 'Empty dir (right only)',
      });
    }
  }

  entries.sort((a, b) => a.dirPath.localeCompare(b.dirPath) || a.fileName.localeCompare(b.fileName));
  return { entries, aborted, totalFound: allKeys.length };
}

function escapeCsv(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildFolderCompareCsvReport(
  leftDir: string,
  rightDir: string,
  entries: readonly FolderCompareEntry[],
): string {
  const head = ['RelativePath', 'Status', 'DiffCount', 'Summary', 'LeftSize', 'LeftDate', 'RightSize', 'RightDate']
    .map(escapeCsv)
    .join(',');
  const rows = entries.map((e) =>
    [
      e.relPath,
      e.status,
      String(e.diffCount),
      e.summary,
      e.leftSize !== undefined ? String(e.leftSize) : '',
      e.leftMtime ?? '',
      e.rightSize !== undefined ? String(e.rightSize) : '',
      e.rightMtime ?? '',
    ]
      .map(escapeCsv)
      .join(','),
  );
  const metaLines = [
    ['# Left:', leftDir].map(escapeCsv).join(','),
    ['# Right:', rightDir].map(escapeCsv).join(','),
    ['# Generated:', new Date().toISOString()].map(escapeCsv).join(','),
  ];
  return `\uFEFF${[...metaLines, head, ...rows].join('\r\n')}\r\n`;
}

export function buildFolderCompareHtmlReport(
  leftDir: string,
  rightDir: string,
  entries: readonly FolderCompareEntry[],
  theme: 'light' | 'dark' = 'light',
): string {
  const isDark = theme === 'dark';
  const bg = isDark ? '#1e1e1e' : '#ffffff';
  const fg = isDark ? '#d4d4d4' : '#24292f';
  const panel = isDark ? '#252526' : '#f6f8fa';
  const border = isDark ? '#3c3c3c' : '#d0d7de';
  const body = entries
    .map(
      (e) =>
        `<tr><td>${escapeHtml(e.relPath)}</td><td>${escapeHtml(e.status)}</td><td>${e.leftSize ?? ''}</td><td>${e.rightSize ?? ''}</td><td>${escapeHtml(e.summary)}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Folder Semantic Compare Report</title>
<style>body{margin:20px;background:${bg};color:${fg};font-family:"Segoe UI",sans-serif;font-size:12px}
table{width:100%;border-collapse:collapse;border:1px solid ${border}}th,td{padding:4px 8px;border-bottom:1px solid ${border};text-align:left}
th{background:${panel}}</style></head><body>
<h2>Folder Semantic Compare Report</h2>
<p><strong>Left:</strong> <code>${escapeHtml(leftDir)}</code><br><strong>Right:</strong> <code>${escapeHtml(rightDir)}</code></p>
<table><thead><tr><th>File</th><th>Status</th><th>Left Size</th><th>Right Size</th><th>Summary</th></tr></thead><tbody>${body}</tbody></table>
</body></html>`;
}
