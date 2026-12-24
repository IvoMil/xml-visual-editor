import { GridFocusedCell } from '../../shared-protocol/grid-protocol';

/**
 * Resolve a clicked Grid View row + optional table cell column ID into a clean
 * XML element path (e.g. `['modifierDisplay', 'timeSeriesModifiersDisplayConfig', 'showTablePanel']`)
 * for Schema Viewer navigation and Text View sync.
 */
export function resolveGridElementPath(
  rowNodeId: string,
  cellColumnId?: string | null,
): GridFocusedCell {
  const cleanRow = rowNodeId.replace(/#group$/, '');
  const rawSegments = cleanRow.split('/').filter((s) => s.length > 0);
  const elementPath: string[] = [];
  let attrLabel: string | undefined;

  for (const seg of rawSegments) {
    if (seg === '#text') continue;
    if (seg.startsWith('@')) {
      attrLabel = seg;
      continue;
    }
    const stripped = seg.replace(/\[\d+\]$/, '');
    const local = stripped.includes(':') ? stripped.slice(stripped.indexOf(':') + 1) : stripped;
    if (local) elementPath.push(local);
  }

  let targetNodeId = cleanRow;

  if (cellColumnId) {
    const colMarker = '#col/';
    const idx = cellColumnId.indexOf(colMarker);
    if (idx !== -1) {
      const colSuffix = cellColumnId.slice(idx + colMarker.length);
      if (colSuffix && colSuffix !== '(value)') {
        if (colSuffix.startsWith('@')) {
          attrLabel = colSuffix;
          targetNodeId = `${cleanRow}/${colSuffix}`;
        } else {
          const localCol = colSuffix.includes(':')
            ? colSuffix.slice(colSuffix.indexOf(':') + 1)
            : colSuffix;
          if (localCol && elementPath[elementPath.length - 1] !== localCol) {
            elementPath.push(localCol);
          }
          targetNodeId = `${cleanRow}/${colSuffix}[1]`;
        }
      }
    }
  }

  const lastElem = elementPath[elementPath.length - 1] ?? 'element';
  const label = attrLabel ? `${lastElem} (${attrLabel})` : lastElem;

  return {
    rowNodeId: cleanRow,
    columnId: cellColumnId || undefined,
    targetNodeId,
    elementPath,
    label,
  };
}
