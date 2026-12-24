import { GridNode } from '../model/grid-node';
import { GridSelectionModel } from '../model/grid-selection';
import { GridTableRunUnion } from '../grid-view-types';
import { attrColumnId, elemColumnId } from '../model/grid-selection-entry';
import { columnHeaderSelectedSuffix } from './emit-cell-selection';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/** True iff a child element's column is chevron-bearing — has
 *  sub-elements or attributes. */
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

/** Insert XMLSpy-style `<!--` comment columns for EVERY row-internal comment slot
 *  (e.g. both before `<description>` and before `<columns>`), in exact XML child order. */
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
  // Trailing comments (after last element) or comments anchored to an unseen element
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
      if (isChevronBearingChild(c)) { chevron = true; break; }
    }
    cols.push({ kind: chevron ? 'elem-chevron' : 'elem-scalar', name });
  }
  return cols;
}

/** Render a chevron-bearing cell's visible content (collapsed OR expanded
 *  label). `extraStyle` is appended to the inline `style` attribute so
 *  callers can stamp `grid-row: span N` for column-scoped drill-down. */
export function renderChevronCell(
  child: GridNode | undefined,
  gridCol: string,
  axisSuffix = '',
  cellColumnId = '',
  extraStyle = '',
): string {
  const colAttr = cellColumnId
    ? ` data-cell-column-id="${escapeAttr(cellColumnId)}"`
    : '';
  if (!child) {
    return `<span class="t-cell g-editable${axisSuffix}"${colAttr} style="grid-column: ${gridCol};${extraStyle}"></span>`;
  }
  const chevron = child.isExpanded ? '\u25bc' : '\u25b6';
  const toggleHtml =
    `<span class="expand-toggle cell-toggle" data-node-id="${escapeAttr(child.nodeId)}"` +
    ` data-expanded="${child.isExpanded}">${chevron}</span>`;
  const sameNameRun = child.siblingCount > 1 ? `(${child.siblingCount})` : '\u2026';
  return (
    `<span class="t-cell t-cell-hybrid g-editable${axisSuffix}"${colAttr} style="grid-column: ${gridCol};${extraStyle}">` +
    toggleHtml +
    `<span class="cell-elem-name">${escapeHtml(child.name)}</span> ` +
    `<span class="cell-hybrid-summary">${sameNameRun}</span>` +
    '</span>'
  );
}

/** Flipped variant of `renderChevronCell` — stamps `data-flip-row-id`
 *  for selection paint of original-row-kind selections. */
export function renderFlippedChevronCell(
  child: GridNode | undefined,
  gridCol: string,
  axisSuffix: string,
  flipRowId: string,
  extraStyle = '',
): string {
  const rowAttr = ` data-flip-row-id="${escapeAttr(flipRowId)}"`;
  if (!child) {
    return `<span class="t-cell g-editable${axisSuffix}"${rowAttr} style="grid-column: ${gridCol};${extraStyle}"></span>`;
  }
  const chevron = child.isExpanded ? '\u25bc' : '\u25b6';
  const toggleHtml =
    `<span class="expand-toggle cell-toggle" data-node-id="${escapeAttr(child.nodeId)}"` +
    ` data-expanded="${child.isExpanded}">${chevron}</span>`;
  const sameNameRun = child.siblingCount > 1 ? `(${child.siblingCount})` : '\u2026';
  return (
    `<span class="t-cell t-cell-hybrid g-editable${axisSuffix}"${rowAttr} style="grid-column: ${gridCol};${extraStyle}">` +
    toggleHtml +
    `<span class="cell-elem-name">${escapeHtml(child.name)}</span> ` +
    `<span class="cell-hybrid-summary">${sameNameRun}</span>` +
    '</span>'
  );
}

/** Emit the header row of a hybrid table region (unflipped layout). */
export function emitHybridHeader(
  cols: readonly HybridColumn[],
  depth: number,
  headerIndent: string,
  flipCorner: string,
  rows: string[],
  parentNodeId: string,
  selection: GridSelectionModel | undefined,
): void {
  rows.push(
    `<div class="g-row r-trow t-header g-col-headers d-${depth}" data-depth="${depth}" style="--depth: ${depth}">`,
  );
  rows.push(headerIndent);
  rows.push(flipCorner);
  let colIdx = 1;
  for (const col of cols) {
    const gc = `${depth + 2 + colIdx} / ${depth + 3 + colIdx}`;
    const klass = col.kind === 'attr' ? 'attr-col-header' : 'elem-col-header';
    const prefix = col.kind === 'attr' ? '=' : '&lt;&gt;';
    const cid =
      col.kind === 'attr'
        ? attrColumnId(parentNodeId, col.name)
        : elemColumnId(parentNodeId, col.name);
    const selSuffix = columnHeaderSelectedSuffix(cid, selection);
    rows.push(
      `<span class="t-cell t-th g-col-header ${klass}${selSuffix}"` +
        ` data-column-id="${escapeAttr(cid)}" style="grid-column: ${gc};">${prefix} ${escapeHtml(
          col.name,
        )}</span>`,
    );
    colIdx++;
  }
  rows.push('</div>');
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
  const child = row.children.find(
    (c) => c.type === 'element' && c.name === col.name,
  );
  if (col.kind === 'elem-scalar') {
    return { text: child?.value ?? '', child };
  }
  return { text: '', child };
}
