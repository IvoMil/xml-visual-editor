import { CursorContext } from '../services/cursor-tracking-service';

export interface GridSelectionData {
  documentUri: string;
  documentText: string;
  nodeId: string;
  columnId?: string;
  elementPath: string[];
}

/**
 * Pure helper mapping a Grid View selection snapshot into a standard `CursorContext`
 * consumed by Elements, Attributes, and Info Helper Panels.
 */
export function buildGridCursorContext(
  sel: GridSelectionData,
  schemaId: string | undefined,
): CursorContext {
  let cleanPath = sel.elementPath.slice();
  let currentAttribute: string | null = null;

  if (sel.columnId && sel.columnId.includes('#col/@')) {
    const idx = sel.columnId.indexOf('#col/@');
    currentAttribute = sel.columnId.slice(idx + 6);
    if (cleanPath.length > 0 && cleanPath[cleanPath.length - 1].startsWith('@')) {
      cleanPath = cleanPath.slice(0, -1);
    }
  } else {
    const attrMarker = sel.nodeId.lastIndexOf('/@');
    if (attrMarker > 0) {
      currentAttribute = sel.nodeId.slice(attrMarker + 2);
      if (cleanPath.length > 0 && cleanPath[cleanPath.length - 1].startsWith('@')) {
        cleanPath = cleanPath.slice(0, -1);
      }
    }
  }

  const elementName = cleanPath.length > 0 ? cleanPath[cleanPath.length - 1] : null;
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
