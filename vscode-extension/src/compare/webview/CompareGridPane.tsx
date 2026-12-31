import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GridTreeNodeData } from '../../grid-view/grid-view-types';
import { computeGridCols } from '../../grid-view/model/compute-grid-cols';
import { GridModel } from '../../grid-view/model/grid-model';
import { GridSelectionModel } from '../../grid-view/model/grid-selection';
import { createToggleState, type ToggleState } from '../../grid-view/model/toggle-state';
import { renderCommentRow, renderTreeNode } from '../../grid-view/webview/GridTreeView';
import type { CompareDiffItem } from '../../shared-protocol/compare-protocol';
import type { GridDiffBlock } from '../compare-blocks';
import { computeInlineCharDiff } from '../compare-char-diff';

interface CompareGridPaneProps {
  leftTree?: GridTreeNodeData;
  rightTree?: GridTreeNodeData;
  diffs: CompareDiffItem[];
  blocks: GridDiffBlock[];
  activeBlockIndex: number;
  manualDiffIndices: number[] | null;
  onSelectBlock: (blockIndex: number) => void;
  onManualSelectDiffs: (diffIndices: number[] | null) => void;
}

function expandDiffAncestors(model: GridModel, nodeIds: string[]): void {
  const root = model.getRoot();
  if (!root) return;
  root.isExpanded = true;
  for (const id of nodeIds) {
    if (!id) continue;
    const parts = id.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      if (part.startsWith('@') || part.startsWith('#comment')) break;
      acc += `/${part}`;
      const n = model.findNode(acc);
      if (n) n.isExpanded = true;
    }
  }
}

function splitNodeParentAndTag(nodeId: string): { parentId: string; tag: string } | null {
  const slash = nodeId.lastIndexOf('/');
  if (slash <= 0) return null;
  const parentId = nodeId.slice(0, slash);
  const tail = nodeId.slice(slash + 1).replace(/\[\d+\]$/, '');
  return { parentId, tag: tail };
}

function findMatchingElement(
  container: HTMLElement,
  nodeId: string,
  attrName: string,
  docCommentInsertPos?: number,
): HTMLElement | null {
  if (!nodeId) return null;
  const escapedNode = CSS.escape(nodeId);
  if (attrName) {
    const attrRow = container.querySelector<HTMLElement>(
      `.g-row[data-node-id="${CSS.escape(`${nodeId}/@${attrName}`)}"]`,
    );
    if (attrRow) return attrRow;
    const row = container.querySelector<HTMLElement>(`.g-row[data-node-id="${escapedNode}"]`);
    if (row) {
      const cells = row.querySelectorAll<HTMLElement>('.t-cell[data-cell-column-id]');
      const suffix = `#col/@${attrName}`;
      for (const c of cells) {
        if (c.dataset.cellColumnId?.endsWith(suffix)) return c;
      }
      return row;
    }
    return null;
  }

  if (nodeId.startsWith('/#comment[')) {
    const matches = container.querySelectorAll<HTMLElement>(`.g-row[data-node-id="${escapedNode}"]`);
    if (matches.length > 0) {
      return docCommentInsertPos === -1 ? matches[matches.length - 1] : matches[0];
    }
  }

  const exact = container.querySelector<HTMLElement>(`.g-row[data-node-id="${escapedNode}"]`);
  if (exact) return exact;

  const split = splitNodeParentAndTag(nodeId);
  if (split) {
    const parentRow = container.querySelector<HTMLElement>(
      `.g-row[data-node-id="${CSS.escape(split.parentId)}"]`,
    );
    if (parentRow) {
      if (split.tag.startsWith('#comment')) {
        const commentCell = parentRow.querySelector<HTMLElement>('.t-cell.t-cell-comment');
        if (commentCell) return commentCell;
      }
      const cells = parentRow.querySelectorAll<HTMLElement>('.t-cell[data-cell-column-id]');
      const suffix = `#col/${split.tag}`;
      for (const c of cells) {
        if (c.dataset.cellColumnId?.endsWith(suffix)) return c;
      }
      return parentRow;
    }
  }
  return null;
}

function clearInlineCharDiffs(container: HTMLElement): void {
  const marked = container.querySelectorAll<HTMLElement>('[data-cmp-orig-text]');
  for (const el of marked) {
    el.textContent = el.dataset.cmpOrigText ?? '';
    delete el.dataset.cmpOrigText;
  }
}

function applyInlineCharDiffToElement(
  el: HTMLElement,
  side: 'left' | 'right',
  leftValue: string,
  rightValue: string,
): void {
  if (!leftValue || !rightValue || leftValue === rightValue) return;
  const host = el.classList.contains('t-cell')
    ? el
    : el.querySelector<HTMLElement>(':scope > .c-value, :scope > .c-comment > .comment-text');
  if (!host || host.querySelector('.expand-toggle')) return;
  const currentText = host.textContent ?? '';
  const targetText = side === 'left' ? leftValue : rightValue;
  if (currentText !== targetText) return;

  const { leftSegs, rightSegs } = computeInlineCharDiff(leftValue, rightValue);
  const segs = side === 'left' ? leftSegs : rightSegs;
  if (!segs.some((s) => s.changed)) return;

  host.dataset.cmpOrigText = currentText;
  host.textContent = '';
  const markCls = side === 'left' ? 'cmp-char-del' : 'cmp-char-ins';
  for (const seg of segs) {
    if (seg.changed) {
      const mk = document.createElement('mark');
      mk.className = markCls;
      mk.textContent = seg.text;
      host.appendChild(mk);
    } else {
      host.appendChild(document.createTextNode(seg.text));
    }
  }
}

function applyPaneHighlights(
  container: HTMLElement | null,
  side: 'left' | 'right',
  diffs: readonly CompareDiffItem[],
  activeDiffSet: ReadonlySet<number>,
): HTMLElement | null {
  if (!container) return null;
  clearInlineCharDiffs(container);
  const prev = container.querySelectorAll<HTMLElement>(
    '.cmp-g-modified, .cmp-g-added, .cmp-g-removed, .cmp-g-active',
  );
  for (const el of prev) {
    el.classList.remove('cmp-g-modified', 'cmp-g-added', 'cmp-g-removed', 'cmp-g-active');
    delete el.dataset.cmpDiffIndex;
  }

  let firstActiveEl: HTMLElement | null = null;
  for (const d of diffs) {
    const nodeId = side === 'left' ? d.leftNodeId : d.rightNodeId;
    if (!nodeId) continue;
    const insertPos = side === 'left' ? d.leftInsertPos : d.rightInsertPos;
    const el = findMatchingElement(container, nodeId, d.attrName, insertPos);
    if (!el) continue;
    el.classList.add(`cmp-g-${d.kind}`);
    el.dataset.cmpDiffIndex = String(d.diffIndex);
    if (d.kind === 'modified') {
      applyInlineCharDiffToElement(el, side, d.leftValue, d.rightValue);
    }
    if (activeDiffSet.has(d.diffIndex)) {
      el.classList.add('cmp-g-active');
      if (!firstActiveEl) firstActiveEl = el;
    }
  }
  return firstActiveEl;
}

function renderRealGrid(
  model: GridModel,
  toggleState: ToggleState,
  selection: GridSelectionModel,
): JSX.Element {
  const root = model.getRoot();
  if (!root) return <div class="cmp-empty">Empty XML</div>;
  const totalCols = computeGridCols(root, {
    isTableModeOn: (p) => toggleState.isTableModeOn(p.nodeId, p.isTableLike),
    isFlipped: (p) => toggleState.isFlipped(p.nodeId),
  });
  const ctx = { toggleState, selection, readOnly: true };
  return (
    <div
      class="grid-root"
      role="tree"
      style={{ gridTemplateColumns: `repeat(${totalCols}, max-content) minmax(max-content, 1fr)` }}
    >
      {root.preRootComments.map((c, idx) =>
        renderCommentRow(c, 0, selection, `pre-${c.nodeId}-${idx}`),
      )}
      {renderTreeNode(root, 0, ctx)}
      {root.postRootComments.map((c, idx) =>
        renderCommentRow(c, 0, selection, `post-${c.nodeId}-${idx}`),
      )}
    </div>
  );
}

export function CompareGridPane(props: CompareGridPaneProps): JSX.Element {
  const {
    leftTree,
    rightTree,
    diffs,
    blocks,
    activeBlockIndex,
    manualDiffIndices,
    onSelectBlock,
    onManualSelectDiffs,
  } = props;

  const [renderTick, setRenderTick] = useState(0);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const syncingScrollRef = useRef(false);
  const anchorDiffRef = useRef<number | null>(null);

  const leftToggleRef = useRef<ToggleState>(createToggleState());
  const rightToggleRef = useRef<ToggleState>(createToggleState());
  const emptySelRef = useRef<GridSelectionModel>(new GridSelectionModel());

  const leftModel = useMemo(() => {
    const m = new GridModel();
    if (leftTree) {
      m.setTreeData(leftTree);
      expandDiffAncestors(
        m,
        diffs.map((d) => d.leftNodeId || d.leftParentId),
      );
    }
    return m;
  }, [leftTree, diffs]);

  const rightModel = useMemo(() => {
    const m = new GridModel();
    if (rightTree) {
      m.setTreeData(rightTree);
      expandDiffAncestors(
        m,
        diffs.map((d) => d.rightNodeId || d.rightParentId),
      );
    }
    return m;
  }, [rightTree, diffs]);

  const activeDiffSet = useMemo(() => {
    if (manualDiffIndices && manualDiffIndices.length > 0) {
      return new Set(manualDiffIndices);
    }
    const blk = activeBlockIndex >= 0 ? blocks[activeBlockIndex] : undefined;
    return new Set(blk ? blk.diffIndices : []);
  }, [manualDiffIndices, blocks, activeBlockIndex]);

  useEffect(() => {
    const lEl = applyPaneHighlights(leftScrollRef.current, 'left', diffs, activeDiffSet);
    const rEl = applyPaneHighlights(rightScrollRef.current, 'right', diffs, activeDiffSet);
    (lEl ?? rEl)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [diffs, activeDiffSet, renderTick, leftModel, rightModel]);

  const handleScroll = (source: 'left' | 'right'): void => {
    if (syncingScrollRef.current) return;
    const src = source === 'left' ? leftScrollRef.current : rightScrollRef.current;
    const dst = source === 'left' ? rightScrollRef.current : leftScrollRef.current;
    if (!src || !dst) return;
    syncingScrollRef.current = true;
    dst.scrollTop = src.scrollTop;
    dst.scrollLeft = src.scrollLeft;
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  };

  const handlePaneClick = (side: 'left' | 'right', ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const expandBtn = target.closest<HTMLElement>('.expand-toggle');
    if (expandBtn) {
      ev.stopPropagation();
      const nid =
        expandBtn.dataset.nodeId ?? expandBtn.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
      if (nid) {
        const primary = side === 'left' ? leftModel : rightModel;
        const secondary = side === 'left' ? rightModel : leftModel;
        const cur = primary.findNode(nid);
        if (cur) {
          const nextExp = !cur.isExpanded;
          cur.isExpanded = nextExp;
          const twin = secondary.findNode(nid);
          if (twin) twin.isExpanded = nextExp;
          setRenderTick((t) => t + 1);
        }
      }
      return;
    }

    const toggleBtn = target.closest<HTMLElement>(
      '[data-action="toggle-table-mode"], [data-action="toggle-flip"]',
    );
    if (toggleBtn) {
      ev.stopPropagation();
      const key = toggleBtn.dataset.toggleTarget ?? toggleBtn.dataset.parentNodeId;
      const action = toggleBtn.dataset.action;
      if (key && action) {
        for (const ts of [leftToggleRef.current, rightToggleRef.current]) {
          if (action === 'toggle-table-mode') {
            ts.setTableMode(key, toggleBtn.dataset.state !== 'on');
          } else {
            ts.setFlipped(key, toggleBtn.dataset.state !== 'on');
          }
        }
        setRenderTick((t) => t + 1);
      }
      return;
    }

    const diffHost = target.closest<HTMLElement>('[data-cmp-diff-index]');
    let clickedDiffs: number[] = [];
    if (diffHost?.dataset.cmpDiffIndex !== undefined) {
      clickedDiffs = [Number(diffHost.dataset.cmpDiffIndex)];
    } else {
      const rowEl = target.closest<HTMLElement>('.g-row[data-node-id]');
      const nid = rowEl?.dataset.nodeId;
      if (nid) {
        clickedDiffs = diffs
          .filter((d) => {
            const sideId = side === 'left' ? d.leftNodeId : d.rightNodeId;
            return sideId === nid || sideId.startsWith(`${nid}/`);
          })
          .map((d) => d.diffIndex);
      }
    }
    if (clickedDiffs.length === 0) return;

    const primaryDiff = clickedDiffs[0];
    if (ev.ctrlKey || ev.metaKey) {
      const next = new Set(activeDiffSet);
      for (const idx of clickedDiffs) {
        if (next.has(idx)) next.delete(idx);
        else next.add(idx);
      }
      anchorDiffRef.current = primaryDiff;
      onManualSelectDiffs(next.size > 0 ? Array.from(next).sort((a, b) => a - b) : null);
    } else if (ev.shiftKey && anchorDiffRef.current !== null) {
      const lo = Math.min(anchorDiffRef.current, primaryDiff);
      const hi = Math.max(anchorDiffRef.current, primaryDiff);
      const range: number[] = [];
      for (let i = lo; i <= hi; i++) range.push(i);
      onManualSelectDiffs(range);
    } else {
      anchorDiffRef.current = primaryDiff;
      const blk = blocks.find((b) => b.diffIndices.includes(primaryDiff));
      if (blk) {
        onManualSelectDiffs(null);
        onSelectBlock(blk.blockIndex);
      } else {
        onManualSelectDiffs(clickedDiffs);
      }
    }
  };

  if (!leftTree && !rightTree) {
    return <div class="cmp-empty">No XML grid structure available to display.</div>;
  }

  return (
    <div class="cmp-grid-split" data-testid="compare-grid-pane">
      <div
        class="cmp-grid-pane"
        ref={leftScrollRef}
        data-testid="compare-grid-left"
        onScroll={() => handleScroll('left')}
        onClick={(e) => handlePaneClick('left', e)}
      >
        {renderRealGrid(leftModel, leftToggleRef.current, emptySelRef.current)}
      </div>

      <div class="cmp-grid-divider" />

      <div
        class="cmp-grid-pane"
        ref={rightScrollRef}
        data-testid="compare-grid-right"
        onScroll={() => handleScroll('right')}
        onClick={(e) => handlePaneClick('right', e)}
      >
        {renderRealGrid(rightModel, rightToggleRef.current, emptySelRef.current)}
      </div>
    </div>
  );
}
