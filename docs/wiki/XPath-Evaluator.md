[Home](Home.md) › XPath Evaluator

# XPath Evaluator (`XVE XPath`)

Query XML documents using **XPath 1.0** (fast C++ engine) or **XPath 2.0 / 3.1** (`fontoxpath` — supporting regex `matches()`, `distinct-values()`, `avg()`, `string-join()`, and `if/then/else`) across the active file, all open XML tabs, or an entire folder.

![XVE XPath running an XPath 3.1 regex query across multiple XML files with the Saved Queries drawer open](../../vscode-extension/resources/screenshots/xpath-engine-folder-library-light.png)

## Engine Selector (`Auto` / `1.0` / `3.1`)

Choose the evaluation engine using the dropdown to the left of the expression bar (default setting: `xmlVisualEditor.xpath.engine = "auto"`):

| Option | Behavior |
|---|---|
| **`Auto`** *(default)* | Uses fast native C++ **XPath 1.0** when possible and automatically switches to **XPath 3.1** whenever you use XPath 2.0/3.1 functions or syntax. |
| **`1.0`** | Always runs C++ `pugixml` XPath 1.0 (lowest latency on very large single files). |
| **`3.1`** | Always runs `fontoxpath` XPath 2.0 / 3.1. |

> Default XML namespaces (such as `xmlns="https://example.com/stations"`) are bound automatically, so you can write `//station` instead of prefixing every element name.

## Ready-to-Use XPath Recipes

If you are new to XPath, expand the self-contained sample XML below, save it as `stations.xml` (or open any XML file of your own), and copy-paste any expression into the **XVE XPath** bar:

<details>
<summary>Sample XML used in these recipes (<code>stations.xml</code>)</summary>

```xml
<?xml version="1.0" encoding="UTF-8"?>
<stations xmlns="https://example.com/stations" version="1.0">
  <station id="STN_NORTH" active="true">
    <name>North Harbor</name>
    <region>North</region>
    <elevation>12</elevation>
  </station>
  <station id="STN_EAST" active="true">
    <name>East Bridge</name>
    <region>East</region>
    <elevation>45</elevation>
  </station>
  <station id="st_west" active="false">
    <name>West Dock</name>
    <region>North</region>
    <elevation>8</elevation>
  </station>
</stations>
```

</details>

| Goal | Expression | Engine |
|---|---|---|
| List every `<station>` entry | `//station` | `1.0` |
| Find stations with elevation above 20 | `//station[elevation > 20]/@id` | `1.0` |
| Count all stations | `count(//station)` | `1.0` |
| Find stations whose `id` starts with uppercase letters *(regex)* | `//station[matches(@id, '^[A-Z_]+')]/@id` | `3.1` |
| List unique regions (`region`) | `distinct-values(//region)` | `3.1` |
| Compute the average elevation | `avg(//elevation)` | `3.1` |
| Join all unique `region` values on one line | `string-join(distinct-values(//region), ', ')` | `3.1` |
| Label the file conditionally | `if (count(//station) >= 3) then 'multi-station' else 'small config'` | `3.1` |

![XVE XPath evaluating //station[elevation > 20]/@id on stations.xml in Text View](../../vscode-extension/resources/screenshots/xpath-stations-text-light.png)

## Query Scopes: Active File, Open Tabs & Folder

Use the scope dropdown next to the input bar:

- **`File`**: Queries the active XML tab (in either Text View or Grid Editor). Toggle **Highlight** to highlight all matched nodes live, and click any row to jump directly to the matching line or Grid cell.
- **`Open Tabs`**: Queries every open `.xml` editor buffer at once.
- **`Folder`**: Queries every XML file matching your glob pattern (e.g., `**/*.xml`) under a chosen folder. Launch directly from **XML Visual Editor Tools → XPath & Copy Path** or Explorer via right-click → **`XML Visual Editor → Query XPath Across Folder...`**. Results display **`File | Line | Kind | XPath | Value`**, malformed files are skipped safely, long scans can be stopped with **Stop**, and clicking any row opens that file at the exact line.

![XML Visual Editor Tools → XPath & Copy Path submenu](../../vscode-extension/resources/screenshots/tools-xpath-menu-light.png)

## Query History & Saved Query Library (`.vscode/xve-queries.json`)

- **Query History**: Click `▾` (or press `↑` / `↓` in the input bar) to filter and recall recent expressions:

![XVE XPath bottom panel with query history dropdown](../../vscode-extension/resources/screenshots/xpath-history-dropdown-light.png)

- **Saved Query Library (`Library`)**: Click **Library** to open the right-hand drawer, filter saved queries, run any query in one click, or save the current expression (including engine, scope, and glob) to:
  - **Workspace** (`.vscode/xve-queries.json`, configurable via `xmlVisualEditor.xpath.queriesFile`) — ideal for committing shared team QA checks.
  - **User** (stored globally across all VS Code workspaces).

## Results, Live Highlighting & Exports

![XVE XPath results synced with Grid Editor cell selection](../../vscode-extension/resources/screenshots/xpath-grid-jump-light.png)

- **Copy XML**: Copies matched XML snippets.
- **Copy CSV**: Copies `Index, [File,] Line, Kind, XPath, Value` as Excel-ready RFC 4180 CSV.
- **Copy JSON**: Copies structured JSON objects (including `file`, `line`, `column`, `kind`, `xpath`, `value`) for scripts or reports.

## Settings

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.xpath.enabled` | `true` | Show the **XVE XPath** bottom panel and live highlighting. |
| `xmlVisualEditor.xpath.engine` | `"auto"` | Default engine: `"auto"`, `"1.0"`, or `"3.1"`. |
| `xmlVisualEditor.xpath.maxFolderFiles` | `2000` | Maximum XML files scanned during cross-file Folder queries. |
| `xmlVisualEditor.xpath.queriesFile` | `".vscode/xve-queries.json"` | Workspace-relative path for shared Saved XPath Queries. |

---
Previous: **[← Validation & OASIS Catalogs](Validation-and-Catalogs.md)** · Next: **[Batch & Workspace Operations →](Batch-Operations.md)**
