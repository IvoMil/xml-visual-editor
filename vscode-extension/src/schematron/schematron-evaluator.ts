import { evaluateXPath, evaluateXPathToBoolean, evaluateXPathToString } from 'fontoxpath';
import * as slimdom from 'slimdom';
import { buildSlimdomWithProvenance, ParsedXmlDocument } from '../xpath/xml-slimdom-builder';
import {
  SchematronAssertion,
  SchematronDiagnostic,
  SchematronLet,
  SchematronRule,
  SchematronSchema,
} from './schematron-types';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const FN_NS = 'http://www.w3.org/2005/xpath-functions';
const XS_NS = 'http://www.w3.org/2001/XMLSchema';

function buildNsResolver(
  parsed: ParsedXmlDocument,
  schema: SchematronSchema,
): (prefix: string | null) => string | null {
  const nsMap = new Map<string, string>();
  for (const ns of schema.namespaces) {
    nsMap.set(ns.prefix, ns.uri);
  }
  return (prefix: string | null): string | null => {
    const p = prefix ?? '';
    if (nsMap.has(p)) return nsMap.get(p) ?? null;
    if (p === '') return parsed.defaultNamespace || null;
    if (p === 'xml') return XML_NS;
    if (p === 'fn') return FN_NS;
    if (p === 'xs') return XS_NS;
    return parsed.namespaces.get(p) ?? null;
  };
}

function mapRoleToSeverity(
  role: string | undefined,
  kind: 'assert' | 'report',
): 'error' | 'warning' | 'info' | 'hint' {
  switch ((role ?? '').toLowerCase()) {
    case 'fatal':
    case 'error':
      return 'error';
    case 'warn':
    case 'warning':
      return 'warning';
    case 'info':
    case 'information':
    case 'advice':
      return 'info';
    case 'hint':
      return 'hint';
    default:
      return kind === 'assert' ? 'error' : 'info';
  }
}

function evalLetBindings(
  lets: readonly SchematronLet[],
  contextNode: slimdom.Node,
  baseVars: Readonly<Record<string, unknown>>,
  nsResolver: (prefix: string | null) => string | null,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...baseVars };
  for (const l of lets) {
    try {
      const val = evaluateXPath(l.value, contextNode, undefined, next, evaluateXPath.ALL_RESULTS_TYPE, {
        namespaceResolver: nsResolver,
        language: evaluateXPath.XPATH_3_1_LANGUAGE,
      }) as unknown[];
      next[l.name] = val.length === 1 ? val[0] : val.length === 0 ? '' : val;
    } catch {
      next[l.name] = '';
    }
  }
  return next;
}

function formatMessage(
  assertion: SchematronAssertion,
  contextNode: slimdom.Node,
  vars: Readonly<Record<string, unknown>>,
  nsResolver: (prefix: string | null) => string | null,
): string {
  const chunks: string[] = [];
  for (const part of assertion.messageParts) {
    if (part.kind === 'text') {
      chunks.push(part.text);
    } else if (part.kind === 'name') {
      if (part.path) {
        try {
          chunks.push(
            evaluateXPathToString(`name(${part.path})`, contextNode, undefined, vars, {
              namespaceResolver: nsResolver,
              language: evaluateXPath.XPATH_3_1_LANGUAGE,
            }),
          );
        } catch {
          chunks.push(part.path);
        }
      } else {
        chunks.push(contextNode.nodeName);
      }
    } else if (part.kind === 'value-of') {
      try {
        chunks.push(
          evaluateXPathToString(part.select, contextNode, undefined, vars, {
            namespaceResolver: nsResolver,
            language: evaluateXPath.XPATH_3_1_LANGUAGE,
          }),
        );
      } catch {
        chunks.push('');
      }
    }
  }
  const body = chunks.join('').replace(/\s+/g, ' ').trim();
  const tag = assertion.id ? `[Schematron:${assertion.id}]` : '[Schematron]';
  return body ? `${tag} ${body}` : `${tag} ${assertion.kind === 'assert' ? 'Assertion failed' : 'Report triggered'}: ${assertion.test}`;
}

function expandRuleAssertions(
  rule: SchematronRule,
  abstractRules: ReadonlyMap<string, SchematronRule>,
  visited = new Set<string>(),
): { lets: SchematronLet[]; assertions: SchematronAssertion[] } {
  const lets: SchematronLet[] = [];
  const assertions: SchematronAssertion[] = [];
  for (const extId of rule.extendsIds) {
    if (visited.has(extId)) continue;
    const base = abstractRules.get(extId);
    if (!base) continue;
    visited.add(extId);
    const expanded = expandRuleAssertions(base, abstractRules, visited);
    lets.push(...expanded.lets);
    assertions.push(...expanded.assertions);
  }
  lets.push(...rule.lets);
  assertions.push(...rule.assertions);
  return { lets, assertions };
}

/**
 * Evaluates a parsed ISO Schematron schema against XML content using `fontoxpath`,
 * honoring active phases, `<sch:let>` scopes, first-matching-rule-wins per pattern,
 * abstract rule `<sch:extends>`, `<sch:name/>`, and `<sch:value-of/>`.
 */
export function evaluateSchematron(
  xmlContent: string,
  schema: SchematronSchema,
  phaseOverride?: string,
): SchematronDiagnostic[] {
  const built = buildSlimdomWithProvenance(xmlContent);
  if (!built.ok) return [];
  const parsed = built.value;
  const nsResolver = buildNsResolver(parsed, schema);

  const requestedPhase = (phaseOverride || schema.defaultPhase || '#ALL').trim();
  const phaseObj =
    requestedPhase !== '#ALL' ? schema.phases.find((p) => p.id === requestedPhase) : undefined;
  const activePatternIds = phaseObj ? new Set(phaseObj.activePatterns) : null;

  const abstractRules = new Map<string, SchematronRule>();
  for (const pat of schema.patterns) {
    for (const rule of pat.rules) {
      if (rule.abstract && rule.id) {
        abstractRules.set(rule.id, rule);
      }
    }
  }

  let schemaVars = evalLetBindings(schema.lets, parsed.document, {}, nsResolver);
  if (phaseObj) {
    schemaVars = evalLetBindings(phaseObj.lets, parsed.document, schemaVars, nsResolver);
  }

  const diagnostics: SchematronDiagnostic[] = [];

  for (const pattern of schema.patterns) {
    if (pattern.abstract) continue;
    if (activePatternIds && (!pattern.id || !activePatternIds.has(pattern.id))) continue;

    const patternVars = evalLetBindings(pattern.lets, parsed.document, schemaVars, nsResolver);
    const firedNodes = new Set<slimdom.Node>();

    for (const rule of pattern.rules) {
      if (rule.abstract || !rule.context) continue;
      let contextNodes: slimdom.Node[] = [];
      try {
        const expr = rule.context.startsWith('/') || rule.context.startsWith('(')
          ? rule.context
          : `//${rule.context}`;
        contextNodes = evaluateXPath(expr, parsed.document, undefined, patternVars, evaluateXPath.ALL_RESULTS_TYPE, {
          namespaceResolver: nsResolver,
          language: evaluateXPath.XPATH_3_1_LANGUAGE,
        }).filter((n): n is slimdom.Node => Boolean(n && typeof n === 'object' && 'nodeType' in n));
      } catch (err) {
        diagnostics.push({
          line: 1,
          column: 1,
          severity: 'warning',
          message: `[Schematron] Invalid rule context "${rule.context}": ${err instanceof Error ? err.message : String(err)}`,
          element_path: '/',
          ruleId: rule.id,
          schemaFile: schema.sourceFile,
        });
        continue;
      }

      const expanded = expandRuleAssertions(rule, abstractRules);
      for (const node of contextNodes) {
        if (firedNodes.has(node)) continue; // ISO Schematron: first matching rule wins per pattern
        firedNodes.add(node);

        const ruleVars = evalLetBindings(expanded.lets, node, patternVars, nsResolver);
        const prov = parsed.provenance.get(node);

        for (const assertion of expanded.assertions) {
          let passed = false;
          try {
            passed = evaluateXPathToBoolean(assertion.test, node, undefined, ruleVars, {
              namespaceResolver: nsResolver,
              language: evaluateXPath.XPATH_3_1_LANGUAGE,
            });
          } catch (err) {
            diagnostics.push({
              line: prov?.line ?? 1,
              column: prov?.column ?? 1,
              severity: 'warning',
              message: `[Schematron] Invalid test "${assertion.test}": ${err instanceof Error ? err.message : String(err)}`,
              element_path: prov?.canonicalXPath ?? '/',
              ruleId: assertion.id,
              schemaFile: schema.sourceFile,
            });
            continue;
          }

          const shouldReport = assertion.kind === 'assert' ? !passed : passed;
          if (!shouldReport) continue;

          diagnostics.push({
            line: prov?.line ?? 1,
            column: prov?.column ?? 1,
            severity: mapRoleToSeverity(assertion.role, assertion.kind),
            message: formatMessage(assertion, node, ruleVars, nsResolver),
            element_path: prov?.canonicalXPath ?? '/',
            ruleId: assertion.id,
            schemaFile: schema.sourceFile,
          });
        }
      }
    }
  }

  return diagnostics;
}
