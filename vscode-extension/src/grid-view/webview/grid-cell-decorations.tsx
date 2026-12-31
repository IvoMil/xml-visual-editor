import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  formatPickedColor,
  isCellDirty,
  parseBase64Image,
  parseColorValue,
} from '../model/grid-cell-parsers';

export { formatPickedColor, isCellDirty, parseBase64Image, parseColorValue };

export interface XPathCalculatedColumnData {
  tableKey: string;
  tableParentId: string;
  rowTagName: string;
  label: string;
  targetColName: string;
  expression: string;
  placement: 'afterRef' | 'end';
  insertAfterCol?: string;
  valuesByRowId: ReadonlyMap<string, string>;
  summaryText: string;
}

export interface GridProRenderOptions {
  dirtyKeys?: ReadonlySet<string>;
  showColorSwatches: boolean;
  showBase64Previews: boolean;
  onQuickColorEdit?: (rowNodeId: string, columnId: string | undefined, nextValue: string) => void;
  xpathCalcByTable?: ReadonlyMap<string, XPathCalculatedColumnData>;
  onEditXPathCalc?: (data: XPathCalculatedColumnData) => void;
  onPopulateXPathCalc?: (data: XPathCalculatedColumnData) => void;
  onClearXPathCalc?: (tableKey: string) => void;
}

export function GridCellValue({
  text,
  rowNodeId,
  columnId,
  readOnly,
  gridPro,
}: {
  text: string;
  rowNodeId: string;
  columnId?: string;
  readOnly?: boolean;
  gridPro?: GridProRenderOptions;
}): JSX.Element {
  const [hoverPos, setHoverPos] = useState<{ left: number; top: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => (): void => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const color = gridPro?.showColorSwatches ? parseColorValue(text) : null;
  if (color) {
    return (
      <span class="g-swatch-wrap">
        <span
          class="g-color-swatch"
          data-color-swatch="1"
          style={{ backgroundColor: color.cssColor }}
          title={readOnly ? color.cssColor : `Click to pick color (${color.cssColor})`}
          onMouseDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => ev.stopPropagation()}
        >
          {!readOnly && gridPro?.onQuickColorEdit ? (
            <input
              type="color"
              class="g-color-swatch-input"
              aria-label={`Pick color for ${text}`}
              value={color.pickerHex}
              onChange={(ev) => {
                const next = formatPickedColor(color, ev.currentTarget.value);
                gridPro.onQuickColorEdit?.(rowNodeId, columnId, next);
              }}
            />
          ) : null}
        </span>
        <span>{text}</span>
      </span>
    );
  }

  const img = gridPro?.showBase64Previews ? parseBase64Image(text) : null;
  if (img) {
    return (
      <>
        <span
          class="g-b64-badge"
          data-b64-badge="1"
          onMouseEnter={(ev) => {
            const x = Math.min(ev.clientX + 12, window.innerWidth - 350);
            const y = Math.min(ev.clientY + 12, window.innerHeight - 360);
            timerRef.current = setTimeout(() => setHoverPos({ left: Math.max(8, x), top: Math.max(8, y) }), 250);
          }}
          onMouseLeave={() => {
            if (timerRef.current) clearTimeout(timerRef.current);
            setHoverPos(null);
          }}
        >
          IMG &middot; {img.mimeLabel}
        </span>
        <span>{text.length > 36 ? `${text.slice(0, 36)}\u2026` : text}</span>
        {hoverPos ? (
          <div class="g-b64-tooltip" data-testid="b64-preview-tooltip" style={{ left: `${hoverPos.left}px`, top: `${hoverPos.top}px` }}>
            <img src={img.dataUri} alt={`Base64 ${img.mimeLabel} preview`} />
            <div class="g-b64-tooltip-cap">{img.mimeLabel} (base64)</div>
          </div>
        ) : null}
      </>
    );
  }

  return <>{text}</>;
}

export function XPathCalcHeaderCell({
  data,
  gridColumn,
  hovered,
  onHoverChange,
  onEdit,
  onPopulate,
  onClear,
}: {
  data: XPathCalculatedColumnData;
  gridColumn: string;
  hovered?: boolean;
  onHoverChange?: (hover: boolean) => void;
  onEdit?: (data: XPathCalculatedColumnData) => void;
  onPopulate?: (data: XPathCalculatedColumnData) => void;
  onClear?: (tableKey: string) => void;
}): JSX.Element {
  return (
    <span
      class={`t-cell t-th g-col-header g-xpath-calc-th${hovered ? ' g-xpath-calc-hovered' : ''}`}
      data-testid="xpath-calc-header"
      tabIndex={-1}
      title={`Calculated preview (${data.expression}) — hover for Edit / Populate actions`}
      style={{ gridColumn }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
    >
      <span class="g-col-header-label">{`fx ${data.label}`}</span>
      <span class="g-xpath-calc-actions" data-testid="xpath-calc-actions">
        {onEdit ? (
          <button
            type="button"
            class="g-xpath-calc-act"
            data-testid="xpath-calc-edit"
            title="Edit XPath expression, column name, or placement"
            onClick={(ev) => {
              ev.stopPropagation();
              onEdit(data);
            }}
          >
            Edit
          </button>
        ) : null}
        {onPopulate ? (
          <button
            type="button"
            class="g-xpath-calc-act g-xpath-calc-act-primary"
            data-testid="xpath-calc-populate"
            title={`Accept preview and populate <${data.targetColName}> into XML`}
            onClick={(ev) => {
              ev.stopPropagation();
              onPopulate(data);
            }}
          >
            Populate
          </button>
        ) : null}
        {onClear ? (
          <button
            type="button"
            class="g-xpath-calc-act"
            data-testid="xpath-calc-close"
            aria-label="Remove calculated column"
            title="Dismiss virtual preview column"
            onClick={(ev) => {
              ev.stopPropagation();
              onClear(data.tableKey);
            }}
          >
            {'\u00d7'}
          </button>
        ) : null}
      </span>
    </span>
  );
}

export function XPathCalcFooterRow({
  data,
  iconKey,
  externalGutter,
  colOffset,
  calcTrackStart,
  totalTracks,
}: {
  data: XPathCalculatedColumnData;
  iconKey: string;
  externalGutter: boolean;
  colOffset: number;
  calcTrackStart: number;
  totalTracks: number;
}): JSX.Element {
  const leadEnd = calcTrackStart;
  const calcGc = `${calcTrackStart} / ${calcTrackStart + 1}`;
  const hasTrailing = calcTrackStart < totalTracks;
  return (
    <div
      key={`xftr-${iconKey}`}
      class="g-row r-trow g-xpath-calc-footer d-0"
      data-testid="xpath-calc-footer"
      data-depth={0}
      style={{ '--depth': 0 }}
    >
      {externalGutter ? null : (
        <span class="g-indent" data-ancestor-expanded="1" style={{ gridColumn: '1 / 2' }} />
      )}
      <span class="t-cell" style={{ gridColumn: `${1 + colOffset} / ${leadEnd}` }}>
        {`fx ${data.label}: ${data.expression}`}
      </span>
      <span class="t-cell g-xpath-calc-cell" style={{ gridColumn: calcGc }}>
        {data.summaryText}
      </span>
      {hasTrailing ? (
        <span class="t-cell" style={{ gridColumn: `${calcTrackStart + 1} / -1` }} />
      ) : null}
    </div>
  );
}
