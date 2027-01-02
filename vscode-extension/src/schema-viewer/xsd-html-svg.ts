import type {
  SchemaAttributeInfo,
  SchemaCompositorNode,
  SchemaElementNode,
} from '../shared-protocol/schema-viewer-protocol';
import { computeSchemaLayout } from './model/schema-layout';
import type {
  AttributesLayoutNode,
  CompositorLayoutNode,
  ElementLayoutNode,
} from './model/schema-layout-types';
import type { DiagramThemePalette } from './model/diagram-theme-palette';

function esc(text: string | undefined): string {
  return (text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncateText(text: string, maxWidthPx: number, charWidth = 6.7): string {
  const maxChars = Math.max(8, Math.floor((maxWidthPx - 20) / charWidth));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}\u2026`;
}

/** Splits attribute name and type into non-overlapping column budgets inside an attribute box. */
export function formatAttrColumns(
  attr: SchemaAttributeInfo,
  boxWidth: number,
  compact = false,
): { nameText: string; typeText: string } {
  const charW = compact ? 5.9 : 6.4;
  const availablePx = Math.max(80, boxWidth - 28);
  const maxTotalChars = Math.max(12, Math.floor(availablePx / charW));
  const rawName = `@${attr.name}`;
  const rawType = attr.type || 'string';
  const minGapChars = 2;

  if (rawName.length + minGapChars + rawType.length <= maxTotalChars) {
    return { nameText: rawName, typeText: rawType };
  }

  const budget = Math.max(10, maxTotalChars - minGapChars);
  const maxNameChars = Math.max(6, Math.min(rawName.length, Math.ceil(budget * 0.56)));
  const maxTypeChars = Math.max(4, budget - maxNameChars);
  const nameText =
    rawName.length > maxNameChars ? `${rawName.slice(0, maxNameChars - 1)}\u2026` : rawName;
  const typeText =
    rawType.length > maxTypeChars ? `${rawType.slice(0, maxTypeChars - 1)}\u2026` : rawType;
  return { nameText, typeText };
}

function octagonPoints(x: number, y: number, w: number, h: number, c = 4.5): string {
  return [
    `${x + c},${y}`,
    `${x + w - c},${y}`,
    `${x + w},${y + c}`,
    `${x + w},${y + h - c}`,
    `${x + w - c},${y + h}`,
    `${x + c},${y + h}`,
    `${x},${y + h - c}`,
    `${x},${y + c}`,
  ].join(' ');
}

function renderToggleSquare(x: number, y: number, expanded: boolean): string {
  const size = 10;
  const top = y - size / 2;
  const plusVert = expanded
    ? ''
    : `<line class="svg-toggle-glyph" x1="${x + size / 2}" y1="${top + 2.5}" x2="${x + size / 2}" y2="${top + size - 2.5}"/>`;
  return (
    `<rect class="svg-toggle-box" x="${x}" y="${top}" width="${size}" height="${size}"/>` +
    `<line class="svg-toggle-glyph" x1="${x + 2.5}" y1="${y}" x2="${x + size - 2.5}" y2="${y}"/>` +
    plusVert
  );
}

function renderCompositorSvg(c: CompositorLayoutNode): string {
  const cx = c.x + c.width / 2;
  const cy = c.y + c.height / 2;
  const l = c.x + 5;
  const r = c.x + c.width - 5;
  const dash = c.isOptional ? ' stroke-dasharray="3 2"' : '';

  let glyph = '';
  if (c.compositorKind === 'group') {
    glyph = `<text class="svg-comp-group" x="${c.x + 8}" y="${cy + 3.5}">${esc(truncateText(c.label ?? 'group', c.width - 6))}</text>`;
  } else if (c.compositorKind === 'choice') {
    glyph =
      `<line class="svg-comp-glyph" x1="${l}" y1="${cy}" x2="${cx - 4}" y2="${cy}"/>` +
      `<line class="svg-comp-glyph" x1="${cx - 4}" y1="${cy}" x2="${cx + 3}" y2="${cy - 4.5}"/>` +
      `<line class="svg-comp-glyph" x1="${cx + 3}" y1="${cy - 4.5}" x2="${r}" y2="${cy - 4.5}"/>` +
      `<line class="svg-comp-glyph" x1="${cx - 4}" y1="${cy}" x2="${cx + 3}" y2="${cy}"/>` +
      `<line class="svg-comp-glyph" x1="${cx + 3}" y1="${cy}" x2="${r}" y2="${cy}"/>` +
      `<line class="svg-comp-glyph" x1="${cx - 4}" y1="${cy}" x2="${cx + 3}" y2="${cy + 4.5}"/>` +
      `<line class="svg-comp-glyph" x1="${cx + 3}" y1="${cy + 4.5}" x2="${r}" y2="${cy + 4.5}"/>` +
      `<circle class="svg-comp-dot" cx="${r - 2}" cy="${cy - 4.5}" r="1.4"/>` +
      `<circle class="svg-comp-dot" cx="${r - 2}" cy="${cy}" r="1.4"/>` +
      `<circle class="svg-comp-dot" cx="${r - 2}" cy="${cy + 4.5}" r="1.4"/>`;
  } else if (c.compositorKind === 'all') {
    glyph =
      `<line class="svg-comp-glyph" x1="${l + 2}" y1="${cy - 4}" x2="${r - 2}" y2="${cy - 4}"/>` +
      `<line class="svg-comp-glyph" x1="${l + 2}" y1="${cy}" x2="${r - 2}" y2="${cy}"/>` +
      `<line class="svg-comp-glyph" x1="${l + 2}" y1="${cy + 4}" x2="${r - 2}" y2="${cy + 4}"/>`;
  } else {
    glyph =
      `<line class="svg-comp-glyph" x1="${l}" y1="${cy}" x2="${r}" y2="${cy}"/>` +
      `<circle class="svg-comp-dot" cx="${cx - 5.5}" cy="${cy}" r="1.6"/>` +
      `<circle class="svg-comp-dot" cx="${cx}" cy="${cy}" r="1.6"/>` +
      `<circle class="svg-comp-dot" cx="${cx + 5.5}" cy="${cy}" r="1.6"/>`;
  }

  const back = c.isRepeatable
    ? `<polygon class="svg-comp-back" points="${octagonPoints(c.x + 3, c.y + 3, c.width, c.height)}"${dash}/>`
    : '';
  const card = c.cardinality
    ? `<text class="svg-card" x="${c.x + c.width - 2}" y="${c.y + c.height + 11}" text-anchor="end">${esc(c.cardinality)}</text>`
    : '';

  return (
    `<g>` +
    `<polygon class="svg-shadow" points="${octagonPoints(c.x + 2, c.y + 2, c.width, c.height)}"/>` +
    back +
    `<polygon class="svg-comp-body" points="${octagonPoints(c.x, c.y, c.width, c.height)}"${dash}/>` +
    glyph +
    renderToggleSquare(c.x + c.width - 3, c.anchorY, c.isExpanded) +
    card +
    `</g>`
  );
}

function renderAttrBoxSvg(box: AttributesLayoutNode, compact = false): string {
  const headH = compact ? 15 : 18;
  const rowH = compact ? 13 : 16;
  const visible = box.attributes.slice(0, 10);
  const extra = box.attributes.length - visible.length;
  const rows = visible
    .map((attr, idx) => {
      const rowY = box.y + headH + idx * rowH + (compact ? 10 : 12);
      const isReq = attr.use === 'required';
      const cols = formatAttrColumns(attr, box.width, compact);
      return (
        `<text class="${isReq ? 'svg-dot-req' : 'svg-dot-opt'}" x="${box.x + 6}" y="${rowY}">${isReq ? '\u25cf' : '\u25cb'}</text>` +
        `<text class="svg-attr-name" x="${box.x + 16}" y="${rowY}">${esc(cols.nameText)}</text>` +
        `<text class="svg-attr-type" x="${box.x + box.width - 6}" y="${rowY}" text-anchor="end">${esc(cols.typeText)}</text>`
      );
    })
    .join('');
  const moreRow =
    extra > 0
      ? `<text class="svg-attr-type" x="${box.x + 16}" y="${box.y + box.height - (compact ? 3.5 : 5)}">+${extra} more...</text>`
      : '';

  return (
    `<g>` +
    `<rect class="svg-shadow" x="${box.x + 2}" y="${box.y + 2}" width="${box.width}" height="${box.height}"/>` +
    `<rect class="svg-attr-rect" x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}"/>` +
    `<rect class="svg-attr-head-bg" x="${box.x + 0.5}" y="${box.y + 0.5}" width="${box.width - 1}" height="${headH - 1}"/>` +
    `<text class="svg-attr-head-txt" x="${box.x + 6}" y="${box.y + (compact ? 10.5 : 12)}">attributes (${box.attributes.length})</text>` +
    rows +
    moreRow +
    `</g>`
  );
}

function renderElementSvg(el: ElementLayoutNode, compact = false): string {
  const { node } = el;
  const dash = el.isOptional ? ' stroke-dasharray="3.5 2.5"' : '';
  const canToggle = node.hasChildren && !node.isRecursive;
  const prefix = node.prefix ? `${node.prefix}:` : '';
  const full = `${prefix}${node.name}`;
  const display = truncateText(full, el.width - (node.isSimpleContent ? 8 : 0), compact ? 6.1 : 6.7);
  const showPrefix = Boolean(prefix && display.startsWith(prefix));
  const local = showPrefix ? display.slice(prefix.length) : display;
  const textX = el.x + (node.isSimpleContent ? 12 : compact ? 6 : 8);
  const textY = el.y + el.height / 2 + (compact ? 3.2 : 3.5);

  const simpleGlyph = node.isSimpleContent
    ? `<g class="svg-simple-glyph" transform="translate(${el.x + 3},${el.y + 3})"><line x1="0" y1="0.5" x2="6" y2="0.5"/><line x1="0" y1="2.5" x2="4.5" y2="2.5"/><line x1="0" y1="4.5" x2="5.5" y2="4.5"/></g>`
    : '';
  const backCard = el.isRepeatable
    ? `<rect class="svg-elem-back" x="${el.x + 3}" y="${el.y + 3}" width="${el.width}" height="${el.height}"${dash}/>`
    : '';
  const toggle = canToggle ? renderToggleSquare(el.x + el.width - 3, el.anchorY, el.isExpanded) : '';
  const card = el.cardinality
    ? `<text class="svg-card" x="${el.x + el.width - 4}" y="${el.y + el.height + (compact ? 9 : 11)}" text-anchor="end">${esc(el.cardinality)}</text>`
    : '';
  const docs = el.docLines
    .map((line, idx) => `<text class="svg-doc" x="${el.x + 2}" y="${el.docY + 10 + idx * (compact ? 11 : 13)}">${esc(line)}</text>`)
    .join('');

  return (
    `<g>` +
    `<rect class="svg-shadow" x="${el.x + (el.isRepeatable ? 5 : 2)}" y="${el.y + (el.isRepeatable ? 5 : 2)}" width="${el.width}" height="${el.height}"/>` +
    backCard +
    `<rect class="svg-elem-rect" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}"${dash}/>` +
    simpleGlyph +
    `<text class="svg-elem-text" x="${textX}" y="${textY}">` +
    (showPrefix ? `<tspan class="svg-elem-prefix">${esc(prefix)}</tspan>` : '') +
    `<tspan class="svg-elem-name">${esc(local)}</tspan></text>` +
    toggle +
    card +
    docs +
    `</g>`
  );
}

/**
 * Collects expanded IDs for a focused 1-level-deep diagram of `rootNode`
 * (expanding `rootNode` and its direct compositors/groups, while keeping child
 * elements collapsed with `[+]` badges).
 */
function collectOneLevelExpandedIds(rootNode: SchemaElementNode): Set<string> {
  const ids = new Set<string>([rootNode.id]);
  const expandComps = (comp: SchemaCompositorNode): void => {
    ids.add(comp.id);
    for (const ch of comp.children) {
      if (ch.itemKind === 'compositor') expandComps(ch.compositor);
    }
  };
  if (rootNode.compositor) expandComps(rootNode.compositor);
  return ids;
}

export function renderStaticSchemaSvg(
  rootNode: SchemaElementNode,
  showInlineDocs = false,
  compact = false,
): string {
  const expandedIds = collectOneLevelExpandedIds(rootNode);
  const layout = computeSchemaLayout(rootNode, {
    expandedIds,
    showInlineDocs,
    showAttributes: true,
    compact,
  });

  const w = Math.ceil(layout.width);
  const h = Math.ceil(layout.height);
  const svgClass = compact ? 'xve-svg-compact' : 'xve-svg-diagram';
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="${svgClass}">`,
  ];

  for (const enc of layout.enclosures) {
    parts.push(
      `<rect class="svg-enclosure" x="${enc.x}" y="${enc.y}" width="${enc.width}" height="${enc.height}" stroke-dasharray="7 4"/>` +
        `<text class="svg-enclosure-label" x="${enc.x + (compact ? 6 : 8)}" y="${enc.y + (compact ? 11.5 : 15)}">${esc(enc.label)}</text>`,
    );
  }
  for (const c of layout.connectors) {
    parts.push(
      `<line class="svg-connector${c.dashed ? ' svg-dashed' : ''}" x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}"/>`,
    );
  }
  for (const ab of layout.attributeBoxes) parts.push(renderAttrBoxSvg(ab, compact));
  for (const comp of layout.compositors) parts.push(renderCompositorSvg(comp));
  for (const el of layout.elements) parts.push(renderElementSvg(el, compact));

  parts.push('</svg>');
  return parts.join('\n');
}

export function buildSvgThemeCss(p: DiagramThemePalette): string {
  return `
  .diagram-box { display: inline-block; max-width: 100%; overflow-x: auto; background: ${p.canvasBg}; border: 1px solid var(--border-color); border-radius: 4px; padding: 8px; }
  .xve-svg-diagram { display: block; font-family: 'Segoe UI', system-ui, sans-serif; }
  .xve-svg-compact { display: none; font-family: 'Segoe UI', system-ui, sans-serif; }
  body[data-density="compact"] .xve-svg-diagram { display: none; }
  body[data-density="compact"] .xve-svg-compact { display: block; }
  body[data-density="compact"] .diagram-box { border: none; border-radius: 0; padding: 0; background: transparent; }
  body[data-density="compact"] .diagram-caption { margin-top: 1px; font-size: 0.76em; }
  body[data-density="compact"] .element-item { background: transparent; border-radius: 0; border-left-width: 2px; margin: 2px 0; padding: 2px 4px 2px 8px; }
  body[data-density="compact"] .element-item.level-2 { margin-left: 8px; }
  body[data-density="compact"] .element-item.level-3 { margin-left: 16px; }
  body[data-density="compact"] .element-item.level-4 { margin-left: 24px; }
  body[data-density="compact"] .element-item.level-5 { margin-left: 32px; }
  body[data-density="compact"] .comp-card { border: none; border-bottom: 1px solid var(--border-color); border-radius: 0; background: transparent; padding: 3px 4px; margin-bottom: 2px; }
  .svg-shadow { fill: ${p.shadow}; }
  .xve-svg-compact .svg-shadow { display: none; }
  .svg-enclosure { fill: ${p.enclosureBg}; stroke: ${p.enclosureStroke}; stroke-width: 1; }
  .xve-svg-compact .svg-enclosure { stroke-opacity: ${p.id === 'highContrast' ? '0.45' : '0'}; rx: 3; }
  .svg-enclosure-label { font-size: 11px; fill: ${p.enclosureLabel}; font-weight: 600; }
  .xve-svg-compact .svg-enclosure-label { font-size: 10px; }
  .svg-connector { stroke: ${p.connector}; stroke-width: 1.15; fill: none; }
  .xve-svg-compact .svg-connector { stroke-width: 1; }
  .svg-dashed { stroke-dasharray: 4 3; }
  .svg-elem-rect { fill: ${p.elemBg}; stroke: ${p.elemStroke}; stroke-width: 1.2; }
  .svg-elem-back { fill: ${p.elemBackBg}; stroke: ${p.elemStroke}; stroke-width: 1.1; }
  .xve-svg-compact .svg-elem-rect, .xve-svg-compact .svg-elem-back, .xve-svg-compact .svg-comp-body, .xve-svg-compact .svg-comp-back, .xve-svg-compact .svg-attr-rect { stroke-width: 0.85; }
  .svg-elem-text { font-size: 12px; font-family: Consolas, 'Segoe UI', monospace; }
  .xve-svg-compact .svg-elem-text { font-size: 11px; }
  .svg-elem-prefix { fill: ${p.elemPrefix}; }
  .svg-elem-name { fill: ${p.elemText}; font-weight: 600; }
  .svg-simple-glyph line { stroke: ${p.elemPrefix}; stroke-width: 1; }
  .svg-comp-body { fill: ${p.compBg}; stroke: ${p.compStroke}; stroke-width: 1.15; }
  .svg-comp-back { fill: ${p.elemBackBg}; stroke: ${p.compStroke}; stroke-width: 1.05; }
  .svg-comp-glyph { stroke: ${p.compGlyph}; stroke-width: 1.2; fill: none; }
  .svg-comp-dot { fill: ${p.compGlyph}; }
  .svg-comp-group { font-size: 11px; fill: ${p.compGlyph}; font-weight: 600; }
  .svg-toggle-box { fill: ${p.toggleBg}; stroke: ${p.toggleStroke}; stroke-width: 1; }
  .svg-toggle-glyph { stroke: ${p.toggleStroke}; stroke-width: 1.1; }
  .svg-attr-rect { fill: ${p.attrBg}; stroke: ${p.attrStroke}; stroke-width: 1; }
  .svg-attr-head-bg { fill: ${p.attrHeaderBg}; }
  .svg-attr-head-txt { font-size: 10.5px; font-weight: 600; fill: ${p.attrHeaderText}; }
  .xve-svg-compact .svg-attr-head-txt { font-size: 9.5px; }
  .svg-attr-name { font-size: 11px; fill: ${p.attrName}; font-family: Consolas, monospace; font-weight: 600; }
  .xve-svg-compact .svg-attr-name { font-size: 10px; }
  .svg-attr-type { font-size: 10.5px; fill: ${p.attrType}; font-family: Consolas, monospace; }
  .xve-svg-compact .svg-attr-type { font-size: 9.5px; }
  .svg-dot-req { font-size: 9px; fill: ${p.reqDot}; }
  .svg-dot-opt { font-size: 9px; fill: ${p.optDot}; }
  .svg-card { font-size: 10px; fill: ${p.cardText}; font-family: Consolas, monospace; }
  .xve-svg-compact .svg-card { font-size: 9px; }
  .svg-doc { font-size: 10.5px; fill: ${p.docText}; }`;
}
