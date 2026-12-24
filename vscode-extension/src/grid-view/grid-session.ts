import {
  GridSelectionSnapshot,
  createEmptySelectionSnapshot,
} from '../shared-protocol/grid-protocol';

/**
 * Per-document state owned by a single open Grid View Custom Editor tab.
 *
 * Stored in `GridSessionRegistry` keyed by `document.uri.toString()` so opening
 * multiple XML files in Grid View simultaneously never clobbers another tab's
 * revision counter, selection snapshot, or debounce timer.
 */
export interface GridDocumentSession {
  readonly documentUri: string;
  revision: number;
  isWebviewReady: boolean;
  lastSelection: GridSelectionSnapshot;
  liveEditTimer: ReturnType<typeof setTimeout> | undefined;
}

/** Manages per-URI `GridDocumentSession` instances for `GridViewPanel`. */
export class GridSessionRegistry {
  private readonly sessions = new Map<string, GridDocumentSession>();

  createOrReplace(documentUri: string): GridDocumentSession {
    this.dispose(documentUri);
    const session: GridDocumentSession = {
      documentUri,
      revision: 0,
      isWebviewReady: false,
      lastSelection: createEmptySelectionSnapshot(),
      liveEditTimer: undefined,
    };
    this.sessions.set(documentUri, session);
    return session;
  }

  get(documentUri: string): GridDocumentSession | undefined {
    return this.sessions.get(documentUri);
  }

  has(documentUri: string): boolean {
    return this.sessions.has(documentUri);
  }

  nextRevision(documentUri: string): number {
    const session = this.sessions.get(documentUri);
    if (!session) return 0;
    session.revision += 1;
    return session.revision;
  }

  updateSelection(documentUri: string, selection: GridSelectionSnapshot): void {
    const session = this.sessions.get(documentUri);
    if (!session) return;
    session.lastSelection = selection;
  }

  getLastSelection(documentUri: string): GridSelectionSnapshot | undefined {
    return this.sessions.get(documentUri)?.lastSelection;
  }

  /** Returns the active count of open Grid View sessions (useful for tests/telemetry). */
  get size(): number {
    return this.sessions.size;
  }

  dispose(documentUri: string): boolean {
    const existing = this.sessions.get(documentUri);
    if (!existing) return false;
    if (existing.liveEditTimer !== undefined) {
      clearTimeout(existing.liveEditTimer);
      existing.liveEditTimer = undefined;
    }
    this.sessions.delete(documentUri);
    return true;
  }

  disposeAll(): void {
    for (const uri of Array.from(this.sessions.keys())) {
      this.dispose(uri);
    }
  }
}
