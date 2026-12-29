import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  HostToXPathMessage,
  XPathEvalResponse,
  XPathMatchItem,
  XPathToHostMessage,
} from '../../shared-protocol/xpath-protocol';

export interface XPathTransport {
  postMessage(msg: XPathToHostMessage): void;
  onMessage(handler: (msg: HostToXPathMessage) => void): () => void;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildXPathCsv(matches: readonly XPathMatchItem[]): string {
  const header = 'Index,Line,Kind,XPath,Value';
  const rows = matches.map((m, idx) =>
    [idx + 1, m.line, m.kind, escapeCsvCell(m.xpath), escapeCsvCell(m.value)].join(','),
  );
  return [header, ...rows].join('\n');
}

export function buildXPathXml(matches: readonly XPathMatchItem[]): string {
  return matches.map((m) => m.xmlSnippet || m.value).join('\n');
}

export function XPathPanelApp({ transport }: { transport: XPathTransport }): JSX.Element {
  const [expression, setExpression] = useState('');
  const [highlight, setHighlight] = useState(true);
  const [activeFile, setActiveFile] = useState('');
  const [hasDocument, setHasDocument] = useState(false);
  const [isGrid, setIsGrid] = useState(false);
  const [result, setResult] = useState<XPathEvalResponse | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [historyCursor, setHistoryCursor] = useState(-1);
  const [historyFilter, setHistoryFilter] = useState('');

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const comboRef = useRef<HTMLDivElement>(null);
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
        setSelectedIdx((prev) => {
          if (!sameExpr || !msg.result.success || msg.result.matches.length === 0) return 0;
          return Math.min(prev, msg.result.matches.length - 1);
        });
      } else if (msg.type === 'history') {
        setHistory(msg.items);
      }
    });
    transport.postMessage({ type: 'ready' });
    return off;
  }, [transport]);

  useEffect(() => {
    const onDown = (ev: MouseEvent): void => {
      if (comboRef.current && !comboRef.current.contains(ev.target as Node)) {
        setShowHistory(false);
        setHistoryCursor(-1);
      }
    };
    window.addEventListener('mousedown', onDown, true);
    return (): void => window.removeEventListener('mousedown', onDown, true);
  }, []);

  const scheduleEval = (nextExpr: string, immediate: boolean): void => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = nextExpr.trim();
    if (!trimmed) {
      lastResultExprRef.current = '';
      setResult(null);
      transport.postMessage({ type: 'clearHighlights' });
      return;
    }
    const run = (): void => {
      transport.postMessage({ type: 'evaluate', expression: trimmed, highlight });
    };
    if (immediate) {
      run();
    } else {
      debounceRef.current = setTimeout(run, 250);
    }
  };

  const handleClear = (): void => {
    setExpression('');
    setHistoryFilter('');
    setHistoryCursor(-1);
    setShowHistory(false);
    lastResultExprRef.current = '';
    setResult(null);
    setSelectedIdx(0);
    transport.postMessage({ type: 'clearHighlights' });
    inputRef.current?.focus();
  };

  const needle = historyFilter.trim().toLowerCase();
  const filteredHistory = needle
    ? history.filter((h) => h.toLowerCase().includes(needle))
    : history;

  const pickHistoryItem = (item: string, closeMenu: boolean): void => {
    setExpression(item);
    if (closeMenu) {
      setShowHistory(false);
      setHistoryCursor(-1);
      setHistoryFilter(item);
    }
    scheduleEval(item, closeMenu);
  };

  const matches = result?.success ? result.matches : [];
  const hasMatches = matches.length > 0;

  return (
    <div class="xpath-root" data-has-document={hasDocument ? '1' : '0'}>
      <div class="xpath-bar" role="toolbar" aria-label="XPath Evaluator">
        <div class="xpath-combo" ref={comboRef}>
          <div class="xpath-input-wrap">
            <span class="xpath-prefix" title="XPath 1.0 Expression">
              XPath
            </span>
            <input
              ref={inputRef}
              id="xpathInput"
              type="text"
              class="xpath-input"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showHistory && filteredHistory.length > 0 ? 'true' : 'false'}
              placeholder={
                hasDocument
                  ? 'Enter XPath 1.0 (e.g. //regular[@locationId] or count(//*)) — \u2191/\u2193 for history'
                  : 'Open an XML file to evaluate XPath...'
              }
              value={expression}
              aria-label="XPath expression"
              onInput={(e): void => {
                const val = e.currentTarget.value;
                setExpression(val);
                setHistoryFilter(val);
                setHistoryCursor(-1);
                if (history.length > 0) setShowHistory(true);
                scheduleEval(val, false);
              }}
              onKeyDown={(e): void => {
                if (e.key === 'ArrowDown') {
                  if (filteredHistory.length === 0) return;
                  e.preventDefault();
                  const nextIdx =
                    !showHistory || historyCursor < 0
                      ? 0
                      : (historyCursor + 1) % filteredHistory.length;
                  setShowHistory(true);
                  setHistoryCursor(nextIdx);
                  pickHistoryItem(filteredHistory[nextIdx], false);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  if (filteredHistory.length === 0) return;
                  e.preventDefault();
                  const nextIdx =
                    !showHistory || historyCursor <= 0
                      ? filteredHistory.length - 1
                      : historyCursor - 1;
                  setShowHistory(true);
                  setHistoryCursor(nextIdx);
                  pickHistoryItem(filteredHistory[nextIdx], false);
                  return;
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (showHistory && historyCursor >= 0 && historyCursor < filteredHistory.length) {
                    pickHistoryItem(filteredHistory[historyCursor], true);
                  } else {
                    setShowHistory(false);
                    setHistoryCursor(-1);
                    scheduleEval(expression, true);
                  }
                  return;
                }
                if (e.key === 'Escape') {
                  if (showHistory) {
                    setShowHistory(false);
                    setHistoryCursor(-1);
                  } else {
                    handleClear();
                  }
                }
              }}
            />
            {expression ? (
              <button
                type="button"
                class="xpath-clear-btn"
                title="Clear XPath and highlights"
                onClick={handleClear}
              >
                {'\u00d7'}
              </button>
            ) : null}
            <button
              type="button"
              class="xpath-combo-toggle"
              data-xpath-action="history-toggle"
              aria-label="Show XPath query history"
              title={
                history.length > 0
                  ? `Recent XPath queries (${history.length}) — or use \u2191/\u2193`
                  : 'No recent XPath queries yet'
              }
              disabled={history.length === 0}
              onClick={(): void => {
                setShowHistory((prev) => {
                  const next = !prev;
                  if (next) {
                    setHistoryFilter('');
                    setHistoryCursor(-1);
                    inputRef.current?.focus();
                  }
                  return next;
                });
              }}
            >
              {'\u25be'}
            </button>
          </div>
          {showHistory && filteredHistory.length > 0 ? (
            <div class="xpath-history-menu" role="listbox" aria-label="XPath query history">
              {filteredHistory.map((item, idx) => (
                <button
                  key={item}
                  type="button"
                  role="option"
                  aria-selected={idx === historyCursor ? 'true' : 'false'}
                  data-history-idx={idx}
                  class={`xpath-history-item${idx === historyCursor ? ' active' : ''}`}
                  onMouseDown={(ev): void => ev.preventDefault()}
                  onClick={(): void => pickHistoryItem(item, true)}
                >
                  {item}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          class="xpath-btn xpath-btn-primary"
          data-xpath-action="run"
          title="Evaluate XPath (Enter)"
          disabled={!expression.trim()}
          onClick={(): void => {
            setShowHistory(false);
            scheduleEval(expression, true);
          }}
        >
          Run
        </button>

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

        <button
          type="button"
          class="xpath-btn"
          data-xpath-action="copy-xml"
          disabled={!hasMatches}
          title="Copy matched XML snippets"
          onClick={(): void =>
            transport.postMessage({
              type: 'copyResults',
              mode: 'xml',
              text: buildXPathXml(matches),
            })
          }
        >
          Copy XML
        </button>

        <button
          type="button"
          class="xpath-btn"
          data-xpath-action="copy-csv"
          disabled={!hasMatches}
          title="Copy match table as CSV"
          onClick={(): void =>
            transport.postMessage({
              type: 'copyResults',
              mode: 'csv',
              text: buildXPathCsv(matches),
            })
          }
        >
          Copy CSV
        </button>

        <span class="xpath-target-pill" title={activeFile || 'No active XML file'}>
          {activeFile ? `${activeFile}${isGrid ? ' (Grid)' : ''}` : 'No XML active'}
        </span>
      </div>

      {result && !result.success ? (
        <div class="xpath-status xpath-status-error" role="alert">
          {result.error}
        </div>
      ) : null}

      {result?.success && result.resultType !== 'nodeset' ? (
        <div class="xpath-scalar-card" data-result-type={result.resultType}>
          <span class="xpath-scalar-type">{result.resultType}</span>
          <code class="xpath-scalar-value">{result.scalarValue}</code>
        </div>
      ) : null}

      {result?.success && result.resultType === 'nodeset' ? (
        <div class="xpath-results-wrap">
          <div class="xpath-summary">
            <span>
              {result.totalMatches} match{result.totalMatches === 1 ? '' : 'es'}
              {result.truncated ? ` (showing first ${matches.length})` : ''}
            </span>
          </div>
          {matches.length === 0 ? (
            <div class="xpath-empty">No nodes matched this XPath expression.</div>
          ) : (
            <table class="xpath-table">
              <thead>
                <tr>
                  <th class="col-idx">#</th>
                  <th class="col-line">Line</th>
                  <th class="col-kind">Kind</th>
                  <th class="col-path">XPath</th>
                  <th class="col-val">Value</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m, idx) => (
                  <tr
                    key={`${m.xpath}-${idx}`}
                    class={`xpath-row${idx === selectedIdx ? ' selected' : ''}`}
                    data-match-idx={idx}
                    onClick={(): void => {
                      setSelectedIdx(idx);
                      transport.postMessage({
                        type: 'jumpToMatch',
                        line: m.line,
                        column: m.column,
                        nodeId: m.nodeId,
                        attrName: m.attrName,
                      });
                    }}
                  >
                    <td class="col-idx">{idx + 1}</td>
                    <td class="col-line">{m.line}</td>
                    <td class="col-kind">
                      <span class={`kind-badge kind-${m.kind}`}>{m.kind}</span>
                    </td>
                    <td class="col-path" title={m.xpath}>
                      {m.xpath}
                    </td>
                    <td class="col-val" title={m.value}>
                      {m.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {!result ? (
        <div class="xpath-empty">
          Type an XPath 1.0 expression above — e.g.{' '}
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
              setExpression('//@*');
              scheduleEval('//@*', true);
            }}
          >
            //@*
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
      ) : null}
    </div>
  );
}
