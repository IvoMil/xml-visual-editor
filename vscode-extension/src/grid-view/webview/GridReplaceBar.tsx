import { JSX, RefObject } from 'preact';
import { LookupTableIcon } from '../../shared-ui/action-icons';
import { validateRegexSyntax } from '../model/grid-cell-parsers';

export { validateRegexSyntax };

export type GridReplaceScope = 'all' | 'column' | 'visible' | 'tagAttr';

export interface GridReplaceBarProps {
  findText: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeCell: boolean;
  useRegex: boolean;
  scope: GridReplaceScope;
  tagAttrTarget: string;
  availableTags: string[];
  availableAttrs: string[];
  hasSelectedColumn: boolean;
  replaceInputRef: RefObject<HTMLInputElement | null>;
  onReplaceTextChange: (val: string) => void;
  onToggleCaseSensitive: () => void;
  onToggleWholeCell: () => void;
  onToggleRegex: () => void;
  onScopeChange: (scope: GridReplaceScope) => void;
  onTagAttrTargetChange: (val: string) => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onOpenLookupModal: () => void;
  onClose: () => void;
}

export function GridReplaceBar(props: GridReplaceBarProps): JSX.Element {
  const {
    findText,
    replaceText,
    caseSensitive,
    wholeCell,
    useRegex,
    scope,
    tagAttrTarget,
    availableTags,
    availableAttrs,
    hasSelectedColumn,
    replaceInputRef,
    onReplaceTextChange,
    onToggleCaseSensitive,
    onToggleWholeCell,
    onToggleRegex,
    onScopeChange,
    onTagAttrTargetChange,
    onReplaceOne,
    onReplaceAll,
    onOpenLookupModal,
    onClose,
  } = props;

  const regexErr = useRegex ? validateRegexSyntax(findText) : null;
  const disabled = !findText || Boolean(regexErr);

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
        placeholder={useRegex ? 'Replace ($1, $2...)' : 'Replace with...'}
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
        class={`g-tb-btn${useRegex ? ' g-tb-active' : ''}`}
        data-rp-action="use-regex"
        aria-pressed={useRegex ? 'true' : 'false'}
        title="Use Regular Expression (ECMAScript; supports $1, $2 capture groups)"
        onClick={onToggleRegex}
      >
        .*
      </button>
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
        <option value="tagAttr">Specific Tag / @Attr…</option>
      </select>
      {scope === 'tagAttr' ? (
        <select
          class="g-rp-scope"
          data-testid="rp-tag-attr-select"
          aria-label="Target element or attribute"
          value={tagAttrTarget}
          onChange={(ev): void => onTagAttrTargetChange(ev.currentTarget.value)}
        >
          <option value="">(Any tag/attr)</option>
          {availableAttrs.map((a) => (
            <option key={`a-${a}`} value={`attr:${a}`}>
              @{a}
            </option>
          ))}
          {availableTags.map((t) => (
            <option key={`t-${t}`} value={`tag:${t}`}>
              &lt;{t}&gt;
            </option>
          ))}
        </select>
      ) : null}
      {regexErr ? (
        <span
          data-testid="rp-regex-error"
          style={{ color: 'var(--vscode-errorForeground, #f44747)', fontSize: '11px' }}
          title={regexErr}
        >
          Invalid regex
        </span>
      ) : null}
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
      <button
        type="button"
        class="g-tb-btn"
        data-rp-action="open-lookup"
        title="Paste 2-column Lookup Table (Excel TSV/CSV) for single-pass replacement"
        onClick={onOpenLookupModal}
      >
        <LookupTableIcon size={14} /> Lookup Table…
      </button>
      <button type="button" class="g-tb-clear" title="Close Replace (Esc)" onClick={onClose}>
        {'\u00d7'}
      </button>
    </div>
  );
}
