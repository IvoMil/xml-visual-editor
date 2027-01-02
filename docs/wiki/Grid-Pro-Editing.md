[Home](Home.md) › Grid Pro: Auto-Fill, XPath Columns & Replace

# Grid Pro: Auto-Fill, XPath Columns & Replace

Beyond core tree and table editing (see **[Grid Editor](Grid-Editor.md)**), Grid Editor includes high-productivity ergonomics, spreadsheet-style auto-fill, visual cell renderers, XPath calculated columns, Markdown export, and Regex/Lookup-Table Replace.

## Pin Headers, Freeze ID, Row Density & Dirty Markers

![Grid Editor toolbar toggles for Pin Headers, Freeze ID, Dirty markers, and Compact density](../../vscode-extension/resources/screenshots/grid-pro-ergonomics-bar-light.png)

- **Pin Headers (`xmlVisualEditor.grid.stickyHeaders`)**: Keeps table column headers pinned at the top of the viewport while scrolling tall tables vertically.
- **Freeze ID (`xmlVisualEditor.grid.freezeFirstColumn`)**: Pins the row-index (`#`) column and first ID column with a 100% opaque surface across Light and Dark themes (including hover, selection, dirty, and search-match highlights) while scrolling wide tables horizontally.
- **Row Density (`Compact` / `Comfortable`)**: Toggle between dense spreadsheet spacing and relaxed vertical padding directly from the toolbar (`xmlVisualEditor.grid.rowDensity`).
- **Persisted Column Widths**: Custom dragged or auto-fitted column widths are automatically remembered per file across sessions.
- **Dirty Markers (`Dirty (N)`)**: Cells modified since the last save show a subtle left accent bar and running count, clearing automatically on `Ctrl+S` (`xmlVisualEditor.grid.showDirtyMarkers`).

## Excel-Style Series Auto-Fill (`Ctrl` + `+` Handle)

1. Select one or more table cells (for example, `station_01` and `station_02`, or `25` and `30`).
2. Hold **`Ctrl`** to reveal a blue **`+`** handle in the lower-right corner of your selection.
3. **Drag `+` downward** (watching the live floating preview badge) or **double-click `+`** to fill all remaining rows in the table.

Series Auto-Fill automatically extrapolates **integers**, **decimals**, **zero-padded IDs** (`station_01`, `station_02` → `station_03`…), and **ISO-8601 dates** (`2026-01-01`, `2026-01-02` → `2026-01-03`…), keeping all affected cells selected afterward so you can inspect or copy them immediately.

## Inline Color Swatches & Base64 Image Thumbnails

- **Inline Color Swatches (`xmlVisualEditor.grid.showColorSwatches`)**: Hex (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) and `rgb()` / `rgba()` values render clickable inline color pickers that preserve your existing color format on edit.
- **Base64 Image Thumbnails (`xmlVisualEditor.grid.showBase64Previews`)**: Embedded base64 PNG, JPEG, GIF, and WebP values display an `IMG` badge with a 250 ms hover thumbnail preview (`160–320 px`, clamped inside the viewport).

![Grid Editor showing inline color swatches, Ctrl + series auto-fill handle, and base64 image thumbnail hover preview](../../vscode-extension/resources/screenshots/grid-pro-swatches-autofill-light.png)

## XPath Calculated & Batch-Populated Columns

Click **XPath Col** on the toolbar (or right-click any table → **XPath Calculated / Populate Column…**) to evaluate per-row XPath 1.0 expressions such as `rows * columns`, `concat('ITEM_', @id)`, `string-length(notes)`, or `normalize-space(name)`:

![XPath Calculated and Batch-Populated Column options modal with live preview and summary aggregates](../../vscode-extension/resources/screenshots/grid-xpath-calc-dialog-light.png)

- **Virtual Preview Column (read-only)**: Give the column a custom name, choose whether to place it **After last referenced column** or **At end of table**, and inspect live `count / sum / avg / min / max` aggregates in the summary footer. Hover over the preview column header at any time to **Edit** the expression, **Populate** directly into the XML, or dismiss (`×`).
- **Populate Column (atomic edit)**: Write computed values into an existing column or create a brand-new child element / `@attribute` across every row in a single `Ctrl+Z`-undoable edit:

![Grid Editor showing Pin Headers, Freeze ID, Dirty markers, and an inline XPath Calculated Column with hover Edit/Populate actions and summary footer](../../vscode-extension/resources/screenshots/grid-pro-ergonomics-xpath-light.png)

## Copy as Markdown Table

![Grid Editor Copy, CSV, MD, and Paste toolbar buttons](../../vscode-extension/resources/screenshots/grid-toolbar-md-button-light.png)

Click **`MD`** on the Grid Editor toolbar (next to **`CSV`**) — or right-click any **selected cell range**, **selected rows**, **selected columns**, **repeated group header**, or **full table** → **Copy as Markdown Table** — to copy a clean GitHub-Flavored Markdown table to your clipboard, with right-aligned numeric columns and escaped `|` pipe characters.

> **Tip**: Right-click any optional toggle or button on the Grid Editor toolbar (such as **Pin Headers**, **Freeze ID**, **Dirty**, **MD**, **XPath Col**, or **`?`**) to turn off & hide it immediately — with a one-click **Open Settings** or **Undo** prompt. Re-enabling a feature setting automatically restores its toolbar icon.

![Right-click toolbar context menu to hide or turn off a control](../../vscode-extension/resources/screenshots/toolbar-right-click-disable-light.png)

## Regex, Tag-Scoped & Lookup-Table Replace (`Ctrl+H`)

Press **`Ctrl+H`** inside Grid Editor (or click **Replace** in the toolbar) to open the inline Replace bar:

- **ECMAScript Regex (`.*`)**: Use full regular expressions and `$1` / `$2` capture group substitutions with live match highlighting in the grid and instant invalid-regex feedback.
- **Match Options & Scope**: Combine **`Aa`** (case-sensitive) and **`=`** (whole-cell) with **Scope**: `All Cells`, `Visible Filtered Rows`, `Selected Column`, or **`Specific Tag / @Attr…`** (targets only a chosen child tag or `@attribute`).
- **Single-Pass Lookup-Table Replace**: Click **Lookup Table…** to paste a two-column Excel/TSV/CSV mapping (`oldValue → newValue`) with a dry-run match preview. Replacements run in a single simultaneous pass so chained rules (`A → B` and `B → C`) never double-replace.

![Grid Editor Find and Replace bar with Regex, Specific Tag/@Attr scope, and Single-Pass Lookup-Table Replace modal](../../vscode-extension/resources/screenshots/grid-pro-regex-lookup-light.png)

> Need to apply a lookup table across an entire folder of XML files? See **[Batch & Workspace Operations → Batch Lookup-Table Replace](Batch-Operations.md#batch-lookup-table-replace-in-folder)**.

## Quick Reference

| Feature / Shortcut | How to Access |
|---|---|
| **Pin Headers / Freeze ID / Compact / Dirty** | Grid Editor toolbar toggles & `xmlVisualEditor.grid.*` settings |
| **Series Auto-Fill** | Hold `Ctrl` over selected cells → drag `+` down or double-click `+` |
| **XPath Calculated / Populate Column** | Toolbar **XPath Col** or table context menu |
| **Copy as Markdown Table** | Right-click selected cells, rows, columns, or table header |
| **Regex / Scoped / Lookup Replace** | `Ctrl+H` inside Grid Editor → `.*`, Scope dropdown, **Lookup Table…** |

---
Previous: **[← Grid Editor](Grid-Editor.md)** · Next: **[Helper Panels →](Helper-Panels.md)**
