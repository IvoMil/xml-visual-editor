import { SavedXPathQuery, XPathEngineMode, XPathScopeMode } from '../shared-protocol/xpath-protocol';

export interface SavedQueriesFileSchema {
  version: 1;
  queries: Array<{
    id: string;
    name: string;
    expression: string;
    engine: XPathEngineMode;
    scope: XPathScopeMode;
    glob?: string;
    description?: string;
  }>;
}

const VALID_ENGINES = new Set<XPathEngineMode>(['auto', '1.0', '3.1']);
const VALID_SCOPES = new Set<XPathScopeMode>(['file', 'open', 'folder']);

export function makeQueryId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^0-9a-z]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${slug || 'query'}-${Date.now().toString(36)}`;
}

/**
 * Safely parses `.vscode/xve-queries.json` content into validated `SavedXPathQuery` entries.
 */
export function parseSavedQueriesJson(
  rawJson: string,
  source: 'workspace' | 'user',
): { queries: SavedXPathQuery[]; error?: string } {
  if (!rawJson.trim()) return { queries: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      queries: [],
      error: `Invalid saved queries JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { queries: [], error: 'Saved queries JSON must be an object.' };
  }
  const rawList = (parsed as { queries?: unknown }).queries;
  if (!Array.isArray(rawList)) {
    return { queries: [], error: 'Saved queries JSON must contain a "queries" array.' };
  }

  const queries: SavedXPathQuery[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const expression = typeof rec.expression === 'string' ? rec.expression.trim() : '';
    if (!name || !expression) continue;
    const rawEngine = rec.engine as XPathEngineMode;
    const rawScope = rec.scope as XPathScopeMode;
    queries.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : makeQueryId(name),
      name,
      expression,
      engine: VALID_ENGINES.has(rawEngine) ? rawEngine : 'auto',
      scope: VALID_SCOPES.has(rawScope) ? rawScope : 'file',
      glob: typeof rec.glob === 'string' && rec.glob.trim() ? rec.glob.trim() : undefined,
      description:
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim()
          : undefined,
      source,
    });
  }
  return { queries };
}

/** Serializes saved queries cleanly for `.vscode/xve-queries.json`. */
export function serializeSavedQueriesJson(queries: readonly SavedXPathQuery[]): string {
  const payload: SavedQueriesFileSchema = {
    version: 1,
    queries: queries.map((q) => ({
      id: q.id,
      name: q.name,
      expression: q.expression,
      engine: q.engine,
      scope: q.scope,
      ...(q.glob ? { glob: q.glob } : {}),
      ...(q.description ? { description: q.description } : {}),
    })),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Inserts or updates a query by name (case-insensitive) or id. */
export function upsertSavedQuery(
  existing: readonly SavedXPathQuery[],
  input: Omit<SavedXPathQuery, 'id'> & { id?: string },
): SavedXPathQuery[] {
  const nameKey = input.name.trim().toLowerCase();
  const idx = existing.findIndex(
    (q) => (input.id && q.id === input.id) || q.name.trim().toLowerCase() === nameKey,
  );
  const nextEntry: SavedXPathQuery = {
    id: idx >= 0 ? existing[idx].id : input.id || makeQueryId(input.name),
    name: input.name.trim(),
    expression: input.expression.trim(),
    engine: input.engine,
    scope: input.scope,
    glob: input.glob?.trim() || undefined,
    description: input.description?.trim() || undefined,
    source: input.source,
  };
  if (idx >= 0) {
    return existing.map((q, i) => (i === idx ? nextEntry : q));
  }
  return [...existing, nextEntry];
}

/** Removes a saved query by id. */
export function removeSavedQuery(
  existing: readonly SavedXPathQuery[],
  id: string,
): SavedXPathQuery[] {
  return existing.filter((q) => q.id !== id);
}
