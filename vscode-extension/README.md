# XML Visual Editor

**XMLSpy-style XML & XSD productivity — natively inside Visual Studio Code.**

Edit XML visually in an interactive **Grid Editor**, inspect schemas across **Diagram, List, and Grid** views, run **XPath 1.0** queries, compare & merge XML structurally, and validate in real time with **Smart Quick Fixes** — powered by a fast, bundled native C++ engine with zero external dependencies.

![XML Visual Editor overview](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xve-overview.gif)

> Full User Manual & Screenshots: **[XML Visual Editor Documentation (Read the Docs)](https://xml-visual-editor.readthedocs.io/)**

## Highlights

- **Interactive XML Grid Editor Pro** — Auto-detected hybrid tables, **Pin Headers & Freeze ID**, **Compact/Comfortable** density, persisted widths & **Dirty** markers, Excel-style **`Ctrl` + `+` Series Auto-Fill**, inline **color swatches & base64 image previews**, **XPath calculated & batch-populated columns**, **`Ctrl+H` Regex / Tag-Scoped / Lookup-Table Replace**, and one-click **CSV / Markdown Table** export
- **Synchronized Split View (Text + Grid)** — View and edit raw XML and visual Grid side-by-side with exact `attr="value"` / `<tag>value</tag>` span highlighting, flicker-free live refresh, and unified Undo/Redo
- **XSD Multi-View Schema Viewer & Offline HTML Docs** — Switch in-place between **Text**, **Diagram** (VS Code Light / Delft-FEWS Classic / Dark / High Contrast), **List**, and **Read-Only Grid** views, export SVG, or generate standalone offline HTML documentation
- **Sample XML Generator** — Create schema-valid `Untitled-*.xml` files from any `.xsd` via a full XMLSpy-style options dialog or New XML Wizard
- **Schema-Aware Text View Superpowers** — Nested compositor IntelliSense, **Insert Required** mode, hover documentation with `Open in XSD Diagram`, linked tag rename, `F12` Go to Schema Definition, Breadcrumbs/Outline, and formatting
- **Live Helper Panels** — Synchronized **Elements**, **Attributes**, and **Info** panels with double-click insertion and `250 ms` hover annotation tooltips
- **Interactive XPath 1.0 & 2.0/3.1 Evaluator (`XVE XPath`)** — Dual `Auto / 1.0 / 3.1` engines (`matches()`, `distinct-values()`, `avg()`, `if/then/else`), **File / Open Tabs / Folder** scopes, **Saved Query Library** (`.vscode/xve-queries.json`), live highlights, and **Copy XML / CSV / JSON**
- **XML-Aware Compare, Merge & Folder Semantic Compare** — Side-by-side Grid & Text comparison with **inline character-level diffs**, standalone offline **HTML / CSV diff reports**, safe read-only browsing, **Edit mode** block/multi-selection merge, and a Total Commander-style **Folder Semantic Compare & Synchronize** workspace
- **Real-Time Validation, Schematron, XSD 1.1, XInclude & XML ↔ JSON/YAML** — Live re-validation, Smart Fix, **ISO Schematron (`.sch`)**, **targeted XSD 1.1** (`xs:assert`, `xs:openContent`, `xs:override`, unbounded `xs:all`, `xs:alternative`), **XInclude 1.0** (`xi:include` + preview), **schema-aware XML ↔ JSON/YAML conversion**, OASIS `catalog.xml`, and offline `schemaMappings`

---

## Interactive XML Grid Editor

Edit any XML document as an expandable tree and spreadsheet-like tables — switching seamlessly with Text View while preserving unsaved edits and cursor focus.

- Toggle Table / Tree mode (`F12`), transpose rows & columns (`⇆`), drill down into nested elements inline, and keep context visible with independent **Pin Headers**, opaque **Freeze ID**, **Compact / Comfortable** density, persisted column widths, and **Dirty** cell markers
- Double-click cells for direct editing or XSD enum pickers, hold **`Ctrl`** to drag/double-click the **`+` Series Auto-Fill** handle, pick colors via inline swatches, hover base64 `IMG` badges for thumbnail previews, or add **XPath Calculated & Batch-Populated Columns** with live `count/sum/avg/min/max` summaries
- Copy XML (`Ctrl+C`), copy CSV (`Ctrl+Shift+C`), **Copy as Markdown Table**, export CSV, paste from Excel (`Ctrl+V`), drag-and-drop rows/columns/blocks, insert comments (`Ctrl+K`), sort across multiple columns, filter per column, and run **`Ctrl+H` Regex (`.*`)**, **`Specific Tag / @Attr`**, or **Single-Pass Lookup-Table Replace** (single file or batch folder)

![XML Grid Editor Pro with Pin Headers, Freeze ID, Dirty markers, and inline XPath Calculated Column](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-pro-ergonomics-xpath-light.png)

![Grid Editor Inline Color Swatches, Base64 Image Preview, and Series Auto-Fill](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-pro-swatches-autofill-light.png)

![Grid Editor Regex, Tag-Scoped, and Lookup-Table Replace](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-pro-regex-lookup-light.png)

## Synchronized Split View (Text + Grid)

Open Text View and Grid Editor side-by-side from the editor tab header or **XML Visual Editor Tools** — cursor and cell selections stay highlighted in sync across both panes without stealing focus.

![Synchronized Split View (Text + Grid)](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/split-view-side-by-side-light.png)

## XSD Schema Viewer & Standalone HTML Documentation

Inspect `.xsd` files — or jump straight from any XML element to its schema definition — across **Text**, **XSD Diagram**, **XSD List**, and **Read-Only XSD Grid** views. Export crisp SVG diagrams or single-file offline HTML documentation (full schema or selected element subtree) with selectable color themes.

![Interactive XSD Diagram View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/schema-diagram-docs-attrs-classic.png)

![Standalone Offline HTML Schema Documentation](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/html-docs-output-classic.png)

## Sample XML Generator

Generate schema-conformant XML directly into a new `Untitled-*.xml` tab with full control over choice branches, repeat counts, optional elements/attributes, sample data generation, `xsi:type` substitution, and schema path binding.

![Generate Sample XML File Dialog](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/sample-xml-dialog-live-light.png)

## Schema-Aware Text View & Helper Panels

Text View combines hierarchical schema completions, hover documentation popups, linked tag rename, `F12` Go to Definition, Breadcrumbs/Outline, and formatting with three live sidebar panels (**Elements**, **Attributes**, and **Info**).

![Schema-Aware Completions in Text View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/text-view-completions-light.png)

![Elements Helper Panel](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/elements-panel-compact-light.png)

## Interactive XPath 1.0 & 2.0/3.1 Evaluator (`XVE XPath`)

Run XPath 1.0 or XPath 2.0/3.1 expressions (`matches()`, `distinct-values()`, `avg()`, `string-join()`, `if/then/else`) against the active XML file, open tabs, or an entire folder — with query history, a shared **Saved Query Library** (`.vscode/xve-queries.json`), live highlights in Text & Grid, click-to-jump navigation, and **Copy XML / CSV / JSON**.

![XVE XPath 3.1 running across Grids.xml and Grids2.xml with Saved Queries drawer](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xpath-v230-engine-folder-library-light.png)

## XML-Aware Compare, Merge & Folder Semantic Compare

Compare XML files against Git HEAD, open tabs, or disk files in **Grid View** or **Text View** with XMLSpy-style compare rules (whitespace normalization, attribute/child order, comments, prefixes), **inline character-level cell diffs**, and standalone offline **HTML / CSV diff report** export. Browse safely read-only, then enable **Edit mode** to copy whole difference blocks or custom multi-line / multi-cell selections with Undo — or run **`XVE: Compare Folders Semantically...`** for Total Commander-style directory comparison and synchronization.

![XML Compare and Merge in Grid View with inline character-level diffs and HTML/CSV export](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/compare-inline-char-diff-light.png)

![Total Commander-style Folder Semantic Compare and Synchronize](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/folder-semantic-compare-light.png)

## Validation, Smart Fix & Offline Catalogs

- Validates on open, save, or as you type (configurable debounce) — plus instant live re-validation of unsaved edits from the tab header or Status Bar
- **Smart Fix (`Ctrl+.`) & Fix All Safe Issues**: Available in both Text View and Grid Editor (with top validation banner + inline `!` cell badges) — fixes well-formedness issues, reorders out-of-sequence elements (`XVE: Reorder Children to Match XSD Sequence`), inserts missing required elements/attributes/choices, renames misspelled tags, and fixes invalid enum values
- **Batch Operations**: Validate folders/workspaces with CSV reports, batch format XML files (`Pretty-Print` / `Linearize` / `Strip Whitespace`), and batch export offline XSD HTML documentation with a searchable `index.html` portal
- **Offline / Air-Gapped Schemas**: Full OASIS XML Catalog v1.1 (`xmlVisualEditor.xmlCatalogs`) and local URI/prefix/glob mappings (`xmlVisualEditor.schemaMappings`)

![Grid Editor Validation Banner and Smart Fix](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-validation-banner-light.png)

## Feature Comparison

XML Visual Editor brings the everyday visual XML, Grid, XSD inspection, XPath, and Compare workflows of desktop XML IDEs natively into VS Code — alongside strong text-based language servers like Red Hat XML.

| Capability | XML Visual Editor | Red Hat XML *(VS Code)* | XML Tools *(VS Code)* | Altova XMLSpy *(Desktop)* | Oxygen XML *(Desktop)* |
|---|:---:|:---:|:---:|:---:|:---:|
| **Environment & License** | VS Code · Free (MIT) | VS Code · Free (EPL) | VS Code · Free (MIT) | Windows · Commercial | Desktop · Commercial |
| **Interactive Grid Editor** *(tables, pin/freeze, auto-fill, XPath cols, regex/lookup replace, swatches)* | ✓ | — | — | ✓ | ✓ |
| **Synchronized Split View** *(Text + Grid)* | ✓ | — | — | ✓ | ✓ |
| **Schema-Aware Text View** *(completions, hover, F12, outline)* | ✓ | ✓ | Partial | ✓ | ✓ |
| **Live Entry Helper Panels** *(Elements, Attributes, Info)* | ✓ | — | Read-only tree | ✓ | ✓ |
| **XSD Schema Viewer** *(Diagram, List, Grid + HTML Docs)* | ✓ | — | — | ✓ | ✓ |
| **Generate Sample XML from XSD** | ✓ | — | — | ✓ | ✓ |
| **Real-Time Validation, Smart Fix & Batch Validate** | ✓ | Text + single-file | Syntax only | ✓ | ✓ |
| **OASIS XML Catalogs & Offline Mappings** | ✓ | ✓ | — | ✓ | ✓ |
| **Interactive XPath Evaluator** | XPath 1.0 & 2.0/3.1 *(+ Folder & Saved Library)* | — | XPath 1.0 | XPath 1–3.1 | XPath 1–3.1 |
| **XML-Aware Compare & Merge** *(Grid, Text, char diffs, HTML/CSV reports & Folder Semantic Sync)* | ✓ | — | — | ✓ *(DiffDog)* | ✓ |
| **XSD 1.1 / Schematron / XInclude** | XSD 1.0/1.1 *(targeted)*, Schematron, XInclude | XSD 1.1 / DTD / RelaxNG | — | ✓ | ✓ |
| **Schema-Aware XML ↔ JSON / YAML** | ✓ | — | — | ✓ | ✓ |
| **Visual XSD Editing & XSLT/XQuery Debugging** | — *(read-only XSD)* | — | XQuery *(basic)* | ✓ | ✓ |

See **[Feature Comparison & Tool Selection Notes](https://xml-visual-editor.readthedocs.io/en/latest/Feature-Comparison/)** for guidance on choosing the right tool for DTD/RelaxNG, visual XSD authoring, or XSLT debugging workflows.

## Requirements

- **Visual Studio Code**: `1.85.0` or higher
- **Platforms**: Windows (`x64`), Linux (`x64`), macOS (`arm64` / `x64`)
- **Dependencies**: None — the native C++ engine is bundled

## Key Settings

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.xsd.defaultView` | `"text"` | Default view for `.xsd` files (`text`, `diagram`, `list`, `grid`) |
| `xmlVisualEditor.schemaViewer.diagramTheme` | `"auto"` | Diagram & HTML doc theme (`auto`, `delftFewsClassic`, `visualStudioLight`, `visualStudioDark`, `highContrast`) |
| `xmlVisualEditor.validateOnOpen` / `validateOnSave` / `validateOnType` | `true` / `true` / `false` | Automatic XSD validation triggers |
| `xmlVisualEditor.validation.showFixSuggestions` | `true` | Enable Smart Quick Fix suggestions |
| `xmlVisualEditor.xmlCatalogs` / `schemaMappings` | `[]` / `{}` | Offline OASIS `catalog.xml` and local schema path overrides |
| `xmlVisualEditor.editor.enableHoverDocs` / `enableLinkedTagRename` / `enableGoToDefinition` / `enableOutlineAndBreadcrumbs` | `true` | Toggle individual Text View IDE features |
| `xmlVisualEditor.xpath.enabled` | `true` | Show the **XVE XPath** bottom panel |
| `xmlVisualEditor.grid.stickyHeaders` / `freezeFirstColumn` / `rowDensity` | `true` / `true` / `"compact"` | Grid Editor Pin Headers, Freeze ID column, and row density |
| `xmlVisualEditor.grid.showDirtyMarkers` / `showColorSwatches` / `showBase64Previews` | `true` | Grid Editor since-save markers, color pickers, and base64 image hover previews |
| `xmlVisualEditor.splitView.syncSelection` | `true` | Live bidirectional Text ↔ Grid selection sync |
| `xmlVisualEditor.compare.defaultView` / `showSettingsBeforeCompare` | `"grid"` / `true` | XML Compare default mode & launch settings dialog |

See the full **[Settings, Commands & Shortcuts Reference](https://xml-visual-editor.readthedocs.io/en/latest/Settings-and-Shortcuts/)** for every option and keybinding.

## Documentation & License

- **User Manual (Read the Docs)**: [xml-visual-editor.readthedocs.io](https://xml-visual-editor.readthedocs.io/)
- **Changelog**: [CHANGELOG.md](https://github.com/IvoMil/xml-visual-editor/blob/main/docs/CHANGELOG.md)
- **Issues & Feature Requests**: [GitHub Issues](https://github.com/IvoMil/xml-visual-editor/issues)
- **License**: [MIT License](https://github.com/IvoMil/xml-visual-editor/blob/main/LICENSE) · [Third-Party Licenses](https://github.com/IvoMil/xml-visual-editor/blob/main/vscode-extension/THIRD_PARTY_LICENSES.md)
