import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useScrollInputToEnd } from '../../shared-ui/use-scroll-end';
import type { CompareViewMode, CompareWhitespaceMode } from '../../shared-protocol/compare-protocol';
import type {
  FolderCompareEntry,
  FolderCompareOptions,
  FolderCompareState,
  FolderCompareToHostMessage,
  FolderEntryStatus,
  FolderSyncMark,
  FolderSyncPlanItem,
  HostToFolderCompareMessage,
} from '../../shared-protocol/folder-compare-protocol';
import { DEFAULT_FOLDER_COMPARE_OPTIONS } from '../../shared-protocol/folder-compare-protocol';
import {
  FolderCompareContextMenu,
  FolderSyncModal,
  HtmlReportIcon,
  SyncGlyphIcon,
  badgeForEntry,
  defaultMarkForEntry,
  formatSize,
  reverseMark,
} from './FolderCompareOverlays';
import {
  ExportCsvIcon,
  RefreshCompareIcon,
  SwapSidesIcon,
} from '../../shared-ui/action-icons';

export interface FolderCompareTransport {
  postMessage(msg: FolderCompareToHostMessage): void;
  onMessage(handler: (msg: HostToFolderCompareMessage) => void): () => void;
}

const INITIAL_STATE: FolderCompareState = {
  leftDir: '',
  rightDir: '',
  options: DEFAULT_FOLDER_COMPARE_OPTIONS,
  scanning: false,
  entries: [],
  totalScanned: 0,
};

export function FolderCompareApp({ transport }: { transport: FolderCompareTransport }): JSX.Element {
  const [state, setState] = useState<FolderCompareState>(INITIAL_STATE);
  const [leftInput, setLeftInput] = useState('');
  const [rightInput, setRightInput] = useState('');
  const [opts, setOpts] = useState<FolderCompareOptions>(DEFAULT_FOLDER_COMPARE_OPTIONS);
  const [showFilters, setShowFilters] = useState<Record<FolderEntryStatus, boolean>>({
    'unique-left': true,
    identical: false,
    different: true,
    'unique-right': true,
    'format-only': true,
  });
  const [selectedRels, setSelectedRels] = useState<Set<string>>(() => new Set());
  const anchorRelRef = useRef<string | null>(null);
  const leftDirRef = useRef<HTMLInputElement>(null);
  const rightDirRef = useRef<HTMLInputElement>(null);
  useScrollInputToEnd(leftDirRef, leftInput);
  useScrollInputToEnd(rightDirRef, rightInput);
  const [markOverrides, setMarkOverrides] = useState<Map<string, FolderSyncMark>>(() => new Map());
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; entry: FolderCompareEntry } | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);

  useEffect(() => {
    const off = transport.onMessage((msg) => {
      if (msg.type === 'setState') {
        setState(msg.state);
        setLeftInput(msg.state.leftDir);
        setRightInput(msg.state.rightDir);
        setOpts(msg.state.options);
        if (!msg.state.scanning) setMarkOverrides(new Map());
      } else if (msg.type === 'setProgress') {
        setState((prev) => ({ ...prev, progressText: msg.text }));
      }
    });
    transport.postMessage({ type: 'ready' });
    return off;
  }, [transport]);

  useEffect(() => {
    const close = (): void => setCtxMenu(null);
    window.addEventListener('click', close);
    return (): void => window.removeEventListener('click', close);
  }, []);

  const updateOpt = <K extends keyof FolderCompareOptions>(key: K, val: FolderCompareOptions[K]): void => {
    const next = { ...opts, [key]: val };
    setOpts(next);
    transport.postMessage({ type: 'updateOptions', options: next });
  };

  const visibleEntries = useMemo(() => state.entries.filter((e) => showFilters[e.status]), [state.entries, showFilters]);

  const grouped = useMemo(() => {
    const map = new Map<string, FolderCompareEntry[]>();
    for (const ent of visibleEntries) {
      const k = ent.dirPath || '(root)';
      const list = map.get(k);
      if (list) list.push(ent);
      else map.set(k, [ent]);
    }
    return Array.from(map.entries());
  }, [visibleEntries]);

  const counts = useMemo(() => {
    const c = { different: 0, 'unique-left': 0, 'unique-right': 0, 'format-only': 0, identical: 0 };
    for (const e of state.entries) c[e.status]++;
    return c;
  }, [state.entries]);

  const getMark = (entry: FolderCompareEntry): FolderSyncMark =>
    markOverrides.get(entry.relPath) ?? defaultMarkForEntry(entry, opts.asymmetric);

  const selectedEntries = useMemo(() => visibleEntries.filter((e) => selectedRels.has(e.relPath)), [visibleEntries, selectedRels]);

  const applyMark = (
    targets: FolderCompareEntry[],
    mode: 'default' | 'unmark' | 'l2r' | 'r2l' | 'reverse',
  ): void => {
    if (targets.length === 0) return;
    setMarkOverrides((prev) => {
      const next = new Map(prev);
      for (const e of targets) {
        if (e.isDirectory) continue;
        if (mode === 'default') next.delete(e.relPath);
        else if (mode === 'unmark') next.set(e.relPath, 'none');
        else if (mode === 'l2r' && e.leftPath) next.set(e.relPath, 'l2r');
        else if (mode === 'r2l' && e.rightPath) next.set(e.relPath, 'r2l');
        else if (mode === 'reverse') next.set(e.relPath, reverseMark(getMark(e), e));
      }
      return next;
    });
  };

  const syncPlan: FolderSyncPlanItem[] = useMemo(() => {
    const out: FolderSyncPlanItem[] = [];
    for (const e of visibleEntries) {
      const mk = markOverrides.get(e.relPath) ?? defaultMarkForEntry(e, opts.asymmetric);
      if (mk !== 'none') out.push({ relPath: e.relPath, action: mk });
    }
    return out;
  }, [visibleEntries, markOverrides, opts.asymmetric]);

  const openEntry = (entry: FolderCompareEntry, mode: CompareViewMode): void => {
    if (entry.leftPath && entry.rightPath) {
      transport.postMessage({ type: 'openFileCompare', relPath: entry.relPath, mode });
    } else if (entry.leftPath) {
      transport.postMessage({ type: 'viewFile', side: 'left', relPath: entry.relPath });
    } else if (entry.rightPath) {
      transport.postMessage({ type: 'viewFile', side: 'right', relPath: entry.relPath });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const primary = selectedEntries[0];
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedRels(new Set(visibleEntries.map((x) => x.relPath)));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        applyMark(selectedEntries, 'default');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        applyMark(selectedEntries, 'unmark');
      } else if (e.altKey && !e.ctrlKey && e.key === 'ArrowRight') {
        e.preventDefault();
        applyMark(selectedEntries, 'l2r');
      } else if (e.altKey && !e.ctrlKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        applyMark(selectedEntries, 'r2l');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        applyMark(selectedEntries, 'reverse');
      } else if (primary && e.key === 'F3' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        openEntry(primary, opts.compareMode);
      } else if (primary && e.key === 'F3') {
        e.preventDefault();
        transport.postMessage({ type: 'viewFile', side: e.shiftKey ? 'right' : 'left', relPath: primary.relPath });
      } else if (primary && e.key === 'F4') {
        e.preventDefault();
        transport.postMessage({ type: 'editFile', side: e.shiftKey ? 'right' : 'left', relPath: primary.relPath });
      } else if (primary && e.key === 'F6') {
        e.preventDefault();
        transport.postMessage({ type: 'renameFile', side: e.shiftKey ? 'right' : 'left', relPath: primary.relPath });
      } else if (primary && e.altKey && e.key === 'Enter') {
        e.preventDefault();
        transport.postMessage({ type: 'revealFile', side: e.shiftKey ? 'right' : 'left', relPath: primary.relPath });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return (): void => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntries, visibleEntries, opts.compareMode, markOverrides, opts.asymmetric]);

  const handleRowClick = (ent: FolderCompareEntry, ev: MouseEvent): void => {
    const rel = ent.relPath;
    if (ev.shiftKey && anchorRelRef.current) {
      const idxA = visibleEntries.findIndex((x) => x.relPath === anchorRelRef.current);
      const idxB = visibleEntries.findIndex((x) => x.relPath === rel);
      if (idxA >= 0 && idxB >= 0) {
        const lo = Math.min(idxA, idxB);
        const hi = Math.max(idxA, idxB);
        const range = new Set(ev.ctrlKey || ev.metaKey ? selectedRels : []);
        for (let i = lo; i <= hi; i++) range.add(visibleEntries[i].relPath);
        setSelectedRels(range);
        return;
      }
    }
    if (ev.ctrlKey || ev.metaKey) {
      const next = new Set(selectedRels);
      if (next.has(rel)) next.delete(rel); else next.add(rel);
      setSelectedRels(next); anchorRelRef.current = rel; return;
    }
    setSelectedRels(new Set([rel])); anchorRelRef.current = rel;
  };

  const triggerCompare = (): void => {
    transport.postMessage({ type: 'runCompare', leftDir: leftInput, rightDir: rightInput, options: opts });
  };

  const ctxTargets = ctxMenu
    ? selectedRels.has(ctxMenu.entry.relPath) && selectedEntries.length > 0
      ? selectedEntries
      : [ctxMenu.entry]
    : [];

  return (
    <div class="fc-root" data-testid="folder-compare-root">
      <div class="fc-header">
        <div class="fc-path-row">
          <input
            ref={leftDirRef}
            type="text"
            class="fc-dir-input"
            data-testid="fc-left-dir"
            value={leftInput}
            title={leftInput}
            placeholder="Left folder path…"
            onInput={(e) => setLeftInput(e.currentTarget.value)}
          />
          <button type="button" class="fc-btn" title="Browse Left folder" onClick={() => transport.postMessage({ type: 'browseDir', side: 'left' })}>
            &gt;&gt;
          </button>
          <input
            type="text"
            class="fc-filter-input"
            data-testid="fc-file-filter"
            title="File mask (e.g. *.xml, *.xml;*.xsd, *.*)"
            value={opts.fileFilter}
            onInput={(e) => updateOpt('fileFilter', e.currentTarget.value)}
          />
          <button type="button" class="fc-btn" data-testid="fc-swap-dirs" title="Swap Left and Right folders" onClick={() => transport.postMessage({ type: 'swapDirs' })}>
            <SwapSidesIcon size={14} />
          </button>
          <input
            ref={rightDirRef}
            type="text"
            class="fc-dir-input"
            data-testid="fc-right-dir"
            value={rightInput}
            title={rightInput}
            placeholder="Right folder path…"
            onInput={(e) => setRightInput(e.currentTarget.value)}
          />
          <button type="button" class="fc-btn" title="Browse Right folder" onClick={() => transport.postMessage({ type: 'browseDir', side: 'right' })}>
            &gt;&gt;
          </button>
          {state.scanning ? (
            <button
              type="button"
              class="fc-btn fc-btn-danger"
              data-testid="fc-abort-btn"
              title="Abort folder comparison"
              onClick={() => transport.postMessage({ type: 'abortCompare' })}
            >
              Stop
            </button>
          ) : (
            <button type="button" class="fc-btn fc-btn-primary" data-testid="fc-compare-btn" onClick={triggerCompare}>
              <RefreshCompareIcon size={14} /> Compare
            </button>
          )}
          <button
            type="button"
            class="fc-btn"
            data-testid="fc-sync-btn"
            disabled={state.scanning || syncPlan.length === 0}
            onClick={() => setSyncOpen(true)}
          >
            Synchronize ({syncPlan.length})…
          </button>
          <button type="button" class="fc-btn" data-testid="fc-export-html" onClick={() => transport.postMessage({ type: 'exportReport', format: 'html' })}>
            <HtmlReportIcon /> HTML
          </button>
          <button type="button" class="fc-btn" data-testid="fc-export-csv" onClick={() => transport.postMessage({ type: 'exportReport', format: 'csv' })}>
            <ExportCsvIcon size={14} /> CSV
          </button>
        </div>

        <div class="fc-opts-row">
          <div class="fc-group">
            <label class="fc-check"><input type="checkbox" checked={opts.asymmetric} onChange={(e) => updateOpt('asymmetric', e.currentTarget.checked)} /> Asymmetric</label>
            <label class="fc-check"><input type="checkbox" checked={opts.subdirs} onChange={(e) => updateOpt('subdirs', e.currentTarget.checked)} /> Subdirs</label>
            <label class="fc-check"><input type="checkbox" checked={opts.byContent} onChange={(e) => updateOpt('byContent', e.currentTarget.checked)} /> By content</label>
            <label class="fc-check"><input type="checkbox" checked={opts.ignoreDate} onChange={(e) => updateOpt('ignoreDate', e.currentTarget.checked)} /> Ignore date</label>
            <label class="fc-check"><input type="checkbox" checked={opts.emptyDirs} onChange={(e) => updateOpt('emptyDirs', e.currentTarget.checked)} /> Empty dirs</label>
          </div>

          <div class="fc-group">
            <span>Show:</span>
            {([
              ['unique-left', 'l2r', 'fc-st-unique-left', 'Show unique left files'],
              ['identical', 'equal', 'fc-st-identical', 'Show identical files'],
              ['different', 'diff', 'fc-st-different', 'Show different files'],
              ['unique-right', 'r2l', 'fc-st-unique-right', 'Show unique right files'],
              ['format-only', 'fmt', 'fc-st-format-only', 'Show formatting/comments-only diffs'],
            ] as const).map(([key, glyph, clr, tip]) => (
              <button
                key={key}
                type="button"
                class={`fc-show-pill ${clr}${showFilters[key] ? ' is-on' : ''}`}
                data-testid={`fc-show-${key}`}
                aria-pressed={showFilters[key] ? 'true' : 'false'}
                title={tip}
                onClick={() => setShowFilters((p) => ({ ...p, [key]: !p[key] }))}
              >
                <SyncGlyphIcon kind={glyph} />
              </button>
            ))}
          </div>

          <div class="fc-group">
            <span>Compare mode:</span>
            <select
              class="fc-select"
              data-testid="fc-compare-mode"
              aria-label="Compare mode for double-click"
              value={opts.compareMode}
              onChange={(e) => updateOpt('compareMode', e.currentTarget.value as CompareViewMode)}
            >
              <option value="grid">Grid Compare</option>
              <option value="text">Text Compare</option>
            </select>
          </div>
        </div>

        <div class="fc-opts-row">
          <div class="fc-group">
            <strong>XML:</strong>
            <label class="fc-check"><input type="checkbox" checked={opts.ignoreComments} onChange={(e) => updateOpt('ignoreComments', e.currentTarget.checked)} /> Ignore comments</label>
            <label class="fc-check"><input type="checkbox" checked={opts.ignoreAttributeOrder} onChange={(e) => updateOpt('ignoreAttributeOrder', e.currentTarget.checked)} /> Ignore attr order</label>
            <label class="fc-check"><input type="checkbox" checked={opts.compareAsText} onChange={(e) => updateOpt('compareAsText', e.currentTarget.checked)} /> Compare as text</label>
            <label class="fc-check">
              WS:
              <select
                class="fc-select"
                value={opts.whitespaceMode}
                onChange={(e) => updateOpt('whitespaceMode', e.currentTarget.value as CompareWhitespaceMode)}
              >
                <option value="normalize">Normalize</option>
                <option value="as-is">As is</option>
                <option value="strip">Strip all</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {state.error ? (
        <div style={{ padding: '10px', color: 'var(--vscode-errorForeground, #f48771)' }}>{state.error}</div>
      ) : null}

      <div class="fc-table-wrap">
        <table class="fc-table" data-testid="fc-table">
          <thead>
            <tr>
              <th>Name (Left)</th>
              <th class="fc-num">Size</th>
              <th>Date</th>
              <th class="fc-dir-col">&lt;=&gt;</th>
              <th>Date</th>
              <th class="fc-num">Size</th>
              <th>Name (Right)</th>
              <th>Semantic Summary</th>
            </tr>
          </thead>
          <tbody>
            {grouped.map(([dir, rows]) => (
              <>
                <tr
                  key={`dir-${dir}`}
                  class="fc-dir-row"
                  title="Click to select all rows in this folder"
                  onClick={() => setSelectedRels(new Set(rows.map((r) => r.relPath)))}
                >
                  <td colSpan={8}>{dir === '(root)' ? '.\\' : `${dir}\\`}</td>
                </tr>
                {rows.map((ent) => {
                  const stCls = `fc-st-${ent.status}`;
                  const mark = getMark(ent);
                  const badge = badgeForEntry(ent, mark);
                  const isSel = selectedRels.has(ent.relPath);
                  return (
                    <tr
                      key={ent.relPath}
                      class={`fc-row${isSel ? ' is-selected' : ''}`}
                      data-testid="fc-entry-row"
                      data-rel-path={ent.relPath}
                      data-status={ent.status}
                      data-sync-mark={mark}
                      onClick={(ev) => handleRowClick(ent, ev)}
                      onDblClick={() => openEntry(ent, opts.compareMode)}
                      onContextMenu={(ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        if (!selectedRels.has(ent.relPath)) {
                          setSelectedRels(new Set([ent.relPath]));
                          anchorRelRef.current = ent.relPath;
                        }
                        setCtxMenu({ x: ev.clientX, y: ev.clientY, entry: ent });
                      }}
                    >
                      <td class={stCls}>{ent.leftPath ? ent.fileName : ''}</td>
                      <td class={`fc-num ${stCls}`}>{formatSize(ent.leftSize)}</td>
                      <td class={`fc-date ${stCls}`}>{ent.leftMtime ?? ''}</td>
                      <td
                        class="fc-dir-col"
                        title="Click badge to toggle copy direction"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          const nextMode = mark === 'none' ? 'l2r' : mark === 'l2r' ? 'r2l' : 'unmark';
                          applyMark([ent], nextMode);
                        }}
                      >
                        <span class={`fc-badge ${badge.cls}`}>
                          <SyncGlyphIcon kind={badge.glyph} />
                        </span>
                      </td>
                      <td class={`fc-date ${stCls}`}>{ent.rightMtime ?? ''}</td>
                      <td class={`fc-num ${stCls}`}>{formatSize(ent.rightSize)}</td>
                      <td class={stCls}>{ent.rightPath ? ent.fileName : ''}</td>
                      <td class={stCls}>{ent.summary}</td>
                    </tr>
                  );
                })}
              </>
            ))}
          </tbody>
        </table>
      </div>

      <div class="fc-footer" data-testid="fc-footer">
        <span>
          {state.scanning || state.aborted
            ? (state.progressText ?? 'Scanning…')
            : `Files shown: ${visibleEntries.length} / ${state.entries.length} (Different: ${counts.different} · Unique left: ${counts['unique-left']} · Unique right: ${counts['unique-right']} · Formatting-only: ${counts['format-only']} · Identical: ${counts.identical})`}
        </span>
        <span>
          {selectedEntries.length > 0 ? `${selectedEntries.length} selected · ` : ''}
          Double-click: {opts.compareMode === 'grid' ? 'Grid Compare' : 'Text Compare'} · Right-click for Sync / View / Edit / Delete
        </span>
      </div>

      {ctxMenu ? (
        <FolderCompareContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          primary={ctxMenu.entry}
          selectedEntries={ctxTargets}
          onMark={(mode) => applyMark(ctxTargets, mode)}
          onCompare={(mode) => openEntry(ctxMenu.entry, mode)}
          onView={(side) => transport.postMessage({ type: 'viewFile', side, relPath: ctxMenu.entry.relPath })}
          onEdit={(side) => transport.postMessage({ type: 'editFile', side, relPath: ctxMenu.entry.relPath })}
          onRename={(side) => transport.postMessage({ type: 'renameFile', side, relPath: ctxMenu.entry.relPath })}
          onReveal={(side) => transport.postMessage({ type: 'revealFile', side, relPath: ctxMenu.entry.relPath })}
          onDelete={(side) =>
            transport.postMessage({ type: 'deleteFiles', side, relPaths: ctxTargets.map((e) => e.relPath) })
          }
          onClose={() => setCtxMenu(null)}
        />
      ) : null}

      {syncOpen ? (
        <FolderSyncModal
          plan={syncPlan}
          onConfirm={(plan) => transport.postMessage({ type: 'synchronize', plan })}
          onClose={() => setSyncOpen(false)}
        />
      ) : null}
    </div>
  );
}
