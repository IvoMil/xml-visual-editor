import { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { GridFocusedCell } from '../../shared-protocol/grid-protocol';
import { DiagramViewIcon, ListViewIcon, TextViewIcon } from '../../shared-protocol/view-icons';
import {
  AddChildIcon,
  AppendRowIcon,
  CollapseAllIcon,
  CopyCsvIcon,
  CopyXmlIcon,
  DeleteIcon,
  EditCellIcon,
  ExpandAllIcon,
  ExportCsvIcon,
  InsertAfterIcon,
  InsertBeforeIcon,
  InsertCommentIcon,
  MarkdownTableIcon,
  MoveArrowIcon,
  PasteIcon,
  SampleXmlIcon,
  SortDirIcon,
  XPathCalcIcon,
} from '../../shared-ui/action-icons';

export interface GridContextMenuState {
  x: number;
  y: number;
  cell: GridFocusedCell;
  inTableRow?: boolean;
  tableParentId?: string;
  tableKey?: string;
  columnId?: string;
  rowTagName?: string;
}

interface GridContextMenuProps {
  menu: GridContextMenuState;
  readOnly?: boolean;
  onCopyXml: () => void;
  onCopyValues: () => void;
  onExportTableCsv?: () => void;
  onCopyTableMarkdown?: () => void;
  onOpenXPathColumn?: () => void;
  onPaste: (position?: 'before' | 'after') => void;
  onEditCell: () => void;
  onInsertBefore?: () => void;
  onInsertAfter?: () => void;
  onAppendRow?: () => void;
  onAddChild?: () => void;
  onInsertComment?: () => void;
  onExpandFully?: () => void;
  onCollapseUnselected?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  onSortColumn?: (direction: 'asc' | 'desc') => void;
  onClearTableSort?: () => void;
  hasActiveTableSort?: boolean;
  onDeleteSelection: () => void;
  onOpenSchemaViewer: (cell: GridFocusedCell) => void;
  onOpenXsdView?: (view: 'diagram' | 'list', cell: GridFocusedCell) => void;
  onGenerateSampleXml?: () => void;
  onSwitchToTextView: (cell: GridFocusedCell) => void;
  onClose: () => void;
}

export function GridContextMenu({
  menu,
  readOnly = false,
  onCopyXml,
  onCopyValues,
  onExportTableCsv,
  onCopyTableMarkdown,
  onOpenXPathColumn,
  onPaste,
  onEditCell,
  onInsertBefore,
  onInsertAfter,
  onAppendRow,
  onAddChild,
  onInsertComment,
  onExpandFully,
  onCollapseUnselected,
  onMoveUp,
  onMoveDown,
  onMoveLeft,
  onMoveRight,
  onSortColumn,
  onClearTableSort,
  hasActiveTableSort = false,
  onDeleteSelection,
  onOpenSchemaViewer,
  onOpenXsdView,
  onGenerateSampleXml,
  onSwitchToTextView,
  onClose,
}: GridContextMenuProps): JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) {
      setPos({ left: menu.x, top: menu.y });
      return;
    }
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    const left = Math.min(Math.max(8, menu.x), maxLeft);
    // If opening below cursor would overflow bottom, flip above cursor when it fits, else clamp to bottom margin
    let top = menu.y;
    if (top + rect.height > window.innerHeight - 8) {
      const above = menu.y - rect.height;
      top = above >= 8 ? above : maxTop;
    }
    setPos({ left, top: Math.max(8, top) });
  }, [menu.x, menu.y]);

  return (
    <div
      ref={menuRef}
      class="g-context-menu"
      role="menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onClick={(ev) => ev.stopPropagation()}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      <button
        type="button"
        class="g-context-item"
        role="menuitem"
        data-action="copy-xml"
        onClick={() => { onCopyXml(); onClose(); }}
      >
        <span class="g-context-icon"><CopyXmlIcon size={14} /></span>
        <span>Copy XML</span>
        <span class="g-context-shortcut">Ctrl+C</span>
      </button>
      <button
        type="button"
        class="g-context-item"
        role="menuitem"
        data-action="copy-values"
        onClick={() => { onCopyValues(); onClose(); }}
      >
        <span class="g-context-icon"><CopyCsvIcon size={14} /></span>
        <span>Copy Values (CSV)</span>
        <span class="g-context-shortcut">Ctrl+Shift+C</span>
      </button>
      {menu.tableParentId && onExportTableCsv ? (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="export-table-csv"
          onClick={() => { onExportTableCsv(); onClose(); }}
        >
          <span class="g-context-icon"><ExportCsvIcon size={14} /></span>
          <span>Export Table to CSV…</span>
        </button>
      ) : null}
      {menu.tableParentId && onCopyTableMarkdown ? (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="copy-table-markdown"
          onClick={() => { onCopyTableMarkdown(); onClose(); }}
        >
          <span class="g-context-icon"><MarkdownTableIcon size={14} /></span>
          <span>Copy as Markdown Table</span>
        </button>
      ) : null}
      {!readOnly && menu.tableParentId && onOpenXPathColumn ? (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="open-xpath-column"
          onClick={() => { onOpenXPathColumn(); onClose(); }}
        >
          <span class="g-context-icon"><XPathCalcIcon size={14} /></span>
          <span>XPath Calculated / Populate Column…</span>
        </button>
      ) : null}
      {!readOnly ? (
        <>
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="paste-before"
            onClick={() => { onPaste('before'); onClose(); }}
          >
            <span class="g-context-icon"><PasteIcon size={14} /></span>
            <span>Paste Before</span>
            <span class="g-context-shortcut">Ctrl+V</span>
          </button>
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="paste-after"
            onClick={() => { onPaste('after'); onClose(); }}
          >
            <span class="g-context-icon"><PasteIcon size={14} /></span>
            <span>Paste After</span>
          </button>
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="edit-cell"
            onClick={() => { onEditCell(); onClose(); }}
          >
            <span class="g-context-icon"><EditCellIcon size={14} /></span>
            <span>Edit Cell</span>
            <span class="g-context-shortcut">F2</span>
          </button>
          <div class="g-context-sep" />
          {onInsertAfter ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="append-row-after"
              onClick={() => { onInsertAfter(); onClose(); }}
            >
              <span class="g-context-icon"><InsertAfterIcon size={14} /></span>
              <span>Insert After</span>
              <span class="g-context-shortcut">Ctrl+Enter</span>
            </button>
          ) : null}
          {onInsertBefore ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="insert-row-before"
              onClick={() => { onInsertBefore(); onClose(); }}
            >
              <span class="g-context-icon"><InsertBeforeIcon size={14} /></span>
              <span>Insert Before</span>
              <span class="g-context-shortcut">Ctrl+Shift+Enter</span>
            </button>
          ) : null}
          {onAppendRow ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="append-row"
              onClick={() => { onAppendRow(); onClose(); }}
            >
              <span class="g-context-icon"><AppendRowIcon size={14} /></span>
              <span>Append</span>
              <span class="g-context-shortcut">Ctrl+Alt+A</span>
            </button>
          ) : null}
          {onAddChild ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="add-child"
              onClick={() => { onAddChild(); onClose(); }}
            >
              <span class="g-context-icon"><AddChildIcon size={14} /></span>
              <span>Add Child</span>
              <span class="g-context-shortcut">Ctrl+Alt+Enter</span>
            </button>
          ) : null}
          {onInsertComment ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="insert-comment"
              onClick={() => { onInsertComment(); onClose(); }}
            >
              <span class="g-context-icon"><InsertCommentIcon size={14} /></span>
              <span>Insert Comment</span>
              <span class="g-context-shortcut">Ctrl+K</span>
            </button>
          ) : null}
        </>
      ) : null}
      <div class="g-context-sep" />
      {onExpandFully ? (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="expand-fully"
          onClick={() => { onExpandFully(); onClose(); }}
        >
          <span class="g-context-icon"><ExpandAllIcon size={14} /></span>
          <span>Expand Fully</span>
        </button>
      ) : null}
      {onCollapseUnselected ? (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="collapse-unselected"
          onClick={() => { onCollapseUnselected(); onClose(); }}
        >
          <span class="g-context-icon"><CollapseAllIcon size={14} /></span>
          <span>Collapse Unselected</span>
        </button>
      ) : null}
      {!readOnly ? (
        <>
          <div class="g-context-sep" />
          {onMoveUp ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="move-up"
              onClick={() => { onMoveUp(); onClose(); }}
            >
              <span class="g-context-icon"><MoveArrowIcon dir="up" size={14} /></span>
              <span>Move Up</span>
              <span class="g-context-shortcut">Alt+Up</span>
            </button>
          ) : null}
          {onMoveDown ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="move-down"
              onClick={() => { onMoveDown(); onClose(); }}
            >
              <span class="g-context-icon"><MoveArrowIcon dir="down" size={14} /></span>
              <span>Move Down</span>
              <span class="g-context-shortcut">Alt+Down</span>
            </button>
          ) : null}
          {menu.tableParentId && menu.columnId && onMoveLeft && onMoveRight ? (
            <>
              <button
                type="button"
                class="g-context-item"
                role="menuitem"
                data-action="move-left"
                onClick={() => { onMoveLeft(); onClose(); }}
              >
                <span class="g-context-icon"><MoveArrowIcon dir="left" size={14} /></span>
                <span>Move Left</span>
                <span class="g-context-shortcut">Alt+Left</span>
              </button>
              <button
                type="button"
                class="g-context-item"
                role="menuitem"
                data-action="move-right"
                onClick={() => { onMoveRight(); onClose(); }}
              >
                <span class="g-context-icon"><MoveArrowIcon dir="right" size={14} /></span>
                <span>Move Right</span>
                <span class="g-context-shortcut">Alt+Right</span>
              </button>
            </>
          ) : null}
          {menu.tableParentId && menu.columnId && !menu.columnId.endsWith('/<!--') && onSortColumn ? (
            <>
              <div class="g-context-sep" />
              <button
                type="button"
                class="g-context-item"
                role="menuitem"
                data-action="sort-asc"
                onClick={() => { onSortColumn('asc'); onClose(); }}
              >
                <span class="g-context-icon"><SortDirIcon dir="asc" size={14} /></span>
                <span>Sort Table Ascending</span>
              </button>
              <button
                type="button"
                class="g-context-item"
                role="menuitem"
                data-action="sort-desc"
                onClick={() => { onSortColumn('desc'); onClose(); }}
              >
                <span class="g-context-icon"><SortDirIcon dir="desc" size={14} /></span>
                <span>Sort Table Descending</span>
              </button>
              {hasActiveTableSort && onClearTableSort ? (
                <button
                  type="button"
                  class="g-context-item"
                  role="menuitem"
                  data-action="sort-clear"
                  onClick={() => { onClearTableSort(); onClose(); }}
                >
                  <span class="g-context-icon"><DeleteIcon size={14} /></span>
                  <span>Clear Table Sort</span>
                </button>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="delete"
            onClick={() => { onDeleteSelection(); onClose(); }}
          >
            <span class="g-context-icon"><DeleteIcon size={14} /></span>
            <span>Delete Selection</span>
            <span class="g-context-shortcut">Del</span>
          </button>
        </>
      ) : null}
      <div class="g-context-sep" />
      {readOnly && onOpenXsdView ? (
        <>
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="open-xsd-list"
            onClick={() => { onOpenXsdView('list', menu.cell); onClose(); }}
          >
            <span class="g-context-icon"><ListViewIcon size={14} /></span>
            <span>Open in XSD List View</span>
          </button>
          <button
            type="button"
            class="g-context-item"
            role="menuitem"
            data-action="open-xsd-diagram"
            onClick={() => { onOpenXsdView('diagram', menu.cell); onClose(); }}
          >
            <span class="g-context-icon"><DiagramViewIcon size={14} /></span>
            <span>Open in XSD Diagram View</span>
          </button>
          {onGenerateSampleXml ? (
            <button
              type="button"
              class="g-context-item"
              role="menuitem"
              data-action="generate-sample-xml"
              onClick={() => { onGenerateSampleXml(); onClose(); }}
            >
              <span class="g-context-icon"><SampleXmlIcon size={14} /></span>
              <span>Generate Sample XML File...</span>
            </button>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          class="g-context-item"
          role="menuitem"
          data-action="open-schema-viewer"
          onClick={() => { onOpenSchemaViewer(menu.cell); onClose(); }}
        >
          <span class="g-context-icon"><DiagramViewIcon size={14} /></span>
          <span>Open &lt;{menu.cell.label}&gt; in XSD Diagram View</span>
        </button>
      )}
      <button
        type="button"
        class="g-context-item"
        role="menuitem"
        data-action="switch-text-view"
        onClick={() => { onSwitchToTextView(menu.cell); onClose(); }}
      >
        <span class="g-context-icon"><TextViewIcon size={14} /></span>
        <span>Switch to Text View</span>
      </button>
    </div>
  );
}
