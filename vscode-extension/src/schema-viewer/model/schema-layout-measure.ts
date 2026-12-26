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

export interface SubtreeMetrics {
  width: number;
  height: number;
  /** Offset from top of subtree bounding box to the element's connector anchorY */
  anchorOffsetY: number;
}

export function measureElementWidth(node: SchemaElementNode): number {
  const fullLabel = node.prefix ? `${node.prefix}:${node.name}` : node.name;
  const est = Math.ceil(fullLabel.length * CHAR_WIDTH) + BOX_PAD_X + (node.isSimpleContent ? 10 : 0);
  return Math.max(BOX_MIN_WIDTH, Math.min(BOX_MAX_WIDTH, est));
}

export function measureCompositorWidth(comp: SchemaCompositorNode): number {
  if (comp.kind === 'group' && comp.label) {
    return Math.max(COMP_WIDTH, Math.min(BOX_MAX_WIDTH, Math.ceil(comp.label.length * CHAR_WIDTH) + 18));
  }
  return COMP_WIDTH;
}

export function measureAttributesBox(attrs: SchemaAttributeInfo[]): { width: number; height: number } {
  const visibleCount = Math.min(attrs.length, 10) + (attrs.length > 10 ? 1 : 0);
  return {
    width: ATTR_WIDTH,
    height: ATTR_HEADER_H + visibleCount * ATTR_ROW_H + 6,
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
  const isExpanded = opts.expandedIds.has(comp.id);
  const cw = measureCompositorWidth(comp);
  const cardExtra = formatCardinality(comp.minOccurs, comp.maxOccurs) ? CARDINALITY_GAP : 0;
  if (!isExpanded || comp.children.length === 0) {
    return {
      width: cw + 8,
      height: COMP_HEIGHT + cardExtra,
      anchorOffsetY: COMP_HEIGHT / 2,
    };
  }

  const childMetrics = comp.children.map((c) => measureChildItem(c, opts, depth));
  const totalChildrenH =
    childMetrics.reduce((sum, m) => sum + m.height, 0) +
    Math.max(0, childMetrics.length - 1) * ROW_GAP;
  const maxChildW = childMetrics.reduce((mx, m) => Math.max(mx, m.width), 0);

  const height = Math.max(COMP_HEIGHT + cardExtra, totalChildrenH);
  const firstAnchor = childMetrics[0].anchorOffsetY;
  const lastTop = totalChildrenH - childMetrics[childMetrics.length - 1].height;
  const lastAnchor = lastTop + childMetrics[childMetrics.length - 1].anchorOffsetY;
  const anchorOffsetY = (firstAnchor + lastAnchor) / 2;

  return {
    width: cw + GAP_COMP_TO_SPINE + GAP_SPINE_TO_CHILD + maxChildW,
    height,
    anchorOffsetY,
  };
}

export function measureElement(
  node: SchemaElementNode,
  opts: LayoutOptions,
  depth: number,
): SubtreeMetrics {
  const boxW = measureElementWidth(node);
  const card = formatCardinality(node.minOccurs, node.maxOccurs);
  const docChars = Math.max(22, Math.floor((boxW + 12) / 5.4));
  const docLines = opts.showInlineDocs ? wrapDocumentation(node.documentation, docChars) : [];
  const docHeight = docLines.length > 0 ? DOC_TOP_GAP + docLines.length * DOC_LINE_HEIGHT : 0;
  const cardHeight = card ? CARDINALITY_GAP : 0;
  const selfHeight = BOX_HEIGHT + cardHeight + docHeight;

  const isExpanded =
    opts.expandedIds.has(node.id) &&
    !node.isRecursive &&
    Boolean(node.compositor || (opts.showAttributes && node.attributes && node.attributes.length > 0));

  if (!isExpanded) {
    return {
      width: boxW + (node.hasChildren ? 8 : 0),
      height: selfHeight,
      anchorOffsetY: BOX_HEIGHT / 2,
    };
  }

  const hasAttrs = opts.showAttributes && Boolean(node.attributes && node.attributes.length > 0);
  const attrMetrics = hasAttrs ? measureAttributesBox(node.attributes!) : null;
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
  let anchorFromEnclosureTop = ENCLOSURE_PAD_TOP + BOX_HEIGHT / 2;

  const enclosureLabel =
    node.enclosureTypeName ??
    (node.typeName ? `${node.typePrefix ? `${node.typePrefix}:` : ''}${node.typeName}` : '');
  const minLabelW = enclosureLabel ? Math.ceil(enclosureLabel.length * 6.4) + 22 : 0;

  if (comp && !compExpanded && !attrMetrics) {
    rightContentW = Math.max(COMP_WIDTH + 8, minLabelW);
    enclosureInnerH = COMP_HEIGHT + ENCLOSURE_PAD_TOP + ENCLOSURE_PAD_BOTTOM;
    anchorFromEnclosureTop = ENCLOSURE_PAD_TOP + COMP_HEIGHT / 2;
  } else if (childItems.length > 0) {
    const stackH =
      childItems.reduce((s, m) => s + m.height, 0) +
      Math.max(0, childItems.length - 1) * ROW_GAP;
    const maxW = childItems.reduce((mx, m) => Math.max(mx, m.width), 0);
    enclosureInnerH = ENCLOSURE_PAD_TOP + stackH + ENCLOSURE_PAD_BOTTOM;
    rightContentW = Math.max(
      ENCLOSURE_PAD_LEFT + GAP_SPINE_TO_CHILD + maxW + ENCLOSURE_PAD_RIGHT,
      minLabelW,
    );

    const firstAnchor = ENCLOSURE_PAD_TOP + childItems[0].anchorOffsetY;
    const lastTop = ENCLOSURE_PAD_TOP + stackH - childItems[childItems.length - 1].height;
    const lastAnchor = lastTop + childItems[childItems.length - 1].anchorOffsetY;
    anchorFromEnclosureTop = (firstAnchor + lastAnchor) / 2;
  } else {
    enclosureInnerH = ENCLOSURE_PAD_TOP + BOX_HEIGHT + ENCLOSURE_PAD_BOTTOM;
    rightContentW = Math.max(ENCLOSURE_PAD_LEFT + 80 + ENCLOSURE_PAD_RIGHT, minLabelW);
  }

  const bridgeW = comp ? GAP_ELEM_TO_COMP + measureCompositorWidth(comp) + GAP_COMP_TO_SPINE : GAP_ELEM_TO_COMP;
  const totalW = boxW + bridgeW + rightContentW;

  const selfTopAboveAnchor = BOX_HEIGHT / 2;
  const selfBottomBelowAnchor = selfHeight - BOX_HEIGHT / 2;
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
