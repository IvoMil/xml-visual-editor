import type { JSX } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import type {
  CompareViewMode,
  CompareWhitespaceMode,
  XmlCompareSettings,
} from '../../shared-protocol/compare-protocol';

interface CompareSettingsModalProps {
  settings: XmlCompareSettings;
  isInitialSetup: boolean;
  activeViewMode: CompareViewMode;
  onApply: (next: XmlCompareSettings, restartCompare: boolean) => void;
  onCancel: () => void;
}

export function CompareSettingsModal({
  settings,
  isInitialSetup,
  activeViewMode,
  onApply,
  onCancel,
}: CompareSettingsModalProps): JSX.Element {
  const [draft, setDraft] = useState<XmlCompareSettings>({ ...settings });
  const [confirmViewSwitch, setConfirmViewSwitch] = useState(false);

  useEffect(() => {
    setDraft({ ...settings });
    setConfirmViewSwitch(false);
  }, [settings]);

  const setField = <K extends keyof XmlCompareSettings>(
    key: K,
    value: XmlCompareSettings[K],
  ): void => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setConfirmViewSwitch(false);
  };

  const setAllIgnored = (val: boolean): void => {
    setDraft((prev) => ({
      ...prev,
      ignoreAttributes: val,
      ignoreCData: val,
      ignoreComments: val,
      ignorePI: val,
      ignoreDoctype: val,
      ignoreXmlDeclaration: val,
    }));
  };

  const viewModeChanged = !isInitialSetup && draft.viewMode !== activeViewMode;

  const handleOk = (): void => {
    if (viewModeChanged && !confirmViewSwitch) {
      setConfirmViewSwitch(true);
      return;
    }
    onApply(draft, isInitialSetup || viewModeChanged);
  };

  return (
    <div class="cmp-modal-backdrop" role="dialog" aria-modal="true" aria-label="Compare Settings">
      <div class="cmp-modal">
        <div class="cmp-modal-header">
          <span>Compare Settings</span>
          <button type="button" class="cmp-icon-close" onClick={onCancel} title="Close">
            ×
          </button>
        </div>

        <div class="cmp-modal-body">
          <fieldset class="cmp-group">
            <legend>View results</legend>
            <div class="cmp-view-results-row">
              <div class="cmp-stack">
                <label class="cmp-check">
                  <input
                    type="radio"
                    name="viewMode"
                    checked={draft.viewMode === 'grid'}
                    onChange={() => setField('viewMode', 'grid')}
                  />
                  <span>Grid view</span>
                </label>
                <label class="cmp-check">
                  <input
                    type="radio"
                    name="viewMode"
                    checked={draft.viewMode === 'text'}
                    onChange={() => setField('viewMode', 'text')}
                  />
                  <span>Text view</span>
                </label>
                <label class={`cmp-check cmp-indent ${draft.viewMode !== 'text' ? 'is-disabled' : ''}`}>
                  <input
                    type="checkbox"
                    disabled={draft.viewMode !== 'text'}
                    checked={draft.textualOnly}
                    onChange={(e) => setField('textualOnly', e.currentTarget.checked)}
                  />
                  <span>Textual comparison only</span>
                </label>
              </div>
              <div class="cmp-stack">
                <label class="cmp-check">
                  <input
                    type="checkbox"
                    checked={draft.detailedDiff}
                    onChange={(e) => setField('detailedDiff', e.currentTarget.checked)}
                  />
                  <span>Detailed differencing</span>
                </label>
              </div>
            </div>
          </fieldset>

          <fieldset class="cmp-group">
            <legend>Compare Options</legend>
            <div class="cmp-options-grid">
              <div class="cmp-col">
                <fieldset class="cmp-subgroup">
                  <legend>Whitespaces</legend>
                  {(
                    [
                      ['as-is', 'Compare as is'],
                      ['normalize', 'Normalize'],
                      ['strip', 'Strip all'],
                    ] as Array<[CompareWhitespaceMode, string]>
                  ).map(([val, label]) => (
                    <label class="cmp-check" key={val}>
                      <input
                        type="radio"
                        name="whitespaceMode"
                        checked={draft.whitespaceMode === val}
                        onChange={() => setField('whitespaceMode', val)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Namespace/Prefix</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreNamespace}
                      onChange={(e) => setField('ignoreNamespace', e.currentTarget.checked)}
                    />
                    <span>Ignore namespace</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignorePrefixes}
                      onChange={(e) => setField('ignorePrefixes', e.currentTarget.checked)}
                    />
                    <span>Ignore prefixes</span>
                  </label>
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Order</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreChildOrder}
                      onChange={(e) => setField('ignoreChildOrder', e.currentTarget.checked)}
                    />
                    <span>Ignore order of child nodes</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreAttributeOrder}
                      onChange={(e) => setField('ignoreAttributeOrder', e.currentTarget.checked)}
                    />
                    <span>Ignore order of attributes</span>
                  </label>
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Entities</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.resolveEntities}
                      onChange={(e) => setField('resolveEntities', e.currentTarget.checked)}
                    />
                    <span>Resolve entities</span>
                  </label>
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Text</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreText}
                      onChange={(e) => setField('ignoreText', e.currentTarget.checked)}
                    />
                    <span>Ignore text</span>
                  </label>
                </fieldset>
              </div>

              <div class="cmp-col">
                <fieldset class="cmp-subgroup">
                  <legend>Case sensitivity</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreCase}
                      onChange={(e) => setField('ignoreCase', e.currentTarget.checked)}
                    />
                    <span>Ignore case</span>
                  </label>
                  <label class={`cmp-check ${!draft.ignoreCase ? 'is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      disabled={!draft.ignoreCase}
                      checked={draft.preserveNodeNameCase}
                      onChange={(e) => setField('preserveNodeNameCase', e.currentTarget.checked)}
                    />
                    <span>Do not ignore case in node names</span>
                  </label>
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Ignore node types</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreAttributes}
                      onChange={(e) => setField('ignoreAttributes', e.currentTarget.checked)}
                    />
                    <span>Attributes</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreCData}
                      onChange={(e) => setField('ignoreCData', e.currentTarget.checked)}
                    />
                    <span>CData</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreComments}
                      onChange={(e) => setField('ignoreComments', e.currentTarget.checked)}
                    />
                    <span>Comments</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignorePI}
                      onChange={(e) => setField('ignorePI', e.currentTarget.checked)}
                    />
                    <span>Processing instruction</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreDoctype}
                      onChange={(e) => setField('ignoreDoctype', e.currentTarget.checked)}
                    />
                    <span>DOCTYPE</span>
                  </label>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreXmlDeclaration}
                      onChange={(e) => setField('ignoreXmlDeclaration', e.currentTarget.checked)}
                    />
                    <span>XML declaration</span>
                  </label>
                  <div class="cmp-mini-actions">
                    <button type="button" class="cmp-btn-secondary" onClick={() => setAllIgnored(true)}>
                      Set all
                    </button>
                    <button type="button" class="cmp-btn-secondary" onClick={() => setAllIgnored(false)}>
                      Clear all
                    </button>
                  </div>
                </fieldset>

                <fieldset class="cmp-subgroup">
                  <legend>Depth</legend>
                  <label class="cmp-check">
                    <input
                      type="checkbox"
                      checked={draft.ignoreDepth}
                      onChange={(e) => setField('ignoreDepth', e.currentTarget.checked)}
                    />
                    <span>Ignore node depth</span>
                  </label>
                </fieldset>
              </div>
            </div>
          </fieldset>

          {confirmViewSwitch && (
            <div class="cmp-warn-banner" role="alert">
              Switching views for compared files will stop and restart the current compare session in{' '}
              <strong>{draft.viewMode === 'grid' ? 'Grid view' : 'Text view'}</strong>. Click OK again to
              proceed.
            </div>
          )}
        </div>

        <div class="cmp-modal-footer">
          <label class="cmp-check">
            <input
              type="checkbox"
              checked={draft.showSettingsBeforeCompare}
              onChange={(e) => setField('showSettingsBeforeCompare', e.currentTarget.checked)}
            />
            <span>Show settings before starting compare</span>
          </label>
          <div class="cmp-modal-buttons">
            <button type="button" class="cmp-btn-primary" onClick={handleOk}>
              OK
            </button>
            <button type="button" class="cmp-btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
