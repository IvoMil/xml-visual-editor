import { JSX } from 'preact';

export interface ViewIconProps {
  size?: number;
  className?: string;
}

const INK = 'var(--xve-ic-ink, currentColor)';
const ACCENT = 'var(--xve-ic-accent, var(--vscode-symbolIcon-fieldForeground, #0066B8))';
const FILL = 'var(--xve-ic-fill, rgba(0, 102, 184, 0.14))';

/** Style A pixel-snapped XSD Diagram View SVG icon. */
export function DiagramViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" class={className} aria-hidden="true">
      <path d="M8.5 5.5V8.5M3.5 10.5V8.5H13.5V10.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="5.5" y="1.5" width="6" height="4" fill={FILL} stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="1.5" y="10.5" width="4" height="4" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="11.5" y="10.5" width="4" height="4" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </svg>
  );
}

/** Style A pixel-snapped XSD List View SVG icon. */
export function ListViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" class={className} aria-hidden="true">
      <rect x="2" y="3" width="2" height="2" fill={ACCENT} shape-rendering="crispEdges" />
      <rect x="2" y="7" width="2" height="2" fill={ACCENT} shape-rendering="crispEdges" />
      <rect x="2" y="11" width="2" height="2" fill={ACCENT} shape-rendering="crispEdges" />
      <path d="M6 4H14M6 8H14M6 12H12" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
    </svg>
  );
}

/** Style A pixel-snapped Grid Editor / XSD Grid View SVG icon. */
export function GridViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" class={className} aria-hidden="true">
      <rect x="2" y="2" width="12" height="3" fill={ACCENT} fill-opacity="0.24" shape-rendering="crispEdges" />
      <rect x="1.5" y="1.5" width="13" height="13" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M2 5.5H14" stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M2 9.5H14M6.5 5.5V14M10.5 5.5V14" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </svg>
  );
}

/** Style A pixel-snapped Text View SVG icon. */
export function TextViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" class={className} aria-hidden="true">
      <path
        d="M5.5 4.5L2 8L5.5 11.5M10.5 4.5L14 8L10.5 11.5"
        stroke={INK}
        stroke-width="1.25"
        stroke-linecap="square"
        stroke-linejoin="miter"
      />
      <path d="M9.2 3.5L6.8 12.5" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
    </svg>
  );
}
