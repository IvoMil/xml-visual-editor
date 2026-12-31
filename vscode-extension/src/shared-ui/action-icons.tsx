import { JSX } from 'preact';
import type { ViewIconProps } from '../shared-protocol/view-icons';

const INK = 'var(--xve-ic-ink, currentColor)';
const ACCENT = 'var(--xve-ic-accent, var(--vscode-symbolIcon-fieldForeground, #0066B8))';
const FILL = 'var(--xve-ic-fill, rgba(0, 102, 184, 0.14))';
const MUTED = 'var(--xve-ic-muted, var(--vscode-descriptionForeground, #767676))';
const VALID = 'var(--xve-ic-valid, #16825D)';
const INVALID = 'var(--xve-ic-invalid, #D13438)';

function IconWrap({
  size = 14,
  className,
  children,
}: ViewIconProps & { children: JSX.Element | JSX.Element[] }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" class={className} aria-hidden="true">
      {children}
    </svg>
  );
}

export function CopyXmlIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="2.5" y="1.5" width="8" height="10" stroke={MUTED} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="5.5" y="4.5" width="8" height="10" fill={FILL} stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M8.5 8L7 9.5L8.5 11M10.5 8L12 9.5L10.5 11" stroke={ACCENT} stroke-width="1.1" />
    </IconWrap>
  );
}

export function CopyCsvIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="13" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M2 6.5H14M2 10.5H14M6.5 2.5V13.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="2" y="3" width="4" height="3" fill={ACCENT} fill-opacity="0.32" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function ExportCsvIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M8.5 2V10.5M5.5 7.5L8.5 10.5L11.5 7.5" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
      <path d="M2.5 11V13.5H14.5V11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function PasteIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="3.5" y="3.5" width="9" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="5.5" y="1.5" width="5" height="3" fill={FILL} stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M5.5 8.5H10.5M5.5 11.5H9" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function EditCellIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M11.5 2.5L13.5 4.5L5.5 12.5H3.5V10.5L11.5 2.5Z" fill={FILL} stroke={INK} stroke-width="1.15" />
      <path d="M9.5 4.5L11.5 6.5" stroke={ACCENT} stroke-width="1.15" />
    </IconWrap>
  );
}

export function InsertBeforeIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2 12.5H14" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
      <path d="M8.5 3V9.5M5.5 6L8.5 3L11.5 6" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function InsertAfterIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2 3.5H14" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
      <path d="M8.5 6.5V13M5.5 10L8.5 13L11.5 10" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function AppendRowIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2 3.5H14M2 13.5H14" stroke={INK} stroke-width="1.1" shape-rendering="crispEdges" />
      <path d="M8 6V11.5M5.5 9L8 11.5L10.5 9" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function AddChildIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M3.5 2.5V10.5H12.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M10.5 7.5V13.5M7.5 10.5H13.5" stroke={ACCENT} stroke-width="1.25" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function InsertCommentIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2.5 2.5H13.5V11.5H7.5L4.5 14V11.5H2.5V2.5Z" fill={FILL} stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M5 6.5H11M5 8.5H9" stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function ExpandAllIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="2.5" y="2.5" width="11" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M8 5V11M5 8H11" stroke={ACCENT} stroke-width="1.2" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function CollapseAllIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="2.5" y="2.5" width="11" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M5 8H11" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function ReplaceIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2.5 5.5H12.5M10 3L12.5 5.5L10 8" stroke={ACCENT} stroke-width="1.2" stroke-linecap="square" />
      <path d="M13.5 10.5H3.5M6 8L3.5 10.5L6 13" stroke={INK} stroke-width="1.2" stroke-linecap="square" />
    </IconWrap>
  );
}

export function OptimalWidthsIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2.5 3V13M13.5 3V13" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M4.5 8H11.5M6.5 6L4.5 8L6.5 10M9.5 6L11.5 8L9.5 10" stroke={ACCENT} stroke-width="1.1" />
    </IconWrap>
  );
}

export function DeleteIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M4 4L12 12M12 4L4 12" stroke={INVALID} stroke-width="1.4" stroke-linecap="square" />
    </IconWrap>
  );
}

export function MoveArrowIcon({
  dir,
  ...p
}: ViewIconProps & { dir: 'up' | 'down' | 'left' | 'right' }): JSX.Element {
  const d =
    dir === 'up'
      ? 'M8.5 13V3.5M5 7L8.5 3.5L12 7'
      : dir === 'down'
        ? 'M8.5 3V12.5M5 9L8.5 12.5L12 9'
        : dir === 'left'
          ? 'M13 8.5H3.5M7 5L3.5 8.5L7 12'
          : 'M3 8.5H12.5M9 5L12.5 8.5L9 12';
  return (
    <IconWrap {...p}>
      <path d={d} stroke={INK} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function SortDirIcon({ dir, ...p }: ViewIconProps & { dir: 'asc' | 'desc' }): JSX.Element {
  return (
    <IconWrap {...p}>
      <path
        d={dir === 'asc' ? 'M5 12V4M3 6L5 4L7 6' : 'M5 4V12M3 10L5 12L7 10'}
        stroke={ACCENT}
        stroke-width="1.2"
        stroke-linecap="square"
      />
      <path
        d={dir === 'asc' ? 'M9 5.5H14M9 8.5H13M9 11.5H11.5' : 'M9 5.5H11.5M9 8.5H13M9 11.5H14'}
        stroke={INK}
        stroke-width="1"
        shape-rendering="crispEdges"
      />
    </IconWrap>
  );
}

export function StatusValidIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <circle cx="8" cy="8" r="6" fill={VALID} fill-opacity="0.16" stroke={VALID} stroke-width="1.2" />
      <path d="M5 8.2L7.1 10.3L11.2 6" stroke={VALID} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
    </IconWrap>
  );
}

export function StatusIssueIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <circle cx="8" cy="8" r="6" fill={INVALID} fill-opacity="0.16" stroke={INVALID} stroke-width="1.2" />
      <path d="M8 4.8V8.8" stroke={INVALID} stroke-width="1.5" stroke-linecap="square" />
      <rect x="7.2" y="10.4" width="1.6" height="1.6" fill={INVALID} />
    </IconWrap>
  );
}

export function SampleXmlIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M3.5 1.5H9.5L12.5 4.5V14.5H3.5V1.5Z" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M9.5 1.5V4.5H12.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M6.5 8L5 9.5L6.5 11M9.5 8L11 9.5L9.5 11" stroke={ACCENT} stroke-width="1.2" stroke-linecap="square" />
    </IconWrap>
  );
}

export function HtmlDocsIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2.5 2.5H7.5V13.5H2.5V2.5Z" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M7.5 2.5H13.5V13.5H7.5V2.5Z" fill={FILL} stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M4 5.5H6M4 8.5H6M9.5 5.5H12M9.5 8.5H12" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function ExportSvgIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="13" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <circle cx="5.2" cy="6.2" r="1.3" fill={ACCENT} />
      <path d="M2.5 12L6.5 8L9.5 10.5L11.5 8.5L13.5 12" stroke={ACCENT} stroke-width="1.15" stroke-linejoin="miter" />
    </IconWrap>
  );
}

export function CopyXPathIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M3.5 13L7 3" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
      <path d="M8.5 13L12 3" stroke={INK} stroke-width="1.3" stroke-linecap="square" />
    </IconWrap>
  );
}

export function OpenSourceIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M6.5 3.5H2.5V13.5H12.5V9.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M8.5 2.5H13.5V7.5M13.5 2.5L7 9" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function ShortcutsIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <circle cx="8" cy="8" r="6" stroke={INK} stroke-width="1.1" />
      <path
        d="M6.4 6.2C6.4 5.2 7.1 4.6 8 4.6C8.9 4.6 9.6 5.2 9.6 6C9.6 6.8 8.9 7.2 8.2 7.6C8 7.8 8 8.1 8 8.7"
        stroke={ACCENT}
        stroke-width="1.25"
        stroke-linecap="round"
      />
      <rect x="7.3" y="10.4" width="1.4" height="1.4" fill={ACCENT} />
    </IconWrap>
  );
}

export function TableModeOnSvgIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap size={p.size ?? 13} className={p.className}>
      <rect x="2.5" y="2.5" width="11" height="11" fill={FILL} stroke={INK} stroke-width="1.1" shape-rendering="crispEdges" />
      <path d="M5 8H11" stroke={ACCENT} stroke-width="1.5" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function TableModeOffSvgIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap size={p.size ?? 13} className={p.className}>
      <rect x="2.5" y="2.5" width="11" height="11" fill={FILL} stroke={INK} stroke-width="1.1" shape-rendering="crispEdges" />
      <path d="M8 5V11M5 8H11" stroke={ACCENT} stroke-width="1.5" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function FlipTableSvgIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap size={p.size ?? 13} className={p.className}>
      <path d="M2.5 5.5H13M10.5 3L13 5.5L10.5 8" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
      <path d="M13.5 10.5H3M5.5 8L3 10.5L5.5 13" stroke={INK} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function SortCycleIcon({ dir, ...p }: ViewIconProps & { dir?: 'asc' | 'desc' }): JSX.Element {
  const upColor = dir === 'asc' ? ACCENT : MUTED;
  const downColor = dir === 'desc' ? ACCENT : MUTED;
  return (
    <IconWrap size={p.size ?? 11} className={p.className}>
      <path d="M5.5 7L8 3.5L10.5 7" stroke={upColor} stroke-width="1.4" stroke-linecap="square" fill={dir === 'asc' ? ACCENT : 'none'} />
      <path d="M5.5 9L8 12.5L10.5 9" stroke={downColor} stroke-width="1.4" stroke-linecap="square" fill={dir === 'desc' ? ACCENT : 'none'} />
    </IconWrap>
  );
}

export function FilePickIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M1.5 3.5H6.5L8 5H14.5V12.5H1.5V3.5Z" fill={FILL} stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M1.5 6.5H14.5" stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function SwapSidesIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2 5.5H13.5M10.5 2.5L13.5 5.5L10.5 8.5" stroke={ACCENT} stroke-width="1.25" stroke-linecap="square" />
      <path d="M14 10.5H2.5M5.5 7.5L2.5 10.5L5.5 13.5" stroke={INK} stroke-width="1.25" stroke-linecap="square" />
    </IconWrap>
  );
}

export function RefreshCompareIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M13 8A5 5 0 1 1 11.4 4.3" stroke={INK} stroke-width="1.2" stroke-linecap="square" />
      <path d="M11.5 2V5H8.5" stroke={ACCENT} stroke-width="1.2" stroke-linecap="square" />
    </IconWrap>
  );
}

export function NavStepIcon({
  kind,
  ...p
}: ViewIconProps & { kind: 'first' | 'prev' | 'next' | 'last' }): JSX.Element {
  if (kind === 'first') {
    return (
      <IconWrap size={p.size ?? 13} className={p.className}>
        <path d="M3.5 3.5V12.5" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
        <path d="M11.5 3.5L6.5 8L11.5 12.5" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
      </IconWrap>
    );
  }
  if (kind === 'last') {
    return (
      <IconWrap size={p.size ?? 13} className={p.className}>
        <path d="M12.5 3.5V12.5" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
        <path d="M4.5 3.5L9.5 8L4.5 12.5" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
      </IconWrap>
    );
  }
  return (
    <IconWrap size={p.size ?? 13} className={p.className}>
      <path
        d={kind === 'prev' ? 'M10 3.5L5.5 8L10 12.5' : 'M6 3.5L10.5 8L6 12.5'}
        stroke={ACCENT}
        stroke-width="1.3"
        stroke-linecap="square"
      />
    </IconWrap>
  );
}

export function CopyDirectionIcon({ dir, ...p }: ViewIconProps & { dir: 'left' | 'right' }): JSX.Element {
  return (
    <IconWrap {...p}>
      {dir === 'right' ? (
        <>
          <path d="M2.5 8H11M8 4.5L11.5 8L8 11.5" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
          <path d="M13.5 3.5V12.5" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
        </>
      ) : (
        <>
          <path d="M2.5 3.5V12.5" stroke={INK} stroke-width="1.2" shape-rendering="crispEdges" />
          <path d="M13.5 8H5M8 4.5L4.5 8L8 11.5" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
        </>
      )}
    </IconWrap>
  );
}

export function UndoActionIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M6 3.5L2.5 7L6 10.5" stroke={ACCENT} stroke-width="1.3" stroke-linecap="square" />
      <path d="M3 7H10A3.5 3.5 0 0 1 10 14H7" stroke={INK} stroke-width="1.2" stroke-linecap="square" />
    </IconWrap>
  );
}

export function SettingsGearIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <circle cx="8" cy="8" r="2.2" fill={FILL} stroke={ACCENT} stroke-width="1.15" />
      <path
        d="M8 2V3.5M8 12.5V14M2 8H3.5M12.5 8H14M3.8 3.8L4.9 4.9M11.1 11.1L12.2 12.2M12.2 3.8L11.1 4.9M4.9 11.1L3.8 12.2"
        stroke={INK}
        stroke-width="1.25"
        stroke-linecap="square"
      />
      <circle cx="8" cy="8" r="4.5" stroke={INK} stroke-width="1" />
    </IconWrap>
  );
}

export function DoneCheckIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M3 8.5L6.5 12L13 4.5" stroke={INK} stroke-width="1.5" stroke-linecap="square" />
    </IconWrap>
  );
}

export function FreezeColIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="13" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="2" y="3" width="4" height="10" fill={ACCENT} fill-opacity="0.3" shape-rendering="crispEdges" />
      <path d="M6.5 2.5V13.5M1.5 6.5H14.5" stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function DirtyMarkerIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="2.5" y="2.5" width="11" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="3" y="3" width="2.5" height="10" fill={ACCENT} shape-rendering="crispEdges" />
      <path d="M7.5 6.5H11.5M7.5 9.5H10.5" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function DensityIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <path d="M2.5 4H13.5M2.5 8H13.5M2.5 12H13.5" stroke={INK} stroke-width="1.15" shape-rendering="crispEdges" />
      <path d="M11.5 2V5.5M11.5 10.5V14" stroke={ACCENT} stroke-width="1.2" shape-rendering="crispEdges" />
    </IconWrap>
  );
}

export function MarkdownTableIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="13" height="11" fill={FILL} stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M3.5 11V5.5L6 8.5L8.5 5.5V11" stroke={ACCENT} stroke-width="1.2" stroke-linecap="square" />
      <path d="M11.5 5.5V11M9.8 9L11.5 11L13.2 9" stroke={INK} stroke-width="1.1" stroke-linecap="square" />
    </IconWrap>
  );
}

export function XPathCalcIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="13" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M4.5 11L7 5M9.5 6.5H12.5M11 5V11" stroke={ACCENT} stroke-width="1.2" stroke-linecap="square" />
    </IconWrap>
  );
}

export function LookupTableIcon(p: ViewIconProps): JSX.Element {
  return (
    <IconWrap {...p}>
      <rect x="1.5" y="2.5" width="5" height="11" stroke={INK} stroke-width="1" shape-rendering="crispEdges" />
      <rect x="9.5" y="2.5" width="5" height="11" fill={FILL} stroke={ACCENT} stroke-width="1" shape-rendering="crispEdges" />
      <path d="M6.5 8H9.5M8 6.2L9.8 8L8 9.8" stroke={ACCENT} stroke-width="1.15" stroke-linecap="square" />
    </IconWrap>
  );
}
