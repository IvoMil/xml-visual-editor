import { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
  SavedXPathQuery,
  XPathEngineMode,
  XPathScopeMode,
} from '../../shared-protocol/xpath-protocol';

export interface XPathLibraryDrawerProps {
  queries: readonly SavedXPathQuery[];
  queriesFilePath: string;
  currentExpression: string;
  currentEngine: XPathEngineMode;
  currentScope: XPathScopeMode;
  currentGlob: string;
  onRunQuery: (query: SavedXPathQuery) => void;
  onSaveQuery: (query: Omit<SavedXPathQuery, 'id'>) => void;
  onDeleteQuery: (id: string, source: 'workspace' | 'user') => void;
  onClose: () => void;
}

export function XPathLibraryDrawer({
  queries,
  queriesFilePath,
  currentExpression,
  currentEngine,
  currentScope,
  currentGlob,
  onRunQuery,
  onSaveQuery,
  onDeleteQuery,
  onClose,
}: XPathLibraryDrawerProps): JSX.Element {
  const [filter, setFilter] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState<'workspace' | 'user'>('workspace');

  const needle = filter.trim().toLowerCase();
  const visible = needle
    ? queries.filter(
        (q) =>
          q.name.toLowerCase().includes(needle) ||
          q.expression.toLowerCase().includes(needle) ||
          (q.description ?? '').toLowerCase().includes(needle),
      )
    : queries;

  const canSave = Boolean(name.trim() && currentExpression.trim());

  const handleSave = (): void => {
    if (!canSave) return;
    onSaveQuery({
      name: name.trim(),
      expression: currentExpression.trim(),
      engine: currentEngine,
      scope: currentScope,
      glob: currentScope === 'folder' ? currentGlob : undefined,
      description: description.trim() || undefined,
      source: target,
    });
    setName('');
    setDescription('');
  };

  return (
    <aside class="xpath-drawer" data-testid="xpath-library-drawer" aria-label="Saved XPath Queries">
      <div class="xpath-drawer-head">
        <span>Saved Queries</span>
        <span class="xpath-drawer-file" title={queriesFilePath || '.vscode/xve-queries.json'}>
          {queriesFilePath ? queriesFilePath.split(/[\\/]/).pop() : 'xve-queries.json'}
        </span>
        <button
          type="button"
          class="xpath-clear-btn"
          title="Close Saved Queries"
          aria-label="Close Saved Queries"
          onClick={onClose}
        >
          {'\u00d7'}
        </button>
      </div>

      <div class="xpath-drawer-filter">
        <input
          type="text"
          class="xpath-drawer-input"
          data-testid="xpath-lib-filter"
          placeholder="Filter saved queries..."
          value={filter}
          onInput={(e): void => setFilter(e.currentTarget.value)}
        />
      </div>

      <div class="xpath-drawer-list">
        {visible.length === 0 ? (
          <div class="xpath-drawer-empty">
            {queries.length === 0
              ? 'No saved queries yet. Save the current expression below.'
              : 'No saved queries match this filter.'}
          </div>
        ) : (
          visible.map((q) => (
            <div
              key={`${q.source}-${q.id}`}
              class="xpath-q-card"
              data-query-id={q.id}
              onClick={(): void => onRunQuery(q)}
              role="button"
              tabIndex={0}
              onKeyDown={(e): void => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onRunQuery(q);
                }
              }}
            >
              <div class="xpath-q-top">
                <span class="xpath-q-name" title={q.description || q.name}>
                  {q.name}
                </span>
                <span class="xpath-q-meta">
                  <span class="xpath-q-badge">{q.source}</span>
                  <button
                    type="button"
                    class="xpath-q-del"
                    data-xpath-action="delete-query"
                    title={`Delete "${q.name}"`}
                    aria-label={`Delete ${q.name}`}
                    onClick={(e): void => {
                      e.stopPropagation();
                      onDeleteQuery(q.id, q.source);
                    }}
                  >
                    {'\u00d7'}
                  </button>
                </span>
              </div>
              <div class="xpath-q-expr" title={q.expression}>
                {q.expression}
              </div>
            </div>
          ))
        )}
      </div>

      <div class="xpath-drawer-save">
        <input
          type="text"
          class="xpath-drawer-input"
          data-testid="xpath-lib-name"
          placeholder="Save current query as..."
          value={name}
          onInput={(e): void => setName(e.currentTarget.value)}
          onKeyDown={(e): void => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSave();
            }
          }}
        />
        <input
          type="text"
          class="xpath-drawer-input"
          data-testid="xpath-lib-desc"
          placeholder="Optional description"
          value={description}
          onInput={(e): void => setDescription(e.currentTarget.value)}
        />
        <div class="xpath-drawer-save-row">
          <select
            class="xpath-drawer-select"
            data-testid="xpath-lib-target"
            value={target}
            onChange={(e): void => setTarget(e.currentTarget.value as 'workspace' | 'user')}
          >
            <option value="workspace">Workspace</option>
            <option value="user">User</option>
          </select>
          <button
            type="button"
            class="xpath-btn xpath-btn-primary"
            data-xpath-action="save-query"
            disabled={!canSave}
            onClick={handleSave}
          >
            Save
          </button>
        </div>
      </div>
    </aside>
  );
}
