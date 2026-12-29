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
