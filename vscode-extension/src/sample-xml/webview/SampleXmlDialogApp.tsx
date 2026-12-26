import { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  createDefaultSampleXmlOptions,
  HostToSampleXmlDialogMessage,
  SampleChoiceStrategy,
  SampleSchemaPathMode,
  SampleValueMode,
  SampleXmlDialogInitData,
  SampleXmlDialogToHostMessage,
  SampleXmlOptions,
} from '../../shared-protocol/sample-xml-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';

interface SampleXmlDialogAppProps {
  transport: WebviewTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage>;
}

export function SampleXmlDialogApp({ transport }: SampleXmlDialogAppProps): JSX.Element {
  const [initData, setInitData] = useState<SampleXmlDialogInitData | null>(null);
  const [opts, setOpts] = useState<SampleXmlOptions>(() => createDefaultSampleXmlOptions(''));
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      if (msg.type === 'init') {
        setInitData(msg.data);
        setOpts(createDefaultSampleXmlOptions(msg.data.defaultRootElement));
        setTreeExpanded(true);
        setErrorMsg(null);
        setSubmitting(false);
      } else if (msg.type === 'error') {
        setErrorMsg(msg.message);
        setSubmitting(false);
      }
    });
    transport.postMessage({ type: 'ready' });
    return unsub;
  }, [transport]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        transport.postMessage({ type: 'cancel' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return (): void => window.removeEventListener('keydown', onKeyDown);
  }, [transport]);

  const handleSubmit = (ev: Event): void => {
    ev.preventDefault();
    if (!opts.rootElement || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    transport.postMessage({ type: 'generate', options: opts });
  };

  if (!initData) {
    return <div class="sx-loading">Loading schema root elements...</div>;
  }

  const nsHeader = initData.targetNamespace
    ? `Elements in namespace ${initData.targetNamespace}`
    : 'Elements in no namespace';

  const setChoice = (v: SampleChoiceStrategy): void => setOpts((p) => ({ ...p, choiceStrategy: v }));
  const setPathMode = (v: SampleSchemaPathMode): void => setOpts((p) => ({ ...p, schemaPathMode: v }));
  const setSampleMode = (v: SampleValueMode): void => setOpts((p) => ({ ...p, sampleValueMode: v }));

  return (
    <form class="sx-dialog" onSubmit={handleSubmit}>
      <header class="sx-header">
        <h1 class="sx-title">Generate Sample XML File</h1>
        <span class="sx-schema-badge" title={initData.schemaFilePath}>
          {initData.schemaFileName}
        </span>
      </header>

      {errorMsg ? <div class="sx-error" role="alert">{errorMsg}</div> : null}

      <section class="sx-section">
        <label class="sx-radio-row">
          <input
            type="radio"
            name="choiceStrategy"
            value="first"
            checked={opts.choiceStrategy === 'first'}
            onChange={() => setChoice('first')}
          />
          <span>First branch of choice</span>
        </label>
        <label class="sx-radio-row">
          <input
            type="radio"
            name="choiceStrategy"
            value="all"
            checked={opts.choiceStrategy === 'all'}
            onChange={() => setChoice('all')}
          />
          <span>All branches of choice (may take a long time and make the result invalid)</span>
        </label>
        <label class="sx-radio-row">
          <input
            type="radio"
            name="choiceStrategy"
            value="smallest"
            checked={opts.choiceStrategy === 'smallest'}
            onChange={() => setChoice('smallest')}
          />
          <span>Branch of choice with the smallest number of elements</span>
        </label>
      </section>

      <section class="sx-section">
        <label class="sx-inline-num">
          <span>Generate</span>
          <input
            type="number"
            class="sx-num-input"
            min={1}
            max={20}
            value={opts.repeatCount}
            aria-label="Repeatable element count"
            onInput={(e) => {
              const n = Math.max(1, Math.min(20, parseInt(e.currentTarget.value, 10) || 1));
              setOpts((p) => ({ ...p, repeatCount: n }));
            }}
          />
          <span>elements if marked repeatable in Schema</span>
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.generateOptionalElements}
            onChange={(e) =>
              setOpts((p) => ({ ...p, generateOptionalElements: e.currentTarget.checked }))
            }
          />
          <span>Generate non-mandatory elements up to a maximum nesting level of:</span>
          <input
            type="number"
            class="sx-num-input"
            min={1}
            max={30}
            disabled={!opts.generateOptionalElements}
            value={opts.maxNestingDepth}
            aria-label="Maximum nesting level"
            onInput={(e) => {
              const n = Math.max(1, Math.min(30, parseInt(e.currentTarget.value, 10) || 10));
              setOpts((p) => ({ ...p, maxNestingDepth: n }));
            }}
          />
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.generateOptionalAttributes}
            onChange={(e) =>
              setOpts((p) => ({ ...p, generateOptionalAttributes: e.currentTarget.checked }))
            }
          />
          <span>Generate non-mandatory attributes</span>
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.fillElementsWithData}
            onChange={(e) =>
              setOpts((p) => ({ ...p, fillElementsWithData: e.currentTarget.checked }))
            }
          />
          <span>Fill elements with data</span>
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.fillAttributesWithData}
            onChange={(e) =>
              setOpts((p) => ({ ...p, fillAttributesWithData: e.currentTarget.checked }))
            }
          />
          <span>Fill attributes with data</span>
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.nillableAsOptional}
            onChange={(e) =>
              setOpts((p) => ({ ...p, nillableAsOptional: e.currentTarget.checked }))
            }
          />
          <span>Treat element content of nillable elements as non-mandatory</span>
        </label>

        <label class="sx-check-row">
          <input
            type="checkbox"
            checked={opts.useNonAbstractXsiType}
            onChange={(e) =>
              setOpts((p) => ({ ...p, useNonAbstractXsiType: e.currentTarget.checked }))
            }
          />
          <span>For elements with an abstract type, try to use a non-abstract type for xsi:type</span>
        </label>
      </section>

      <fieldset class="sx-fieldset">
        <legend>
          <label class="sx-check-row">
            <input
              type="checkbox"
              checked={opts.assignSchema}
              onChange={(e) => setOpts((p) => ({ ...p, assignSchema: e.currentTarget.checked }))}
            />
            <span>Assign schema to the generated document</span>
          </label>
        </legend>
        <div class="sx-inline-radios">
          <label class={`sx-radio-row${opts.assignSchema ? '' : ' disabled'}`}>
            <input
              type="radio"
              name="schemaPathMode"
              value="relative"
              disabled={!opts.assignSchema}
              checked={opts.schemaPathMode === 'relative'}
              onChange={() => setPathMode('relative')}
            />
            <span>With relative path</span>
          </label>
          <label class={`sx-radio-row${opts.assignSchema ? '' : ' disabled'}`}>
            <input
              type="radio"
              name="schemaPathMode"
              value="absolute"
              disabled={!opts.assignSchema}
              checked={opts.schemaPathMode === 'absolute'}
              onChange={() => setPathMode('absolute')}
            />
            <span>With absolute path</span>
          </label>
        </div>
      </fieldset>

      <fieldset class="sx-fieldset">
        <legend>Enumeration &amp; sample value selection</legend>
        <div class="sx-inline-radios">
          <label class="sx-radio-row">
            <input
              type="radio"
              name="sampleValueMode"
              value="random"
              checked={opts.sampleValueMode === 'random'}
              onChange={() => setSampleMode('random')}
            />
            <span>Randomize</span>
          </label>
          <label class="sx-radio-row">
            <input
              type="radio"
              name="sampleValueMode"
              value="cycle"
              checked={opts.sampleValueMode === 'cycle'}
              onChange={() => setSampleMode('cycle')}
            />
            <span>Cycle through</span>
          </label>
          <label class="sx-radio-row">
            <input
              type="radio"
              name="sampleValueMode"
              value="first"
              checked={opts.sampleValueMode === 'first'}
              onChange={() => setSampleMode('first')}
            />
            <span>Use first</span>
          </label>
        </div>
      </fieldset>

      <fieldset class="sx-fieldset sx-root-fieldset">
        <legend>Please select root</legend>
        <div class="sx-root-tree" role="tree" aria-label="Schema root elements">
          <div
            class="sx-tree-ns"
            role="treeitem"
            aria-expanded={treeExpanded}
            onClick={() => setTreeExpanded((v) => !v)}
          >
            <span class="sx-tree-toggle">{treeExpanded ? '\u2212' : '+'}</span>
            <span>{nsHeader}</span>
          </div>
          {treeExpanded ? (
            <div class="sx-tree-children" role="group">
              {initData.rootElements.length === 0 ? (
                <div class="sx-tree-empty">No global root elements defined in this schema.</div>
              ) : (
                initData.rootElements.map((rootName) => (
                  <button
                    key={rootName}
                    type="button"
                    role="treeitem"
                    aria-selected={opts.rootElement === rootName}
                    class={`sx-tree-item${opts.rootElement === rootName ? ' selected' : ''}`}
                    data-root-element={rootName}
                    onClick={() => setOpts((p) => ({ ...p, rootElement: rootName }))}
                    onDblClick={(ev) => handleSubmit(ev)}
                  >
                    {rootName}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
        <div class="sx-tree-actions">
          <button type="button" class="sx-btn" onClick={() => setTreeExpanded(true)}>
            Expand All
          </button>
          <button type="button" class="sx-btn" onClick={() => setTreeExpanded(false)}>
            Collapse All
          </button>
        </div>
      </fieldset>

      <footer class="sx-footer">
        <button
          type="submit"
          class="sx-btn sx-btn-primary"
          disabled={!opts.rootElement || submitting}
          data-action="generate-ok"
        >
          {submitting ? 'Generating...' : 'OK'}
        </button>
        <button
          type="button"
          class="sx-btn"
          data-action="cancel"
          onClick={() => transport.postMessage({ type: 'cancel' })}
        >
          Cancel
        </button>
      </footer>
    </form>
  );
}
