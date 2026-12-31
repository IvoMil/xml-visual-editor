const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_COLOR_RE =
  /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i;
const DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[0-9A-Za-z+/=\s]{32,}$/i;

export interface ParsedColorValue {
  cssColor: string;
  pickerHex: string;
  format: 'hex6' | 'hex3' | 'hex8' | 'rgb' | 'rgba';
  alphaSuffix?: string;
  uppercase: boolean;
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

export function parseColorValue(raw: string): ParsedColorValue | null {
  const s = raw.trim();
  if (!s) return null;
  const hm = s.match(HEX_COLOR_RE);
  if (hm) {
    const hex = hm[1];
    const uppercase = hex === hex.toUpperCase() && /[A-F]/.test(hex);
    if (hex.length === 3) {
      const full = `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
      return { cssColor: s, pickerHex: full.toLowerCase(), format: 'hex3', uppercase };
    }
    if (hex.length === 6) {
      return { cssColor: s, pickerHex: `#${hex.toLowerCase()}`, format: 'hex6', uppercase };
    }
    return {
      cssColor: s,
      pickerHex: `#${hex.slice(0, 6).toLowerCase()}`,
      format: 'hex8',
      alphaSuffix: hex.slice(6),
      uppercase,
    };
  }
  const rm = s.match(RGB_COLOR_RE);
  if (rm) {
    const r = Number(rm[1]);
    const g = Number(rm[2]);
    const b = Number(rm[3]);
    if (r > 255 || g > 255 || b > 255) return null;
    const pickerHex = `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
    if (rm[4] !== undefined) {
      return { cssColor: s, pickerHex, format: 'rgba', alphaSuffix: rm[4], uppercase: false };
    }
    return { cssColor: s, pickerHex, format: 'rgb', uppercase: false };
  }
  return null;
}

export function formatPickedColor(parsed: ParsedColorValue, nextHex6: string): string {
  const clean = nextHex6.replace(/^#/, '');
  if (parsed.format === 'rgb' || parsed.format === 'rgba') {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return parsed.format === 'rgba'
      ? `rgba(${r}, ${g}, ${b}, ${parsed.alphaSuffix ?? '1'})`
      : `rgb(${r}, ${g}, ${b})`;
  }
  const outHex = parsed.uppercase ? clean.toUpperCase() : clean.toLowerCase();
  if (parsed.format === 'hex8') {
    return `#${outHex}${parsed.alphaSuffix ?? 'FF'}`;
  }
  return `#${outHex}`;
}

export interface ParsedBase64Image {
  dataUri: string;
  mimeLabel: string;
}

export function parseBase64Image(raw: string): ParsedBase64Image | null {
  const s = raw.trim();
  if (s.length < 48) return null;
  const dm = s.match(DATA_IMG_RE);
  if (dm) {
    return { dataUri: s.replace(/\s+/g, ''), mimeLabel: dm[1].toUpperCase() };
  }
  const compact = s.replace(/\s+/g, '');
  if (compact.length >= 64 && /^[0-9A-Za-z+/=]+$/.test(compact)) {
    if (compact.startsWith('iVBORw0KGgo')) {
      return { dataUri: `data:image/png;base64,${compact}`, mimeLabel: 'PNG' };
    }
    if (compact.startsWith('/9j/4AAQ')) {
      return { dataUri: `data:image/jpeg;base64,${compact}`, mimeLabel: 'JPEG' };
    }
  }
  return null;
}

export function isCellDirty(
  dirtyKeys: ReadonlySet<string> | undefined,
  rowNodeId: string,
  colName?: string,
  isAttr?: boolean,
  directNodeId?: string,
): boolean {
  if (!dirtyKeys || dirtyKeys.size === 0) return false;
  if (directNodeId && dirtyKeys.has(directNodeId)) return true;
  if (colName) {
    const key = `${rowNodeId}|${isAttr ? '@' : ''}${colName}`;
    if (dirtyKeys.has(key)) return true;
    const strippedRow = rowNodeId.replace(/\[1\](?=\/|$)/g, '');
    if (dirtyKeys.has(`${strippedRow}|${isAttr ? '@' : ''}${colName}`)) return true;
  }
  return false;
}

export function validateRegexSyntax(pattern: string): string | null {
  if (!pattern) return null;
  try {
    new RegExp(pattern);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Invalid regular expression';
  }
}

/**
 * Finds the rightmost table column whose name (or `@attr`) appears in `expression`.
 * Used to place XPath calculated / populated columns right after the last referenced column.
 */
export function findLastReferencedColumn(
  expression: string,
  columns: readonly string[],
): string | undefined {
  if (!expression || columns.length === 0) return undefined;
  let lastIdx = -1;
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    const escaped = col.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = col.startsWith('@')
      ? new RegExp(`${escaped}(?![\\w.-])`)
      : new RegExp(`(?<![@\\w.-])${escaped}(?![\\w.-])`);
    if (re.test(expression)) {
      lastIdx = i;
    }
  }
  return lastIdx >= 0 ? columns[lastIdx] : undefined;
}
