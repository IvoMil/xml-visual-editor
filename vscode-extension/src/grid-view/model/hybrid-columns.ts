import { GridNode } from './grid-node';
import { GridTableRunUnion } from '../grid-view-types';

/** True iff a child element's column is chevron-bearing (has sub-elements or attributes). */
export function isChevronBearingChild(child: GridNode | undefined): boolean {
  if (!child || child.type !== 'element') return false;
  return child.children.some((c) => c.type === 'element') || child.attributes.length > 0;
}

/** A hybrid-mode column descriptor. */
export interface HybridColumn {
  readonly kind: 'attr' | 'elem-scalar' | 'elem-chevron' | 'comment';
  readonly name: string;
}

/** Topological right-to-left merge so optional fields seen only in later rows
 *  appear directly before their following sibling instead of at the end. */
export function mergeOrderedUnion(dest: string[], rowNames: readonly string[]): void {
  let nextKnownPos = dest.length;
  for (let k = rowNames.length - 1; k >= 0; k--) {
    const name = rowNames[k];
    const idx = dest.indexOf(name);
    if (idx >= 0) {
      nextKnownPos = idx;
    } else {
      dest.splice(nextKnownPos, 0, name);
    }
  }
}

/** Build deterministic comment column suffix keyed by following sibling element name. */
export function commentColumnKey(anchorElemName: string, slotIndex: number): string {
  return slotIndex <= 1 ? `#comment@${anchorElemName}` : `#comment@${anchorElemName}[${slotIndex}]`;
}

/** Parse a comment column suffix (`#comment` or `#comment@<anchor>[<slot>]`). */
export function parseCommentColumnKey(
  suffix: string,
): { anchor: string; slotIndex: number } | null {
  if (suffix === '#comment') return { anchor: '*', slotIndex: 1 };
  if (!suffix.startsWith('#comment@')) return null;
  let rest = suffix.slice('#comment@'.length);
  let slotIndex = 1;
  const m = /\[(\d+)\]$/.exec(rest);
  if (m) {
    slotIndex = Math.max(1, parseInt(m[1], 10));
    rest = rest.slice(0, m.index);
  }
  return { anchor: rest, slotIndex };
}

/** Locate the exact row-internal comment `GridNode` corresponding to a comment column suffix. */
export function findRowCommentForSuffix(
  row: GridNode,
  suffix: string,
): GridNode | undefined {
  const parsed = parseCommentColumnKey(suffix);
  if (!parsed) return undefined;
  let seen = 0;
  for (let i = 0; i < row.children.length; i++) {
    const ch = row.children[i];
    if (ch.type !== 'comment') continue;
    if (parsed.anchor === '*') {
      seen += 1;
      if (seen === parsed.slotIndex) return ch;
      continue;
    }
    let nextElem = '';
    for (let j = i + 1; j < row.children.length; j++) {
      if (row.children[j].type === 'element') {
        nextElem = row.children[j].name;
        break;
      }
    }
    if (nextElem === parsed.anchor) {
      seen += 1;
      if (seen === parsed.slotIndex) return ch;
    }
  }
  return undefined;
}

/** Insert XMLSpy-style `<!--` comment columns for every row-internal comment slot in XML child order. */
export function mergeCommentColumn(
  cols: readonly HybridColumn[],
  nodes: readonly GridNode[],
): HybridColumn[] {
  const maxPerAnchor = new Map<string, number>();
  for (const n of nodes) {
    const rowCounts = new Map<string, number>();
    for (let i = 0; i < n.children.length; i++) {
      if (n.children[i].type !== 'comment') continue;
      let anchor = '';
      for (let j = i + 1; j < n.children.length; j++) {
        if (n.children[j].type === 'element') {
          anchor = n.children[j].name;
          break;
        }
      }
      const nextCount = (rowCounts.get(anchor) ?? 0) + 1;
      rowCounts.set(anchor, nextCount);
      if (nextCount > (maxPerAnchor.get(anchor) ?? 0)) {
        maxPerAnchor.set(anchor, nextCount);
      }
    }
  }
  if (maxPerAnchor.size === 0) return cols.slice();

  const out: HybridColumn[] = [];
  const emittedAnchors = new Set<string>();
  for (const col of cols) {
    if (col.kind !== 'attr' && !emittedAnchors.has(col.name)) {
      const count = maxPerAnchor.get(col.name) ?? 0;
      for (let k = 1; k <= count; k++) {
        out.push({ kind: 'comment', name: commentColumnKey(col.name, k) });
      }
      emittedAnchors.add(col.name);
    }
    out.push(col);
  }
  for (const [anchor, count] of maxPerAnchor.entries()) {
    if (emittedAnchors.has(anchor)) continue;
    for (let k = 1; k <= count; k++) {
      out.push({ kind: 'comment', name: commentColumnKey(anchor, k) });
    }
  }
  return out;
}

/** Derive column list from the first row's shape. */
export function deriveHybridColumns(head: GridNode): HybridColumn[] {
  const cols: HybridColumn[] = [];
  for (const a of head.attributes) cols.push({ kind: 'attr', name: a.name });
  for (const c of head.children) {
    if (c.type !== 'element') continue;
    cols.push({
      kind: isChevronBearingChild(c) ? 'elem-chevron' : 'elem-scalar',
      name: c.name,
    });
  }
  return cols;
}

/** Derive column list from the engine-supplied union-shape descriptor. */
export function deriveColumnsFromUnion(
  run: GridTableRunUnion,
  nodes: readonly GridNode[],
): HybridColumn[] {
  const cols: HybridColumn[] = [];
  for (const a of run.attrUnion) cols.push({ kind: 'attr', name: a });
  for (const name of run.childUnion) {
    let chevron = false;
    for (const n of nodes) {
      const c = n.children.find((x) => x.type === 'element' && x.name === name);
      if (isChevronBearingChild(c)) {
        chevron = true;
        break;
      }
    }
    cols.push({ kind: chevron ? 'elem-chevron' : 'elem-scalar', name });
  }
  return cols;
}

/** Resolve a (row, col) cell value. `text` is the inline text for
 *  attr/scalar/comment columns; `child` points at the chevron or comment child. */
export function resolveCell(
  row: GridNode,
  col: HybridColumn,
): { text: string; child?: GridNode } {
  if (col.kind === 'attr') {
    const a = row.attributes.find((x) => x.name === col.name);
    return { text: a ? a.value : '' };
  }
  if (col.kind === 'comment') {
    const cm = findRowCommentForSuffix(row, col.name);
    return { text: cm ? cm.value : '', child: cm };
  }
  const child = row.children.find((c) => c.type === 'element' && c.name === col.name);
  if (col.kind === 'elem-scalar') {
    return { text: child?.value ?? '', child };
  }
  return { text: '', child };
}
