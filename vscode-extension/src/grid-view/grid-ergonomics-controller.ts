import * as vscode from 'vscode';
import { getHiddenToolbarButtons } from '../services/toolbar-settings-handler';
import type {
  GridPreferencesState,
  HostToGridMessage,
} from '../shared-protocol/grid-protocol';

const WIDTHS_STORAGE_KEY = 'xve.gridColumnWidths.v1';
const MAX_PERSISTED_URIS = 50;

interface PersistedWidthsBucket {
  order: string[];
  byUri: Record<string, Record<string, number>>;
}

export const DEFAULT_GRID_PREFERENCES: GridPreferencesState = {
  stickyHeaders: true,
  freezeFirstColumn: true,
  rowDensity: 'compact',
  showDirtyMarkers: true,
  showColorSwatches: true,
  showBase64Previews: true,
};

/**
 * Lightweight XML leaf & attribute value snapshotter used to detect cells
 * modified since the last save without requiring an extra C++ engine RPC.
 */
export function extractXmlValueSnapshot(xml: string): Map<string, string> {
  const values = new Map<string, string>();
  if (!xml) return values;

  const tokenRe =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)(\s[^<>]*?)?(\/?)>/g;
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

  interface Frame {
    name: string;
    path: string;
    childCounts: Map<string, number>;
    hasChildElem: boolean;
    openEnd: number;
  }

  const stack: Frame[] = [];
  const rootCounts = new Map<string, number>();

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xml)) !== null) {
    const closeName = m[1];
    const openName = m[2];
    const attrsText = m[3] ?? '';
    const isSelfClose = m[4] === '/';

    if (closeName) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === closeName) {
          const frame = stack[i];
          if (!frame.hasChildElem) {
            const rawText = xml.slice(frame.openEnd, m.index).trim();
            values.set(frame.path, rawText);
          }
          stack.length = i;
          break;
        }
      }
      continue;
    }

    if (!openName) continue;
    const parent = stack.length > 0 ? stack[stack.length - 1] : undefined;
    if (parent) parent.hasChildElem = true;
    const counts = parent ? parent.childCounts : rootCounts;
    const idx = (counts.get(openName) ?? 0) + 1;
    counts.set(openName, idx);

    const elemPath = parent
      ? `${parent.path}/${openName}[${idx}]`
      : `/${openName}`;

    if (attrsText) {
      attrRe.lastIndex = 0;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrsText)) !== null) {
        const attrName = am[1];
        if (attrName === 'xmlns' || attrName.startsWith('xmlns:') || attrName.startsWith('xsi:')) {
          continue;
        }
        values.set(`${elemPath}/@${attrName}`, am[2] ?? am[3] ?? '');
      }
    }

    if (isSelfClose) {
      values.set(elemPath, '');
    } else {
      stack.push({
        name: openName,
        path: elemPath,
        childCounts: new Map<string, number>(),
        hasChildElem: false,
        openEnd: tokenRe.lastIndex,
      });
    }
  }

  return values;
}

/** Normalize `/root/regular[1]/rows[1]` and emit both exact & table-cell keys. */
function addDirtyAliases(target: Set<string>, key: string): void {
  target.add(key);
  // Also strip trailing [1] on non-repeated leaf elements so both `/a/b[1]` and `/a/b` match
  const stripped = key.replace(/\[1\](?=\/|$)/g, '');
  target.add(stripped);
  const attrMatch = key.match(/^(.*)\/@([^/]+)$/);
  if (attrMatch) {
    const rowPath = attrMatch[1];
    const rowStripped = rowPath.replace(/\[1\](?=\/|$)/g, '');
    const attrName = attrMatch[2];
    target.add(`${rowPath}|@${attrName}`);
    target.add(`${rowStripped}|@${attrName}`);
    return;
  }
  const slash = key.lastIndexOf('/');
  if (slash > 0) {
    const parent = key.slice(0, slash);
    const parentStripped = parent.replace(/\[1\](?=\/|$)/g, '');
    const childTag = key.slice(slash + 1).replace(/\[\d+\]$/, '');
    target.add(`${parent}|${childTag}`);
    target.add(`${parentStripped}|${childTag}`);
  }
}

/** Computes dirty node & cell keys between the saved baseline XML and current XML. */
export function computeDirtyGridKeys(baselineXml: string, currentXml: string): string[] {
  if (baselineXml === currentXml) return [];
  const base = extractXmlValueSnapshot(baselineXml);
  const curr = extractXmlValueSnapshot(currentXml);
  const dirty = new Set<string>();

  for (const [k, v] of curr.entries()) {
    if (base.get(k) !== v) {
      addDirtyAliases(dirty, k);
    }
  }
  return Array.from(dirty);
}

/** LRU persistence of per-document custom column widths in VS Code `workspaceState`. */
export class GridColumnWidthStore {
  constructor(private readonly state?: vscode.Memento) {}

  get(uriKey: string): Record<string, number> {
    const bucket = this.readBucket();
    return { ...(bucket.byUri[uriKey] ?? {}) };
  }

  async set(uriKey: string, widths: Record<string, number>): Promise<void> {
    if (!this.state) return;
    const bucket = this.readBucket();
    const cleaned: Record<string, number> = {};
    for (const [colId, px] of Object.entries(widths)) {
      if (typeof px === 'number' && Number.isFinite(px) && px >= 40 && px <= 2000) {
        cleaned[colId] = Math.round(px);
      }
    }
    bucket.order = bucket.order.filter((u) => u !== uriKey);
    if (Object.keys(cleaned).length === 0) {
      delete bucket.byUri[uriKey];
    } else {
      bucket.byUri[uriKey] = cleaned;
      bucket.order.push(uriKey);
      while (bucket.order.length > MAX_PERSISTED_URIS) {
        const oldest = bucket.order.shift();
        if (oldest) delete bucket.byUri[oldest];
      }
    }
    await this.state.update(WIDTHS_STORAGE_KEY, bucket);
  }

  private readBucket(): PersistedWidthsBucket {
    const raw = this.state?.get<PersistedWidthsBucket>(WIDTHS_STORAGE_KEY);
    if (raw && Array.isArray(raw.order) && raw.byUri && typeof raw.byUri === 'object') {
      return { order: [...raw.order], byUri: { ...raw.byUri } };
    }
    return { order: [], byUri: {} };
  }
}

/** Host controller owning Grid ergonomics preferences, persisted widths, and dirty-cell baselines. */
export class GridErgonomicsController {
  private readonly baselines = new Map<string, string>();
  private readonly widthStore: GridColumnWidthStore;

  constructor(workspaceState?: vscode.Memento) {
    this.widthStore = new GridColumnWidthStore(workspaceState);
  }

  captureBaseline(uriKey: string, content: string): void {
    if (!this.baselines.has(uriKey)) {
      this.baselines.set(uriKey, content);
    }
  }

  markSaved(uriKey: string, content: string): void {
    this.baselines.set(uriKey, content);
  }

  clearUri(uriKey: string): void {
    this.baselines.delete(uriKey);
  }

  readPreferences(): GridPreferencesState {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
    const densityRaw = cfg.get<string>('grid.rowDensity', 'compact');
    return {
      stickyHeaders: cfg.get<boolean>('grid.stickyHeaders', true),
      freezeFirstColumn: cfg.get<boolean>('grid.freezeFirstColumn', true),
      rowDensity: densityRaw === 'comfortable' ? 'comfortable' : 'compact',
      showDirtyMarkers: cfg.get<boolean>('grid.showDirtyMarkers', true),
      showColorSwatches: cfg.get<boolean>('grid.showColorSwatches', true),
      showBase64Previews: cfg.get<boolean>('grid.showBase64Previews', true),
    };
  }

  async updatePreference(key: keyof GridPreferencesState, value: boolean | string): Promise<void> {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
    await cfg.update(`grid.${key}`, value, vscode.ConfigurationTarget.Global);
  }

  async saveColumnWidths(uriKey: string, widths: Record<string, number>): Promise<void> {
    await this.widthStore.set(uriKey, widths);
  }

  buildPreferencesMessage(uriKey: string, currentXml: string, includeWidths: boolean): HostToGridMessage {
    this.captureBaseline(uriKey, currentXml);
    const baseline = this.baselines.get(uriKey) ?? currentXml;
    return {
      type: 'gridPreferences',
      prefs: this.readPreferences(),
      ...(includeWidths ? { columnWidths: this.widthStore.get(uriKey) } : {}),
      dirtyKeys: computeDirtyGridKeys(baseline, currentXml),
      hiddenToolbarButtons: getHiddenToolbarButtons(),
    };
  }
}
