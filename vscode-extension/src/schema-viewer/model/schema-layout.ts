import {
  SchemaAttributeInfo,
  SchemaChildItem,
  SchemaCompositorNode,
  SchemaElementNode,
} from '../../shared-protocol/schema-viewer-protocol';
import {
  AttributesLayoutNode,
  CompositorLayoutNode,
  ConnectorSegment,
  ElementLayoutNode,
  formatCardinality,
  LayoutOptions,
  SchemaLayoutResult,
  TypeEnclosureRect,
  wrapDocumentation,
} from './schema-layout-types';

export {
  AttributesLayoutNode,
  CompositorLayoutNode,
  ConnectorSegment,
  ElementLayoutNode,
  formatCardinality,
  LayoutBox,
  LayoutOptions,
  SchemaLayoutResult,
  TypeEnclosureRect,
  wrapDocumentation,
} from './schema-layout-types';

// Crisp XMLSpy geometric constants
const BOX_HEIGHT = 24;
const BOX_MIN_WIDTH = 112;
const BOX_MAX_WIDTH = 196;
const CHAR_WIDTH = 6.7;
const BOX_PAD_X = 24;
const COMP_WIDTH = 34;
const COMP_HEIGHT = 20;
const ATTR_HEADER_H = 18;
const ATTR_ROW_H = 16;
const ATTR_WIDTH = 168;

const GAP_ELEM_TO_COMP = 18;
const GAP_COMP_TO_SPINE = 18;
const GAP_SPINE_TO_CHILD = 16;
const ENCLOSURE_PAD_LEFT = 14;
const ENCLOSURE_PAD_RIGHT = 20;
const ENCLOSURE_PAD_TOP = 24;
const ENCLOSURE_PAD_BOTTOM = 16;
const ROW_GAP = 14;
const DOC_LINE_HEIGHT = 12;
const DOC_TOP_GAP = 5;
const CARDINALITY_GAP = 12;
const CANVAS_PAD = 28;

function measureElementWidth(node: SchemaElementNode): number {
  const fullLabel = node.prefix ? `${node.prefix}:${node.name}` : node.name;
  const est = Math.ceil(fullLabel.length * CHAR_WIDTH) + BOX_PAD_X + (node.isSimpleContent ? 10 : 0);
  return Math.max(BOX_MIN_WIDTH, Math.min(BOX_MAX_WIDTH, est));
}

function measureCompositorWidth(comp: SchemaCompositorNode): number {
  if (comp.kind === 'group' && comp.label) {
    return Math.max(COMP_WIDTH, Math.min(BOX_MAX_WIDTH, Math.ceil(comp.label.length * CHAR_WIDTH) + 18));
  }
  return COMP_WIDTH;
}

interface SubtreeMetrics {
  width: number;
  height: number;
  /** Offset from top of subtree bounding box to the element's connector anchorY */
  anchorOffsetY: number;
}

interface LayoutAcc {
  elements: ElementLayoutNode[];
  compositors: CompositorLayoutNode[];
  attributeBoxes: AttributesLayoutNode[];
  enclosures: TypeEnclosureRect[];
  connectors: ConnectorSegment[];
}

function measureChildItem(
  item: SchemaChildItem,
  opts: LayoutOptions,
  depth: number,
): SubtreeMetrics {
  if (item.itemKind === 'element') {
    return measureElement(item.element, opts, depth);
  }
  return measureCompositor(item.compositor, opts, depth);
}

function measureAttributesBox(attrs: SchemaAttributeInfo[]): { width: number; height: number } {
  const visibleCount = Math.min(attrs.length, 10) + (attrs.length > 10 ? 1 : 0);
  return {
    width: ATTR_WIDTH,
    height: ATTR_HEADER_H + visibleCount * ATTR_ROW_H + 6,
  };
}

function measureCompositor(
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

function measureElement(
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

  // Compute children column metrics inside the enclosure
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

  // XMLSpy placement: compositor octagon sits between element box and the dashed enclosure
  const bridgeW = comp ? GAP_ELEM_TO_COMP + measureCompositorWidth(comp) + GAP_COMP_TO_SPINE : GAP_ELEM_TO_COMP;
  const totalW = boxW + bridgeW + rightContentW;

  // Align self box vertically with anchorFromEnclosureTop, ensuring self box + doc fits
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

function placeChildItem(
  item: SchemaChildItem,
  x: number,
  y: number,
  opts: LayoutOptions,
  depth: number,
  acc: LayoutAcc,
): { anchorY: number; isOptional: boolean } {
  if (item.itemKind === 'element') {
    const anchorY = placeElement(item.element, x, y, opts, depth, acc);
    return { anchorY, isOptional: item.element.minOccurs === 0 };
  }
  const anchorY = placeCompositor(item.compositor, x, y, opts, depth, acc);
  return { anchorY, isOptional: item.compositor.minOccurs === 0 };
}

function placeCompositor(
  comp: SchemaCompositorNode,
  x: number,
  y: number,
  opts: LayoutOptions,
  depth: number,
  acc: LayoutAcc,
): number {
  const m = measureCompositor(comp, opts, depth);
  const isExpanded = opts.expandedIds.has(comp.id);
  const cw = measureCompositorWidth(comp);
  const anchorY = y + m.anchorOffsetY;

  acc.compositors.push({
    id: comp.id,
    kind: 'compositor',
    compositorId: comp.id,
    compositorKind: comp.kind,
    label: comp.label,
    x,
    y: anchorY - COMP_HEIGHT / 2,
    width: cw,
    height: COMP_HEIGHT,
    anchorY,
    isExpanded,
    isOptional: comp.minOccurs === 0,
    isRepeatable: comp.maxOccurs === null || comp.maxOccurs > 1,
    cardinality: formatCardinality(comp.minOccurs, comp.maxOccurs),
  });

  if (!isExpanded || comp.children.length === 0) return anchorY;

  const spineX = x + cw + GAP_COMP_TO_SPINE;
  const childX = spineX + GAP_SPINE_TO_CHILD;
  const childAnchors: { y: number; optional: boolean }[] = [];
  let curY = y;

  for (const ch of comp.children) {
    const cm = measureChildItem(ch, opts, depth);
    const res = placeChildItem(ch, childX, curY, opts, depth, acc);
    childAnchors.push({ y: res.anchorY, optional: res.isOptional });
    curY += cm.height + ROW_GAP;
  }

  acc.connectors.push({
    x1: x + cw,
    y1: anchorY,
    x2: spineX,
    y2: anchorY,
    dashed: false,
  });

  if (childAnchors.length > 1) {
    acc.connectors.push({
      x1: spineX,
      y1: childAnchors[0].y,
      x2: spineX,
      y2: childAnchors[childAnchors.length - 1].y,
      dashed: childAnchors.every((a) => a.optional),
    });
  }

  for (const a of childAnchors) {
    acc.connectors.push({
      x1: spineX,
      y1: a.y,
      x2: childX,
      y2: a.y,
      dashed: a.optional,
    });
  }

  return anchorY;
}

function placeElement(
  node: SchemaElementNode,
  x: number,
  y: number,
  opts: LayoutOptions,
  depth: number,
  acc: LayoutAcc,
): number {
  const m = measureElement(node, opts, depth);
  const boxW = measureElementWidth(node);
  const anchorY = y + m.anchorOffsetY;
  const boxY = anchorY - BOX_HEIGHT / 2;
  const card = formatCardinality(node.minOccurs, node.maxOccurs);
  const docChars = Math.max(22, Math.floor((boxW + 12) / 5.4));
  const docLines = opts.showInlineDocs ? wrapDocumentation(node.documentation, docChars) : [];
  const docY = boxY + BOX_HEIGHT + (card ? CARDINALITY_GAP : 0) + DOC_TOP_GAP;
  const docHeight = docLines.length * DOC_LINE_HEIGHT;

  const isExpanded =
    opts.expandedIds.has(node.id) &&
    !node.isRecursive &&
    Boolean(node.compositor || (opts.showAttributes && node.attributes && node.attributes.length > 0));

  acc.elements.push({
    id: node.id,
    kind: 'element',
    node,
    x,
    y: boxY,
    width: boxW,
    height: BOX_HEIGHT,
    anchorY,
    isExpanded,
    isOptional: node.minOccurs === 0,
    isRepeatable: node.maxOccurs === null || node.maxOccurs > 1,
    cardinality: card,
    docLines,
    docY,
    docHeight,
  });

  if (!isExpanded) return anchorY;

  const hasAttrs = opts.showAttributes && Boolean(node.attributes && node.attributes.length > 0);
  const attrMetrics = hasAttrs ? measureAttributesBox(node.attributes!) : null;
  const comp = node.compositor;
  const compExpanded = comp ? opts.expandedIds.has(comp.id) : false;

  const childItems: Array<
    | { kind: 'attrs'; attrs: SchemaAttributeInfo[]; metrics: SubtreeMetrics }
    | { kind: 'child'; item: SchemaChildItem; metrics: SubtreeMetrics }
  > = [];

  if (attrMetrics && node.attributes) {
    childItems.push({
      kind: 'attrs',
      attrs: node.attributes,
      metrics: {
        width: attrMetrics.width,
        height: attrMetrics.height,
        anchorOffsetY: attrMetrics.height / 2,
      },
    });
  }
  if (comp && compExpanded) {
    for (const ch of comp.children) {
      childItems.push({
        kind: 'child',
        item: ch,
        metrics: measureChildItem(ch, opts, depth + 1),
      });
    }
  }

  let spineEntryX = x + boxW;

  if (comp) {
    const compX = x + boxW + GAP_ELEM_TO_COMP;
    const cw = measureCompositorWidth(comp);
    acc.connectors.push({
      x1: x + boxW,
      y1: anchorY,
      x2: compX,
      y2: anchorY,
      dashed: false,
    });
    acc.compositors.push({
      id: comp.id,
      kind: 'compositor',
      compositorId: comp.id,
      compositorKind: comp.kind,
      label: comp.label,
      x: compX,
      y: anchorY - COMP_HEIGHT / 2,
      width: cw,
      height: COMP_HEIGHT,
      anchorY,
      isExpanded: compExpanded,
      isOptional: comp.minOccurs === 0,
      isRepeatable: comp.maxOccurs === null || comp.maxOccurs > 1,
      cardinality: formatCardinality(comp.minOccurs, comp.maxOccurs),
    });
    spineEntryX = compX + cw;
  }

  if (childItems.length === 0) return anchorY;

  const encX = spineEntryX + GAP_COMP_TO_SPINE - ENCLOSURE_PAD_LEFT;
  const spineX = encX + ENCLOSURE_PAD_LEFT;
  const childX = spineX + GAP_SPINE_TO_CHILD;

  const enclosureLabel =
    node.enclosureTypeName ??
    (node.typeName ? `${node.typePrefix ? `${node.typePrefix}:` : ''}${node.typeName}` : '');
  const minLabelW = enclosureLabel ? Math.ceil(enclosureLabel.length * 6.4) + 22 : 0;
  const stackH =
    childItems.reduce((s, c) => s + c.metrics.height, 0) +
    Math.max(0, childItems.length - 1) * ROW_GAP;
  const maxChildW = childItems.reduce((mx, c) => Math.max(mx, c.metrics.width), 0);
  const encH = ENCLOSURE_PAD_TOP + stackH + ENCLOSURE_PAD_BOTTOM;
  const encW = Math.max(
    ENCLOSURE_PAD_LEFT + GAP_SPINE_TO_CHILD + maxChildW + ENCLOSURE_PAD_RIGHT,
    minLabelW,
  );

  const firstAnchorOffset = ENCLOSURE_PAD_TOP + childItems[0].metrics.anchorOffsetY;
  const lastTopOffset =
    ENCLOSURE_PAD_TOP + stackH - childItems[childItems.length - 1].metrics.height;
  const lastAnchorOffset =
    lastTopOffset + childItems[childItems.length - 1].metrics.anchorOffsetY;
  const encCenterOffset = (firstAnchorOffset + lastAnchorOffset) / 2;
  const encY = anchorY - encCenterOffset;

  // XMLSpy dashed light-yellow complexType enclosure
  if (enclosureLabel) {
    acc.enclosures.push({
      id: `enc-${node.id}`,
      label: enclosureLabel,
      x: encX,
      y: encY,
      width: encW,
      height: encH,
      depth,
    });
  }

  const anchors: { y: number; optional: boolean }[] = [];
  let curY = encY + ENCLOSURE_PAD_TOP;
  for (const ci of childItems) {
    if (ci.kind === 'attrs') {
      const aAnchorY = curY + ci.metrics.height / 2;
      acc.attributeBoxes.push({
        id: `attrs-${node.id}`,
        kind: 'attributes',
        ownerNodeId: node.id,
        attributes: ci.attrs,
        x: childX,
        y: curY,
        width: ci.metrics.width,
        height: ci.metrics.height,
        anchorY: aAnchorY,
      });
      anchors.push({ y: aAnchorY, optional: ci.attrs.every((a) => a.use !== 'required') });
    } else {
      const res = placeChildItem(ci.item, childX, curY, opts, depth + 1, acc);
      anchors.push({ y: res.anchorY, optional: res.isOptional });
    }
    curY += ci.metrics.height + ROW_GAP;
  }

  // Horizontal link from compositor/element into spine
  acc.connectors.push({
    x1: spineEntryX,
    y1: anchorY,
    x2: spineX,
    y2: anchorY,
    dashed: false,
  });

  if (anchors.length > 1) {
    acc.connectors.push({
      x1: spineX,
      y1: anchors[0].y,
      x2: spineX,
      y2: anchors[anchors.length - 1].y,
      dashed: anchors.every((a) => a.optional),
    });
  }

  for (const a of anchors) {
    acc.connectors.push({
      x1: spineX,
      y1: a.y,
      x2: childX,
      y2: a.y,
      dashed: a.optional,
    });
  }

  return anchorY;
}

export function computeSchemaLayout(
  root: SchemaElementNode,
  opts: LayoutOptions,
): SchemaLayoutResult {
  const acc: LayoutAcc = {
    elements: [],
    compositors: [],
    attributeBoxes: [],
    enclosures: [],
    connectors: [],
  };

  const rootMetrics = measureElement(root, opts, 0);
  placeElement(root, CANVAS_PAD, CANVAS_PAD, opts, 0, acc);

  return {
    width: Math.ceil(rootMetrics.width + CANVAS_PAD * 2),
    height: Math.ceil(rootMetrics.height + CANVAS_PAD * 2),
    elements: acc.elements,
    compositors: acc.compositors,
    attributeBoxes: acc.attributeBoxes,
    enclosures: acc.enclosures,
    connectors: acc.connectors,
  };
}
