import { JSX } from 'preact';
import { GridNode } from '../model/grid-node';
import { GridSelectionModel } from '../model/grid-selection';
import type { GridValidationDiagnostic } from '../../shared-protocol/grid-protocol';
import { GridDiagBadges, matchNodeDiagnostics, type SmartFixAnchor } from './grid-diagnostics-ui';
import { StyleObj } from './grid-table-shared';
import { TableModeOffSvgIcon } from '../../shared-ui/action-icons';
import { GridCellValue, type GridProRenderOptions, isCellDirty } from './grid-cell-decorations';

export function hasSeparateTextValueRow(node: GridNode): boolean {
  return node.hasAttributes && !node.hasChildren && !node.isTableLike && !!node.value;
}

export function IndentCells({
  depth,
  offIconKey,
  sectionStartDepth,
}: {
  depth: number;
  offIconKey?: string;
  sectionStartDepth?: number;
}): JSX.Element {
  const out: JSX.Element[] = [];
  for (let k = 1; k <= depth; k++) {
    const isOffSlot = offIconKey !== undefined && k === depth;
    const inSec = sectionStartDepth !== undefined && k > sectionStartDepth;
    const isLeftEdge = sectionStartDepth !== undefined && k === sectionStartDepth + 1;
    const cls = [
      'g-indent',
      isOffSlot ? 'g-tm-off-gutter' : '',
      inSec ? 'in-section-selected' : '',
      isLeftEdge ? 'in-section-left-edge' : '',
    ].filter(Boolean).join(' ');
    out.push(
      <span
        key={`i-${k}`}
        class={cls}
        data-ancestor-expanded="1"
        style={{ gridColumn: `${k} / ${k + 1}` }}
      >
        {isOffSlot ? (
          <span
            class="g-icon g-tm-off toggle-icon"
            data-toggle-target={offIconKey}
            data-parent-node-id={offIconKey}
            data-action="toggle-table-mode"
            data-state="off"
            role="button"
            tabIndex={0}
            aria-pressed="false"
            aria-label="Table-mode OFF (click or F12 to show as table)"
            title="Table-mode OFF (click or F12 to show as table)"
          >
            <TableModeOffSvgIcon size={13} />
          </span>
        ) : null}
      </span>,
    );
  }
  return <>{out}</>;
}

export function renderCommentRow(
  comment: GridNode,
  depth: number,
  selection: GridSelectionModel,
  key: string,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element {
  const isSel = selection.hasRow(comment.nodeId);
  return (
    <div
      key={key}
      class={`g-row r-comment d-${depth}${isSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}`}
      data-node-id={comment.nodeId}
      data-node-type="comment"
      data-depth={depth}
      style={{ '--depth': depth }}
    >
      <IndentCells depth={depth} sectionStartDepth={ancestorSelected ? sectionStartDepth : undefined} />
      <span class="g-cell c-comment g-editable" style={{ gridColumn: `${depth + 1} / -1` }}>
        <span class="expand-spacer" />
        <span class="node-icon comment-icon">{'<!--'}</span>
        <span class="comment-text">{comment.value}</span>
      </span>
    </div>
  );
}

export function MixedSummary({ node }: { node: GridNode }): JSX.Element {
  return (
    <span class="mixed-summary">
      {node.attributes.map((a) => (
        <span key={a.name} class="ms-attr">
          <span class="ms-attr-name">{a.name}</span>
          <span class="ms-attr-eq">=</span>
          <span class="ms-attr-value">{`"${a.value}"`}</span>
        </span>
      ))}
      {node.value ? <span class="ms-text">{node.value}</span> : null}
    </span>
  );
}

export function renderAttributeRows(
  node: GridNode,
  depth: number,
  selection: GridSelectionModel,
  firstRowOffIconKey?: string,
  gridPro?: GridProRenderOptions,
  readOnly?: boolean,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element[] {
  return node.attributes.map((attr, idx) => {
    const attrId = `${node.nodeId}/@${attr.name}`;
    const isSel = selection.hasRow(attrId);
    const dirty = isCellDirty(gridPro?.dirtyKeys, node.nodeId, attr.name, true, attrId);
    return (
      <div
        key={attrId}
        class={`g-row r-attr d-${depth}${isSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}`}
        data-node-id={attrId}
        data-node-type="attribute"
        data-depth={depth}
        style={{ '--depth': depth } as StyleObj}
      >
        <IndentCells
          depth={depth}
          offIconKey={idx === 0 ? firstRowOffIconKey : undefined}
          sectionStartDepth={ancestorSelected ? sectionStartDepth : undefined}
        />
        <span class="g-cell c-name" style={{ gridColumn: `${depth + 1} / ${depth + 2}` }}>
          <span class="expand-spacer" />
          <span class="node-icon attribute-icon">=</span>
          <span class="node-name attr-name">{attr.name}</span>
        </span>
        <span
          class={`g-cell c-value g-editable${dirty ? ' g-dirty-cell' : ''}`}
          style={{ gridColumn: `${depth + 2} / -1` }}
        >
          <GridCellValue text={attr.value} rowNodeId={attrId} readOnly={readOnly} gridPro={gridPro} />
        </span>
      </div>
    );
  });
}

export function renderLeafElement(
  child: GridNode,
  depth: number,
  selection: GridSelectionModel,
  offIconKey?: string,
  diagnostics?: readonly GridValidationDiagnostic[],
  readOnly?: boolean,
  onOpenSmartFix?: (anchor: SmartFixAnchor) => void,
  gridPro?: GridProRenderOptions,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element {
  const isSel = selection.hasRow(child.nodeId);
  const diag = matchNodeDiagnostics(child, diagnostics);
  const dirty = isCellDirty(gridPro?.dirtyKeys, child.nodeId, undefined, false, child.nodeId);
  return (
    <div
      key={child.nodeId}
      class={`g-row r-elem d-${depth}${isSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}${diag.cls}`}
      data-node-id={child.nodeId}
      data-node-type="element"
      data-depth={depth}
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
        style={{ gridColumn: `${depth + 1} / ${depth + 2}` }}
      >
        <span class="expand-spacer" />
        <span class="node-icon element-icon">{'<>'}</span>
        <span class="node-name">{child.name}</span>
        {child.siblingCount > 1 ? (
          <>
            {' '}
            <span class="sibling-index">{`<${child.siblingIndex}>`}</span>
          </>
        ) : null}
        <GridDiagBadges match={diag} nodeId={child.nodeId} readOnly={readOnly} onOpenSmartFix={onOpenSmartFix} />
      </span>
      <span
        class={`g-cell c-value g-editable${dirty ? ' g-dirty-cell' : ''}`}
        style={{ gridColumn: `${depth + 2} / -1` }}
      >
        <GridCellValue text={child.value} rowNodeId={child.nodeId} readOnly={readOnly} gridPro={gridPro} />
      </span>
    </div>
  );
}

export function renderTextValueRow(
  node: GridNode,
  depth: number,
  selection: GridSelectionModel,
  ancestorSelected = false,
  sectionStartDepth?: number,
): JSX.Element {
  const textId = `${node.nodeId}/#text`;
  const isTextSel = selection.hasRow(textId);
  return (
    <div
      key={textId}
      class={`g-row r-text d-${depth}${isTextSel ? ' selected' : ancestorSelected ? ' section-selected' : ''}`}
      data-node-id={textId}
      data-node-type="text"
      data-depth={depth}
      style={{ '--depth': depth }}
    >
      <IndentCells depth={depth} sectionStartDepth={ancestorSelected ? sectionStartDepth : undefined} />
      <span class="g-cell c-name" style={{ gridColumn: `${depth + 1} / ${depth + 2}` }}>
        <span class="expand-spacer" />
        <span class="node-icon text-icon">Abc</span>
      </span>
      <span class="g-cell c-value g-editable" style={{ gridColumn: `${depth + 2} / -1` }}>
        {node.value}
      </span>
    </div>
  );
}
