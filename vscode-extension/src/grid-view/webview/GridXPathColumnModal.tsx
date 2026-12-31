import { JSX } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import type { GridXPathPopulateResponse } from '../../shared-protocol/grid-protocol';
import type { XPathCalculatedColumnData } from './grid-cell-decorations';
import { findLastReferencedColumn } from '../model/grid-cell-parsers';

export interface XPathColumnModalTarget {
  tableParentId: string;
  rowTagName: string;
  tableKey: string;
  columns: string[];
  initialColumn?: string;
  initialExpression?: string;
  initialLabel?: string;
  initialPlacement?: 'afterRef' | 'end';
}

interface GridXPathColumnModalProps {
  target: XPathColumnModalTarget;
  lastResult: GridXPathPopulateResponse | null;
  onPreview: (expr: string, targetColSuffix: string) => void;
  onApplyVirtual: (data: XPathCalculatedColumnData) => void;
  onPopulate: (expr: string, targetColSuffix: string, insertAfterCol?: string) => void;
  onClose: () => void;
}

function formatAgg(res: GridXPathPopulateResponse): string {
  const parts: string[] = [`count=${res.rows.length}`];
  if (res.numericCount > 0) {
    const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));
    parts.push(`sum=${fmt(res.sum)}`, `avg=${fmt(res.avg)}`, `min=${fmt(res.min)}`, `max=${fmt(res.max)}`);
  }
  return parts.join(' \u00b7 ');
}

function sanitizeColumnName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'calcValue';
  const isAttr = trimmed.startsWith('@');
  const body = (isAttr ? trimmed.slice(1) : trimmed).replace(/[^0-9A-Za-z_.-]/g, '');
  if (!body || !/^[A-Za-z_]/.test(body)) return isAttr ? '@calcValue' : 'calcValue';
  return isAttr ? `@${body}` : body;
}

export function GridXPathColumnModal({
  target,
  lastResult,
  onPreview,
  onApplyVirtual,
  onPopulate,
  onClose,
}: GridXPathColumnModalProps): JSX.Element {
  const [expr, setExpr] = useState(target.initialExpression ?? '');
  const [mode, setMode] = useState<'virtual' | 'populate'>('virtual');
  const [previewName, setPreviewName] = useState(target.initialLabel ?? 'calcValue');
  const [placement, setPlacement] = useState<'afterRef' | 'end'>(target.initialPlacement ?? 'afterRef');
  const [colChoice, setColChoice] = useState(target.initialColumn ?? target.columns[0] ?? '__new__');
  const [customCol, setCustomCol] = useState(target.initialLabel ?? 'calcValue');

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return (): void => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const effectiveTargetCol =
    mode === 'virtual' ? '' : colChoice === '__new__' ? customCol.trim() : colChoice;
  const lastRefCol = findLastReferencedColumn(expr, target.columns);
  const effectiveInsertAfter = placement === 'afterRef' ? lastRefCol : undefined;
  const canApplyVirtual = Boolean(lastResult && lastResult.success && lastResult.rows.length > 0);
  const canPopulate = Boolean(expr.trim() && effectiveTargetCol);

  return (
    <div
      class="xve-sc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="XPath Calculated and Batch-Populated Column"
      data-testid="xpath-column-modal"
      onClick={onClose}
    >
      <div class="xve-sc-modal" style={{ width: '640px' }} onClick={(e) => e.stopPropagation()}>
        <header class="xve-sc-header">
          <h2 class="xve-sc-title">XPath Column &mdash; &lt;{target.rowTagName}&gt;</h2>
          <button type="button" class="xve-sc-close" aria-label="Close" onClick={onClose}>
            {'\u00d7'}
          </button>
        </header>

        <div class="xve-sc-body" style={{ gap: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ fontWeight: 600, minWidth: '84px' }}>XPath 1.0:</label>
            <input
              type="text"
              class="g-rp-input"
              style={{ flex: 1, fontFamily: 'var(--vscode-editor-font-family, Consolas, monospace)' }}
              data-testid="xpath-col-expr"
              value={expr}
              placeholder="e.g. rows * columns  or  concat('FEWS_', @id)"
              onInput={(e) => setExpr(e.currentTarget.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onPreview(expr.trim(), effectiveTargetCol);
                }
              }}
            />
            <button
              type="button"
              class="g-tb-btn"
              data-testid="xpath-col-preview-btn"
              disabled={!expr.trim()}
              onClick={() => onPreview(expr.trim(), effectiveTargetCol)}
            >
              Evaluate Preview
            </button>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', fontSize: '11px' }}>
            <span style={{ opacity: 0.75 }}>Examples:</span>
            {['rows * columns', "concat('FEWS_', @id)", 'string-length(notes)', 'normalize-space(name)'].map(
              (sample) => (
                <button
                  key={sample}
                  type="button"
                  class="g-tb-btn"
                  style={{ fontSize: '10.5px', padding: '1px 6px' }}
                  onClick={() => setExpr(sample)}
                >
                  {sample}
                </button>
              ),
            )}
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="radio" checked={mode === 'virtual'} onChange={() => setMode('virtual')} />
              <span>Virtual Preview Column (read-only)</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="radio" checked={mode === 'populate'} onChange={() => setMode('populate')} />
              <span>Populate Column (atomic edit)</span>
            </label>
          </div>

          {mode === 'virtual' ? (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={{ minWidth: '84px' }}>Column name:</label>
              <input
                type="text"
                class="g-rp-input"
                style={{ flex: 1 }}
                data-testid="xpath-col-preview-name"
                placeholder="e.g. cellCount or @code"
                value={previewName}
                onInput={(e) => {
                  setPreviewName(e.currentTarget.value);
                  setCustomCol(e.currentTarget.value);
                }}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={{ minWidth: '84px' }}>Target col:</label>
              <select
                class="g-rp-scope"
                data-testid="xpath-col-target"
                value={colChoice}
                onChange={(e) => setColChoice(e.currentTarget.value)}
              >
                {target.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__new__">+ New child element / @attr…</option>
              </select>
              {colChoice === '__new__' ? (
                <input
                  type="text"
                  class="g-rp-input"
                  data-testid="xpath-col-new-name"
                  placeholder="cellCount or @code"
                  value={customCol}
                  onInput={(e) => setCustomCol(e.currentTarget.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              ) : null}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ minWidth: '84px' }}>Place column:</label>
            <select
              class="g-rp-scope"
              data-testid="xpath-col-placement"
              value={placement}
              onChange={(e) => setPlacement(e.currentTarget.value as 'afterRef' | 'end')}
            >
              <option value="afterRef">
                {lastRefCol
                  ? `After last referenced column (${lastRefCol})`
                  : 'After last referenced column'}
              </option>
              <option value="end">At end of table</option>
            </select>
          </div>

          {lastResult ? (
            lastResult.error ? (
              <div style={{ color: 'var(--vscode-errorForeground, #f44747)', fontSize: '12px' }}>
                {lastResult.error}
              </div>
            ) : (
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 600, marginBottom: '4px' }}>
                  Preview ({formatAgg(lastResult)})
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', borderBottom: '1px solid var(--grid-border)', padding: '2px 6px' }}>Row</th>
                      {mode === 'populate' ? (
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--grid-border)', padding: '2px 6px' }}>Current</th>
                      ) : null}
                      <th style={{ textAlign: 'left', borderBottom: '1px solid var(--grid-border)', padding: '2px 6px' }}>Evaluated Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lastResult.rows.slice(0, 6).map((r, i) => (
                      <tr key={r.rowNodeId}>
                        <td style={{ padding: '2px 6px', opacity: 0.75 }}>{i + 1}</td>
                        {mode === 'populate' ? (
                          <td style={{ padding: '2px 6px', opacity: 0.8 }}>{r.currentValue}</td>
                        ) : null}
                        <td style={{ padding: '2px 6px', fontFamily: 'Consolas, monospace' }}>{r.nextValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </div>

        <footer class="xve-sc-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" class="g-tb-btn" onClick={onClose}>
            Cancel
          </button>
          {mode === 'virtual' ? (
            <button
              type="button"
              class="g-tb-btn g-rp-primary"
              data-testid="xpath-col-apply-virtual"
              disabled={!canApplyVirtual}
              onClick={() => {
                if (!lastResult) return;
                const map = new Map<string, string>();
                for (const r of lastResult.rows) map.set(r.rowNodeId, r.nextValue);
                const cleanName = previewName.trim() || expr.trim();
                onApplyVirtual({
                  tableKey: target.tableKey,
                  tableParentId: target.tableParentId,
                  rowTagName: target.rowTagName,
                  label: cleanName,
                  targetColName: sanitizeColumnName(previewName),
                  expression: expr.trim(),
                  placement,
                  insertAfterCol: effectiveInsertAfter,
                  valuesByRowId: map,
                  summaryText: formatAgg(lastResult),
                });
                onClose();
              }}
            >
              Show Virtual Column
            </button>
          ) : (
            <button
              type="button"
              class="g-tb-btn g-rp-primary"
              data-testid="xpath-col-apply-populate"
              disabled={!canPopulate}
              onClick={() => {
                onPopulate(expr.trim(), effectiveTargetCol, effectiveInsertAfter);
                onClose();
              }}
            >
              Populate Column
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
