import * as fs from 'fs';
import * as path from 'path';
import * as slimdom from 'slimdom';
import { buildSlimdomWithProvenance } from '../xpath/xml-slimdom-builder';
import {
  SchematronAssertion,
  SchematronLet,
  SchematronMessagePart,
  SchematronPattern,
  SchematronPhase,
  SchematronRule,
  SchematronSchema,
} from './schematron-types';

const SCH_NS = 'http://purl.oclc.org/dsdl/schematron';
const SCH_LEGACY_NS = 'http://www.ascc.net/xml/schematron';

function isSchEl(node: slimdom.Node, localName?: string): node is slimdom.Element {
  if (node.nodeType !== 1) return false;
  const el = node as slimdom.Element;
  const nsOk = !el.namespaceURI || el.namespaceURI === SCH_NS || el.namespaceURI === SCH_LEGACY_NS;
  return nsOk && (!localName || el.localName === localName);
}

function childElements(parent: slimdom.Element, localName?: string): slimdom.Element[] {
  const out: slimdom.Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (isSchEl(child, localName)) out.push(child);
  }
  return out;
}

function parseMessageParts(el: slimdom.Element): SchematronMessagePart[] {
  const parts: SchematronMessagePart[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === 3) {
      parts.push({ kind: 'text', text: child.nodeValue ?? '' });
    } else if (isSchEl(child, 'name')) {
      parts.push({ kind: 'name', path: child.getAttribute('path') || undefined });
    } else if (isSchEl(child, 'value-of')) {
      const sel = child.getAttribute('select');
      if (sel) parts.push({ kind: 'value-of', select: sel });
    } else if (child.nodeType === 1) {
      parts.push({ kind: 'text', text: child.textContent ?? '' });
    }
  }
  return parts;
}

function parseLet(el: slimdom.Element): SchematronLet | undefined {
  const name = el.getAttribute('name')?.trim();
  const value = el.getAttribute('value')?.trim();
  if (!name || value === undefined || value === '') return undefined;
  return { name, value };
}

function parseRule(el: slimdom.Element): SchematronRule {
  const lets: SchematronLet[] = [];
  const assertions: SchematronAssertion[] = [];
  const extendsIds: string[] = [];
  for (const child of childElements(el)) {
    if (child.localName === 'let') {
      const l = parseLet(child);
      if (l) lets.push(l);
    } else if (child.localName === 'extends') {
      const r = child.getAttribute('rule')?.trim();
      if (r) extendsIds.push(r);
    } else if (child.localName === 'assert' || child.localName === 'report') {
      const test = child.getAttribute('test')?.trim();
      if (!test) continue;
      assertions.push({
        kind: child.localName,
        test,
        id: child.getAttribute('id') || undefined,
        role: child.getAttribute('role') || undefined,
        flag: child.getAttribute('flag') || undefined,
        messageParts: parseMessageParts(child),
      });
    }
  }
  return {
    context: el.getAttribute('context')?.trim() || undefined,
    id: el.getAttribute('id')?.trim() || undefined,
    abstract: el.getAttribute('abstract') === 'true',
    extendsIds,
    lets,
    assertions,
  };
}

function parsePattern(el: slimdom.Element): SchematronPattern {
  const lets: SchematronLet[] = [];
  const rules: SchematronRule[] = [];
  for (const child of childElements(el)) {
    if (child.localName === 'let') {
      const l = parseLet(child);
      if (l) lets.push(l);
    } else if (child.localName === 'rule') {
      rules.push(parseRule(child));
    }
  }
  return {
    id: el.getAttribute('id')?.trim() || undefined,
    name: el.getAttribute('name')?.trim() || undefined,
    abstract: el.getAttribute('abstract') === 'true',
    lets,
    rules,
  };
}

function parsePhase(el: slimdom.Element): SchematronPhase | undefined {
  const id = el.getAttribute('id')?.trim();
  if (!id) return undefined;
  const activePatterns: string[] = [];
  const lets: SchematronLet[] = [];
  for (const child of childElements(el)) {
    if (child.localName === 'active') {
      const p = child.getAttribute('pattern')?.trim();
      if (p) activePatterns.push(p);
    } else if (child.localName === 'let') {
      const l = parseLet(child);
      if (l) lets.push(l);
    }
  }
  return { id, activePatterns, lets };
}

function collectElementNodes(
  root: slimdom.Element,
  baseDir: string,
  visited: Set<string>,
  schema: SchematronSchema,
): void {
  for (const child of childElements(root)) {
    switch (child.localName) {
      case 'title':
        if (!schema.title) schema.title = (child.textContent ?? '').trim();
        break;
      case 'ns': {
        const prefix = child.getAttribute('prefix')?.trim();
        const uri = child.getAttribute('uri')?.trim();
        if (prefix && uri) schema.namespaces.push({ prefix, uri });
        break;
      }
      case 'let': {
        const l = parseLet(child);
        if (l) schema.lets.push(l);
        break;
      }
      case 'phase': {
        const phase = parsePhase(child);
        if (phase) schema.phases.push(phase);
        break;
      }
      case 'pattern':
        schema.patterns.push(parsePattern(child));
        break;
      case 'include': {
        const href = child.getAttribute('href')?.trim();
        if (!href) break;
        const resolved = path.isAbsolute(href) ? path.normalize(href) : path.resolve(baseDir, href);
        const key = resolved.toLowerCase();
        if (visited.has(key) || !fs.existsSync(resolved)) break;
        visited.add(key);
        try {
          const incXml = fs.readFileSync(resolved, 'utf-8');
          const built = buildSlimdomWithProvenance(incXml);
          if (built.ok && built.value.document.documentElement) {
            const incRoot = built.value.document.documentElement;
            if (isSchEl(incRoot, 'pattern')) {
              schema.patterns.push(parsePattern(incRoot));
            } else if (isSchEl(incRoot, 'rule')) {
              schema.patterns.push({ abstract: false, lets: [], rules: [parseRule(incRoot)] });
            } else if (isSchEl(incRoot, 'phase')) {
              const p = parsePhase(incRoot);
              if (p) schema.phases.push(p);
            } else {
              collectElementNodes(incRoot, path.dirname(resolved), visited, schema);
            }
          }
        } catch {
          // Ignore unreadable included Schematron fragment safely
        }
        break;
      }
    }
  }
}

/**
 * Parses an ISO Schematron (`.sch`) document string into an executable AST,
 * resolving `<sch:include>` directives relative to `sourceFile` with a cycle guard.
 */
export function parseSchematronXml(
  xmlContent: string,
  sourceFile: string,
): { ok: true; schema: SchematronSchema } | { ok: false; error: string } {
  const built = buildSlimdomWithProvenance(xmlContent);
  if (!built.ok) {
    return {
      ok: false,
      error: `Schematron parse error (line ${built.error.line}, col ${built.error.column}): ${built.error.error}`,
    };
  }
  const root = built.value.document.documentElement;
  if (!root || !isSchEl(root, 'schema')) {
    return { ok: false, error: 'Root element is not an ISO Schematron <schema>.' };
  }

  const schema: SchematronSchema = {
    title: '',
    queryBinding: (root.getAttribute('queryBinding') || 'xpath2').toLowerCase(),
    defaultPhase: root.getAttribute('defaultPhase')?.trim() || undefined,
    sourceFile,
    namespaces: [],
    lets: [],
    phases: [],
    patterns: [],
  };

  const visited = new Set<string>([path.normalize(sourceFile).toLowerCase()]);
  collectElementNodes(root, path.dirname(sourceFile), visited, schema);
  return { ok: true, schema };
}
