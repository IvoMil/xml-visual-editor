import { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  DIAGRAM_THEME_CHOICES,
  DiagramThemeId,
  getDiagramThemePalette,
  resolveDiagramThemeId,
} from '../model/diagram-theme-palette';
import {
  buildSuggestedHtmlFilename,
  HostToHtmlDocsDialogMessage,
  HtmlDocsDialogInitData,
  HtmlDocsDialogSelection,
  HtmlDocsDialogToHostMessage,
} from '../../shared-protocol/html-docs-dialog-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';

interface HtmlDocsDialogAppProps {
  transport: WebviewTransport<HtmlDocsDialogToHostMessage, HostToHtmlDocsDialogMessage>;
}

export function HtmlDocsDialogApp({ transport }: HtmlDocsDialogAppProps): JSX.Element {
  const [initData, setInitData] = useState<HtmlDocsDialogInitData | null>(null);
  const [scope, setScope] = useState<'full' | 'subtree'>('full');
  const [includeDiagrams, setIncludeDiagrams] = useState(true);
  const [includeChildDiagrams, setIncludeChildDiagrams] = useState(true);
  const [diagramTheme, setDiagramTheme] = useState<DiagramThemeId>('auto');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      if (msg.type === 'init') {
        setInitData(msg.data);
        setScope(msg.data.defaultScope);
        setIncludeDiagrams(msg.data.defaultIncludeDiagrams);
        setIncludeChildDiagrams(msg.data.defaultIncludeChildDiagrams);
        setDiagramTheme(msg.data.defaultDiagramTheme);
        setErrorMsg(null);
      } else if (msg.type === 'error') {
        setErrorMsg(msg.message);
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

  if (!initData) {
    return <div class="hd-loading">Loading HTML documentation export options...</div>;
  }

  const hasSubtree = Boolean(
    initData.partialContext && initData.partialContext.elementPath.length > 1,
  );
  const effectiveScope: 'full' | 'subtree' = hasSubtree ? scope : 'full';
  const effectiveChildDiagrams = includeDiagrams && includeChildDiagrams;

  const suggestedName = buildSuggestedHtmlFilename(
    initData.schemaBaseName,
    {
      scope: effectiveScope,
      includeDiagrams,
      includeChildDiagrams: effectiveChildDiagrams,
    },
    initData.partialContext?.elementName,
  );

  const handleSubmit = (ev: Event): void => {
    ev.preventDefault();
    const selection: HtmlDocsDialogSelection = {
      scope: effectiveScope,
      includeDiagrams,
      includeChildDiagrams: effectiveChildDiagrams,
      diagramTheme,
    };
    transport.postMessage({ type: 'submit', selection });
  };

  return (
    <form class="hd-dialog" onSubmit={handleSubmit}>
      <header class="hd-header">
        <h1 class="hd-title">Export XSD HTML Documentation</h1>
        <span class="hd-schema-badge" title={initData.schemaFilePath}>
          {initData.schemaFileName}
        </span>
      </header>

      {errorMsg ? (
        <div class="hd-error" role="alert">
          {errorMsg}
        </div>
      ) : null}

      {hasSubtree && initData.partialContext ? (
        <fieldset class="hd-fieldset">
          <legend>Documentation Scope</legend>
          <div class="hd-stack">
            <label class="hd-radio-row">
              <input
                type="radio"
                name="scope"
                value="subtree"
                checked={effectiveScope === 'subtree'}
                onChange={() => setScope('subtree')}
              />
              <span class="hd-option-body">
                <span class="hd-option-label">
                  Selected element subtree: <code>&lt;{initData.partialContext.elementName}&gt;</code>
                </span>
                <span class="hd-option-desc">
                  /{initData.partialContext.elementPath.join('/')}
                  {initData.partialContext.sourceFile
                    ? ` — ${initData.partialContext.sourceFile}${initData.partialContext.sourceLine ? `:${initData.partialContext.sourceLine}` : ''}`
                    : ''}
                </span>
              </span>
            </label>
            <label class="hd-radio-row">
              <input
                type="radio"
                name="scope"
                value="full"
                checked={effectiveScope === 'full'}
                onChange={() => setScope('full')}
              />
              <span class="hd-option-body">
                <span class="hd-option-label">Complete schema documentation</span>
                <span class="hd-option-desc">
                  Full document outline, element hierarchy, and all referenced components in {initData.schemaFileName}
                </span>
              </span>
            </label>
          </div>
        </fieldset>
      ) : null}

      <fieldset class="hd-fieldset">
        <legend>Structure Diagrams</legend>
        <div class="hd-stack">
          <label class="hd-check-row">
            <input
              type="checkbox"
              data-option="includeDiagrams"
              checked={includeDiagrams}
              onChange={(e) => setIncludeDiagrams(e.currentTarget.checked)}
            />
            <span class="hd-option-body">
              <span class="hd-option-label">Include embedded SVG structure diagrams</span>
              <span class="hd-option-desc">
                Self-contained inline SVG diagrams with zero external dependencies
              </span>
            </span>
          </label>
          <label class={`hd-check-row hd-indent${includeDiagrams ? '' : ' disabled'}`}>
            <input
              type="checkbox"
              data-option="includeChildDiagrams"
              disabled={!includeDiagrams}
              checked={effectiveChildDiagrams}
              onChange={(e) => setIncludeChildDiagrams(e.currentTarget.checked)}
            />
            <span class="hd-option-body">
              <span class="hd-option-label">Include child element diagrams</span>
              <span class="hd-option-desc">
                Render focused structure diagrams for nested complex child elements
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset class="hd-fieldset">
        <legend>HTML &amp; Diagram Color Theme</legend>
        <div class="hd-theme-list" role="radiogroup" aria-label="HTML and Diagram Color Theme">
          {DIAGRAM_THEME_CHOICES.map((choice) => {
            const resolvedId = resolveDiagramThemeId(choice.id, initData.activeVsCodeThemeKind);
            const palette = getDiagramThemePalette(resolvedId);
            const isSelected = diagramTheme === choice.id;
            const titleText =
              choice.id === 'auto' ? `${choice.label} (${palette.label})` : choice.label;
            return (
              <label
                key={choice.id}
                class={`hd-theme-card${isSelected ? ' selected' : ''}`}
                data-theme-choice={choice.id}
              >
                <input
                  type="radio"
                  name="diagramTheme"
                  value={choice.id}
                  checked={isSelected}
                  onChange={() => setDiagramTheme(choice.id)}
                />
                <span class="hd-swatch" aria-hidden="true" style={{ background: palette.pageBg, borderColor: palette.borderColor }}>
                  <span class="hd-swatch-chip" style={{ background: palette.canvasBg, borderColor: palette.elemStroke }} />
                  <span class="hd-swatch-dot" style={{ background: palette.elemStroke }} />
                </span>
                <span class="hd-option-body">
                  <span class="hd-option-label">{titleText}</span>
                  <span class="hd-option-desc">{choice.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div class="hd-preview-bar">
        <span class="hd-preview-label">Suggested file:</span>
        <code class="hd-preview-name" data-testid="suggested-filename">
          {suggestedName}
        </code>
      </div>

      <footer class="hd-footer">
        <button type="submit" class="hd-btn hd-btn-primary" data-action="export-html">
          Export HTML...
        </button>
        <button
          type="button"
          class="hd-btn"
          data-action="cancel"
          onClick={() => transport.postMessage({ type: 'cancel' })}
        >
          Cancel
        </button>
      </footer>
    </form>
  );
}
