import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { computeGridCols } from '../model/compute-grid-cols';
import { GridWebviewStore } from '../model/grid-store';
import { collectOrderedColumnIds, collectTableMatrix, handleGridKeyDown } from './grid-keyboard';
import { applyFillHandleToBottom, applySearchHighlights, startColumnBorderResize } from './grid-drag-fill';
import { beginCellPointerDrag, buildContextMenuState, buildDoubleClickEditSession, buildInlineValueEditSession, handleGridClickEvent } from './grid-app-handlers';
import { runGridShortcutAction } from './grid-shortcut-actions';
import { extractTableCsvFromDom, extractTableMarkdownFromDom, resolveActiveTableMarkdownFromDom } from './grid-table-csv';
import { GridContextMenu, GridContextMenuState } from './GridContextMenu';
import { GridEmptyState } from './GridEmptyState';
import { ToolbarContextMenu, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';
import { resolveGridElementPath } from '../model/grid-cell-path';
import { ActiveColumnFilterPopover, GridColumnFilterPopover } from './GridColumnFilterPopover';
import { GridInlineEditor, InlineEditSession } from './GridInlineEditor';
import { GridReplaceBar, GridReplaceScope } from './GridReplaceBar';
import { GridToolbar } from './GridToolbar';
import { GridDiagnosticsOverlay, type SmartFixAnchor } from './grid-diagnostics-ui';
import { GridProModals, collectDocumentTagsAndAttrs, dispatchGridReplace, resolveXPathTableTarget, useGridProState } from './GridProOverlays';
import { renderCommentRow, renderTreeNode } from './GridTreeView';
import { collectDomReplaceTargets, syncGridFocusDecorations } from './grid-focus-dom';
import { GridColumnFilter, clearTableFiltersForKey, countActiveColumnFilters, updateTableFilterMap } from '../model/grid-column-filter';
import { type GridSortColumnSpec, cycleTableSortSpecs, setColumnSortSpec, tableSortKey } from './grid-table-shared';

export interface GridAppProps {
  store: GridWebviewStore;
}

export function GridApp({ store }: GridAppProps): JSX.Element {
  const [version, setVersion] = useState(store.getVersion());
  const [contextMenu, setContextMenu] = useState<GridContextMenuState | null>(null);
  const [editSession, setEditSession] = useState<InlineEditSession | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [columnWidths, setColumnWidths] = useState<Map<string, number>>(() => new Map());
  const [sortMap, setSortMap] = useState<Map<string, GridSortColumnSpec[]>>(() => new Map());
  const [filterMap, setFilterMap] = useState<Map<string, Map<string, GridColumnFilter>>>(() => new Map());
  const [filterPopover, setFilterPopover] = useState<ActiveColumnFilterPopover | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeCell, setWholeCell] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [replaceScope, setReplaceScope] = useState<GridReplaceScope>('all');
  const [tagAttrTarget, setTagAttrTarget] = useState('');
  const [smartFixAnchor, setSmartFixAnchor] = useState<SmartFixAnchor | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const pro = useGridProState(store, (widths) => setColumnWidths(new Map(Object.entries(widths))));

  const editSessionRef = useRef<InlineEditSession | null>(null);
  editSessionRef.current = editSession;
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const suppressNextClickRef = useRef(false);
  const lastScrollNonceRef = useRef(0);

  useLayoutEffect(() => {
    if (store.getVersion() !== version) setVersion(store.getVersion());
    return store.subscribe(() => setVersion(store.getVersion()));
  }, [store]);

  useLayoutEffect(() => {
    if (containerRef.current) syncGridFocusDecorations(containerRef.current, store, lastScrollNonceRef);
  }, [store, version]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const matches = applySearchHighlights(container, searchQuery, activeMatchIndex, useRegex, caseSensitive);
    setMatchCount(matches.length);
  }, [searchQuery, activeMatchIndex, useRegex, caseSensitive, version]);

  useEffect(() => {
    if (pro.calcScrollNonce === 0 || !containerRef.current) return;
    const hdr = containerRef.current.querySelector<HTMLElement>('[data-testid="xpath-calc-header"]');
    hdr?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    hdr?.focus?.();
  }, [pro.calcScrollNonce]);

  const diagnostics = store.getDiagnostics();

  const getActiveColumnOrder = (): string[] | undefined => {
    const container = containerRef.current;
    if (!container) return undefined;
    const cid = store.cellSelection.activeCell?.columnId ?? store.getFocusedCell()?.columnId;
    return cid ? collectOrderedColumnIds(container, cid) : undefined;
  };

  const triggerPasteFromClipboard = (position: 'before' | 'after' = 'before'): void => {
    if (store.isReadOnly()) return;
    void navigator.clipboard
      ?.readText()
      .then((text) => {
        if (text) store.pasteText(text, getActiveColumnOrder(), position);
      })
      .catch(() => {});
  };

  const startInlineEdit = (seedText?: string): void => {
    if (store.isReadOnly()) return;
    const container = containerRef.current;
    if (!container) return;
    const session = buildInlineValueEditSession(container, store, seedText);
    if (session) setEditSession(session);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
        if (!store.isReadOnly()) {
          e.preventDefault();
          setReplaceOpen(true);
          setTimeout(() => {
            (searchQuery ? replaceInputRef.current : searchInputRef.current)?.focus();
          }, 0);
        }
        return;
      }
      if (editSessionRef.current) return;
      if (e.key === 'Escape' && contextMenu) {
        setContextMenu(null);
        return;
      }
      const container = containerRef.current;
      if (!container) return;
      handleGridKeyDown(e, container, store, startInlineEdit, (s) => setEditSession(s));
    };
    const unsubscribeAction = store.onAction((action) => {
      const container = containerRef.current;
      if (!container) return;
      runGridShortcutAction(action, container, store, (s) => setEditSession(s));
    });
    const onPaste = (e: ClipboardEvent): void => {
      const activeEl = document.activeElement;
      if (
        store.isReadOnly() ||
        editSessionRef.current ||
        activeEl === searchInputRef.current ||
        activeEl === replaceInputRef.current ||
        activeEl?.tagName === 'INPUT'
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      e.preventDefault();
      store.pasteText(text, getActiveColumnOrder());
    };
    const onGlobalClick = (): void => { setContextMenu(null); setSmartFixAnchor(null); };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);
    document.addEventListener('click', onGlobalClick);
    return (): void => {
      unsubscribeAction();
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('click', onGlobalClick);
    };
  }, [store, contextMenu]);

  const root = store.model.getRoot();
  if (!root) {
    return (
      <div class="g-shell"><div id="grid-container" ref={containerRef}>
        <GridEmptyState store={store} readOnly={store.isReadOnly()} emptyState={store.getEmptyState()} />
      </div></div>
    );
  }

  const snap = store.getSelectionSnapshot();
  const activeRowId =
    store.cellSelection.activeCell?.rowNodeId ?? snap.focusedCell?.rowNodeId ?? snap.activeCursor ?? undefined;
  const hasSelection = Boolean(
    store.cellSelection.isActive || snap.nodeIds.length > 0 || snap.columnIds.length > 0,
  );
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  const liveEditSession: InlineEditSession | null = editSession
    ? {
        ...editSession,
        enumValues:
          editSession.kind === 'value'
            ? store.getCellHints(editSession.rowNodeId, editSession.columnId) ?? editSession.enumValues
            : store.getRenameHints(editSession.rowNodeId, editSession.columnId) ?? editSession.enumValues,
      }
    : null;

  const totalCols = computeGridCols(root, {
    isTableModeOn: (p) => store.toggleState.isTableModeOn(p.nodeId, p.isTableLike),
    isFlipped: (p) => store.toggleState.isFlipped(p.nodeId),
  });
  const runAction = (action: Parameters<typeof runGridShortcutAction>[0]): void => {
    if (containerRef.current) runGridShortcutAction(action, containerRef.current, store, (s) => setEditSession(s));
  };

  const applyTableSortSpecs = (tableParentId: string, rowTagName: string, nextSpecs: GridSortColumnSpec[]): void => {
    const key = tableSortKey(tableParentId, rowTagName);
    setSortMap((prev) => {
      const next = new Map(prev);
      if (nextSpecs.length === 0) next.delete(key);
      else next.set(key, nextSpecs);
      return next;
    });
    if (nextSpecs.length > 0) {
      store.sortTableColumn(tableParentId, nextSpecs[0].columnId, nextSpecs[0].direction, rowTagName, nextSpecs);
    }
  };

  const handleToggleColumnSort = (tableParentId: string, columnId: string, rowTagName: string): void => {
    const cur = sortMap.get(tableSortKey(tableParentId, rowTagName)) ?? [];
    applyTableSortSpecs(tableParentId, rowTagName, cycleTableSortSpecs(cur, columnId));
  };

  const selectedColId =
    store.cellSelection.activeCell?.columnId ?? snap.columnActiveCursor ?? snap.focusedCell?.columnId ?? undefined;
  const activeFilterCount = countActiveColumnFilters(filterMap);
  const { tags: availableTags, attrs: availableAttrs } = collectDocumentTagsAndAttrs(root);
  const persistWidths = (next: Map<string, number>): void => {
    store.postHostMessage({ type: 'saveColumnWidths', widths: Object.fromEntries(next.entries()) });
  };
  const openXPathModal = (parentId?: string, rowTag?: string, colId?: string): void => {
    const t = resolveXPathTableTarget(root, parentId, rowTag, colId);
    if (t) pro.setXPathModalTarget(t);
  };
  const handleReplace = (single: boolean): void => {
    if (!containerRef.current) return;
    dispatchGridReplace(store, containerRef.current, {
      single, findText: searchQuery, replaceText, caseSensitive, wholeCell, useRegex,
      scope: replaceScope, tagAttrTarget, selectedColId, collectTargets: collectDomReplaceTargets,
      onAdvanceMatch: () => setActiveMatchIndex((i) => i + 1),
    });
  };

  const ctx = {
    toggleState: store.toggleState,
    selection: store.selection,
    readOnly: store.isReadOnly(),
    columnWidths,
    diagnostics,
    sortMap,
    filterMap,
    xpathHighlights: store.getXPathHighlights(),
    gridPro: pro.gridPro,
    onClearXPathCalc: pro.clearVirtualColumn,
    onToggleColumnSort: handleToggleColumnSort,
    onOpenColumnFilter: (
      tableKey: string, columnId: string, colName: string, anchorEl: HTMLElement,
      distinctValues: Array<{ value: string; count: number }>,
    ): void => {
      const rect = anchorEl.getBoundingClientRect();
      setFilterPopover({ tableKey, columnId, colName, left: rect.left, top: rect.bottom + 4, distinctValues });
    },
    onClearTableFilters: (tableKey: string): void => setFilterMap((prev) => clearTableFiltersForKey(prev, tableKey)),
    onStartResizeColumn: (ev: MouseEvent, cid: string, hdr: HTMLElement): void => {
      startColumnBorderResize(ev, cid, hdr, (colKey, wPx) => {
        setColumnWidths((prev) => { const next = new Map(prev).set(colKey, wPx); persistWidths(next); return next; });
      });
    },
    onResetColumnWidth: (cid: string): void => {
      setColumnWidths((prev) => {
        if (!prev.has(cid)) return prev;
        const next = new Map(prev); next.delete(cid); persistWidths(next); return next;
      });
    },
    onOpenSmartFix: (anchor: SmartFixAnchor): void => setSmartFixAnchor(anchor),
  };

  return (
    <div class="g-shell">
      <GridToolbar
        readOnly={store.isReadOnly()}
        searchQuery={searchQuery} matchCount={matchCount} activeMatchIndex={activeMatchIndex}
        searchInputRef={searchInputRef} replaceOpen={replaceOpen} activeFilterCount={activeFilterCount}
        canInsertSibling={Boolean(activeRowId && activeRowId !== root.nodeId)}
        canAddChild={Boolean(activeRowId)} hasSelection={hasSelection} hasCustomWidths={columnWidths.size > 0}
        stickyHeaders={pro.prefs.stickyHeaders} freezeFirstColumn={pro.prefs.freezeFirstColumn}
        showDirtyMarkers={pro.prefs.showDirtyMarkers} dirtyCount={pro.dirtyKeys.size}
        rowDensity={pro.prefs.rowDensity} hiddenToolbarButtons={pro.hiddenToolbarButtons}
        errorCount={errorCount} warningCount={warningCount}
        onSearchChange={(q) => { setSearchQuery(q); setActiveMatchIndex(0); }}
        onSearchStep={(delta) => setActiveMatchIndex((i) => i + delta)}
        onToggleReplace={() => setReplaceOpen((prev) => { if (!prev) setTimeout(() => replaceInputRef.current?.focus(), 0); return !prev; })}
        onClearAllFilters={() => setFilterMap(new Map())}
        onToggleStickyHeaders={() => pro.togglePref('stickyHeaders', !pro.prefs.stickyHeaders)}
        onToggleFreezeColumn={() => pro.togglePref('freezeFirstColumn', !pro.prefs.freezeFirstColumn)}
        onToggleDirtyMarkers={() => pro.togglePref('showDirtyMarkers', !pro.prefs.showDirtyMarkers)}
        onToggleDensity={() => pro.togglePref('rowDensity', pro.prefs.rowDensity === 'compact' ? 'comfortable' : 'compact')}
        onOpenXPathColumn={() => openXPathModal(undefined, undefined, selectedColId)}
        onInsertBefore={() => runAction('insertBefore')} onInsertAfter={() => runAction('insertAfter')}
        onAddChild={() => runAction('addChild')} onDeleteSelection={() => store.deleteSelection()}
        onCopyXml={() => { const text = store.copySelection('xml'); if (text) void navigator.clipboard?.writeText(text).catch(() => {}); }}
        onCopyValues={() => { const text = store.copySelection('values'); if (text) void navigator.clipboard?.writeText(text).catch(() => {}); }}
        onCopyMarkdown={() => {
          if (!containerRef.current) return;
          const res = resolveActiveTableMarkdownFromDom(containerRef.current, store);
          if (!res) return;
          store.postHostMessage({ type: 'copyToClipboard', mode: 'markdown', text: res.markdown });
          void navigator.clipboard?.writeText(res.markdown).catch(() => {});
        }}
        onPaste={triggerPasteFromClipboard}
        onExpandFully={() => store.expandFully()} onCollapseUnselected={() => store.collapseUnselected()}
        onOptimalWidths={() => { const empty = new Map<string, number>(); setColumnWidths(empty); persistWidths(empty); }}
        onValidate={() => store.requestValidate()}
        onGenerateSampleXml={store.isReadOnly() ? (): void => store.requestGenerateSampleXml() : undefined}
        onSwitchXsdView={store.isReadOnly() ? (v): void => {
          const fc = snap.focusedCell ?? resolveGridElementPath(root.nodeId);
          if (v === 'text') store.requestSwitchToTextView(fc);
          else store.requestOpenXsdView(v, fc);
        } : undefined}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenToolbarMenu={(t) => { setContextMenu(null); setToolbarMenu(t); }}
      />
      <GridDiagnosticsOverlay
        store={store} containerRef={containerRef} anchor={smartFixAnchor}
        onSetAnchor={setSmartFixAnchor} shortcutsOpen={shortcutsOpen} onSetShortcutsOpen={setShortcutsOpen}
      />
      {replaceOpen && !store.isReadOnly() ? (
        <GridReplaceBar
          findText={searchQuery} replaceText={replaceText}
          caseSensitive={caseSensitive} wholeCell={wholeCell} useRegex={useRegex}
          scope={replaceScope} tagAttrTarget={tagAttrTarget}
          availableTags={availableTags} availableAttrs={availableAttrs}
          hasSelectedColumn={Boolean(selectedColId)} replaceInputRef={replaceInputRef}
          onReplaceTextChange={setReplaceText}
          onToggleCaseSensitive={() => setCaseSensitive((v) => !v)}
          onToggleWholeCell={() => setWholeCell((v) => !v)}
          onToggleRegex={() => setUseRegex((v) => !v)}
          onScopeChange={setReplaceScope}
          onTagAttrTargetChange={setTagAttrTarget}
          onReplaceOne={() => handleReplace(true)}
          onReplaceAll={() => handleReplace(false)}
          onOpenLookupModal={() => pro.setLookupModalOpen(true)}
          onClose={() => setReplaceOpen(false)}
        />
      ) : null}
      <div
        id="grid-container"
        ref={containerRef}
        data-sticky-headers={pro.prefs.stickyHeaders ? '1' : '0'}
        data-freeze-first={pro.prefs.freezeFirstColumn ? '1' : '0'}
        data-show-dirty={pro.prefs.showDirtyMarkers ? '1' : '0'}
        data-density={pro.prefs.rowDensity}
        data-ctrl-held={pro.ctrlHeld ? '1' : '0'}
        onMouseDown={(e) => {
          if (containerRef.current && !store.isReadOnly()) {
            beginCellPointerDrag(e, containerRef.current, store, () => { suppressNextClickRef.current = true; });
          }
        }}
        onClick={(e) => {
          if (suppressNextClickRef.current) { suppressNextClickRef.current = false; return; }
          setContextMenu(null);
          setSmartFixAnchor(null);
          if (containerRef.current) handleGridClickEvent(e, containerRef.current, store);
        }}
        onDblClick={(e) => {
          if (!containerRef.current || store.isReadOnly()) return;
          const handle = (e.target as HTMLElement | null)?.closest<HTMLElement>('.g-fill-handle');
          if (handle) { e.preventDefault(); e.stopPropagation(); applyFillHandleToBottom(store, handle); return; }
          const session = buildDoubleClickEditSession(e, containerRef.current, store);
          if (session) setEditSession(session);
        }}
        onContextMenu={(e) => {
          if (!containerRef.current) return;
          const next = buildContextMenuState(e, containerRef.current, store);
          if (!next) return;
          e.preventDefault(); e.stopPropagation();
          setContextMenu(next);
        }}
      >
      <div
        class="grid-root"
        role="tree"
        style={{ gridTemplateColumns: `repeat(${totalCols}, max-content) minmax(max-content, 1fr)` }}
      >
        {root.preRootComments.map((c, idx) => renderCommentRow(c, 0, store.selection, `pre-${c.nodeId}-${idx}`))}
        {renderTreeNode(root, 0, ctx)}
        {root.postRootComments.map((c, idx) => renderCommentRow(c, 0, store.selection, `post-${c.nodeId}-${idx}`))}
      </div>
      {liveEditSession ? (
        <GridInlineEditor
          session={liveEditSession}
          onCommit={(nextVal, advance) => {
            if (liveEditSession.kind === 'insert') {
              store.insertElement(
                liveEditSession.rowNodeId,
                nextVal,
                liveEditSession.insertPosition ?? 'child',
              );
              setEditSession(null);
              return;
            }
            if (liveEditSession.kind === 'rename') {
              store.renameNode(liveEditSession.rowNodeId, liveEditSession.columnId, liveEditSession.initialValue, nextVal);
              setEditSession(null);
              return;
            }
            store.commitCellEdit(liveEditSession.rowNodeId, liveEditSession.columnId, nextVal);
            setEditSession(null);
            if (advance && store.cellSelection.activeCell && containerRef.current) {
              const tb = containerRef.current
                .querySelector<HTMLElement>(`.g-row[data-node-id="${liveEditSession.rowNodeId.replace(/"/g, '\\"')}"]`)
                ?.closest<HTMLElement>('.g-table-box');
              const matrix = tb ? collectTableMatrix(tb) : null;
              if (matrix) store.moveTableCell(advance === 'next' ? 'right' : 'left', matrix);
            }
          }}
          onCancel={() => setEditSession(null)}
        />
      ) : null}
      {contextMenu ? (
        <GridContextMenu
          menu={contextMenu}
          readOnly={store.isReadOnly()}
          onCopyXml={() => { const t = store.copySelection('xml'); if (t) void navigator.clipboard?.writeText(t).catch(() => {}); }}
          onCopyValues={() => { const t = store.copySelection('values'); if (t) void navigator.clipboard?.writeText(t).catch(() => {}); }}
          onExportTableCsv={() => {
            if (!containerRef.current || !contextMenu.tableParentId) return;
            const res = extractTableCsvFromDom(containerRef.current, contextMenu.tableParentId, contextMenu.rowTagName, contextMenu.tableKey);
            if (res) store.requestExportTableCsv(res.tableName, res.csvContent);
          }}
          onCopyTableMarkdown={() => {
            if (!containerRef.current || !contextMenu.tableParentId) return;
            const res = extractTableMarkdownFromDom(containerRef.current, contextMenu.tableParentId, contextMenu.rowTagName, {
              rowNodeIds: snap.nodeIds, columnIds: snap.columnIds, cellRange: snap.cellRange,
            }, contextMenu.tableKey);
            if (res) {
              store.postHostMessage({ type: 'copyToClipboard', mode: 'markdown', text: res.markdown });
              void navigator.clipboard?.writeText(res.markdown).catch(() => {});
            }
          }}
          onOpenXPathColumn={() => openXPathModal(contextMenu.tableParentId, contextMenu.rowTagName, contextMenu.columnId)}
          onPaste={(pos) => triggerPasteFromClipboard(pos)} onEditCell={() => startInlineEdit()}
          onInsertBefore={() => runAction('insertBefore')} onInsertAfter={() => runAction('insertAfter')}
          onAppendRow={() => runAction('append')} onAddChild={() => runAction('addChild')}
          onInsertComment={() => runAction('insertComment')} onExpandFully={() => store.expandFully()}
          onCollapseUnselected={() => store.collapseUnselected()}
          onMoveUp={() => runAction('moveUp')} onMoveDown={() => runAction('moveDown')}
          onMoveLeft={() => runAction('moveLeft')} onMoveRight={() => runAction('moveRight')}
          hasActiveTableSort={Boolean(
            contextMenu.tableParentId &&
              (sortMap.get(tableSortKey(contextMenu.tableParentId, contextMenu.rowTagName ?? ''))?.length ?? 0) > 0,
          )}
          onSortColumn={(dir) => {
            if (!contextMenu.tableParentId || !contextMenu.columnId) return;
            const tag = contextMenu.rowTagName ?? '';
            const cur = sortMap.get(tableSortKey(contextMenu.tableParentId, tag)) ?? [];
            applyTableSortSpecs(contextMenu.tableParentId, tag, setColumnSortSpec(cur, contextMenu.columnId, dir));
          }}
          onClearTableSort={() => {
            if (contextMenu.tableParentId) applyTableSortSpecs(contextMenu.tableParentId, contextMenu.rowTagName ?? '', []);
          }}
          onDeleteSelection={() => store.deleteSelection()}
          onOpenSchemaViewer={(c) => store.requestOpenInSchemaViewer(c)}
          onOpenXsdView={(v, c) => store.requestOpenXsdView(v, c)}
          onGenerateSampleXml={store.isReadOnly() ? (): void => store.requestGenerateSampleXml() : undefined}
          onSwitchToTextView={(c) => store.requestSwitchToTextView(c)}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {filterPopover ? (
        <GridColumnFilterPopover
          popover={filterPopover}
          currentFilter={filterMap.get(filterPopover.tableKey)?.get(filterPopover.columnId)}
          onChangeFilter={(next) =>
            setFilterMap((prev) =>
              updateTableFilterMap(prev, filterPopover.tableKey, filterPopover.columnId, next),
            )
          }
          onClose={() => setFilterPopover(null)}
        />
      ) : null}
      </div>
      <GridProModals store={store} state={pro} availableTags={availableTags} availableAttrs={availableAttrs} />
      <ToolbarContextMenu
        target={toolbarMenu}
        onDisable={(payload) => store.postHostMessage({ type: 'disableFeature', payload })}
        onOpenSettings={(query) => store.postHostMessage({ type: 'openSettings', query })}
        onClose={() => setToolbarMenu(null)}
      />
    </div>
  );
}
