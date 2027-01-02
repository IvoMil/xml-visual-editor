import type {
  SchemaCompositorNode,
  SchemaElementNode,
  SchemaListEntry,
  SchemaOverview,
} from '../shared-protocol/schema-viewer-protocol';
import {
  buildSuggestedHtmlFilename,
  type HtmlDocsPartialContext,
} from '../shared-protocol/html-docs-dialog-protocol';
import {
  getDiagramThemePalette,
  type ResolvedDiagramThemeId,
} from './model/diagram-theme-palette';
import { buildSvgThemeCss, renderStaticSchemaSvg } from './xsd-html-svg';

export { buildSuggestedHtmlFilename };
export type PartialExportContext = HtmlDocsPartialContext;

export interface HtmlDocExportOptions {
  includeDiagrams: boolean;
  includeChildDiagrams: boolean;
  diagramTheme: ResolvedDiagramThemeId;
  scope: 'full' | 'subtree';
  layoutDensity?: 'comfortable' | 'compact';
  parentXPath?: string;
  sourceSchemaFile?: string;
  sourceSchemaLine?: number;
}

function esc(text: string | undefined): string {
  return (text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^0-9a-z]+/g, '-').replace(/^-|-$/g, '');
}

function formatCard(minOccurs: number, maxOccurs: number | null): string {
  return `${minOccurs}..${maxOccurs === null ? '\u221e' : String(maxOccurs)}`;
}

export function collectDirectChildElements(node: SchemaElementNode): SchemaElementNode[] {
  const out: SchemaElementNode[] = [];
  const walk = (comp: SchemaCompositorNode): void => {
    for (const ch of comp.children) {
      if (ch.itemKind === 'element') out.push(ch.element);
      else walk(ch.compositor);
    }
  };
  if (node.compositor) walk(node.compositor);
  return out;
}

function renderTocNode(node: SchemaElementNode, pathPrefix: string, depth: number): string {
  const curPath = pathPrefix ? `${pathPrefix}-${slug(node.name)}` : slug(node.name);
  const anchor = `element-${curPath}`;
  const children = collectDirectChildElements(node);
  const label = depth === 1 ? `<strong>${esc(node.name)}</strong>` : esc(node.name);
  if (children.length === 0) {
    return `<li><a href="#${anchor}" data-search="${esc(node.name).toLowerCase()}">${label}</a></li>`;
  }
  const openAttr = depth <= 2 ? ' open' : '';
  const childLis = children.map((c) => renderTocNode(c, curPath, depth + 1)).join('\n');
  return `<li><details${openAttr}><summary><a href="#${anchor}" data-search="${esc(node.name).toLowerCase()}">${label}</a></summary><ul>${childLis}</ul></details></li>`;
}

interface DocumentedTypeTarget {
  anchor: string;
  elementName: string;
}

function stripPrefix(name: string | undefined): string {
  if (!name) return '';
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

function selectComponentsForExport(
  overview: SchemaOverview,
  rootNode: SchemaElementNode,
  scope: 'full' | 'subtree',
): SchemaListEntry[] {
  const allEntries = overview.listEntries ?? [];
  if (scope !== 'subtree') return allEntries;

  const referencedTypes = new Map<string, { kind: 'complexType' | 'simpleType'; source?: SchemaElementNode['source'] }>();
  const referencedNames = new Set<string>();
  const walk = (n: SchemaElementNode): void => {
    referencedNames.add(stripPrefix(n.name));
    const tn = stripPrefix(n.typeName);
    if (tn && !referencedTypes.has(tn) && !/^(string|boolean|decimal|float|double|integer|int|long|short|byte|date|time|dateTime|anyURI|ID|NCName|NMTOKEN|normalizedString|token|positiveInteger|nonNegativeInteger|unsignedInt|hexBinary|base64Binary)$/.test(tn)) {
      const isComplex = !n.isSimpleContent && (n.hasChildren || Boolean(n.compositor) || (n.attributes?.length ?? 0) > 0);
      referencedTypes.set(tn, { kind: isComplex ? 'complexType' : 'simpleType', source: n.source });
    }
    for (const a of n.attributes ?? []) {
      const at = stripPrefix(a.type);
      if (at && !referencedTypes.has(at) && !/^(string|boolean|decimal|float|double|integer|int|long|date|time|dateTime|anyURI|ID|NCName|token)$/.test(at)) {
        referencedTypes.set(at, { kind: 'simpleType' });
      }
    }
    for (const ch of collectDirectChildElements(n)) walk(ch);
  };
  walk(rootNode);

  const matched = allEntries.filter(
    (e) => referencedTypes.has(stripPrefix(e.name)) || referencedNames.has(stripPrefix(e.name)),
  );
  const seen = new Set(matched.map((e) => stripPrefix(e.name)));
  for (const [typeName, info] of referencedTypes) {
    if (seen.has(typeName)) continue;
    matched.push({
      id: `${info.kind === 'complexType' ? 'ct' : 'st'}:${typeName}`,
      name: typeName,
      kind: info.kind,
      source: info.source,
    });
  }
  return matched;
}

function renderElementSection(
  node: SchemaElementNode,
  pathPrefix: string,
  level: number,
  options: HtmlDocExportOptions,
  documentedTypes: Map<string, DocumentedTypeTarget>,
): string {
  const curPath = pathPrefix ? `${pathPrefix}-${slug(node.name)}` : slug(node.name);
  const anchor = `element-${curPath}`;
  const levelClass = `level-${Math.min(level, 5)}`;
  const openAttr = level <= 2 ? ' open' : '';
  const isReq = node.minOccurs > 0;
  const card = formatCard(node.minOccurs, node.maxOccurs);
  const typeAnchor = node.typeName ? `type-${slug(node.typeName)}` : '';
  const children = collectDirectChildElements(node);

  // Deduplicate repeated complex types across the exported tree
  const isComplexNamed =
    Boolean(node.typeName) && !node.isSimpleContent && (children.length > 0 || node.hasChildren);
  const existingDef =
    level > 1 && isComplexNamed && node.typeName ? documentedTypes.get(node.typeName) : undefined;
  const alreadyDocumented = Boolean(existingDef);
  const isFirstComplexDef = Boolean(isComplexNamed && node.typeName && !documentedTypes.has(node.typeName));
  if (isFirstComplexDef && node.typeName) {
    documentedTypes.set(node.typeName, { anchor, elementName: node.name });
  }

  const srcBadge = node.source
    ? ` &nbsp;&middot;&nbsp; Source: <code>${esc(node.source.file)}:${node.source.line}</code>`
    : '';

  const enums = node.facets?.enumerations;
  const enumHtml =
    enums && enums.length > 0
      ? `<p class="allowed-values"><em>Allowed values: ${esc(enums.join(', '))}</em></p>`
      : '';

  const showDiagram =
    options.includeDiagrams &&
    !alreadyDocumented &&
    (children.length > 0 || (node.attributes && node.attributes.length > 0)) &&
    (level === 1 || options.includeChildDiagrams);

  const diagramHtml = showDiagram
    ? `<div class="diagram"><div class="diagram-box">${renderStaticSchemaSvg(node, false, false)}${renderStaticSchemaSvg(node, false, true)}</div><div class="diagram-caption">Structure diagram for ${esc(node.name)}</div></div>`
    : '';

  const attrsHtml =
    !alreadyDocumented && node.attributes && node.attributes.length > 0
      ? `<div class="attr-section"><div class="attr-section-title">Attributes:</div><ul class="attr-list">${node.attributes
          .map(
            (a) =>
              `<li><span class="attr-name">${esc(a.name)}</span> <span class="attr-meta">(<code>${esc(a.type || 'string')}</code>, ${esc(a.use)})</span>${a.documentation ? ` &mdash; ${esc(a.documentation)}` : ''}</li>`,
          )
          .join('')}</ul></div>`
      : '';

  const refNoticeHtml = existingDef
    ? `<div class="ref-notice">This element's structure is documented under <a class="ref-jump-link" href="#${existingDef.anchor}"><strong>${esc(existingDef.elementName)}</strong> (<code>${esc(node.typeName)}</code>)</a>.</div>`
    : '';

  const childrenHtml =
    !alreadyDocumented && children.length > 0
      ? `<div class="children-container">${children
          .map((c) => renderElementSection(c, curPath, level + 1, options, documentedTypes))
          .join('\n')}</div>`
      : '';

  return `<div class="element-item ${levelClass}" id="${anchor}" data-level="${level}">
  ${isFirstComplexDef && typeAnchor ? `<a id="${typeAnchor}" class="type-anchor"></a>` : ''}
  <details${openAttr}>
    <summary><span class="element-name">${esc(node.name)}</span></summary>
    <div class="meta-line">
      ${node.typeName ? `Type: <code>${esc(node.typeName)}</code> &nbsp;&middot;&nbsp;` : ''}
      Cardinality: <code>${esc(card)}</code>
      <span class="badge ${isReq ? 'badge-required' : 'badge-optional'}">${isReq ? 'Required' : 'Optional'}</span>
      ${srcBadge}
    </div>
    ${node.documentation ? `<p class="doc-text">${esc(node.documentation)}</p>` : ''}
    ${enumHtml}
    ${diagramHtml}
    ${attrsHtml}
    ${refNoticeHtml}
    ${childrenHtml}
  </details>
</div>`;
}

function renderComponentRow(
  entry: SchemaListEntry,
  documentedTypes: Map<string, DocumentedTypeTarget>,
): string {
  const anchor = `comp-${entry.kind}-${slug(entry.name)}`;
  const src = entry.source ? `${entry.source.file}:${entry.source.line}` : '';
  const docTarget = documentedTypes.get(stripPrefix(entry.name));
  const jumpLink = docTarget
    ? `<a class="comp-jump" href="#${docTarget.anchor}">View in ${esc(docTarget.elementName)} &rarr;</a>`
    : '';
  return `<div class="comp-card" id="${anchor}" data-search="${esc(`${entry.name} ${entry.kind} ${entry.typeName ?? ''} ${entry.documentation ?? ''}`).toLowerCase()}">
  <div class="comp-head">
    <span class="kind-pill kind-${esc(entry.kind)}">${esc(entry.kind)}</span>
    <strong>${esc(entry.name)}</strong>
    ${entry.typeName ? `<code class="comp-type">${esc(entry.typeName)}</code>` : ''}
    ${jumpLink}
    ${src ? `<span class="comp-src">${esc(src)}</span>` : ''}
  </div>
  ${entry.documentation ? `<p class="doc-text">${esc(entry.documentation)}</p>` : ''}
</div>`;
}

/**
 * Pure generator producing a 100% self-contained offline HTML schema documentation
 * page with left sticky sidebar (Document Outline first, Components Overview
 * below it), Expand All / Collapse All / Expand to Level 2 buttons, optional partial-subtree
 * parent XPath context, and embedded themed SVG diagrams.
 */
export function renderStandaloneXsdHtml(
  overview: SchemaOverview,
  rootNode: SchemaElementNode,
  options: HtmlDocExportOptions,
): string {
  const palette = getDiagramThemePalette(options.diagramTheme);
  const density = options.layoutDensity === 'compact' ? 'compact' : 'comfortable';
  const entries = selectComponentsForExport(overview, rootNode, options.scope);
  const generatedAt = new Date().toISOString().slice(0, 10);
  const pageTitle =
    options.scope === 'subtree'
      ? `${rootNode.name} (${overview.title}) — Schema Documentation`
      : `${overview.title} — Schema Documentation`;

  const outlineHtml = renderTocNode(rootNode, '', 1);
  const compSidebarHtml = entries
    .map(
      (e) =>
        `<li><a class="comp-nav-link" href="#comp-${e.kind}-${slug(e.name)}" data-search="${esc(`${e.name} ${e.kind}`).toLowerCase()}"><span class="kind-dot kind-${esc(e.kind)}"></span>${esc(e.name)}</a></li>`,
    )
    .join('\n');

  const documentedTypes = new Map<string, DocumentedTypeTarget>();
  const bodyTreeHtml = renderElementSection(rootNode, '', 1, options, documentedTypes);
  const componentsSectionHtml = entries.map((e) => renderComponentRow(e, documentedTypes)).join('\n');
  const filesList = (overview.files ?? []).map((f) => `<code>${esc(f)}</code>`).join(' ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(pageTitle)}</title>
<style>
  :root {
    --page-bg: ${palette.pageBg}; --sidebar-bg: ${palette.sidebarBg}; --card-bg: ${palette.cardBg};
    --border-color: ${palette.borderColor}; --text-color: ${palette.textColor}; --text-muted: ${palette.textMuted};
    --secondary-color: ${palette.headingColor}; --link-color: ${palette.linkColor}; --bg-light: ${palette.codeBg};
    --btn-bg: ${palette.btnBg}; --btn-hover: ${palette.btnHoverBg};
    --bg-warning: ${palette.warnBg}; --border-warning: ${palette.warnBorder};
    --req-bg: ${palette.reqBadgeBg}; --req-fg: ${palette.reqBadgeFg};
    --opt-bg: ${palette.optBadgeBg}; --opt-fg: ${palette.optBadgeFg};
    --enum-color: ${palette.enumColor};
    --indent-1: ${palette.isDark ? '#4FC1FF' : '#0052CC'}; --indent-2: #36B37E; --indent-3: #FF5630; --indent-4: #6554C0;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; color: var(--text-color); background: var(--page-bg); display: flex; min-height: 100vh; }
  aside.sidebar { width: 280px; flex-shrink: 0; background: var(--sidebar-bg); border-right: 1px solid var(--border-color); padding: 14px; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
  #toc-filter { width: 100%; padding: 6px 8px; border: 1px solid var(--border-color); border-radius: 4px; margin-bottom: 12px; font-size: 13px; background: var(--page-bg); color: var(--text-color); }
  .sidebar-section { margin-bottom: 16px; }
  .sidebar-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); font-weight: 700; margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid var(--border-color); }
  .toc ul { list-style-type: disc; margin: 0; padding-left: 16px; font-size: 13px; }
  .toc ul ul { list-style-type: circle; }
  .toc ul ul ul { list-style-type: square; }
  .toc li { margin: 2px 0; }
  .toc details summary { cursor: pointer; list-style: none; }
  .toc details summary::-webkit-details-marker { display: none; }
  .toc details summary::before { content: "\\25B6 "; font-size: 0.68em; color: var(--text-muted); }
  .toc details[open] summary::before { content: "\\25BC "; }
  .comp-nav { list-style: none; margin: 0; padding: 0; font-size: 12.5px; }
  .comp-nav-link { display: flex; align-items: center; gap: 6px; padding: 3px 4px; border-radius: 3px; color: var(--text-color); }
  .comp-nav-link:hover { background: var(--btn-hover); text-decoration: none; }
  .kind-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: #64748b; }
  main { flex: 1; min-width: 0; max-width: 1140px; padding: 20px 28px; }
  h1 { font-size: 1.75em; color: var(--secondary-color); margin: 0 0 10px; }
  h2 { font-size: 1.3em; color: var(--secondary-color); margin: 24px 0 10px; border-bottom: 1px solid var(--border-color); padding-bottom: 5px; }
  a { color: var(--link-color); text-decoration: none; }
  a:hover { text-decoration: underline; }
  code { font-family: Consolas, 'Liberation Mono', monospace; background: var(--bg-light); color: var(--text-color); padding: 1px 4px; border-radius: 3px; font-size: 0.88em; border: 1px solid var(--border-color); }
  .schema-info { border-collapse: collapse; margin: 8px 0 16px; font-size: 0.92em; }
  .schema-info td { padding: 3px 12px 3px 0; vertical-align: top; }
  .schema-info td:first-child { font-weight: 600; color: var(--text-muted); min-width: 135px; }
  .controls { margin: 12px 0; display: flex; flex-wrap: wrap; gap: 8px; }
  .controls button { background: var(--btn-bg); border: 1px solid var(--border-color); padding: 5px 11px; border-radius: 3px; cursor: pointer; font-size: 12.5px; color: var(--text-color); }
  .controls button:hover { background: var(--btn-hover); }
  .element-item { margin: 8px 0; padding: 8px 10px 8px 12px; border-left: 3px solid var(--border-color); background: var(--card-bg); border-radius: 0 4px 4px 0; }
  .element-item.level-1 { border-left-color: var(--indent-1); margin-left: 0; }
  .element-item.level-2 { border-left-color: var(--indent-2); margin-left: 14px; }
  .element-item.level-3 { border-left-color: var(--indent-3); margin-left: 28px; }
  .element-item.level-4 { border-left-color: var(--indent-4); margin-left: 42px; }
  .element-item.level-5 { border-left-color: var(--text-muted); margin-left: 56px; }
  .element-item details > summary { cursor: pointer; list-style: none; font-weight: 600; font-size: 1.04em; color: var(--secondary-color); padding: 2px 0; }
  .element-item details > summary::-webkit-details-marker { display: none; }
  .element-item details > summary::before { content: "\\25B6"; display: inline-block; width: 14px; font-size: 0.72em; color: var(--text-muted); }
  .element-item details[open] > summary::before { content: "\\25BC"; }
  .meta-line { font-size: 0.85em; color: var(--text-muted); margin: 2px 0 5px 18px; }
  .badge { display: inline-block; padding: 0 6px; border-radius: 3px; font-size: 0.82em; font-weight: 600; margin-left: 6px; }
  .badge-required { background: var(--req-bg); color: var(--req-fg); }
  .badge-optional { background: var(--opt-bg); color: var(--opt-fg); }
  .doc-text { margin: 4px 0 6px 18px; font-size: 0.94em; }
  .allowed-values { font-size: 0.86em; color: var(--enum-color); margin: 2px 0 4px 18px; }
  .ref-notice { background: var(--bg-warning); border-left: 3px solid var(--border-warning); padding: 6px 10px; margin: 5px 0 5px 18px; font-style: italic; font-size: 0.9em; }
  .xve-jump-highlight { outline: 2px solid var(--link-color); outline-offset: 2px; box-shadow: 0 0 0 4px rgba(0, 106, 177, 0.22); transition: box-shadow 0.35s ease, outline-color 0.35s ease; }
  .attr-section { margin: 6px 0 6px 18px; }
  .attr-section-title { font-weight: 600; font-size: 0.9em; color: var(--text-muted); margin-bottom: 3px; }
  .attr-list { margin: 0; padding-left: 18px; font-size: 0.9em; }
  .attr-name { font-weight: 600; }
  .attr-meta { color: var(--text-muted); }
  .diagram { margin: 8px 0 8px 18px; }
  .diagram-caption { color: var(--text-muted); font-size: 0.8em; margin-top: 3px; }
  .comp-card { border: 1px solid var(--border-color); border-radius: 4px; padding: 8px 12px; margin-bottom: 8px; background: var(--card-bg); }
  .comp-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
  .comp-src { margin-left: auto; font-size: 11.5px; font-family: Consolas, monospace; color: var(--text-muted); }
  .kind-pill { font-size: 10px; text-transform: uppercase; font-weight: 700; padding: 1px 6px; border-radius: 3px; color: #fff; background: #475569; }
  .kind-element, .kind-dot.kind-element { background: #0052CC; }
  .kind-complexType, .kind-dot.kind-complexType { background: #6554C0; }
  .kind-simpleType, .kind-dot.kind-simpleType { background: #00875A; }
  .kind-group, .kind-dot.kind-group { background: #B45309; }
  .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--border-color); color: var(--text-muted); font-size: 0.85em; }
  .hidden { display: none !important; }
  body[data-density="compact"] { font-size: 13px; line-height: 1.32; }
  body[data-density="compact"] aside.sidebar { padding: 10px; }
  body[data-density="compact"] #toc-filter { padding: 4px 7px; margin-bottom: 8px; }
  body[data-density="compact"] .sidebar-section { margin-bottom: 10px; }
  body[data-density="compact"] .toc li { margin: 0; line-height: 1.28; }
  body[data-density="compact"] .comp-nav-link { padding: 1px 4px; }
  body[data-density="compact"] main { padding: 12px 18px; }
  body[data-density="compact"] h1 { font-size: 1.48em; margin: 0 0 6px; }
  body[data-density="compact"] h2 { font-size: 1.18em; margin: 14px 0 6px; padding-bottom: 3px; }
  body[data-density="compact"] .schema-info { margin: 4px 0 8px; }
  body[data-density="compact"] .schema-info td { padding: 1px 10px 1px 0; }
  body[data-density="compact"] .controls { margin: 6px 0 8px; gap: 6px; }
  body[data-density="compact"] .controls button { padding: 3px 9px; font-size: 12px; }
  body[data-density="compact"] .element-item { margin: 3px 0; padding: 4px 8px 4px 10px; }
  body[data-density="compact"] .element-item details > summary { padding: 0; font-size: 0.98em; }
  body[data-density="compact"] .meta-line { margin: 1px 0 2px 16px; font-size: 0.82em; }
  body[data-density="compact"] .doc-text, body[data-density="compact"] .allowed-values { margin: 1px 0 2px 16px; font-size: 0.9em; line-height: 1.3; }
  body[data-density="compact"] .ref-notice { padding: 3px 8px; margin: 2px 0 2px 16px; }
  body[data-density="compact"] .attr-section, body[data-density="compact"] .diagram { margin: 3px 0 3px 16px; }
  body[data-density="compact"] .attr-section-title { margin-bottom: 1px; }
  body[data-density="compact"] .comp-card { padding: 4px 9px; margin-bottom: 4px; }
  body[data-density="compact"] .footer { margin-top: 14px; padding-top: 8px; }
  ${buildSvgThemeCss(palette)}
  @media print { aside.sidebar, .controls { display: none; } main { padding: 0; max-width: none; } }
</style>
</head>
<body data-density="${density}">
<aside class="sidebar">
  <input id="toc-filter" type="search" placeholder="Filter outline & components..." />
  <div class="sidebar-section">
    <div class="sidebar-title">Document Outline</div>
    <nav class="toc"><ul>${outlineHtml}</ul></nav>
  </div>
  ${
    entries.length > 0
      ? `<div class="sidebar-section">
    <div class="sidebar-title">Components Overview (${entries.length})</div>
    <ul class="comp-nav">${compSidebarHtml}</ul>
  </div>`
      : ''
  }
</aside>
<main>
  <h1 id="top">${esc(options.scope === 'subtree' ? `${rootNode.name} — Subtree Documentation` : `${overview.title} Schema Documentation`)}</h1>
  <table class="schema-info">
    ${options.scope === 'subtree' && options.parentXPath ? `<tr><td>Parent Schema XPath</td><td><code>${esc(options.parentXPath)}</code></td></tr>` : ''}
    ${options.sourceSchemaFile ? `<tr><td>Definition Source</td><td><code>${esc(options.sourceSchemaFile)}${options.sourceSchemaLine ? `:${options.sourceSchemaLine}` : ''}</code></td></tr>` : ''}
    ${overview.targetNamespace ? `<tr><td>Target Namespace</td><td><code>${esc(overview.targetNamespace)}</code></td></tr>` : ''}
    ${filesList ? `<tr><td>Schema Files</td><td>${filesList}</td></tr>` : ''}
    <tr><td>Color Theme</td><td>${esc(palette.label)} &nbsp;&middot;&nbsp; Generated ${generatedAt} by XML Visual Editor</td></tr>
  </table>
  <div class="controls">
    <button type="button" onclick="expandAll()">Expand All</button>
    <button type="button" onclick="collapseAll()">Collapse All</button>
    <button type="button" onclick="expandToLevel(2)">Expand to Level 2</button>
    <button type="button" id="density-toggle" onclick="toggleDensity()">${density === 'compact' ? 'Comfortable Spacing' : 'Compact Spacing'}</button>
  </div>
  ${bodyTreeHtml}
  ${entries.length > 0 ? `<h2 id="components-overview">Components Overview</h2>${componentsSectionHtml}` : ''}
  <footer class="footer">
    <em>Self-contained offline XSD documentation generated by XML Visual Editor.</em> &nbsp;&middot;&nbsp; <a href="#top">&uarr; Back to top</a>
  </footer>
</main>
<script>
function expandAll() { document.querySelectorAll('.element-item details').forEach((d) => { d.open = true; }); }
function collapseAll() { document.querySelectorAll('.element-item details').forEach((d) => { d.open = false; }); }
function toggleDensity() {
  const next = document.body.dataset.density === 'compact' ? 'comfortable' : 'compact';
  document.body.dataset.density = next;
  const btn = document.getElementById('density-toggle');
  if (btn) btn.textContent = next === 'compact' ? 'Comfortable Spacing' : 'Compact Spacing';
}
function expandToLevel(maxLevel) {
  document.querySelectorAll('.element-item').forEach((el) => {
    const level = parseInt(el.dataset.level || '1', 10);
    const d = el.querySelector(':scope > details');
    if (d) d.open = level <= maxLevel;
  });
}
function expandToElement(id) {
  const raw = document.getElementById(id);
  if (!raw) return;
  const target = raw.closest('.element-item') || raw.closest('.comp-card') || raw;
  const own = target.querySelector(':scope > details');
  if (own) own.open = true;
  let p = target.parentElement;
  while (p) {
    if (p.tagName === 'DETAILS') p.open = true;
    p = p.parentElement;
  }
  target.classList.remove('xve-jump-highlight');
  void target.offsetWidth;
  target.classList.add('xve-jump-highlight');
  setTimeout(() => target.classList.remove('xve-jump-highlight'), 1800);
  setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
}
document.addEventListener('DOMContentLoaded', () => {
  expandToLevel(2);
  if (window.location.hash.length > 1) expandToElement(window.location.hash.slice(1));
});
window.addEventListener('hashchange', () => {
  if (window.location.hash.length > 1) expandToElement(window.location.hash.slice(1));
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const href = a.getAttribute('href') || '';
  const id = href.slice(1);
  if (!id || !document.getElementById(id)) return;
  e.preventDefault();
  try { history.replaceState(null, '', href); } catch {}
  expandToElement(id);
});
document.getElementById('toc-filter').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll('.toc li a, .comp-nav-link, .comp-card').forEach((el) => {
    const hay = el.getAttribute('data-search') || '';
    const li = el.closest('li') || el;
    li.classList.toggle('hidden', q.length > 0 && !hay.includes(q));
  });
});
</script>
</body>
</html>`;
}
