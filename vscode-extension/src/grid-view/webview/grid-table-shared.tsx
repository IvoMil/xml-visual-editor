import { JSX } from 'preact';
import { GridSelectionModel } from '../model/grid-selection';
import { FlipTableSvgIcon, SortCycleIcon, TableModeOnSvgIcon } from '../../shared-ui/action-icons';

export type StyleObj = Record<string, string | number>;

export function IndentCells({
  count,
  gridRowSpan,
}: {
  count: number;
  gridRowSpan?: number;
}): JSX.Element {
  const cells: JSX.Element[] = [];
  for (let k = 1; k <= count; k++) {
    const style: StyleObj = { gridColumn: `${k} / ${k + 1}` };
    if (gridRowSpan && gridRowSpan > 1) {
      style.gridRow = `span ${gridRowSpan}`;
    }
    cells.push(
      <span
        key={`ind-${k}`}
        class="g-indent"
        data-ancestor-expanded="1"
        style={style}
      />,
    );
  }
  return <>{cells}</>;
}

export function TableModeOnIcon({ nodeId }: { nodeId: string }): JSX.Element {
  const label = 'Table-mode ON (click or F12 to collapse to tree)';
  return (
    <span
      class="g-icon g-tm-on toggle-icon"
      data-toggle-target={nodeId}
      data-parent-node-id={nodeId}
      data-action="toggle-table-mode"
      data-state="on"
      role="button"
      tabIndex={0}
      aria-pressed="true"
      aria-label={label}
      title={label}
    >
      <TableModeOnSvgIcon size={13} />
    </span>
  );
}

export function FlipIcon({
  nodeId,
  flipped,
}: {
  nodeId: string;
  flipped: boolean;
}): JSX.Element {
  const label = flipped
    ? 'Flip rows/columns: ON (click to restore)'
    : 'Flip rows/columns: OFF (click to transpose)';
  return (
    <span
      class="g-icon g-flip toggle-icon"
      data-flip-target={nodeId}
      data-parent-node-id={nodeId}
      data-action="toggle-flip"
      data-state={flipped ? 'on' : 'off'}
      role="button"
      tabIndex={0}
      aria-pressed={flipped ? 'true' : 'false'}
      aria-label={label}
      title={label}
    >
      <FlipTableSvgIcon size={13} />
    </span>
  );
}

export interface GridSortColumnSpec {
  columnId: string;
  direction: 'asc' | 'desc';
}

export function tableSortKey(tableParentId: string, rowTagName: string): string {
  return `${tableParentId}|${rowTagName}`;
}

/** 3-state cycle for multi-column sorting: off -> asc -> desc -> off. */
export function cycleTableSortSpecs(
  current: readonly GridSortColumnSpec[],
  columnId: string,
): GridSortColumnSpec[] {
  const idx = current.findIndex((s) => s.columnId === columnId);
  if (idx === -1) {
    return [...current, { columnId, direction: 'asc' }];
  }
  if (current[idx].direction === 'asc') {
    return current.map((s, i) => (i === idx ? { columnId, direction: 'desc' } : s));
  }
  return current.filter((_, i) => i !== idx);
}

/** Explicitly set/add a column sort direction (used by right-click context menu). */
export function setColumnSortSpec(
  current: readonly GridSortColumnSpec[],
  columnId: string,
  direction: 'asc' | 'desc',
): GridSortColumnSpec[] {
  const idx = current.findIndex((s) => s.columnId === columnId);
  if (idx === -1) {
    return [...current, { columnId, direction }];
  }
  return current.map((s, i) => (i === idx ? { columnId, direction } : s));
}

export function ColumnSortButton({
  tableParentId,
  rowTagName,
  columnId,
  colName,
  activeSpecs,
  onToggleColumnSort,
}: {
  tableParentId: string;
  rowTagName: string;
  columnId: string;
  colName: string;
  activeSpecs?: readonly GridSortColumnSpec[];
  onToggleColumnSort?: (tableParentId: string, columnId: string, rowTagName: string) => void;
}): JSX.Element {
  const specs = activeSpecs ?? [];
  const rankIdx = specs.findIndex((s) => s.columnId === columnId);
  const isSorted = rankIdx >= 0;
  const dir = isSorted ? specs[rankIdx].direction : undefined;
  const showRank = isSorted && specs.length > 1;
  const title = !isSorted
    ? `Sort table by ${colName} ascending (click again for descending, then off)`
    : dir === 'asc'
      ? `Sorted ${showRank ? `#${rankIdx + 1} ` : ''}ascending — click for descending`
      : `Sorted ${showRank ? `#${rankIdx + 1} ` : ''}descending — click to turn off`;

  return (
    <button
      type="button"
      class={`g-col-sort-btn${isSorted ? ' g-sort-active' : ''}`}
      data-sort-column-id={columnId}
      data-sort-state={dir ?? 'off'}
      data-sort-rank={showRank ? String(rankIdx + 1) : ''}
      title={title}
      onMouseDown={(ev): void => ev.stopPropagation()}
      onClick={(ev): void => {
        ev.stopPropagation();
        onToggleColumnSort?.(tableParentId, columnId, rowTagName);
      }}
    >
      <span class="g-sort-icon">
        <SortCycleIcon dir={dir} size={11} />
      </span>
      {showRank ? <sup class="g-sort-rank">{rankIdx + 1}</sup> : null}
    </button>
  );
}

export function FunnelIcon({ filled }: { filled: boolean }): JSX.Element {
  return (
    <svg
      class="g-funnel-svg"
      width="11"
      height="11"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path
        d="M1.5 2.5h13L9.5 8.2v5.3l-3-1.6V8.2L1.5 2.5z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
    </svg>
  );
}

export function ColumnFilterButton({
  columnId,
  colName,
  active,
  onOpenFilter,
}: {
  columnId: string;
  colName: string;
  active: boolean;
  onOpenFilter: (ev: MouseEvent) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      class={`g-col-filter-btn${active ? ' g-filter-active' : ''}`}
      data-filter-column-id={columnId}
      data-filter-active={active ? '1' : '0'}
      title={active ? `Filtered by ${colName} — click to edit or clear` : `Filter column ${colName}`}
      onMouseDown={(ev): void => ev.stopPropagation()}
      onClick={(ev): void => {
        ev.stopPropagation();
        onOpenFilter(ev);
      }}
    >
      <FunnelIcon filled={active} />
    </button>
  );
}

export function axisClass(
  rowId: string,
  columnId: string,
  selection: GridSelectionModel,
): string {
  if (selection.hasRow(rowId)) return ' selected';
  if (selection.hasColumn(columnId)) return ' column-selected';
  return '';
}
