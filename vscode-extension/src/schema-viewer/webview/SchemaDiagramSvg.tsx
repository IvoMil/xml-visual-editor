import { JSX } from 'preact';
import {
  AttributesLayoutNode,
  CompositorLayoutNode,
  ElementLayoutNode,
  SchemaLayoutResult,
  TypeEnclosureRect,
} from '../model/schema-layout';
import { formatAttrColumns } from '../xsd-html-svg';

interface SchemaDiagramSvgProps {
  layout: SchemaLayoutResult;
  selectedNodeId: string | null;
  highlightedIds: ReadonlySet<string>;
  zoom: number;
  onSelectElement: (nodeId: string) => void;
  onToggleElement: (nodeId: string) => void;
  onToggleCompositor: (compositorId: string) => void;
  svgRef?: (el: SVGSVGElement | null) => void;
}

function truncateText(text: string, maxWidthPx: number): string {
  const maxChars = Math.max(8, Math.floor((maxWidthPx - 20) / 6.7));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}\u2026`;
}

function renderEnclosure(enc: TypeEnclosureRect): JSX.Element {
  return (
    <g key={enc.id} class="sv-enclosure" data-enclosure-label={enc.label}>
      <rect
        class="sv-enclosure-rect"
        x={enc.x}
        y={enc.y}
        width={enc.width}
        height={enc.height}
        stroke-dasharray="7 4"
      />
      <text class="sv-enclosure-label" x={enc.x + 8} y={enc.y + 15}>
        {enc.label}
      </text>
    </g>
  );
}

function renderSimpleContentGlyph(x: number, y: number): JSX.Element {
  // Authentic XMLSpy tiny 3-line simple-content indicator in top-left of leaf boxes
  return (
    <g class="sv-simple-glyph" transform={`translate(${x + 3}, ${y + 3})`}>
      <line x1="0" y1="0.5" x2="6" y2="0.5" />
      <line x1="0" y1="2.5" x2="4.5" y2="2.5" />
      <line x1="0" y1="4.5" x2="5.5" y2="4.5" />
    </g>
  );
}

function renderToggleButton(
  x: number,
  y: number,
  isExpanded: boolean,
  action: 'toggle-element' | 'toggle-compositor',
  targetId: string,
): JSX.Element {
  const size = 10;
  const top = y - size / 2;
  return (
    <g
      class="sv-toggle-btn"
      data-action={action}
      data-target-id={targetId}
      data-expanded={String(isExpanded)}
      role="button"
      tabIndex={0}
      aria-label={isExpanded ? 'Collapse' : 'Expand'}
    >
      <rect class="sv-toggle-box" x={x} y={top} width={size} height={size} />
      <line class="sv-toggle-glyph" x1={x + 2.5} y1={y} x2={x + size - 2.5} y2={y} />
      {isExpanded ? null : (
        <line
          class="sv-toggle-glyph"
          x1={x + size / 2}
          y1={top + 2.5}
          x2={x + size / 2}
          y2={top + size - 2.5}
        />
      )}
    </g>
  );
}

function renderCompositorGlyph(c: CompositorLayoutNode): JSX.Element {
  const cx = c.x + c.width / 2;
  const cy = c.y + c.height / 2;
  const l = c.x + 5;
  const r = c.x + c.width - 5;

  if (c.compositorKind === 'group') {
    return (
      <text class="sv-comp-group-label" x={c.x + 8} y={cy + 3.5}>
        {truncateText(c.label ?? 'group', c.width - 6)}
      </text>
    );
  }

  if (c.compositorKind === 'choice') {
    // XMLSpy branching choice switch icon
    return (
      <g class="sv-comp-symbol">
        <line x1={l} y1={cy} x2={cx - 4} y2={cy} />
        <line x1={cx - 4} y1={cy} x2={cx + 3} y2={cy - 4.5} />
        <line x1={cx + 3} y1={cy - 4.5} x2={r} y2={cy - 4.5} />
        <line x1={cx - 4} y1={cy} x2={cx + 3} y2={cy} />
        <line x1={cx + 3} y1={cy} x2={r} y2={cy} />
        <line x1={cx - 4} y1={cy} x2={cx + 3} y2={cy + 4.5} />
        <line x1={cx + 3} y1={cy + 4.5} x2={r} y2={cy + 4.5} />
        <circle cx={r - 2} cy={cy - 4.5} r="1.4" />
        <circle cx={r - 2} cy={cy} r="1.4" />
        <circle cx={r - 2} cy={cy + 4.5} r="1.4" />
      </g>
    );
  }

  if (c.compositorKind === 'all') {
    return (
      <g class="sv-comp-symbol">
        <line x1={l + 2} y1={cy - 4} x2={r - 2} y2={cy - 4} />
        <line x1={l + 2} y1={cy} x2={r - 2} y2={cy} />
        <line x1={l + 2} y1={cy + 4} x2={r - 2} y2={cy + 4} />
        <circle cx={cx} cy={cy - 4} r="1.3" />
        <circle cx={cx} cy={cy} r="1.3" />
        <circle cx={cx} cy={cy + 4} r="1.3" />
      </g>
    );
  }

  // XMLSpy sequence icon: horizontal line with 3 crisp dots (•-•-•)
  return (
    <g class="sv-comp-symbol">
      <line x1={l} y1={cy} x2={r} y2={cy} />
      <circle cx={cx - 5.5} cy={cy} r="1.7" />
      <circle cx={cx} cy={cy} r="1.7" />
      <circle cx={cx + 5.5} cy={cy} r="1.7" />
    </g>
  );
}

function chamferedOctagonPoints(x: number, y: number, w: number, h: number, c = 4.5): string {
  return [
    `${x + c},${y}`,
    `${x + w - c},${y}`,
    `${x + w},${y + c}`,
    `${x + w},${y + h - c}`,
    `${x + w - c},${y + h}`,
    `${x + c},${y + h}`,
    `${x},${y + h - c}`,
    `${x},${y + c}`,
  ].join(' ');
}

function renderCompositor(
  c: CompositorLayoutNode,
  isSelected: boolean,
  onSelectNode: (id: string) => void,
  onToggleCompositor: (id: string) => void,
): JSX.Element {
  const dash = c.isOptional ? '3 2' : undefined;
  return (
    <g
      key={c.id}
      class={`sv-compositor${isSelected ? ' selected' : ''}`}
      data-compositor-id={c.compositorId}
      data-compositor-kind={c.compositorKind}
      onClick={(ev) => {
        ev.stopPropagation();
        onSelectNode(c.compositorId);
      }}
      onDblClick={(ev) => {
        ev.stopPropagation();
        onToggleCompositor(c.compositorId);
      }}
    >
      <polygon
        class="sv-shadow"
        points={chamferedOctagonPoints(c.x + 2, c.y + 2, c.width, c.height)}
      />
      {c.isRepeatable ? (
        <polygon
          class="sv-comp-back"
          points={chamferedOctagonPoints(c.x + 3, c.y + 3, c.width, c.height)}
          stroke-dasharray={dash}
        />
      ) : null}
      <polygon
        class="sv-comp-body"
        points={chamferedOctagonPoints(c.x, c.y, c.width, c.height)}
        stroke-dasharray={dash}
      />
      {renderCompositorGlyph(c)}
      <g
        onClick={(ev) => {
          ev.stopPropagation();
          onToggleCompositor(c.compositorId);
        }}
      >
        {renderToggleButton(c.x + c.width - 3, c.anchorY, c.isExpanded, 'toggle-compositor', c.compositorId)}
      </g>
      {c.cardinality ? (
        <text class="sv-cardinality" x={c.x + c.width - 2} y={c.y + c.height + 11} text-anchor="end">
          {c.cardinality}
        </text>
      ) : null}
    </g>
  );
}

function renderAttributesBox(
  box: AttributesLayoutNode,
  isSelected: boolean,
  onSelectNode: (nodeId: string) => void,
): JSX.Element {
  const visible = box.attributes.slice(0, 10);
  const extra = box.attributes.length - visible.length;
  return (
    <g
      key={box.id}
      class={`sv-attr-box${isSelected ? ' selected' : ''}`}
      data-attr-box-id={box.id}
      data-owner-node-id={box.ownerNodeId}
      onClick={(ev) => {
        ev.stopPropagation();
        onSelectNode(box.id);
      }}
    >
      <rect class="sv-shadow" x={box.x + 2} y={box.y + 2} width={box.width} height={box.height} />
      <rect class="sv-attr-rect" x={box.x} y={box.y} width={box.width} height={box.height} />
      <rect class="sv-attr-header-bg" x={box.x + 0.5} y={box.y + 0.5} width={box.width - 1} height={17} />
      <text class="sv-attr-header-text" x={box.x + 6} y={box.y + 12}>
        attributes ({box.attributes.length})
      </text>
      {visible.map((attr, idx) => {
        const rowY = box.y + 18 + idx * 16 + 12;
        const isReq = attr.use === 'required';
        const cols = formatAttrColumns(attr, box.width, false);
        return (
          <g key={attr.name} class="sv-attr-row">
            <text class={isReq ? 'sv-attr-dot req' : 'sv-attr-dot opt'} x={box.x + 6} y={rowY}>
              {isReq ? '\u25cf' : '\u25cb'}
            </text>
            <text class="sv-attr-name" x={box.x + 17} y={rowY}>
              {cols.nameText}
            </text>
            <text class="sv-attr-type" x={box.x + box.width - 6} y={rowY} text-anchor="end">
              {cols.typeText}
            </text>
          </g>
        );
      })}
      {extra > 0 ? (
        <text class="sv-attr-more" x={box.x + 17} y={box.y + box.height - 5}>
          +{extra} more...
        </text>
      ) : null}
    </g>
  );
}

function renderElementBox(
  el: ElementLayoutNode,
  isSelected: boolean,
  isHighlighted: boolean,
  onSelectElement: (id: string) => void,
  onToggleElement: (id: string) => void,
): JSX.Element {
  const { node } = el;
  const dash = el.isOptional ? '3.5 2.5' : undefined;
  const canToggle = node.hasChildren && !node.isRecursive;
  const prefixText = node.prefix ? `${node.prefix}:` : '';
  const fullName = `${prefixText}${node.name}`;
  const displayFull = truncateText(fullName, el.width - (node.isSimpleContent ? 8 : 0));
  const localShown =
    prefixText && displayFull.startsWith(prefixText)
      ? displayFull.slice(prefixText.length)
      : displayFull;
  const showPrefix = Boolean(prefixText && displayFull.startsWith(prefixText));
  const textX = el.x + (node.isSimpleContent ? 12 : 8);
  const textY = el.y + 15.5;
  const hasAttrsIndicator = Boolean(node.attributes && node.attributes.length > 0);

  return (
    <g
      key={el.id}
      class={`sv-element${isSelected ? ' selected' : ''}${isHighlighted ? ' match' : ''}`}
      data-node-id={el.id}
      data-element-name={node.name}
      data-optional={String(el.isOptional)}
      data-repeatable={String(el.isRepeatable)}
      onClick={(ev) => {
        ev.stopPropagation();
        onSelectElement(el.id);
      }}
      onDblClick={(ev) => {
        ev.stopPropagation();
        if (canToggle) onToggleElement(el.id);
      }}
    >
      {/* Subtle drop shadow matching XMLSpy */}
      <rect
        class="sv-shadow"
        x={el.x + (el.isRepeatable ? 5 : 2)}
        y={el.y + (el.isRepeatable ? 5 : 2)}
        width={el.width}
        height={el.height}
      />

      {/* Repeatable offset back card (0..∞ / 1..∞) */}
      {el.isRepeatable ? (
        <rect
          class="sv-elem-back-card"
          x={el.x + 3}
          y={el.y + 3}
          width={el.width}
          height={el.height}
          stroke-dasharray={dash}
        />
      ) : null}

      {/* Main element card */}
      <rect
        class="sv-elem-rect"
        x={el.x}
        y={el.y}
        width={el.width}
        height={el.height}
        stroke-dasharray={dash}
      />

      {/* Simple-content 3-line corner glyph */}
      {node.isSimpleContent ? renderSimpleContentGlyph(el.x, el.y) : null}

      {/* Attribute presence notch at bottom-right corner (XMLSpy convention) */}
      {hasAttrsIndicator ? (
        <polygon
          class="sv-attr-notch"
          points={`${el.x + el.width - 14},${el.y + el.height} ${el.x + el.width - 7},${el.y + el.height + 5} ${el.x + el.width - 1},${el.y + el.height}`}
        />
      ) : null}

      {/* Element label with muted prefix + bold local name */}
      <text class="sv-elem-text" x={textX} y={textY}>
        {showPrefix ? <tspan class="sv-elem-prefix">{prefixText}</tspan> : null}
        <tspan class="sv-elem-name">{localShown}</tspan>
      </text>

      {/* Recursive type stopper badge */}
      {node.isRecursive ? (
        <text class="sv-recursive-badge" x={el.x + el.width - 6} y={textY} text-anchor="end">
          {'\u2197'}
        </text>
      ) : null}

      {/* Right-edge [+] / [-] toggle square */}
      {canToggle ? (
        <g
          onClick={(ev) => {
            ev.stopPropagation();
            onToggleElement(el.id);
          }}
        >
          {renderToggleButton(el.x + el.width - 4, el.anchorY, el.isExpanded, 'toggle-element', el.id)}
        </g>
      ) : null}

      {/* Cardinality label below bottom-right corner */}
      {el.cardinality ? (
        <text
          class="sv-cardinality"
          x={el.x + el.width + (el.isRepeatable ? 3 : 0)}
          y={el.y + el.height + (hasAttrsIndicator ? 15 : 12)}
          text-anchor="end"
        >
          {el.cardinality}
        </text>
      ) : null}

      {/* Inline xs:documentation snippet underneath the box */}
      {el.docLines.length > 0 ? (
        <g class="sv-doc-block">
          {el.docLines.map((line, i) => (
            <text key={i} class="sv-doc-line" x={el.x + 2} y={el.docY + i * 12 + 9}>
              {line}
            </text>
          ))}
        </g>
      ) : null}
    </g>
  );
}

export function SchemaDiagramSvg({
  layout,
  selectedNodeId,
  highlightedIds,
  zoom,
  onSelectElement,
  onToggleElement,
  onToggleCompositor,
  svgRef,
}: SchemaDiagramSvgProps): JSX.Element {
  const scaledW = Math.ceil(layout.width * zoom);
  const scaledH = Math.ceil(layout.height * zoom);

  return (
    <svg
      ref={svgRef}
      class="sv-svg"
      xmlns="http://www.w3.org/2000/svg"
      width={scaledW}
      height={scaledH}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="img"
      aria-label="Interactive XSD Schema Diagram"
    >
      {/* Layer 1: Named ComplexType yellow dashed enclosures (outermost first) */}
      <g class="sv-layer-enclosures">
        {layout.enclosures.map((enc) => renderEnclosure(enc))}
      </g>

      {/* Layer 2: Orthogonal connector lines & vertical spines */}
      <g class="sv-layer-connectors">
        {layout.connectors.map((seg, i) => (
          <line
            key={i}
            class={seg.dashed ? 'sv-connector dashed' : 'sv-connector solid'}
            x1={seg.x1}
            y1={seg.y1}
            x2={seg.x2}
            y2={seg.y2}
            stroke-dasharray={seg.dashed ? '3 2.5' : undefined}
          />
        ))}
      </g>

      {/* Layer 3: Attributes boxes */}
      <g class="sv-layer-attributes">
        {layout.attributeBoxes.map((b) =>
          renderAttributesBox(b, b.id === selectedNodeId, onSelectElement),
        )}
      </g>

      {/* Layer 4: Compositor octagons (sequence / choice / all) */}
      <g class="sv-layer-compositors">
        {layout.compositors.map((c) =>
          renderCompositor(c, c.compositorId === selectedNodeId, onSelectElement, onToggleCompositor),
        )}
      </g>

      {/* Layer 5: Element boxes + inline documentation */}
      <g class="sv-layer-elements">
        {layout.elements.map((el) =>
          renderElementBox(
            el,
            el.id === selectedNodeId,
            highlightedIds.has(el.id),
            onSelectElement,
            onToggleElement,
          ),
        )}
      </g>
    </svg>
  );
}
