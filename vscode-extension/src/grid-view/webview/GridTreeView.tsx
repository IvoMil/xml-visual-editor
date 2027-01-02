import { JSX } from 'preact';
import { GridNode } from '../model/grid-node';
import { GridSelectionModel } from '../model/grid-selection';
import { ToggleState } from '../model/toggle-state';
import { GridValidationDiagnostic } from '../../shared-protocol/grid-protocol';
import { computeGridCols } from '../model/compute-grid-cols';
import { groupChildSegments } from '../model/group-table-runs';
import { GridTableRegion, type GridSortColumnSpec } from './GridTableRegion';
import { GridDiagBadges, matchNodeDiagnostics, type SmartFixAnchor } from './grid-diagnostics-ui';
import { type GridProRenderOptions } from './grid-cell-decorations';
import { type GridTableFilterMap } from '../model/grid-column-filter';
import {
  hasSeparateTextValueRow,
  IndentCells,
  MixedSummary,
  renderAttributeRows,
  renderCommentRow,
  renderLeafElement,
  renderTextValueRow,
} from './grid-tree-rows';

export { renderCommentRow } from './grid-tree-rows';

export interface TreeRenderCtx {
  toggleState: ToggleState;
  selection: GridSelectionModel;
  readOnly?: boolean;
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
}

function resolveTableMode(
  toggleState: ToggleState,
  toggleKey: string,
  parentKey: string,
  engineDefault: boolean,
): boolean {
  const own = toggleState.peekTableMode(toggleKey);
  if (own !== undefined) return own;
  if (toggleKey !== parentKey) {
    const parentVal = toggleState.peekTableMode(parentKey);
    if (parentVal !== undefined) return parentVal;
  }
  return engineDefault;
}

function resolveFlipped(
  toggleState: ToggleState,
  toggleKey: string,
  parentKey: string,
): boolean {
  const own = toggleState.peekFlipped(toggleKey);
  if (own !== undefined) return own;
  if (toggleKey !== parentKey) {
    const parentVal = toggleState.peekFlipped(parentKey);
    if (parentVal !== undefined) return parentVal;
  }
  return false;
}

function canExpand(node: GridNode): boolean {
  return node.hasChildren || node.isTableLike || node.hasAttributes;
}

function maxExpandedDepth(nodes: readonly GridNode[], depth: number): number {
  let maxD = depth;
  for (const n of nodes) {
    if (n.isExpanded && (n.hasChildren || n.hasAttributes || n.isTableLike)) {
      maxD = Math.max(maxD, depth + 1);
      if (n.children.length > 0) {
        maxD = Math.max(maxD, maxExpandedDepth(n.children, depth + 1));
      }
    }
  }
  return maxD;
}

function renderDrillBox(
  host: GridNode,
  gridColumn: string,
  parentRowId: string,
  hostColumnId: string,
  ctx: TreeRenderCtx,
  key: string,
  parentRow?: GridNode,
): JSX.Element {
  const sameNameSiblings =
    host.siblingCount > 1 && parentRow
      ? parentRow.children.filter((c) => c.type === 'element' && c.name === host.name)
      : [host];
  const innerCols = Math.max(
    1,
    ...sameNameSiblings.map((sib) =>
      computeGridCols(sib, {
        isTableModeOn: (p) => ctx.toggleState.isTableModeOn(p.nodeId, p.isTableLike),
        isFlipped: (p) => ctx.toggleState.isFlipped(p.nodeId),
      }),
    ),
  );
  const isColSel = hostColumnId !== '' && ctx.selection.hasColumn(hostColumnId);
  const useSubTable =
    sameNameSiblings.length > 1 &&
    Boolean(parentRow) &&
    sameNameSiblings.every((s) => s.isTableCandidate || s.isHybridTableCandidate);

  return (
    <div
      key={key}
      class={`g-drill-box${isColSel ? ' column-selected' : ''}`}
      data-drill-host-id={host.nodeId}
      data-cell-column-id={hostColumnId || undefined}
      data-parent-row-id={parentRowId || undefined}
      style={{
        gridColumn,
        display: 'grid',
        gridTemplateColumns: useSubTable
          ? '1fr'
          : `repeat(${innerCols}, max-content) minmax(max-content, 1fr)`,
        alignContent: 'start',
        columnGap: '1px',
      }}
    >
      {useSubTable && parentRow ? (
        <GridTableRegion
          key={`dtbl-${parentRow.nodeId}-${host.name}`}
          nodes={sameNameSiblings} depth={0} parentNodeId={parentRow.nodeId}
          iconKey={`${host.nodeId}#group`} flipped={ctx.toggleState.isFlipped(`${host.nodeId}#group`)}
          readOnly={ctx.readOnly} selection={ctx.selection} tableRuns={parentRow.tableRuns}
          columnWidths={ctx.columnWidths} diagnostics={ctx.diagnostics} sortMap={ctx.sortMap}
          filterMap={ctx.filterMap} xpathHighlights={ctx.xpathHighlights}
          gridPro={ctx.gridPro} onClearXPathCalc={ctx.onClearXPathCalc}
          onToggleColumnSort={ctx.onToggleColumnSort} onOpenColumnFilter={ctx.onOpenColumnFilter}
          onClearTableFilters={ctx.onClearTableFilters} onStartResizeColumn={ctx.onStartResizeColumn}
          onResetColumnWidth={ctx.onResetColumnWidth} onOpenSmartFix={ctx.onOpenSmartFix}
          renderDrillBox={(h, gc, pr, cid, k, pRow) => renderDrillBox(h, gc, pr, cid, ctx, k, pRow)}
          renderCommentRow={(c, d, k) => renderCommentRow(c, d, ctx.selection, k)}
        />
      ) : sameNameSiblings.length > 1 ? (
        sameNameSiblings.flatMap((sib) => renderTreeNode(sib, 0, ctx))
      ) : (
        <>
          {renderAttributeRows(host, 0, ctx.selection, undefined, ctx.gridPro, ctx.readOnly)}
          {renderSegmentedChildren(host, 0, ctx)}
          {hasSeparateTextValueRow(host) ? renderTextValueRow(host, 0, ctx.selection) : null}
        </>
      )}
    </div>
  );
}

function renderTreeLadder(
  nodes: readonly GridNode[],
  depth: number,
  groupNodeId: string,
  toggleKey: string,
  ctx: TreeRenderCtx,
  ancestorSelected = false,
): JSX.Element {
  const hasComplexMembers = nodes.some(
    (m) => m.hasChildren || m.hasAttributes || m.isTableLike,
  );
  const ladderRows: JSX.Element[] = [];

  for (let mi = 0; mi < nodes.length; mi++) {
    const member = nodes[mi];
    const offKey = mi === 0 ? toggleKey : undefined;
    if (member.hasChildren || member.hasAttributes || member.isTableLike) {
      ladderRows.push(...renderTreeNode(member, 1, ctx, offKey, ancestorSelected));
    } else {
      // XMLSpy-style Table Mode OFF leaf card: header `▼ <> name <N>` + value row `[⊞] Abc <value>`
      const isMemberSel = ctx.selection.hasRow(member.nodeId);
      const memberCls = isMemberSel ? ' selected' : ancestorSelected ? ' section-selected' : '';
      ladderRows.push(
        <div
          key={member.nodeId}
          class={`g-row r-elem r-ladder-head d-0${memberCls}`}
          data-node-id={member.nodeId}
          data-node-type="element"
          data-depth={0}
          style={{ '--depth': 0 }}
        >
          <span class="g-cell c-name" style={{ gridColumn: '1 / -1' }}>
            <span class="expand-toggle" data-node-id={member.nodeId} data-expanded="true">
              {'\u25bc'}
            </span>
            <span class="node-icon element-icon">{'<>'}</span>
            <span class="node-name">{member.name}</span>{' '}
            <span class="sibling-index">{`<${member.siblingIndex}>`}</span>
          </span>
        </div>,
        <div
          key={`${member.nodeId}/#text`}
          class={`g-row r-text r-ladder-val d-1${ancestorSelected ? ' section-selected' : ''}`}
          data-node-id={`${member.nodeId}/#text`}
          data-node-type="text"
          data-depth={1}
          style={{ '--depth': 1 }}
        >
          <IndentCells depth={1} offIconKey={offKey} />
          <span class="g-cell c-value g-editable" style={{ gridColumn: '2 / -1' }}>
            <span class="node-icon text-icon ladder-abc">Abc</span>
            <span class="ladder-val-text">{member.value}</span>
          </span>
        </div>,
      );
    }
  }

  const indentCols = hasComplexMembers ? maxExpandedDepth(nodes, 1) : 1;
  const gridTemplateColumns = hasComplexMembers
    ? `repeat(${indentCols}, 38px) max-content minmax(max-content, 1fr)`
    : '38px minmax(max-content, 1fr)';

  return (
    <div
      key={`ladder-${groupNodeId}`}
      class={`g-row r-tbox-wrap d-${depth}${ancestorSelected ? ' section-selected' : ''}`}
      style={{ '--depth': depth }}
    >
      <IndentCells depth={depth} />
      <div
        class={`g-tree-ladder${ancestorSelected ? ' section-selected' : ''}`}
        style={{
          gridColumn: `${depth + 1} / -1`,
          display: 'grid',
          gridTemplateColumns,
        }}
      >
        {ladderRows}
      </div>
    </div>
  );
}

function renderSegmentedChildren(
  parent: GridNode,
  depth: number,
  ctx: TreeRenderCtx,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element[] {
  const segments = groupChildSegments(parent.children);
  const tableSegCount = segments.filter((s) => s.kind === 'table').length;
  const multiRun = tableSegCount > 1;
  const out: JSX.Element[] = [];

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (seg.kind === 'comment') {
      out.push(renderCommentRow(seg.node, depth, ctx.selection, `sc-${seg.node.nodeId}-${si}`, ancestorSelected, sectionStartDepth));
      continue;
    }
    if (seg.kind === 'unique') {
      const child = seg.node;
      if (child.hasChildren || child.hasAttributes || child.isTableLike) {
        out.push(...renderTreeNode(child, depth, ctx, undefined, ancestorSelected, sectionStartDepth));
      } else {
        out.push(renderLeafElement(child, depth, ctx.selection, undefined, ctx.diagnostics, ctx.readOnly, ctx.onOpenSmartFix, ctx.gridPro, ancestorSelected, sectionStartDepth));
      }
      continue;
    }

    const groupNodeId = `${seg.nodes[0].nodeId}#group`;
    const toggleKey = multiRun ? groupNodeId : parent.nodeId;
    const tableOn = resolveTableMode(ctx.toggleState, toggleKey, parent.nodeId, true);
    const flipped = resolveFlipped(ctx.toggleState, toggleKey, parent.nodeId);
    const isExpanded = seg.nodes[0].isExpanded;
    const isSel = ctx.selection.hasRow(groupNodeId);
    const groupSectionSelected = isSel || ancestorSelected;
    const nextSecStart = sectionStartDepth !== undefined ? sectionStartDepth : isSel ? depth : undefined;

    if (tableOn) {
      out.push(
        <div
          key={groupNodeId}
          class={`g-row r-tregion-label d-${depth}${isSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}${isSel && isExpanded ? ' section-selected-head' : ''}`}
          data-node-id={groupNodeId}
          data-node-type="element"
          data-depth={depth}
          style={{ '--depth': depth }}
        >
          <IndentCells depth={depth} sectionStartDepth={ancestorSelected ? sectionStartDepth : undefined} />
          <span class="g-cell c-name" style={{ gridColumn: `${depth + 1} / -1` }}>
            <span
              class="expand-toggle"
              data-node-id={groupNodeId}
              data-expanded={String(isExpanded)}
            >
              {isExpanded ? '\u25bc' : '\u25b6'}
            </span>
            <span class="node-icon element-icon">{'<>'}</span>
            <span class="node-name">{seg.groupName}</span>{' '}
            <span class="child-count">{`(${seg.nodes.length})`}</span>
          </span>
        </div>,
      );

      if (!isExpanded) continue;

      out.push(
        <GridTableRegion
          key={`tbl-${groupNodeId}`}
          nodes={seg.nodes} depth={depth} parentNodeId={parent.nodeId}
          iconKey={toggleKey} flipped={flipped} readOnly={ctx.readOnly}
          sectionSelected={groupSectionSelected}
          selection={ctx.selection} tableRuns={parent.tableRuns}
          columnWidths={ctx.columnWidths} diagnostics={ctx.diagnostics}
          sortMap={ctx.sortMap} filterMap={ctx.filterMap} xpathHighlights={ctx.xpathHighlights}
          gridPro={ctx.gridPro} onClearXPathCalc={ctx.onClearXPathCalc}
          onToggleColumnSort={ctx.onToggleColumnSort} onOpenColumnFilter={ctx.onOpenColumnFilter}
          onClearTableFilters={ctx.onClearTableFilters} onStartResizeColumn={ctx.onStartResizeColumn}
          onResetColumnWidth={ctx.onResetColumnWidth} onOpenSmartFix={ctx.onOpenSmartFix}
          renderDrillBox={(h, gc, pr, cid, k, pRow) => renderDrillBox(h, gc, pr, cid, ctx, k, pRow)}
          renderCommentRow={(c, d, k) => renderCommentRow(c, d, ctx.selection, k, groupSectionSelected, nextSecStart)}
        />,
      );
    } else {
      out.push(renderTreeLadder(seg.nodes, depth, groupNodeId, toggleKey, ctx, groupSectionSelected));
    }
  }

  return out;
}

export function renderTreeNode(
  node: GridNode,
  depth: number,
  ctx: TreeRenderCtx,
  offIconKey?: string,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element[] {
  const out: JSX.Element[] = [];
  const expandable = canExpand(node);
  const separateText = hasSeparateTextValueRow(node);
  const isNonLeaf = node.hasChildren || node.isTableLike;
  const isSel = ctx.selection.hasRow(node.nodeId);
  const subtreeSelected = isSel || ancestorSelected;
  const nextSecStart = sectionStartDepth !== undefined ? sectionStartDepth : isSel ? depth : undefined;
  const isXPath = Boolean(ctx.xpathHighlights?.has(node.nodeId));
  const diag = matchNodeDiagnostics(node, ctx.diagnostics);

  let valueNode: JSX.Element | null = null;
  let valueEditable = false;
  if (separateText && !node.isExpanded) {
    valueNode = <MixedSummary node={node} />;
  } else if (!node.isExpanded && node.hasAttributes && !node.hasChildren && !node.isTableCandidate) {
    valueNode = <MixedSummary node={node} />;
  } else if (node.value && !(separateText && node.isExpanded)) {
    valueNode = <span class="node-value">{node.value}</span>;
    valueEditable = true;
  }

  out.push(
    <div
      key={node.nodeId}
      class={`g-row r-tree d-${depth}${isSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}${isSel && node.isExpanded ? ' section-selected-head' : ''}${isXPath ? ' g-xpath-match' : ''}${diag.cls}`}
      data-node-id={node.nodeId}
      data-node-type="element"
      data-depth={depth}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={expandable ? (node.isExpanded ? 'true' : 'false') : undefined}
      style={{ '--depth': depth }}
    >
      <IndentCells
        depth={depth}
        offIconKey={offIconKey}
        sectionStartDepth={ancestorSelected ? sectionStartDepth : undefined}
      />
      <span
        class={`g-cell c-name${diag.cls}`}
        title={diag.title}
        style={{
          gridColumn: isNonLeaf ? `${depth + 1} / -1` : `${depth + 1} / ${depth + 2}`,
        }}
      >
        {expandable ? (
          <span
            class="expand-toggle"
            data-node-id={node.nodeId}
            data-expanded={String(node.isExpanded)}
          >
            {node.isExpanded ? '\u25bc' : '\u25b6'}
          </span>
        ) : (
          <span class="expand-spacer" />
        )}
        <span class="node-icon element-icon">{'<>'}</span>
        <span class="node-name">{node.name}</span>
        {node.siblingCount > 1 ? <> <span class="sibling-index">{`<${node.siblingIndex}>`}</span></> : null}
        {node.isTableLike ? <> <span class="child-count">{`(${node.childCount})`}</span></> : null}
        <GridDiagBadges match={diag} nodeId={node.nodeId} readOnly={ctx.readOnly} onOpenSmartFix={ctx.onOpenSmartFix} />
      </span>
      {isNonLeaf ? null : (
        <span
          class={valueEditable ? 'g-cell c-value g-editable' : 'g-cell c-value'}
          style={{ gridColumn: `${depth + 2} / -1` }}
        >
          {valueNode}
        </span>
      )}
    </div>,
  );

  if (!node.isExpanded) return out;

  const childDepth = depth + 1;

  if (node.isTableLike) {
    out.push(...renderAttributeRows(node, childDepth, ctx.selection, undefined, ctx.gridPro, ctx.readOnly, subtreeSelected, nextSecStart));
    out.push(...renderSegmentedChildren(node, childDepth, ctx, subtreeSelected, nextSecStart));
  } else {
    const singleTableOn = ctx.toggleState.isTableModeOn(node.nodeId, false);
    const singleFlipped = ctx.toggleState.isFlipped(node.nodeId);
    const canToggleSingleTable = node.hasChildren || node.hasAttributes;

    if (canToggleSingleTable && singleTableOn) {
      out.push(
        <GridTableRegion
          key={`stbl-${node.nodeId}`}
          nodes={[node]} depth={depth} parentNodeId={node.nodeId}
          iconKey={node.nodeId} flipped={singleFlipped} sectionSelected={subtreeSelected}
          selection={ctx.selection}
          externalGutter={true} columnWidths={ctx.columnWidths} diagnostics={ctx.diagnostics}
          gridPro={ctx.gridPro} onClearXPathCalc={ctx.onClearXPathCalc}
          onStartResizeColumn={ctx.onStartResizeColumn} onResetColumnWidth={ctx.onResetColumnWidth}
          onOpenSmartFix={ctx.onOpenSmartFix}
          renderDrillBox={(h, gc, pr, cid, k, pRow) => renderDrillBox(h, gc, pr, cid, ctx, k, pRow)}
          renderCommentRow={(c, d, k) => renderCommentRow(c, d, ctx.selection, k, subtreeSelected, nextSecStart)}
        />,
      );
    } else {
      let offKeyPending: string | undefined = canToggleSingleTable ? node.nodeId : undefined;
      if (node.attributes.length > 0) {
        out.push(...renderAttributeRows(node, childDepth, ctx.selection, offKeyPending, ctx.gridPro, ctx.readOnly, subtreeSelected, nextSecStart));
        offKeyPending = undefined;
      }
      for (const child of node.children) {
        const childOff = offKeyPending;
        if (child.type === 'comment') {
          out.push(renderCommentRow(child, childDepth, ctx.selection, `c-${child.nodeId}`, subtreeSelected, nextSecStart));
        } else if (child.hasChildren || child.hasAttributes || child.isTableLike) {
          out.push(...renderTreeNode(child, childDepth, ctx, childOff, subtreeSelected, nextSecStart));
          offKeyPending = undefined;
        } else {
          out.push(renderLeafElement(child, childDepth, ctx.selection, childOff, ctx.diagnostics, ctx.readOnly, ctx.onOpenSmartFix, ctx.gridPro, subtreeSelected, nextSecStart));
          offKeyPending = undefined;
        }
      }
      if (separateText) {
        out.push(renderTextValueRow(node, childDepth, ctx.selection, subtreeSelected, nextSecStart));
      }
    }
  }

  return out;
}
