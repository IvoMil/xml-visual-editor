import { GridWebviewStore } from '../model/grid-store';

/**
 * Synchronizes focused-cell / 2D cell-range DOM highlight classes and smoothly
 * scrolls newly focused or expanded nodes into view inside `#grid-container`.
 */
export function syncGridFocusDecorations(
  container: HTMLElement,
  store: GridWebviewStore,
  lastScrollNonceRef: { current: number },
): void {
  container
    .querySelectorAll('.cell-focused, .cell-in-range, .g-has-fill-handle')
    .forEach((el) => el.classList.remove('cell-focused', 'cell-in-range', 'g-has-fill-handle'));
  container.querySelectorAll('.g-fill-handle').forEach((el) => el.remove());

  const attachFillHandle = (cellEl: HTMLElement | null): void => {
    if (!cellEl || store.isReadOnly()) return;
    if (!cellEl.classList.contains('t-cell') || !cellEl.hasAttribute('data-cell-column-id')) return;
    cellEl.classList.add('g-has-fill-handle');
    const handle = document.createElement('span');
    handle.className = 'g-fill-handle';
    handle.setAttribute('data-fill-handle', '1');
    handle.setAttribute('aria-hidden', 'true');
    handle.setAttribute(
      'title',
      'Drag down while holding Ctrl to auto-fill series, or double-click to fill remaining rows',
    );
    cellEl.appendChild(handle);
  };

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
    let bottomRightCell: HTMLElement | null = null;
    for (let rIdx = 0; rIdx < range.rowNodeIds.length; rIdx++) {
      const rId = range.rowNodeIds[rIdx];
      const escapedRow = rId.replace(/"/g, '\\"');
      for (let cIdx = 0; cIdx < range.columnIds.length; cIdx++) {
        const cId = range.columnIds[cIdx];
        const escapedCol = cId.replace(/"/g, '\\"');
        const cell = container.querySelector<HTMLElement>(
          `.g-row[data-node-id="${escapedRow}"] [data-cell-column-id="${escapedCol}"]`,
        );
        if (cell) {
          cell.classList.add('cell-in-range');
          if (rIdx === range.rowNodeIds.length - 1 && cIdx === range.columnIds.length - 1) {
            bottomRightCell = cell;
          }
          if (rId === range.active.rowNodeId && cId === range.active.columnId) {
            cell.classList.add('cell-focused');
            maybeScroll(cell);
          }
        }
      }
    }
    attachFillHandle(bottomRightCell);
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
      attachFillHandle(cell);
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
}

export function collectDomReplaceTargets(
  container: HTMLElement,
  scope: 'all' | 'column' | 'visible',
  selectedColumnId?: string,
): Array<{ rowNodeId: string; columnId: string }> {
  if (scope === 'all') return [];
  const targets: Array<{ rowNodeId: string; columnId: string }> = [];
  const seen = new Set<string>();
  const add = (rowNodeId: string, columnId: string): void => {
    const key = `${rowNodeId}\u0000${columnId}`;
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ rowNodeId, columnId });
  };

  if (scope === 'column' && selectedColumnId) {
    const escaped = selectedColumnId.replace(/"/g, '\\"');
    const cells = container.querySelectorAll<HTMLElement>(`[data-cell-column-id="${escaped}"]`);
    for (const cell of Array.from(cells)) {
      const rowId = cell.closest<HTMLElement>('.g-row[data-node-id]')?.getAttribute('data-node-id');
      if (rowId) add(rowId, selectedColumnId);
    }
    return targets;
  }

  const cells = container.querySelectorAll<HTMLElement>(
    '.g-row[data-node-id] [data-cell-column-id], .g-row[data-node-id] > .c-value',
  );
  for (const cell of Array.from(cells)) {
    const rowId = cell.closest<HTMLElement>('.g-row[data-node-id]')?.getAttribute('data-node-id');
    if (!rowId) continue;
    add(rowId, cell.getAttribute('data-cell-column-id') ?? '');
  }
  return targets;
}
