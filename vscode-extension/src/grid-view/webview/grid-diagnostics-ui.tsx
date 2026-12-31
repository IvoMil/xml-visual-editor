import { JSX, RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type {
  GridQuickFixItem,
  GridValidationDiagnostic,
} from '../../shared-protocol/grid-protocol';
import type { GridNode } from '../model/grid-node';
import type { GridWebviewStore } from '../model/grid-store';
import { GRID_SHORTCUT_GROUPS, ShortcutsOverlay } from '../../shared-ui/ShortcutsOverlay';

export interface NodeDiagnosticMatch {
  list: GridValidationDiagnostic[];
  cls: string;
  title?: string;
  severity?: 'error' | 'warning';
  hasFix: boolean;
  firstLine: number;
}

export interface SmartFixAnchor {
  line: number;
  nodeId: string;
  left: number;
  top: number;
  diagnostics: GridValidationDiagnostic[];
}

export function matchNodeDiagnostics(
  node?: GridNode,
  diagnostics?: readonly GridValidationDiagnostic[],
): NodeDiagnosticMatch {
  if (!node || !diagnostics || diagnostics.length === 0) {
    return { list: [], cls: '', hasFix: false, firstLine: 0 };
  }
  const list = diagnostics.filter((d) => {
    if (d.lineStartOffset !== undefined && d.lineEndOffset !== undefined) {
      return node.line >= d.lineStartOffset && node.line <= d.lineEndOffset;
    }
    return node.line > 0 && node.line === d.line;
  });
  if (list.length === 0) {
    return { list: [], cls: '', hasFix: false, firstLine: 0 };
  }
  const hasErr = list.some((d) => d.severity === 'error');
  return {
    list,
    cls: hasErr ? ' g-invalid-error' : ' g-invalid-warning',
    title: list.map((d) => d.message).join('\n'),
    severity: hasErr ? 'error' : 'warning',
    hasFix: list.some((d) => d.hasFix !== false),
    firstLine: list[0].line,
  };
}

/**
 * Inline Altova-style validation error badge (`!`) and clickable Smart Fix
 * lightbulb (`Ctrl+.`) rendered inside invalid Grid Editor tree rows and table cells.
 */
export function GridDiagBadges({
  match,
  nodeId,
  readOnly,
  onOpenSmartFix,
}: {
  match: NodeDiagnosticMatch;
  nodeId: string;
  readOnly?: boolean;
  onOpenSmartFix?: (anchor: SmartFixAnchor) => void;
}): JSX.Element | null {
  if (match.list.length === 0) return null;
  const isErr = match.severity === 'error';
  return (
    <span class="g-diag-badges" onClick={(e) => e.stopPropagation()}>
      <span
        class={`g-diag-badge ${isErr ? 'g-diag-badge-err' : 'g-diag-badge-warn'}`}
        title={match.title}
        aria-label={match.title}
        data-diag-severity={match.severity}
      >
        {isErr ? '!' : '\u26a0'}
      </span>
      {!readOnly && match.hasFix && onOpenSmartFix ? (
        <button
          type="button"
          class="g-smartfix-btn"
          data-action="open-smart-fix"
          data-fix-line={match.firstLine}
          data-fix-node-id={nodeId}
          title="Smart Fix — Click (Ctrl+.) to choose a fix for this node"
          aria-label="Smart Fix"
          onClick={(ev) => {
            ev.stopPropagation();
            const rect = ev.currentTarget.getBoundingClientRect();
            onOpenSmartFix({
              line: match.firstLine,
              nodeId,
              left: rect.left,
              top: rect.bottom + 4,
              diagnostics: match.list,
            });
          }}
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M8 1.5a4.5 4.5 0 0 0-2.6 8.17c.4.3.6.75.6 1.25V11.5h4v-.58c0-.5.2-.95.6-1.25A4.5 4.5 0 0 0 8 1.5Z"
              fill="#F5C542"
              stroke="#8A6100"
              stroke-width="1.15"
            />
            <path d="M6.2 13.5h3.6M6.8 15h2.4" stroke="#8A6100" stroke-width="1.2" stroke-linecap="round" />
          </svg>
        </button>
      ) : null}
    </span>
  );
}

/**
 * Finds the first GridNode in the tree matching a diagnostic's offset/line so
 * clicking a diagnostic in the validation banner focuses & expands right to it.
 */
function findNodeForDiagnostic(
  root: GridNode | null,
  diag: GridValidationDiagnostic,
): GridNode | null {
  if (!root) return null;
  const match = (n: GridNode): boolean =>
    diag.lineStartOffset !== undefined && diag.lineEndOffset !== undefined
      ? n.line >= diag.lineStartOffset && n.line <= diag.lineEndOffset
      : n.line > 0 && n.line === diag.line;

  const stack: GridNode[] = [root];
  while (stack.length > 0) {
    const cur = stack.shift()!;
    if (match(cur)) return cur;
    for (const ch of cur.children) stack.push(ch);
  }
  return null;
}

/**
 * Top validation notification strip + floating Smart Fix (`Ctrl+.`) popover
 * for Grid Editor.
 */
export function GridDiagnosticsOverlay({
  store,
  containerRef,
  anchor,
  onSetAnchor,
  shortcutsOpen,
  onSetShortcutsOpen,
}: {
  store: GridWebviewStore;
  containerRef: RefObject<HTMLDivElement | null>;
  anchor: SmartFixAnchor | null;
  onSetAnchor: (next: SmartFixAnchor | null) => void;
  shortcutsOpen: boolean;
  onSetShortcutsOpen: (next: boolean) => void;
}): JSX.Element | null {
  const diagnostics = store.getDiagnostics();
  const [bannerIdx, setBannerIdx] = useState(0);
  const [dismissedRev, setDismissedRev] = useState(-1);
  const [fixes, setFixes] = useState<GridQuickFixItem[] | null>(null);

  useEffect(() => {
    const unsub = store.onSmartFixOptions((payload) => {
      setFixes(payload.fixes);
    });
    return unsub;
  }, [store]);

  useEffect(() => {
    if (!anchor) {
      setFixes(null);
      return;
    }
    setFixes(null);
    store.requestSmartFixes(anchor.line, anchor.nodeId);
  }, [anchor, store]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const active = document.activeElement;
      const inField =
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
      if (!inField && e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onSetShortcutsOpen(!shortcutsOpen);
        return;
      }
      if (e.key === 'Escape' && anchor) {
        e.preventDefault();
        onSetAnchor(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '.' && !store.isReadOnly()) {
        const all = store.getDiagnostics();
        if (all.length === 0) return;
        e.preventDefault();
        const focusedId =
          store.getFocusedCell()?.targetNodeId ??
          store.getFocusedCell()?.rowNodeId ??
          store.selection.activeCursor ??
          '';
        const focusedNode = focusedId ? (store.model.findNode(focusedId) ?? undefined) : undefined;
        const matched = focusedNode ? matchNodeDiagnostics(focusedNode, all) : null;
        const targetDiags = matched && matched.list.length > 0 ? matched.list : [all[0]];
        const el =
          containerRef.current?.querySelector<HTMLElement>(
            `.g-smartfix-btn[data-fix-line="${targetDiags[0].line}"]`,
          ) ?? containerRef.current?.querySelector<HTMLElement>('.g-val-banner');
        const rect = el?.getBoundingClientRect();
        onSetAnchor({
          line: targetDiags[0].line,
          nodeId: focusedId || '/',
          left: rect ? Math.min(rect.left, window.innerWidth - 340) : 40,
          top: rect ? rect.bottom + 4 : 68,
          diagnostics: targetDiags,
        });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, [anchor, containerRef, onSetAnchor, onSetShortcutsOpen, shortcutsOpen, store]);

  const diagSig = diagnostics.length;
  const safeIdx = diagnostics.length > 0 ? Math.min(bannerIdx, diagnostics.length - 1) : 0;
  const activeDiag = diagnostics[safeIdx];
  const showBanner = diagnostics.length > 0 && dismissedRev !== diagSig;
  const errCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.length - errCount;

  const focusDiag = (idx: number): void => {
    const wrapped = (idx + diagnostics.length) % diagnostics.length;
    setBannerIdx(wrapped);
    const node = findNodeForDiagnostic(store.model.getRoot(), diagnostics[wrapped]);
    if (node) store.focusNodeById(node.nodeId);
  };

  return (
    <>
      {showBanner && activeDiag ? (
        <div
          class={`g-val-banner ${errCount > 0 ? 'g-val-banner-err' : 'g-val-banner-warn'}`}
          role="alert"
          data-testid="grid-validation-banner"
          onClick={(e) => e.stopPropagation()}
        >
          <span class="g-val-banner-icon">{errCount > 0 ? '!' : '\u26a0'}</span>
          <span class="g-val-banner-count">
            {errCount > 0 ? `${errCount} error${errCount === 1 ? '' : 's'}` : ''}
            {errCount > 0 && warnCount > 0 ? ', ' : ''}
            {warnCount > 0 ? `${warnCount} warning${warnCount === 1 ? '' : 's'}` : ''}
            {diagnostics.length > 1 ? ` (${safeIdx + 1}/${diagnostics.length})` : ''}
          </span>
          <button
            type="button"
            class="g-val-banner-msg"
            title="Click to jump to this node in Grid Editor"
            onClick={() => focusDiag(safeIdx)}
          >
            Line {activeDiag.line}: {activeDiag.message}
          </button>
          {diagnostics.length > 1 ? (
            <span class="g-val-banner-nav">
              <button type="button" class="g-tb-btn" title="Previous issue" onClick={() => focusDiag(safeIdx - 1)}>
                {'\u25b2'}
              </button>
              <button type="button" class="g-tb-btn" title="Next issue" onClick={() => focusDiag(safeIdx + 1)}>
                {'\u25bc'}
              </button>
            </span>
          ) : null}
          {!store.isReadOnly() ? (
            <button
              type="button"
              class="g-tb-btn g-val-fix-btn"
              data-action="banner-smart-fix"
              title="Choose a Smart Fix (Ctrl+.)"
              onClick={(ev) => {
                const rect = ev.currentTarget.getBoundingClientRect();
                const targetNode = findNodeForDiagnostic(store.model.getRoot(), activeDiag);
                onSetAnchor({
                  line: activeDiag.line,
                  nodeId: targetNode?.nodeId ?? '/',
                  left: Math.max(8, Math.min(rect.left, window.innerWidth - 340)),
                  top: rect.bottom + 4,
                  diagnostics: [activeDiag],
                });
              }}
            >
              {'\u26a1'} Smart Fix...
            </button>
          ) : null}
          <button
            type="button"
            class="g-tb-btn"
            data-action="open-problems"
            title="Open VS Code Problems panel"
            onClick={() => store.openProblemsPanel()}
          >
            Problems
          </button>
          <button
            type="button"
            class="g-tb-clear"
            title="Dismiss notification banner"
            onClick={() => setDismissedRev(diagSig)}
          >
            {'\u00d7'}
          </button>
        </div>
      ) : null}

      {anchor ? (
        <div
          class="g-smartfix-popover"
          role="dialog"
          aria-modal="true"
          aria-label="Smart Fix options"
          data-testid="grid-smartfix-popover"
          style={{
            left: `${Math.max(8, Math.min(anchor.left, window.innerWidth - 350))}px`,
            top: `${Math.max(8, Math.min(anchor.top, window.innerHeight - 220))}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div class="g-sf-header">
            <span class="g-sf-title">Smart Fix (Line {anchor.line})</span>
            <button type="button" class="g-tb-clear" onClick={() => onSetAnchor(null)}>
              {'\u00d7'}
            </button>
          </div>
          <div class="g-sf-diag">{anchor.diagnostics.map((d) => d.message).join(' • ')}</div>
          <div class="g-sf-list">
            {fixes === null ? (
              <div class="g-sf-empty">Loading fixes...</div>
            ) : fixes.length === 0 ? (
              <div class="g-sf-empty">No automatic quick fixes for this diagnostic.</div>
            ) : (
              fixes.map((fix) => (
                <button
                  key={fix.id}
                  type="button"
                  class={`g-sf-item${fix.isPreferred ? ' preferred' : ''}`}
                  data-fix-id={fix.id}
                  onClick={() => {
                    store.applySmartFix(anchor.line, anchor.nodeId, fix.id);
                    onSetAnchor(null);
                  }}
                >
                  <span class="g-sf-icon">{fix.kind === 'fixAll' ? '\u2728' : '\u26a1'}</span>
                  <span class="g-sf-label">{fix.title}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      <ShortcutsOverlay
        open={shortcutsOpen}
        title="Grid Editor Keyboard Shortcuts"
        groups={GRID_SHORTCUT_GROUPS}
        onClose={() => onSetShortcutsOpen(false)}
      />
    </>
  );
}
