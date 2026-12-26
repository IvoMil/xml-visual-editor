import { JSX } from 'preact';

interface ViewIconProps {
  size?: number;
  className?: string;
}

/** Matches VS Code `$(type-hierarchy)` Codicon — used consistently for XSD Diagram View. */
export function DiagramViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={className}
      aria-hidden="true"
    >
      <rect x="6" y="1.5" width="4" height="3.5" rx="0.6" />
      <rect x="1.5" y="11" width="4" height="3.5" rx="0.6" />
      <rect x="10.5" y="11" width="4" height="3.5" rx="0.6" />
      <path d="M8 5v3M3.5 11V8h9v3" />
    </svg>
  );
}

/** Matches VS Code `$(list-flat)` Codicon — used consistently for XSD List View. */
export function ListViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      class={className}
      aria-hidden="true"
    >
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
    </svg>
  );
}

/** Matches VS Code `$(table)` Codicon — used consistently for XML / XSD Grid View. */
export function GridViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.25"
      stroke-linejoin="round"
      class={className}
      aria-hidden="true"
    >
      <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="1" />
      <path d="M1.75 6h12.5M1.75 9.75h12.5M6.25 6v7.75M10.25 6v7.75" />
    </svg>
  );
}

/** Matches VS Code `$(code)` Codicon — used consistently for Text View. */
export function TextViewIcon({ size = 14, className }: ViewIconProps): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.35"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={className}
      aria-hidden="true"
    >
      <path d="M5.25 4.25L1.75 8l3.5 3.75M10.75 4.25L14.25 8l-3.5 3.75M9.2 3.25L6.8 12.75" />
    </svg>
  );
}
