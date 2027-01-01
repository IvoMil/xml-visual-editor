import { JSX } from 'preact';
import { XPathEvalResponse, XPathMatchItem } from '../../shared-protocol/xpath-protocol';

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildXPathCsv(matches: readonly XPathMatchItem[]): string {
  const hasFiles = matches.some((m) => Boolean(m.relativePath));
  const header = hasFiles ? 'Index,File,Line,Kind,XPath,Value' : 'Index,Line,Kind,XPath,Value';
  const rows = matches.map((m, idx) =>
    hasFiles
      ? [
          idx + 1,
          escapeCsvCell(m.relativePath ?? ''),
          m.line,
          m.kind,
          escapeCsvCell(m.xpath),
          escapeCsvCell(m.value),
        ].join(',')
      : [idx + 1, m.line, m.kind, escapeCsvCell(m.xpath), escapeCsvCell(m.value)].join(','),
  );
  return [header, ...rows].join('\n');
}

export function buildXPathXml(matches: readonly XPathMatchItem[]): string {
  return matches.map((m) => m.xmlSnippet || m.value).join('\n');
}

export function buildXPathJsonText(matches: readonly XPathMatchItem[]): string {
  return `${JSON.stringify(
    matches.map((m, idx) => ({
      index: idx + 1,
      ...(m.relativePath ? { file: m.relativePath } : {}),
      line: m.line,
      column: m.column,
      kind: m.kind,
      xpath: m.xpath,
      value: m.value,
    })),
    null,
    2,
  )}\n`;
}

export interface XPathResultsTableProps {
  result: XPathEvalResponse;
  selectedIdx: number;
  onSelect: (idx: number, match: XPathMatchItem) => void;
}

export function XPathResultsTable({
  result,
  selectedIdx,
  onSelect,
}: XPathResultsTableProps): JSX.Element {
  if (!result.success) {
    return (
      <div class="xpath-status xpath-status-error" role="alert">
        {result.error}
      </div>
    );
  }

  if (result.resultType !== 'nodeset') {
    return (
      <div class="xpath-scalar-card" data-result-type={result.resultType}>
        <span class="xpath-scalar-type">{result.resultType}</span>
        <code class="xpath-scalar-value">{result.scalarValue}</code>
        {result.engineUsed ? (
          <span class="xpath-engine-badge" data-engine-used={result.engineUsed}>
            XPath {result.engineUsed}
          </span>
        ) : null}
      </div>
    );
  }

  const matches = result.matches;
  const isMultiFile =
    result.scopeUsed === 'open' ||
    result.scopeUsed === 'folder' ||
    matches.some((m) => Boolean(m.relativePath));

  return (
    <div class="xpath-results-wrap">
      <div class="xpath-summary">
        <span>
          {result.totalMatches} match{result.totalMatches === 1 ? '' : 'es'}
          {result.truncated ? ` (showing first ${matches.length})` : ''}
        </span>
        {result.engineUsed ? (
          <span class="xpath-engine-badge" data-engine-used={result.engineUsed}>
            XPath {result.engineUsed}
          </span>
        ) : null}
        {typeof result.filesScanned === 'number' && isMultiFile ? (
          <span class="xpath-scope-summary">
            {result.filesMatched ?? 0} file{result.filesMatched === 1 ? '' : 's'} matched ·{' '}
            {result.filesScanned} scanned
            {result.skippedFiles ? ` · ${result.skippedFiles} skipped` : ''}
          </span>
        ) : null}
      </div>
      {matches.length === 0 ? (
        <div class="xpath-empty">No nodes matched this XPath expression.</div>
      ) : (
        <table class="xpath-table">
          <thead>
            <tr>
              <th class="col-idx">#</th>
              {isMultiFile ? <th class="col-file">File</th> : null}
              <th class="col-line">Line</th>
              <th class="col-kind">Kind</th>
              <th class="col-path">XPath</th>
              <th class="col-val">Value</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m, idx) => (
              <tr
                key={`${m.filePath ?? ''}-${m.xpath}-${idx}`}
                class={`xpath-row${idx === selectedIdx ? ' selected' : ''}`}
                data-match-idx={idx}
                onClick={(): void => onSelect(idx, m)}
              >
                <td class="col-idx">{idx + 1}</td>
                {isMultiFile ? (
                  <td class="col-file" title={m.filePath ?? m.relativePath ?? ''}>
                    {m.relativePath ?? ''}
                  </td>
                ) : null}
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
  );
}
