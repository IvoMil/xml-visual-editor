import { GridNode } from './grid-node';
import { attrColumnId, elemColumnId } from './grid-selection-entry';
import { HybridColumn, resolveCell } from './hybrid-columns';

export interface GridColumnFilter {
  text: string;
  excludedValues: ReadonlySet<string>;
}

/** Keyed by `tableKey` (`${parentNodeId}|${rowTagName}`) -> `columnId` -> filter. */
export type GridTableFilterMap = ReadonlyMap<string, ReadonlyMap<string, GridColumnFilter>>;

export function isColumnFilterActive(filter?: GridColumnFilter): boolean {
  if (!filter) return false;
  return filter.text.trim().length > 0 || filter.excludedValues.size > 0;
}

export function countActiveColumnFilters(filterMap?: GridTableFilterMap): number {
  if (!filterMap) return 0;
  let total = 0;
  for (const table of filterMap.values()) {
    for (const f of table.values()) {
      if (isColumnFilterActive(f)) total += 1;
    }
  }
  return total;
}

export function getColumnCellString(
  row: GridNode,
  col: HybridColumn,
  textOnlyValueCol: boolean,
): string {
  if (textOnlyValueCol) return row.value ?? '';
  const { text } = resolveCell(row, col);
  return text ?? '';
}

export function collectDistinctColumnValues(
  rows: readonly GridNode[],
  col: HybridColumn,
  textOnlyValueCol: boolean,
): Array<{ value: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const val = getColumnCellString(row, col, textOnlyValueCol);
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    .map(([value, count]) => ({ value, count }));
}

export function rowMatchesTableFilters(
  row: GridNode,
  cols: readonly HybridColumn[],
  textOnlyValueCol: boolean,
  parentNodeId: string,
  tableFilters?: ReadonlyMap<string, GridColumnFilter>,
): boolean {
  if (!tableFilters || tableFilters.size === 0) return true;
  for (const col of cols) {
    const cid =
      col.kind === 'attr'
        ? attrColumnId(parentNodeId, col.name)
        : elemColumnId(parentNodeId, col.name);
    const f = tableFilters.get(cid);
    if (!isColumnFilterActive(f)) continue;
    const val = getColumnCellString(row, col, textOnlyValueCol);
    if (f!.excludedValues.has(val)) return false;
    const needle = f!.text.trim().toLowerCase();
    if (needle && !val.toLowerCase().includes(needle)) return false;
  }
  return true;
}

export function updateTableFilterMap(
  prev: GridTableFilterMap,
  tableKey: string,
  columnId: string,
  nextFilter: GridColumnFilter | null,
): Map<string, Map<string, GridColumnFilter>> {
  const next = new Map<string, Map<string, GridColumnFilter>>();
  for (const [tk, cols] of prev.entries()) {
    next.set(tk, new Map(cols));
  }
  let table = next.get(tableKey);
  if (!nextFilter || !isColumnFilterActive(nextFilter)) {
    if (table) {
      table.delete(columnId);
      if (table.size === 0) next.delete(tableKey);
    }
    return next;
  }
  if (!table) {
    table = new Map<string, GridColumnFilter>();
    next.set(tableKey, table);
  }
  table.set(columnId, {
    text: nextFilter.text,
    excludedValues: new Set(nextFilter.excludedValues),
  });
  return next;
}

export function clearTableFiltersForKey(
  prev: GridTableFilterMap,
  tableKey: string,
): Map<string, Map<string, GridColumnFilter>> {
  const next = new Map<string, Map<string, GridColumnFilter>>();
  for (const [tk, cols] of prev.entries()) {
    if (tk !== tableKey) next.set(tk, new Map(cols));
  }
  return next;
}
