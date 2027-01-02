import type { CompareDiffItem, XmlCompareSettings } from '../shared-protocol/compare-protocol';
import { computeInlineCharDiff, type CharDiffSegment } from './compare-char-diff';

export interface CompareReportMetadata {
  leftLabel: string;
  rightLabel: string;
  leftPath: string;
  rightPath: string;
  generatedAtIso: string;
  settings?: Partial<XmlCompareSettings>;
}

function escapeCsv(val: string): string {
  if (/[",\r\n]/.test(val)) return `"${val.replace(/"/g, '""')}"`;
  return val;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSegmentsHtml(segs: readonly CharDiffSegment[], markClass: string): string {
  return segs
    .map((s) =>
      s.changed ? `<mark class="${markClass}">${escapeHtml(s.text)}</mark>` : escapeHtml(s.text),
    )
    .join('');
}

/** Exports XML semantic diff results as Excel-compatible RFC 4180 CSV with UTF-8 BOM. */
export function buildCompareCsvReport(
  meta: CompareReportMetadata,
  diffs: readonly CompareDiffItem[],
): string {
  const lines: string[] = [
    ['Diff#', 'Kind', 'NodeKind', 'XPath', 'LeftLine', 'LeftValue', 'RightLine', 'RightValue']
      .map(escapeCsv)
      .join(','),
  ];
  for (let i = 0; i < diffs.length; i++) {
    const d = diffs[i];
    lines.push(
      [
        String(i + 1),
        d.kind,
        d.nodeKind,
        d.path,
        d.leftLine > 0 ? String(d.leftLine) : '',
        d.leftValue,
        d.rightLine > 0 ? String(d.rightLine) : '',
        d.rightValue,
      ]
        .map(escapeCsv)
        .join(','),
    );
  }
  const metaLines = [
    ['# Left:', meta.leftPath].map(escapeCsv).join(','),
    ['# Right:', meta.rightPath].map(escapeCsv).join(','),
    ['# Generated:', meta.generatedAtIso].map(escapeCsv).join(','),
  ];
  return `\uFEFF${[...metaLines, ...lines].join('\r\n')}\r\n`;
}

/** Generates a standalone, offline self-contained HTML semantic diff report with inline char diffs. */
export function buildCompareHtmlReport(
  meta: CompareReportMetadata,
  diffs: readonly CompareDiffItem[],
  theme: 'light' | 'dark' = 'light',
): string {
  const modCount = diffs.filter((d) => d.kind === 'modified').length;
  const addCount = diffs.filter((d) => d.kind === 'added').length;
  const remCount = diffs.filter((d) => d.kind === 'removed').length;

  const isDark = theme === 'dark';
  const bg = isDark ? '#1e1e1e' : '#ffffff';
  const fg = isDark ? '#d4d4d4' : '#24292f';
  const panel = isDark ? '#252526' : '#f6f8fa';
  const border = isDark ? '#3c3c3c' : '#d0d7de';
  const muted = isDark ? '#9d9d9d' : '#57606a';

  const rowsHtml =
    diffs.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:24px;color:${muted}">Documents are semantically identical (0 differences).</td></tr>`
      : diffs
          .map((d, idx) => {
            let leftHtml = escapeHtml(d.leftValue || d.leftXml || '');
            let rightHtml = escapeHtml(d.rightValue || d.rightXml || '');
            if (d.kind === 'modified' && d.leftValue !== d.rightValue) {
              const segs = computeInlineCharDiff(d.leftValue, d.rightValue);
              leftHtml = renderSegmentsHtml(segs.leftSegs, 'mk-del');
              rightHtml = renderSegmentsHtml(segs.rightSegs, 'mk-ins');
            }
            return `<tr data-kind="${escapeHtml(d.kind)}">
  <td class="num">${idx + 1}</td>
  <td><span class="pill pill-${escapeHtml(d.kind)}">${escapeHtml(d.kind)}</span></td>
  <td class="mono">${escapeHtml(d.path)}</td>
  <td class="mono val">${leftHtml}${d.leftLine > 0 ? `<span class="ln">L${d.leftLine}</span>` : ''}</td>
  <td class="mono val">${rightHtml}${d.rightLine > 0 ? `<span class="ln">L${d.rightLine}</span>` : ''}</td>
</tr>`;
          })
          .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>XML Semantic Diff Report — ${escapeHtml(meta.leftLabel)} vs ${escapeHtml(meta.rightLabel)}</title>
<style>
  body { margin: 0; padding: 20px 24px; background: ${bg}; color: ${fg}; font-family: "Segoe UI", system-ui, sans-serif; font-size: 13px; }
  .hdr { background: ${panel}; border: 1px solid ${border}; border-radius: 6px; padding: 14px 16px; margin-bottom: 14px; }
  .hdr h1 { margin: 0 0 8px; font-size: 17px; }
  .meta { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 12px; color: ${muted}; }
  .meta code { color: ${fg}; font-family: Consolas, monospace; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  .stat { padding: 3px 9px; border-radius: 12px; font-size: 12px; font-weight: 600; border: 1px solid ${border}; background: ${panel}; cursor: pointer; color: ${fg}; }
  .stat.active { outline: 2px solid #007fd4; }
  .search { margin-left: auto; padding: 4px 8px; border-radius: 4px; border: 1px solid ${border}; background: ${bg}; color: ${fg}; min-width: 220px; }
  table { width: 100%; border-collapse: collapse; border: 1px solid ${border}; }
  th, td { border-bottom: 1px solid ${border}; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: ${panel}; font-weight: 600; position: sticky; top: 0; }
  .num { width: 38px; text-align: right; color: ${muted}; }
  .mono { font-family: Consolas, monospace; font-size: 12px; word-break: break-word; }
  .val { white-space: pre-wrap; }
  .ln { display: inline-block; margin-left: 6px; font-size: 10px; color: ${muted}; }
  .pill { display: inline-block; padding: 1px 7px; border-radius: 10px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
  .pill-modified { background: rgba(217,165,32,0.25); color: ${isDark ? '#f0c050' : '#8a5a00'}; }
  .pill-added { background: rgba(46,160,67,0.25); color: ${isDark ? '#56d364' : '#116329'}; }
  .pill-removed { background: rgba(248,81,73,0.25); color: ${isDark ? '#ff7b72' : '#cf222e'}; }
  mark.mk-del { background: rgba(248,81,73,0.34); color: inherit; border-radius: 2px; padding: 0 1px; }
  mark.mk-ins { background: rgba(46,160,67,0.34); color: inherit; border-radius: 2px; padding: 0 1px; }
</style>
</head>
<body>
  <div class="hdr">
    <h1>XML Semantic Diff Report</h1>
    <div class="meta">
      <span>Left:</span><code>${escapeHtml(meta.leftPath)}</code>
      <span>Right:</span><code>${escapeHtml(meta.rightPath)}</code>
      <span>Generated:</span><code>${escapeHtml(meta.generatedAtIso)}</code>
    </div>
  </div>
  <div class="bar">
    <button type="button" class="stat active" data-filter="all">All (${diffs.length})</button>
    <button type="button" class="stat" data-filter="modified">Modified (${modCount})</button>
    <button type="button" class="stat" data-filter="added">Added (${addCount})</button>
    <button type="button" class="stat" data-filter="removed">Removed (${remCount})</button>
    <input type="search" class="search" id="q" placeholder="Filter by XPath or value..." />
  </div>
  <table>
    <thead><tr><th>#</th><th>Kind</th><th>XPath</th><th>Left</th><th>Right</th></tr></thead>
    <tbody id="rows">${rowsHtml}</tbody>
  </table>
  <script>
    (function(){
      var filter = 'all';
      var q = document.getElementById('q');
      var rows = Array.prototype.slice.call(document.querySelectorAll('#rows tr[data-kind]'));
      function apply(){
        var needle = (q.value || '').toLowerCase();
        rows.forEach(function(r){
          var okKind = filter === 'all' || r.getAttribute('data-kind') === filter;
          var okText = !needle || r.textContent.toLowerCase().indexOf(needle) >= 0;
          r.style.display = (okKind && okText) ? '' : 'none';
        });
      }
      document.querySelectorAll('.stat[data-filter]').forEach(function(btn){
        btn.addEventListener('click', function(){
          filter = btn.getAttribute('data-filter');
          document.querySelectorAll('.stat[data-filter]').forEach(function(b){ b.classList.toggle('active', b === btn); });
          apply();
        });
      });
      q.addEventListener('input', apply);
    })();
  </script>
</body>
</html>`;
}
