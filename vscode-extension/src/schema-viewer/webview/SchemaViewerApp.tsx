import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { SchemaViewerStore } from '../model/schema-store';
import { SchemaContextMenu, SchemaContextMenuState } from './SchemaContextMenu';
import { SchemaDiagramSvg } from './SchemaDiagramSvg';
import { SchemaListView } from './SchemaListView';
import { SchemaToolbar } from './SchemaToolbar';
import { SCHEMA_VIEWER_SHORTCUT_GROUPS, ShortcutsOverlay } from '../../shared-ui/ShortcutsOverlay';
import { ToolbarContextMenu, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';
import type { SchemaLayoutResult } from '../model/schema-layout';

function findBoxInLayout(layout: SchemaLayoutResult | null, id: string | null): { x: number; y: number; width: number; height: number } | undefined {
  if (!layout || !id) return undefined;
  return (
    layout.elements.find((e) => e.id === id) ??
    layout.compositors.find((c) => c.compositorId === id) ??
    layout.attributeBoxes.find((a) => a.id === id)
  );
}

interface SchemaViewerAppProps {
  store: SchemaViewerStore;
}

export function SchemaViewerApp({ store }: SchemaViewerAppProps): JSX.Element {
  const [snap, setSnap] = useState(() => store.getSnapshot());
  const [contextMenu, setContextMenu] = useState<SchemaContextMenuState | null>(null);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pendingAnchorRef = useRef<{
    nodeId: string;
    screenX: number;
    screenY: number;
    prevLayout: SchemaLayoutResult | null;
    wasExpanded: boolean;
    prevExpandedSize: number;
    allowParentFallback: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const sync = (): void => setSnap(store.getSnapshot());
    sync();
    return store.subscribe(sync);
  }, [store]);

  const captureAnchor = (nodeId: string | null, allowParentFallback = false): void => {
    const vp = viewportRef.current;
    const cur = store.getSnapshot();
    if (!vp || !nodeId || !cur.layout) return;
    const box = findBoxInLayout(cur.layout, nodeId);
    if (!box) return;
    pendingAnchorRef.current = {
      nodeId,
      screenX: box.x * cur.zoom - vp.scrollLeft,
      screenY: box.y * cur.zoom - vp.scrollTop,
      prevLayout: cur.layout,
      wasExpanded: cur.expandedIds.has(nodeId),
      prevExpandedSize: cur.expandedIds.size,
      allowParentFallback,
    };
  };

  // Preserve viewport position of expanded/collapsed node, or scroll newly selected node into view
  const lastScrolledId = useRef<string | null>(null);
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const layout = snap.layout;
    const anchor = pendingAnchorRef.current;
    if (anchor) {
      if (!vp) {
        pendingAnchorRef.current = null;
        return;
      }
      const expandedChanged = snap.expandedIds.has(anchor.nodeId) !== anchor.wasExpanded;
      const fellBackToParent =
        anchor.allowParentFallback &&
        snap.selectedNodeId !== anchor.nodeId &&
        snap.expandedIds.size !== anchor.prevExpandedSize;
      if (!layout || layout === anchor.prevLayout || (!expandedChanged && !fellBackToParent)) {
        return;
      }
      pendingAnchorRef.current = null;
      const boxAfter = findBoxInLayout(layout, anchor.nodeId) ?? findBoxInLayout(layout, snap.selectedNodeId);
      if (boxAfter) {
        const elLeft = boxAfter.x * snap.zoom;
        const elTop = boxAfter.y * snap.zoom;
        const elRight = (boxAfter.x + boxAfter.width) * snap.zoom;
        const elBottom = (boxAfter.y + boxAfter.height) * snap.zoom;
        let targetLeft = Math.max(0, elLeft - anchor.screenX);
        let targetTop = Math.max(0, elTop - anchor.screenY);
        const pad = 8;
        if (elLeft < targetLeft + pad) targetLeft = Math.max(0, elLeft - pad);
        else if (elRight > targetLeft + vp.clientWidth - pad) {
          targetLeft = Math.max(0, Math.min(elLeft - pad, elRight - vp.clientWidth + pad));
        }
        if (elTop < targetTop + pad) targetTop = Math.max(0, elTop - pad);
        else if (elBottom > targetTop + vp.clientHeight - pad) {
          targetTop = Math.max(0, Math.min(elTop - pad, elBottom - vp.clientHeight + pad));
        }
        vp.scrollLeft = targetLeft;
        vp.scrollTop = targetTop;
        lastScrolledId.current = snap.selectedNodeId;
      }
      return;
    }

    const selId = snap.selectedNodeId;
    if (!vp || !layout || !selId || selId === lastScrolledId.current) return;
    const targetBox = findBoxInLayout(layout, selId);
    if (!targetBox) return;
    lastScrolledId.current = selId;
    const elLeft = targetBox.x * snap.zoom;
    const elTop = targetBox.y * snap.zoom;
    const elRight = (targetBox.x + targetBox.width) * snap.zoom;
    const elBottom = (targetBox.y + targetBox.height) * snap.zoom;
    const visibleX = elLeft >= vp.scrollLeft && elRight <= vp.scrollLeft + vp.clientWidth;
    const visibleY = elTop >= vp.scrollTop && elBottom <= vp.scrollTop + vp.clientHeight;
    if (!visibleX || !visibleY) {
      vp.scrollTo({
        left: Math.max(0, elLeft - vp.clientWidth / 3),
        top: Math.max(0, elTop - vp.clientHeight / 3),
        behavior: 'auto',
      });
    }
  }, [snap.selectedNodeId, snap.layout, snap.zoom, snap.expandedIds]);

  // Keyboard navigation (Diagram mode: Arrow keys, + / - expand/collapse, Escape closes menu)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (ev.key === '?' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        ev.stopPropagation();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (ev.key === 'Escape' && contextMenu) {
        ev.preventDefault();
        ev.stopPropagation();
        setContextMenu(null);
        return;
      }

      if (store.getSnapshot().viewMode === 'list') return;

      switch (ev.key) {
        case 'ArrowDown':
          ev.preventDefault();
          ev.stopPropagation();
          store.navigate('down');
          break;
        case 'ArrowUp':
          ev.preventDefault();
          ev.stopPropagation();
          store.navigate('up');
          break;
        case 'ArrowRight': {
          ev.preventDefault();
          ev.stopPropagation();
          const curId = store.getSnapshot().selectedNodeId;
          if (curId && !store.getSnapshot().expandedIds.has(curId)) captureAnchor(curId);
          store.navigate('right');
          break;
        }
        case 'ArrowLeft':
          ev.preventDefault();
          ev.stopPropagation();
          store.navigate('left');
          break;
        case '+':
        case '=':
        case 'Enter': {
          ev.preventDefault();
          ev.stopPropagation();
          const curId = store.getSnapshot().selectedNodeId;
          if (curId) {
            captureAnchor(curId);
            store.expandAtId(curId);
          }
          break;
        }
        case '-':
        case 'Backspace': {
          ev.preventDefault();
          ev.stopPropagation();
          captureAnchor(store.getSnapshot().selectedNodeId, true);
          store.collapseAtCursor();
          break;
        }
      }
    };

    const onGlobalClick = (): void => setContextMenu(null);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onGlobalClick);
    return (): void => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onGlobalClick);
    };
  }, [store, contextMenu]);

  const highlightedIds = new Set(snap.searchHits.map((h) => h.nodeId));

  const handleFitView = (): void => {
    const vp = viewportRef.current;
    const layout = snap.layout;
    if (!vp || !layout || layout.width <= 0 || layout.height <= 0) return;
    const scaleX = (vp.clientWidth - 24) / layout.width;
    const scaleY = (vp.clientHeight - 24) / layout.height;
    const fit = Math.min(1, Math.max(0.4, Math.min(scaleX, scaleY)));
    store.setZoom(fit);
  };

  const handleExportSvg = (): void => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    store.exportSvg(serializer.serializeToString(svgRef.current));
  };

  const handleWheel = (ev: WheelEvent): void => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    const delta = ev.deltaY < 0 ? 0.1 : -0.1;
    store.setZoom(snap.zoom + delta);
  };

  const handleContextMenu = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    const elemGroup = target?.closest('.sv-element[data-node-id]');
    const nodeId = elemGroup?.getAttribute('data-node-id') ?? snap.selectedNodeId;
    if (!nodeId) return;
    const node = store.findElement(nodeId);
    if (!node) return;

    ev.preventDefault();
    ev.stopPropagation();
    store.selectNode(nodeId);

    const maxX = Math.max(8, window.innerWidth - 250);
    const maxY = Math.max(8, window.innerHeight - 200);
    setContextMenu({
      x: Math.min(ev.clientX, maxX),
      y: Math.min(ev.clientY, maxY),
      viewMode: 'diagram',
      node,
      xpath: store.getXPath(nodeId),
    });
  };

  const handleListContextMenu = (ev: MouseEvent, entry: (typeof listEntries)[number]): void => {
    const maxX = Math.max(8, window.innerWidth - 250);
    const maxY = Math.max(8, window.innerHeight - 200);
    setContextMenu({
      x: Math.min(ev.clientX, maxX),
      y: Math.min(ev.clientY, maxY),
      viewMode: 'list',
      listEntry: entry,
    });
  };

  const selectAndFocus = (id: string): void => {
    store.selectNode(id);
    viewportRef.current?.focus();
  };

  const listEntries =
    snap.overview?.listEntries ??
    (snap.overview
      ? [
          ...snap.overview.rootElements.map((s) => ({
            id: s.id,
            kind: 'element' as const,
            name: s.name,
            documentation: s.documentation,
            source: s.source,
            canOpenDiagram: true,
          })),
          ...snap.overview.complexTypes.map((s) => ({
            id: s.id,
            kind: 'complexType' as const,
            name: s.name,
            documentation: s.documentation,
            source: s.source,
            canOpenDiagram: true,
          })),
          ...snap.overview.simpleTypes.map((s) => ({
            id: s.id,
            kind: 'simpleType' as const,
            name: s.name,
            documentation: s.documentation,
            source: s.source,
            canOpenDiagram: true,
          })),
        ]
      : []);

  return (
    <div
      class="sv-app"
      data-diagram-theme={snap.diagramTheme}
      onClick={() => setContextMenu(null)}
    >
      <SchemaToolbar
        overview={snap.overview}
        rootNode={snap.rootNode}
        viewMode={snap.viewMode}
        breadcrumb={snap.breadcrumb}
        showInlineDocs={snap.showInlineDocs}
        showAttributes={snap.showAttributes}
        hiddenToolbarButtons={snap.hiddenToolbarButtons}
        zoom={snap.zoom}
        searchQuery={snap.searchQuery}
        searchHits={snap.searchHits}
        onSetViewMode={(m) => store.setViewMode(m)}
        onSwitchToGridView={() => store.switchXsdView('grid')}
        onSwitchToTextView={() => store.switchXsdView('text')}
        onSelectRootSymbol={(id, kind) => store.selectRootSymbol(id, kind)}
        onSelectBreadcrumb={selectAndFocus}
        onToggleDocs={() => store.toggleInlineDocs()}
        onToggleAttrs={() => store.toggleAttributes()}
        onZoomChange={(z) => store.setZoom(z)}
        onFitView={handleFitView}
        onSearchChange={(q) => store.setSearchQuery(q)}
        onJumpToHit={(hit) => {
          store.jumpToSearchHit(hit);
          viewportRef.current?.focus();
        }}
        onExportSvg={handleExportSvg}
        onExportHtmlDocs={() => store.exportHtmlDocs()}
        diagramTheme={snap.diagramTheme}
        onChangeDiagramTheme={(theme) => store.setDiagramTheme(theme)}
        onGenerateSampleXml={() =>
          store.generateSampleXml(
            snap.rootNode?.id.startsWith('el:/') ? snap.rootNode.name : undefined,
          )
        }
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenToolbarMenu={(t) => { setContextMenu(null); setToolbarMenu(t); }}
      />

      <div class="sv-workspace">
        {snap.viewMode === 'list' && snap.overview ? (
          <SchemaListView
            entries={listEntries}
            selectedEntryId={snap.selectedListEntryId}
            searchQuery={snap.searchQuery}
            onSelectEntry={(entry) => store.selectListEntry(entry)}
            onOpenDiagram={(entry) => store.openListEntryInDiagram(entry)}
            onOpenInclude={(loc) => store.openIncludeFile(loc)}
            onContextMenuEntry={handleListContextMenu}
          />
        ) : (
          <div
            ref={viewportRef}
            class="sv-canvas-viewport"
            tabIndex={0}
            onClick={() => viewportRef.current?.focus()}
            onWheel={handleWheel}
            onContextMenu={handleContextMenu}
          >
            {snap.layout ? (
              <SchemaDiagramSvg
                layout={snap.layout}
                selectedNodeId={snap.selectedNodeId}
                highlightedIds={highlightedIds}
                zoom={snap.zoom}
                onSelectElement={selectAndFocus}
                onToggleElement={(id) => {
                  store.selectNode(id);
                  captureAnchor(id);
                  store.toggleExpandElement(id);
                  viewportRef.current?.focus();
                }}
                onToggleCompositor={(id) => {
                  store.selectNode(id);
                  captureAnchor(id);
                  store.toggleExpandCompositor(id);
                  viewportRef.current?.focus();
                }}
                svgRef={(el) => {
                  svgRef.current = el;
                }}
              />
            ) : (
              <div class="sv-empty-state">
                <p>{snap.emptyMessage ?? 'Loading XSD Schema diagram...'}</p>
                {snap.canLoadSchema ? (
                  <button
                    type="button"
                    class="sv-btn active"
                    onClick={() => store.requestLoadSchema()}
                  >
                    Load XSD Schema...
                  </button>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>

      {contextMenu ? (
        <SchemaContextMenu
          menu={contextMenu}
          onCopyXPath={(id) => store.copyXPath(id)}
          onOpenSource={(file, line, fullPath) => store.openSource(file, line, fullPath)}
          onOpenDiagram={(entry) => store.openListEntryInDiagram(entry)}
          onSwitchToListView={() => store.setViewMode('list')}
          onSwitchToGridView={() => store.switchXsdView('grid')}
          onSwitchToTextView={(node, line) =>
            node ? store.switchToTextView(node) : store.switchXsdView('text', line)
          }
          onGenerateSampleXml={(rootHint) => store.generateSampleXml(rootHint)}
          onClose={() => setContextMenu(null)}
        />
      ) : null}

      <ShortcutsOverlay
        open={shortcutsOpen}
        title="XSD Schema Viewer Keyboard Shortcuts"
        groups={SCHEMA_VIEWER_SHORTCUT_GROUPS}
        onClose={() => setShortcutsOpen(false)}
      />
      <ToolbarContextMenu
        target={toolbarMenu}
        onDisable={(payload) => store.disableFeature(payload)}
        onOpenSettings={(key) => store.openSettings(key)}
        onClose={() => setToolbarMenu(null)}
      />
    </div>
  );
}
