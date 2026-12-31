import { JSX } from 'preact';
import {
  SchemaElementNode,
  SchemaListEntry,
  SchemaViewMode,
} from '../../shared-protocol/schema-viewer-protocol';
import {
  DiagramViewIcon,
  GridViewIcon,
  ListViewIcon,
  TextViewIcon,
} from '../../shared-protocol/view-icons';
import { CopyXPathIcon, OpenSourceIcon, SampleXmlIcon } from '../../shared-ui/action-icons';

export interface SchemaContextMenuState {
  x: number;
  y: number;
  viewMode: SchemaViewMode;
  node?: SchemaElementNode;
  listEntry?: SchemaListEntry;
  xpath?: string;
}

interface SchemaContextMenuProps {
  menu: SchemaContextMenuState;
  onCopyXPath: (nodeId: string) => void;
  onOpenSource: (file: string, line: number, fullPath?: string) => void;
  onOpenDiagram?: (entry: SchemaListEntry) => void;
  onSwitchToListView: () => void;
  onSwitchToGridView: () => void;
  onSwitchToTextView: (node?: SchemaElementNode, line?: number) => void;
  onGenerateSampleXml: (rootElement?: string) => void;
  onClose: () => void;
}

export function SchemaContextMenu({
  menu,
  onCopyXPath,
  onOpenSource,
  onOpenDiagram,
  onSwitchToListView,
  onSwitchToGridView,
  onSwitchToTextView,
  onGenerateSampleXml,
  onClose,
}: SchemaContextMenuProps): JSX.Element {
  const { node, listEntry, viewMode } = menu;
  const source = node?.source ?? listEntry?.source;
  return (
    <div
      class="sv-context-menu"
      role="menu"
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      onClick={(ev) => ev.stopPropagation()}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      {node ? (
        <button
          type="button"
          class="sv-context-item"
          role="menuitem"
          data-action="copy-xpath"
          onClick={() => {
            onCopyXPath(node.id);
            onClose();
          }}
        >
          <span class="sv-context-icon"><CopyXPathIcon size={14} /></span>
          <span>Copy XPath</span>
        </button>
      ) : null}
      {source ? (
        <button
          type="button"
          class="sv-context-item"
          role="menuitem"
          data-action="open-source"
          onClick={() => {
            onOpenSource(source.file, source.line, source.fullPath);
            onClose();
          }}
        >
          <span class="sv-context-icon"><OpenSourceIcon size={14} /></span>
          <span>
            Open XSD Source ({source.file}:{source.line})
          </span>
        </button>
      ) : null}
      <div class="sv-context-sep" />
      {viewMode === 'list' && listEntry?.canOpenDiagram && onOpenDiagram ? (
        <button
          type="button"
          class="sv-context-item"
          role="menuitem"
          data-action="open-xsd-diagram"
          onClick={() => {
            onOpenDiagram(listEntry);
            onClose();
          }}
        >
          <span class="sv-context-icon">
            <DiagramViewIcon size={13} />
          </span>
          <span>Open in XSD Diagram View</span>
        </button>
      ) : null}
      {viewMode === 'diagram' ? (
        <button
          type="button"
          class="sv-context-item"
          role="menuitem"
          data-action="open-xsd-list"
          onClick={() => {
            onSwitchToListView();
            onClose();
          }}
        >
          <span class="sv-context-icon">
            <ListViewIcon size={13} />
          </span>
          <span>Open in XSD List View</span>
        </button>
      ) : null}
      <button
        type="button"
        class="sv-context-item"
        role="menuitem"
        data-action="open-xsd-grid"
        onClick={() => {
          onSwitchToGridView();
          onClose();
        }}
      >
        <span class="sv-context-icon">
          <GridViewIcon size={13} />
        </span>
        <span>Open in XSD Grid View</span>
      </button>
      <button
        type="button"
        class="sv-context-item"
        role="menuitem"
        data-action="switch-text-view"
        onClick={() => {
          onSwitchToTextView(node, source?.line);
          onClose();
        }}
      >
        <span class="sv-context-icon">
          <TextViewIcon size={13} />
        </span>
        <span>Switch to Text View</span>
      </button>
      <div class="sv-context-sep" />
      <button
        type="button"
        class="sv-context-item"
        role="menuitem"
        data-action="generate-sample-xml"
        onClick={() => {
          const rootHint =
            listEntry?.kind === 'element'
              ? listEntry.name
              : node?.id.startsWith('el:/')
                ? node.id.slice(4).split('/')[0]
                : undefined;
          onGenerateSampleXml(rootHint);
          onClose();
        }}
      >
        <span class="sv-context-icon"><SampleXmlIcon size={14} /></span>
        <span>Generate Sample XML File...</span>
      </button>
    </div>
  );
}
