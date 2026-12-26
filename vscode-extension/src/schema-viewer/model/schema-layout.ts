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
import {
  BOX_HEIGHT,
  CANVAS_PAD,
  CARDINALITY_GAP,
  COMP_HEIGHT,
  DOC_LINE_HEIGHT,
  DOC_TOP_GAP,
  ENCLOSURE_PAD_BOTTOM,
  ENCLOSURE_PAD_LEFT,
  ENCLOSURE_PAD_RIGHT,
  ENCLOSURE_PAD_TOP,
  GAP_COMP_TO_SPINE,
  GAP_ELEM_TO_COMP,
  GAP_SPINE_TO_CHILD,
  measureAttributesBox,
  measureChildItem,
  measureCompositor,
  measureCompositorWidth,
  measureElement,
  measureElementWidth,
  ROW_GAP,
  SubtreeMetrics,
} from './schema-layout-measure';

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

interface LayoutAcc {
  elements: ElementLayoutNode[];
  compositors: CompositorLayoutNode[];
  attributeBoxes: AttributesLayoutNode[];
  enclosures: TypeEnclosureRect[];
  connectors: ConnectorSegment[];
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

  acc.connectors.push({ x1: x + cw, y1: anchorY, x2: spineX, y2: anchorY, dashed: false });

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
    acc.connectors.push({ x1: spineX, y1: a.y, x2: childX, y2: a.y, dashed: a.optional });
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
      childItems.push({ kind: 'child', item: ch, metrics: measureChildItem(ch, opts, depth + 1) });
    }
  }

  let spineEntryX = x + boxW;

  if (comp) {
    const compX = x + boxW + GAP_ELEM_TO_COMP;
    const cw = measureCompositorWidth(comp);
    acc.connectors.push({ x1: x + boxW, y1: anchorY, x2: compX, y2: anchorY, dashed: false });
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

  acc.connectors.push({ x1: spineEntryX, y1: anchorY, x2: spineX, y2: anchorY, dashed: false });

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
    acc.connectors.push({ x1: spineX, y1: a.y, x2: childX, y2: a.y, dashed: a.optional });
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
