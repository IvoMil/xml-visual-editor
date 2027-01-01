import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { parseSchematronXml } from './schematron-parser';
import { SchematronRef, SchematronSchema } from './schematron-types';

const SCHEMATRON_TYPE_URI = 'http://purl.oclc.org/dsdl/schematron';

interface CachedSchema {
  mtimeMs: number;
  schema: SchematronSchema;
}

const schemaCache = new Map<string, CachedSchema>();

function expandWorkspaceVar(raw: string, workspaceRoot?: string): string {
  if (!workspaceRoot) return raw;
  return raw.replace(/\$\{workspaceFolder\}/gi, workspaceRoot);
}

function resolveRefPath(rawHref: string, baseDir: string, workspaceRoot?: string): string {
  const expanded = expandWorkspaceVar(rawHref.trim(), workspaceRoot);
  if (/^file:\/\//i.test(expanded)) {
    try {
      return fileURLToPath(expanded);
    } catch {
      return expanded;
    }
  }
  if (path.isAbsolute(expanded)) return path.normalize(expanded);
  return path.resolve(baseDir, expanded);
}

function extractPiAttr(body: string, attrName: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(body);
  return m ? (m[1] ?? m[2]) : undefined;
}

function globToRegExp(glob: string): RegExp {
  const norm = glob.replace(/\\/g, '/');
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

/**
 * Extracts `<?xml-model href="..." schematypens="http://purl.oclc.org/dsdl/schematron"?>`
 * processing instructions from the XML prolog/document.
 */
export function extractXmlModelSchematronRefs(
  xmlContent: string,
  documentFsPath: string,
  workspaceRoot?: string,
): SchematronRef[] {
  const refs: SchematronRef[] = [];
  const baseDir = path.dirname(documentFsPath);
  const piRe = /<\?xml-model\s+([\s\S]*?)\?>/gi;
  let m: RegExpExecArray | null;
  while ((m = piRe.exec(xmlContent)) !== null) {
    const body = m[1] ?? '';
    const schematypens = extractPiAttr(body, 'schematypens');
    const href = extractPiAttr(body, 'href');
    if (!href) continue;
    const isSch =
      schematypens?.toLowerCase() === SCHEMATRON_TYPE_URI ||
      (!schematypens && /\.sch$/i.test(href));
    if (!isSch) continue;
    refs.push({
      filePath: resolveRefPath(href, baseDir, workspaceRoot),
      phase: extractPiAttr(body, 'phase') || undefined,
    });
  }
  return refs;
}

/**
 * Resolves all applicable Schematron `.sch` references for an XML file from
 * `<?xml-model?>` PIs and `xmlVisualEditor.schematron.mappings`.
 */
export function resolveSchematronRefs(opts: {
  xmlContent: string;
  documentFsPath: string;
  mappings: Readonly<Record<string, string | string[]>>;
  workspaceRoot?: string;
}): SchematronRef[] {
  const { xmlContent, documentFsPath, mappings, workspaceRoot } = opts;
  const refs = extractXmlModelSchematronRefs(xmlContent, documentFsPath, workspaceRoot);
  const seen = new Set(refs.map((r) => r.filePath.toLowerCase()));
  const normDoc = documentFsPath.replace(/\\/g, '/');
  const docBase = path.basename(documentFsPath);

  for (const [pattern, rawTargets] of Object.entries(mappings)) {
    if (!pattern.trim()) continue;
    const re = globToRegExp(pattern.trim());
    if (!re.test(normDoc) && !re.test(docBase)) continue;
    const list = Array.isArray(rawTargets) ? rawTargets : [rawTargets];
    for (const rawTarget of list) {
      if (!rawTarget?.trim()) continue;
      const resolved = resolveRefPath(
        rawTarget,
        workspaceRoot ?? path.dirname(documentFsPath),
        workspaceRoot,
      );
      const key = resolved.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ filePath: resolved });
      }
    }
  }
  return refs;
}

/** Loads and caches a parsed Schematron schema keyed by `(path, mtimeMs)`. */
export function loadSchematronFileCached(
  filePath: string,
): { ok: true; schema: SchematronSchema } | { ok: false; error: string } {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `Schematron file not found: ${filePath}` };
  }
  try {
    const stat = fs.statSync(filePath);
    const key = path.normalize(filePath).toLowerCase();
    const cached = schemaCache.get(key);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return { ok: true, schema: cached.schema };
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = parseSchematronXml(content, filePath);
    if (parsed.ok) {
      schemaCache.set(key, { mtimeMs: stat.mtimeMs, schema: parsed.schema });
    }
    return parsed;
  } catch (err) {
    return {
      ok: false,
      error: `Failed to read Schematron file ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function clearSchematronCache(): void {
  schemaCache.clear();
}
