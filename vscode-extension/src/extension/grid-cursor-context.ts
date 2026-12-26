import { CursorContext } from '../services/cursor-tracking-service';

export interface GridSelectionData {
  documentUri: string;
  documentText: string;
  nodeId: string;
  columnId?: string;
  elementPath: string[];
}

function buildIndexedPathFromNodeId(nodeId: string): string[] {
  if (typeof nodeId !== 'string' || !nodeId) return [];
  const clean = nodeId.trim().replace(/#group$/, '').replace(/\/#text$/, '');
  const result: string[] = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg.startsWith('@') || seg.startsWith('#')) continue;
    const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(seg);
    const rawName = m ? m[1] : seg;
    const ord = m && m[2] ? parseInt(m[2], 10) : 1;
    const local = rawName.includes(':') ? rawName.slice(rawName.indexOf(':') + 1) : rawName;
    if (!local) continue;
    result.push(ord > 1 ? `${local}[${ord}]` : local);
  }
  return result;
}

/**
 * Pure helper mapping a Grid View selection snapshot into a standard `CursorContext`
 * consumed by Elements, Attributes, and Info Helper Panels.
 * Preserves 1-based sibling indices (e.g. `regular[3]`) so Helper Panels inspect
 * the exact selected row instance rather than defaulting to the first sibling.
 */
export function buildGridCursorContext(
  sel: GridSelectionData,
  schemaId: string | undefined,
): CursorContext {
  const fromNode = buildIndexedPathFromNodeId(sel.nodeId);
  let cleanPath = fromNode.length > 0 ? fromNode : sel.elementPath.slice();
  let currentAttribute: string | null = null;

  if (sel.columnId && sel.columnId.includes('#col/@')) {
    const idx = sel.columnId.indexOf('#col/@');
    currentAttribute = sel.columnId.slice(idx + 6);
    if (cleanPath.length > 0 && cleanPath[cleanPath.length - 1].startsWith('@')) {
      cleanPath = cleanPath.slice(0, -1);
    }
  } else if (sel.columnId && sel.columnId.includes('#col/')) {
    const colSuffix = sel.columnId.slice(sel.columnId.indexOf('#col/') + 5);
    if (
      colSuffix &&
      colSuffix !== '(value)' &&
      colSuffix !== 'Abc' &&
      !colSuffix.startsWith('#')
    ) {
      const localCol = colSuffix.includes(':')
        ? colSuffix.slice(colSuffix.indexOf(':') + 1)
        : colSuffix;
      const lastBase = (cleanPath[cleanPath.length - 1] ?? '').replace(/\[\d+\]$/, '');
      if (localCol && lastBase !== localCol) {
        cleanPath.push(localCol);
      }
    }
  } else if (typeof sel.nodeId === 'string') {
    const attrMarker = sel.nodeId.lastIndexOf('/@');
    if (attrMarker > 0) {
      currentAttribute = sel.nodeId.slice(attrMarker + 2);
      if (cleanPath.length > 0 && cleanPath[cleanPath.length - 1].startsWith('@')) {
        cleanPath = cleanPath.slice(0, -1);
      }
    }
  }

  const rawLast = cleanPath.length > 0 ? cleanPath[cleanPath.length - 1] : null;
  const elementName = rawLast ? rawLast.replace(/\[\d+\]$/, '') : null;
  return {
    elementName,
    elementPath: cleanPath,
    cursorContext: currentAttribute ? 'D' : 'E',
    currentAttribute,
    schemaId,
    documentUri: sel.documentUri,
    documentText: sel.documentText,
    cursorOffset: 0,
    precedingSiblingName: null,
  };
}
