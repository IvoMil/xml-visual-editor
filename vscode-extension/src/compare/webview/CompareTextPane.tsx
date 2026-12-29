import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  computeInlineDiff,
  type AlignedTextRow,
  type TextDiffBlock,
} from '../compare-blocks';

interface CompareTextPaneProps {
  rows: AlignedTextRow[];
  blocks: TextDiffBlock[];
  activeBlockIndex: number;
  manualRange: { startRow: number; endRow: number } | null;
  detailedDiff: boolean;
  showOnlyDiffs: boolean;
  onSelectBlock: (blockIndex: number) => void;
  onManualSelectRange: (range: { startRow: number; endRow: number } | null) => void;
}

export function CompareTextPane(props: CompareTextPaneProps): JSX.Element {
  const {
    rows,
    blocks,
    activeBlockIndex,
    manualRange,
    detailedDiff,
    showOnlyDiffs,
    onSelectBlock,
    onManualSelectRange,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const [dragAnchor, setDragAnchor] = useState<number | null>(null);
  const anchorRowRef = useRef<number | null>(null);

  const visibleRows = useMemo(() => {
    if (!showOnlyDiffs) return rows;
    const keep = new Set<number>();
    for (const blk of blocks) {
      const lo = Math.max(0, blk.startRow - 2);
      const hi = Math.min(rows.length - 1, blk.endRow + 2);
      for (let i = lo; i <= hi; i++) keep.add(i);
    }
    return rows.filter((r) => keep.has(r.rowIndex));
  }, [rows, blocks, showOnlyDiffs]);

  const activeBlock = activeBlockIndex >= 0 ? blocks[activeBlockIndex] : undefined;

  useEffect(() => {
    if (manualRange || !activeBlock) return;
    const target = containerRef.current?.querySelector<HTMLElement>(
      `[data-row-index="${activeBlock.startRow}"]`,
    );
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeBlock, manualRange]);

  useEffect(() => {
    if (dragAnchor === null) return;
    const onUp = (): void => setDragAnchor(null);
    window.addEventListener('mouseup', onUp);
    return (): void => window.removeEventListener('mouseup', onUp);
  }, [dragAnchor]);

  const handleRowMouseDown = (row: AlignedTextRow, ev: MouseEvent): void => {
    if (ev.button !== 0) return;
    if (ev.shiftKey && anchorRowRef.current !== null) {
      ev.preventDefault();
      onManualSelectRange({
        startRow: Math.min(anchorRowRef.current, row.rowIndex),
        endRow: Math.max(anchorRowRef.current, row.rowIndex),
      });
      return;
    }
    anchorRowRef.current = row.rowIndex;
    setDragAnchor(row.rowIndex);
    if (row.blockIndex >= 0) {
      onManualSelectRange(null);
      onSelectBlock(row.blockIndex);
    } else {
      onManualSelectRange({ startRow: row.rowIndex, endRow: row.rowIndex });
    }
  };

  const handleRowMouseEnter = (row: AlignedTextRow): void => {
    if (dragAnchor === null || dragAnchor === row.rowIndex) return;
    onManualSelectRange({
      startRow: Math.min(dragAnchor, row.rowIndex),
      endRow: Math.max(dragAnchor, row.rowIndex),
    });
  };

  if (visibleRows.length === 0) {
    return (
      <div class="cmp-empty" data-testid="compare-text-pane">
        {showOnlyDiffs ? 'No differences found.' : 'Empty document.'}
      </div>
    );
  }

  return (
    <div class="cmp-text-scroll" ref={containerRef} data-testid="compare-text-pane">
      <div class="cmp-text-table">
        {visibleRows.map((row) => {
          const isInManual =
            manualRange !== null &&
            row.rowIndex >= manualRange.startRow &&
            row.rowIndex <= manualRange.endRow;
          const isInActiveBlock =
            manualRange === null &&
            activeBlock !== undefined &&
            row.rowIndex >= activeBlock.startRow &&
            row.rowIndex <= activeBlock.endRow;
          const isSelected = isInManual || isInActiveBlock;
          const isTopEdge =
            (isInManual && row.rowIndex === manualRange.startRow) ||
            (isInActiveBlock && row.rowIndex === activeBlock.startRow);
          const isBottomEdge =
            (isInManual && row.rowIndex === manualRange.endRow) ||
            (isInActiveBlock && row.rowIndex === activeBlock.endRow);

          const inline =
            detailedDiff && row.status === 'modified'
              ? computeInlineDiff(row.leftContent, row.rightContent)
              : null;

          return (
            <div
              key={row.rowIndex}
              data-row-index={row.rowIndex}
              data-block-index={row.blockIndex >= 0 ? row.blockIndex : undefined}
              class={`cmp-text-row cmp-status-${row.status}${isSelected ? ' is-selected-block' : ''}${
                isTopEdge ? ' is-block-top' : ''
              }${isBottomEdge ? ' is-block-bottom' : ''}`}
              onMouseDown={(e) => handleRowMouseDown(row, e)}
              onMouseEnter={() => handleRowMouseEnter(row)}
            >
              <div class="cmp-line-num">{row.leftLine ?? ''}</div>
              <pre class={`cmp-code-cell ${row.leftLine === null ? 'cmp-missing' : ''}`}>
                {inline
                  ? inline.left.map((seg, i) => (
                      <span key={i} class={seg.changed ? 'cmp-inline-changed-left' : ''}>
                        {seg.text}
                      </span>
                    ))
                  : row.leftContent}
              </pre>
              <div class="cmp-grid-gutter">
                {row.status === 'modified'
                  ? '≠'
                  : row.status === 'added'
                    ? '+'
                    : row.status === 'removed'
                      ? '−'
                      : ''}
              </div>
              <div class="cmp-line-num">{row.rightLine ?? ''}</div>
              <pre class={`cmp-code-cell ${row.rightLine === null ? 'cmp-missing' : ''}`}>
                {inline
                  ? inline.right.map((seg, i) => (
                      <span key={i} class={seg.changed ? 'cmp-inline-changed-right' : ''}>
                        {seg.text}
                      </span>
                    ))
                  : row.rightContent}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}
