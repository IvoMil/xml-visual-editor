import { JSX } from 'preact';
import { SchemaElementNode } from '../../shared-protocol/schema-viewer-protocol';

export interface SchemaContextMenuState {
  x: number;
  y: number;
  node: SchemaElementNode;
  xpath: string;
}

interface SchemaContextMenuProps {
  menu: SchemaContextMenuState;
  onCopyXPath: (nodeId: string) => void;
  onOpenSource: (file: string, line: number, fullPath?: string) => void;
  onSwitchToTextView: (node: SchemaElementNode) => void;
  onClose: () => void;
}

export function SchemaContextMenu({
  menu,
  onCopyXPath,
  onOpenSource,
  onSwitchToTextView,
  onClose,
}: SchemaContextMenuProps): JSX.Element {
  const { node } = menu;
  return (
    <div
      class="sv-context-menu"
      role="menu"
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      onClick={(ev) => ev.stopPropagation()}
      onContextMenu={(ev) => ev.preventDefault()}
    >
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
        <span class="sv-context-icon">/</span>
        <span>Copy XPath</span>
      </button>
      {node.source ? (
        <button
          type="button"
          class="sv-context-item"
          role="menuitem"
          data-action="open-source"
          onClick={() => {
            onOpenSource(node.source!.file, node.source!.line, node.source!.fullPath);
            onClose();
          }}
        >
          <span class="sv-context-icon">{'\u2197'}</span>
          <span>
            Open XSD Source ({node.source.file}:{node.source.line})
          </span>
        </button>
      ) : null}
      <div class="sv-context-sep" />
      <button
        type="button"
        class="sv-context-item"
        role="menuitem"
        data-action="switch-text-view"
        onClick={() => {
          onSwitchToTextView(node);
          onClose();
        }}
      >
        <span class="sv-context-icon">{'</>'}</span>
        <span>Switch to Text View</span>
      </button>
    </div>
  );
}
