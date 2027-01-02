[Home](Home.md) › Grid Editor

# Grid Editor

The **XML Grid Editor** displays XML documents as expandable hierarchical trees and auto-detected spreadsheet tables, backed by atomic `Ctrl+Z` / `Ctrl+Y` undo/redo and live Helper Panel sync.

![XML Grid Editor in Visual Studio Light theme](../../vscode-extension/resources/screenshots/grid-editor-light.png)

![Full Grid Editor toolbar](../../vscode-extension/resources/screenshots/grid-toolbar-full-light.png)

## Tree Mode, Table Mode & Flip Axes

- **Auto-Detected Tables**: Repeated sibling elements (such as `<station>` or `<item>` rows) render automatically as a table with columns in XML document order, including inline green `<!--` comment cells.
- **Toggle Table / Tree Mode (`F12`)**: Click the table toggle button (`⊟` / `⊞`) on any group or press `F12` to switch between table layout and nested tree layout while keeping your active cell focused:

![Table Mode versus Tree Mode toggle](../../vscode-extension/resources/screenshots/grid-table-vs-tree-light.png)

- **Flip Axes (`⇆`) & Hybrid Drill-Down**: Click `⇆` to transpose table rows and columns in place. Complex child cells (nested sub-elements with children or attributes) expand inline inside either orientation:

![Flip Axes normal versus transposed table with nested drill-down](../../vscode-extension/resources/screenshots/grid-flip-axes-light.png)

- **Expand / Collapse & Column Widths**: Use `+` / `-`, chevron clicks, toolbar **Expand Fully** / **Collapse Unselected**, draggable column borders, double-click border auto-fit, or **Optimal Widths** (custom widths are persisted per file).

> Looking for **Pin Headers**, **Freeze ID**, **Compact / Comfortable density**, **Dirty markers**, **Series Auto-Fill**, **Color Swatches & Base64 Previews**, **XPath Calculated Columns**, **Copy as Markdown Table**, or **Regex & Lookup-Table Replace**? See **[Grid Pro: Auto-Fill, XPath Columns & Replace](Grid-Pro-Editing.md)**.

## Inline Editing, Enum Pickers & Header Rename

- **Edit Value**: Double-click any cell (or press `F2` / start typing directly on a focused cell). Existing text is highlighted so typing replaces it immediately, while pressing `←`/`↑` moves the caret to the start and `→`/`↓` moves it to the end:

![Inline cell editing after double-click in Grid Editor](../../vscode-extension/resources/screenshots/grid-inline-edit-light.png)

- **Enumeration & Boolean Pickers**: Double-clicking a cell backed by XSD enumerations or `xs:boolean` opens a filterable dropdown pre-selected to the current value:

![Inline XSD enumeration picker in Grid Editor](../../vscode-extension/resources/screenshots/grid-enum-picker-light.png)

- **Rename Element / Column Header**: Double-click an element name, attribute name, or column header to rename it with schema-aware autocomplete suggestions (free typing is still allowed):

![Column header inline rename with schema autocomplete](../../vscode-extension/resources/screenshots/grid-header-rename-light.png)

- **Comments (`Ctrl+K`)**: Press `Ctrl+K` (or right-click → **Insert Comment**) to insert a comment before the focused node. Comments appear inline in the green `<!--` column and are selectable, editable, draggable, and deletable with `Delete`:

![Inline XML comments column in Grid Editor](../../vscode-extension/resources/screenshots/grid-comment-cell-light.png)

## Empty XML Files in Grid View

When you open an empty `.xml` file directly in Grid View, you don't need to switch to Text View first:

- **Type a root element name** in the auto-focused input and press `Enter` (optionally including `<?xml version="1.0" encoding="UTF-8"?>`).
- **Paste XML or tabular data (`Ctrl+V`)** anywhere on the empty Grid View to populate the document directly.
- Click **Generate from XSD…** to scaffold a schema-valid XML document, or **Switch to Text View** at any time.

![Empty XML document ready to edit directly in Grid View](../../vscode-extension/resources/screenshots/grid-empty-state-light.png)

## Selection, Context Menu, Clipboard & Drag-and-Drop

- **Selection**: Click a cell, row number, or column header, or extend with `Shift+Click`, `Ctrl+Click`, `Shift+Arrow`, `Ctrl+Shift+Arrow`, and `Ctrl+A`. Clicking a **parent element or repeated group header** (for example `<item> (6)`) selects the **entire section** — highlighting the header, left rail (in both Table Mode ON and Table Mode OFF), and all descendant rows/table cells — and applies copy, move, rename, insert-after, and delete operations to the whole section.
- **Row ↔ Cell Arrow Navigation**: When a table row is highlighted, press **`→`** to enter its first cell (then use Arrow keys to move across cells). From the **leftmost cell**, press **`←`** to select the whole row again. From the **rightmost cell** of a nested drill-box table, press **`→`** to jump to the next column in the enclosing outer table.
- **Copy XML (`Ctrl+C`)**: Copies full XML markup. Pasting (`Ctrl+V`) onto compatible cells distributes values across cells like Excel; pasting onto a column or row inserts the full column or row (use right-click **Paste Before** / **Paste After** for explicit placement).
- **Copy Values as CSV (`Ctrl+Shift+C`)**: Copies plain values for Excel/spreadsheets (single-column copies omit delimiters).
- **Paste from Excel (`Ctrl+V`)**: Select the top-left destination cell and paste tabular data; existing cells are overwritten and extra rows/columns are created automatically.
- **Drag-and-Drop**: Drag rows, columns, or multi-cell selections to move; hold `Ctrl` while dragging to copy.
- **Right-Click Context Menu**: Access clipboard actions, structural inserts, **Expand Fully / Collapse Unselected**, row/column moves, **Export Table to CSV…**, **Copy as Markdown Table** (works on selected cell ranges, rows, columns, or the full table with right-aligned numeric columns), **XPath Calculated / Populate Column…**, **Open in XSD Diagram View**, and **Switch to Text View**:

![Grid Editor right-click context menu](../../vscode-extension/resources/screenshots/grid-context-menu-light.png)

## Multi-Column Sorting, Per-Column Filters & Find/Replace (`Ctrl+H`)

- **Multi-Column Table Sort**: Click a column header sort icon (`⇅`) to cycle **Off → Ascending (`▲`) → Descending (`▼`) → Off**. Activating additional columns assigns priority ranks (`▲1`, `▼2`, …) and reorders the underlying XML atomically.
- **Per-Column Filter (`▽` Funnel)**: Click the funnel icon on any table column to filter rows non-destructively by substring or distinct value checkboxes (including `(empty)` counts):

![Per-column filter popover](../../vscode-extension/resources/screenshots/grid-column-filter-light.png)

- **Find (`Ctrl+F`), Replace (`Ctrl+H`) & CSV Export**: Search across the grid or press `Ctrl+H` inside Grid Editor for atomic Find & Replace (`Aa` case sensitivity, `=` whole-cell, `.*` Regex, Tag/`@Attr` scope, and Single-Pass Lookup-Table Replace — see **[Grid Pro](Grid-Pro-Editing.md#regex-tag-scoped--lookup-table-replace-ctrlh)**). Right-click any table → **Export Table to CSV…** (UTF-8 BOM RFC 4180) or **Copy as Markdown Table**.

## Inline Validation Banner & Smart Fix (`Ctrl+.`)

When a document has well-formedness or XSD validation errors (such as out-of-sequence elements or invalid values), Grid Editor displays a top validation banner with error count, inline `!` / `⚠` badges directly on affected cells, and a clickable **Smart Fix…** (`Ctrl+.`) menu to apply deterministic fixes or **XVE: Fix All Safe XML Issues** in place:

![Grid Editor top validation banner and inline cell error badge](../../vscode-extension/resources/screenshots/grid-validation-banner-light.png)

![Grid Editor Smart Fix popover with Fix All Safe XML Issues](../../vscode-extension/resources/screenshots/grid-smart-fix-popover-light.png)

## Keyboard Shortcuts (Grid Editor)

| Shortcut | Action |
|---|---|
| `Arrow Keys` / `Tab` / `Shift+Tab` | Move row/cell focus (`→` row → first cell; `←` leftmost cell → row; `→` nested rightmost cell → outer next col) |
| `Shift+Arrow` / `Ctrl+Shift+Arrow` / `Ctrl+A` | Extend selection / Select all |
| `F2` / Double-Click | Edit focused cell or rename header |
| `+` / `-` | Expand / collapse focused node |
| `F12` | Toggle Table / Tree mode on selected group |
| `Ctrl+C` / `Ctrl+Shift+C` / `Ctrl+V` | Copy XML / Copy CSV values / Paste |
| `Ctrl+Enter` / `Ctrl+Shift+Enter` | Insert sibling After / Before |
| `Ctrl+Alt+A` / `Ctrl+Alt+Enter` | Append sibling / Add child |
| `Alt+Up` / `Alt+Down` / `Alt+Left` / `Alt+Right` | Move selected row(s) or column(s) |
| `Ctrl+K` / `Delete` | Insert comment / Delete selection |
| `Ctrl` + Drag `+` / Double-Click `+` | Series auto-fill down (or fill remaining rows) keeping all affected cells selected |
| `Ctrl+F` / `Ctrl+H` | Find / Find & Replace (Regex `.*`, Tag/`@Attr` Scope, Lookup Table) |
| `Ctrl+.` | Open Smart Fix menu for validation issues (inline `!` badge + lightbulb) |
| `?` | Toggle in-app Keyboard Shortcuts reference overlay |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |

---
Previous: **[← Text View](Text-View.md)** · Next: **[Grid Pro: Auto-Fill, XPath Columns & Replace →](Grid-Pro-Editing.md)**
