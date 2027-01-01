import { evaluateXPath, evaluateXPathToBoolean } from 'fontoxpath';
import * as slimdom from 'slimdom';
import { EngineClient } from '../engine/engine-client';
import { Diagnostic as EngineDiagnostic } from '../engine/types';
import { buildSlimdomWithProvenance, ParsedXmlDocument } from '../xpath/xml-slimdom-builder';

export interface Xsd11AssertionEntry {
  test: string;
  xpath_default_namespace?: string;
  documentation?: string;
  source_file?: string;
  source_line?: number;
}

export interface Xsd11TypeAssertions {
  type_name: string;
  is_simple: boolean;
  target_elements: string[];
  assertions: Xsd11AssertionEntry[];
}

export interface Xsd11ElementAlternatives {
  element_name: string;
  alternatives: Array<{
    test: string;
    type_name: string;
    xpath_default_namespace?: string;
  }>;
}

export interface Xsd11Metadata {
  // eslint-disable-next-line @typescript-eslint/naming-convention
  is_xsd11: boolean;
  default_open_content_mode: string;
  type_assertions: Xsd11TypeAssertions[];
  element_alternatives: Xsd11ElementAlternatives[];
}

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const FN_NS = 'http://www.w3.org/2005/xpath-functions';
const XS_NS = 'http://www.w3.org/2001/XMLSchema';

const metadataCache = new Map<string, Xsd11Metadata>();

function makeNsResolver(
  parsed: ParsedXmlDocument,
  defaultOverride?: string,
): (prefix: string | null) => string | null {
  return (prefix: string | null): string | null => {
    const p = prefix ?? '';
    if (p === '') {
      if (defaultOverride === '##targetNamespace') return parsed.defaultNamespace || null;
      if (defaultOverride === '##local') return null;
      if (defaultOverride) return defaultOverride;
      return parsed.defaultNamespace || null;
    }
    if (p === 'xml') return XML_NS;
    if (p === 'fn') return FN_NS;
    if (p === 'xs') return XS_NS;
    return parsed.namespaces.get(p) ?? null;
  };
}

function collectElementsByLocalName(root: slimdom.Element, targetName: string): slimdom.Element[] {
  const found: slimdom.Element[] = [];
  const walk = (el: slimdom.Element): void => {
    if (el.localName === targetName) found.push(el);
    for (let i = 0; i < el.childNodes.length; i++) {
      const ch = el.childNodes[i];
      if (ch.nodeType === 1) walk(ch as slimdom.Element);
    }
  };
  walk(root);
  return found;
}

function coerceAtomicValue(text: string): string | number {
  const trimmed = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return trimmed;
}

function runAssertionsOnElement(
  el: slimdom.Element,
  group: Xsd11TypeAssertions,
  parsed: ParsedXmlDocument,
  diagnostics: EngineDiagnostic[],
  evaluated: Set<string>,
): void {
  const prov = parsed.provenance.get(el);
  const evalKey = `${prov?.canonicalXPath ?? el.localName}::${group.type_name}`;
  if (evaluated.has(evalKey)) return;
  evaluated.add(evalKey);

  const vars = group.is_simple ? { value: coerceAtomicValue(el.textContent ?? '') } : undefined;
  for (const assertion of group.assertions) {
    if (!assertion.test.trim()) continue;
    const nsResolver = makeNsResolver(parsed, assertion.xpath_default_namespace);
    try {
      const ok = evaluateXPathToBoolean(assertion.test, el, undefined, vars, {
        namespaceResolver: nsResolver,
        language: evaluateXPath.XPATH_3_1_LANGUAGE,
      });
      if (!ok) {
        const docHint = assertion.documentation?.trim();
        diagnostics.push({
          line: prov?.line ?? 1,
          column: prov?.column ?? 1,
          severity: 'error',
          message: docHint
            ? `[XSD 1.1 assert] ${docHint} (${assertion.test})`
            : `[XSD 1.1 assert] Assertion failed on <${el.localName}>: ${assertion.test}`,
          element_path: prov?.canonicalXPath ?? '/',
        });
      }
    } catch (err) {
      diagnostics.push({
        line: prov?.line ?? 1,
        column: prov?.column ?? 1,
        severity: 'warning',
        message: `[XSD 1.1 assert] Could not evaluate "${assertion.test}": ${err instanceof Error ? err.message : String(err)}`,
        element_path: prov?.canonicalXPath ?? '/',
      });
    }
  }
}

/**
 * Evaluates XSD 1.1 `<xs:assert>`, `<xs:assertion>`, and `<xs:alternative>` test
 * expressions against XML content using `fontoxpath`.
 */
export function evaluateXsd11Assertions(
  xmlContent: string,
  metadata: Xsd11Metadata,
): EngineDiagnostic[] {
  if (!metadata.is_xsd11 || metadata.type_assertions.length === 0) return [];
  const built = buildSlimdomWithProvenance(xmlContent);
  if (!built.ok) return [];
  const parsed = built.value;
  const root = parsed.document.documentElement;
  if (!root) return [];
  const diagnostics: EngineDiagnostic[] = [];
  const evaluated = new Set<string>();
  const assertionsByType = new Map<string, Xsd11TypeAssertions>();

  for (const group of metadata.type_assertions) {
    assertionsByType.set(group.type_name, group);
    const targets =
      group.target_elements.length > 0 ? group.target_elements : [group.type_name];
    const seenNodes = new Set<slimdom.Element>();
    for (const targetName of targets) {
      for (const el of collectElementsByLocalName(root, targetName)) {
        if (!seenNodes.has(el)) {
          seenNodes.add(el);
          runAssertionsOnElement(el, group, parsed, diagnostics, evaluated);
        }
      }
    }
  }

  for (const entry of metadata.element_alternatives) {
    const matchedElements = collectElementsByLocalName(root, entry.element_name);
    for (const el of matchedElements) {
      for (const alt of entry.alternatives) {
        const testExpr = alt.test.trim();
        let matches = testExpr.length === 0;
        if (!matches) {
          try {
            matches = evaluateXPathToBoolean(testExpr, el, undefined, undefined, {
              namespaceResolver: makeNsResolver(parsed, alt.xpath_default_namespace),
              language: evaluateXPath.XPATH_3_1_LANGUAGE,
            });
          } catch {
            matches = false;
          }
        }
        if (matches) {
          const altGroup = assertionsByType.get(alt.type_name);
          if (altGroup) {
            runAssertionsOnElement(el, altGroup, parsed, diagnostics, evaluated);
          }
          break;
        }
      }
    }
  }

  return diagnostics;
}

/** Fetches (with cache) XSD 1.1 metadata from the C++ engine and runs assertions. */
export async function validateXsd11ForDocument(
  engineClient: EngineClient,
  schemaId: string,
  xmlContent: string,
): Promise<EngineDiagnostic[]> {
  if (!engineClient.isReady() || !schemaId) return [];
  let meta = metadataCache.get(schemaId);
  if (!meta) {
    try {
      meta = (await engineClient.sendRequest(
        'schema.getXsd11Metadata',
        { schema_id: schemaId },
        5000,
      )) as Xsd11Metadata;
      metadataCache.set(schemaId, meta);
    } catch {
      return [];
    }
  }
  if (!meta?.is_xsd11) return [];
  return evaluateXsd11Assertions(xmlContent, meta);
}

export function clearXsd11MetadataCache(): void {
  metadataCache.clear();
}
