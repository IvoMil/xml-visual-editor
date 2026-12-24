import { JSX } from 'preact';
import {
  SchemaElementNode,
  SchemaGlobalSymbol,
  SchemaOverview,
} from '../../shared-protocol/schema-viewer-protocol';
import { SchemaSearchHit } from '../model/schema-store';

interface SchemaToolbarProps {
  overview: SchemaOverview | null;
  rootNode: SchemaElementNode | null;
  breadcrumb: SchemaElementNode[];
  showInlineDocs: boolean;
  showAttributes: boolean;
  zoom: number;
  searchQuery: string;
  searchHits: SchemaSearchHit[];
  onSelectRootSymbol: (symbolId: string, kind: SchemaGlobalSymbol['kind']) => void;
  onSelectBreadcrumb: (nodeId: string) => void;
  onToggleDocs: () => void;
  onToggleAttrs: () => void;
  onZoomChange: (zoom: number) => void;
  onFitView: () => void;
  onSearchChange: (q: string) => void;
  onJumpToHit: (hit: SchemaSearchHit) => void;
  onExportSvg: () => void;
}

export function SchemaToolbar(props: SchemaToolbarProps): JSX.Element {
  const { overview, rootNode, breadcrumb, searchHits } = props;

  const currentSelectValue = rootNode
    ? rootNode.id.startsWith('ct:')
      ? `complexType::${rootNode.id}`
      : `element::${rootNode.id}`
    : '';

  return (
    <header class="sv-toolbar-wrap">
      <div class="sv-toolbar">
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
              </>
            ) : null}
          </select>
        </div>

        <div class="sv-toolbar-sep" />

        <div class="sv-toolbar-group sv-search-wrap">
          <input
            type="search"
            class="sv-search-input"
            placeholder="Search elements, types, docs..."
            value={props.searchQuery}
            onInput={(ev) => props.onSearchChange(ev.currentTarget.value)}
          />
          {props.searchQuery.trim() && searchHits.length > 0 ? (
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
            class="sv-btn"
            onClick={props.onExportSvg}
            title="Export SVG diagram"
          >
            SVG
          </button>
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
      </div>
    </header>
  );
}
