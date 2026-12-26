import { XmlTokenColors } from '../shared/panel-utils';

/**
 * Generates the Attributes Helper Panel HTML/CSS/JS, including the 250ms delayed
 * hover annotation tooltip when the Documentation column toggle is OFF.
 */
export function getAttributesPanelHtml(colors: XmlTokenColors, fontCss: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
  <style>
    :root {
      --xve-tag-color: ${colors.tagColor};
      --xve-attr-color: ${colors.attrColor};
      --xve-attr-value-color: ${colors.attrValueColor};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      color: var(--vscode-editor-foreground);
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size, 12px);
      padding: 8px;
    }
    .element-header {
      color: var(--xve-tag-color, #4EC9B0);
      margin-bottom: 8px;
    }
    .element-header.required { font-weight: 700; }
    .empty { color: var(--vscode-descriptionForeground, #888); font-style: italic; padding: 8px 0; }
    .error-msg { color: var(--vscode-errorForeground, #f44); padding: 8px 0; }
    .info-msg { color: var(--vscode-descriptionForeground, #999); font-style: italic; padding: 8px 0; }
    table { width: 100%; border-collapse: collapse; }
    thead th {
      text-align: left; padding: 3px 4px; font-weight: 600;
      border-bottom: 1px solid var(--vscode-editorWidget-border, #555);
      color: var(--vscode-descriptionForeground, #999); font-size: 0.9em;
    }
    td {
      padding: 2px 4px; vertical-align: middle;
      border-bottom: 1px solid var(--vscode-editorWidget-border, #2a2a2a);
    }
    tr:hover { background: var(--vscode-list-hoverBackground, #2a2d2e); }
    .req-ind-set { color: #8ddb8f; font-size: 14px; cursor: default; }
    .req-ind-unset { color: #f44747; font-size: 14px; cursor: default; }
    .opt-ind { color: var(--vscode-descriptionForeground, #888); font-size: 14px; cursor: default; }
    .attr-name { font-family: var(--vscode-editor-font-family, monospace); color: var(--xve-attr-color, #9CDCFE); }
    .attr-name.req { font-weight: 700; }
    .attr-name.unsatisfied { color: var(--vscode-editorWarning-foreground, #cca700); }
    .fixed-icon { font-size: 12px; margin-left: 2px; }
    .fixed-value { color: var(--xve-attr-value-color); font-style: italic; }
    tr.focused-attr {
      background: var(--vscode-list-activeSelectionBackground, #094771);
      color: var(--vscode-list-activeSelectionForeground, #fff);
    }
    .attr-type { color: var(--vscode-descriptionForeground, #999); font-style: italic; }
    .attr-value input, .attr-value select {
      width: 100%;
      background: var(--vscode-input-background, #3c3c3c);
      color: var(--xve-attr-value-color);
      border: 1px solid var(--vscode-input-border, transparent);
      padding: 1px 4px;
      font-family: var(--vscode-editor-font-family, monospace);
      outline: none;
    }
    .attr-value input:focus, .attr-value select:focus {
      border-color: var(--vscode-focusBorder, #007acc);
    }
    .legend { margin-top: 6px; font-size: 10px; color: var(--vscode-descriptionForeground, #888); }
    .attr-doc { color: var(--vscode-descriptionForeground, #999); font-style: italic; }
    tr.focused-attr .attr-type, tr.focused-attr .attr-doc {
      color: var(--vscode-list-activeSelectionForeground, #fff);
    }
    .warning-icon { font-size: 14px; vertical-align: middle; cursor: default; }
    .doc-indicator {
      display: inline-block; width: 12px; height: 12px; line-height: 12px;
      font-size: 8px; font-weight: 700; font-style: normal;
      text-align: center; border-radius: 50%; margin-left: 3px; vertical-align: middle;
      background: var(--vscode-textLink-foreground, #3794ff); color: #fff; cursor: default;
      opacity: 0.7;
    }
    .doc-tooltip {
      display: none; position: fixed; z-index: 100; max-width: 320px; padding: 6px 9px;
      background: var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background, #252526));
      color: var(--vscode-editorHoverWidget-foreground, var(--vscode-editor-foreground, #ccc));
      border: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-editorWidget-border, #454545));
      border-radius: 3px; box-shadow: 0 3px 10px rgba(0,0,0,0.35);
      font-size: 11.5px; line-height: 1.4; white-space: pre-wrap; word-break: break-word;
      pointer-events: none;
    }
    .doc-tooltip.visible { display: block; }
    .doc-tooltip-title { font-weight: 600; margin-bottom: 3px; color: var(--xve-attr-color, #9CDCFE); }
  </style>
  <style>${fontCss}</style>
</head>
<body>
  <div id="header" class="element-header"></div>
  <div id="content">
    <p class="empty">Move the cursor into an XML element to see its attributes.</p>
  </div>
  <div id="docTooltip" class="doc-tooltip" role="tooltip"></div>
  <script>
    const vscode = acquireVsCodeApi();

    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    var lastElementName = null;
    var lastAttributes = null;
    var lastMinOccurs = 1;
    var lastReadOnly = false;
    var docColumnVisible = true;

    var DOC_HOVER_DELAY_MS = 250;
    var docHoverTimer = null;
    var docHoverRow = null;
    var docHoverX = 0;
    var docHoverY = 0;

    function hideDocTooltip() {
      if (docHoverTimer) { clearTimeout(docHoverTimer); docHoverTimer = null; }
      docHoverRow = null;
      var tip = document.getElementById('docTooltip');
      if (tip) tip.classList.remove('visible');
    }

    function showDocTooltip(row, x, y) {
      if (docColumnVisible) return;
      var docText = row && row.dataset ? (row.dataset.doc || '').trim() : '';
      if (!docText) return;
      var tip = document.getElementById('docTooltip');
      if (!tip) return;
      var label = row.dataset.attrLabel || 'attribute';
      tip.textContent = '';
      var titleEl = document.createElement('div');
      titleEl.className = 'doc-tooltip-title';
      titleEl.textContent = label;
      var bodyEl = document.createElement('div');
      bodyEl.textContent = docText;
      tip.appendChild(titleEl);
      tip.appendChild(bodyEl);
      tip.style.left = '-9999px';
      tip.style.top = '-9999px';
      tip.classList.add('visible');
      var rect = tip.getBoundingClientRect();
      var left = Math.min(Math.max(6, x + 12), Math.max(6, window.innerWidth - rect.width - 8));
      var top = y + 16;
      if (top + rect.height + 8 > window.innerHeight) {
        top = Math.max(6, y - rect.height - 10);
      }
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }

    function renderAttributes(elementName, attributes, minOccurs, readOnly) {
      hideDocTooltip();
      lastElementName = elementName;
      lastAttributes = attributes;
      lastMinOccurs = minOccurs;
      lastReadOnly = !!readOnly;
      const header = document.getElementById('header');
      const missingRequired = (attributes || []).filter(a => a.use === 'required' && !a.is_set);
      const warningIcon = missingRequired.length > 0
        ? ' <span class="warning-icon" title="Missing required: ' + missingRequired.map(a => esc(a.name)).join(', ') + '">\\u26A0\\uFE0F</span>'
        : '';
      header.innerHTML = esc('<' + elementName + '>') + warningIcon;
      header.className = 'element-header' + (minOccurs >= 1 ? ' required' : '');

      const content = document.getElementById('content');
      if (!attributes || attributes.length === 0) {
        content.innerHTML = '<p class="empty">No attributes defined for this element.</p>';
        return;
      }

      var state = vscode.getState() || {};
      var showType = state.typeVisible !== false;
      var showDoc = state.docVisible !== false;
      docColumnVisible = showDoc;
      let html = '<table><thead><tr>'
        + '<th style="width:18px" title="required / optional"></th>'
        + '<th>Name</th><th style="width:16px;padding:0"></th><th>Value</th>'
        + (showType ? '<th>Type</th>' : '')
        + (showDoc ? '<th>Doc</th>' : '')
        + '</tr></thead><tbody>';

      for (const attr of attributes) {
        const ind = attr.use === 'required'
          ? (attr.is_set
            ? '<span class="req-ind-set" title="Required (set)">\\u25CF</span>'
            : '<span class="req-ind-unset" title="Required (not set)">\\u25CF</span>')
          : '<span class="opt-ind" title="Optional">\\u25CB</span>';

        const nameClass = attr.use === 'required'
          ? (attr.is_set ? 'attr-name req' : 'attr-name req unsatisfied')
          : 'attr-name';

        const fixedIcon = attr.fixed_value
          ? ' <span class="fixed-icon" title="Fixed: ' + esc(attr.fixed_value) + '">\\uD83D\\uDD12</span>'
          : '';
        const typeText = esc(attr.type_name || '');

        let curVal;
        let inputPlaceholder;
        if (attr.current_value != null && attr.current_value !== '') {
          curVal = String(attr.current_value);
          inputPlaceholder = '';
        } else if (attr.default_value != null && attr.default_value !== '') {
          curVal = '';
          inputPlaceholder = esc(String(attr.default_value)) + ' (default)';
        } else {
          curVal = '';
          inputPlaceholder = attr.is_set ? '' : '(not set)';
        }

        let valCell;
        if (lastReadOnly) {
          const roText = curVal || attr.fixed_value || attr.default_value || '';
          valCell = roText ? '<span class="fixed-value">' + esc(roText) + '</span>' : '<span class="attr-type">\\u2014</span>';
        } else if (attr.fixed_value) {
          valCell = '<span class="fixed-value">' + esc(attr.fixed_value) + '</span>';
        } else if (attr.enum_values && attr.enum_values.length > 0) {
          valCell = '<select data-attr="' + esc(attr.name) + '" onchange="onChange(this)">';
          if (!attr.is_set) {
            const defLabel = (attr.default_value != null && attr.default_value !== '')
              ? '(default: ' + esc(String(attr.default_value)) + ')'
              : '(not set)';
            valCell += '<option value="">' + defLabel + '</option>';
          }
          for (const ev of attr.enum_values) {
            const sel = (attr.is_set && ev === curVal) ? ' selected' : '';
            valCell += '<option value="' + esc(ev) + '"' + sel + '>' + esc(ev) + '</option>';
          }
          valCell += '</select>';
        } else {
          valCell = '<input type="text" data-attr="' + esc(attr.name) + '" value="'
            + esc(curVal) + '" placeholder="' + inputPlaceholder + '" onchange="onChange(this)">';
        }

        var docText = attr.documentation ? esc(attr.documentation) : '';
        var rowTitle = (showDoc && attr.documentation) ? ' title="' + docText + '"' : '';
        var docAttr = docText ? ' data-doc="' + docText + '" data-attr-label="@' + esc(attr.name) + '"' : '';
        var docInd = attr.documentation ? '<span class="doc-indicator">i</span>' : '';
        html += '<tr class="attr-row"' + rowTitle + docAttr + '><td>' + ind + '</td>'
          + '<td class="' + nameClass + '">' + esc(attr.name) + fixedIcon + '</td>'
          + '<td style="padding:0;text-align:center">' + docInd + '</td>'
          + '<td class="attr-value">' + valCell + '</td>'
          + (showType ? '<td class="attr-type">' + typeText + '</td>' : '')
          + (showDoc ? '<td class="attr-doc">' + docText + '</td>' : '')
          + '</tr>';
      }

      html += '</tbody></table>';
      html += '<p class="legend">\\u25CF required \\u00A0\\u00A0 \\u25CB optional</p>';
      content.innerHTML = html;
    }

    function onChange(el) {
      vscode.postMessage({ type: 'updateAttribute', name: el.dataset.attr, value: el.value });
    }

    document.addEventListener('mouseover', function(e) {
      if (docColumnVisible) { hideDocTooltip(); return; }
      var row = e.target.closest('tr.attr-row');
      if (row === docHoverRow) return;
      hideDocTooltip();
      if (!row || !row.dataset.doc || !row.dataset.doc.trim()) return;
      docHoverRow = row;
      docHoverX = e.clientX;
      docHoverY = e.clientY;
      docHoverTimer = setTimeout(function() {
        docHoverTimer = null;
        if (docHoverRow === row) showDocTooltip(row, docHoverX, docHoverY);
      }, DOC_HOVER_DELAY_MS);
    });
    document.addEventListener('mousemove', function(e) { docHoverX = e.clientX; docHoverY = e.clientY; });
    document.addEventListener('mouseout', function(e) {
      if (!docHoverRow) return;
      var related = e.relatedTarget;
      if (related && docHoverRow.contains(related)) return;
      hideDocTooltip();
    });
    document.addEventListener('mousedown', hideDocTooltip);
    window.addEventListener('scroll', hideDocTooltip, true);

    window.addEventListener('message', event => {
      const msg = event.data;
      if (msg.type === 'updateAttributes') {
        renderAttributes(msg.elementName, msg.attributes, msg.minOccurs, msg.readOnly);
        if ((msg.cursorContext === 'C' || msg.cursorContext === 'D') && msg.currentAttribute) {
          setTimeout(() => {
            const rows = document.querySelectorAll('tbody tr');
            for (const row of rows) {
              const input = row.querySelector('[data-attr]');
              if (input && input.dataset.attr === msg.currentAttribute) {
                row.classList.add('focused-attr');
                row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                break;
              }
            }
          }, 50);
        }
      } else if (msg.type === 'clear') {
        hideDocTooltip();
        document.getElementById('header').textContent = '';
        document.getElementById('content').innerHTML =
          '<p class="empty">Move the cursor into an XML element to see its attributes.</p>';
      } else if (msg.type === 'loading') {
        hideDocTooltip();
        document.getElementById('header').textContent = '';
        document.getElementById('content').innerHTML =
          '<p class="info-msg">' + esc(msg.message) + '</p>';
      } else if (msg.type === 'info') {
        document.getElementById('content').innerHTML =
          '<p class="info-msg">' + esc(msg.message) + '</p>';
      } else if (msg.type === 'error') {
        document.getElementById('content').innerHTML =
          '<p class="error-msg">Error: ' + esc(msg.message) + '</p>';
      } else if (msg.type === 'updateColors') {
        document.documentElement.style.setProperty('--xve-tag-color', msg.tagColor);
        document.documentElement.style.setProperty('--xve-attr-color', msg.attrColor);
        if (msg.attrValueColor) {
          document.documentElement.style.setProperty('--xve-attr-value-color', msg.attrValueColor);
        }
      } else if (msg.type === 'toggleTypeColumn') {
        var st = vscode.getState() || {};
        st.typeVisible = st.typeVisible === false ? true : false;
        vscode.setState(st);
        if (lastElementName && lastAttributes != null) {
          renderAttributes(lastElementName, lastAttributes, lastMinOccurs, lastReadOnly);
        }
      } else if (msg.type === 'toggleDocColumn') {
        var st = vscode.getState() || {};
        st.docVisible = st.docVisible === false ? true : false;
        vscode.setState(st);
        if (lastElementName && lastAttributes != null) {
          renderAttributes(lastElementName, lastAttributes, lastMinOccurs, lastReadOnly);
        }
      }
    });
  </script>
</body>
</html>`;
}
