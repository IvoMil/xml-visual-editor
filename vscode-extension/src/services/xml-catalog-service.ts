import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

export interface OasisCatalogRule {
  kind: 'uri' | 'rewriteURI' | 'system' | 'rewriteSystem';
  match: string;
  target: string;
  baseDir: string;
}

export interface ParsedOasisCatalog {
  rules: OasisCatalogRule[];
  nextCatalogs: string[];
}

function expandVariables(raw: string, workspaceRoot?: string): string {
  if (!workspaceRoot) return raw;
  return raw.replace(/\$\{workspaceFolder\}/gi, workspaceRoot);
}

function resolveFileOrUri(rawTarget: string, baseDir: string): string {
  const trimmed = rawTarget.trim();
  if (/^file:\/\//i.test(trimmed)) {
    try {
      return fileURLToPath(trimmed);
    } catch {
      return trimmed;
    }
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (path.isAbsolute(trimmed)) return path.normalize(trimmed);
  return path.resolve(baseDir, trimmed);
}

function extractAttr(tagBody: string, attrName: string): string | undefined {
  const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(tagBody);
  return m ? (m[1] ?? m[2]) : undefined;
}

/**
 * Parses an OASIS XML Catalog v1.1 (`catalog.xml`) document, respecting
 * `<catalog xml:base>`, `<group xml:base>`, `<uri>`, `<rewriteURI>`, `<system>`,
 * `<rewriteSystem>`, and `<nextCatalog>`.
 */
export function parseOasisCatalogXml(xml: string, catalogDir: string): ParsedOasisCatalog {
  const rules: OasisCatalogRule[] = [];
  const nextCatalogs: string[] = [];
  const stripped = xml.replace(/<!--[\s\S]*?-->/g, '');
  const baseStack: string[] = [catalogDir];

  const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(stripped)) !== null) {
    const isClose = m[1] === '/';
    const rawTag = m[2];
    const attrs = m[3] ?? '';
    const selfClosing = m[4] === '/';
    const colon = rawTag.indexOf(':');
    const local = colon >= 0 ? rawTag.slice(colon + 1) : rawTag;

    if (isClose) {
      if ((local === 'catalog' || local === 'group') && baseStack.length > 1) {
        baseStack.pop();
      }
      continue;
    }

    const curBase = baseStack[baseStack.length - 1];
    if (local === 'catalog' || local === 'group') {
      const xmlBase = extractAttr(attrs, 'xml:base');
      const nextBase = xmlBase ? resolveFileOrUri(xmlBase, curBase) : curBase;
      if (!selfClosing) baseStack.push(nextBase);
      continue;
    }

    if (local === 'uri') {
      const name = extractAttr(attrs, 'name');
      const uri = extractAttr(attrs, 'uri');
      if (name && uri) {
        rules.push({ kind: 'uri', match: name, target: resolveFileOrUri(uri, curBase), baseDir: curBase });
      }
    } else if (local === 'rewriteURI') {
      const start = extractAttr(attrs, 'uriStartString');
      const prefix = extractAttr(attrs, 'rewritePrefix');
      if (start && prefix) {
        rules.push({
          kind: 'rewriteURI',
          match: start,
          target: resolveFileOrUri(prefix, curBase),
          baseDir: curBase,
        });
      }
    } else if (local === 'system') {
      const sysId = extractAttr(attrs, 'systemId');
      const uri = extractAttr(attrs, 'uri');
      if (sysId && uri) {
        rules.push({
          kind: 'system',
          match: sysId,
          target: resolveFileOrUri(uri, curBase),
          baseDir: curBase,
        });
      }
    } else if (local === 'rewriteSystem') {
      const start = extractAttr(attrs, 'systemIdStartString');
      const prefix = extractAttr(attrs, 'rewritePrefix');
      if (start && prefix) {
        rules.push({
          kind: 'rewriteSystem',
          match: start,
          target: resolveFileOrUri(prefix, curBase),
          baseDir: curBase,
        });
      }
    } else if (local === 'nextCatalog') {
      const cat = extractAttr(attrs, 'catalog');
      if (cat) nextCatalogs.push(resolveFileOrUri(cat, curBase));
    }
  }

  return { rules, nextCatalogs };
}

function loadCatalogRulesRecursive(
  catalogPaths: readonly string[],
  workspaceRoot?: string,
  visited = new Set<string>(),
): OasisCatalogRule[] {
  const allRules: OasisCatalogRule[] = [];
  for (const rawPath of catalogPaths) {
    if (!rawPath || !rawPath.trim()) continue;
    const expanded = expandVariables(rawPath.trim(), workspaceRoot);
    const resolved = path.isAbsolute(expanded)
      ? path.normalize(expanded)
      : workspaceRoot
        ? path.resolve(workspaceRoot, expanded)
        : path.resolve(expanded);
    const key = resolved.toLowerCase();
    if (visited.has(key) || !fs.existsSync(resolved)) continue;
    visited.add(key);
    try {
      const xml = fs.readFileSync(resolved, 'utf-8');
      const parsed = parseOasisCatalogXml(xml, path.dirname(resolved));
      allRules.push(...parsed.rules);
      if (parsed.nextCatalogs.length > 0) {
        allRules.push(...loadCatalogRulesRecursive(parsed.nextCatalogs, workspaceRoot, visited));
      }
    } catch {
      // Ignore unreadable catalog files cleanly
    }
  }
  return allRules;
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

function resolveMappedTarget(targetPath: string, candidateUri?: string): string {
  if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory() && candidateUri) {
    const clean = candidateUri.split('?')[0].split('#')[0];
    const base = path.posix.basename(clean.replace(/\\/g, '/'));
    if (base) return path.join(targetPath, base);
  }
  return targetPath;
}

/**
 * Resolves a schema reference / namespace / document path against user-configured
 * offline `schemaMappings` and OASIS XML Catalogs (`catalog.xml`).
 */
export function resolveSchemaOffline(opts: {
  schemaRef?: string;
  targetNamespace?: string;
  documentFsPath?: string;
  schemaMappings: Readonly<Record<string, string>>;
  catalogPaths: readonly string[];
  workspaceRoot?: string;
}): string | undefined {
  const { schemaRef, targetNamespace, documentFsPath, schemaMappings, catalogPaths, workspaceRoot } =
    opts;
  const resolveTarget = (raw: string): string => {
    const exp = expandVariables(raw.trim(), workspaceRoot);
    return path.isAbsolute(exp)
      ? path.normalize(exp)
      : workspaceRoot
        ? path.resolve(workspaceRoot, exp)
        : path.resolve(exp);
  };

  // 1. Offline schemaMappings: exact match -> longest prefix match -> document glob match
  const candidates = [schemaRef, targetNamespace].filter((s): s is string => Boolean(s));
  for (const cand of candidates) {
    if (schemaMappings[cand]) {
      return resolveMappedTarget(resolveTarget(schemaMappings[cand]), cand);
    }
  }

  let bestPrefixLen = -1;
  let bestPrefixResolved: string | undefined;
  for (const [pattern, rawTarget] of Object.entries(schemaMappings)) {
    if (!pattern || pattern.includes('*') || pattern.includes('?')) continue;
    for (const cand of candidates) {
      if (cand.startsWith(pattern) && pattern.length > bestPrefixLen) {
        bestPrefixLen = pattern.length;
        const remainder = cand.slice(pattern.length).replace(/^\/+/, '');
        const baseTarget = resolveTarget(rawTarget);
        bestPrefixResolved = remainder ? path.join(baseTarget, remainder) : baseTarget;
      }
    }
  }
  if (bestPrefixResolved) return bestPrefixResolved;

  if (documentFsPath) {
    const normDoc = documentFsPath.replace(/\\/g, '/');
    const docBase = path.basename(documentFsPath);
    for (const [pattern, rawTarget] of Object.entries(schemaMappings)) {
      if (!pattern.includes('*') && !pattern.includes('?')) continue;
      const re = globToRegExp(pattern);
      if (re.test(normDoc) || re.test(docBase)) {
        return resolveMappedTarget(resolveTarget(rawTarget), schemaRef);
      }
    }
  }

  // 2. OASIS XML Catalogs (<uri>, <system>, <rewriteURI>, <rewriteSystem>)
  if (catalogPaths.length === 0 || candidates.length === 0) return undefined;
  const rules = loadCatalogRulesRecursive(catalogPaths, workspaceRoot);

  for (const cand of candidates) {
    const exact = rules.find(
      (r) => (r.kind === 'uri' || r.kind === 'system') && r.match === cand,
    );
    if (exact) return exact.target;
  }

  let bestRuleLen = -1;
  let bestRuleTarget: string | undefined;
  for (const r of rules) {
    if (r.kind !== 'rewriteURI' && r.kind !== 'rewriteSystem') continue;
    for (const cand of candidates) {
      if (cand.startsWith(r.match) && r.match.length > bestRuleLen) {
        bestRuleLen = r.match.length;
        const suffix = cand.slice(r.match.length).replace(/^\/+/, '');
        bestRuleTarget = path.join(r.target, suffix);
      }
    }
  }
  return bestRuleTarget;
}
