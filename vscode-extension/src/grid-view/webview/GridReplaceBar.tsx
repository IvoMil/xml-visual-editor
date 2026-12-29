import { JSX, RefObject } from 'preact';

export type GridReplaceScope = 'all' | 'column' | 'visible';

export interface GridReplaceBarProps {
  findText: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeCell: boolean;
  scope: GridReplaceScope;
  hasSelectedColumn: boolean;
  replaceInputRef: RefObject<HTMLInputElement | null>;
  onReplaceTextChange: (val: string) => void;
  onToggleCaseSensitive: () => void;
  onToggleWholeCell: () => void;
  onScopeChange: (scope: GridReplaceScope) => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export function GridReplaceBar(props: GridReplaceBarProps): JSX.Element {
  const {
    findText,
    replaceText,
    caseSensitive,
    wholeCell,
    scope,
    hasSelectedColumn,
    replaceInputRef,
    onReplaceTextChange,
    onToggleCaseSensitive,
    onToggleWholeCell,
    onScopeChange,
    onReplaceOne,
    onReplaceAll,
    onClose,
  } = props;

  const disabled = !findText;

  return (
    <div
      class="g-replace-bar"
      role="region"
      aria-label="Grid Find and Replace"
      onClick={(ev): void => ev.stopPropagation()}
    >
      <span class="g-rp-label">Replace:</span>
      <input
        ref={replaceInputRef}
        type="text"
        class="g-rp-input"
        placeholder="Replace with..."
        aria-label="Replace with"
        value={replaceText}
        onInput={(ev): void => onReplaceTextChange(ev.currentTarget.value)}
        onKeyDown={(ev): void => {
          ev.stopPropagation();
          if (ev.key === 'Enter') {
            ev.preventDefault();
            if (ev.ctrlKey || ev.metaKey) onReplaceAll();
            else onReplaceOne();
          } else if (ev.key === 'Escape') {
            ev.preventDefault();
            onClose();
          }
        }}
      />
      <button
        type="button"
        class={`g-tb-btn${caseSensitive ? ' g-tb-active' : ''}`}
        data-rp-action="case-sensitive"
        aria-pressed={caseSensitive ? 'true' : 'false'}
        title="Match Case"
        onClick={onToggleCaseSensitive}
      >
        Aa
      </button>
      <button
        type="button"
        class={`g-tb-btn${wholeCell ? ' g-tb-active' : ''}`}
        data-rp-action="whole-cell"
        aria-pressed={wholeCell ? 'true' : 'false'}
        title="Match Entire Cell Value"
        onClick={onToggleWholeCell}
      >
        =
      </button>
      <select
        class="g-rp-scope"
        aria-label="Replace scope"
        value={scope}
        onChange={(ev): void => onScopeChange(ev.currentTarget.value as GridReplaceScope)}
      >
        <option value="all">All Cells</option>
        <option value="visible">Visible Filtered Rows</option>
        <option value="column" disabled={!hasSelectedColumn}>
          Selected Column
        </option>
      </select>
      <button
        type="button"
        class="g-tb-btn"
        data-rp-action="replace-one"
        disabled={disabled}
        title="Replace active match (Enter)"
        onClick={onReplaceOne}
      >
        Replace
      </button>
      <button
        type="button"
        class="g-tb-btn g-rp-primary"
        data-rp-action="replace-all"
        disabled={disabled}
        title="Replace all matches in scope (Ctrl+Enter)"
        onClick={onReplaceAll}
      >
        Replace All
      </button>
      <button type="button" class="g-tb-clear" title="Close Replace (Esc)" onClick={onClose}>
        {'\u00d7'}
      </button>
    </div>
  );
}
