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
  getLayoutMetrics,
  measureAttributesBox,
  measureChildItem,
  measureCompositor,
  measureCompositorWidth,
  measureElement,
  measureElementWidth,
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
  const m = getLayoutMetrics(opts.compact);
  const cm = measureCompositor(comp, opts, depth);
  const isExpanded = opts.expandedIds.has(comp.id);
  const cw = measureCompositorWidth(comp, opts.compact);
  const anchorY = y + cm.anchorOffsetY;

  acc.compositors.push({
    id: comp.id,
    kind: 'compositor',
    compositorId: comp.id,
    compositorKind: comp.kind,
    label: comp.label,
    x,
    y: anchorY - m.compHeight / 2,
    width: cw,
    height: m.compHeight,
    anchorY,
    isExpanded,
    isOptional: comp.minOccurs === 0,
    isRepeatable: comp.maxOccurs === null || comp.maxOccurs > 1,
    cardinality: formatCardinality(comp.minOccurs, comp.maxOccurs),
  });

  if (!isExpanded || comp.children.length === 0) return anchorY;

  const spineX = x + cw + m.gapCompToSpine;
  const childX = spineX + m.gapSpineToChild;
  const childAnchors: { y: number; optional: boolean }[] = [];
  let curY = y;

  for (const ch of comp.children) {
    const chm = measureChildItem(ch, opts, depth);
    const res = placeChildItem(ch, childX, curY, opts, depth, acc);
    childAnchors.push({ y: res.anchorY, optional: res.isOptional });
    curY += chm.height + m.rowGap;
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
  const m = getLayoutMetrics(opts.compact);
  const em = measureElement(node, opts, depth);
  const boxW = measureElementWidth(node, opts.compact);
  const anchorY = y + em.anchorOffsetY;
  const boxY = anchorY - m.boxHeight / 2;
  const card = formatCardinality(node.minOccurs, node.maxOccurs);
  const docChars = Math.max(22, Math.floor((boxW + 12) / 5.4));
  const docLines = opts.showInlineDocs ? wrapDocumentation(node.documentation, docChars) : [];
  const docY = boxY + m.boxHeight + (card ? m.cardinalityGap : 0) + m.docTopGap;
  const docHeight = docLines.length * m.docLineHeight;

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
    height: m.boxHeight,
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
  const attrMetrics = hasAttrs ? measureAttributesBox(node.attributes!, opts.compact) : null;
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
    const compX = x + boxW + m.gapElemToComp;
    const cw = measureCompositorWidth(comp, opts.compact);
    acc.connectors.push({ x1: x + boxW, y1: anchorY, x2: compX, y2: anchorY, dashed: false });
    acc.compositors.push({
      id: comp.id,
      kind: 'compositor',
      compositorId: comp.id,
      compositorKind: comp.kind,
      label: comp.label,
      x: compX,
      y: anchorY - m.compHeight / 2,
      width: cw,
      height: m.compHeight,
      anchorY,
      isExpanded: compExpanded,
      isOptional: comp.minOccurs === 0,
      isRepeatable: comp.maxOccurs === null || comp.maxOccurs > 1,
      cardinality: formatCardinality(comp.minOccurs, comp.maxOccurs),
    });
    spineEntryX = compX + cw;
  }

  if (childItems.length === 0) return anchorY;

  const encX = spineEntryX + m.gapCompToSpine - m.encPadLeft;
  const spineX = encX + m.encPadLeft;
  const childX = spineX + m.gapSpineToChild;

  const enclosureLabel =
    node.enclosureTypeName ??
    (node.typeName ? `${node.typePrefix ? `${node.typePrefix}:` : ''}${node.typeName}` : '');
  const minLabelW = enclosureLabel ? Math.ceil(enclosureLabel.length * (opts.compact ? 5.9 : 6.4)) + 20 : 0;
  const stackH =
    childItems.reduce((s, c) => s + c.metrics.height, 0) +
    Math.max(0, childItems.length - 1) * m.rowGap;
  const maxChildW = childItems.reduce((mx, c) => Math.max(mx, c.metrics.width), 0);
  const encH = m.encPadTop + stackH + m.encPadBottom;
  const encW = Math.max(
    m.encPadLeft + m.gapSpineToChild + maxChildW + m.encPadRight,
    minLabelW,
  );

  const firstAnchorOffset = m.encPadTop + childItems[0].metrics.anchorOffsetY;
  const lastTopOffset =
    m.encPadTop + stackH - childItems[childItems.length - 1].metrics.height;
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
  let curY = encY + m.encPadTop;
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
    curY += ci.metrics.height + m.rowGap;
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
  const m = getLayoutMetrics(opts.compact);
  const acc: LayoutAcc = {
    elements: [],
    compositors: [],
    attributeBoxes: [],
    enclosures: [],
    connectors: [],
  };

  const rootMetrics = measureElement(root, opts, 0);
  placeElement(root, m.canvasPad, m.canvasPad, opts, 0, acc);

  return {
    width: Math.ceil(rootMetrics.width + m.canvasPad * 2),
    height: Math.ceil(rootMetrics.height + m.canvasPad * 2),
    elements: acc.elements,
    compositors: acc.compositors,
    attributeBoxes: acc.attributeBoxes,
    enclosures: acc.enclosures,
    connectors: acc.connectors,
  };
}
