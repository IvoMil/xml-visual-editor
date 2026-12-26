import {
  SchemaCompositorNode,
  SchemaElementNode,
  SchemaListEntry,
} from '../../shared-protocol/schema-viewer-protocol';

export interface SchemaSearchHit {
  nodeId: string;
  label: string;
  typeName?: string;
  pathIds: string[];
}

export interface NavIndex {
  byId: Map<string, SchemaElementNode>;
  pathById: Map<string, SchemaElementNode[]>;
  compositorById: Map<string, SchemaCompositorNode>;
  attrOwnerById: Map<string, string>;
  navParentById: Map<string, string>;
  navChildrenById: Map<string, string[]>;
}

export function createNavIndex(): NavIndex {
  return {
    byId: new Map(),
    pathById: new Map(),
    compositorById: new Map(),
    attrOwnerById: new Map(),
    navParentById: new Map(),
    navChildrenById: new Map(),
  };
}

function addNavChild(idx: NavIndex, parentId: string, childId: string): void {
  idx.navParentById.set(childId, parentId);
  const list = idx.navChildrenById.get(parentId) ?? [];
  list.push(childId);
  idx.navChildrenById.set(parentId, list);
}

export function indexElements(
  node: SchemaElementNode,
  ancestors: SchemaElementNode[],
  navParentId: string | null,
  showAttributes: boolean,
  idx: NavIndex,
): void {
  const path = [...ancestors, node];
  idx.byId.set(node.id, node);
  idx.pathById.set(node.id, path);
  if (navParentId) {
    addNavChild(idx, navParentId, node.id);
  }

  if (showAttributes && node.attributes && node.attributes.length > 0) {
    const attrId = `attrs-${node.id}`;
    idx.attrOwnerById.set(attrId, node.id);
    addNavChild(idx, node.id, attrId);
  }

  if (node.compositor) {
    idx.compositorById.set(node.compositor.id, node.compositor);
    for (const ch of node.compositor.children) {
      if (ch.itemKind === 'element') {
        indexElements(ch.element, path, node.id, showAttributes, idx);
      } else {
        indexNestedCompositor(ch.compositor, path, node.id, showAttributes, idx);
      }
    }
  }
}

function indexNestedCompositor(
  comp: SchemaCompositorNode,
  ancestors: SchemaElementNode[],
  navParentId: string,
  showAttributes: boolean,
  idx: NavIndex,
): void {
  idx.compositorById.set(comp.id, comp);
  addNavChild(idx, navParentId, comp.id);
  for (const ch of comp.children) {
    if (ch.itemKind === 'element') {
      indexElements(ch.element, ancestors, comp.id, showAttributes, idx);
    } else {
      indexNestedCompositor(ch.compositor, ancestors, comp.id, showAttributes, idx);
    }
  }
}

export function collectNestedCompositorIds(
  comp: SchemaCompositorNode,
  out: Set<string>,
): void {
  out.add(comp.id);
  for (const ch of comp.children) {
    if (ch.itemKind === 'compositor') {
      collectNestedCompositorIds(ch.compositor, out);
    }
  }
}

export function collectExpandIdsToDepth(
  node: SchemaElementNode,
  maxDepth: number,
  curDepth: number,
  out: Set<string>,
): void {
  if (curDepth >= maxDepth || node.isRecursive) return;
  if (node.hasChildren || node.compositor || (node.attributes && node.attributes.length > 0)) {
    out.add(node.id);
  }
  if (node.compositor) {
    out.add(node.compositor.id);
    collectCompositorExpandIds(node.compositor, maxDepth, curDepth, out);
  }
}

function collectCompositorExpandIds(
  comp: SchemaCompositorNode,
  maxDepth: number,
  curDepth: number,
  out: Set<string>,
): void {
  for (const ch of comp.children) {
    if (ch.itemKind === 'element') {
      collectExpandIdsToDepth(ch.element, maxDepth, curDepth + 1, out);
    } else if (curDepth < maxDepth) {
      out.add(ch.compositor.id);
      collectCompositorExpandIds(ch.compositor, maxDepth, curDepth, out);
    }
  }
}

export function collectSearchHits(
  node: SchemaElementNode,
  ancestors: string[],
  queryLower: string,
  out: SchemaSearchHit[],
): void {
  const pathIds = [...ancestors, node.id];
  const hay = `${node.name} ${node.typeName ?? ''} ${node.documentation ?? ''}`.toLowerCase();
  if (hay.includes(queryLower)) {
    out.push({
      nodeId: node.id,
      label: node.prefix ? `${node.prefix}:${node.name}` : node.name,
      typeName: node.typeName,
      pathIds,
    });
  }
  if (node.compositor) {
    collectCompositorHits(node.compositor, [...pathIds, node.compositor.id], queryLower, out);
  }
}

function collectCompositorHits(
  comp: SchemaCompositorNode,
  ancestors: string[],
  queryLower: string,
  out: SchemaSearchHit[],
): void {
  for (const ch of comp.children) {
    if (ch.itemKind === 'element') {
      collectSearchHits(ch.element, ancestors, queryLower, out);
    } else {
      collectCompositorHits(ch.compositor, [...ancestors, ch.compositor.id], queryLower, out);
    }
  }
}

export function resolveElementForNavId(
  nav: NavIndex,
  navId: string | null,
): SchemaElementNode | null {
  if (!navId) return null;
  const direct = nav.byId.get(navId);
  if (direct) return direct;
  const attrOwner = nav.attrOwnerById.get(navId);
  if (attrOwner) return nav.byId.get(attrOwner) ?? null;
  let cur: string | undefined = nav.navParentById.get(navId);
  while (cur) {
    const el = nav.byId.get(cur);
    if (el) return el;
    cur = nav.navParentById.get(cur);
  }
  return null;
}

export function resolveInitialListEntryId(
  entries: SchemaListEntry[],
  focusNode: SchemaElementNode | null,
  rootNodeName: string,
  previousId: string | null,
): string | null {
  const matched = entries.find(
    (e) =>
      (focusNode?.typeName && e.name === focusNode.typeName) ||
      (focusNode && e.name === focusNode.name) ||
      e.name === rootNodeName,
  );
  if (matched) return matched.id;
  if (previousId && entries.some((e) => e.id === previousId)) return previousId;
  const firstSym = entries.find((e) => e.kind === 'element') ?? entries[0] ?? null;
  return firstSym?.id ?? null;
}
