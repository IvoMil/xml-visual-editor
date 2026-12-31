import type { JSX } from 'preact';
import type {
  FolderCompareEntry,
  FolderSyncMark,
  FolderSyncPlanItem,
} from '../../shared-protocol/folder-compare-protocol';

export type SyncGlyphKind = 'l2r' | 'r2l' | 'diff' | 'equal' | 'fmt' | 'del';

export function HtmlReportIcon(): JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 1.5H10L12.5 4V14.5H3.5V1.5Z" fill="var(--xve-icon-accent-fill, rgba(0,102,184,0.14))" stroke="var(--xve-icon-accent, #0066b8)" stroke-width="1" shape-rendering="crispEdges" />
      <path d="M6.5 7.5L5 9L6.5 10.5M9.5 7.5L11 9L9.5 10.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square" />
    </svg>
  );
}

/** Bold, high-legibility Total Commander-style sync arrow & status glyph. */
export function SyncGlyphIcon({ kind }: { kind: SyncGlyphKind }): JSX.Element {
  switch (kind) {
    case 'l2r':
      return (
        <svg width="16" height="12" viewBox="0 0 16 12" fill="none" aria-hidden="true">
          <path d="M1.5 6H11" stroke="currentColor" stroke-width="2.6" stroke-linecap="butt" />
          <path d="M9.5 1.5L15 6L9.5 10.5V1.5Z" fill="currentColor" />
        </svg>
      );
    case 'r2l':
      return (
        <svg width="16" height="12" viewBox="0 0 16 12" fill="none" aria-hidden="true">
          <path d="M14.5 6H5" stroke="currentColor" stroke-width="2.6" stroke-linecap="butt" />
          <path d="M6.5 1.5L1 6L6.5 10.5V1.5Z" fill="currentColor" />
        </svg>
      );
    case 'diff':
      return (
        <svg width="14" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
          <path d="M2 4H12M2 8H12" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" />
          <path d="M9.5 1.2L4.5 10.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" />
        </svg>
      );
    case 'equal':
      return (
        <svg width="14" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
          <path d="M2 4H12M2 8H12" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" />
        </svg>
      );
    case 'fmt':
      return (
        <svg width="14" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
          <path d="M2 4.5C3.5 2.8 5.5 2.8 7 4.5C8.5 6.2 10.5 6.2 12 4.5M2 8.2C3.5 6.5 5.5 6.5 7 8.2C8.5 9.9 10.5 9.9 12 8.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
        </svg>
      );
    case 'del':
      return (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2.2 2.2L9.8 9.8M9.8 2.2L2.2 9.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" />
        </svg>
      );
  }
}

export function badgeForEntry(
  entry: FolderCompareEntry,
  mark: FolderSyncMark,
): { glyph: SyncGlyphKind; cls: string } {
  if (mark === 'l2r') return { glyph: 'l2r', cls: 'fc-st-unique-left' };
  if (mark === 'r2l') return { glyph: 'r2l', cls: 'fc-st-unique-right' };
  if (mark === 'delete-right') return { glyph: 'del', cls: 'fc-st-different' };
  switch (entry.status) {
    case 'different':
      return { glyph: 'diff', cls: 'fc-st-different' };
    case 'unique-left':
      return { glyph: 'l2r', cls: 'fc-st-identical' };
    case 'unique-right':
      return { glyph: 'r2l', cls: 'fc-st-identical' };
    case 'format-only':
      return { glyph: 'fmt', cls: 'fc-st-format-only' };
    case 'identical':
      return { glyph: 'equal', cls: 'fc-st-identical' };
  }
}

export function formatSize(bytes?: number): string {
  return bytes === undefined ? '' : bytes.toLocaleString('en-US');
}

export function defaultMarkForEntry(
  entry: FolderCompareEntry,
  asymmetric: boolean,
): FolderSyncMark {
  if (entry.isDirectory) return 'none';
  if (entry.status === 'unique-left') return 'l2r';
  if (entry.status === 'unique-right') return asymmetric ? 'delete-right' : 'r2l';
  return 'none';
}

export function reverseMark(mark: FolderSyncMark, entry: FolderCompareEntry): FolderSyncMark {
  if (mark === 'l2r') return entry.rightPath ? 'r2l' : 'none';
  if (mark === 'r2l') return entry.leftPath ? 'l2r' : 'none';
  if (entry.leftPath && entry.rightPath) return 'r2l';
  if (entry.leftPath) return 'l2r';
  if (entry.rightPath) return 'r2l';
  return 'none';
}

interface FolderCompareContextMenuProps {
  x: number;
  y: number;
  primary: FolderCompareEntry;
  selectedEntries: FolderCompareEntry[];
  onMark: (mode: 'default' | 'unmark' | 'l2r' | 'r2l' | 'reverse') => void;
  onCompare: (mode: 'grid' | 'text') => void;
  onView: (side: 'left' | 'right') => void;
  onEdit: (side: 'left' | 'right') => void;
  onRename: (side: 'left' | 'right') => void;
  onReveal: (side: 'left' | 'right') => void;
  onDelete: (side: 'left' | 'right' | 'both') => void;
  onClose: () => void;
}

export function FolderCompareContextMenu(props: FolderCompareContextMenuProps): JSX.Element {
  const {
    x,
    y,
    primary,
    selectedEntries,
    onMark,
    onCompare,
    onView,
    onEdit,
    onRename,
    onReveal,
    onDelete,
    onClose,
  } = props;

  const anyLeft = selectedEntries.some((e) => Boolean(e.leftPath));
  const anyRight = selectedEntries.some((e) => Boolean(e.rightPath));
  const singleBoth = Boolean(primary.leftPath && primary.rightPath);
  const countLabel = selectedEntries.length > 1 ? ` (${selectedEntries.length})` : '';

  const item = (
    action: string,
    label: string,
    shortcut: string,
    disabled: boolean,
    fn: () => void,
  ): JSX.Element => (
    <button
      type="button"
      class="fc-ctx-item"
      data-action={action}
      disabled={disabled}
      onClick={() => {
        fn();
        onClose();
      }}
    >
      <span style={{ flex: 1 }}>{label}</span>
      {shortcut ? <span style={{ opacity: 0.65, fontSize: '10.5px', marginLeft: '14px' }}>{shortcut}</span> : null}
    </button>
  );

  return (
    <div
      class="fc-ctx-menu"
      role="menu"
      data-testid="fc-context-menu"
      style={{
        left: `${Math.max(6, Math.min(x, window.innerWidth - 295))}px`,
        top: `${Math.max(6, Math.min(y, window.innerHeight - 475))}px`,
        minWidth: '280px',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {item('fc-mark-default', `Mark for copying (default direction)${countLabel}`, 'Ctrl+D', false, () => onMark('default'))}
      {item('fc-unmark', `Unmark for copying${countLabel}`, 'Ctrl+M', false, () => onMark('unmark'))}
      {item('fc-mark-l2r', `Mark for copying \u2192 (left to right)${countLabel}`, 'Alt+Right', !anyLeft, () => onMark('l2r'))}
      {item('fc-mark-r2l', `Mark for copying \u2190 (right to left)${countLabel}`, 'Alt+Left', !anyRight, () => onMark('r2l'))}
      {item('fc-mark-reverse', `Mark for copying in reverse direction${countLabel}`, 'Ctrl+W', false, () => onMark('reverse'))}
      <div class="fc-ctx-sep" />
      {item('fc-compare-grid', 'Compare left & right (Grid)', 'Ctrl+F3', !singleBoth, () => onCompare('grid'))}
      {item('fc-compare-text', 'Compare left & right (Text)', '', !singleBoth, () => onCompare('text'))}
      <div class="fc-ctx-sep" />
      {item('fc-view-left', 'View left', 'F3', !primary.leftPath, () => onView('left'))}
      {item('fc-view-right', 'View right', 'Shift+F3', !primary.rightPath, () => onView('right'))}
      {item('fc-edit-left', 'Edit left (Grid View)', 'F4', !primary.leftPath, () => onEdit('left'))}
      {item('fc-edit-right', 'Edit right (Grid View)', 'Shift+F4', !primary.rightPath, () => onEdit('right'))}
      {item('fc-rename-left', 'Rename left…', 'F6', !primary.leftPath, () => onRename('left'))}
      {item('fc-rename-right', 'Rename right…', 'Shift+F6', !primary.rightPath, () => onRename('right'))}
      <div class="fc-ctx-sep" />
      {item('fc-reveal-left', 'Reveal left in Explorer', 'Alt+Enter', !primary.leftPath, () => onReveal('left'))}
      {item('fc-reveal-right', 'Reveal right in Explorer', 'Alt+Shift+Enter', !primary.rightPath, () => onReveal('right'))}
      <div class="fc-ctx-sep" />
      {item('fc-delete-left', `\u2190 Delete left${countLabel}`, '', !anyLeft, () => onDelete('left'))}
      {item('fc-delete-right', `\u2192 Delete right${countLabel}`, '', !anyRight, () => onDelete('right'))}
      {item('fc-delete-both', `Delete on both sides${countLabel}`, '', !(anyLeft && anyRight), () => onDelete('both'))}
    </div>
  );
}

interface FolderSyncModalProps {
  plan: FolderSyncPlanItem[];
  onConfirm: (filteredPlan: FolderSyncPlanItem[]) => void;
  onClose: () => void;
}

export function FolderSyncModal({ plan, onConfirm, onClose }: FolderSyncModalProps): JSX.Element {
  const l2r = plan.filter((p) => p.action === 'l2r');
  const r2l = plan.filter((p) => p.action === 'r2l');
  const delR = plan.filter((p) => p.action === 'delete-right');
  return (
    <div class="fc-modal-backdrop" onClick={onClose}>
      <div class="fc-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div class="fc-modal-hdr">Synchronize Directories</div>
        <div class="fc-modal-body">
          {plan.length === 0 ? (
            <div>No files are currently marked for copying or deletion.</div>
          ) : (
            <>
              <div>Ready to execute <strong>{plan.length}</strong> marked action(s):</div>
              {l2r.length > 0 ? <div>&bull; Copy Left &rarr; Right: <strong>{l2r.length}</strong> file(s)</div> : null}
              {r2l.length > 0 ? <div>&bull; Copy Right &rarr; Left: <strong>{r2l.length}</strong> file(s)</div> : null}
              {delR.length > 0 ? (
                <div style={{ color: 'var(--vscode-errorForeground, #f48771)' }}>
                  &bull; Delete on Right (Recycle Bin): <strong>{delR.length}</strong> file(s)
                </div>
              ) : null}
            </>
          )}
        </div>
        <div class="fc-modal-ftr">
          <button type="button" class="fc-btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            class="fc-btn fc-btn-primary"
            data-testid="fc-sync-confirm"
            disabled={plan.length === 0}
            onClick={() => {
              onClose();
              onConfirm(plan);
            }}
          >
            Synchronize Now
          </button>
        </div>
      </div>
    </div>
  );
}
