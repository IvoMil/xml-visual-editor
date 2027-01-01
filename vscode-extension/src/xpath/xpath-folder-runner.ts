import * as fs from 'fs';
import * as path from 'path';
import {
  XPathEngineMode,
  XPathEvalResponse,
  XPathMatchItem,
  XPathScopeMode,
} from '../shared-protocol/xpath-protocol';
import { evaluateXPath31, looksLikeXPath31 } from './xpath3-evaluator';

const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'build', 'out', 'dist', '.vscode']);

export interface FolderQueryTarget {
  filePath: string;
  relativePath: string;
  content: string;
}

export interface FolderQueryOptions {
  targets: readonly FolderQueryTarget[];
  expression: string;
  engine: XPathEngineMode;
  scope: XPathScopeMode;
  maxResults?: number;
  evaluateSingle?: (
    content: string,
    expression: string,
    engine: XPathEngineMode,
    maxRemaining: number,
  ) => Promise<XPathEvalResponse>;
  isCancelled?: () => boolean;
  onProgress?: (scanned: number, total: number, matchedFiles: number) => void;
}

function globToRegExp(glob: string): RegExp {
  const norm = (glob.trim() || '**/*.xml').replace(/\\/g, '/');
  let re = '^';
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        i++;
        if (norm[i + 1] === '/') i++;
        re += '.*';
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      re += `\\${ch}`;
    } else {
      re += ch;
    }
  }
  re += '$';
  return new RegExp(re, 'i');
}

/** Collects matching XML files under a directory respecting glob and maxFiles cap. */
export function collectXmlFilesForQuery(
  folderPath: string,
  globPattern: string,
  maxFiles = 2000,
): string[] {
  if (!fs.existsSync(folderPath)) return [];
  const patterns = globPattern
    .split(/[;,]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const regexes = (patterns.length > 0 ? patterns : ['**/*.xml']).map(globToRegExp);
  const results: string[] = [];

  const walk = (dir: string): void => {
    if (results.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= maxFiles) return;
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(folderPath, full).replace(/\\/g, '/');
      if (regexes.some((re) => re.test(rel) || re.test(entry.name))) {
        results.push(full);
      }
    }
  };

  walk(folderPath);
  return results;
}

/** Evaluates an XPath expression across multiple files with cooperative cancellation. */
export async function runMultiFileXPathQuery(opts: FolderQueryOptions): Promise<XPathEvalResponse> {
  const { targets, expression, engine, scope } = opts;
  const maxResults = opts.maxResults ?? 1000;
  const trimmed = expression.trim();
  if (!trimmed) {
    return {
      success: false,
      resultType: '',
      scalarValue: '',
      matches: [],
      totalMatches: 0,
      truncated: false,
      error: 'XPath expression is empty.',
      scopeUsed: scope,
    };
  }

  const resolvedEngine: '1.0' | '3.1' =
    engine === '1.0' ? '1.0' : engine === '3.1' || looksLikeXPath31(trimmed) ? '3.1' : '3.1';
  const matches: XPathMatchItem[] = [];
  let filesScanned = 0;
  let filesMatched = 0;
  let skippedFiles = 0;
  let totalMatches = 0;
  let truncated = false;
  let lastError = '';
  let engineUsed: '1.0' | '3.1' = resolvedEngine;

  for (let i = 0; i < targets.length; i++) {
    if (opts.isCancelled?.()) break;
    const t = targets[i];
    filesScanned++;
    if (!t.content.trim()) {
      skippedFiles++;
      continue;
    }

    const remaining = Math.max(0, maxResults - matches.length);
    const res = opts.evaluateSingle
      ? await opts.evaluateSingle(t.content, trimmed, engine, remaining || 1)
      : evaluateXPath31(t.content, trimmed, remaining || 1);

    if (res.engineUsed) engineUsed = res.engineUsed;
    if (!res.success) {
      if (res.error.startsWith('XML parse error')) {
        skippedFiles++;
      } else {
        lastError = res.error;
        if (i === 0 && !/parse/i.test(res.error)) {
          return { ...res, scopeUsed: scope, filesScanned, filesMatched, skippedFiles };
        }
      }
      continue;
    }

    const fileCount =
      res.resultType === 'nodeset' ? res.totalMatches : res.scalarValue !== '' ? 1 : 0;
    if (fileCount > 0) {
      filesMatched++;
      totalMatches += fileCount;
      if (matches.length < maxResults) {
        if (res.resultType === 'nodeset') {
          for (const m of res.matches) {
            if (matches.length >= maxResults) {
              truncated = true;
              break;
            }
            matches.push({ ...m, filePath: t.filePath, relativePath: t.relativePath });
          }
        } else {
          matches.push({
            kind: 'other',
            nodeId: '',
            xpath: trimmed,
            name: res.resultType,
            value: res.scalarValue,
            xmlSnippet: res.scalarValue,
            line: 1,
            column: 1,
            filePath: t.filePath,
            relativePath: t.relativePath,
          });
        }
      } else {
        truncated = true;
      }
    }
    if (res.truncated) truncated = true;

    if (opts.onProgress && (i % 10 === 0 || i === targets.length - 1)) {
      opts.onProgress(filesScanned, targets.length, filesMatched);
    }
  }

  if (lastError && filesMatched === 0 && skippedFiles === filesScanned) {
    return {
      success: false,
      resultType: '',
      scalarValue: '',
      matches: [],
      totalMatches: 0,
      truncated: false,
      error: lastError,
      engineUsed,
      scopeUsed: scope,
      filesScanned,
      filesMatched,
      skippedFiles,
    };
  }

  return {
    success: true,
    resultType: 'nodeset',
    scalarValue: '',
    matches,
    totalMatches,
    truncated,
    error: '',
    engineUsed,
    scopeUsed: scope,
    filesScanned,
    filesMatched,
    skippedFiles,
  };
}

/** Exports XPath matches as clean structured JSON. */
export function buildXPathJson(matches: readonly XPathMatchItem[]): string {
  return `${JSON.stringify(
    matches.map((m, idx) => ({
      index: idx + 1,
      ...(m.relativePath ? { file: m.relativePath } : {}),
      line: m.line,
      column: m.column,
      kind: m.kind,
      xpath: m.xpath,
      value: m.value,
    })),
    null,
    2,
  )}\n`;
}
