import {
  CompositorKind,
  SchemaAttributeInfo,
  SchemaElementNode,
} from '../../shared-protocol/schema-viewer-protocol';

export interface LayoutOptions {
  expandedIds: ReadonlySet<string>;
  showInlineDocs: boolean;
  showAttributes: boolean;
  compact?: boolean;
}

export interface LayoutBox {
  id: string;
  kind: 'element' | 'compositor' | 'attributes';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Vertical anchor Y where horizontal connector lines attach */
  anchorY: number;
}

export interface ElementLayoutNode extends LayoutBox {
  kind: 'element';
  node: SchemaElementNode;
  isExpanded: boolean;
  isOptional: boolean;
  isRepeatable: boolean;
  cardinality: string;
  docLines: string[];
  docY: number;
  docHeight: number;
}

export interface CompositorLayoutNode extends LayoutBox {
  kind: 'compositor';
  compositorId: string;
  compositorKind: CompositorKind;
  label?: string;
  isExpanded: boolean;
  isOptional: boolean;
  isRepeatable: boolean;
  cardinality: string;
}

export interface AttributesLayoutNode extends LayoutBox {
  kind: 'attributes';
  ownerNodeId: string;
  attributes: SchemaAttributeInfo[];
}

export interface TypeEnclosureRect {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface ConnectorSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

export interface SchemaLayoutResult {
  width: number;
  height: number;
  elements: ElementLayoutNode[];
  compositors: CompositorLayoutNode[];
  attributeBoxes: AttributesLayoutNode[];
  enclosures: TypeEnclosureRect[];
  connectors: ConnectorSegment[];
}

export function formatCardinality(minOccurs: number, maxOccurs: number | null): string {
  const maxStr = maxOccurs === null ? '\u221e' : String(maxOccurs);
  // XMLSpy convention: 1..1 is implied by solid border; 0..1 is implied by dashed border.
  if (maxOccurs === 1 && (minOccurs === 0 || minOccurs === 1)) return '';
  return `${minOccurs}..${maxStr}`;
}

export function wrapDocumentation(text: string | undefined, maxChars: number): string[] {
  if (!text) return [];
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= 6) {
        lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, Math.max(8, maxChars - 3))}...`;
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}
