import { GridTreeNodeData } from '../grid-view-types';
import { GridModel } from './grid-model';
import { applyExpansionState, snapshotExpansionState } from './expansion-state';
import { collectRenderableIds } from './collect-renderable-ids';
import { computeFingerprints } from './compute-fingerprints';
import { GridSelectionModel } from './grid-selection';
import { ToggleState, createToggleState } from './toggle-state';
import {
  GridCellRangeSnapshot,
  GridFocusedCell,
  GridQuickFixItem,
  GridSelectionSnapshot,
  GridShortcutAction,
  GridToHostMessage,
  GridValidationDiagnostic,
  HostToGridMessage,
} from '../../shared-protocol/grid-protocol';
import { resolveGridElementPath } from './grid-cell-path';
import { CellCoord, GridCellSelectionModel, TableMatrix } from './grid-cell-selection';
import {
  InternalCopyRecord,
  PendingPasteSelection,
  applyOptimisticCellValue,
  applyOptimisticNodeRename,
  applyPendingPasteSelection,
  buildClipboardCopy,
  collapseUnselectedNodes,
  computePendingPasteSelection,
  expandNodeTreeFully,
  runBatchExpandOrCollapse,
} from './grid-store-edits';
import { focusNodeByIdInStore } from './grid-focus-node';
import { RowDepthEntry } from './batch-expand-helpers';

export interface ClickModifiers {
  ctrl?: boolean;
  shift?: boolean;
}

export { snapshotExpansionState, applyExpansionState };

/**
 * Pure TypeScript reactive state store for the Grid View webview.
 *
 * Owns `GridModel`, `ToggleState`, and `GridSelectionModel` directly — eliminating
 * all Extension-Host HTML round-trips and inline ES5 JS "twins". Testable in plain
 * Node without DOM or VS Code.
 */
export class GridWebviewStore {
  public readonly model = new GridModel();
  public readonly toggleState: ToggleState = createToggleState();
  public readonly selection = new GridSelectionModel();
  public readonly cellSelection = new GridCellSelectionModel();

  private version = 0;
  private scrollToFocusNonce = 0;
  private lastExpandedNodeId: string | null = null;
  private documentUri = '';
  private readOnly = false;
  private emptyState: { reason: 'empty' | 'invalid'; message?: string } = { reason: 'empty' };
  private focusedCell: GridFocusedCell | null = null;
  private latestFingerprints = new Map<string, string>();
  private fingerprintsDirty = true;
  private cellHintsCache = new Map<string, string[]>();
  private renameHintsCache = new Map<string, string[]>();
  private diagnostics: GridValidationDiagnostic[] = [];
  private xpathHighlights = new Set<string>();
  private lastInternalCopy: InternalCopyRecord | null = null;
  private pendingPasteSelection: PendingPasteSelection | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly actionListeners = new Set<(action: GridShortcutAction) => void>();
  private readonly smartFixListeners = new Set<(p: { line: number; nodeId: string; fixes: GridQuickFixItem[] }) => void>();
  private readonly hostMsgListeners = new Set<(msg: HostToGridMessage) => void>();

  constructor(private readonly emitToHost?: (msg: GridToHostMessage) => void) {}

  getVersion(): number { return this.version; }
  getScrollToFocusNonce(): number { return this.scrollToFocusNonce; }
  getLastExpandedNodeId(): string | null { return this.lastExpandedNodeId; }
  getDocumentUri(): string { return this.documentUri; }
  isReadOnly(): boolean { return this.readOnly; }
  getEmptyState(): { reason: 'empty' | 'invalid'; message?: string } { return this.emptyState; }
  getFocusedCell(): GridFocusedCell | null { return this.focusedCell; }
  getDiagnostics(): readonly GridValidationDiagnostic[] { return this.diagnostics; }
  getDiagnosticsForLine(line: number): GridValidationDiagnostic[] { return this.diagnostics.filter((d) => d.line === line); }
  getCellHints(rowNodeId: string, columnId?: string): string[] | undefined { return this.cellHintsCache.get(`${rowNodeId}\u0000${columnId ?? ''}`); }
  setCellHints(rowNodeId: string, columnId: string | undefined, enumValues: string[]): void { this.cellHintsCache.set(`${rowNodeId}\u0000${columnId ?? ''}`, enumValues); this.notify(); }
  getRenameHints(rowNodeId: string, columnId?: string): string[] | undefined { return this.renameHintsCache.get(`${rowNodeId}\u0000${columnId ?? ''}`); }
  setRenameHints(rowNodeId: string, columnId: string | undefined, suggestions: string[]): void { this.renameHintsCache.set(`${rowNodeId}\u0000${columnId ?? ''}`, suggestions); this.notify(); }
  requestRenameHints(rowNodeId: string, columnId: string | undefined, parentPath: string[], isAttr: boolean): void { this.emitToHost?.({ type: 'requestRenameHints', rowNodeId, columnId, parentPath, isAttr }); }
  onAction(listener: (action: GridShortcutAction) => void): () => void { this.actionListeners.add(listener); return () => { this.actionListeners.delete(listener); }; }
  dispatchAction(action: GridShortcutAction): void { for (const l of Array.from(this.actionListeners)) l(action); }
  setDiagnostics(diagnostics: GridValidationDiagnostic[]): void { this.diagnostics = diagnostics; this.notify(); }
  getXPathHighlights(): ReadonlySet<string> { return this.xpathHighlights; }
  setXPathHighlights(nodeIds: readonly string[]): void { this.xpathHighlights = new Set(nodeIds); this.notify(); }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private notify(): void { this.version += 1; for (const listener of Array.from(this.listeners)) listener(); }
  private emitSelectionSnapshot(): void { this.emitToHost?.({ type: 'selectionChanged', selection: this.getSelectionSnapshot() }); }

  getCellRangeSnapshot(): GridCellRangeSnapshot | null {
    const r = this.cellSelection.range;
    if (!r) return null;
    return {
      tableParentId: r.tableParentId,
      rowNodeIds: r.rowNodeIds.slice(),
      columnIds: r.columnIds.slice(),
      activeRowNodeId: r.active.rowNodeId,
      activeColumnId: r.active.columnId,
    };
  }

  getSelectionSnapshot(): GridSelectionSnapshot {
    return {
      nodeIds: Array.from(this.selection.nodeIds),
      anchor: this.selection.anchor,
      activeCursor: this.selection.activeCursor,
      columnIds: Array.from(this.selection.columnIds),
      columnAnchor: this.selection.columnAnchor,
      columnActiveCursor: this.selection.columnActiveCursor,
      focusedCell: this.focusedCell,
      cellRange: this.getCellRangeSnapshot(),
    };
  }

  /** Select a single table cell or extend a 2D rectangular range (Shift+Click). */
  onTableCellClick(coord: CellCoord, matrix: TableMatrix, mods: ClickModifiers = {}): void {
    this.selection.clear();
    if (mods.shift) this.cellSelection.extendToCell(coord, matrix);
    else this.cellSelection.selectCell(coord);
    this.focusedCell = resolveGridElementPath(coord.rowNodeId, coord.columnId);
    this.emitSelectionSnapshot();
    this.emitToHost?.({
      type: 'requestCellHints',
      rowNodeId: coord.rowNodeId,
      columnId: coord.columnId,
      elementPath: this.focusedCell.elementPath,
    });
    this.notify();
  }

  /** Arrow / Shift+Arrow / Ctrl+Arrow movement inside the active table. */
  moveTableCell(
    direction: 'up' | 'down' | 'left' | 'right',
    matrix: TableMatrix,
    opts: { shift?: boolean; ctrl?: boolean } = {},
  ): boolean {
    const moved = this.cellSelection.move(direction, matrix, opts);
    if (!moved) return false;
    this.focusedCell = resolveGridElementPath(moved.rowNodeId, moved.columnId);
    this.emitSelectionSnapshot();
    this.notify();
    return true;
  }

  /** Select all cells in the active table (`Ctrl+A` when a table cell is focused). */
  selectEntireTable(matrix: TableMatrix): void {
    this.selection.clear();
    this.cellSelection.selectEntireTable(matrix);
    const active = this.cellSelection.activeCell;
    if (active) this.focusedCell = resolveGridElementPath(active.rowNodeId, active.columnId);
    this.emitSelectionSnapshot();
    this.notify();
  }

  /** Copy current selection as XML (`Ctrl+C`) or CSV values (`Ctrl+Shift+C`). */
  copySelection(mode: 'xml' | 'values'): string {
    const { text, record } = buildClipboardCopy(this.model, mode, {
      cellRange: this.cellSelection.range,
      rowNodeIds: Array.from(this.selection.nodeIds),
      columnIds: Array.from(this.selection.columnIds),
    });
    if (text.length > 0) {
      this.lastInternalCopy = record;
      this.emitToHost?.({ type: 'copyToClipboard', mode, text });
    }
    return text;
  }

  /** Forward clipboard paste payload + exact selection target to Extension Host. */
  pasteText(text: string, columnOrder?: string[], position: 'before' | 'after' | 'into' = 'before'): void {
    if (this.readOnly || !text) return;
    const rec = this.lastInternalCopy && this.lastInternalCopy.text === text ? this.lastInternalCopy : null;
    const internalCellTsv = rec?.kind === 'cells' ? rec.tsvMatrix : undefined;
    const activeCell = this.cellSelection.activeCell;
    if (activeCell && rec?.kind !== 'columns') {
      this.pendingPasteSelection = computePendingPasteSelection(activeCell, internalCellTsv ?? text, Boolean(internalCellTsv), columnOrder);
      if (this.pendingPasteSelection) {
        const applied = applyPendingPasteSelection(this.model, this.cellSelection, this.pendingPasteSelection);
        if (applied) {
          this.focusedCell = resolveGridElementPath(applied.rowNodeId, applied.columnId);
          this.notify();
        }
      }
    }
    this.emitToHost?.({
      type: 'pasteRequest',
      text,
      position,
      internalCellTsv,
      internalColumns: rec?.kind === 'columns' ? rec.columns : undefined,
      target: {
        rowNodeId: activeCell?.rowNodeId ?? this.focusedCell?.rowNodeId,
        columnId: activeCell?.columnId ?? this.selection.columnActiveCursor ?? this.focusedCell?.columnId,
        cellRange: this.getCellRangeSnapshot(),
        rowNodeIds: Array.from(this.selection.nodeIds),
        columnIds: Array.from(this.selection.columnIds),
        columnOrder,
      },
    });
  }

  moveNodes(sourceNodeIds: string[], targetNodeId: string, position: 'before' | 'after', copyMode: boolean): void {
    if (!this.readOnly && sourceNodeIds.length > 0 && targetNodeId) {
      this.emitToHost?.({ type: 'moveNodes', sourceNodeIds, targetNodeId, position, copyMode });
    }
  }
  moveColumns(tableParentId: string, sourceColumnIds: string[], targetColumnId: string, position: 'before' | 'after', copyMode: boolean): void {
    if (!this.readOnly && sourceColumnIds.length > 0 && targetColumnId) {
      this.emitToHost?.({ type: 'moveColumns', tableParentId, sourceColumnIds, targetColumnId, position, copyMode });
    }
  }
  moveCellBlock(tableParentId: string, srcRowIds: string[], srcColIds: string[], dstRowId: string, dstColId: string, columnOrder: string[], copyMode: boolean): void {
    if (!this.readOnly && srcRowIds.length > 0 && srcColIds.length > 0) {
      this.emitToHost?.({ type: 'moveCellBlock', tableParentId, srcRowIds, srcColIds, dstRowId, dstColId, columnOrder, copyMode });
    }
  }
  commitCellEdit(rowNodeId: string, columnId: string | undefined, value: string): void {
    if (this.readOnly) return;
    const cell = resolveGridElementPath(rowNodeId, columnId);
    applyOptimisticCellValue(this.model, rowNodeId, columnId, value);
    this.fingerprintsDirty = true;
    this.emitToHost?.({ type: 'commitCellEdit', rowNodeId, columnId, elementPath: cell.elementPath, value });
    this.notify();
  }
  renameNode(rowNodeId: string, columnId: string | undefined, oldName: string, newName: string): void {
    const trimmed = newName.trim();
    if (this.readOnly || !trimmed || trimmed === oldName) return;
    applyOptimisticNodeRename(this.model, rowNodeId, columnId, oldName, trimmed);
    this.fingerprintsDirty = true;
    this.emitToHost?.({ type: 'renameNode', rowNodeId, columnId, oldName, newName: trimmed });
    this.notify();
  }
  deleteSelection(): void {
    if (this.readOnly) return;
    const cellRange = this.getCellRangeSnapshot();
    const rowNodeIds = Array.from(this.selection.nodeIds);
    const columnIds = Array.from(this.selection.columnIds);
    if (!cellRange && rowNodeIds.length === 0 && columnIds.length === 0) return;
    this.emitToHost?.({ type: 'deleteSelection', cellRange, rowNodeIds, columnIds });
  }
  insertElement(parentNodeId: string, elementName: string, position: 'child' | 'before' | 'after'): void {
    const trimmed = elementName.trim();
    if (this.readOnly || !trimmed) return;
    this.emitToHost?.({ type: 'insertElement', parentNodeId, elementName: trimmed, position });
  }
  insertRow(referenceRowNodeId: string, position: 'before' | 'after' | 'append'): void {
    if (!this.readOnly) this.emitToHost?.({ type: 'insertRow', referenceRowNodeId, position });
  }
  insertComment(targetRowNodeId: string, targetColumnId?: string, text = 'comment'): void {
    if (!this.readOnly && targetRowNodeId) this.emitToHost?.({ type: 'insertComment', targetRowNodeId, targetColumnId, text });
  }
  expandFully(): void {
    const targetId = this.cellSelection.activeCell?.rowNodeId ?? this.focusedCell?.rowNodeId ?? this.selection.activeCursor ?? null;
    if (expandNodeTreeFully(this.model, targetId)) { this.reconcileSelection(); this.notify(); }
  }
  collapseUnselected(): void {
    const activeId = this.cellSelection.activeCell?.rowNodeId ?? this.focusedCell?.rowNodeId ?? this.selection.activeCursor ?? null;
    const selected = Array.from(this.selection.nodeIds);
    if (this.cellSelection.range) selected.push(...this.cellSelection.range.rowNodeIds);
    if (collapseUnselectedNodes(this.model, selected, activeId)) { this.reconcileSelection(); this.notify(); }
  }
  sortTableColumn(tableParentId: string, columnId: string, direction: 'asc' | 'desc', rowTagName?: string, sortSpecs?: Array<{ columnId: string; direction: 'asc' | 'desc' }>): void {
    if (!this.readOnly) this.emitToHost?.({ type: 'sortTableColumn', tableParentId, columnId, direction, rowTagName, sortSpecs });
  }
  requestReplaceValues(targets: Array<{ rowNodeId: string; columnId: string }>, findText: string, replaceText: string, caseSensitive: boolean, wholeCell: boolean): void {
    if (!this.readOnly && findText) this.emitToHost?.({ type: 'replaceValues', targets, findText, replaceText, caseSensitive, wholeCell });
  }
  requestValidate(): void { this.emitToHost?.({ type: 'validateDocument' }); }

  /** Replace tree data while preserving user expansion state and reconciling selection. */
  setTreeData(tree: GridTreeNodeData, documentUri = '', readOnly?: boolean): void {
    const prevRoot = this.model.getRoot();
    const savedExpansion = prevRoot ? snapshotExpansionState(prevRoot) : null;
    const isSameDoc = this.documentUri !== '' && this.documentUri === documentUri;

    this.documentUri = documentUri;
    if (readOnly !== undefined) this.readOnly = readOnly;
    this.model.setTreeData(tree);

    const newRoot = this.model.getRoot();
    if (newRoot && isSameDoc && savedExpansion && savedExpansion.size > 0) {
      applyExpansionState(newRoot, savedExpansion);
    }

    if (this.pendingPasteSelection) {
      const applied = applyPendingPasteSelection(
        this.model,
        this.cellSelection,
        this.pendingPasteSelection,
      );
      this.pendingPasteSelection = null;
      if (applied) {
        this.selection.clear();
        this.focusedCell = resolveGridElementPath(applied.rowNodeId, applied.columnId);
      }
    }

    this.fingerprintsDirty = true;
    this.reconcileSelection(true);
    this.notify();
  }

  clearTree(reason: 'empty' | 'invalid' = 'empty', message?: string, readOnly?: boolean): void {
    this.model.clear(); this.selection.clear(); this.cellSelection.clear(); this.focusedCell = null;
    this.emptyState = { reason, message };
    if (readOnly !== undefined) this.readOnly = readOnly;
    this.latestFingerprints.clear(); this.fingerprintsDirty = true; this.notify();
  }
  createRootElement(rootName: string, includeXmlDecl = true): void {
    if (!this.readOnly && rootName.trim()) this.emitToHost?.({ type: 'createRootElement', rootName: rootName.trim(), includeXmlDecl });
  }
  /** Toggle a single node (or `#group` representative) open/closed immediately. */
  toggleExpand(rawNodeId: string): boolean {
    const node = this.model.findNode(rawNodeId.replace(/#group$/, ''));
    if (!node) return false;
    node.toggleExpanded();
    this.lastExpandedNodeId = node.isExpanded ? node.nodeId : null;
    if (node.isExpanded) this.scrollToFocusNonce += 1;
    this.reconcileSelection(); this.notify(); return true;
  }
  /** Toggle table-mode or orientation flip for a section immediately. */
  setToggleState(parentNodeId: string, kind: 'tableMode' | 'flip', value: boolean): void {
    if (kind === 'tableMode') this.toggleState.setTableMode(parentNodeId, value);
    else this.toggleState.setFlipped(parentNodeId, value);
    this.emitToHost?.({ type: 'toggleStateChanged', parentNodeId, kind, value });
    this.notify();
  }

  /** Focus a specific cell/element inside Grid View and sync with Extension Host. */
  focusCell(cell: GridFocusedCell | null): void { this.focusedCell = cell; this.emitSelectionSnapshot(); this.notify(); }

  requestOpenInSchemaViewer(cell?: GridFocusedCell | null): void {
    const target = cell ?? this.focusedCell;
    this.emitToHost?.({ type: 'openInSchemaViewer', elementPath: target?.elementPath ?? [], nodeId: target?.targetNodeId ?? this.selection.activeCursor ?? '' });
  }
  requestOpenXsdView(view: 'diagram' | 'list', cell?: GridFocusedCell | null): void {
    const target = cell ?? this.focusedCell;
    this.emitToHost?.({ type: 'openXsdView', view, elementPath: target?.elementPath ?? [], nodeId: target?.targetNodeId ?? this.selection.activeCursor ?? '' });
  }

  /** Ask the Extension Host to switch back to Text View at the given cell/element. */
  requestSwitchToTextView(cell?: GridFocusedCell | null): void {
    const target = cell ?? this.focusedCell;
    this.emitToHost?.({ type: 'switchToTextView', elementPath: target?.elementPath ?? [], nodeId: target?.targetNodeId ?? this.selection.activeCursor ?? '' });
  }

  /** Row click handler (plain / Ctrl / Shift) — supports elements, attributes, text, and comments. */
  onRowClick(
    nodeId: string,
    orderedRowIds: readonly string[],
    isCommentRow: boolean,
    mods: ClickModifiers = {},
    cellColumnId?: string | null,
  ): void {
    this.cellSelection.clear();
    if (mods.shift) this.selection.extendRangeTo(nodeId, orderedRowIds);
    else if (mods.ctrl) this.selection.toggle(nodeId);
    else this.selection.replaceWith(nodeId);
    this.focusedCell = isCommentRow
      ? {
          rowNodeId: nodeId,
          targetNodeId: nodeId,
          elementPath: resolveGridElementPath(nodeId.replace(/\/#comment\[\d+\]$/, '')).elementPath,
          label: '<!--',
        }
      : resolveGridElementPath(nodeId, cellColumnId);
    this.captureFingerprints();
    this.emitSelectionSnapshot();
    const node = this.model.findNode(nodeId.replace(/#group$/, ''));
    this.emitToHost?.({ type: 'nodeSelected', nodeId, nodeType: node?.type ?? (isCommentRow ? 'comment' : 'element') });
    if (this.focusedCell && !isCommentRow) {
      this.emitToHost?.({
        type: 'requestCellHints',
        rowNodeId: nodeId,
        columnId: cellColumnId ?? undefined,
        elementPath: this.focusedCell.elementPath,
      });
    }
    this.notify();
  }

  /** Column-header click handler (plain / Ctrl / Shift). */
  onColumnClick(
    columnId: string,
    orderedColumnIds: readonly string[],
    mods: ClickModifiers = {},
  ): void {
    this.cellSelection.clear();
    if (mods.shift) {
      this.selection.extendColumnRange(columnId, orderedColumnIds);
    } else if (mods.ctrl) {
      this.selection.toggleColumn(columnId);
    } else {
      this.selection.selectColumn(columnId);
    }
    const basePath = columnId.split('#col/')[0];
    this.focusedCell = resolveGridElementPath(basePath, columnId);
    this.emitSelectionSnapshot();
    this.notify();
  }

  focusNodeById(rawNodeId: string): boolean {
    const fc = focusNodeByIdInStore(this.model, this.selection, this.cellSelection, this.toggleState, rawNodeId);
    if (!fc) return false;
    this.focusedCell = fc;
    this.scrollToFocusNonce += 1;
    this.captureFingerprints();
    this.emitSelectionSnapshot();
    this.notify();
    return true;
  }

  selectSingle(nodeId: string, nodeType = 'element'): void {
    this.cellSelection.clear();
    this.selection.replaceWith(nodeId);
    this.focusedCell = nodeType === 'comment'
      ? { rowNodeId: nodeId, targetNodeId: nodeId, elementPath: resolveGridElementPath(nodeId.replace(/\/#comment\[\d+\]$/, '')).elementPath, label: '<!--' }
      : resolveGridElementPath(nodeId);
    this.captureFingerprints(); this.emitSelectionSnapshot();
    this.emitToHost?.({ type: 'nodeSelected', nodeId, nodeType }); this.notify();
  }
  extendRowRangeTo(targetId: string, orderedIds: readonly string[]): void {
    this.cellSelection.clear(); this.selection.extendRangeTo(targetId, orderedIds);
    this.captureFingerprints(); this.emitSelectionSnapshot(); this.notify();
  }
  extendColumnByStep(delta: -1 | 1, orderedColumnIds: readonly string[]): void {
    const cur = this.selection.columnActiveCursor;
    if (!cur || orderedColumnIds.length === 0) return;
    const idx = orderedColumnIds.indexOf(cur);
    if (idx < 0) return;
    this.selection.extendColumnRange(orderedColumnIds[Math.max(0, Math.min(orderedColumnIds.length - 1, idx + delta))], orderedColumnIds);
    this.emitSelectionSnapshot();
    this.notify();
  }
  selectAllVisible(allIds: readonly string[]): void {
    if (allIds.length === 0) return;
    this.cellSelection.clear(); this.selection.selectAll(allIds);
    this.captureFingerprints(); this.emitSelectionSnapshot(); this.notify();
  }
  clearSelection(): void {
    if (this.selection.size === 0 && this.selection.columnSize === 0) return;
    this.selection.clear();
    this.emitSelectionSnapshot();
    this.notify();
  }
  requestGenerateSampleXml(): void { this.emitToHost?.({ type: 'generateSampleXml' }); }
  batchExpandOrCollapse(direction: '+' | '-', visibleRows: readonly RowDepthEntry[]): boolean {
    if (!runBatchExpandOrCollapse(this.model, this.selection, direction, visibleRows)) return false;
    this.reconcileSelection();
    this.notify();
    return true;
  }
  requestExportTableCsv(tableName: string, csvContent: string): void { this.emitToHost?.({ type: 'exportTableCsv', tableName, csvContent }); }
  onSmartFixOptions(listener: (p: { line: number; nodeId: string; fixes: GridQuickFixItem[] }) => void): () => void {
    this.smartFixListeners.add(listener);
    return () => { this.smartFixListeners.delete(listener); };
  }
  dispatchSmartFixOptions(payload: { line: number; nodeId: string; fixes: GridQuickFixItem[] }): void {
    for (const l of Array.from(this.smartFixListeners)) l(payload);
  }
  requestSmartFixes(line: number, nodeId: string): void { this.emitToHost?.({ type: 'requestSmartFixes', line, nodeId }); }
  applySmartFix(line: number, nodeId: string, fixId: string): void { this.emitToHost?.({ type: 'applySmartFix', line, nodeId, fixId }); }
  openProblemsPanel(): void { this.emitToHost?.({ type: 'openProblemsPanel' }); }
  postHostMessage(msg: GridToHostMessage): void { this.emitToHost?.(msg); }
  onHostMessage(listener: (msg: HostToGridMessage) => void): () => void {
    this.hostMsgListeners.add(listener);
    return () => { this.hostMsgListeners.delete(listener); };
  }
  dispatchHostMessage(msg: HostToGridMessage): void { for (const l of Array.from(this.hostMsgListeners)) l(msg); }
  private ensureFingerprints(): void {
    if (!this.fingerprintsDirty) return;
    this.latestFingerprints = computeFingerprints(this.model);
    this.fingerprintsDirty = false;
  }
  private captureFingerprints(): void { this.ensureFingerprints(); this.selection.captureFingerprints(this.latestFingerprints); }
  private reconcileSelection(treeMutated = false): void {
    if (!treeMutated && this.selection.size === 0) return;
    const root = this.model.getRoot();
    const existingIds = root ? collectRenderableIds(root) : [];
    if (treeMutated) this.fingerprintsDirty = true;
    if (this.selection.size > 0) {
      this.ensureFingerprints();
      this.selection.reconcileWithFingerprints(existingIds, this.latestFingerprints, existingIds[0] ?? null);
    }
    this.emitSelectionSnapshot();
  }
}
