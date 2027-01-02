import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  HostToXPathMessage,
  SavedXPathQuery,
  XPathEngineMode,
  XPathEvalResponse,
  XPathScopeMode,
  XPathToHostMessage,
} from '../../shared-protocol/xpath-protocol';
import { XPathHistoryCombo } from './XPathHistoryCombo';
import { XPathLibraryDrawer } from './XPathLibraryDrawer';
import { XPathResultsTable, buildXPathCsv, buildXPathJsonText, buildXPathXml } from './XPathResultsTable';
import { ToolbarContextMenu, buildToolbarDisableTarget, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';

export { buildXPathCsv, buildXPathXml, buildXPathJsonText };

export interface XPathTransport {
  postMessage(msg: XPathToHostMessage): void;
  onMessage(handler: (msg: HostToXPathMessage) => void): () => void;
}

export function XPathPanelApp({ transport }: { transport: XPathTransport }): JSX.Element {
  const [expression, setExpression] = useState('');
  const [highlight, setHighlight] = useState(true);
  const [engine, setEngine] = useState<XPathEngineMode>('auto');
  const [scope, setScope] = useState<XPathScopeMode>('file');
  const [folderPath, setFolderPath] = useState('');
  const [folderGlob, setFolderGlob] = useState('**/*.xml');
  const [activeFile, setActiveFile] = useState('');
  const [hasDocument, setHasDocument] = useState(false);
  const [isGrid, setIsGrid] = useState(false);
  const [result, setResult] = useState<XPathEvalResponse | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [savedQueries, setSavedQueries] = useState<SavedXPathQuery[]>([]);
  const [queriesFilePath, setQueriesFilePath] = useState('');
  const [showLibrary, setShowLibrary] = useState(false);
  const [running, setRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hiddenToolbarButtons, setHiddenToolbarButtons] = useState<string[]>([]);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const hidden = new Set(hiddenToolbarButtons);
  const menuFor = (
    label: string,
    settingKey: string,
    actionKind: 'disableSetting' | 'hideButton',
    buttonId?: string,
  ) => (ev: MouseEvent): void => {
    setToolbarMenu(buildToolbarDisableTarget(ev, label, settingKey, actionKind, buttonId));
  };

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastResultExprRef = useRef<string>('');

  useEffect(() => {
    const off = transport.onMessage((msg) => {
      if (msg.type === 'activeDocument') {
        setActiveFile(msg.fileName);
        setHasDocument(msg.hasDocument);
        setIsGrid(msg.isGrid);
      } else if (msg.type === 'evalResult') {
        const sameExpr = lastResultExprRef.current === msg.expression;
        lastResultExprRef.current = msg.expression;
        setResult(msg.result);
        setRunning(false);
        setSelectedIdx((prev) => {
          if (!sameExpr || !msg.result.success || msg.result.matches.length === 0) return 0;
          return Math.min(prev, msg.result.matches.length - 1);
        });
      } else if (msg.type === 'history') {
        setHistory(msg.items);
      } else if (msg.type === 'config') {
        setEngine(msg.engine);
        setScope(msg.scope);
        setFolderPath(msg.folderPath);
        if (msg.folderGlob) setFolderGlob(msg.folderGlob);
        if (msg.hiddenToolbarButtons) setHiddenToolbarButtons(msg.hiddenToolbarButtons);
      } else if (msg.type === 'savedQueries') {
        setSavedQueries(msg.queries);
        setQueriesFilePath(msg.queriesFilePath);
      } else if (msg.type === 'progress') {
        setRunning(msg.running);
        setProgressMsg(msg.message);
      }
    });
    transport.postMessage({ type: 'ready' });
    return off;
  }, [transport]);

  const scheduleEval = (
    nextExpr: string,
    immediate: boolean,
    engOverride?: XPathEngineMode,
    scopeOverride?: XPathScopeMode,
  ): void => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = nextExpr.trim();
    if (!trimmed) {
      lastResultExprRef.current = '';
      setResult(null);
      transport.postMessage({ type: 'clearHighlights' });
      return;
    }
    const useEng = engOverride ?? engine;
    const useScope = scopeOverride ?? scope;
    const run = (): void => {
      transport.postMessage({
        type: 'evaluate',
        expression: trimmed,
        highlight,
        engine: useEng,
        scope: useScope,
        folderGlob: useScope === 'folder' ? folderGlob : undefined,
      });
    };
    if (immediate) {
      run();
    } else if (useScope === 'file') {
      debounceRef.current = setTimeout(run, 250);
    }
  };

  const handleClear = (): void => {
    setExpression('');
    lastResultExprRef.current = '';
    setResult(null);
    setSelectedIdx(0);
    transport.postMessage({ type: 'clearHighlights' });
  };

  const matches = result?.success ? result.matches : [];
  const hasMatches = matches.length > 0;

  return (
    <div class="xpath-root" data-has-document={hasDocument ? '1' : '0'}>
      <div
        class="xpath-bar"
        role="toolbar"
        aria-label="XPath Evaluator"
        onContextMenu={menuFor('XVE XPath Panel', 'xmlVisualEditor.xpath.enabled', 'disableSetting')}
      >
        <select
          class="xpath-select"
          data-xpath-action="engine"
          aria-label="XPath engine"
          title="XPath engine (Auto uses C++ 1.0 when valid and falls back to 3.1)"
          value={engine}
          onChange={(e): void => {
            const next = e.currentTarget.value as XPathEngineMode;
            setEngine(next);
            transport.postMessage({ type: 'setEngine', engine: next });
            if (expression.trim()) scheduleEval(expression, true, next, scope);
          }}
        >
          <option value="auto">Auto</option>
          <option value="1.0">1.0</option>
          <option value="3.1">3.1</option>
        </select>

        <XPathHistoryCombo
          expression={expression}
          history={history}
          hasDocument={hasDocument}
          scope={scope}
          onChange={(val): void => {
            setExpression(val);
            scheduleEval(val, false);
          }}
          onRun={(expr): void => scheduleEval(expr, true)}
          onClear={handleClear}
        />

        <select
          class="xpath-select"
          data-xpath-action="scope"
          aria-label="XPath scope"
          title="Query scope: Active File, Open XML Tabs, or Folder"
          value={scope}
          onChange={(e): void => {
            const next = e.currentTarget.value as XPathScopeMode;
            setScope(next);
            transport.postMessage({ type: 'setScope', scope: next, folderGlob });
          }}
        >
          <option value="file">File</option>
          <option value="open">Open Tabs</option>
          <option value="folder">Folder</option>
        </select>

        {running ? (
          <button
            type="button"
            class="xpath-btn xpath-btn-danger"
            data-xpath-action="cancel"
            onClick={(): void => transport.postMessage({ type: 'cancelQuery' })}
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            class="xpath-btn xpath-btn-primary"
            data-xpath-action="run"
            title="Evaluate XPath (Enter)"
            disabled={!expression.trim()}
            onClick={(): void => scheduleEval(expression, true)}
          >
            Run
          </button>
        )}

        <button
          type="button"
          class={`xpath-btn${highlight ? ' xpath-btn-active' : ''}`}
          data-xpath-action="highlight"
          aria-pressed={highlight ? 'true' : 'false'}
          title="Highlight matches live in Text View and Grid View"
          onClick={(): void => {
            const next = !highlight;
            setHighlight(next);
            transport.postMessage({ type: 'toggleHighlight', highlight: next });
          }}
        >
          Highlight
        </button>

        {!hidden.has('xpath.library') ? (
          <button
            type="button"
            class={`xpath-btn${showLibrary ? ' xpath-btn-active' : ''}`}
            data-xpath-action="library-toggle"
            aria-pressed={showLibrary ? 'true' : 'false'}
            title="Toggle Saved XPath Query Library"
            onContextMenu={menuFor('Library Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'xpath.library')}
            onClick={(): void => setShowLibrary((v) => !v)}
          >
            Library{savedQueries.length > 0 ? ` (${savedQueries.length})` : ''}
          </button>
        ) : null}

        {!hidden.has('xpath.copyXml') ? (
          <button
            type="button"
            class="xpath-btn"
            data-xpath-action="copy-xml"
            disabled={!hasMatches}
            title="Copy matched XML snippets"
            onContextMenu={menuFor('Copy XML Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'xpath.copyXml')}
            onClick={(): void =>
              transport.postMessage({ type: 'copyResults', mode: 'xml', text: buildXPathXml(matches) })
            }
          >
            Copy XML
          </button>
        ) : null}

        {!hidden.has('xpath.copyCsv') ? (
          <button
            type="button"
            class="xpath-btn"
            data-xpath-action="copy-csv"
            disabled={!hasMatches}
            title="Copy match table as CSV"
            onContextMenu={menuFor('Copy CSV Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'xpath.copyCsv')}
            onClick={(): void =>
              transport.postMessage({ type: 'copyResults', mode: 'csv', text: buildXPathCsv(matches) })
            }
          >
            Copy CSV
          </button>
        ) : null}

        {!hidden.has('xpath.copyJson') ? (
          <button
            type="button"
            class="xpath-btn"
            data-xpath-action="copy-json"
            disabled={!hasMatches}
            title="Copy match table as JSON"
            onContextMenu={menuFor('Copy JSON Button', 'xmlVisualEditor.ui.hiddenToolbarButtons', 'hideButton', 'xpath.copyJson')}
            onClick={(): void =>
              transport.postMessage({
                type: 'copyResults',
                mode: 'json',
                text: buildXPathJsonText(matches),
              })
            }
          >
            Copy JSON
          </button>
        ) : null}

        <span class="xpath-target-pill" title={activeFile || 'No active XML file'}>
          {activeFile ? `${activeFile}${isGrid ? ' (Grid)' : ''}` : 'No XML active'}
        </span>
      </div>

      {scope === 'folder' ? (
        <div class="xpath-folder-bar" data-testid="xpath-folder-bar">
          <span class="xpath-folder-label">Folder:</span>
          <span class="xpath-folder-pill" title={folderPath || 'No folder selected'}>
            {folderPath ? folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath : 'Select folder...'}
          </span>
          <button
            type="button"
            class="xpath-btn"
            data-xpath-action="pick-folder"
            onClick={(): void => transport.postMessage({ type: 'pickFolder' })}
          >
            Browse…
          </button>
          <span class="xpath-folder-label">Glob:</span>
          <input
            type="text"
            class="xpath-glob-input"
            data-testid="xpath-folder-glob"
            value={folderGlob}
            onInput={(e): void => setFolderGlob(e.currentTarget.value)}
          />
          {progressMsg ? <span class="xpath-progress-text">{progressMsg}</span> : null}
        </div>
      ) : null}

      <div class="xpath-main">
        <div class="xpath-content">
          {result ? (
            <XPathResultsTable
              result={result}
              selectedIdx={selectedIdx}
              onSelect={(idx, m): void => {
                setSelectedIdx(idx);
                transport.postMessage({
                  type: 'jumpToMatch',
                  line: m.line,
                  column: m.column,
                  nodeId: m.nodeId,
                  attrName: m.attrName,
                  filePath: m.filePath,
                });
              }}
            />
          ) : (
            <div class="xpath-empty">
              Type an XPath 1.0 or 3.1 expression above — e.g.{' '}
              <button
                type="button"
                class="xpath-chip"
                onClick={(): void => {
                  setExpression('//*');
                  scheduleEval('//*', true);
                }}
              >
                //*
              </button>{' '}
              <button
                type="button"
                class="xpath-chip"
                onClick={(): void => {
                  setExpression('distinct-values(//region)');
                  scheduleEval('distinct-values(//region)', true);
                }}
              >
                distinct-values(//region)
              </button>{' '}
              <button
                type="button"
                class="xpath-chip"
                onClick={(): void => {
                  setExpression('count(//*)');
                  scheduleEval('count(//*)', true);
                }}
              >
                count(//*)
              </button>
            </div>
          )}
        </div>

        {showLibrary ? (
          <XPathLibraryDrawer
            queries={savedQueries}
            queriesFilePath={queriesFilePath}
            currentExpression={expression}
            currentEngine={engine}
            currentScope={scope}
            currentGlob={folderGlob}
            onRunQuery={(q): void => {
              setExpression(q.expression);
              setEngine(q.engine);
              setScope(q.scope);
              if (q.glob) setFolderGlob(q.glob);
              scheduleEval(q.expression, true, q.engine, q.scope);
            }}
            onSaveQuery={(q): void => transport.postMessage({ type: 'saveQuery', query: q })}
            onDeleteQuery={(id, source): void =>
              transport.postMessage({ type: 'deleteQuery', id, source })
            }
            onClose={(): void => setShowLibrary(false)}
          />
        ) : null}
      </div>
      <ToolbarContextMenu
        target={toolbarMenu}
        onDisable={(payload) => transport.postMessage({ type: 'disableFeature', payload })}
        onOpenSettings={(query) => transport.postMessage({ type: 'openSettings', query })}
        onClose={() => setToolbarMenu(null)}
      />
    </div>
  );
}
