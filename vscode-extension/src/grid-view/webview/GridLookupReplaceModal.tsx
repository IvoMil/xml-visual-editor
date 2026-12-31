import { JSX } from 'preact';
import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { GridLookupMappingItem } from '../../shared-protocol/grid-protocol';
import { parseLookupTableText } from '../../shared-protocol/lookup-table-parser';

export { parseLookupTableText };

interface GridLookupReplaceModalProps {
  availableTags: string[];
  availableAttrs: string[];
  dryRunCount: number | null;
  dryRunError?: string;
  onDryRun: (
    mappings: GridLookupMappingItem[],
    caseSensitive: boolean,
    wholeCell: boolean,
    scopeTag: string,
    scopeAttr: string,
  ) => void;
  onApply: (
    mappings: GridLookupMappingItem[],
    caseSensitive: boolean,
    wholeCell: boolean,
    scopeTag: string,
    scopeAttr: string,
  ) => void;
  onClose: () => void;
}

export function GridLookupReplaceModal({
  availableTags,
  availableAttrs,
  dryRunCount,
  dryRunError,
  onDryRun,
  onApply,
  onClose,
}: GridLookupReplaceModalProps): JSX.Element {
  const [rawText, setRawText] = useState('AWRA\tAUS_AWRA_V2\nBrisbaneGrid\tQLD_BRIS_015');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeCell, setWholeCell] = useState(true);
  const [scopeChoice, setScopeChoice] = useState('');

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return (): void => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const parsed = useMemo(() => parseLookupTableText(rawText), [rawText]);
  const scopeTag = scopeChoice.startsWith('tag:') ? scopeChoice.slice(4) : '';
  const scopeAttr = scopeChoice.startsWith('attr:') ? scopeChoice.slice(5) : '';

  return (
    <div
      class="xve-sc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Lookup-Table Search and Replace"
      data-testid="lookup-replace-modal"
      onClick={onClose}
    >
      <div class="xve-sc-modal" style={{ width: '600px' }} onClick={(e) => e.stopPropagation()}>
        <header class="xve-sc-header">
          <h2 class="xve-sc-title">Lookup-Table Replace (Single-Pass)</h2>
          <button type="button" class="xve-sc-close" aria-label="Close" onClick={onClose}>
            {'\u00d7'}
          </button>
        </header>

        <div class="xve-sc-body" style={{ gap: '10px' }}>
          <div style={{ fontSize: '12px', opacity: 0.85 }}>
            Paste a 2-column Excel/TSV or CSV mapping (<code>oldKey &lt;TAB&gt; newValue</code>).
            Replacements run in one pass (A&rarr;B and B&rarr;C will not double-chain).
          </div>
          <textarea
            data-testid="lookup-table-input"
            value={rawText}
            rows={6}
            style={{
              width: '100%',
              fontFamily: 'var(--vscode-editor-font-family, Consolas, monospace)',
              fontSize: '12px',
              padding: '6px',
              background: 'var(--vscode-input-background, #1e1e1e)',
              color: 'var(--vscode-input-foreground, #e4e4e4)',
              border: '1px solid var(--vscode-input-border, #555)',
              borderRadius: '3px',
            }}
            onInput={(e) => setRawText(e.currentTarget.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={wholeCell} onChange={(e) => setWholeCell(e.currentTarget.checked)} />
              <span>Whole cell</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.currentTarget.checked)}
              />
              <span>Case sensitive</span>
            </label>
            <select
              class="g-rp-scope"
              aria-label="Lookup scope"
              value={scopeChoice}
              onChange={(e) => setScopeChoice(e.currentTarget.value)}
            >
              <option value="">Scope: All Cells</option>
              {availableAttrs.map((a) => (
                <option key={`a-${a}`} value={`attr:${a}`}>
                  Attribute: @{a}
                </option>
              ))}
              {availableTags.map((t) => (
                <option key={`t-${t}`} value={`tag:${t}`}>
                  Element: &lt;{t}&gt;
                </option>
              ))}
            </select>
            <span style={{ marginLeft: 'auto', fontSize: '11.5px', opacity: 0.8 }}>
              {parsed.mappings.length} pair(s)
            </span>
          </div>

          {parsed.duplicateKeys.length > 0 ? (
            <div style={{ color: 'var(--vscode-editorWarning-foreground, #cca700)', fontSize: '11.5px' }}>
              Duplicate key(s) detected (last value wins): {parsed.duplicateKeys.slice(0, 5).join(', ')}
            </div>
          ) : null}

          {dryRunError ? (
            <div style={{ color: 'var(--vscode-errorForeground, #f44747)', fontSize: '12px' }}>
              {dryRunError}
            </div>
          ) : dryRunCount !== null ? (
            <div data-testid="lookup-dry-run-result" style={{ fontWeight: 600, fontSize: '12px' }}>
              Dry-run preview: {dryRunCount} cell(s) will be updated.
            </div>
          ) : null}
        </div>

        <footer class="xve-sc-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" class="g-tb-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-testid="lookup-dry-run-btn"
            disabled={parsed.mappings.length === 0}
            onClick={() => onDryRun(parsed.mappings, caseSensitive, wholeCell, scopeTag, scopeAttr)}
          >
            Preview Count
          </button>
          <button
            type="button"
            class="g-tb-btn g-rp-primary"
            data-testid="lookup-apply-btn"
            disabled={parsed.mappings.length === 0}
            onClick={() => {
              onApply(parsed.mappings, caseSensitive, wholeCell, scopeTag, scopeAttr);
              onClose();
            }}
          >
            Apply Lookup Replace
          </button>
        </footer>
      </div>
    </div>
  );
}
