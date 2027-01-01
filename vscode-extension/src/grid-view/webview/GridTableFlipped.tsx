import { JSX } from 'preact';
import { GridNode } from '../model/grid-node';
import { GridSelectionModel } from '../model/grid-selection';
import { attrColumnId, elemColumnId } from '../model/grid-selection-entry';
import { HybridColumn, resolveCell } from '../model/hybrid-columns';
import {
  ColumnFilterButton,
  ColumnSortButton,
  FlipIcon,
  type GridSortColumnSpec,
  IndentCells,
  StyleObj,
  TableModeOnIcon,
  axisClass,
  tableSortKey,
} from './grid-table-shared';
import {
  GridColumnFilter,
  collectDistinctColumnValues,
  isColumnFilterActive,
} from '../model/grid-column-filter';

export interface FlippedTableProps {
  nodes: readonly GridNode[];
  allNodes?: readonly GridNode[];
  cols: readonly HybridColumn[];
  textOnlyValueCol: boolean;
  depth: number;
  parentNodeId: string;
  iconKey: string;
  readOnly?: boolean;
  sectionSelected?: boolean;
  selection: GridSelectionModel;
  externalGutter?: boolean;
  activeSortSpecs?: readonly GridSortColumnSpec[];
  tableFilters?: ReadonlyMap<string, GridColumnFilter>;
  xpathHighlights?: ReadonlySet<string>;
  onToggleColumnSort?: (tableParentId: string, columnId: string, rowTagName: string) => void;
  onOpenColumnFilter?: (
    tableKey: string,
    columnId: string,
    colName: string,
    anchorEl: HTMLElement,
    distinctValues: Array<{ value: string; count: number }>,
  ) => void;
  renderDrillBox: (
    host: GridNode,
    gridColumn: string,
    parentRowId: string,
    hostColumnId: string,
    key: string,
    parentRow?: GridNode,
  ) => JSX.Element;
}

export function FlippedTableRegion({
  nodes,
  allNodes,
  cols,
  textOnlyValueCol,
  depth,
  parentNodeId,
  iconKey,
  readOnly = false,
  sectionSelected = false,
  selection,
  externalGutter = false,
  activeSortSpecs,
  tableFilters,
  xpathHighlights,
  onToggleColumnSort,
  onOpenColumnFilter,
  renderDrillBox,
}: FlippedTableProps): JSX.Element {
  const sourceNodes = allNodes ?? nodes;
  const rowTagName = sourceNodes[0]?.name ?? '';
  const tKey = tableSortKey(parentNodeId, rowTagName);
  const canSortTable = !readOnly && sourceNodes.length >= 2 && Boolean(onToggleColumnSort);
  const canFilterTable = sourceNodes.length >= 2 && Boolean(onOpenColumnFilter);
  const colOffset = externalGutter ? 0 : 1;
  const labelCol = `${1 + colOffset} / ${2 + colOffset}`;
  const dataPrefix = externalGutter ? 'max-content' : '38px max-content';
  const colTracks =
    nodes.length <= 1
      ? `${dataPrefix} minmax(max-content, 1fr)`
      : `${dataPrefix} repeat(${nodes.length - 1}, max-content) minmax(max-content, 1fr)`;
  const out: JSX.Element[] = [];

  out.push(
    <div
      key={`fhdr-${iconKey}`}
      class="g-row r-trow t-header r-flipped g-col-headers d-0"
      data-depth={0}
      style={{ '--depth': 0 }}
    >
      {externalGutter ? null : (
        <span
          class="g-indent g-tm-on-gutter"
          data-ancestor-expanded="1"
          style={{ gridColumn: '1 / 2' }}
        >
          {iconKey ? <TableModeOnIcon nodeId={iconKey} /> : null}
        </span>
      )}
      <span class="t-cell t-rowid g-flip-corner" style={{ gridColumn: labelCol }}>
        {iconKey ? <FlipIcon nodeId={iconKey} flipped={true} /> : '#'}
      </span>
      {nodes.map((n, i) => {
        const isOrigRowSel = selection.hasRow(n.nodeId);
        const isXPath = Boolean(xpathHighlights?.has(n.nodeId));
        return (
          <span
            key={n.nodeId}
            class={`t-cell t-th g-col-header${isOrigRowSel ? ' selected' : ''}${isXPath ? ' g-xpath-match' : ''}`}
            data-row-click-id={n.nodeId}
            style={{ gridColumn: `${2 + colOffset + i} / ${3 + colOffset + i}` }}
          >
            {i + 1}
          </span>
        );
      })}
    </div>,
  );

  for (const col of cols) {
    const cid =
      col.kind === 'attr'
        ? attrColumnId(parentNodeId, col.name)
        : elemColumnId(parentNodeId, col.name);
    const isColSel = selection.hasColumn(cid);
    const label = textOnlyValueCol
      ? 'Abc'
      : col.kind === 'comment'
        ? '<!--'
        : `${col.kind === 'attr' ? '=' : '<>'} ${col.name}`;

    const expandedDrills: Array<{ host: GridNode; gc: string; rowId: string }> = [];
    for (let i = 0; i < nodes.length; i++) {
      if (col.kind !== 'elem-chevron') continue;
      const { child } = resolveCell(nodes[i], col);
      if (child && child.isExpanded) {
        expandedDrills.push({
          host: child,
          gc: `${2 + colOffset + i} / ${3 + colOffset + i}`,
          rowId: nodes[i].nodeId,
        });
      }
    }
    const hasDrills = expandedDrills.length > 0;
    const spanCount = hasDrills ? 2 : 1;

    out.push(
      <div
        key={`frow-${cid}`}
        class={`g-row r-trow r-flipped d-0${isColSel ? ' selected column-selected' : ''}`}
        data-column-id={cid}
        data-depth={0}
        style={{ '--depth': 0 }}
      >
        {externalGutter ? null : <IndentCells count={1} gridRowSpan={spanCount} />}
        <span
          class={`t-cell t-rowid g-col-header${isColSel ? ' selected column-selected' : ''}`}
          data-column-id={cid}
          style={{
            gridColumn: labelCol,
            ...(hasDrills ? { gridRow: `span ${spanCount}` } : {}),
          }}
        >
          <span class="g-col-header-label">{label}</span>
          {canSortTable && col.kind !== 'comment' ? (
            <ColumnSortButton
              tableParentId={parentNodeId}
              rowTagName={rowTagName}
              columnId={cid}
              colName={col.name}
              activeSpecs={activeSortSpecs}
              onToggleColumnSort={onToggleColumnSort}
            />
          ) : null}
          {canFilterTable && col.kind !== 'comment' ? (
            <ColumnFilterButton
              columnId={cid}
              colName={col.name}
              active={isColumnFilterActive(tableFilters?.get(cid))}
              onOpenFilter={(ev): void => {
                const distinct = collectDistinctColumnValues(sourceNodes, col, textOnlyValueCol);
                onOpenColumnFilter?.(tKey, cid, col.name, ev.currentTarget as HTMLElement, distinct);
              }}
            />
          ) : null}
        </span>
        {nodes.map((n, i) => {
          const gc = `${2 + colOffset + i} / ${3 + colOffset + i}`;
          const selCls = axisClass(n.nodeId, cid, selection);
          if (textOnlyValueCol) {
            return (
              <span
                key={`${n.nodeId}-fv`}
                class={`t-cell g-editable${selCls}`}
                data-flip-row-id={n.nodeId}
                style={{ gridColumn: gc }}
              >
                {n.value}
              </span>
            );
          }
          const { text, child } = resolveCell(n, col);
          if (col.kind === 'elem-chevron') {
            const isHostExpanded = Boolean(child && child.isExpanded);
            const cellStyle: StyleObj = {
              gridColumn: gc,
              ...(hasDrills && !isHostExpanded ? { gridRow: `span ${spanCount}` } : {}),
            };
            if (!child) {
              return (
                <span
                  key={n.nodeId}
                  class={`t-cell g-editable${selCls}`}
                  data-flip-row-id={n.nodeId}
                  style={cellStyle}
                />
              );
            }
            const summary = child.siblingCount > 1 ? `(${child.siblingCount})` : '\u2026';
            return (
              <span
                key={n.nodeId}
                class={`t-cell t-cell-hybrid g-editable${selCls}`}
                data-flip-row-id={n.nodeId}
                style={cellStyle}
              >
                <span
                  class="expand-toggle cell-toggle"
                  data-node-id={child.nodeId}
                  data-expanded={child.isExpanded ? 'true' : 'false'}
                >
                  {child.isExpanded ? '\u25bc' : '\u25b6'}
                </span>
                <span class="cell-elem-name">{child.name}</span>{' '}
                <span class="cell-hybrid-summary">{summary}</span>
              </span>
            );
          }
          return (
            <span
              key={n.nodeId}
              class={`t-cell g-editable${selCls}`}
              data-flip-row-id={n.nodeId}
              style={{
                gridColumn: gc,
                ...(hasDrills ? { gridRow: `span ${spanCount}` } : {}),
              }}
            >
              {text}
            </span>
          );
        })}
      </div>,
    );

    for (const drill of expandedDrills) {
      out.push(
        renderDrillBox(
          drill.host,
          drill.gc,
          drill.rowId,
          cid,
          `fdrill-${cid}-${drill.host.nodeId}`,
        ),
      );
    }
  }

  return (
    <div class={`g-row r-tbox-wrap d-${depth}${sectionSelected ? ' section-selected' : ''}`} style={{ '--depth': depth }}>
      <IndentCells count={depth} />
      {externalGutter ? (
        <span
          class="g-indent g-tm-on-gutter g-tm-external"
          data-ancestor-expanded="1"
          style={{ gridColumn: `${depth + 1} / ${depth + 2}` }}
        >
          {iconKey ? <TableModeOnIcon nodeId={iconKey} /> : null}
        </span>
      ) : null}
      <div
        class={`g-table-box${sectionSelected ? ' section-selected' : ''}`}
        data-row-tag={rowTagName}
        style={{
          gridColumn: `${depth + (externalGutter ? 2 : 1)} / -1`,
          display: 'grid',
          gridTemplateColumns: colTracks,
        }}
      >
        {out}
      </div>
    </div>
  );
}
