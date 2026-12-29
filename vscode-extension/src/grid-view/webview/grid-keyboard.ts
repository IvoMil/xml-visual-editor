import { GridWebviewStore } from '../model/grid-store';
import { RowDepthEntry } from '../model/batch-expand-helpers';
import {
  toggleTableModeForSelection,
  tryEnterExpandedDrillBox,
  tryExitDrillBoxUp,
} from './grid-app-handlers';
import { runGridShortcutAction } from './grid-shortcut-actions';
import { InlineEditSession } from './GridInlineEditor';

/** Collect all `[data-column-id]` values in DOM order belonging to the same table region. */
export function collectOrderedColumnIds(container: HTMLElement, columnId: string): string[] {
  const marker = columnId.indexOf('#col/');
  const prefix = marker >= 0 ? columnId.substring(0, marker + 5) : '';
  const nodes = container.querySelectorAll<HTMLElement>('[data-column-id]');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const node of Array.from(nodes)) {
    const cid = node.getAttribute('data-column-id');
    if (!cid || seen.has(cid)) continue;
    if (prefix !== '' && !cid.startsWith(prefix)) continue;
    seen.add(cid);
    out.push(cid);
  }
  return out;
}

/** Collect all visible `.g-row[data-node-id]` rows as `RowDepthEntry` descriptors. */
export function snapshotVisibleRows(container: HTMLElement): RowDepthEntry[] {
  const rows = container.querySelectorAll<HTMLElement>('.g-row[data-node-id]');
  const out: RowDepthEntry[] = [];
  for (const row of Array.from(rows)) {
    const id = row.getAttribute('data-node-id');
    if (!id) continue;
    const depth = parseInt(row.getAttribute('data-depth') ?? '0', 10) || 0;
    const isTableRow =
      row.classList.contains('r-trow') && !row.classList.contains('t-header');
    const anyToggleExpanded =
      row.querySelector('.expand-toggle[data-expanded="true"]') !== null;

    let cellChevrons: Array<{ childId: string; isExpanded: boolean }> | undefined;
    if (isTableRow) {
      cellChevrons = [];
      const toggles = row.querySelectorAll<HTMLElement>('.expand-toggle.cell-toggle');
      for (const toggle of Array.from(toggles)) {
        const cid = toggle.getAttribute('data-node-id');
        if (!cid) continue;
        cellChevrons.push({
          childId: cid,
          isExpanded: toggle.getAttribute('data-expanded') === 'true',
        });
      }
    }

    out.push({
      id,
      depth,
      isExpanded: anyToggleExpanded,
      isTableRow,
      cellChevrons,
    });
  }
  return out;
}

/** Build a `TableMatrix` for the `.g-table-box` containing a given cell/row element. */
export function collectTableMatrix(tableBox: HTMLElement): {
  tableParentId: string;
  rowNodeIds: string[];
  columnIds: string[];
} | null {
  const headerCells = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.t-header > [data-column-id]'),
  );
  const columnIds = headerCells
    .map((el) => el.getAttribute('data-column-id'))
    .filter((id): id is string => Boolean(id));
  if (columnIds.length === 0) return null;

  const marker = columnIds[0].indexOf('#col/');
  const tableParentId = marker >= 0 ? columnIds[0].slice(0, marker) : '';
  const dataRows = Array.from(
    tableBox.querySelectorAll<HTMLElement>(':scope > .g-row.r-trow[data-node-id]'),
  );
  const rowNodeIds = dataRows
    .map((el) => el.getAttribute('data-node-id'))
    .filter((id): id is string => Boolean(id));
  if (rowNodeIds.length === 0) return null;

  return { tableParentId, rowNodeIds, columnIds };
}

function findTableBoxForParent(container: HTMLElement, tableParentId: string): HTMLElement | null {
  const escaped = tableParentId.replace(/"/g, '\\"');
  const header = container.querySelector<HTMLElement>(
    `.g-table-box > .g-row.t-header > [data-column-id^="${escaped}#col/"]`,
  );
  return header?.closest<HTMLElement>('.g-table-box') ?? null;
}

function isEditableInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function findParentRowElement(row: HTMLElement): HTMLElement | null {
  if (row.classList.contains('r-trow')) {
    let prev = row.previousElementSibling as HTMLElement | null;
    while (prev) {
      if (prev.classList.contains('r-tregion-label')) return prev;
      if (!prev.classList.contains('r-trow')) break;
      prev = prev.previousElementSibling as HTMLElement | null;
    }
    return null;
  }
  const depth = parseInt(row.getAttribute('data-depth') ?? '0', 10) || 0;
  if (depth === 0) return null;
  let prev = row.previousElementSibling as HTMLElement | null;
  while (prev) {
    if (prev.classList.contains('g-row')) {
      const prevDepth = parseInt(prev.getAttribute('data-depth') ?? '0', 10) || 0;
      if (prevDepth < depth) return prev;
    }
    prev = prev.previousElementSibling as HTMLElement | null;
  }
  return null;
}

/** Keyboard event handler for the Grid View webview. */
export function handleGridKeyDown(
  e: KeyboardEvent,
  container: HTMLElement,
  store: GridWebviewStore,
  onStartInlineEdit?: (seedText?: string) => void,
  onOpenInlineSession?: (session: InlineEditSession) => void,
): void {
  if (isEditableInputTarget(e.target)) return;

  const snap = store.getSelectionSnapshot();
  const mod = e.ctrlKey || e.metaKey;

  // F12 toggles Table Mode ON/OFF for the selected element / table
  if (!mod && !e.altKey && !e.shiftKey && e.key === 'F12') {
    if (toggleTableModeForSelection(container, store)) {
      e.preventDefault();
    }
    return;
  }

  // XMLSpy Insert / Append / Add Child / Insert Comment shortcuts
  if (mod && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
    if (runGridShortcutAction('insertComment', container, store)) e.preventDefault();
    return;
  }
  if (mod && !e.altKey && !e.shiftKey && e.key === 'Enter') {
    if (runGridShortcutAction('insertAfter', container, store, onOpenInlineSession)) e.preventDefault();
    return;
  }
  if (mod && !e.altKey && e.shiftKey && e.key === 'Enter') {
    if (runGridShortcutAction('insertBefore', container, store, onOpenInlineSession)) e.preventDefault();
    return;
  }
  if (mod && e.altKey && !e.shiftKey && (e.key === 'a' || e.key === 'A')) {
    if (runGridShortcutAction('append', container, store, onOpenInlineSession)) e.preventDefault();
    return;
  }
  if (mod && e.altKey && !e.shiftKey && e.key === 'Enter') {
    if (runGridShortcutAction('addChild', container, store, onOpenInlineSession)) e.preventDefault();
    return;
  }

  // XMLSpy Move shortcuts (Alt+ArrowUp/Down/Left/Right)
  if (!mod && e.altKey && !e.shiftKey) {
    const map: Record<string, 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight'> = {
      ArrowUp: 'moveUp', ArrowDown: 'moveDown', ArrowLeft: 'moveLeft', ArrowRight: 'moveRight',
    };
    const act = map[e.key];
    if (act) {
      if (runGridShortcutAction(act, container, store)) e.preventDefault();
      return;
    }
  }

  // Clipboard shortcuts: Ctrl+C (XML with tags), Ctrl+Shift+C (Values Only / TSV), Ctrl+X (Cut)
  if (mod && !e.altKey && (e.key === 'c' || e.key === 'C')) {
    const mode = e.shiftKey ? 'values' : 'xml';
    const text = store.copySelection(mode);
    if (text.length > 0) {
      e.preventDefault();
      void navigator.clipboard?.writeText(text).catch(() => {});
    }
    return;
  }

  if (!store.isReadOnly() && mod && !e.shiftKey && !e.altKey && (e.key === 'x' || e.key === 'X')) {
    const text = store.copySelection('xml');
    if (text.length > 0) {
      e.preventDefault();
      void navigator.clipboard?.writeText(text).catch(() => {});
      store.deleteSelection();
    }
    return;
  }

  // Delete / Backspace removes or clears active cell range, selected rows, or selected columns
  if (!store.isReadOnly() && !mod && !e.altKey && !e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) {
    if (
      store.cellSelection.isActive ||
      snap.nodeIds.length > 0 ||
      snap.columnIds.length > 0
    ) {
      e.preventDefault();
      store.deleteSelection();
      return;
    }
  }

  // F2 or Enter starts inline editing when a single cell is focused
  if (!store.isReadOnly() && !mod && !e.altKey && !e.shiftKey && (e.key === 'F2' || e.key === 'Enter')) {
    if (store.cellSelection.isActive || store.getFocusedCell()) {
      if (onStartInlineEdit) {
        e.preventDefault();
        onStartInlineEdit();
        return;
      }
    }
  }

  // 2D Table-Cell Selection Keyboard Navigation (Arrows, Shift+Arrows, Ctrl+Arrows, Ctrl+Shift+Arrows, Ctrl+A, +/-, Escape)
  if (store.cellSelection.isActive && store.cellSelection.activeCell) {
    const activeCell = store.cellSelection.activeCell;
    const tableBox = findTableBoxForParent(container, activeCell.tableParentId);
    const matrix = tableBox ? collectTableMatrix(tableBox) : null;

    // '+' / '-' expands or collapses complex cells (e.g. firstCellCenter) in the active cell selection
    if (
      !mod &&
      !e.altKey &&
      (e.key === '+' ||
        e.key === '=' ||
        e.code === 'NumpadAdd' ||
        e.key === '-' ||
        e.code === 'NumpadSubtract')
    ) {
      const expand = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
      const range = store.cellSelection.range;
      const rows = range ? range.rowNodeIds : [activeCell.rowNodeId];
      const cols = range ? range.columnIds : [activeCell.columnId];
      let toggled = false;
      for (const rId of rows) {
        const escR = rId.replace(/"/g, '\\"');
        for (const cId of cols) {
          const escC = cId.replace(/"/g, '\\"');
          const toggle = container.querySelector<HTMLElement>(
            `.g-row[data-node-id="${escR}"] .t-cell[data-cell-column-id="${escC}"] .expand-toggle.cell-toggle`,
          );
          if (!toggle) continue;
          const isExp = toggle.getAttribute('data-expanded') === 'true';
          const childId = toggle.getAttribute('data-node-id');
          if (childId && ((expand && !isExp) || (!expand && isExp))) {
            store.toggleExpand(childId);
            toggled = true;
          }
        }
      }
      if (toggled) {
        e.preventDefault();
        return;
      }
    }

    if (e.key === 'Escape' && !e.shiftKey && !mod && !e.altKey) {
      e.preventDefault();
      store.cellSelection.clear();
      store.clearSelection();
      return;
    }

    if (mod && !e.shiftKey && !e.altKey && (e.key === 'a' || e.key === 'A') && matrix) {
      e.preventDefault();
      store.selectEntireTable(matrix);
      return;
    }

    if (
      matrix &&
      !e.altKey &&
      (e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight')
    ) {
      e.preventDefault();
      if (e.key === 'ArrowDown' && !e.shiftKey && !mod && tryEnterExpandedDrillBox(container, store, activeCell.rowNodeId, activeCell.columnId)) return;
      const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowLeft' ? 'left' : 'right';
      store.moveTableCell(dir, matrix, { shift: e.shiftKey, ctrl: mod });
      return;
    }
  }

  // Column-axis keyboard actions (Shift+Arrow, Ctrl+Arrow jump, Ctrl+Shift+Arrow extend, Escape)
  if (snap.columnIds.length > 0 && snap.columnActiveCursor) {
    const plain = !e.shiftKey && !mod && !e.altKey;
    if (plain && (e.key === 'Escape' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      store.clearSelection();
      return;
    }
    if (!e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const ordered = collectOrderedColumnIds(container, snap.columnActiveCursor);
      if (ordered.length > 0) {
        e.preventDefault();
        const curIdx = ordered.indexOf(snap.columnActiveCursor);
        const targetIdx = mod
          ? e.key === 'ArrowLeft'
            ? 0
            : ordered.length - 1
          : Math.max(0, Math.min(ordered.length - 1, curIdx + (e.key === 'ArrowLeft' ? -1 : 1)));
        const targetId = ordered[targetIdx];
        if (e.shiftKey) {
          store.onColumnClick(targetId, ordered, { shift: true });
        } else {
          store.onColumnClick(targetId, ordered, {});
        }
        return;
      }
    }
  }

  // Ctrl+A / Cmd+A selects all visible rows unless typing in an input
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.shiftKey &&
    !e.altKey &&
    (e.key === 'a' || e.key === 'A')
  ) {
    if (isEditableInputTarget(e.target)) return;
    e.preventDefault();
    const allIds = snapshotVisibleRows(container).map((r) => r.id);
    if (allIds.length > 0) store.selectAllVisible(allIds);
    return;
  }

  // Escape clears row selection
  if (e.key === 'Escape' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (snap.nodeIds.length > 0) {
      e.preventDefault();
      store.clearSelection();
      return;
    }
  }

  // Shift+Arrow / Ctrl+Arrow / Ctrl+Shift+Arrow / Shift+Home / Shift+End on row selection
  if (
    !e.altKey &&
    (e.shiftKey || mod) &&
    (e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'Home' ||
      e.key === 'End')
  ) {
    let scopeIds = snapshotVisibleRows(container).map((r) => r.id);
    if (snap.activeCursor) {
      const activeEl = container.querySelector<HTMLElement>(
        `.g-row.r-trow[data-node-id="${snap.activeCursor.replace(/"/g, '\\"')}"]`,
      );
      const tableBox = activeEl?.closest<HTMLElement>('.g-table-box');
      const matrix = tableBox ? collectTableMatrix(tableBox) : null;
      if (matrix && matrix.rowNodeIds.includes(snap.activeCursor)) {
        scopeIds = matrix.rowNodeIds;
      }
    }
    if (scopeIds.length === 0) return;
    const cur = snap.activeCursor ? scopeIds.indexOf(snap.activeCursor) : -1;
    let targetIdx = 0;
    if (e.key === 'ArrowUp') targetIdx = mod ? 0 : cur < 0 ? 0 : Math.max(0, cur - 1);
    else if (e.key === 'ArrowDown')
      targetIdx = mod
        ? scopeIds.length - 1
        : cur < 0
          ? 0
          : Math.min(scopeIds.length - 1, cur + 1);
    else if (e.key === 'Home') targetIdx = 0;
    else targetIdx = scopeIds.length - 1;
    e.preventDefault();
    if (e.shiftKey) {
      store.extendRowRangeTo(scopeIds[targetIdx], scopeIds);
    } else {
      store.selectSingle(scopeIds[targetIdx]);
    }
    return;
  }

  // Printable character typed directly on a focused cell -> immediately start inline editing!
  if (
    !store.isReadOnly() &&
    !mod &&
    !e.altKey &&
    e.key.length === 1 &&
    e.key !== '+' &&
    e.key !== '-' &&
    e.key !== '=' &&
    (store.cellSelection.isActive || store.getFocusedCell())
  ) {
    if (onStartInlineEdit) {
      e.preventDefault();
      onStartInlineEdit(e.key);
      return;
    }
  }

  const selectable = Array.from(
    container.querySelectorAll<HTMLElement>('.g-row[data-node-id]'),
  );
  if (selectable.length === 0) return;
  const cursor = snap.activeCursor;
  const idx = cursor
    ? selectable.findIndex((el) => el.getAttribute('data-node-id') === cursor)
    : -1;

  const navigateTo = (targetIndex: number): void => {
    if (targetIndex < 0 || targetIndex >= selectable.length) return;
    const el = selectable[targetIndex];
    const id = el.getAttribute('data-node-id');
    if (!id) return;
    store.selectSingle(id, el.getAttribute('data-node-type') ?? 'element');
  };

  switch (e.key) {
    case 'ArrowUp':
      e.preventDefault();
      if (idx >= 0 && tryExitDrillBoxUp(store, selectable[idx])) break;
      navigateTo(idx > 0 ? idx - 1 : 0);
      break;
    case 'ArrowDown':
      e.preventDefault();
      navigateTo(idx < 0 ? 0 : Math.min(idx + 1, selectable.length - 1));
      break;
    case 'ArrowLeft': {
      e.preventDefault();
      if (idx < 0 || !cursor) break;
      const el = selectable[idx];
      const toggle = el.querySelector<HTMLElement>('.expand-toggle');
      if (toggle && toggle.getAttribute('data-expanded') === 'true') {
        store.toggleExpand(cursor);
      } else {
        const parent = findParentRowElement(el);
        const pid = parent?.getAttribute('data-node-id');
        if (pid) {
          store.selectSingle(pid, parent?.getAttribute('data-node-type') ?? 'element');
        }
      }
      break;
    }
    case 'ArrowRight': {
      e.preventDefault();
      if (idx < 0 || !cursor) break;
      const el = selectable[idx];
      const toggle = el.querySelector<HTMLElement>('.expand-toggle');
      if (toggle && toggle.getAttribute('data-expanded') === 'false') {
        store.toggleExpand(cursor);
      } else if (toggle && toggle.getAttribute('data-expanded') === 'true') {
        if (idx < selectable.length - 1) navigateTo(idx + 1);
      }
      break;
    }
    case '+':
    case '=':
      if (snap.nodeIds.length > 0 && store.batchExpandOrCollapse('+', snapshotVisibleRows(container))) e.preventDefault();
      break;
    case '-':
      if (snap.nodeIds.length > 0 && store.batchExpandOrCollapse('-', snapshotVisibleRows(container))) e.preventDefault();
      break;
    case 'Tab':
      e.preventDefault();
      if (e.shiftKey) navigateTo(idx > 0 ? idx - 1 : 0);
      else navigateTo(idx < 0 ? 0 : Math.min(idx + 1, selectable.length - 1));
      break;
  }
}
