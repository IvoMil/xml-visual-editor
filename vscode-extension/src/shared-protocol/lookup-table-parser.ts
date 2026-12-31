import type { GridLookupMappingItem } from './grid-protocol';

/** Parses pasted 2-column TSV, CSV, or semicolon-delimited key->value pairs. */
export function parseLookupTableText(raw: string): {
  mappings: GridLookupMappingItem[];
  duplicateKeys: string[];
} {
  const mappings: GridLookupMappingItem[] = [];
  const seen = new Set<string>();
  const duplicates: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let parts: string[];
    if (trimmed.includes('\t')) parts = line.split('\t');
    else if (trimmed.includes(';')) parts = line.split(';');
    else parts = line.split(',');
    if (parts.length < 2) continue;
    const key = parts[0].trim().replace(/^"(.*)"$/, '$1');
    const value = parts.slice(1).join(',').trim().replace(/^"(.*)"$/, '$1');
    if (!key) continue;
    if (seen.has(key)) duplicates.push(key);
    seen.add(key);
    mappings.push({ key, value });
  }
  return { mappings, duplicateKeys: duplicates };
}
