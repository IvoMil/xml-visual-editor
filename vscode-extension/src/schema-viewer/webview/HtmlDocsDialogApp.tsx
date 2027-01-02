import { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  DIAGRAM_THEME_CHOICES,
  DiagramThemeId,
  getDiagramThemePalette,
  normalizeDiagramThemeId,
  resolveDiagramThemeId,
} from '../model/diagram-theme-palette';
import {
  buildSuggestedHtmlFilename,
  HostToHtmlDocsDialogMessage,
  HtmlDocsDensity,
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
  const [layoutDensity, setLayoutDensity] = useState<HtmlDocsDensity>('comfortable');
  const [outputDir, setOutputDir] = useState('');
  const [generateIndex, setGenerateIndex] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      if (msg.type === 'init') {
        setInitData(msg.data);
        setScope(msg.data.batchMode ? 'full' : msg.data.defaultScope);
        setIncludeDiagrams(msg.data.defaultIncludeDiagrams);
        setIncludeChildDiagrams(msg.data.defaultIncludeChildDiagrams);
        setDiagramTheme(normalizeDiagramThemeId(msg.data.defaultDiagramTheme));
        setLayoutDensity(msg.data.defaultLayoutDensity === 'compact' ? 'compact' : 'comfortable');
        setOutputDir(msg.data.batchMode?.defaultOutputDir ?? '');
        setGenerateIndex(true);
        setErrorMsg(null);
      } else if (msg.type === 'outputDirSelected') {
        setOutputDir(msg.path);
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

  const isBatch = Boolean(initData.batchMode);
  const hasSubtree =
    !isBatch && Boolean(initData.partialContext && initData.partialContext.elementPath.length > 1);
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
      layoutDensity,
      ...(isBatch ? { outputDir, generateIndex } : {}),
    };
    transport.postMessage({ type: 'submit', selection });
  };

  return (
    <form class="hd-dialog" onSubmit={handleSubmit}>
      <header class="hd-header">
        <h1 class="hd-title">
          {isBatch ? 'Batch Export XSD HTML Documentation' : 'Export XSD HTML Documentation'}
        </h1>
        <span class="hd-schema-badge" title={initData.schemaFilePath}>
          {isBatch && initData.batchMode
            ? `${initData.batchMode.schemaCount} schema${initData.batchMode.schemaCount === 1 ? '' : 's'}`
            : initData.schemaFileName}
        </span>
      </header>

      {errorMsg ? (
        <div class="hd-error" role="alert">
          {errorMsg}
        </div>
      ) : null}

      {isBatch && initData.batchMode ? (
        <fieldset class="hd-fieldset" data-testid="batch-output-section">
          <legend>Batch Scope &amp; Target Directory</legend>
          <div class="hd-stack">
            <div class="hd-option-desc">
              Complete schema documentation for{' '}
              <strong>{initData.batchMode.schemaCount}</strong> unique schema
              {initData.batchMode.schemaCount === 1 ? '' : 's'} (resolved from{' '}
              {initData.batchMode.sourceFileCount} selected file
              {initData.batchMode.sourceFileCount === 1 ? '' : 's'}).
            </div>
            {initData.batchMode.schemaNames && initData.batchMode.schemaNames.length > 0 ? (
              <div class="hd-schema-chips" data-testid="batch-schema-list">
                {initData.batchMode.schemaNames.slice(0, 8).map((name) => (
                  <span key={name} class="hd-schema-chip">
                    {name}
                  </span>
                ))}
                {initData.batchMode.schemaNames.length > 8 ? (
                  <span class="hd-schema-chip">
                    +{initData.batchMode.schemaNames.length - 8} more
                  </span>
                ) : null}
              </div>
            ) : null}
            {initData.batchMode.skippedXmlFiles && initData.batchMode.skippedXmlFiles.length > 0 ? (
              <div class="hd-warn" role="status" data-testid="batch-skipped-warning">
                <strong>
                  {initData.batchMode.skippedXmlFiles.length} XML file
                  {initData.batchMode.skippedXmlFiles.length === 1 ? '' : 's'} skipped
                </strong>{' '}
                (schema could not be resolved):{' '}
                {initData.batchMode.skippedXmlFiles
                  .slice(0, 3)
                  .map((s) => `${s.fileName} — ${s.reason}`)
                  .join('; ')}
                {initData.batchMode.skippedXmlFiles.length > 3
                  ? ` (+${initData.batchMode.skippedXmlFiles.length - 3} more)`
                  : ''}
              </div>
            ) : null}
            <div class="hd-dir-row">
              <input
                type="text"
                class="hd-dir-input"
                aria-label="Target output directory"
                data-testid="batch-output-dir"
                value={outputDir}
                onInput={(e) => setOutputDir(e.currentTarget.value)}
              />
              <button
                type="button"
                class="hd-btn"
                data-action="browse-output-dir"
                onClick={() => transport.postMessage({ type: 'browseOutputDir' })}
              >
                Browse...
              </button>
            </div>
            <label class="hd-check-row">
              <input
                type="checkbox"
                data-option="generateIndex"
                checked={generateIndex}
                onChange={(e) => setGenerateIndex(e.currentTarget.checked)}
              />
              <span class="hd-option-body">
                <span class="hd-option-label">Generate searchable index.html landing page</span>
                <span class="hd-option-desc">
                  Creates an offline portal linking every exported schema in the target directory
                </span>
              </span>
            </label>
          </div>
        </fieldset>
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
        <legend>Layout Density</legend>
        <div class="hd-stack">
          <label class="hd-radio-row" data-density-choice="comfortable">
            <input
              type="radio"
              name="layoutDensity"
              value="comfortable"
              checked={layoutDensity === 'comfortable'}
              onChange={() => setLayoutDensity('comfortable')}
            />
            <span class="hd-option-body">
              <span class="hd-option-label">Comfortable</span>
              <span class="hd-option-desc">Generous vertical spacing and padding for long descriptions</span>
            </span>
          </label>
          <label class="hd-radio-row" data-density-choice="compact">
            <input
              type="radio"
              name="layoutDensity"
              value="compact"
              checked={layoutDensity === 'compact'}
              onChange={() => setLayoutDensity('compact')}
            />
            <span class="hd-option-body">
              <span class="hd-option-label">Compact</span>
              <span class="hd-option-desc">Tighter text, compact schema diagrams with reduced vertical spacing, and minimal borders</span>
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
        <span class="hd-preview-label">{isBatch ? 'Output pattern:' : 'Suggested file:'}</span>
        <code class="hd-preview-name" data-testid="suggested-filename">
          {isBatch
            ? `${buildSuggestedHtmlFilename('SCHEMA', {
                scope: 'full',
                includeDiagrams,
                includeChildDiagrams: effectiveChildDiagrams,
              }).replace(/^SCHEMA/, '<schema>')}${generateIndex ? ' (+ index.html)' : ''}`
            : suggestedName}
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
