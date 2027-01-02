import { GridTreeNodeData } from '../grid-view/grid-view-types';
import type { DisableFeaturePayload } from './toolbar-menu-protocol';

/** Exact focused element/cell inside Grid View (for Schema Viewer & Text View sync). */
export interface GridFocusedCell {
  rowNodeId: string;
  columnId?: string;
  targetNodeId: string;
  elementPath: string[];
  label: string;
}

/** Serializable 2D cell block range inside a Grid View table. */
export interface GridCellRangeSnapshot {
  tableParentId: string;
  rowNodeIds: string[];
  columnIds: string[];
  activeRowNodeId: string;
  activeColumnId: string;
}

/** Serializable selection snapshot shared between Webview and Extension Host. */
export interface GridSelectionSnapshot {
  nodeIds: string[];
  anchor: string | null;
  activeCursor: string | null;
  columnIds: string[];
  columnAnchor: string | null;
  columnActiveCursor: string | null;
  focusedCell?: GridFocusedCell | null;
  cellRange?: GridCellRangeSnapshot | null;
}

/** Column payload copied inside Grid View for Excel-style column paste. */
export interface GridColumnPastePayload {
  name: string;
  isAttr: boolean;
  values: string[];
}

/** Quick Fix / Smart Fix option surfaced inside Grid Editor for an invalid node. */
export interface GridQuickFixItem {
  id: string;
  title: string;
  isPreferred?: boolean;
  kind: 'quickfix' | 'fixAll';
}

/** User-toggleable Grid Editor ergonomics & visual preferences. */
export interface GridPreferencesState {
  stickyHeaders: boolean;
  freezeFirstColumn: boolean;
  rowDensity: 'compact' | 'comfortable';
  showDirtyMarkers: boolean;
  showColorSwatches: boolean;
  showBase64Previews: boolean;
}

export interface GridLookupMappingItem {
  key: string;
  value: string;
}

export interface GridXPathPopulateRow {
  rowNodeId: string;
  currentValue: string;
  nextValue: string;
}

export interface GridXPathPopulateResponse {
  success: boolean;
  affectedCount: number;
  rows: GridXPathPopulateRow[];
  numericCount: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
  error?: string;
}

/** Inline validation diagnostic mapped to Grid View rows/cells. */
export interface GridValidationDiagnostic {
  line: number;
  column: number;
  message: string;
  severity: 'error' | 'warning';
  lineStartOffset?: number;
  lineEndOffset?: number;
  hasFix?: boolean;
}

export type GridShortcutAction =
  | 'copyValues'
  | 'insertAfter'
  | 'insertBefore'
  | 'append'
  | 'addChild'
  | 'insertComment'
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight';

/** Messages sent from the VS Code Extension Host to the Grid View Webview. */
export type HostToGridMessage =
  | {
      type: 'setTreeData';
      tree: GridTreeNodeData;
      documentUri: string;
      revision: number;
      readOnly?: boolean;
    }
  | {
      type: 'clearTree';
      reason?: 'empty' | 'invalid';
      message?: string;
      readOnly?: boolean;
    }
  | {
      type: 'selectNode';
      nodeId: string;
    }
  | {
      type: 'cellSchemaHints';
      rowNodeId: string;
      columnId?: string;
      enumValues?: string[];
      typeName?: string;
    }
  | {
      type: 'renameSchemaHints';
      rowNodeId: string;
      columnId?: string;
      suggestions: string[];
    }
  | {
      type: 'triggerAction';
      action: GridShortcutAction;
    }
  | {
      type: 'validationDiagnostics';
      diagnostics: GridValidationDiagnostic[];
    }
  | {
      type: 'xpathHighlights';
      nodeIds: string[];
    }
  | {
      type: 'smartFixOptions';
      line: number;
      nodeId: string;
      fixes: GridQuickFixItem[];
    }
  | {
      type: 'gridPreferences';
      prefs: GridPreferencesState;
      columnWidths?: Record<string, number>;
      dirtyKeys?: string[];
      hiddenToolbarButtons?: string[];
    }
  | {
      type: 'xpathPopulateResult';
      result: GridXPathPopulateResponse;
    }
  | {
      type: 'lookupReplaceResult';
      dryRun: boolean;
      replacedCount: number;
      error?: string;
    };

/** Messages sent from the Grid View Webview to the VS Code Extension Host. */
export type GridToHostMessage =
  | {
      type: 'ready';
    }
  | {
      type: 'nodeSelected';
      nodeId: string;
      nodeType: string;
      attrName?: string;
    }
  | {
      type: 'selectionChanged';
      selection: GridSelectionSnapshot;
    }
  | {
      type: 'toggleStateChanged';
      parentNodeId: string;
      kind: 'tableMode' | 'flip';
      value: boolean;
    }
  | {
      type: 'copyToClipboard';
      mode: 'xml' | 'values' | 'markdown';
      text: string;
    }
  | {
      type: 'pasteRequest';
      text: string;
      position?: 'before' | 'after' | 'into';
      internalCellTsv?: string;
      internalColumns?: GridColumnPastePayload[];
      target: {
        rowNodeId?: string;
        columnId?: string;
        cellRange?: GridCellRangeSnapshot | null;
        rowNodeIds: string[];
        columnIds: string[];
        columnOrder?: string[];
      };
    }
  | {
      type: 'moveNodes';
      sourceNodeIds: string[];
      targetNodeId: string;
      position: 'before' | 'after';
      copyMode: boolean;
    }
  | {
      type: 'moveColumns';
      tableParentId: string;
      sourceColumnIds: string[];
      targetColumnId: string;
      position: 'before' | 'after';
      copyMode: boolean;
    }
  | {
      type: 'moveCellBlock';
      tableParentId: string;
      srcRowIds: string[];
      srcColIds: string[];
      dstRowId: string;
      dstColId: string;
      columnOrder: string[];
      copyMode: boolean;
    }
  | {
      type: 'requestCellHints';
      rowNodeId: string;
      columnId?: string;
      elementPath: string[];
    }
  | {
      type: 'requestRenameHints';
      rowNodeId: string;
      columnId?: string;
      parentPath: string[];
      isAttr: boolean;
    }
  | {
      type: 'commitCellEdit';
      rowNodeId: string;
      columnId?: string;
      elementPath: string[];
      value: string;
    }
  | {
      type: 'renameNode';
      rowNodeId: string;
      columnId?: string;
      oldName: string;
      newName: string;
    }
  | {
      type: 'insertElement';
      parentNodeId: string;
      elementName: string;
      position: 'child' | 'before' | 'after';
    }
  | {
      type: 'deleteSelection';
      cellRange?: GridCellRangeSnapshot | null;
      rowNodeIds: string[];
      columnIds: string[];
    }
  | {
      type: 'insertRow';
      referenceRowNodeId: string;
      position: 'before' | 'after' | 'append';
    }
  | {
      type: 'insertComment';
      targetRowNodeId: string;
      targetColumnId?: string;
      text?: string;
    }
  | {
      type: 'sortTableColumn';
      tableParentId: string;
      columnId: string;
      direction: 'asc' | 'desc';
      rowTagName?: string;
      sortSpecs?: Array<{ columnId: string; direction: 'asc' | 'desc' }>;
    }
  | {
      type: 'replaceValues';
      targets: Array<{ rowNodeId: string; columnId: string }>;
      findText: string;
      replaceText: string;
      caseSensitive: boolean;
      wholeCell: boolean;
      useRegex?: boolean;
      scopeTag?: string;
      scopeAttr?: string;
    }
  | {
      type: 'lookupReplace';
      targets: Array<{ rowNodeId: string; columnId: string }>;
      mappings: GridLookupMappingItem[];
      caseSensitive: boolean;
      wholeCell: boolean;
      scopeTag?: string;
      scopeAttr?: string;
      dryRun: boolean;
    }
  | {
      type: 'populateByXPath';
      tableParentId: string;
      rowTagName: string;
      targetColumnSuffix: string;
      xpathExpr: string;
      dryRun: boolean;
      insertAfterCol?: string;
    }
  | {
      type: 'validateDocument';
    }
  | {
      type: 'requestSmartFixes';
      line: number;
      nodeId: string;
    }
  | {
      type: 'applySmartFix';
      line: number;
      nodeId: string;
      fixId: string;
    }
  | {
      type: 'openProblemsPanel';
    }
  | {
      type: 'exportTableCsv';
      tableName: string;
      csvContent: string;
    }
  | {
      type: 'openInSchemaViewer';
      elementPath: string[];
      nodeId: string;
    }
  | {
      type: 'openXsdView';
      view: 'diagram' | 'list';
      elementPath: string[];
      nodeId: string;
    }
  | {
      type: 'generateSampleXml';
    }
  | {
      type: 'switchToTextView';
      elementPath: string[];
      nodeId: string;
    }
  | {
      type: 'log';
      message: string;
    }
  | {
      type: 'updateGridPreference';
      key: keyof GridPreferencesState;
      value: boolean | string;
    }
  | {
      type: 'saveColumnWidths';
      widths: Record<string, number>;
    }
  | {
      type: 'disableFeature';
      payload: DisableFeaturePayload;
    }
  | {
      type: 'openSettings';
      query?: string;
    }
  | {
      type: 'createRootElement';
      rootName: string;
      includeXmlDecl?: boolean;
    };

export function createEmptySelectionSnapshot(): GridSelectionSnapshot {
  return {
    nodeIds: [],
    anchor: null,
    activeCursor: null,
    columnIds: [],
    columnAnchor: null,
    columnActiveCursor: null,
  };
}
