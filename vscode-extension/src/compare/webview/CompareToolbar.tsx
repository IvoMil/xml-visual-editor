import type { JSX } from 'preact';
import { useRef } from 'preact/hooks';
import { useScrollInputToEnd } from '../../shared-ui/use-scroll-end';
import type {
  CompareWhitespaceMode,
  XmlCompareSettings,
} from '../../shared-protocol/compare-protocol';
import {
  CopyDirectionIcon,
  DoneCheckIcon,
  EditCellIcon,
  ExportCsvIcon,
  FilePickIcon,
  NavStepIcon,
  RefreshCompareIcon,
  SettingsGearIcon,
  SwapSidesIcon,
  UndoActionIcon,
} from '../../shared-ui/action-icons';

interface CompareToolbarProps {
  leftPath: string;
  rightPath: string;
  leftReadOnly: boolean;
  rightReadOnly: boolean;
  settings: XmlCompareSettings;
  editMode: boolean;
  showOnlyDiffs: boolean;
  canUndo: boolean;
  totalBlocks: number;
  activeBlockIndex: number;
  hasMergeSelection: boolean;
  onSelectFile: (side: 'left' | 'right') => void;
  onSwapSides: () => void;
  onRefreshCompare: () => void;
  onToggleEditMode: () => void;
  onToggleShowOnlyDiffs: (val: boolean) => void;
  onCopyRight: () => void;
  onCopyLeft: () => void;
  onUndo: () => void;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  onQuickSettingChange: (patch: Partial<XmlCompareSettings>) => void;
  onExportReport?: (format: 'html' | 'csv') => void;
  onOpenSettingsModal: () => void;
  onDone: () => void;
}

export function CompareToolbar(props: CompareToolbarProps): JSX.Element {
  const {
    leftPath,
    rightPath,
    leftReadOnly,
    rightReadOnly,
    settings,
    editMode,
    showOnlyDiffs,
    canUndo,
    totalBlocks,
    activeBlockIndex,
    hasMergeSelection,
    onSelectFile,
    onSwapSides,
    onRefreshCompare,
    onToggleEditMode,
    onToggleShowOnlyDiffs,
    onCopyRight,
    onCopyLeft,
    onUndo,
    onFirst,
    onPrev,
    onNext,
    onLast,
    onQuickSettingChange,
    onExportReport,
    onOpenSettingsModal,
    onDone,
  } = props;

  const canCopyRight = editMode && hasMergeSelection && !rightReadOnly;
  const canCopyLeft = editMode && hasMergeSelection && !leftReadOnly;
  const leftPathRef = useRef<HTMLInputElement>(null);
  const rightPathRef = useRef<HTMLInputElement>(null);
  useScrollInputToEnd(leftPathRef, leftPath);
  useScrollInputToEnd(rightPathRef, rightPath);

  return (
    <div class="cmp-header-wrap">
      {/* Row 0: File path selectors + Swap Left<->Right */}
      <div class="cmp-filebar">
        <div class="cmp-file-box">
          <input
            ref={leftPathRef}
            type="text"
            class="cmp-path-input"
            readOnly
            value={leftPath}
            title={leftPath}
            aria-label="Left file path"
          />
          {leftReadOnly && <span class="cmp-ro-pill">RO</span>}
          <button
            type="button"
            class="cmp-btn cmp-btn-pick"
            data-testid="btn-pick-left"
            aria-label="Select new left XML file"
            title="Select new left XML file"
            onClick={() => onSelectFile('left')}
          >
            <FilePickIcon size={14} />
          </button>
        </div>

        <button
          type="button"
          class="cmp-btn cmp-btn-swap"
          data-testid="btn-swap-sides"
          aria-label="Swap Left and Right files"
          title="Swap Left and Right files"
          onClick={onSwapSides}
        >
          <SwapSidesIcon size={14} />
        </button>

        <div class="cmp-file-box">
          <input
            ref={rightPathRef}
            type="text"
            class="cmp-path-input"
            readOnly
            value={rightPath}
            title={rightPath}
            aria-label="Right file path"
          />
          {rightReadOnly && <span class="cmp-ro-pill">RO</span>}
          <button
            type="button"
            class="cmp-btn cmp-btn-pick"
            data-testid="btn-pick-right"
            aria-label="Select new right XML file"
            title="Select new right XML file"
            onClick={() => onSelectFile('right')}
          >
            <FilePickIcon size={14} />
          </button>
        </div>
      </div>

      {/* Row 1: Navigation + Always-visible inline compare settings */}
      <div class="cmp-toolbar-row" role="toolbar" aria-label="Compare navigation and settings">
        <div class="cmp-btn-row">
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-recompare"
            title="Re-run comparison"
            onClick={onRefreshCompare}
          >
            <RefreshCompareIcon size={14} /> Compare
          </button>
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-diff-next"
            disabled={totalBlocks === 0 || activeBlockIndex >= totalBlocks - 1}
            title="Next difference block (F7 / Alt+Down)"
            onClick={onNext}
          >
            <NavStepIcon kind="next" size={13} /> Next difference
          </button>
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-diff-prev"
            disabled={totalBlocks === 0 || activeBlockIndex <= 0}
            title="Previous difference block (Shift+F7 / Alt+Up)"
            onClick={onPrev}
          >
            <NavStepIcon kind="prev" size={13} /> Previous difference
          </button>
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-diff-first"
            disabled={totalBlocks === 0 || activeBlockIndex <= 0}
            title="First difference block"
            onClick={onFirst}
          >
            <NavStepIcon kind="first" size={13} /> First
          </button>
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-diff-last"
            disabled={totalBlocks === 0 || activeBlockIndex >= totalBlocks - 1}
            title="Last difference block"
            onClick={onLast}
          >
            <NavStepIcon kind="last" size={13} /> Last
          </button>
          <span
            class={`cmp-counter ${totalBlocks === 0 ? 'is-identical' : ''}`}
            data-testid="diff-counter"
          >
            {totalBlocks === 0 ? 'Identical ✓' : `Diff ${activeBlockIndex + 1} / ${totalBlocks}`}
          </span>
        </div>

        <div class="cmp-inline-settings" data-testid="inline-compare-settings">
          <label class="cmp-inline-check" title="Ignore namespace prefixes">
            <input
              type="checkbox"
              checked={settings.ignorePrefixes}
              onChange={(e) => onQuickSettingChange({ ignorePrefixes: e.currentTarget.checked })}
            />
            <span>Ignore prefixes</span>
          </label>
          <label class="cmp-inline-check" title="Ignore order of attributes">
            <input
              type="checkbox"
              checked={settings.ignoreAttributeOrder}
              onChange={(e) => onQuickSettingChange({ ignoreAttributeOrder: e.currentTarget.checked })}
            />
            <span>Ignore attr order</span>
          </label>
          <label class="cmp-inline-check" title="Ignore XML comments">
            <input
              type="checkbox"
              checked={settings.ignoreComments}
              onChange={(e) => onQuickSettingChange({ ignoreComments: e.currentTarget.checked })}
            />
            <span>Ignore comments</span>
          </label>
          <label class="cmp-inline-check" title="Ignore case">
            <input
              type="checkbox"
              checked={settings.ignoreCase}
              onChange={(e) => onQuickSettingChange({ ignoreCase: e.currentTarget.checked })}
            />
            <span>Ignore case</span>
          </label>
          <label class="cmp-inline-check" title="Ignore order of child nodes">
            <input
              type="checkbox"
              checked={settings.ignoreChildOrder}
              onChange={(e) => onQuickSettingChange({ ignoreChildOrder: e.currentTarget.checked })}
            />
            <span>Ignore child order</span>
          </label>
          <label class="cmp-inline-select" title="Whitespace comparison mode">
            <span>WS:</span>
            <select
              value={settings.whitespaceMode}
              onChange={(e) =>
                onQuickSettingChange({
                  whitespaceMode: e.currentTarget.value as CompareWhitespaceMode,
                })
              }
            >
              <option value="as-is">As is</option>
              <option value="normalize">Normalize</option>
              <option value="strip">Strip all</option>
            </select>
          </label>
        </div>

        <div class="cmp-toolbar-spacer" />

        <div class="cmp-toolbar-right">
          <span
            class="cmp-mode-lock"
            data-testid="compare-mode-badge"
            title="View mode is locked during compare. Open Settings to restart in another view."
          >
            {settings.viewMode === 'grid' ? 'Grid View' : 'Text View'}
          </span>
          {onExportReport ? (
            <>
              <button
                type="button"
                class="cmp-btn"
                data-testid="btn-export-html"
                title="Export standalone offline HTML semantic diff report"
                onClick={() => onExportReport('html')}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3.5 1.5H10L12.5 4V14.5H3.5V1.5Z" fill="var(--xve-icon-accent-fill, rgba(0,102,184,0.14))" stroke="var(--xve-icon-accent, #0066b8)" stroke-width="1" shape-rendering="crispEdges" />
                  <path d="M6.5 7.5L5 9L6.5 10.5M9.5 7.5L11 9L9.5 10.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square" />
                </svg>
                HTML
              </button>
              <button
                type="button"
                class="cmp-btn"
                data-testid="btn-export-csv"
                title="Export semantic diff summary to CSV"
                onClick={() => onExportReport('csv')}
              >
                <ExportCsvIcon size={14} /> CSV
              </button>
            </>
          ) : null}
          <button
            type="button"
            class="cmp-btn"
            data-testid="btn-settings"
            onClick={onOpenSettingsModal}
          >
            <SettingsGearIcon size={14} /> Settings…
          </button>
          <button
            type="button"
            class="cmp-btn cmp-btn-primary"
            data-testid="btn-done"
            onClick={onDone}
          >
            <DoneCheckIcon size={14} /> Done
          </button>
        </div>
      </div>

      {/* Row 2: Total Commander Edit mode toggle -> Copy -> / Copy <- / Undo */}
      <div class="cmp-toolbar-row cmp-edit-row" role="toolbar" aria-label="Edit and merge actions">
        <button
          type="button"
          class={`cmp-btn cmp-btn-edit-mode ${editMode ? 'is-active' : ''}`}
          data-testid="btn-edit-mode"
          aria-pressed={editMode}
          onClick={onToggleEditMode}
        >
          <EditCellIcon size={14} /> Edit mode
        </button>

        {editMode ? (
          <div class="cmp-btn-row" data-testid="edit-mode-actions">
            <button
              type="button"
              class="cmp-btn"
              data-testid="btn-copy-right"
              disabled={!canCopyRight}
              title={
                rightReadOnly
                  ? 'Right file is read-only'
                  : 'Copy selected block or lines from Left to Right (Alt+Right)'
              }
              onClick={onCopyRight}
            >
              <CopyDirectionIcon dir="right" size={14} /> Copy to Right
            </button>
            <button
              type="button"
              class="cmp-btn"
              data-testid="btn-copy-left"
              disabled={!canCopyLeft}
              title={
                leftReadOnly
                  ? 'Left file is read-only (e.g. Git HEAD)'
                  : 'Copy selected block or lines from Right to Left (Alt+Left)'
              }
              onClick={onCopyLeft}
            >
              <CopyDirectionIcon dir="left" size={14} /> Copy to Left
            </button>
            <button
              type="button"
              class="cmp-btn"
              data-testid="btn-undo-merge"
              disabled={!canUndo}
              title="Undo last copy/merge action"
              onClick={onUndo}
            >
              <UndoActionIcon size={14} /> Undo
            </button>
          </div>
        ) : (
          <div class="cmp-btn-row cmp-browse-row">
            <label class="cmp-inline-check">
              <input
                type="checkbox"
                data-testid="chk-only-diffs"
                checked={showOnlyDiffs}
                onChange={(e) => onToggleShowOnlyDiffs(e.currentTarget.checked)}
              />
              <span>Show only differences</span>
            </label>
            <span class="cmp-hint-text">Activate Edit mode to copy or merge differences</span>
          </div>
        )}
      </div>
    </div>
  );
}
