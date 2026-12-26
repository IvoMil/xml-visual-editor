import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { computeGridCols } from '../model/compute-grid-cols';
import { GridWebviewStore } from '../model/grid-store';
import {
  collectOrderedColumnIds,
  collectTableMatrix,
  handleGridKeyDown,
} from './grid-keyboard';
import { applySearchHighlights, startColumnBorderResize } from './grid-drag-fill';
import {
  beginCellPointerDrag,
  buildContextMenuState,
  buildDoubleClickEditSession,
  buildInlineValueEditSession,
  handleGridClickEvent,
} from './grid-app-handlers';
import { runGridShortcutAction } from './grid-shortcut-actions';
import { GridContextMenu, GridContextMenuState } from './GridContextMenu';
import { GridInlineEditor, InlineEditSession } from './GridInlineEditor';
import { GridToolbar } from './GridToolbar';
import { renderCommentRow, renderTreeNode } from './GridTreeView';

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

  const editSessionRef = useRef<InlineEditSession | null>(null);
  editSessionRef.current = editSession;
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suppressNextClickRef = useRef(false);
  const lastScrollNonceRef = useRef(0);

  useLayoutEffect(() => {
    if (store.getVersion() !== version) setVersion(store.getVersion());
    return store.subscribe(() => setVersion(store.getVersion()));
  }, [store]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container
      .querySelectorAll('.cell-focused, .cell-in-range')
      .forEach((el) => el.classList.remove('cell-focused', 'cell-in-range'));

    const scrollElementIntoView = (el: HTMLElement): void => {
      const cRect = container.getBoundingClientRect();
      const tRect = el.getBoundingClientRect();
      if (tRect.width > 0 && tRect.height > 0 && cRect.width > 0 && cRect.height > 0) {
        if (tRect.right > cRect.right - 12) {
          const maxShift = Math.max(0, tRect.left - cRect.left - 12);
          container.scrollLeft += Math.min(tRect.right - cRect.right + 20, maxShift);
        } else if (tRect.left < cRect.left + 8) {
          container.scrollLeft -= cRect.left - tRect.left + 12;
        }
        if (tRect.bottom > cRect.bottom - 12) {
          const maxShiftY = Math.max(0, tRect.top - cRect.top - 44);
          container.scrollTop += Math.min(tRect.bottom - cRect.bottom + 20, maxShiftY);
        } else if (tRect.top < cRect.top + 36) {
          container.scrollTop -= cRect.top + 40 - tRect.top;
        }
      } else {
        el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      }
    };

    const nonce = store.getScrollToFocusNonce();
    let scrolledByExpand = false;
    if (nonce !== lastScrollNonceRef.current) {
      const expId = store.getLastExpandedNodeId();
      if (expId) {
        const escExp = expId.replace(/"/g, '\\"');
        const drillEl = container.querySelector<HTMLElement>(
          `.g-drill-box[data-drill-host-id="${escExp}"]`,
        );
        const rowEl = container.querySelector<HTMLElement>(`.g-row[data-node-id="${escExp}"]`);
        const enclosingDrill = rowEl?.closest<HTMLElement>('.g-drill-box') ?? null;
        const targetEl =
          drillEl ??
          enclosingDrill ??
          rowEl?.querySelector<HTMLElement>(':scope > .c-name, :scope > .c-value');
        if (targetEl) {
          lastScrollNonceRef.current = nonce;
          scrolledByExpand = true;
          scrollElementIntoView(targetEl);
        }
      }
    }

    const maybeScroll = (el: HTMLElement): void => {
      if (!scrolledByExpand && nonce !== lastScrollNonceRef.current) {
        lastScrollNonceRef.current = nonce;
        scrollElementIntoView(el);
      }
    };

    const range = store.cellSelection.range;
    if (range) {
      for (const rId of range.rowNodeIds) {
        const escapedRow = rId.replace(/"/g, '\\"');
        for (const cId of range.columnIds) {
          const escapedCol = cId.replace(/"/g, '\\"');
          const cell = container.querySelector<HTMLElement>(
            `.g-row[data-node-id="${escapedRow}"] [data-cell-column-id="${escapedCol}"]`,
          );
          if (cell) {
            cell.classList.add('cell-in-range');
            if (rId === range.active.rowNodeId && cId === range.active.columnId) {
              cell.classList.add('cell-focused');
              maybeScroll(cell);
            }
          }
        }
      }
      return;
    }

    const fc = store.getFocusedCell();
    if (!fc) return;
    const escapedRow = fc.rowNodeId.replace(/"/g, '\\"');
    if (fc.columnId) {
      const escapedCol = fc.columnId.replace(/"/g, '\\"');
      const cell = container.querySelector<HTMLElement>(
        `.g-row[data-node-id="${escapedRow}"] [data-cell-column-id="${escapedCol}"]`,
      );
      if (cell) {
        cell.classList.add('cell-focused');
        maybeScroll(cell);
        return;
      }
    }
    const rowName =
      container.querySelector<HTMLElement>(`.g-row[data-node-id="${escapedRow}"] > .c-name`) ??
      container.querySelector<HTMLElement>(`.g-row[data-node-id="${escapedRow}"] > .c-comment`);
    if (rowName) {
      rowName.classList.add('cell-focused');
      maybeScroll(rowName);
    }
  }, [store, version]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const matches = applySearchHighlights(container, searchQuery, activeMatchIndex);
    setMatchCount(matches.length);
  }, [searchQuery, activeMatchIndex, version]);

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
      if (store.isReadOnly() || editSessionRef.current || document.activeElement === searchInputRef.current) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      e.preventDefault();
      store.pasteText(text, getActiveColumnOrder());
    };
    const onGlobalClick = (): void => setContextMenu(null);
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
      <div id="grid-container" ref={containerRef}>
        <div class="grid-empty">No XML data to display</div>
      </div>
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
  const ctx = {
    toggleState: store.toggleState,
    selection: store.selection,
    columnWidths,
    diagnostics,
    onStartResizeColumn: (ev: MouseEvent, cid: string, hdr: HTMLElement): void => {
      startColumnBorderResize(ev, cid, hdr, (colKey, wPx) => {
        setColumnWidths((prev) => {
          const next = new Map(prev);
          next.set(colKey, wPx);
          return next;
        });
      });
    },
    onResetColumnWidth: (cid: string): void => {
      setColumnWidths((prev) => {
        if (!prev.has(cid)) return prev;
        const next = new Map(prev);
        next.delete(cid);
        return next;
      });
    },
  };

  return (
    <div
      id="grid-container"
      ref={containerRef}
      onMouseDown={(e) => {
        if (containerRef.current && !store.isReadOnly()) {
          beginCellPointerDrag(e, containerRef.current, store, () => {
            suppressNextClickRef.current = true;
          });
        }
      }}
      onClick={(e) => {
        if (suppressNextClickRef.current) {
          suppressNextClickRef.current = false;
          return;
        }
        setContextMenu(null);
        if (containerRef.current) handleGridClickEvent(e, containerRef.current, store);
      }}
      onDblClick={(e) => {
        if (!containerRef.current || store.isReadOnly()) return;
        const session = buildDoubleClickEditSession(e, containerRef.current, store);
        if (session) setEditSession(session);
      }}
      onContextMenu={(e) => {
        if (!containerRef.current) return;
        const next = buildContextMenuState(e, containerRef.current, store);
        if (!next) return;
        e.preventDefault();
        e.stopPropagation();
        setContextMenu(next);
      }}
    >
      <GridToolbar
        readOnly={store.isReadOnly()}
        searchQuery={searchQuery}
        matchCount={matchCount}
        activeMatchIndex={activeMatchIndex}
        searchInputRef={searchInputRef}
        canInsertSibling={Boolean(activeRowId && activeRowId !== root.nodeId)}
        canAddChild={Boolean(activeRowId)}
        hasSelection={hasSelection}
        hasCustomWidths={columnWidths.size > 0}
        errorCount={errorCount}
        warningCount={warningCount}
        onSearchChange={(q) => {
          setSearchQuery(q);
          setActiveMatchIndex(0);
        }}
        onSearchStep={(delta) => setActiveMatchIndex((i) => i + delta)}
        onInsertBefore={() =>
          containerRef.current &&
          runGridShortcutAction('insertBefore', containerRef.current, store, (s) => setEditSession(s))
        }
        onInsertAfter={() =>
          containerRef.current &&
          runGridShortcutAction('insertAfter', containerRef.current, store, (s) => setEditSession(s))
        }
        onAddChild={() =>
          containerRef.current &&
          runGridShortcutAction('addChild', containerRef.current, store, (s) => setEditSession(s))
        }
        onDeleteSelection={() => store.deleteSelection()}
        onCopyXml={() => {
          const text = store.copySelection('xml');
          if (text) void navigator.clipboard?.writeText(text).catch(() => {});
        }}
        onCopyValues={() => {
          const text = store.copySelection('values');
          if (text) void navigator.clipboard?.writeText(text).catch(() => {});
        }}
        onPaste={triggerPasteFromClipboard}
        onExpandFully={() => store.expandFully()}
        onCollapseUnselected={() => store.collapseUnselected()}
        onOptimalWidths={() => setColumnWidths(new Map())}
        onValidate={() => store.requestValidate()}
        onGenerateSampleXml={
          store.isReadOnly() ? (): void => store.requestGenerateSampleXml() : undefined
        }
      />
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
          onCopyXml={() => {
            const text = store.copySelection('xml');
            if (text) void navigator.clipboard?.writeText(text).catch(() => {});
          }}
          onCopyValues={() => {
            const text = store.copySelection('values');
            if (text) void navigator.clipboard?.writeText(text).catch(() => {});
          }}
          onPaste={(pos) => triggerPasteFromClipboard(pos)}
          onEditCell={() => startInlineEdit()}
          onInsertBefore={() =>
            containerRef.current &&
            runGridShortcutAction('insertBefore', containerRef.current, store, (s) => setEditSession(s))
          }
          onInsertAfter={() =>
            containerRef.current &&
            runGridShortcutAction('insertAfter', containerRef.current, store, (s) => setEditSession(s))
          }
          onAppendRow={() =>
            containerRef.current &&
            runGridShortcutAction('append', containerRef.current, store, (s) => setEditSession(s))
          }
          onAddChild={() =>
            containerRef.current &&
            runGridShortcutAction('addChild', containerRef.current, store, (s) => setEditSession(s))
          }
          onInsertComment={() =>
            containerRef.current && runGridShortcutAction('insertComment', containerRef.current, store)
          }
          onExpandFully={() => store.expandFully()}
          onCollapseUnselected={() => store.collapseUnselected()}
          onMoveUp={() => containerRef.current && runGridShortcutAction('moveUp', containerRef.current, store)}
          onMoveDown={() => containerRef.current && runGridShortcutAction('moveDown', containerRef.current, store)}
          onMoveLeft={() => containerRef.current && runGridShortcutAction('moveLeft', containerRef.current, store)}
          onMoveRight={() => containerRef.current && runGridShortcutAction('moveRight', containerRef.current, store)}
          onDeleteSelection={() => store.deleteSelection()}
          onOpenSchemaViewer={(c) => store.requestOpenInSchemaViewer(c)}
          onOpenXsdView={(v, c) => store.requestOpenXsdView(v, c)}
          onGenerateSampleXml={
          store.isReadOnly() ? (): void => store.requestGenerateSampleXml() : undefined
        }
          onSwitchToTextView={(c) => store.requestSwitchToTextView(c)}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </div>
  );
}
