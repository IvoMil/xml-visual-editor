import { JSX } from 'preact';
import {
  SchemaElementNode,
  SchemaGlobalSymbol,
  SchemaOverview,
  SchemaViewMode,
} from '../../shared-protocol/schema-viewer-protocol';
import { DiagramViewIcon, GridViewIcon, ListViewIcon } from '../../shared-protocol/view-icons';
import {
  ExportSvgIcon,
  HtmlDocsIcon,
  SampleXmlIcon,
  ShortcutsIcon,
} from '../../shared-ui/action-icons';
import { SchemaSearchHit } from '../model/schema-store';
import {
  DIAGRAM_THEME_CHOICES,
  type DiagramThemeId,
} from '../model/diagram-theme-palette';

interface SchemaToolbarProps {
  overview: SchemaOverview | null;
  rootNode: SchemaElementNode | null;
  viewMode: SchemaViewMode;
  breadcrumb: SchemaElementNode[];
  showInlineDocs: boolean;
  showAttributes: boolean;
  zoom: number;
  searchQuery: string;
  searchHits: SchemaSearchHit[];
  onSetViewMode: (mode: SchemaViewMode) => void;
  onSwitchToGridView: () => void;
  onSelectRootSymbol: (symbolId: string, kind: SchemaGlobalSymbol['kind']) => void;
  onSelectBreadcrumb: (nodeId: string) => void;
  onToggleDocs: () => void;
  onToggleAttrs: () => void;
  onZoomChange: (zoom: number) => void;
  onFitView: () => void;
  onSearchChange: (q: string) => void;
  onJumpToHit: (hit: SchemaSearchHit) => void;
  onExportSvg: () => void;
  onExportHtmlDocs?: () => void;
  diagramTheme?: DiagramThemeId;
  onChangeDiagramTheme?: (theme: DiagramThemeId) => void;
  onGenerateSampleXml: () => void;
  onOpenShortcuts?: () => void;
}

export function SchemaToolbar(props: SchemaToolbarProps): JSX.Element {
  const { overview, rootNode, viewMode, breadcrumb, searchHits } = props;

  const currentSelectValue = rootNode
    ? rootNode.id.startsWith('ct:')
      ? `complexType::${rootNode.id}`
      : rootNode.id.startsWith('grp:')
        ? `group::${rootNode.id}`
        : `element::${rootNode.id}`
    : '';

  return (
    <header class="sv-toolbar-wrap">
      <div class="sv-toolbar">
        <div class="sv-toolbar-group sv-mode-switcher" role="group" aria-label="Schema View Mode">
          <button
            type="button"
            class={`sv-btn sv-icon-btn${viewMode === 'diagram' ? ' active' : ''}`}
            data-view-mode="diagram"
            aria-pressed={viewMode === 'diagram'}
            title="XSD Diagram View"
            onClick={() => props.onSetViewMode('diagram')}
          >
            <DiagramViewIcon size={13} /> Diagram
          </button>
          <button
            type="button"
            class={`sv-btn sv-icon-btn${viewMode === 'list' ? ' active' : ''}`}
            data-view-mode="list"
            aria-pressed={viewMode === 'list'}
            title="XSD List View"
            onClick={() => props.onSetViewMode('list')}
          >
            <ListViewIcon size={13} /> List
          </button>
          <button
            type="button"
            class="sv-btn sv-icon-btn"
            data-view-mode="grid"
            title="XSD Grid View"
            onClick={() => props.onSwitchToGridView()}
          >
            <GridViewIcon size={13} /> Grid
          </button>
        </div>

        <div class="sv-toolbar-sep" />

        {viewMode === 'diagram' ? (
          <>
            <div class="sv-toolbar-group">
              <label class="sv-select-label" htmlFor="sv-root-picker">
                Component:
              </label>
              <select
                id="sv-root-picker"
                class="sv-select"
                value={currentSelectValue}
                onChange={(ev) => {
                  const val = ev.currentTarget.value;
                  const [kind, id] = val.split('::') as [SchemaGlobalSymbol['kind'], string];
                  if (id) props.onSelectRootSymbol(id, kind);
                }}
              >
                {overview ? (
                  <>
                    <optgroup label="Global Elements">
                      {overview.rootElements.map((s) => (
                        <option key={s.id} value={`element::${s.id}`}>
                          {s.prefix ? `${s.prefix}:${s.name}` : s.name}
                        </option>
                      ))}
                    </optgroup>
                    {overview.complexTypes.length > 0 ? (
                      <optgroup label="Complex Types">
                        {overview.complexTypes.map((s) => (
                          <option key={s.id} value={`complexType::${s.id}`}>
                            {s.prefix ? `${s.prefix}:${s.name}` : s.name}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {overview.groups && overview.groups.length > 0 ? (
                      <optgroup label="Groups">
                        {overview.groups.map((s) => (
                          <option key={s.id} value={`group::${s.id}`}>
                            {s.prefix ? `${s.prefix}:${s.name}` : s.name}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </>
                ) : null}
              </select>
            </div>
            <div class="sv-toolbar-sep" />
          </>
        ) : overview ? (
          <>
            <span class="sv-list-title-badge" title={overview.targetNamespace ?? overview.title}>
              {overview.title}
              {overview.targetNamespace ? (
                <span class="sv-list-ns-pill">{overview.targetNamespace}</span>
              ) : null}
            </span>
            <div class="sv-toolbar-sep" />
          </>
        ) : null}

        <div class="sv-toolbar-group sv-search-wrap">
          <input
            type="search"
            class="sv-search-input"
            placeholder={
              viewMode === 'list' ? 'Filter globals, types, docs...' : 'Search elements, types, docs...'
            }
            value={props.searchQuery}
            onInput={(ev) => props.onSearchChange(ev.currentTarget.value)}
          />
          {viewMode === 'diagram' && props.searchQuery.trim() && searchHits.length > 0 ? (
            <div class="sv-search-dropdown" role="listbox">
              {searchHits.slice(0, 8).map((hit) => (
                <button
                  key={hit.nodeId}
                  type="button"
                  class="sv-search-item"
                  onClick={() => props.onJumpToHit(hit)}
                >
                  <span class="sv-search-item-label">{hit.label}</span>
                  {hit.typeName ? <span class="sv-search-item-type">{hit.typeName}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div class="sv-toolbar-sep" />

        <div class="sv-toolbar-group">
          <button
            type="button"
            class="sv-btn sv-icon-btn"
            data-action="generate-sample-xml"
            title="Generate Sample XML File from Schema"
            onClick={props.onGenerateSampleXml}
          >
            <SampleXmlIcon size={14} /> Sample XML
          </button>
          {props.onOpenShortcuts ? (
            <button
              type="button"
              class="sv-btn sv-icon-btn"
              data-sv-action="shortcuts"
              aria-label="Keyboard Shortcuts"
              title="Keyboard Shortcuts (?)"
              onClick={props.onOpenShortcuts}
            >
              <ShortcutsIcon size={14} />
            </button>
          ) : null}
        </div>

        {viewMode === 'diagram' ? (
          <>
            <div class="sv-toolbar-sep" />

            <div class="sv-toolbar-group">
              <button
                type="button"
                class={`sv-btn${props.showInlineDocs ? ' active' : ''}`}
                onClick={props.onToggleDocs}
                aria-pressed={props.showInlineDocs}
              >
                Docs
              </button>
              <button
                type="button"
                class={`sv-btn${props.showAttributes ? ' active' : ''}`}
                onClick={props.onToggleAttrs}
                aria-pressed={props.showAttributes}
              >
                Attrs
              </button>
            </div>

            <div class="sv-toolbar-sep" />

            <div class="sv-toolbar-group">
              <button
                type="button"
                class="sv-btn"
                onClick={() => props.onZoomChange(props.zoom - 0.15)}
                title="Zoom out"
              >
                {'\u2212'}
              </button>
              <span class="sv-zoom-readout">{Math.round(props.zoom * 100)}%</span>
              <button
                type="button"
                class="sv-btn"
                onClick={() => props.onZoomChange(props.zoom + 0.15)}
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                class="sv-btn"
                onClick={props.onFitView}
                title="Fit diagram to viewport"
              >
                Fit
              </button>
              <button
                type="button"
                class="sv-btn sv-icon-btn"
                onClick={props.onExportSvg}
                title="Export SVG diagram"
              >
                <ExportSvgIcon size={14} /> SVG
              </button>
              {props.onExportHtmlDocs ? (
                <button
                  type="button"
                  class="sv-btn sv-icon-btn"
                  data-sv-action="export-html-docs"
                  onClick={props.onExportHtmlDocs}
                  title="Export standalone offline HTML schema documentation"
                >
                  <HtmlDocsIcon size={14} /> HTML Docs
                </button>
              ) : null}
              {props.onChangeDiagramTheme ? (
                <select
                  class="sv-select sv-theme-select"
                  data-sv-action="diagram-theme"
                  aria-label="Diagram Color Theme"
                  title="Diagram View Color Theme (linked to VS Code Select Color Theme when set to Auto)"
                  value={props.diagramTheme ?? 'auto'}
                  onChange={(ev) =>
                    props.onChangeDiagramTheme?.(ev.currentTarget.value as DiagramThemeId)
                  }
                >
                  {DIAGRAM_THEME_CHOICES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id === 'auto' ? 'Theme: VS Code' : c.label}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div class="sv-toolbar-sep" />

            <nav class="sv-breadcrumb" aria-label="Schema Path">
              {breadcrumb.map((node, i) => (
                <span key={node.id} class="sv-crumb-item">
                  {i > 0 ? <span class="sv-crumb-sep">{'\u203a'}</span> : null}
                  <button
                    type="button"
                    class="sv-crumb-btn"
                    onClick={() => props.onSelectBreadcrumb(node.id)}
                  >
                    {node.prefix ? `${node.prefix}:${node.name}` : node.name}
                  </button>
                </span>
              ))}
            </nav>
          </>
        ) : null}
      </div>
    </header>
  );
}
