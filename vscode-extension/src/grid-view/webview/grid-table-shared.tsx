import { JSX } from 'preact';
import { GridSelectionModel } from '../model/grid-selection';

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
      {'\u229f'}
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
      {'\u21c6'}
    </span>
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
