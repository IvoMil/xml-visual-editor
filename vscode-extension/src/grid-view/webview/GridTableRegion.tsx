import { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { GridNode } from '../model/grid-node';
import { GridSelectionModel } from '../model/grid-selection';
import { GridTableRunUnion } from '../grid-view-types';
import { GridValidationDiagnostic } from '../../shared-protocol/grid-protocol';
import { attrColumnId, elemColumnId } from '../model/grid-selection-entry';
import {
  HybridColumn,
  deriveColumnsFromUnion,
  deriveHybridColumns,
  isChevronBearingChild,
  mergeCommentColumn,
  mergeOrderedUnion,
  resolveCell,
} from '../model/hybrid-columns';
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
  GridTableFilterMap,
  collectDistinctColumnValues,
  isColumnFilterActive,
  rowMatchesTableFilters,
} from '../model/grid-column-filter';
import { FlippedTableRegion } from './GridTableFlipped';
import { GridDiagBadges, matchNodeDiagnostics, type NodeDiagnosticMatch, type SmartFixAnchor } from './grid-diagnostics-ui';
import {
  GridCellValue,
  type GridProRenderOptions,
  XPathCalcFooterRow,
  XPathCalcHeaderCell,
  isCellDirty,
} from './grid-cell-decorations';

export type { GridSortColumnSpec } from './grid-table-shared';

export interface TableRegionProps {
  nodes: readonly GridNode[];
  depth: number;
  parentNodeId: string;
  iconKey: string;
  flipped: boolean;
  readOnly?: boolean;
  sectionSelected?: boolean;
  selection: GridSelectionModel;
  tableRuns?: readonly GridTableRunUnion[];
  /** When true (single non-repeated container toggled into 1-row table mode,
   *  e.g. <settings>), the ⊟ icon stays flush-left
   *  in the container's own column (`depth + 1`) and the table box begins at
   *  column `depth + 2` — aligned with its Tree Mode OFF children. */
  externalGutter?: boolean;
  columnWidths?: ReadonlyMap<string, number>;
  diagnostics?: readonly GridValidationDiagnostic[];
  sortMap?: ReadonlyMap<string, readonly GridSortColumnSpec[]>;
  filterMap?: GridTableFilterMap;
  xpathHighlights?: ReadonlySet<string>;
  gridPro?: GridProRenderOptions;
  onClearXPathCalc?: (tableKey: string) => void;
  onToggleColumnSort?: (tableParentId: string, columnId: string, rowTagName: string) => void;
  onOpenColumnFilter?: (
    tableKey: string,
    columnId: string,
    colName: string,
    anchorEl: HTMLElement,
    distinctValues: Array<{ value: string; count: number }>,
  ) => void;
  onClearTableFilters?: (tableKey: string) => void;
  onStartResizeColumn?: (ev: MouseEvent, columnId: string, headerEl: HTMLElement) => void;
  onResetColumnWidth?: (columnId: string) => void;
  onOpenSmartFix?: (anchor: SmartFixAnchor) => void;
  renderDrillBox: (
    host: GridNode,
    gridColumn: string,
    parentRowId: string,
    hostColumnId: string,
    key: string,
    parentRow?: GridNode,
  ) => JSX.Element;
  renderCommentRow: (comment: GridNode, depth: number, key: string) => JSX.Element;
}

function resolveColumns(
  nodes: readonly GridNode[],
  tableRuns?: readonly GridTableRunUnion[],
): { cols: HybridColumn[]; textOnlyValueCol: boolean } {
  const tag = nodes[0].name;
  const run = tableRuns?.find((r) => r.tag === tag);
  let cols: HybridColumn[];
  if (run) {
    cols = deriveColumnsFromUnion(run, nodes);
  } else {
    const hasUnionExtras = nodes.some(
      (n) => n.attributes.length > 0 || n.children.some((c) => c.type === 'element'),
    );
    if (!hasUnionExtras) {
      return { cols: [], textOnlyValueCol: nodes.some((n) => !!n.value) };
    }
    const attrNames: string[] = [];
    const elemNames: string[] = [];
    for (const n of nodes) {
      mergeOrderedUnion(
        attrNames,
        n.attributes.map((a) => a.name),
      );
      mergeOrderedUnion(
        elemNames,
        n.children.filter((c) => c.type === 'element').map((c) => c.name),
      );
    }
    if (attrNames.length === 0 && elemNames.length === 0) {
      cols = deriveHybridColumns(nodes[0]);
    } else {
      cols = [
        ...attrNames.map((name): HybridColumn => ({ kind: 'attr', name })),
        ...elemNames.map((name): HybridColumn => {
          const chevron = nodes.some((n) =>
            isChevronBearingChild(n.children.find((c) => c.type === 'element' && c.name === name)),
          );
          return { kind: chevron ? 'elem-chevron' : 'elem-scalar', name };
        }),
      ];
    }
  }
  const colsWithComments = mergeCommentColumn(cols, nodes);
  const textOnlyValueCol = colsWithComments.length === 0 && nodes.some((n) => !!n.value);
  return { cols: colsWithComments, textOnlyValueCol };
}

export function GridTableRegion(props: TableRegionProps): JSX.Element | null {
  const {
    nodes,
    depth,
    parentNodeId,
    iconKey,
    flipped,
    readOnly = false,
    sectionSelected = false,
    selection,
    tableRuns,
    externalGutter = false,
    columnWidths,
    diagnostics,
    sortMap,
    filterMap,
    xpathHighlights,
    gridPro,
    onClearXPathCalc,
    onToggleColumnSort,
    onOpenColumnFilter,
    onClearTableFilters,
    onStartResizeColumn,
    onResetColumnWidth,
    onOpenSmartFix,
    renderDrillBox,
  } = props;
  if (nodes.length === 0) return null;

  const rowTagName = nodes[0].name;
  const tKey = tableSortKey(parentNodeId, rowTagName);
  const canSortTable = !readOnly && nodes.length >= 2 && Boolean(onToggleColumnSort);
  const canFilterTable = nodes.length >= 2 && Boolean(onOpenColumnFilter);
  const activeSortSpecs = sortMap?.get(tKey);
  const tableFilters = filterMap?.get(tKey);
  const { cols, textOnlyValueCol } = resolveColumns(nodes, tableRuns);
  const effectiveCols: HybridColumn[] = textOnlyValueCol
    ? [{ kind: 'elem-scalar', name: 'Abc' }]
    : cols;
  const visibleEntries = nodes
    .map((node, origIndex) => ({ node, origIndex }))
    .filter(({ node }) =>
      rowMatchesTableFilters(node, effectiveCols, textOnlyValueCol, parentNodeId, tableFilters),
    );
  const isTableFiltered = Boolean(tableFilters && tableFilters.size > 0);

  if (flipped) {
    return (
      <FlippedTableRegion
        nodes={visibleEntries.map((e) => e.node)} allNodes={nodes} cols={effectiveCols}
        textOnlyValueCol={textOnlyValueCol} depth={depth} parentNodeId={parentNodeId}
        iconKey={iconKey} readOnly={readOnly} sectionSelected={sectionSelected} selection={selection} externalGutter={externalGutter}
        activeSortSpecs={activeSortSpecs} tableFilters={tableFilters} xpathHighlights={xpathHighlights}
        onToggleColumnSort={onToggleColumnSort} onOpenColumnFilter={onOpenColumnFilter}
        renderDrillBox={renderDrillBox}
      />
    );
  }

  // Self-contained sub-grid:
  // - Standard (repeated group): Track 1 (28px) = ⊟, Track 2 = ⇆ / rowid, Tracks 3.. = data
  // - External gutter (single container toggled ON): ⊟ lives in outer col `depth+1`,
  //   table box starts at `depth+2` so Track 1 = ⇆ / rowid, Tracks 2.. = data.
  const [calcHovered, setCalcHovered] = useState(false);
  const colOffset = externalGutter ? 0 : 1;
  const rowidCol = `${1 + colOffset} / ${2 + colOffset}`;
  const dataPrefix = externalGutter ? 'max-content' : '38px max-content';
  const xpathCalc = gridPro?.xpathCalcByTable?.get(tKey);
  let calcInsertIdx = effectiveCols.length;
  if (xpathCalc && xpathCalc.placement === 'afterRef' && xpathCalc.insertAfterCol) {
    const refIdx = effectiveCols.findIndex(
      (c) => (c.kind === 'attr' ? `@${c.name}` : c.name) === xpathCalc.insertAfterCol,
    );
    if (refIdx >= 0) calcInsertIdx = refIdx + 1;
  }
  const colTrackParts = effectiveCols.map((col, idx) => {
    const cid = col.kind === 'attr' ? attrColumnId(parentNodeId, col.name) : elemColumnId(parentNodeId, col.name);
    const customW = columnWidths?.get(cid);
    if (customW) return `${customW}px`;
    return idx === effectiveCols.length - 1 ? 'minmax(max-content, 1fr)' : 'max-content';
  });
  if (xpathCalc) colTrackParts.splice(calcInsertIdx, 0, 'max-content');
  const colTracks = `${dataPrefix} ${colTrackParts.join(' ')}`;
  const trackForCol = (idx: number): string => {
    const s = 2 + colOffset + (xpathCalc && idx >= calcInsertIdx ? idx + 1 : idx);
    return `${s} / ${s + 1}`;
  };
  const calcTrackStart = 2 + colOffset + calcInsertIdx;
  const calcColGc = `${calcTrackStart} / ${calcTrackStart + 1}`;
  const totalTracks = 1 + colOffset + colTrackParts.length;

  const diagForNode = (n?: GridNode): NodeDiagnosticMatch => matchNodeDiagnostics(n, diagnostics);

  const out: JSX.Element[] = [];

  out.push(
    <div
      key={`hdr-${iconKey}`}
      class="g-row r-trow t-header g-col-headers d-0"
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
      <span class="t-cell t-rowid g-flip-corner" style={{ gridColumn: rowidCol }}>
        {iconKey ? <FlipIcon nodeId={iconKey} flipped={false} /> : '#'}
      </span>
      {((): JSX.Element[] => {
        const hdrCells = effectiveCols.map((col, idx) => {
          const gc = trackForCol(idx);
          const cid = col.kind === 'attr' ? attrColumnId(parentNodeId, col.name) : elemColumnId(parentNodeId, col.name);
          const isColSel = selection.hasColumn(cid);
          const klass = textOnlyValueCol ? 'text-col-header' : col.kind === 'attr' ? 'attr-col-header' : col.kind === 'comment' ? 'comment-col-header' : 'elem-col-header';
          const label = textOnlyValueCol ? 'Abc' : col.kind === 'comment' ? '<!--' : `${col.kind === 'attr' ? '=' : '<>'} ${col.name}`;
          return (
            <span
              key={cid}
              class={`t-cell t-th g-col-header ${klass}${idx === 0 ? ' g-frozen-col' : ''}${isColSel ? ' selected column-selected' : ''}`}
              data-column-id={cid}
              style={{ gridColumn: gc }}
            >
              <span class="g-col-header-label">{label}</span>
              {canSortTable && col.kind !== 'comment' ? (
                <ColumnSortButton
                  tableParentId={parentNodeId} rowTagName={rowTagName} columnId={cid}
                  colName={col.name} activeSpecs={activeSortSpecs} onToggleColumnSort={onToggleColumnSort}
                />
              ) : null}
              {canFilterTable && col.kind !== 'comment' ? (
                <ColumnFilterButton
                  columnId={cid} colName={col.name} active={isColumnFilterActive(tableFilters?.get(cid))}
                  onOpenFilter={(ev): void => {
                    const distinct = collectDistinctColumnValues(nodes, col, textOnlyValueCol);
                    onOpenColumnFilter?.(tKey, cid, col.name, ev.currentTarget as HTMLElement, distinct);
                  }}
                />
              ) : null}
              {onStartResizeColumn ? (
                <span
                  class="g-col-resizer"
                  title="Drag to resize column; double-click to auto-fit"
                  onMouseDown={(ev) => { const hdr = ev.currentTarget.parentElement; if (hdr) onStartResizeColumn(ev, cid, hdr); }}
                  onDblClick={(ev) => { ev.stopPropagation(); onResetColumnWidth?.(cid); }}
                  onClick={(ev) => ev.stopPropagation()}
                />
              ) : null}
            </span>
          );
        });
        if (xpathCalc) {
          hdrCells.splice(
            calcInsertIdx,
            0,
            <XPathCalcHeaderCell
              key={`xhdr-${tKey}`} data={xpathCalc} gridColumn={calcColGc} hovered={calcHovered}
              onHoverChange={setCalcHovered} onEdit={gridPro?.onEditXPathCalc}
              onPopulate={gridPro?.onPopulateXPathCalc} onClear={gridPro?.onClearXPathCalc ?? onClearXPathCalc}
            />,
          );
        }
        return hdrCells;
      })()}
    </div>,
  );

  if (isTableFiltered) {
    out.push(
      <div key={`fban-${iconKey}`} class="g-row r-trow g-filter-banner d-0" data-depth={0} style={{ '--depth': 0 }}>
        {externalGutter ? null : <IndentCells count={1} />}
        <span class="t-cell g-filter-banner-cell" style={{ gridColumn: `${1 + colOffset} / -1` }}>
          Filtered: {visibleEntries.length} / {nodes.length} rows
          {onClearTableFilters ? (
            <button
              type="button"
              class="g-filter-clear-link"
              data-action="clear-table-filters"
              onClick={(ev): void => {
                ev.stopPropagation();
                onClearTableFilters(tKey);
              }}
            >
              Clear filter
            </button>
          ) : null}
        </span>
      </div>,
    );
  }

  for (let vi = 0; vi < visibleEntries.length; vi++) {
    const { node, origIndex } = visibleEntries[vi];
    const i = origIndex;

    const expandedDrills: Array<{ host: GridNode; gc: string; cid: string }> = [];
    for (let cIdx = 0; cIdx < effectiveCols.length; cIdx++) {
      const col = effectiveCols[cIdx];
      if (col.kind !== 'elem-chevron') continue;
      const { child } = resolveCell(node, col);
      if (child && child.isExpanded) {
        expandedDrills.push({
          host: child,
          gc: trackForCol(cIdx),
          cid: elemColumnId(parentNodeId, col.name),
        });
      }
    }

    const hasDrills = expandedDrills.length > 0;
    const spanCount = hasDrills ? 2 : 1;
    const isRowSel = selection.hasRow(node.nodeId);
    const isXPathMatch = Boolean(xpathHighlights?.has(node.nodeId));

    out.push(
      <div
        key={node.nodeId}
        class={`g-row r-trow d-0${isRowSel ? ' selected' : ''}${isXPathMatch ? ' g-xpath-match' : ''}`}
        data-node-id={node.nodeId}
        data-node-type="element"
        data-depth={0}
        style={{ '--depth': 0 }}
      >
        {externalGutter ? null : <IndentCells count={1} gridRowSpan={spanCount} />}
        <span
          class="t-cell t-rowid"
          style={{
            gridColumn: rowidCol,
            ...(hasDrills ? { gridRow: `span ${spanCount}` } : {}),
          }}
        >
          {i + 1}
        </span>
        {((): JSX.Element[] => {
          const rowCells = effectiveCols.map((col, cIdx) => {
            const gc = trackForCol(cIdx);
            const cid = col.kind === 'attr' ? attrColumnId(parentNodeId, col.name) : elemColumnId(parentNodeId, col.name);
            const selCls = axisClass(node.nodeId, cid, selection);

            if (textOnlyValueCol) {
              const diag = diagForNode(node);
              const dirty = isCellDirty(gridPro?.dirtyKeys, node.nodeId, undefined, false, node.nodeId);
              return (
                <span key={`${node.nodeId}-val`} class={`t-cell g-editable${cIdx === 0 ? ' g-frozen-col' : ''}${dirty ? ' g-dirty-cell' : ''}${selCls}${diag.cls}`} data-cell-column-id={cid} title={diag.title} style={{ gridColumn: gc }}>
                  <GridCellValue text={node.value} rowNodeId={node.nodeId} columnId={cid} readOnly={readOnly} gridPro={gridPro} />
                  <GridDiagBadges match={diag} nodeId={node.nodeId} readOnly={readOnly} onOpenSmartFix={onOpenSmartFix} />
                </span>
              );
            }

            const { text, child } = resolveCell(node, col);
            const cellDiag = diagForNode(child ?? (col.kind === 'attr' ? node : undefined));
            const freezeCls = cIdx === 0 ? ' g-frozen-col' : '';
            if (col.kind === 'elem-chevron') {
              const isHostExpanded = Boolean(child && child.isExpanded);
              const cellStyle: StyleObj = {
                gridColumn: gc,
                ...(hasDrills && !isHostExpanded ? { gridRow: `span ${spanCount}` } : {}),
              };
              if (!child) {
                return <span key={cid} class={`t-cell g-editable${freezeCls}${selCls}`} data-cell-column-id={cid} style={cellStyle} />;
              }
              const summary = child.siblingCount > 1 ? `(${child.siblingCount})` : '\u2026';
              return (
                <span key={cid} class={`t-cell t-cell-hybrid g-editable${freezeCls}${selCls}${cellDiag.cls}`} data-cell-column-id={cid} title={cellDiag.title} style={cellStyle}>
                  <span class="expand-toggle cell-toggle" data-node-id={child.nodeId} data-expanded={child.isExpanded ? 'true' : 'false'}>
                    {child.isExpanded ? '\u25bc' : '\u25b6'}
                  </span>
                  <span class="cell-elem-name">{child.name}</span> <span class="cell-hybrid-summary">{summary}</span>
                  <GridDiagBadges match={cellDiag} nodeId={child.nodeId} readOnly={readOnly} onOpenSmartFix={onOpenSmartFix} />
                </span>
              );
            }

            const dirty = isCellDirty(gridPro?.dirtyKeys, node.nodeId, col.name, col.kind === 'attr', child?.nodeId);
            return (
              <span
                key={cid}
                class={`t-cell g-editable${freezeCls}${dirty ? ' g-dirty-cell' : ''}${col.kind === 'comment' ? ' t-cell-comment' : ''}${selCls}${cellDiag.cls}`}
                data-cell-column-id={cid}
                title={cellDiag.title}
                style={{ gridColumn: gc, ...(hasDrills ? { gridRow: `span ${spanCount}` } : {}) }}
              >
                <GridCellValue text={text} rowNodeId={node.nodeId} columnId={cid} readOnly={readOnly} gridPro={gridPro} />
                <GridDiagBadges match={cellDiag} nodeId={child?.nodeId ?? node.nodeId} readOnly={readOnly} onOpenSmartFix={onOpenSmartFix} />
              </span>
            );
          });
          if (xpathCalc) {
            rowCells.splice(
              calcInsertIdx,
              0,
              <span
                key={`xcell-${node.nodeId}`}
                class="t-cell g-xpath-calc-cell"
                data-testid="xpath-calc-cell"
                style={{ gridColumn: calcColGc, ...(hasDrills ? { gridRow: `span ${spanCount}` } : {}) }}
                onMouseEnter={() => setCalcHovered(true)}
                onMouseLeave={() => setCalcHovered(false)}
              >
                {xpathCalc.valuesByRowId.get(node.nodeId) ?? ''}
              </span>,
            );
          }
          return rowCells;
        })()}
      </div>,
    );

    for (const drill of expandedDrills) {
      out.push(
        renderDrillBox(
          drill.host,
          drill.gc,
          node.nodeId,
          drill.cid,
          `drill-${node.nodeId}-${drill.host.nodeId}`,
          node,
        ),
      );
    }
  }

  if (xpathCalc) {
    out.push(
      <XPathCalcFooterRow
        data={xpathCalc} iconKey={iconKey} externalGutter={externalGutter}
        colOffset={colOffset} calcTrackStart={calcTrackStart} totalTracks={totalTracks}
      />,
    );
  }

  return (
    <div class={`g-row r-tbox-wrap d-${depth}${sectionSelected ? ' section-selected' : ''}`} style={{ '--depth': depth }}>
      <IndentCells count={depth} />
      {externalGutter ? (
        <span class="g-indent g-tm-on-gutter g-tm-external" data-ancestor-expanded="1" style={{ gridColumn: `${depth + 1} / ${depth + 2}` }}>
          {iconKey ? <TableModeOnIcon nodeId={iconKey} /> : null}
        </span>
      ) : null}
      <div
        class={`g-table-box${sectionSelected ? ' section-selected' : ''}`}
        data-row-tag={rowTagName}
        data-table-key={iconKey || `${parentNodeId}::${rowTagName}`}
        data-can-freeze={effectiveCols.length >= 3 ? '1' : '0'}
        style={{ gridColumn: `${depth + (externalGutter ? 2 : 1)} / -1`, display: 'grid', gridTemplateColumns: colTracks }}
      >
        {out}
      </div>
    </div>
  );
}
