import { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ElementsPanelStatus,
  ElementsToHostMessage,
  HostToElementsMessage,
} from '../../shared-protocol/helper-panels-protocol';
import { VsCodeWebviewApi, WebviewTransport } from '../../shared-protocol/webview-transport';
import { DocTooltip, useDocTooltip } from './DocTooltip';
import { ToolbarContextMenu, buildToolbarDisableTarget, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';
import { ElementsStatusStrip } from './ElementsStatusStrip';
import {
  ElementsTreeGuides,
  TREE_INDENT_PX,
  computeRowTreeGuides,
} from './ElementsTreeGuides';
import {
  FlatElementRow,
  buildInitialExpanded,
  computeFilterVisibility,
  flattenContentModel,
} from './elements-rows';

interface Props {
  transport: WebviewTransport<ElementsToHostMessage, HostToElementsMessage>;
  vscodeApi?: VsCodeWebviewApi;
}

interface PersistedState {
  hideDoc?: boolean;
  hideType?: boolean;
  filterVisible?: boolean;
  filterText?: string;
}

type ViewMode =
  | { kind: 'status'; statusKind: 'empty' | 'loading' | 'error'; message: string }
  | { kind: 'enums'; elementName: string; values: string[]; currentValue: string; readOnly: boolean }
  | { kind: 'xsdMeta'; tag: string; allowedChildren: string[] }
  | { kind: 'model'; rows: FlatElementRow[]; readOnly: boolean };

export function ElementsPanelApp({ transport, vscodeApi }: Props): JSX.Element {
  const saved = (vscodeApi?.getState() as PersistedState | undefined) ?? {};
  const [hideDoc, setHideDoc] = useState(Boolean(saved.hideDoc));
  const [hideType, setHideType] = useState(Boolean(saved.hideType));
  const [filterVisible, setFilterVisible] = useState(Boolean(saved.filterVisible));
  const [filterText, setFilterText] = useState(saved.filterText ?? '');
  const [selectedRowId, setSelectedRowId] = useState<number | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [panelStatus, setPanelStatus] = useState<ElementsPanelStatus | null>(null);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const [view, setView] = useState<ViewMode>({
    kind: 'status',
    statusKind: 'empty',
    message: 'Open an XML file to see allowed elements',
  });
  const focusRowRef = useRef<HTMLTableRowElement>(null);
  const selectedEnumRef = useRef<HTMLDivElement>(null);
  const tip = useDocTooltip(hideDoc, 250);

  const persist = (patch: Partial<PersistedState>): void => {
    if (!vscodeApi) return;
    const cur = (vscodeApi.getState() as PersistedState | undefined) ?? {};
    vscodeApi.setState({ ...cur, ...patch });
  };

  useEffect(() => {
    document.body.classList.toggle('hide-doc', hideDoc);
  }, [hideDoc]);
  useEffect(() => {
    document.body.classList.toggle('hide-type', hideType);
  }, [hideType]);
  useEffect(() => {
    document.body.classList.toggle('filter-visible', filterVisible);
  }, [filterVisible]);
  useEffect(() => {
    document.body.classList.toggle('has-status-strip', Boolean(panelStatus?.hasFile));
  }, [panelStatus]);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      switch (msg.type) {
        case 'updateModel': {
          tip.hide();
          const rows = flattenContentModel(
            msg.contentModel,
            msg.focusedChild,
            Boolean(msg.readOnly),
          );
          setExpandedIds(buildInitialExpanded(rows));
          setSelectedRowId(null);
          setView({ kind: 'model', rows, readOnly: Boolean(msg.readOnly) });
          break;
        }
        case 'updateEnums':
          tip.hide();
          setView({
            kind: 'enums',
            elementName: msg.elementName,
            values: msg.values,
            currentValue: msg.currentValue,
            readOnly: Boolean(msg.readOnly),
          });
          break;
        case 'updateXsdMeta':
          tip.hide();
          setView({ kind: 'xsdMeta', tag: msg.tag, allowedChildren: msg.allowedChildren });
          break;
        case 'updateStatus':
          setPanelStatus(msg.status);
          break;
        case 'status':
          tip.hide();
          setView({ kind: 'status', statusKind: msg.kind, message: msg.message });
          break;
        case 'toggleFilter':
          setFilterVisible((prev) => {
            const next = !prev;
            if (!next) setFilterText('');
            persist({ filterVisible: next, ...(next ? {} : { filterText: '' }) });
            return next;
          });
          break;
        case 'toggleDocColumn':
          tip.hide();
          setHideDoc((prev) => {
            const next = !prev;
            persist({ hideDoc: next });
            return next;
          });
          break;
        case 'toggleTypeColumn':
          setHideType((prev) => {
            const next = !prev;
            persist({ hideType: next });
            return next;
          });
          break;
        case 'expandAll':
          setView((cur) => {
            if (cur.kind === 'model') {
              setExpandedIds(new Set(cur.rows.filter((r) => r.hasChildren).map((r) => r.id)));
            }
            return cur;
          });
          break;
        case 'collapseAll':
          setExpandedIds(new Set());
          break;
        case 'updateColors':
          document.documentElement.style.setProperty('--xve-tag-color', msg.tagColor);
          document.documentElement.style.setProperty('--xve-attr-color', msg.attrColor);
          break;
      }
    });
    transport.postMessage({ type: 'ready' });
    return unsub;
  }, [transport, tip.hide]);

  useEffect(() => {
    if (view.kind === 'enums' && selectedEnumRef.current) {
      selectedEnumRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (view.kind === 'model' && focusRowRef.current) {
      focusRowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [view]);

  const filteredSet = useMemo(
    () => (view.kind === 'model' ? computeFilterVisibility(view.rows, filterText) : null),
    [view, filterText],
  );

  const runStatusCommand = (command: string): void => {
    transport.postMessage({ type: 'runCommand', command });
  };
  const statusStrip = (
    <div
      onContextMenu={(ev) =>
        setToolbarMenu(buildToolbarDisableTarget(ev, 'Elements Panel', 'xmlVisualEditor.panels.showElements', 'disableSetting'))
      }
    >
      <ElementsStatusStrip status={panelStatus} onRunCommand={runStatusCommand} />
    </div>
  );
  const tbMenu = (
    <ToolbarContextMenu
      target={toolbarMenu}
      onDisable={(payload) => transport.postMessage({ type: 'disableFeature', payload })}
      onOpenSettings={(query) => transport.postMessage({ type: 'openSettings', query })}
      onClose={() => setToolbarMenu(null)}
    />
  );

  if (view.kind === 'status') {
    return (
      <>
        {statusStrip}
        <div class={`empty-state${view.statusKind === 'error' ? ' error' : ''}`}>
          {view.statusKind === 'loading' ? (
            <span class="loading">{view.message}</span>
          ) : (
            view.message
          )}
        </div>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }

  if (view.kind === 'enums') {
    return (
      <>
        {statusStrip}
        <div class="enum-values">
          <div class="enum-header">{`<${view.elementName}> allowed values:`}</div>
          {view.values.map((val) => {
            const selected = val === view.currentValue;
            return (
              <div
                key={val}
                ref={selected ? selectedEnumRef : undefined}
                class={`enum-value${selected ? ' selected' : ''}`}
                data-value={val}
                onClick={(): void => {
                  if (!view.readOnly) transport.postMessage({ type: 'selectEnumValue', value: val });
                }}
              >
                <span class={selected ? 'enum-ind-set' : 'enum-ind'}>
                  {selected ? '\u25CF' : '\u25CB'}
                </span>
                <span>{val}</span>
              </div>
            );
          })}
        </div>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }

  if (view.kind === 'xsdMeta') {
    const title = `<xs:${view.tag}> \u2014 Allowed XSD 1.0 Children (Read-Only)`;
    return (
      <>
        {statusStrip}
        <div class="enum-values">
          <div class="enum-header">{title}</div>
          {view.allowedChildren.length === 0 ? (
            <div class="empty-state">
              {`No child XSD elements permitted inside <xs:${view.tag}>.`}
            </div>
          ) : (
            view.allowedChildren.map((child) => (
              <div key={child} class="enum-value xsd-meta-item">
                <span class="xsd-meta-tag">{`<xs:${child}>`}</span>
              </div>
            ))
          )}
        </div>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }

  const byId = new Map(view.rows.map((r) => [r.id, r]));
  const isAncestorCollapsed = (row: FlatElementRow): boolean => {
    let pid = row.parentId;
    while (pid !== null) {
      if (!expandedIds.has(pid)) return true;
      pid = byId.get(pid)?.parentId ?? null;
    }
    return false;
  };

  const visibleRows = view.rows.filter(
    (r) => !(!filteredSet && isAncestorCollapsed(r)) && !(filteredSet && !filteredSet.has(r.id)),
  );
  const treeGuides = computeRowTreeGuides(visibleRows, byId);

  const fallbackFocusId =
    view.rows.find((r) => r.isFocusedChild)?.id ??
    view.rows.find((r) => !r.beforeCursor && r.nodeType === 'element' && r.canInsert)?.id ??
    view.rows.find((r) => !r.beforeCursor && r.nodeType === 'element')?.id ??
    null;

  const toggleNode = (id: number): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const triggerInsert = (row: FlatElementRow): void => {
    if (!row.insertName) return;
    if (row.isExhausted && row.beforeCursor && !row.cursorAdjacent) return;
    if (row.beforeCursor && !row.cursorAdjacent) return;
    transport.postMessage({
      type: 'insertElement',
      name: row.insertName,
      compositorInsert: row.compositorInsert,
    });
  };

  return (
    <>
      {statusStrip}
      {filterVisible && (
        <div class="filter-bar" id="filterBar">
          <input
            id="filterInput"
            type="text"
            value={filterText}
            placeholder="Filter elements\u2026"
            onInput={(e): void => {
              const val = e.currentTarget.value;
              setFilterText(val);
              persist({ filterText: val });
            }}
          />
        </div>
      )}
      <div class="elements-scroll-body">
        <table>
          <thead>
          <tr>
            <th class="col-name">
              <div class="col-name-inner">
                <span class="header-title">Schema Structure</span>
                <span class="header-actions">
                  <button
                    type="button"
                    class="header-btn"
                    title="Expand All"
                    onClick={(): void =>
                      setExpandedIds(
                        new Set(view.rows.filter((r) => r.hasChildren).map((r) => r.id)),
                      )
                    }
                  >
                    {'\u229E'}
                  </button>
                  <button
                    type="button"
                    class="header-btn"
                    title="Collapse All"
                    onClick={(): void => setExpandedIds(new Set())}
                  >
                    {'\u229F'}
                  </button>
                </span>
              </div>
            </th>
            <th class="col-doc">Documentation</th>
            <th class="col-type">Type</th>
          </tr>
        </thead>
        <tbody id="tbody">
          {view.rows.map((row) => {
            const hiddenByCollapse = !filteredSet && isAncestorCollapsed(row);
            const filteredOut = Boolean(filteredSet && !filteredSet.has(row.id));
            const isExpanded = expandedIds.has(row.id);
            const isExhaustedRow = row.isExhausted && row.beforeCursor && !row.cursorAdjacent;
            const isFocused = row.id === fallbackFocusId;
            const cls = [
              'schema-row',
              hiddenByCollapse ? 'hidden-row' : '',
              filteredOut ? 'filtered-out' : '',
              isExhaustedRow ? 'exhausted-row' : '',
              row.beforeCursor ? 'before-cursor' : '',
              row.cursorAdjacent ? 'cursor-adjacent' : '',
              isFocused ? 'focused-child' : '',
              selectedRowId === row.id ? 'selected' : '',
              row.isWildcard ? 'wildcard-row' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const nameCls = [
              `nt-${row.nodeType}`,
              !row.isSatisfied ? 'unsatisfied' : '',
              row.isRequired ? 'required' : '',
              row.isInactiveBranch ? 'inactive-branch' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const tipLabel = row.name ? `<${row.name}>` : `(${row.nodeType})`;

            return (
              <tr
                key={row.id}
                ref={isFocused ? focusRowRef : undefined}
                class={cls}
                data-id={row.id}
                data-name={row.name}
                data-node-type={row.nodeType}
                data-can-insert={String(row.canInsert)}
                data-depth={row.depth}
                data-insert-name={row.insertName}
                onClick={(): void => {
                  setSelectedRowId(row.id);
                  transport.postMessage({
                    type: 'selectNode',
                    name: row.name,
                    nodeType: row.nodeType,
                  });
                }}
                onDblClick={(e): void => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('.arrow, .insert-action')) return;
                  triggerInsert(row);
                }}
                onMouseEnter={(e): void =>
                  tip.schedule(tipLabel, row.documentation, e.clientX, e.clientY)
                }
                onMouseMove={(e): void => tip.move(e.clientX, e.clientY)}
                onMouseLeave={(): void => tip.hide()}
              >
                <td
                  class="col-name-cell"
                  style={{ paddingLeft: `${row.depth * TREE_INDENT_PX + 6}px` }}
                >
                  <ElementsTreeGuides depth={row.depth} guide={treeGuides.get(row.id)} />
                  <span class="node-name">
                    <span
                      class={
                        row.hasChildren
                          ? isExpanded
                            ? 'arrow expanded'
                            : 'arrow'
                          : 'arrow leaf'
                      }
                      onClick={(e): void => {
                        e.stopPropagation();
                        if (row.hasChildren) toggleNode(row.id);
                      }}
                    >
                      {'\u25B6'}
                    </span>
                    <span class={`icon nt-${row.nodeType}`}>{row.icon}</span>
                    <span class={nameCls}>{row.displayName}</span>
                    {row.activeBranchIndicator && (
                      <span class="active-branch-indicator">{'\u2713'}</span>
                    )}
                    {row.exhaustedTitle && (
                      <span class="exhausted-indicator" title={row.exhaustedTitle}>
                        {'\u2713'}
                      </span>
                    )}
                    {row.presentTitle && (
                      <span class="present-indicator" title={row.presentTitle}>
                        {'\u2713'}
                      </span>
                    )}
                    {row.wildcardBadge && <span class="compositor-badge">{row.wildcardBadge}</span>}
                    {row.compositorBadge && (
                      <span class="compositor-badge">{row.compositorBadge}</span>
                    )}
                    {row.cardinalityChip && (
                      <span class="cardinality-chip">{row.cardinalityChip}</span>
                    )}
                    {row.insertName && (
                      <button
                        type="button"
                        class="insert-action"
                        title={`Insert ${row.insertName}`}
                        onClick={(e): void => {
                          e.stopPropagation();
                          triggerInsert(row);
                        }}
                      >
                        Insert
                      </button>
                    )}
                  </span>
                </td>
                <td class="cell-doc col-doc" title={row.documentation || undefined}>
                  {row.documentation}
                </td>
                <td class="cell-type col-type">{row.typeName}</td>
              </tr>
            );
          })}
        </tbody>
        </table>
      </div>
      <DocTooltip state={tip.tooltip} />
      {tbMenu}
    </>
  );
}
