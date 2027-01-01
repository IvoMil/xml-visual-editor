import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { XPathScopeMode } from '../../shared-protocol/xpath-protocol';

export interface XPathHistoryComboProps {
  expression: string;
  history: readonly string[];
  hasDocument: boolean;
  scope: XPathScopeMode;
  onChange: (value: string) => void;
  onRun: (expr: string) => void;
  onClear: () => void;
}

export function XPathHistoryCombo({
  expression,
  history,
  hasDocument,
  scope,
  onChange,
  onRun,
  onClear,
}: XPathHistoryComboProps): JSX.Element {
  const [showHistory, setShowHistory] = useState(false);
  const [historyCursor, setHistoryCursor] = useState(-1);
  const [historyFilter, setHistoryFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const comboRef = useRef<HTMLDivElement>(null);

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

  const needle = historyFilter.trim().toLowerCase();
  const filteredHistory = needle
    ? history.filter((h) => h.toLowerCase().includes(needle))
    : history;

  const pickHistoryItem = (item: string, closeMenu: boolean): void => {
    onChange(item);
    if (closeMenu) {
      setShowHistory(false);
      setHistoryCursor(-1);
      setHistoryFilter(item);
      onRun(item);
    }
  };

  return (
    <div class="xpath-combo" ref={comboRef}>
      <div class="xpath-input-wrap">
        <span class="xpath-prefix" title="XPath Expression">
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
            hasDocument || scope === 'folder'
              ? 'Enter XPath 1.0 / 3.1 (e.g. //regular[matches(@locationId, "^A")]) — \u2191/\u2193 history'
              : 'Open an XML file to evaluate XPath...'
          }
          value={expression}
          aria-label="XPath expression"
          onInput={(e): void => {
            const val = e.currentTarget.value;
            onChange(val);
            setHistoryFilter(val);
            setHistoryCursor(-1);
            if (history.length > 0) setShowHistory(true);
          }}
          onKeyDown={(e): void => {
            if (e.key === 'ArrowDown') {
              if (filteredHistory.length === 0) return;
              e.preventDefault();
              const nextIdx =
                !showHistory || historyCursor < 0 ? 0 : (historyCursor + 1) % filteredHistory.length;
              setShowHistory(true);
              setHistoryCursor(nextIdx);
              pickHistoryItem(filteredHistory[nextIdx], false);
              return;
            }
            if (e.key === 'ArrowUp') {
              if (filteredHistory.length === 0) return;
              e.preventDefault();
              const nextIdx =
                !showHistory || historyCursor <= 0 ? filteredHistory.length - 1 : historyCursor - 1;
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
                onRun(expression);
              }
              return;
            }
            if (e.key === 'Escape') {
              if (showHistory) {
                setShowHistory(false);
                setHistoryCursor(-1);
              } else {
                onClear();
                inputRef.current?.focus();
              }
            }
          }}
        />
        {expression ? (
          <button
            type="button"
            class="xpath-clear-btn"
            title="Clear XPath and highlights"
            onClick={(): void => {
              setHistoryFilter('');
              setHistoryCursor(-1);
              setShowHistory(false);
              onClear();
              inputRef.current?.focus();
            }}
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
  );
}
