[Home](Home.md) › XPath Evaluator

# XPath Evaluator (`XVE XPath`)

Evaluate XPath 1.0 expressions live against the active XML document (in either Text View or Grid Editor) using the **XVE XPath** bottom panel.

## Opening & Query History

- Open the **XVE XPath** tab in VS Code's bottom panel, or run **XVE: Evaluate XPath…** from **XML Visual Editor Tools** or Command Palette.
- Click the combobox `▾` button (or press `↑` / `↓` in the input) to filter and recall past queries:

![XVE XPath bottom panel with query history dropdown](../../vscode-extension/resources/screenshots/xpath-history-dropdown-light.png)

- Hide or disable the panel anytime via `xmlVisualEditor.xpath.enabled` (`true` by default).

## Results, Live Highlighting & Click-to-Jump

![XVE XPath results synced with Grid Editor cell selection](../../vscode-extension/resources/screenshots/xpath-grid-jump-light.png)

- **Expressions**: Supports full XPath 1.0 node-set queries (e.g., `//*[@locationId='AWRA']//*`, `//regular[rows > 20]/@locationId`) and scalar functions (`count(//regular)`, `sum(//rows)`, `string(...)`, `boolean(...)`).
- **Live Highlighting**: Toggle **Highlight** to highlight all matched nodes simultaneously in both Text View and Grid Editor.
- **Click to Jump**: Clicking any result row selects that row in the matches table and jumps directly to the matching line in Text View or auto-expands and focuses the exact cell in Grid Editor (e.g., `/grids/regular[2]/rows` → `61`).
- **Export Matches**: Click **Copy XML** (matched XML snippets) or **Copy CSV** (structured values for Excel).

---
Previous: **[← Validation & OASIS Catalogs](Validation-and-Catalogs.md)** · Next: **[XML Compare & Merge →](XML-Compare-and-Merge.md)**
