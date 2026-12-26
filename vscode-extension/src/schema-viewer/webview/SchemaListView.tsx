import { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  SchemaListEntry,
  SchemaListEntryKind,
} from '../../shared-protocol/schema-viewer-protocol';
import { DiagramViewIcon } from '../../shared-protocol/view-icons';

interface SchemaListViewProps {
  entries: readonly SchemaListEntry[];
  selectedEntryId: string | null;
  searchQuery: string;
  onSelectEntry: (entry: SchemaListEntry) => void;
  onOpenDiagram: (entry: SchemaListEntry) => void;
  onOpenInclude: (location: string) => void;
  onContextMenuEntry?: (ev: MouseEvent, entry: SchemaListEntry) => void;
}

type KindFilter = 'all' | 'element' | 'complexType' | 'simpleType' | 'group' | 'include' | 'comment';

const FILTER_TABS: ReadonlyArray<{ id: KindFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'element', label: 'Elements' },
  { id: 'complexType', label: 'ComplexTypes' },
  { id: 'simpleType', label: 'SimpleTypes' },
  { id: 'group', label: 'Groups' },
  { id: 'include', label: 'Includes' },
  { id: 'comment', label: 'Comments' },
];

function matchesKindFilter(kind: SchemaListEntryKind, filter: KindFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'include') return kind === 'include' || kind === 'import';
  if (filter === 'group') return kind === 'group' || kind === 'attributeGroup';
  return kind === filter;
}

function kindBadgeClass(kind: SchemaListEntryKind): string {
  switch (kind) {
    case 'element':
      return 'sv-kind-badge sv-kind-element';
    case 'complexType':
      return 'sv-kind-badge sv-kind-complex';
    case 'simpleType':
      return 'sv-kind-badge sv-kind-simple';
    case 'group':
    case 'attributeGroup':
      return 'sv-kind-badge sv-kind-group';
    case 'include':
    case 'import':
      return 'sv-kind-badge sv-kind-include';
    case 'comment':
      return 'sv-kind-badge sv-kind-comment';
    default:
      return 'sv-kind-badge';
  }
}

/**
 * Full-height XMLSpy-inspired XSD List View (Schema Overview).
 *
 * Lists every top-level declaration in document order (`include`, `import`,
 * `element`, `complexType`, `simpleType`, `group`, `attributeGroup`, `comment`).
 * Selecting any row syncs the existing VS Code Helper Panels (Info, Attributes,
 * Elements); clicking the diagram icon or double-clicking jumps straight into
 * Diagram View for that component.
 */
export function SchemaListView({
  entries,
  selectedEntryId,
  searchQuery,
  onSelectEntry,
  onOpenDiagram,
  onOpenInclude,
  onContextMenuEntry,
}: SchemaListViewProps): JSX.Element {
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedEntryId || !wrapRef.current) return;
    const esc = selectedEntryId.replace(/"/g, '\\"');
    wrapRef.current
      .querySelector<HTMLElement>(`.sv-list-row[data-entry-id="${esc}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedEntryId]);

  const counts = useMemo(() => {
    const map: Record<KindFilter, number> = {
      all: entries.length,
      element: 0,
      complexType: 0,
      simpleType: 0,
      group: 0,
      include: 0,
      comment: 0,
    };
    for (const e of entries) {
      if (e.kind === 'element') map.element += 1;
      else if (e.kind === 'complexType') map.complexType += 1;
      else if (e.kind === 'simpleType') map.simpleType += 1;
      else if (e.kind === 'group' || e.kind === 'attributeGroup') map.group += 1;
      else if (e.kind === 'include' || e.kind === 'import') map.include += 1;
      else if (e.kind === 'comment') map.comment += 1;
    }
    return map;
  }, [entries]);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (!matchesKindFilter(e.kind, kindFilter)) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        (e.location?.toLowerCase().includes(q) ?? false) ||
        (e.typeName?.toLowerCase().includes(q) ?? false) ||
        (e.documentation?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [entries, kindFilter, searchQuery]);

  const handleKeyDown = (ev: KeyboardEvent): void => {
    if (visibleEntries.length === 0) return;
    const curIdx = visibleEntries.findIndex((e) => e.id === selectedEntryId);
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      ev.stopPropagation();
      const next = visibleEntries[Math.min(visibleEntries.length - 1, curIdx + 1)];
      if (next) onSelectEntry(next);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      ev.stopPropagation();
      const prev = visibleEntries[Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)];
      if (prev) onSelectEntry(prev);
    } else if (ev.key === 'Enter' && curIdx >= 0) {
      ev.preventDefault();
      ev.stopPropagation();
      const cur = visibleEntries[curIdx];
      if ((cur.kind === 'include' || cur.kind === 'import') && cur.location) {
        onOpenInclude(cur.location);
      } else if (cur.canOpenDiagram) {
        onOpenDiagram(cur);
      }
    }
  };

  return (
    <div ref={wrapRef} class="sv-list-wrap" tabIndex={0} onKeyDown={handleKeyDown}>
      <div class="sv-list-filterbar" role="tablist" aria-label="Filter schema components">
        {FILTER_TABS.map((tab) => {
          const cnt = counts[tab.id];
          if (tab.id !== 'all' && cnt === 0) return null;
          const active = kindFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              class={`sv-filter-chip${active ? ' active' : ''}`}
              data-kind-filter={tab.id}
              onClick={() => setKindFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <span class="sv-filter-count">{cnt}</span>
            </button>
          );
        })}
      </div>

      <div class="sv-list-scroll">
        <table class="sv-list-table" role="grid" aria-label="XSD Schema Components">
          <thead>
            <tr>
              <th class="sv-col-icon" aria-label="Diagram" />
              <th class="sv-col-kind">Kind</th>
              <th class="sv-col-name">Name / Location</th>
              <th class="sv-col-ann">Annotation / Namespace</th>
            </tr>
          </thead>
          <tbody>
            {visibleEntries.length === 0 ? (
              <tr>
                <td colSpan={4} class="sv-list-empty">
                  No schema components match the current filter.
                </td>
              </tr>
            ) : (
              visibleEntries.map((entry) => {
                const isSelected = entry.id === selectedEntryId;
                const isInclude = entry.kind === 'include' || entry.kind === 'import';
                const isComment = entry.kind === 'comment';
                const canDiagram = Boolean(entry.canOpenDiagram);
                return (
                  <tr
                    key={entry.id}
                    class={`sv-list-row${isSelected ? ' selected' : ''}${isComment ? ' is-comment' : ''}`}
                    data-entry-id={entry.id}
                    data-entry-kind={entry.kind}
                    onClick={() => onSelectEntry(entry)}
                    onDblClick={() => {
                      if (isInclude && entry.location) onOpenInclude(entry.location);
                      else if (canDiagram) onOpenDiagram(entry);
                    }}
                    onContextMenu={(ev) => {
                      if (onContextMenuEntry) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        onSelectEntry(entry);
                        onContextMenuEntry(ev, entry);
                      }
                    }}
                  >
                    <td class="sv-col-icon">
                      {canDiagram ? (
                        <button
                          type="button"
                          class="sv-diagram-jump-btn"
                          title={`Open ${entry.name} in Diagram View`}
                          aria-label={`Open ${entry.name} in Diagram View`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onSelectEntry(entry);
                            onOpenDiagram(entry);
                          }}
                        >
                          <DiagramViewIcon size={13} />
                        </button>
                      ) : isInclude && entry.location ? (
                        <button
                          type="button"
                          class="sv-diagram-jump-btn sv-include-open-btn"
                          title={`Open ${entry.location}`}
                          aria-label={`Open ${entry.location}`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onOpenInclude(entry.location!);
                          }}
                        >
                          {'\u2197'}
                        </button>
                      ) : null}
                    </td>
                    <td class="sv-col-kind">
                      <span class={kindBadgeClass(entry.kind)}>{entry.kind}</span>
                    </td>
                    <td class="sv-col-name">
                      {isInclude ? (
                        <span class="sv-list-loc">
                          <span class="sv-list-prefix">loc:</span>
                          {entry.location}
                        </span>
                      ) : isComment ? (
                        <span class="sv-list-comment-text">{entry.name}</span>
                      ) : (
                        <>
                          <span class="sv-list-sym-name">{entry.name}</span>
                          {entry.typeName ? (
                            <span class="sv-list-type-pill">{entry.typeName}</span>
                          ) : null}
                        </>
                      )}
                    </td>
                    <td class="sv-col-ann">
                      {isInclude && entry.namespaceUri ? (
                        <span class="sv-list-ns">
                          <span class="sv-list-prefix">ns:</span>
                          {entry.namespaceUri}
                        </span>
                      ) : isComment ? null : (
                        <span class="sv-list-ann-text">
                          <span class="sv-list-prefix">ann:</span>
                          {entry.documentation ?? ''}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
