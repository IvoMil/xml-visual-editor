import { JSX } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

export interface ShortcutEntry {
  keys: string;
  description: string;
}

export interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

export const GRID_SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation & Expansion',
    items: [
      { keys: 'Arrow Keys', description: 'Move between rows or table cells' },
      { keys: 'Ctrl+Arrow', description: 'Jump to table boundary edge' },
      { keys: '+ / -', description: 'Expand or collapse selected element(s)' },
      { keys: 'F12', description: 'Toggle Table Mode ON / OFF on focused container' },
    ],
  },
  {
    title: 'Selection & Clipboard',
    items: [
      { keys: 'Shift+Click / Shift+Arrow', description: 'Extend row or 2D cell block selection' },
      { keys: 'Ctrl+A', description: 'Select entire active table' },
      { keys: 'Ctrl+C / Ctrl+Shift+C', description: 'Copy XML / Copy values as CSV' },
      { keys: 'Ctrl+V', description: 'Paste XML or Excel/CSV cells' },
    ],
  },
  {
    title: 'Editing & Validation',
    items: [
      { keys: 'F2 / Double-Click', description: 'Edit cell value or rename node' },
      { keys: 'Ctrl+Enter / Ctrl+Shift+Enter', description: 'Insert sibling row after / before' },
      { keys: 'Ctrl+Alt+Enter / Ctrl+K', description: 'Add child element / Insert comment' },
      { keys: 'Alt+Arrow', description: 'Move selected rows, columns, or cell block' },
      { keys: 'Ctrl+F / Ctrl+H', description: 'Find / Find & Replace in Grid' },
      { keys: 'Ctrl+.', description: 'Open Smart Fix menu for validation issue' },
    ],
  },
];

export const SCHEMA_VIEWER_SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Diagram Navigation',
    items: [
      { keys: 'Arrow Up / Down', description: 'Move to previous / next sibling node' },
      { keys: 'Arrow Right / Left', description: 'Step into child / back to parent node' },
      { keys: '+ / Enter', description: 'Expand selected element or compositor' },
      { keys: '- / Backspace', description: 'Collapse selected node' },
    ],
  },
  {
    title: 'Canvas & Actions',
    items: [
      { keys: 'Ctrl+Wheel', description: 'Zoom diagram in / out' },
      { keys: 'Right-Click', description: 'Open context menu (Copy XPath, Go to XSD, Export Docs)' },
      { keys: '?', description: 'Toggle this Keyboard Shortcuts reference' },
      { keys: 'Escape', description: 'Close menus or overlays' },
    ],
  },
];

interface ShortcutsOverlayProps {
  open: boolean;
  title: string;
  groups: readonly ShortcutGroup[];
  onClose: () => void;
}

/**
 * Shared accessible modal overlay displaying context-aware keyboard shortcuts
 * (toggled via `?` key or toolbar `?` button; dismissed via `Escape` or backdrop).
 */
export function ShortcutsOverlay({
  open,
  title,
  groups,
  onClose,
}: ShortcutsOverlayProps): JSX.Element | null {
  useLayoutEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return (): void => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      class="xve-sc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="shortcuts-overlay"
      onClick={onClose}
    >
      <div class="xve-sc-modal" onClick={(e) => e.stopPropagation()}>
        <header class="xve-sc-header">
          <h2 class="xve-sc-title">{title}</h2>
          <button
            type="button"
            class="xve-sc-close"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
          >
            {'\u00d7'}
          </button>
        </header>
        <div class="xve-sc-body">
          {groups.map((group) => (
            <section key={group.title} class="xve-sc-group">
              <h3 class="xve-sc-group-title">{group.title}</h3>
              <dl class="xve-sc-list">
                {group.items.map((item) => (
                  <div key={item.keys} class="xve-sc-row">
                    <dt class="xve-sc-keys">
                      <kbd>{item.keys}</kbd>
                    </dt>
                    <dd class="xve-sc-desc">{item.description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <footer class="xve-sc-footer">
          Press <kbd>?</kbd> anytime to toggle &middot; <kbd>Esc</kbd> to close
        </footer>
      </div>
    </div>
  );
}
