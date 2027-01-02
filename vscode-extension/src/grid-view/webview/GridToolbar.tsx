import { JSX, RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { FunnelIcon } from './grid-table-shared';
import {
  AddChildIcon, CollapseAllIcon, CopyCsvIcon, CopyXmlIcon, DeleteIcon, DensityIcon, DirtyMarkerIcon,
  ExpandAllIcon, FreezeColIcon, InsertAfterIcon, InsertBeforeIcon, MarkdownTableIcon, OptimalWidthsIcon,
  PasteIcon, ReplaceIcon, SampleXmlIcon, ShortcutsIcon, StatusIssueIcon, StatusValidIcon, XPathCalcIcon,
} from '../../shared-ui/action-icons';
import { DiagramViewIcon, GridViewIcon, ListViewIcon, TextViewIcon } from '../../shared-protocol/view-icons';
import { buildToolbarDisableTarget, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';

export interface GridToolbarProps {
  readOnly?: boolean;
  searchQuery: string;
  matchCount: number;
  activeMatchIndex: number;
  searchInputRef: RefObject<HTMLInputElement | null>;
  replaceOpen?: boolean;
  activeFilterCount?: number;
  canInsertSibling: boolean;
  canAddChild: boolean;
  hasSelection: boolean;
  hasCustomWidths: boolean;
  stickyHeaders?: boolean;
  freezeFirstColumn?: boolean;
  showDirtyMarkers?: boolean;
  dirtyCount?: number;
  rowDensity?: 'compact' | 'comfortable';
  hiddenToolbarButtons?: readonly string[];
  errorCount: number;
  warningCount: number;
  onSearchChange: (q: string) => void;
  onSearchStep: (delta: 1 | -1) => void;
  onToggleReplace?: () => void;
  onClearAllFilters?: () => void;
  onToggleStickyHeaders?: () => void;
  onToggleFreezeColumn?: () => void;
  onToggleDirtyMarkers?: () => void;
  onToggleDensity?: () => void;
  onOpenXPathColumn?: () => void;
  onInsertBefore: () => void;
  onInsertAfter: () => void;
  onAddChild: () => void;
  onDeleteSelection: () => void;
  onCopyXml: () => void;
  onCopyValues: () => void;
  onCopyMarkdown?: () => void;
  onPaste: () => void;
  onExpandFully: () => void;
  onCollapseUnselected: () => void;
  onOptimalWidths: () => void;
  onValidate: () => void;
  onGenerateSampleXml?: () => void;
  onSwitchXsdView?: (view: 'list' | 'diagram' | 'text') => void;
  onOpenShortcuts?: () => void;
  onOpenToolbarMenu?: (target: ToolbarMenuTarget) => void;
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
    replaceOpen = false,
    activeFilterCount = 0,
    canInsertSibling,
    canAddChild,
    hasSelection,
    hasCustomWidths,
    stickyHeaders = true, freezeFirstColumn = true, showDirtyMarkers = true, dirtyCount = 0,
    rowDensity = 'compact', hiddenToolbarButtons = [], errorCount, warningCount,
    onSearchChange, onSearchStep, onToggleReplace, onClearAllFilters, onToggleStickyHeaders,
    onToggleFreezeColumn, onToggleDirtyMarkers, onToggleDensity, onOpenXPathColumn, onInsertBefore,
    onInsertAfter, onAddChild, onDeleteSelection, onCopyXml, onCopyValues, onCopyMarkdown, onPaste,
    onExpandFully, onCollapseUnselected, onOptimalWidths, onValidate, onGenerateSampleXml,
    onSwitchXsdView, onOpenShortcuts, onOpenToolbarMenu,
  } = props;

  const hidden = new Set(hiddenToolbarButtons);
  const menuFor = (
    label: string,
    settingKey: string,
    actionKind: 'disableSetting' | 'hideButton',
    buttonId?: string,
  ) => (ev: MouseEvent): void => {
    if (!onOpenToolbarMenu) return;
    onOpenToolbarMenu(buildToolbarDisableTarget(ev, label, settingKey, actionKind, buttonId));
  };

  const [justValidated, setJustValidated] = useState(false);
  const diagTotal = errorCount + warningCount;
  const diagClass =
    errorCount > 0 ? 'g-tb-btn g-tb-err' : warningCount > 0 ? 'g-tb-btn g-tb-warn' : 'g-tb-btn g-tb-ok';

  return (
    <div class="g-toolbar" role="toolbar" aria-label="Grid Editor Actions" onClick={(e) => e.stopPropagation()}>
      {readOnly && onSwitchXsdView ? (
        <>
          <div class="sv-toolbar-group sv-mode-switcher" role="group" aria-label="Schema View Mode">
            <button type="button" class="sv-btn sv-icon-btn" data-xsd-view="list" title="XSD List View" onClick={() => onSwitchXsdView('list')}>
              <ListViewIcon size={13} /> List
            </button>
            <button type="button" class="sv-btn sv-icon-btn" data-xsd-view="diagram" title="XSD Diagram View" onClick={() => onSwitchXsdView('diagram')}>
              <DiagramViewIcon size={13} /> Diagram
            </button>
            <button type="button" class="sv-btn sv-icon-btn active" data-xsd-view="grid" aria-pressed="true" title="XSD Grid View">
              <GridViewIcon size={13} /> Grid
            </button>
            <button type="button" class="sv-btn sv-icon-btn" data-xsd-view="text" title="XSD Text View" onClick={() => onSwitchXsdView('text')}>
              <TextViewIcon size={13} /> Text
            </button>
          </div>
          <span class="g-tb-sep" />
        </>
      ) : null}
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
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
              if (!readOnly && onToggleReplace) {
                e.preventDefault();
                e.stopPropagation();
                onToggleReplace();
              }
              return;
            }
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

      {!readOnly && onToggleReplace && !hidden.has('grid.replace') ? (
        <button
          type="button"
          class={`g-tb-btn${replaceOpen ? ' g-tb-active' : ''}`}
          data-tb-action="toggle-replace"
          aria-pressed={replaceOpen ? 'true' : 'false'}
          title="Find and Replace (Ctrl+H)"
          onClick={onToggleReplace}
          onContextMenu={menuFor('Replace Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.replace')}
        >
          <ReplaceIcon size={14} /> Replace
        </button>
      ) : null}

      {activeFilterCount > 0 && onClearAllFilters ? (
        <button
          type="button"
          class="g-tb-btn g-tb-active"
          data-tb-action="clear-all-filters"
          title="Clear all active column filters"
          onClick={onClearAllFilters}
        >
          <FunnelIcon filled={true} /> Clear ({activeFilterCount})
        </button>
      ) : null}

      {readOnly ? (
        <>
          <span class="g-tb-sep" />
          <span class="g-tb-readonly-badge" title="Read-only XSD inspection mode">
            Read-Only (XSD)
          </span>
          {onGenerateSampleXml && !hidden.has('grid.sampleXml') ? (
            <button
              type="button"
              class="g-tb-btn"
              data-tb-action="generate-sample-xml"
              title="Generate Sample XML File from Schema"
              onClick={onGenerateSampleXml}
              onContextMenu={menuFor('Sample XML Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.sampleXml')}
            >
              <SampleXmlIcon size={14} /> Sample XML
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
            <InsertBeforeIcon size={14} /> Before
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="append-row-after"
            disabled={!canInsertSibling}
            title="Insert After (Ctrl+Enter)"
            onClick={onInsertAfter}
          >
            <InsertAfterIcon size={14} /> After
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="add-child"
            disabled={!canAddChild}
            title="Add Child (Ctrl+Alt+Enter)"
            onClick={onAddChild}
          >
            <AddChildIcon size={14} /> Child
          </button>
          <button
            type="button"
            class="g-tb-btn"
            data-tb-action="delete"
            disabled={!hasSelection}
            title="Delete Selection (Del)"
            onClick={onDeleteSelection}
          >
            <DeleteIcon size={14} /> Del
          </button>
        </>
      )}

      <span class="g-tb-sep" />

      <button type="button" class="g-tb-btn" data-tb-action="copy-xml" disabled={!hasSelection} title="Copy XML (Ctrl+C)" onClick={onCopyXml}>
        <CopyXmlIcon size={14} /> Copy
      </button>
      {!hidden.has('grid.copyCsv') ? (
        <button type="button" class="g-tb-btn" data-tb-action="copy-values" disabled={!hasSelection} title="Copy Values Only as CSV (Ctrl+Shift+C)" onClick={onCopyValues}
          onContextMenu={menuFor('CSV Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.copyCsv')}>
          <CopyCsvIcon size={14} /> CSV
        </button>
      ) : null}
      {onCopyMarkdown && !hidden.has('grid.copyMarkdown') ? (
        <button type="button" class="g-tb-btn" data-tb-action="copy-markdown" disabled={!hasSelection} title="Copy Selection or Table as Markdown Table" onClick={onCopyMarkdown}
          onContextMenu={menuFor('MD (Copy Markdown) Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.copyMarkdown')}>
          <MarkdownTableIcon size={14} /> MD
        </button>
      ) : null}
      {readOnly ? null : (
        <button type="button" class="g-tb-btn" data-tb-action="paste" title="Paste XML or CSV/Excel (Ctrl+V)" onClick={onPaste}>
          <PasteIcon size={14} /> Paste
        </button>
      )}
      <span class="g-tb-sep" />
      {!hidden.has('grid.expandFully') ? (
        <button type="button" class="g-tb-btn" data-tb-action="expand-fully" title="Expand selected element (or document) fully" onClick={onExpandFully}
          onContextMenu={menuFor('Expand Fully Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.expandFully')}>
          <ExpandAllIcon size={14} /> Expand Fully
        </button>
      ) : null}
      {!hidden.has('grid.collapseUnselected') ? (
        <button type="button" class="g-tb-btn" data-tb-action="collapse-unselected" title="Collapse all unselected elements" onClick={onCollapseUnselected}
          onContextMenu={menuFor('Collapse Unselected Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.collapseUnselected')}>
          <CollapseAllIcon size={14} /> Collapse Unselected
        </button>
      ) : null}
      <span class="g-tb-sep" />
      {!hidden.has('grid.optimalWidths') ? (
        <button type="button" class={`g-tb-btn${hasCustomWidths ? ' g-tb-active' : ''}`} data-tb-action="optimal-widths" title="Reset all columns to automatic optimal widths" onClick={onOptimalWidths}
          onContextMenu={menuFor('Optimal Widths Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.optimalWidths')}>
          <OptimalWidthsIcon size={14} /> Optimal Widths
        </button>
      ) : null}
      {onToggleStickyHeaders && !hidden.has('grid.pinHeaders') ? (
        <button type="button" class={`g-tb-btn${stickyHeaders ? ' g-tb-active' : ''}`} data-tb-action="toggle-sticky-headers" aria-pressed={stickyHeaders ? 'true' : 'false'} title="Pin table column headers to top while scrolling vertically" onClick={onToggleStickyHeaders}
          onContextMenu={menuFor('Pin Headers', 'xmlVisualEditor.grid.stickyHeaders', 'disableSetting', 'grid.pinHeaders')}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="4" fill="var(--xve-icon-accent-fill, rgba(0,102,184,0.16))" stroke="var(--xve-icon-accent, #0066b8)" stroke-width="1" shape-rendering="crispEdges" />
            <rect x="2" y="6.5" width="12" height="7" stroke="currentColor" stroke-width="1" shape-rendering="crispEdges" />
            <line x1="6.5" y1="6.5" x2="6.5" y2="13.5" stroke="currentColor" stroke-width="1" shape-rendering="crispEdges" />
          </svg>
          {' '}Pin Headers
        </button>
      ) : null}
      {onToggleFreezeColumn && !hidden.has('grid.freezeId') ? (
        <button type="button" class={`g-tb-btn${freezeFirstColumn ? ' g-tb-active' : ''}`} data-tb-action="toggle-freeze-col" aria-pressed={freezeFirstColumn ? 'true' : 'false'} title="Freeze row-index (#) and first ID column when scrolling horizontally" onClick={onToggleFreezeColumn}
          onContextMenu={menuFor('Freeze ID Column', 'xmlVisualEditor.grid.freezeFirstColumn', 'disableSetting', 'grid.freezeId')}>
          <FreezeColIcon size={14} /> Freeze ID
        </button>
      ) : null}
      {!readOnly && onToggleDirtyMarkers && !hidden.has('grid.dirtyMarkers') ? (
        <button type="button" class={`g-tb-btn${showDirtyMarkers ? ' g-tb-active' : ''}`} data-tb-action="toggle-dirty-markers" aria-pressed={showDirtyMarkers ? 'true' : 'false'} title="Highlight cells modified since last save" onClick={onToggleDirtyMarkers}
          onContextMenu={menuFor('Dirty Cell Markers', 'xmlVisualEditor.grid.showDirtyMarkers', 'disableSetting', 'grid.dirtyMarkers')}>
          <DirtyMarkerIcon size={14} /> Dirty{dirtyCount > 0 ? ` (${dirtyCount})` : ''}
        </button>
      ) : null}
      {onToggleDensity && !hidden.has('grid.rowDensity') ? (
        <button type="button" class={`g-tb-btn${rowDensity === 'comfortable' ? ' g-tb-active' : ''}`} data-tb-action="toggle-density" aria-pressed={rowDensity === 'comfortable' ? 'true' : 'false'} title="Switch between Compact and Comfortable row height" onClick={onToggleDensity}
          onContextMenu={menuFor('Row Density Toggle', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.rowDensity')}>
          <DensityIcon size={14} /> {rowDensity === 'comfortable' ? 'Comfortable' : 'Compact'}
        </button>
      ) : null}
      {!readOnly && onOpenXPathColumn && !hidden.has('grid.xpathCol') ? (
        <button type="button" class="g-tb-btn" data-tb-action="open-xpath-column" title="Calculate preview column or batch-populate cells with XPath 1.0" onClick={onOpenXPathColumn}
          onContextMenu={menuFor('XPath Col Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.xpathCol')}>
          <XPathCalcIcon size={14} /> XPath Col
        </button>
      ) : null}

      <button
        type="button"
        class={`${diagClass}${justValidated ? ' g-tb-active' : ''}`}
        data-tb-action="validate"
        title={
          diagTotal > 0
            ? `${errorCount} error(s), ${warningCount} warning(s) — click to re-validate`
            : 'Validate XML against Schema'
        }
        onClick={() => {
          onValidate();
          setJustValidated(true);
          setTimeout(() => setJustValidated(false), 1400);
        }}
      >
        {diagTotal > 0 ? <StatusIssueIcon size={14} /> : <StatusValidIcon size={14} />}
        {justValidated
          ? diagTotal > 0
            ? `${diagTotal} issue(s)`
            : 'Validated'
          : diagTotal > 0
            ? `${diagTotal}`
            : 'Valid'}
      </button>

      {onOpenShortcuts && !hidden.has('grid.shortcuts') ? (
        <button
          type="button"
          class="g-tb-btn"
          data-tb-action="shortcuts"
          aria-label="Keyboard Shortcuts"
          title="Keyboard Shortcuts (?)"
          onClick={onOpenShortcuts}
          onContextMenu={menuFor('Shortcuts Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'grid.shortcuts')}
        >
          <ShortcutsIcon size={14} />
        </button>
      ) : null}
    </div>
  );
}
