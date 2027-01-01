import { evaluateXPath } from 'fontoxpath';
import * as slimdom from 'slimdom';
import { XPathEvalResponse, XPathMatchItem } from '../shared-protocol/xpath-protocol';
import { buildSlimdomWithProvenance, ParsedXmlDocument } from './xml-slimdom-builder';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const FN_NS = 'http://www.w3.org/2005/xpath-functions';
const XS_NS = 'http://www.w3.org/2001/XMLSchema';
const MAX_SNIPPET_LEN = 320;

const XPATH31_HINT_RE =
  /\b(matches|replace|tokenize|lower-case|upper-case|distinct-values|string-join|avg|min|max|empty|exists|deep-equal|compare|encode-for-uri|abs|round-half-to-even|current-date|current-dateTime|year-from-date|month-from-date|day-from-date|format-number|format-date|ends-with|subsequence|reverse|sort|head|tail|array|map)\s*\(|\b(if\s*\(|for\s+\$|let\s+\$|some\s+\$|every\s+\$|\beq\b|\bne\b|\blt\b|\ble\b|\bgt\b|\bge\b|\binstance\s+of\b|\bcast\s+as\b|\bcastable\s+as\b|=>)/;

/** Detects expressions that clearly require XPath 2.0/3.1 rather than XPath 1.0. */
export function looksLikeXPath31(expression: string): boolean {
  return XPATH31_HINT_RE.test(expression);
}

function isSlimdomNode(val: unknown): val is slimdom.Node {
  return Boolean(val && typeof val === 'object' && 'nodeType' in val);
}

function truncateSnippet(raw: string): string {
  const flat = raw.replace(/\r?\n/g, ' ').trim();
  return flat.length > MAX_SNIPPET_LEN ? `${flat.slice(0, MAX_SNIPPET_LEN - 1)}…` : flat;
}

function nodeToMatchItem(node: slimdom.Node, parsed: ParsedXmlDocument): XPathMatchItem {
  const prov = parsed.provenance.get(node);
  const line = prov?.line ?? 1;
  const column = prov?.column ?? 1;
  const xpath = prov?.canonicalXPath ?? '/';
  const nodeId = prov?.nodeId ?? '/';

  switch (node.nodeType) {
    case 1: {
      const el = node as slimdom.Element;
      const snippet = safeSerialize(el);
      const val = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return {
        kind: 'element',
        nodeId,
        xpath,
        name: el.tagName,
        value: val.length > 200 ? `${val.slice(0, 199)}…` : val,
        xmlSnippet: truncateSnippet(snippet),
        line,
        column,
      };
    }
    case 2: {
      const attr = node as slimdom.Attr;
      return {
        kind: 'attribute',
        nodeId,
        xpath,
        name: attr.name,
        value: attr.value,
        xmlSnippet: `${attr.name}="${attr.value}"`,
        line,
        column,
        attrName: attr.name,
      };
    }
    case 3: {
      const txt = node.nodeValue ?? '';
      return {
        kind: 'text',
        nodeId,
        xpath,
        name: '#text',
        value: txt.trim(),
        xmlSnippet: truncateSnippet(txt),
        line,
        column,
      };
    }
    case 8: {
      const comment = node.nodeValue ?? '';
      return {
        kind: 'comment',
        nodeId,
        xpath,
        name: '#comment',
        value: comment.trim(),
        xmlSnippet: truncateSnippet(`<!--${comment}-->`),
        line,
        column,
      };
    }
    default:
      return {
        kind: 'other',
        nodeId,
        xpath,
        name: node.nodeName,
        value: node.nodeValue ?? '',
        xmlSnippet: truncateSnippet(node.nodeValue ?? ''),
        line,
        column,
      };
  }
}

function safeSerialize(node: slimdom.Node): string {
  try {
    return slimdom.serializeToWellFormedString(node);
  } catch {
    return node.textContent ?? '';
  }
}

function buildNamespaceResolver(
  parsed: ParsedXmlDocument,
  explicitNamespaces?: ReadonlyMap<string, string>,
): (prefix: string | null) => string | null {
  return (prefix: string | null): string | null => {
    const p = prefix ?? '';
    if (explicitNamespaces) {
      if (explicitNamespaces.has(p)) {
        return explicitNamespaces.get(p) ?? null;
      }
      if (p === '' && explicitNamespaces.has('')) {
        return explicitNamespaces.get('') ?? null;
      }
    }
    if (p === '') {
      return parsed.defaultNamespace || null;
    }
    if (p === 'xml') return XML_NS;
    if (p === 'fn') return FN_NS;
    if (p === 'xs') return XS_NS;
    return parsed.namespaces.get(p) ?? null;
  };
}

/**
 * Evaluates an XPath 2.0 / 3.1 expression via `fontoxpath` against XML text,
 * returning results shaped identically to the C++ `document.evaluateXPath` RPC.
 */
export function evaluateXPath31(
  xmlContent: string,
  expression: string,
  maxResults = 500,
  explicitNamespaces?: ReadonlyMap<string, string>,
): XPathEvalResponse {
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
      engineUsed: '3.1',
    };
  }

  const built = buildSlimdomWithProvenance(xmlContent);
  if (!built.ok) {
    return {
      success: false,
      resultType: '',
      scalarValue: '',
      matches: [],
      totalMatches: 0,
      truncated: false,
      error: `XML parse error (line ${built.error.line}, col ${built.error.column}): ${built.error.error}`,
      engineUsed: '3.1',
    };
  }

  const parsed = built.value;
  try {
    const raw = evaluateXPath(trimmed, parsed.document, undefined, undefined, evaluateXPath.ALL_RESULTS_TYPE, {
      namespaceResolver: buildNamespaceResolver(parsed, explicitNamespaces),
      language: evaluateXPath.XPATH_3_1_LANGUAGE,
    }) as unknown[];

    const items = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
    if (items.length === 0) {
      return {
        success: true,
        resultType: 'nodeset',
        scalarValue: '',
        matches: [],
        totalMatches: 0,
        truncated: false,
        error: '',
        engineUsed: '3.1',
      };
    }

    const allNodes = items.every(isSlimdomNode);
    if (allNodes) {
      const sliced = items.slice(0, maxResults);
      return {
        success: true,
        resultType: 'nodeset',
        scalarValue: '',
        matches: sliced.map((n) => nodeToMatchItem(n, parsed)),
        totalMatches: items.length,
        truncated: items.length > maxResults,
        error: '',
        engineUsed: '3.1',
      };
    }

    if (items.length === 1 && !isSlimdomNode(items[0])) {
      const v = items[0];
      const resultType: 'string' | 'number' | 'boolean' =
        typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : 'string';
      return {
        success: true,
        resultType,
        scalarValue: String(v),
        matches: [],
        totalMatches: 1,
        truncated: false,
        error: '',
        engineUsed: '3.1',
      };
    }

    // Sequence of atomic values (or mixed nodes + atomics), e.g. distinct-values(//geoDatum)
    const sliced = items.slice(0, maxResults);
    const scalarItems: string[] = [];
    const matches: XPathMatchItem[] = sliced.map((item, idx) => {
      if (isSlimdomNode(item)) {
        return nodeToMatchItem(item, parsed);
      }
      const text = String(item);
      scalarItems.push(text);
      return {
        kind: 'other',
        nodeId: '',
        xpath: `[${idx + 1}]`,
        name: typeof item,
        value: text,
        xmlSnippet: text,
        line: 1,
        column: 1,
      };
    });

    return {
      success: true,
      resultType: 'nodeset',
      scalarValue: '',
      matches,
      totalMatches: items.length,
      truncated: items.length > maxResults,
      error: '',
      engineUsed: '3.1',
      scalarItems,
    };
  } catch (err) {
    return {
      success: false,
      resultType: '',
      scalarValue: '',
      matches: [],
      totalMatches: 0,
      truncated: false,
      error: err instanceof Error ? err.message : String(err),
      engineUsed: '3.1',
    };
  }
}
