import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { GridNode } from '../model/grid-node';
import { GridWebviewStore } from '../model/grid-store';
import type {
  GridPreferencesState,
  GridXPathPopulateResponse,
} from '../../shared-protocol/grid-protocol';
import type { GridProRenderOptions, XPathCalculatedColumnData } from './grid-cell-decorations';
import { GridXPathColumnModal, type XPathColumnModalTarget } from './GridXPathColumnModal';
import { GridLookupReplaceModal } from './GridLookupReplaceModal';
import { tableSortKey } from './grid-table-shared';

const DEFAULT_PREFS: GridPreferencesState = {
  stickyHeaders: true,
  freezeFirstColumn: true,
  rowDensity: 'compact',
  showDirtyMarkers: true,
  showColorSwatches: true,
  showBase64Previews: true,
};

export function collectDocumentTagsAndAttrs(root: GridNode | null): {
  tags: string[];
  attrs: string[];
} {
  const tagSet = new Set<string>();
  const attrSet = new Set<string>();
  const walk = (n: GridNode): void => {
    if (n.type === 'element' && n.name) tagSet.add(n.name);
    for (const a of n.attributes) {
      if (a.name !== 'xmlns' && !a.name.startsWith('xmlns:') && !a.name.startsWith('xsi:')) {
        attrSet.add(a.name);
      }
    }
    for (const c of n.children) walk(c);
  };
  if (root) walk(root);
  return { tags: Array.from(tagSet).sort(), attrs: Array.from(attrSet).sort() };
}

export function resolveXPathTableTarget(
  root: GridNode | null,
  preferredParentId?: string,
  preferredRowTag?: string,
  preferredColId?: string,
): XPathColumnModalTarget | null {
  if (!root) return null;
  let found: { parent: GridNode; rowTag: string } | null = null;
  const walk = (n: GridNode): void => {
    if (found) return;
    if (preferredParentId && n.nodeId === preferredParentId && preferredRowTag) {
      found = { parent: n, rowTag: preferredRowTag };
      return;
    }
    const counts = new Map<string, number>();
    for (const ch of n.children) {
      if (ch.type === 'element') counts.set(ch.name, (counts.get(ch.name) ?? 0) + 1);
    }
    for (const [tag, cnt] of counts.entries()) {
      if (cnt >= 2 && (!preferredParentId || n.nodeId === preferredParentId)) {
        found = { parent: n, rowTag: tag };
        return;
      }
    }
    for (const ch of n.children) walk(ch);
  };
  walk(root);
  if (!found) return null;
  const { parent, rowTag } = found as { parent: GridNode; rowTag: string };
  const colSet = new Set<string>();
  for (const ch of parent.children) {
    if (ch.type !== 'element' || ch.name !== rowTag) continue;
    for (const a of ch.attributes) colSet.add(`@${a.name}`);
    for (const sub of ch.children) if (sub.type === 'element') colSet.add(sub.name);
  }
  const idx = preferredColId?.indexOf('#col/') ?? -1;
  const initCol = idx >= 0 && preferredColId ? preferredColId.slice(idx + 5) : undefined;
  return {
    tableParentId: parent.nodeId,
    rowTagName: rowTag,
    tableKey: tableSortKey(parent.nodeId, rowTag),
    columns: Array.from(colSet),
    initialColumn: initCol,
  };
}

export function parseTagAttrTarget(raw: string): { scopeTag?: string; scopeAttr?: string } {
  if (raw.startsWith('attr:')) return { scopeAttr: raw.slice(5) };
  if (raw.startsWith('tag:')) return { scopeTag: raw.slice(4) };
  return {};
}

export function dispatchGridReplace(
  store: GridWebviewStore,
  container: HTMLElement,
  opts: {
    single: boolean;
    findText: string;
    replaceText: string;
    caseSensitive: boolean;
    wholeCell: boolean;
    useRegex: boolean;
    scope: 'all' | 'column' | 'visible' | 'tagAttr';
    tagAttrTarget: string;
    selectedColId?: string;
    collectTargets: (
      c: HTMLElement,
      s: 'all' | 'column' | 'visible',
      col?: string,
    ) => Array<{ rowNodeId: string; columnId: string }>;
    onAdvanceMatch: () => void;
  },
): void {
  if (!opts.findText || store.isReadOnly()) return;
  const scoped = opts.scope === 'tagAttr' ? parseTagAttrTarget(opts.tagAttrTarget) : {};
  if (opts.single) {
    const activeMatch =
      container.querySelector<HTMLElement>('.g-search-active') ??
      container.querySelector<HTMLElement>('.g-search-match');
    const rowId = activeMatch?.closest<HTMLElement>('.g-row[data-node-id]')?.getAttribute('data-node-id');
    if (rowId) {
      const colId = activeMatch?.getAttribute('data-cell-column-id') ?? '';
      store.postHostMessage({
        type: 'replaceValues',
        targets: [{ rowNodeId: rowId, columnId: colId }],
        findText: opts.findText,
        replaceText: opts.replaceText,
        caseSensitive: opts.caseSensitive,
        wholeCell: opts.wholeCell,
        useRegex: opts.useRegex,
        ...scoped,
      });
      opts.onAdvanceMatch();
    }
    return;
  }
  const targets =
    opts.scope === 'tagAttr'
      ? []
      : opts.collectTargets(container, opts.scope, opts.selectedColId);
  store.postHostMessage({
    type: 'replaceValues',
    targets,
    findText: opts.findText,
    replaceText: opts.replaceText,
    caseSensitive: opts.caseSensitive,
    wholeCell: opts.wholeCell,
    useRegex: opts.useRegex,
    ...scoped,
  });
}

export interface GridProStateBundle {
  prefs: GridPreferencesState;
  hiddenToolbarButtons: string[];
  ctrlHeld: boolean;
  calcScrollNonce: number;
  dirtyKeys: ReadonlySet<string>;
  xpathCalcByTable: Map<string, XPathCalculatedColumnData>;
  xpathModalTarget: XPathColumnModalTarget | null;
  lookupModalOpen: boolean;
  setXPathModalTarget: (t: XPathColumnModalTarget | null) => void;
  setLookupModalOpen: (open: boolean) => void;
  applyVirtualColumn: (data: XPathCalculatedColumnData) => void;
  clearVirtualColumn: (tableKey: string) => void;
  togglePref: (key: keyof GridPreferencesState, next: boolean | string) => void;
  gridPro: GridProRenderOptions;
  xpathResult: GridXPathPopulateResponse | null;
  lookupDryRun: { count: number | null; error?: string };
}

export function useGridProState(
  store: GridWebviewStore,
  onRestoreColumnWidths: (widths: Record<string, number>) => void,
): GridProStateBundle {
  const [prefs, setPrefs] = useState<GridPreferencesState>(DEFAULT_PREFS);
  const [hiddenToolbarButtons, setHiddenToolbarButtons] = useState<string[]>([]);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [calcScrollNonce, setCalcScrollNonce] = useState(0);
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(() => new Set());
  const [xpathCalcByTable, setXPathCalcByTable] = useState<Map<string, XPathCalculatedColumnData>>(
    () => new Map(),
  );
  const [xpathModalTarget, setXPathModalTarget] = useState<XPathColumnModalTarget | null>(null);
  const [lookupModalOpen, setLookupModalOpen] = useState(false);
  const [xpathResult, setXPathResult] = useState<GridXPathPopulateResponse | null>(null);
  const [lookupDryRun, setLookupDryRun] = useState<{ count: number | null; error?: string }>({
    count: null,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Control' || e.key === 'Meta' || e.ctrlKey || e.metaKey) setCtrlHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === 'Control' || e.key === 'Meta' || (!e.ctrlKey && !e.metaKey)) setCtrlHeld(false);
    };
    const onBlur = (): void => setCtrlHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return (): void => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useLayoutEffect(() => {
    return store.onHostMessage((msg) => {
      if (msg.type === 'gridPreferences') {
        setPrefs({ ...DEFAULT_PREFS, ...msg.prefs });
        if (msg.hiddenToolbarButtons) setHiddenToolbarButtons(msg.hiddenToolbarButtons);
        if (msg.dirtyKeys) setDirtyKeys(new Set(msg.dirtyKeys));
        if (msg.columnWidths && Object.keys(msg.columnWidths).length > 0) {
          onRestoreColumnWidths(msg.columnWidths);
        }
      } else if (msg.type === 'xpathPopulateResult') {
        setXPathResult(msg.result);
      } else if (msg.type === 'lookupReplaceResult') {
        setLookupDryRun({ count: msg.replacedCount, error: msg.error });
      }
    });
  }, [store]);

  const togglePref = (key: keyof GridPreferencesState, next: boolean | string): void => {
    setPrefs((prev) => ({ ...prev, [key]: next }));
    store.postHostMessage({ type: 'updateGridPreference', key, value: next });
  };

  const applyVirtualColumn = (data: XPathCalculatedColumnData): void => {
    setXPathCalcByTable((prev) => new Map(prev).set(data.tableKey, data));
    setCalcScrollNonce((n) => n + 1);
  };

  const clearVirtualColumn = (tableKey: string): void => {
    setXPathCalcByTable((prev) => {
      if (!prev.has(tableKey)) return prev;
      const next = new Map(prev);
      next.delete(tableKey);
      return next;
    });
  };

  const onEditXPathCalc = (data: XPathCalculatedColumnData): void => {
    const base = resolveXPathTableTarget(store.model.getRoot(), data.tableParentId, data.rowTagName);
    if (!base) return;
    setXPathResult(null);
    setXPathModalTarget({
      ...base,
      initialExpression: data.expression,
      initialLabel: data.label,
      initialPlacement: data.placement,
    });
  };

  const onPopulateXPathCalc = (data: XPathCalculatedColumnData): void => {
    store.postHostMessage({
      type: 'populateByXPath',
      tableParentId: data.tableParentId,
      rowTagName: data.rowTagName,
      targetColumnSuffix: data.targetColName,
      xpathExpr: data.expression,
      dryRun: false,
      insertAfterCol: data.insertAfterCol,
    });
    clearVirtualColumn(data.tableKey);
  };

  const gridPro: GridProRenderOptions = {
    dirtyKeys,
    showColorSwatches: prefs.showColorSwatches,
    showBase64Previews: prefs.showBase64Previews,
    onQuickColorEdit: (rowNodeId, columnId, nextVal) => {
      store.commitCellEdit(rowNodeId, columnId, nextVal);
    },
    xpathCalcByTable,
    onEditXPathCalc,
    onPopulateXPathCalc,
    onClearXPathCalc: clearVirtualColumn,
  };

  return {
    prefs,
    hiddenToolbarButtons,
    ctrlHeld,
    calcScrollNonce,
    dirtyKeys,
    xpathCalcByTable,
    xpathModalTarget,
    lookupModalOpen,
    setXPathModalTarget: (t): void => {
      setXPathResult(null);
      setXPathModalTarget(t);
    },
    setLookupModalOpen: (open): void => {
      setLookupDryRun({ count: null });
      setLookupModalOpen(open);
    },
    applyVirtualColumn,
    clearVirtualColumn,
    togglePref,
    gridPro,
    xpathResult,
    lookupDryRun,
  };
}

export function GridProModals({
  store,
  state,
  availableTags,
  availableAttrs,
}: {
  store: GridWebviewStore;
  state: GridProStateBundle;
  availableTags: string[];
  availableAttrs: string[];
}): JSX.Element {
  return (
    <>
      {state.xpathModalTarget ? (
        <GridXPathColumnModal
          target={state.xpathModalTarget}
          lastResult={state.xpathResult}
          onPreview={(expr, col) =>
            store.postHostMessage({
              type: 'populateByXPath',
              tableParentId: state.xpathModalTarget!.tableParentId,
              rowTagName: state.xpathModalTarget!.rowTagName,
              targetColumnSuffix: col,
              xpathExpr: expr,
              dryRun: true,
            })
          }
          onApplyVirtual={(data) => {
            state.applyVirtualColumn(data);
            state.setXPathModalTarget(null);
          }}
          onPopulate={(expr, col, insertAfterCol) =>
            store.postHostMessage({
              type: 'populateByXPath',
              tableParentId: state.xpathModalTarget!.tableParentId,
              rowTagName: state.xpathModalTarget!.rowTagName,
              targetColumnSuffix: col,
              xpathExpr: expr,
              dryRun: false,
              insertAfterCol,
            })
          }
          onClose={() => state.setXPathModalTarget(null)}
        />
      ) : null}
      {state.lookupModalOpen ? (
        <GridLookupReplaceModal
          availableTags={availableTags}
          availableAttrs={availableAttrs}
          dryRunCount={state.lookupDryRun.count}
          dryRunError={state.lookupDryRun.error}
          onDryRun={(mappings, caseSensitive, wholeCell, scopeTag, scopeAttr) =>
            store.postHostMessage({
              type: 'lookupReplace',
              targets: [],
              mappings,
              caseSensitive,
              wholeCell,
              scopeTag,
              scopeAttr,
              dryRun: true,
            })
          }
          onApply={(mappings, caseSensitive, wholeCell, scopeTag, scopeAttr) =>
            store.postHostMessage({
              type: 'lookupReplace',
              targets: [],
              mappings,
              caseSensitive,
              wholeCell,
              scopeTag,
              scopeAttr,
              dryRun: false,
            })
          }
          onClose={() => state.setLookupModalOpen(false)}
        />
      ) : null}
    </>
  );
}
