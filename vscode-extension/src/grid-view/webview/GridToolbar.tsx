import { JSX, RefObject } from 'preact';

export interface GridToolbarProps {
  readOnly?: boolean;
  searchQuery: string;
  matchCount: number;
  activeMatchIndex: number;
  searchInputRef: RefObject<HTMLInputElement | null>;
  canInsertSibling: boolean;
  canAddChild: boolean;
  hasSelection: boolean;
  hasCustomWidths: boolean;
  errorCount: number;
  warningCount: number;
  onSearchChange: (q: string) => void;
  onSearchStep: (delta: 1 | -1) => void;
  onInsertBefore: () => void;
  onInsertAfter: () => void;
  onAddChild: () => void;
  onDeleteSelection: () => void;
  onCopyXml: () => void;
  onCopyValues: () => void;
  onPaste: () => void;
  onExpandFully: () => void;
  onCollapseUnselected: () => void;
  onOptimalWidths: () => void;
  onValidate: () => void;
  onGenerateSampleXml?: () => void;
}

/**
 * Compact VS Code-native Grid View toolbar covering Altova XMLSpy Grid View actions:
 * Find/Filter, Insert Before/After, Add Child, Delete, Copy XML, Copy Values (CSV),
 * Paste, Optimal Column Widths, and Validate.
 */
export function GridToolbar(props: GridToolbarProps): JSX.Element {
  const {
    readOnly = false,
    searchQuery,
    matchCount,
    activeMatchIndex,
    searchInputRef,
    canInsertSibling,
    canAddChild,
    hasSelection,
    hasCustomWidths,
    errorCount,
    warningCount,
    onSearchChange,
    onSearchStep,
    onInsertBefore,
    onInsertAfter,
    onAddChild,
    onDeleteSelection,
    onCopyXml,
    onCopyValues,
    onPaste,
    onExpandFully,
    onCollapseUnselected,
    onOptimalWidths,
    onValidate,
    onGenerateSampleXml,
  } = props;

  const diagTotal = errorCount + warningCount;
  const diagClass =
    errorCount > 0 ? 'g-tb-btn g-tb-err' : warningCount > 0 ? 'g-tb-btn g-tb-warn' : 'g-tb-btn g-tb-ok';

  return (
    <div class="g-toolbar" role="toolbar" aria-label="Grid View Actions" onClick={(e) => e.stopPropagation()}>
      <div class="g-tb-search">
        <input
          ref={searchInputRef}
          type="text"
          class="g-tb-search-input"
          placeholder="Find in grid (Ctrl+F)..."
          aria-label="Find in grid"
          value={searchQuery}
          onInput={(e) => onSearchChange(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              onSearchStep(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onSearchChange('');
              e.currentTarget.blur();
            }
          }}
        />
        {searchQuery ? (
          <span class="g-tb-match-count" title="Matches">
            {matchCount > 0 ? `${activeMatchIndex + 1}/${matchCount}` : '0'}
          </span>
        ) : null}
        {searchQuery ? (
          <button
            type="button"
            class="g-tb-clear"
            title="Clear search"
            onClick={() => onSearchChange('')}
          >
            {'\u00d7'}
          </button>
        ) : null}
      </div>

      {readOnly ? (
        <>
          <span class="g-tb-sep" />
          <span class="g-tb-readonly-badge" title="Read-only XSD inspection mode">
            Read-Only (XSD)
          </span>
          {onGenerateSampleXml ? (
            <button
              type="button"
              class="g-tb-btn"
              data-tb-action="generate-sample-xml"
              title="Generate Sample XML File from Schema"
              onClick={onGenerateSampleXml}
            >
              {'<>'} Sample XML
            </button>
          ) : null}
        </>
      ) : (
        <>
          <span class="g-tb-sep" />

          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="insert-row-before"
            disabled={!canInsertSibling}
            title="Insert Before (Ctrl+Shift+Enter)"
            onClick={onInsertBefore}
          >
            +{'\u2191'} Before
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="append-row-after"
            disabled={!canInsertSibling}
            title="Insert After (Ctrl+Enter)"
            onClick={onInsertAfter}
          >
            +{'\u2193'} After
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="add-child"
            disabled={!canAddChild}
            title="Add Child (Ctrl+Alt+Enter)"
            onClick={onAddChild}
          >
            + Child
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="delete"
            disabled={!hasSelection}
            title="Delete Selection (Del)"
            onClick={onDeleteSelection}
          >
            {'\u2715'} Del
          </button>
        </>
      )}

      <span class="g-tb-sep" />

      <button
        type="button"
        class="g-tb-btn"
        data-tb-action="copy-xml"
        disabled={!hasSelection}
        title="Copy XML (Ctrl+C)"
        onClick={onCopyXml}
      >
        {'<>'} Copy
      </button>
      <button
        type="button"
        class="g-tb-btn"
        data-tb-action="copy-values"
        disabled={!hasSelection}
        title="Copy Values Only as CSV (Ctrl+Shift+C)"
        onClick={onCopyValues}
      >
        CSV
      </button>
      {readOnly ? null : (
        <button
          type="button"
          class="g-tb-btn"
          data-tb-action="paste"
          title="Paste XML or CSV/Excel (Ctrl+V)"
          onClick={onPaste}
        >
          Paste
        </button>
      )}

      <span class="g-tb-sep" />

      <button
        type="button"
        class="g-tb-btn"
        data-tb-action="expand-fully"
        title="Expand selected element (or document) fully"
        onClick={onExpandFully}
      >
        {'\u229e'} Expand Fully
      </button>
      <button
        type="button"
        class="g-tb-btn"
        data-tb-action="collapse-unselected"
        title="Collapse all unselected elements"
        onClick={onCollapseUnselected}
      >
        {'\u229f'} Collapse Unselected
      </button>

      <span class="g-tb-sep" />

      <button
        type="button"
        class={`g-tb-btn${hasCustomWidths ? ' g-tb-active' : ''}`}
        data-tb-action="optimal-widths"
        title="Reset all columns to automatic optimal widths"
        onClick={onOptimalWidths}
      >
        {'\u2194'} Optimal Widths
      </button>

      <button
        type="button"
        class={diagClass}
        data-tb-action="validate"
        title={
          diagTotal > 0
            ? `${errorCount} error(s), ${warningCount} warning(s) — click to re-validate`
            : 'Validate XML against Schema'
        }
        onClick={onValidate}
      >
        {diagTotal > 0 ? `\u26a0 ${diagTotal}` : '\u2713 Valid'}
      </button>
    </div>
  );
}
