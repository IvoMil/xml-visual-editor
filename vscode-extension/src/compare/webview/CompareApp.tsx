import type { JSX } from 'preact';
import { useEffect, useState, useCallback, useMemo } from 'preact/hooks';
import type {
  CompareSessionState,
  CompareToHostMessage,
  HostToCompareMessage,
  XmlCompareSettings,
} from '../../shared-protocol/compare-protocol';
import { DEFAULT_XML_COMPARE_SETTINGS } from '../../shared-protocol/compare-protocol';
import {
  alignTextLines,
  applyTextSelectionMerge,
  buildGridDiffBlocks,
} from '../compare-blocks';
import { CompareGridPane } from './CompareGridPane';
import { CompareSettingsModal } from './CompareSettingsModal';
import { CompareTextPane } from './CompareTextPane';
import { CompareToolbar } from './CompareToolbar';

export interface CompareTransport {
  postMessage(msg: CompareToHostMessage): void;
  onMessage(handler: (msg: HostToCompareMessage) => void): () => void;
}

const INITIAL_STATE: CompareSessionState = {
  leftLabel: 'Left XML',
  rightLabel: 'Right XML',
  leftPath: 'Left XML',
  rightPath: 'Right XML',
  leftReadOnly: false,
  rightReadOnly: false,
  canUndo: false,
  settings: DEFAULT_XML_COMPARE_SETTINGS,
  showSettingsModal: false,
  isInitialSetup: false,
  loading: true,
  gridRows: [],
  diffs: [],
  leftText: '',
  rightText: '',
  activeDiffIndex: -1,
};

export function CompareApp({ transport }: { transport: CompareTransport }): JSX.Element {
  const [state, setState] = useState<CompareSessionState>(INITIAL_STATE);
  const [activeBlock, setActiveBlock] = useState<number>(-1);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [editMode, setEditMode] = useState<boolean>(false);
  const [showOnlyDiffs, setShowOnlyDiffs] = useState<boolean>(false);
  const [manualTextRange, setManualTextRange] = useState<{ startRow: number; endRow: number } | null>(
    null,
  );
  const [manualGridDiffs, setManualGridDiffs] = useState<number[] | null>(null);

  const isGridMode = state.settings.viewMode === 'grid';

  const textAlignment = useMemo(
    () =>
      alignTextLines(
        state.leftText,
        state.rightText,
        state.settings.ignoreCase,
        state.settings.whitespaceMode !== 'as-is',
      ),
    [state.leftText, state.rightText, state.settings.ignoreCase, state.settings.whitespaceMode],
  );

  const gridBlocks = useMemo(() => buildGridDiffBlocks(state.diffs), [state.diffs]);

  const totalBlocks = isGridMode ? gridBlocks.length : textAlignment.blocks.length;

  useEffect(() => {
    const off = transport.onMessage((msg) => {
      if (msg.type === 'setState') {
        setState(msg.state);
        setSettingsOpen(msg.state.showSettingsModal);
        setManualTextRange(null);
        setManualGridDiffs(null);
        const nextTotal =
          msg.state.settings.viewMode === 'grid'
            ? buildGridDiffBlocks(msg.state.diffs).length
            : alignTextLines(
                msg.state.leftText,
                msg.state.rightText,
                msg.state.settings.ignoreCase,
                msg.state.settings.whitespaceMode !== 'as-is',
              ).blocks.length;
        setActiveBlock((prev) => {
          if (nextTotal === 0) return -1;
          if (prev >= 0 && prev < nextTotal) return prev;
          return 0;
        });
      } else if (msg.type === 'openSettings') {
        setSettingsOpen(true);
      } else if (msg.type === 'setError') {
        setState((prev) => ({ ...prev, loading: false, error: msg.error }));
      }
    });
    transport.postMessage({ type: 'ready' });
    return off;
  }, [transport]);

  const goFirst = useCallback(() => {
    setManualTextRange(null);
    setManualGridDiffs(null);
    if (totalBlocks > 0) setActiveBlock(0);
  }, [totalBlocks]);

  const goLast = useCallback(() => {
    setManualTextRange(null);
    setManualGridDiffs(null);
    if (totalBlocks > 0) setActiveBlock(totalBlocks - 1);
  }, [totalBlocks]);

  const goPrev = useCallback(() => {
    setManualTextRange(null);
    setManualGridDiffs(null);
    if (totalBlocks > 0) setActiveBlock((i) => Math.max(0, i - 1));
  }, [totalBlocks]);

  const goNext = useCallback(() => {
    setManualTextRange(null);
    setManualGridDiffs(null);
    if (totalBlocks > 0) setActiveBlock((i) => Math.min(totalBlocks - 1, i + 1));
  }, [totalBlocks]);

  const hasMergeSelection = isGridMode
    ? (manualGridDiffs !== null && manualGridDiffs.length > 0) ||
      (activeBlock >= 0 && activeBlock < gridBlocks.length)
    : manualTextRange !== null || (activeBlock >= 0 && activeBlock < textAlignment.blocks.length);

  const handleMerge = useCallback(
    (direction: 'leftToRight' | 'rightToLeft') => {
      if (!editMode) return;
      if (direction === 'leftToRight' && state.rightReadOnly) return;
      if (direction === 'rightToLeft' && state.leftReadOnly) return;

      if (isGridMode) {
        const diffIndices =
          manualGridDiffs && manualGridDiffs.length > 0
            ? manualGridDiffs
            : activeBlock >= 0 && activeBlock < gridBlocks.length
              ? gridBlocks[activeBlock].diffIndices
              : [];
        if (diffIndices.length === 0) return;
        transport.postMessage({ type: 'mergeDiffBatch', diffIndices, direction });
      } else {
        const range =
          manualTextRange ??
          (activeBlock >= 0 && activeBlock < textAlignment.blocks.length
            ? {
                startRow: textAlignment.blocks[activeBlock].startRow,
                endRow: textAlignment.blocks[activeBlock].endRow,
              }
            : null);
        if (!range) return;
        const newContent = applyTextSelectionMerge(
          state.leftText,
          state.rightText,
          textAlignment.rows,
          range.startRow,
          range.endRow,
          direction,
        );
        transport.postMessage({
          type: 'applyTextContent',
          targetSide: direction === 'leftToRight' ? 'right' : 'left',
          content: newContent,
        });
      }
    },
    [
      editMode,
      state.leftReadOnly,
      state.rightReadOnly,
      state.leftText,
      state.rightText,
      isGridMode,
      manualGridDiffs,
      manualTextRange,
      activeBlock,
      gridBlocks,
      textAlignment,
      transport,
    ],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (settingsOpen) {
        if (e.key === 'Escape') {
          if (state.isInitialSetup) transport.postMessage({ type: 'cancelInitialSettings' });
          else setSettingsOpen(false);
        }
        return;
      }
      if (e.key === 'F7' && !e.shiftKey) {
        e.preventDefault();
        goNext();
      } else if (e.key === 'F7' && e.shiftKey) {
        e.preventDefault();
        goPrev();
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.altKey && e.key === 'ArrowRight' && editMode && !state.rightReadOnly) {
        e.preventDefault();
        handleMerge('leftToRight');
      } else if (e.altKey && e.key === 'ArrowLeft' && editMode && !state.leftReadOnly) {
        e.preventDefault();
        handleMerge('rightToLeft');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return (): void => window.removeEventListener('keydown', onKeyDown);
  }, [
    settingsOpen,
    state.isInitialSetup,
    state.leftReadOnly,
    state.rightReadOnly,
    editMode,
    goNext,
    goPrev,
    handleMerge,
    transport,
  ]);

  const handleApplySettings = (next: XmlCompareSettings, restartCompare: boolean): void => {
    setSettingsOpen(false);
    transport.postMessage({ type: 'applySettings', settings: next, restartCompare });
  };

  const handleQuickSettingChange = (patch: Partial<XmlCompareSettings>): void => {
    const next = { ...state.settings, ...patch };
    transport.postMessage({ type: 'applySettings', settings: next, restartCompare: false });
  };

  const handleCancelSettings = (): void => {
    if (state.isInitialSetup) transport.postMessage({ type: 'cancelInitialSettings' });
    else setSettingsOpen(false);
  };

  const activeGridBlock = isGridMode && activeBlock >= 0 ? gridBlocks[activeBlock] : undefined;
  const activeTextBlock = !isGridMode && activeBlock >= 0 ? textAlignment.blocks[activeBlock] : undefined;

  return (
    <div class="cmp-root">
      <CompareToolbar
        leftPath={state.leftPath}
        rightPath={state.rightPath}
        leftReadOnly={state.leftReadOnly}
        rightReadOnly={state.rightReadOnly}
        settings={state.settings}
        editMode={editMode}
        showOnlyDiffs={showOnlyDiffs}
        canUndo={state.canUndo}
        totalBlocks={totalBlocks}
        activeBlockIndex={activeBlock}
        hasMergeSelection={hasMergeSelection}
        onSelectFile={(side) => transport.postMessage({ type: 'selectFile', side })}
        onSwapSides={() => transport.postMessage({ type: 'swapSides' })}
        onRefreshCompare={() => transport.postMessage({ type: 'refreshCompare' })}
        onToggleEditMode={() => setEditMode((m) => !m)}
        onToggleShowOnlyDiffs={setShowOnlyDiffs}
        onCopyRight={() => handleMerge('leftToRight')}
        onCopyLeft={() => handleMerge('rightToLeft')}
        onUndo={() => transport.postMessage({ type: 'undoMerge' })}
        onFirst={goFirst}
        onPrev={goPrev}
        onNext={goNext}
        onLast={goLast}
        onQuickSettingChange={handleQuickSettingChange}
        onExportReport={(format) => transport.postMessage({ type: 'exportReport', format })}
        onOpenSettingsModal={() => setSettingsOpen(true)}
        onDone={() => transport.postMessage({ type: 'done' })}
      />

      <div class="cmp-body">
        {state.error ? (
          <div class="cmp-error-banner">{state.error}</div>
        ) : state.loading ? (
          <div class="cmp-empty">Comparing XML documents…</div>
        ) : isGridMode ? (
          <CompareGridPane
            leftTree={state.leftGridTree}
            rightTree={state.rightGridTree}
            diffs={state.diffs}
            blocks={gridBlocks}
            activeBlockIndex={activeBlock}
            manualDiffIndices={manualGridDiffs}
            onSelectBlock={setActiveBlock}
            onManualSelectDiffs={setManualGridDiffs}
          />
        ) : (
          <CompareTextPane
            rows={textAlignment.rows}
            blocks={textAlignment.blocks}
            activeBlockIndex={activeBlock}
            manualRange={manualTextRange}
            detailedDiff={state.settings.detailedDiff}
            showOnlyDiffs={showOnlyDiffs}
            onSelectBlock={setActiveBlock}
            onManualSelectRange={setManualTextRange}
          />
        )}
      </div>

      <div class="cmp-footer" data-testid="compare-status-footer">
        <span class="cmp-footer-count">
          {totalBlocks === 0
            ? '0 differences found'
            : `${totalBlocks} difference block${totalBlocks === 1 ? '' : 's'} found`}
        </span>

        {!isGridMode && manualTextRange ? (
          <>
            <span class="cmp-kind-pill cmp-kind-selected">SELECTED</span>
            <span class="cmp-xpath" data-testid="active-diff-path">
              Manual selection: {manualTextRange.endRow - manualTextRange.startRow + 1} line(s)
              (rows {manualTextRange.startRow + 1}–{manualTextRange.endRow + 1})
            </span>
          </>
        ) : isGridMode && manualGridDiffs && manualGridDiffs.length > 0 ? (
          <>
            <span class="cmp-kind-pill cmp-kind-selected">SELECTED</span>
            <span class="cmp-xpath" data-testid="active-diff-path">
              Manual selection: {manualGridDiffs.length} difference(s)
            </span>
          </>
        ) : activeGridBlock ? (
          <>
            <span class={`cmp-kind-pill cmp-kind-${activeGridBlock.kind}`}>
              {activeGridBlock.kind}
            </span>
            <span class="cmp-xpath" data-testid="active-diff-path">
              {activeGridBlock.path} ({activeGridBlock.diffIndices.length} change
              {activeGridBlock.diffIndices.length === 1 ? '' : 's'})
            </span>
          </>
        ) : activeTextBlock ? (
          <>
            <span class={`cmp-kind-pill cmp-kind-${activeTextBlock.kind}`}>
              {activeTextBlock.kind}
            </span>
            <span class="cmp-xpath" data-testid="active-diff-path">
              Lines L:{activeTextBlock.leftLineStart ?? '—'}–{activeTextBlock.leftLineEnd ?? '—'} ↔
              R:{activeTextBlock.rightLineStart ?? '—'}–{activeTextBlock.rightLineEnd ?? '—'} (
              {activeTextBlock.endRow - activeTextBlock.startRow + 1} row
              {activeTextBlock.endRow === activeTextBlock.startRow ? '' : 's'})
            </span>
          </>
        ) : null}
      </div>

      {settingsOpen && (
        <CompareSettingsModal
          settings={state.settings}
          isInitialSetup={state.isInitialSetup}
          activeViewMode={state.settings.viewMode}
          onApply={handleApplySettings}
          onCancel={handleCancelSettings}
        />
      )}
    </div>
  );
}
