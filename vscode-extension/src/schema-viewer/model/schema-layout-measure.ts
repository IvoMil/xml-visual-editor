import {
  SchemaAttributeInfo,
  SchemaChildItem,
  SchemaCompositorNode,
  SchemaElementNode,
} from '../../shared-protocol/schema-viewer-protocol';
import {
  formatCardinality,
  LayoutOptions,
  wrapDocumentation,
} from './schema-layout-types';

// Crisp XMLSpy geometric constants
export const BOX_HEIGHT = 24;
export const BOX_MIN_WIDTH = 112;
export const BOX_MAX_WIDTH = 196;
export const CHAR_WIDTH = 6.7;
export const BOX_PAD_X = 24;
export const COMP_WIDTH = 34;
export const COMP_HEIGHT = 20;
export const ATTR_HEADER_H = 18;
export const ATTR_ROW_H = 16;
export const ATTR_WIDTH = 168;

export const GAP_ELEM_TO_COMP = 18;
export const GAP_COMP_TO_SPINE = 18;
export const GAP_SPINE_TO_CHILD = 16;
export const ENCLOSURE_PAD_LEFT = 14;
export const ENCLOSURE_PAD_RIGHT = 20;
export const ENCLOSURE_PAD_TOP = 24;
export const ENCLOSURE_PAD_BOTTOM = 16;
export const ROW_GAP = 14;
export const DOC_LINE_HEIGHT = 12;
export const DOC_TOP_GAP = 5;
export const CARDINALITY_GAP = 12;
export const CANVAS_PAD = 28;

export interface LayoutMetrics {
  boxHeight: number;
  boxMinWidth: number;
  boxMaxWidth: number;
  charWidth: number;
  boxPadX: number;
  compWidth: number;
  compHeight: number;
  attrHeaderH: number;
  attrRowH: number;
  attrPadBottom: number;
  gapElemToComp: number;
  gapCompToSpine: number;
  gapSpineToChild: number;
  encPadLeft: number;
  encPadRight: number;
  encPadTop: number;
  encPadBottom: number;
  rowGap: number;
  docLineHeight: number;
  docTopGap: number;
  cardinalityGap: number;
  canvasPad: number;
}

const NORMAL_METRICS: LayoutMetrics = {
  boxHeight: BOX_HEIGHT,
  boxMinWidth: BOX_MIN_WIDTH,
  boxMaxWidth: BOX_MAX_WIDTH,
  charWidth: CHAR_WIDTH,
  boxPadX: BOX_PAD_X,
  compWidth: COMP_WIDTH,
  compHeight: COMP_HEIGHT,
  attrHeaderH: ATTR_HEADER_H,
  attrRowH: ATTR_ROW_H,
  attrPadBottom: 6,
  gapElemToComp: GAP_ELEM_TO_COMP,
  gapCompToSpine: GAP_COMP_TO_SPINE,
  gapSpineToChild: GAP_SPINE_TO_CHILD,
  encPadLeft: ENCLOSURE_PAD_LEFT,
  encPadRight: ENCLOSURE_PAD_RIGHT,
  encPadTop: ENCLOSURE_PAD_TOP,
  encPadBottom: ENCLOSURE_PAD_BOTTOM,
  rowGap: ROW_GAP,
  docLineHeight: DOC_LINE_HEIGHT,
  docTopGap: DOC_TOP_GAP,
  cardinalityGap: CARDINALITY_GAP,
  canvasPad: CANVAS_PAD,
};

const COMPACT_METRICS: LayoutMetrics = {
  boxHeight: 19,
  boxMinWidth: 96,
  boxMaxWidth: 186,
  charWidth: 6.1,
  boxPadX: 18,
  compWidth: 30,
  compHeight: 16,
  attrHeaderH: 15,
  attrRowH: 13,
  attrPadBottom: 4,
  gapElemToComp: 11,
  gapCompToSpine: 11,
  gapSpineToChild: 10,
  encPadLeft: 8,
  encPadRight: 10,
  encPadTop: 16,
  encPadBottom: 6,
  rowGap: 4,
  docLineHeight: 11,
  docTopGap: 3,
  cardinalityGap: 9,
  canvasPad: 6,
};

export function getLayoutMetrics(compact?: boolean): LayoutMetrics {
  return compact ? COMPACT_METRICS : NORMAL_METRICS;
}

export interface SubtreeMetrics {
  width: number;
  height: number;
  /** Offset from top of subtree bounding box to the element's connector anchorY */
  anchorOffsetY: number;
}

export function measureElementWidth(node: SchemaElementNode, compact?: boolean): number {
  const m = getLayoutMetrics(compact);
  const fullLabel = node.prefix ? `${node.prefix}:${node.name}` : node.name;
  const est = Math.ceil(fullLabel.length * m.charWidth) + m.boxPadX + (node.isSimpleContent ? 10 : 0);
  return Math.max(m.boxMinWidth, Math.min(m.boxMaxWidth, est));
}

export function measureCompositorWidth(comp: SchemaCompositorNode, compact?: boolean): number {
  const m = getLayoutMetrics(compact);
  if (comp.kind === 'group' && comp.label) {
    return Math.max(m.compWidth, Math.min(m.boxMaxWidth, Math.ceil(comp.label.length * m.charWidth) + 18));
  }
  return m.compWidth;
}

export function measureAttributesBox(
  attrs: SchemaAttributeInfo[],
  compact?: boolean,
): { width: number; height: number } {
  const m = getLayoutMetrics(compact);
  const visible = attrs.slice(0, 10);
  const visibleCount = visible.length + (attrs.length > 10 ? 1 : 0);
  const minW = compact ? 152 : ATTR_WIDTH;
  const typeCharW = Math.max(5.4, m.charWidth - 0.3);
  let needed = minW;
  for (const attr of visible) {
    const nameW = (attr.name.length + 1) * m.charWidth;
    const typeW = Math.min((attr.type || 'string').length, 24) * typeCharW;
    needed = Math.max(needed, Math.ceil(22 + nameW + 14 + typeW + 8));
  }
  return {
    width: Math.min(276, needed),
    height: m.attrHeaderH + visibleCount * m.attrRowH + m.attrPadBottom,
  };
}

export function measureChildItem(
  item: SchemaChildItem,
  opts: LayoutOptions,
  depth: number,
): SubtreeMetrics {
  if (item.itemKind === 'element') {
    return measureElement(item.element, opts, depth);
  }
  return measureCompositor(item.compositor, opts, depth);
}

export function measureCompositor(
  comp: SchemaCompositorNode,
  opts: LayoutOptions,
  depth: number,
): SubtreeMetrics {
  const m = getLayoutMetrics(opts.compact);
  const isExpanded = opts.expandedIds.has(comp.id);
  const cw = measureCompositorWidth(comp, opts.compact);
  const cardExtra = formatCardinality(comp.minOccurs, comp.maxOccurs) ? m.cardinalityGap : 0;
  if (!isExpanded || comp.children.length === 0) {
    return {
      width: cw + 8,
      height: m.compHeight + cardExtra,
      anchorOffsetY: m.compHeight / 2,
    };
  }

  const childMetrics = comp.children.map((c) => measureChildItem(c, opts, depth));
  const totalChildrenH =
    childMetrics.reduce((sum, cm) => sum + cm.height, 0) +
    Math.max(0, childMetrics.length - 1) * m.rowGap;
  const maxChildW = childMetrics.reduce((mx, cm) => Math.max(mx, cm.width), 0);

  const height = Math.max(m.compHeight + cardExtra, totalChildrenH);
  const firstAnchor = childMetrics[0].anchorOffsetY;
  const lastTop = totalChildrenH - childMetrics[childMetrics.length - 1].height;
  const lastAnchor = lastTop + childMetrics[childMetrics.length - 1].anchorOffsetY;
  const anchorOffsetY = (firstAnchor + lastAnchor) / 2;

  return {
    width: cw + m.gapCompToSpine + m.gapSpineToChild + maxChildW,
    height,
    anchorOffsetY,
  };
}

export function measureElement(
  node: SchemaElementNode,
  opts: LayoutOptions,
  depth: number,
): SubtreeMetrics {
  const m = getLayoutMetrics(opts.compact);
  const boxW = measureElementWidth(node, opts.compact);
  const card = formatCardinality(node.minOccurs, node.maxOccurs);
  const docChars = Math.max(22, Math.floor((boxW + 12) / 5.4));
  const docLines = opts.showInlineDocs ? wrapDocumentation(node.documentation, docChars) : [];
  const docHeight = docLines.length > 0 ? m.docTopGap + docLines.length * m.docLineHeight : 0;
  const cardHeight = card ? m.cardinalityGap : 0;
  const selfHeight = m.boxHeight + cardHeight + docHeight;

  const isExpanded =
    opts.expandedIds.has(node.id) &&
    !node.isRecursive &&
    Boolean(node.compositor || (opts.showAttributes && node.attributes && node.attributes.length > 0));

  if (!isExpanded) {
    return {
      width: boxW + (node.hasChildren ? 8 : 0),
      height: selfHeight,
      anchorOffsetY: m.boxHeight / 2,
    };
  }

  const hasAttrs = opts.showAttributes && Boolean(node.attributes && node.attributes.length > 0);
  const attrMetrics = hasAttrs ? measureAttributesBox(node.attributes!, opts.compact) : null;
  const comp = node.compositor;
  const compExpanded = comp ? opts.expandedIds.has(comp.id) : false;

  const childItems: SubtreeMetrics[] = [];
  if (attrMetrics) {
    childItems.push({
      width: attrMetrics.width,
      height: attrMetrics.height,
      anchorOffsetY: attrMetrics.height / 2,
    });
  }
  if (comp && compExpanded) {
    for (const ch of comp.children) {
      childItems.push(measureChildItem(ch, opts, depth + 1));
    }
  }

  let rightContentW = 0;
  let enclosureInnerH = 0;
  let anchorFromEnclosureTop = m.encPadTop + m.boxHeight / 2;

  const enclosureLabel =
    node.enclosureTypeName ??
    (node.typeName ? `${node.typePrefix ? `${node.typePrefix}:` : ''}${node.typeName}` : '');
  const minLabelW = enclosureLabel ? Math.ceil(enclosureLabel.length * (opts.compact ? 5.9 : 6.4)) + 20 : 0;

  if (comp && !compExpanded && !attrMetrics) {
    rightContentW = Math.max(m.compWidth + 8, minLabelW);
    enclosureInnerH = m.compHeight + m.encPadTop + m.encPadBottom;
    anchorFromEnclosureTop = m.encPadTop + m.compHeight / 2;
  } else if (childItems.length > 0) {
    const stackH =
      childItems.reduce((s, cm) => s + cm.height, 0) +
      Math.max(0, childItems.length - 1) * m.rowGap;
    const maxW = childItems.reduce((mx, cm) => Math.max(mx, cm.width), 0);
    enclosureInnerH = m.encPadTop + stackH + m.encPadBottom;
    rightContentW = Math.max(
      m.encPadLeft + m.gapSpineToChild + maxW + m.encPadRight,
      minLabelW,
    );

    const firstAnchor = m.encPadTop + childItems[0].anchorOffsetY;
    const lastTop = m.encPadTop + stackH - childItems[childItems.length - 1].height;
    const lastAnchor = lastTop + childItems[childItems.length - 1].anchorOffsetY;
    anchorFromEnclosureTop = (firstAnchor + lastAnchor) / 2;
  } else {
    enclosureInnerH = m.encPadTop + m.boxHeight + m.encPadBottom;
    rightContentW = Math.max(m.encPadLeft + 80 + m.encPadRight, minLabelW);
  }

  const bridgeW = comp ? m.gapElemToComp + measureCompositorWidth(comp, opts.compact) + m.gapCompToSpine : m.gapElemToComp;
  const totalW = boxW + bridgeW + rightContentW;

  const selfTopAboveAnchor = m.boxHeight / 2;
  const selfBottomBelowAnchor = selfHeight - m.boxHeight / 2;
  const encTopAboveAnchor = anchorFromEnclosureTop;
  const encBottomBelowAnchor = enclosureInnerH - anchorFromEnclosureTop;

  const finalAbove = Math.max(selfTopAboveAnchor, encTopAboveAnchor);
  const finalBelow = Math.max(selfBottomBelowAnchor, encBottomBelowAnchor);

  return {
    width: totalW,
    height: finalAbove + finalBelow,
    anchorOffsetY: finalAbove,
  };
}
