import {
  HostToSchemaViewerMessage,
  SchemaChildItem,
  SchemaElementNode,
  SchemaGlobalSymbol,
  SchemaListEntry,
  SchemaOverview,
  SchemaViewMode,
  SchemaViewerToHostMessage,
} from '../../shared-protocol/schema-viewer-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';
import { computeSchemaLayout, SchemaLayoutResult } from './schema-layout';
import {
  collectExpandIdsToDepth,
  collectNestedCompositorIds,
  collectSearchHits,
  createNavIndex,
  indexElements,
  NavIndex,
  resolveElementForNavId,
  resolveInitialListEntryId,
  SchemaSearchHit,
} from './schema-nav-index';

import type { DiagramThemeId } from './diagram-theme-palette';
import type { DisableFeaturePayload } from '../../shared-protocol/toolbar-menu-protocol';
export type { SchemaSearchHit } from './schema-nav-index';

export interface SchemaViewerSnapshot {
  overview: SchemaOverview | null;
  rootNode: SchemaElementNode | null;
  layout: SchemaLayoutResult | null;
  viewMode: SchemaViewMode;
  selectedListEntryId: string | null;
  selectedNodeId: string | null;
  selectedNode: SchemaElementNode | null;
  breadcrumb: SchemaElementNode[];
  expandedIds: ReadonlySet<string>;
  showInlineDocs: boolean;
  showAttributes: boolean;
  hiddenToolbarButtons: string[];
  diagramTheme: DiagramThemeId;
  zoom: number;
  searchQuery: string;
  searchHits: SchemaSearchHit[];
  emptyMessage: string | null;
  canLoadSchema: boolean;
  version: number;
}

type Listener = () => void;

export class SchemaViewerStore {
  private overview: SchemaOverview | null = null;
  private rootNode: SchemaElementNode | null = null;
  private viewMode: SchemaViewMode = 'diagram';
  private selectedListEntryId: string | null = null;
  private nav: NavIndex = createNavIndex();
  private expandedIds = new Set<string>();
  private selectedNodeId: string | null = null;
  private showInlineDocs = true;
  private showAttributes = true;
  private hiddenToolbarButtons: string[] = [];
  private diagramTheme: DiagramThemeId = 'auto';
  private zoom = 1;
  private searchQuery = '';
  private emptyMessage: string | null = null;
  private canLoadSchema = false;
  private version = 0;
  private listeners = new Set<Listener>();
  private cachedSnapshot: SchemaViewerSnapshot | null = null;

  constructor(
    private readonly transport: WebviewTransport<
      SchemaViewerToHostMessage,
      HostToSchemaViewerMessage
    >,
  ) {}

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    this.version++;
    this.cachedSnapshot = null;
    for (const fn of this.listeners) fn();
  }

  private reindex(): void {
    this.nav = createNavIndex();
    if (this.rootNode) {
      indexElements(this.rootNode, [], null, this.showAttributes, this.nav);
    }
  }

  private resolveElementForNavId(navId: string | null): SchemaElementNode | null {
    return resolveElementForNavId(this.nav, navId);
  }

  private emitSelection(): void {
    const elem = this.resolveElementForNavId(this.selectedNodeId);
    if (!elem) return;
    const elementPath = this.getElementPath(elem.id);
    this.transport.postMessage({
      type: 'elementSelected',
      nodeId: elem.id,
      elementName: elem.name,
      typeName: elem.typeName,
      elementPath,
      source: elem.source,
    });
  }

  getElementPath(nodeId: string): string[] {
    const elem = this.resolveElementForNavId(nodeId);
    if (!elem) return [];
    const pathNodes = this.nav.pathById.get(elem.id) ?? [];
    return pathNodes.map((n) => n.name);
  }

  getXPath(nodeId: string): string {
    const segs = this.getElementPath(nodeId);
    return segs.length > 0 ? `/${segs.join('/')}` : '/';
  }

  getSnapshot(): SchemaViewerSnapshot {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const layout = this.rootNode
      ? computeSchemaLayout(this.rootNode, {
          expandedIds: this.expandedIds,
          showInlineDocs: this.showInlineDocs,
          showAttributes: this.showAttributes,
        })
      : null;

    const selectedNode = this.resolveElementForNavId(this.selectedNodeId);
    const breadcrumb = selectedNode ? this.nav.pathById.get(selectedNode.id) ?? [] : [];
    const searchHits: SchemaSearchHit[] = [];
    const q = this.searchQuery.trim().toLowerCase();
    if (q && this.rootNode) {
      collectSearchHits(this.rootNode, [], q, searchHits);
    }

    this.cachedSnapshot = {
      overview: this.overview,
      rootNode: this.rootNode,
      layout,
      viewMode: this.viewMode,
      selectedListEntryId: this.selectedListEntryId,
      selectedNodeId: this.selectedNodeId,
      selectedNode,
      breadcrumb,
      expandedIds: new Set(this.expandedIds),
      showInlineDocs: this.showInlineDocs,
      showAttributes: this.showAttributes,
      hiddenToolbarButtons: this.hiddenToolbarButtons,
      diagramTheme: this.diagramTheme,
      zoom: this.zoom,
      searchQuery: this.searchQuery,
      searchHits,
      emptyMessage: this.emptyMessage,
      canLoadSchema: this.canLoadSchema,
      version: this.version,
    };
    return this.cachedSnapshot;
  }

  handleHostMessage(msg: HostToSchemaViewerMessage): void {
    if (msg.type === 'showMessage') {
      this.overview = null;
      this.rootNode = null;
      this.emptyMessage = msg.message;
      this.canLoadSchema = Boolean(msg.canLoadSchema);
      this.notify();
      return;
    }

    if (msg.type === 'setViewMode') { this.setViewMode(msg.mode); return; }
    if (msg.type === 'setDiagramTheme') { this.diagramTheme = msg.theme; this.notify(); return; }
    if (msg.type === 'uiConfig') {
      this.hiddenToolbarButtons = msg.hiddenToolbarButtons;
      this.showInlineDocs = msg.showInlineDocs;
      this.showAttributes = msg.showAttributes;
      this.reindex();
      this.notify();
      return;
    }

    if (msg.type === 'loadSchema') {
      this.emptyMessage = null;
      this.canLoadSchema = false;
      this.overview = msg.overview;
      this.rootNode = msg.rootNode;
      if (msg.initialViewMode) this.viewMode = msg.initialViewMode;
      this.reindex();
      this.expandedIds = new Set<string>();
      if (msg.initialExpandedIds && msg.initialExpandedIds.length > 0) {
        for (const id of msg.initialExpandedIds) this.expandedIds.add(id);
      } else {
        collectExpandIdsToDepth(msg.rootNode, 2, 0, this.expandedIds);
      }
      this.selectedNodeId =
        msg.selectedNodeId && this.nav.byId.has(msg.selectedNodeId)
          ? msg.selectedNodeId
          : msg.rootNode.id;
      const entries = msg.overview.listEntries ?? [];
      const focusNode = this.resolveElementForNavId(this.selectedNodeId);
      this.selectedListEntryId = resolveInitialListEntryId(
        entries,
        focusNode,
        msg.rootNode.name,
        this.selectedListEntryId,
      );
      this.notify();
      this.emitSelection();
      return;
    }

    if (msg.type === 'expandNodeResult') {
      const target = this.nav.byId.get(msg.nodeId);
      if (target) {
        target.compositor = msg.compositor;
        target.attributes = msg.attributes;
        if (msg.enclosureTypeName) target.enclosureTypeName = msg.enclosureTypeName;
        this.expandedIds.add(msg.nodeId);
        if (msg.compositor) collectNestedCompositorIds(msg.compositor, this.expandedIds);
        this.reindex();
        this.notify();
      }
    }
  }

  selectNode(navId: string): void {
    const valid =
      this.nav.byId.has(navId) ||
      this.nav.compositorById.has(navId) ||
      this.nav.attrOwnerById.has(navId);
    if (this.selectedNodeId === navId || !valid) return;
    this.selectedNodeId = navId;
    this.notify();
    this.emitSelection();
  }

  expandAtId(navId: string): void {
    if (this.nav.compositorById.has(navId)) {
      if (!this.expandedIds.has(navId)) {
        this.expandedIds.add(navId);
        this.notify();
      }
      return;
    }
    this.expandElement(navId);
  }

  expandElement(nodeId: string): void {
    const node = this.nav.byId.get(nodeId);
    if (!node || node.isRecursive) return;
    if (node.compositor || (node.attributes && node.attributes.length > 0)) {
      this.expandedIds.add(nodeId);
      if (node.compositor) collectNestedCompositorIds(node.compositor, this.expandedIds);
      this.notify();
    } else if (node.hasChildren) {
      const pathNodes = this.nav.pathById.get(nodeId) ?? [];
      const ancestorTypes = pathNodes
        .slice(0, -1)
        .map((n) => n.typeName)
        .filter((t): t is string => Boolean(t));
      this.transport.postMessage({
        type: 'requestExpand',
        nodeId,
        elementName: node.name,
        typeName: node.typeName,
        ancestorTypes,
      });
    }
  }

  collapseElement(nodeId: string): boolean {
    if (!this.expandedIds.has(nodeId)) return false;
    this.expandedIds.delete(nodeId);
    this.notify();
    return true;
  }

  toggleExpandElement(nodeId: string): void {
    if (this.expandedIds.has(nodeId)) {
      this.collapseElement(nodeId);
    } else {
      this.expandElement(nodeId);
    }
  }

  toggleExpandCompositor(compositorId: string): void {
    if (this.expandedIds.has(compositorId)) {
      this.expandedIds.delete(compositorId);
    } else {
      this.expandedIds.add(compositorId);
    }
    this.notify();
  }

  /** Keyboard navigation across elements, attributes boxes, and nested compositors */
  navigate(direction: 'up' | 'down' | 'left' | 'right'): void {
    const curId = this.selectedNodeId;
    if (!curId) {
      if (this.rootNode) this.selectNode(this.rootNode.id);
      return;
    }

    const parentId = this.nav.navParentById.get(curId);

    if (direction === 'left') {
      if (parentId) this.selectNode(parentId);
      return;
    }

    if (direction === 'right') {
      // Nested compositor (e.g. choice): expand if collapsed, otherwise enter first child
      if (this.nav.compositorById.has(curId)) {
        if (!this.expandedIds.has(curId)) {
          this.expandedIds.add(curId);
          this.notify();
          return;
        }
        const compChildren = this.nav.navChildrenById.get(curId) ?? [];
        if (compChildren.length > 0) {
          this.selectNode(compChildren[0]);
        }
        return;
      }

      const node = this.nav.byId.get(curId);
      if (!node || !node.hasChildren || node.isRecursive) return;
      if (!this.expandedIds.has(curId)) {
        this.expandElement(curId);
        return;
      }
      if (node.compositor && !this.expandedIds.has(node.compositor.id)) {
        this.expandedIds.add(node.compositor.id);
        this.notify();
      }
      const children = this.nav.navChildrenById.get(curId) ?? [];
      if (children.length > 0) {
        this.selectNode(children[0]);
      }
      return;
    }

    // ArrowUp / ArrowDown: step across ALL siblings in the same spine (attributes, elements, compositors)
    if (parentId) {
      const siblings = this.nav.navChildrenById.get(parentId) ?? [];
      const idx = siblings.indexOf(curId);
      if (idx !== -1) {
        const nextIdx = direction === 'down' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < siblings.length) {
          this.selectNode(siblings[nextIdx]);
        }
      }
    }
  }

  /** Keyboard `-`: collapse selected element or compositor, otherwise collapse parent. */
  collapseAtCursor(): void {
    const curId = this.selectedNodeId;
    if (!curId) return;
    if (this.collapseElement(curId)) return;
    const parentId = this.nav.navParentById.get(curId);
    if (parentId) {
      this.selectNode(parentId);
      this.collapseElement(parentId);
    }
  }

  toggleInlineDocs(): void {
    this.showInlineDocs = !this.showInlineDocs;
    this.notify();
  }

  toggleAttributes(): void {
    this.showAttributes = !this.showAttributes;
    this.reindex();
    if (this.selectedNodeId && this.selectedNodeId.startsWith('attrs-') && !this.showAttributes) {
      const owner = this.selectedNodeId.slice('attrs-'.length);
      this.selectedNodeId = this.nav.byId.has(owner) ? owner : this.rootNode?.id ?? null;
    }
    this.notify();
  }

  setZoom(nextZoom: number): void {
    this.zoom = Math.max(0.35, Math.min(2.5, Math.round(nextZoom * 100) / 100));
    this.notify();
  }

  setSearchQuery(q: string): void {
    this.searchQuery = q;
    this.notify();
  }

  jumpToSearchHit(hit: SchemaSearchHit): void {
    for (const id of hit.pathIds) {
      if (id !== hit.nodeId) this.expandedIds.add(id);
    }
    this.selectedNodeId = hit.nodeId;
    this.notify();
    this.emitSelection();
  }

  setViewMode(mode: SchemaViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.notify();
  }

  selectListEntry(entry: SchemaListEntry): void {
    this.selectedListEntryId = entry.id;
    this.notify();
    if (entry.kind !== 'comment' && entry.kind !== 'include' && entry.kind !== 'import') {
      this.transport.postMessage({
        type: 'elementSelected',
        nodeId: entry.id,
        elementName: entry.name,
        typeName: entry.typeName ?? (entry.kind !== 'element' ? entry.name : undefined),
        elementPath: [entry.name],
        source: entry.source,
      });
    }
  }

  openListEntryInDiagram(entry: SchemaListEntry): void {
    this.selectedListEntryId = entry.id;
    this.viewMode = 'diagram';
    this.notify();
    if (
      entry.kind === 'element' ||
      entry.kind === 'complexType' ||
      entry.kind === 'simpleType' ||
      entry.kind === 'group' ||
      entry.kind === 'attributeGroup'
    ) {
      this.selectRootSymbol(entry.id, entry.kind);
    }
  }

  openIncludeFile(location: string): void {
    this.transport.postMessage({ type: 'openIncludeFile', location });
  }

  selectRootSymbol(symbolId: string, kind: SchemaGlobalSymbol['kind']): void {
    this.transport.postMessage({ type: 'selectRootSymbol', symbolId, kind });
  }

  copyXPath(nodeId: string): void {
    this.transport.postMessage({ type: 'copyXPath', xpath: this.getXPath(nodeId) });
  }

  openSource(file: string, line: number, fullPath?: string): void {
    this.transport.postMessage({ type: 'openSourceLocation', file, line, fullPath });
  }

  switchToTextView(node?: SchemaElementNode | null): void {
    const resolved = node ?? this.resolveElementForNavId(this.selectedNodeId);
    this.transport.postMessage({ type: 'switchToTextView', file: resolved?.source?.file, line: resolved?.source?.line, fullPath: resolved?.source?.fullPath });
  }
  switchXsdView(targetView: 'diagram' | 'list' | 'grid' | 'text', line?: number): void {
    const resolved = this.resolveElementForNavId(this.selectedNodeId);
    this.transport.postMessage({ type: 'switchXsdView', targetView, symbolName: resolved?.name, line: line ?? resolved?.source?.line });
  }
  requestLoadSchema(): void { this.transport.postMessage({ type: 'requestLoadSchema' }); }
  exportSvg(svgContent: string): void {
    this.transport.postMessage({ type: 'exportSvg', svgContent, suggestedFilename: this.rootNode ? `${this.rootNode.name}.svg` : 'schema.svg' });
  }
  exportHtmlDocs(): void { this.transport.postMessage({ type: 'exportHtmlDocs' }); }
  setDiagramTheme(theme: DiagramThemeId): void {
    this.diagramTheme = theme;
    this.transport.postMessage({ type: 'setDiagramTheme', theme });
    this.notify();
  }
  generateSampleXml(rootElement?: string): void { this.transport.postMessage({ type: 'generateSampleXml', rootElement }); }
  disableFeature(payload: DisableFeaturePayload): void { this.transport.postMessage({ type: 'disableFeature', payload }); }
  openSettings(query?: string): void { this.transport.postMessage({ type: 'openSettings', query }); }
  findElement(id: string): SchemaElementNode | undefined { return this.resolveElementForNavId(id) ?? undefined; }
}
export type { SchemaChildItem };
