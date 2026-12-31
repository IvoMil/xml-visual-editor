# XML Visual Editor

**XMLSpy-style XML & XSD productivity — natively inside Visual Studio Code.**

Edit XML visually in an interactive **Grid Editor**, inspect schemas across **Diagram, List, and Grid** views, run **XPath 1.0** queries, compare & merge XML structurally, and validate in real time with **Smart Quick Fixes** — powered by a fast, bundled native C++ engine with zero external dependencies.

![XML Visual Editor overview](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xve-overview.gif)

> Full User Manual & Screenshots: **[XML Visual Editor Documentation (Read the Docs)](https://xml-visual-editor.readthedocs.io/)**

## Highlights

- **Interactive XML Grid Editor** — Auto-detected hybrid tables, inline editing & XSD enum pickers, Excel/CSV/XML clipboard (`Ctrl+C` / `Ctrl+Shift+C` / `Ctrl+V`), drag-and-drop, multi-column sorting, per-column filters, `Ctrl+H` Find & Replace, and one-click CSV export
- **Synchronized Split View (Text + Grid)** — View and edit raw XML and visual Grid side-by-side with live bidirectional selection sync and unified Undo/Redo
- **XSD Multi-View Schema Viewer & Offline HTML Docs** — Switch in-place between **Text**, **Diagram** (VS Code Light / Delft-FEWS Classic / Dark / High Contrast), **List**, and **Read-Only Grid** views, export SVG, or generate standalone offline HTML documentation
- **Sample XML Generator** — Create schema-valid `Untitled-*.xml` files from any `.xsd` via a full XMLSpy-style options dialog or New XML Wizard
- **Schema-Aware Text View Superpowers** — Nested compositor IntelliSense, **Insert Required** mode, hover documentation with `Open in XSD Diagram`, linked tag rename, `F12` Go to Schema Definition, Breadcrumbs/Outline, and formatting
- **Live Helper Panels** — Synchronized **Elements**, **Attributes**, and **Info** panels with double-click insertion and `250 ms` hover annotation tooltips
- **Interactive XPath 1.0 Evaluator (`XVE XPath`)** — Query history dropdown, live match highlighting across Text & Grid, click-to-jump, and Copy XML / CSV
- **XML-Aware Compare & Merge** — Side-by-side Grid & Text comparison against Git HEAD or files, whitespace normalization, safe read-only browsing, and **Edit mode** block/multi-selection merge
- **Real-Time Validation, Smart Fix & Offline Catalogs** — Live re-validation before save, lightbulb quick fixes, folder/workspace batch validation with CSV report, OASIS `catalog.xml`, and offline `schemaMappings`

---

## Interactive XML Grid Editor

Edit any XML document as an expandable tree and spreadsheet-like tables — switching seamlessly with Text View while preserving unsaved edits and cursor focus.

- Toggle Table / Tree mode (`F12`), transpose rows & columns (`⇆`), and drill down into nested elements inline
- Double-click cells for direct editing or XSD enum pickers; double-click headers to rename with schema autocomplete
- Copy XML (`Ctrl+C`), copy CSV (`Ctrl+Shift+C`), paste from Excel (`Ctrl+V`, auto-creating rows/columns), drag-and-drop rows/columns/blocks, insert comments (`Ctrl+K`), sort across multiple columns, filter per column, replace with `Ctrl+H`, or export tables to CSV

![XML Grid Editor](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-editor-light.png)

![Grid Editor Per-Column Filter and Find/Replace](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-editor-filter-replace-light.png)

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

## Interactive XPath 1.0 Evaluator (`XVE XPath`)

Test XPath 1.0 expressions and scalar functions (`count()`, `sum()`, etc.) against your active XML file with query history, live highlights in Text & Grid, click-to-jump navigation, and Copy XML / CSV.

![XVE XPath Evaluator synced with Grid Editor](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xpath-grid-jump-light.png)

## XML-Aware Compare & Merge

Compare XML files against Git HEAD, open tabs, or disk files in **Grid View** or **Text View** with XMLSpy-style compare rules (whitespace normalization, attribute/child order, comments, prefixes). Browse safely read-only, then enable **Edit mode** to copy whole difference blocks or custom multi-line / multi-cell selections with Undo.

![XML Compare and Merge in Grid View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/compare-grid-light.png)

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
| **Interactive Grid Editor** *(tables, sort, filter, Excel paste)* | ✓ | — | — | ✓ | ✓ |
| **Synchronized Split View** *(Text + Grid)* | ✓ | — | — | ✓ | ✓ |
| **Schema-Aware Text View** *(completions, hover, F12, outline)* | ✓ | ✓ | Partial | ✓ | ✓ |
| **Live Entry Helper Panels** *(Elements, Attributes, Info)* | ✓ | — | Read-only tree | ✓ | ✓ |
| **XSD Schema Viewer** *(Diagram, List, Grid + HTML Docs)* | ✓ | — | — | ✓ | ✓ |
| **Generate Sample XML from XSD** | ✓ | — | — | ✓ | ✓ |
| **Real-Time Validation, Smart Fix & Batch Validate** | ✓ | Text + single-file | Syntax only | ✓ | ✓ |
| **OASIS XML Catalogs & Offline Mappings** | ✓ | ✓ | — | ✓ | ✓ |
| **Interactive XPath Evaluator** | XPath 1.0 | — | XPath 1.0 | XPath 1–3.1 | XPath 1–3.1 |
| **XML-Aware Compare & Merge** *(Grid & Text)* | ✓ | — | — | ✓ | ✓ |
| **DTD / RelaxNG / XSD 1.1** | XSD 1.0 | ✓ | — | ✓ | ✓ |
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
| `xmlVisualEditor.splitView.syncSelection` | `true` | Live bidirectional Text ↔ Grid selection sync |
| `xmlVisualEditor.compare.defaultView` / `showSettingsBeforeCompare` | `"grid"` / `true` | XML Compare default mode & launch settings dialog |

See the full **[Settings, Commands & Shortcuts Reference](https://xml-visual-editor.readthedocs.io/en/latest/Settings-and-Shortcuts/)** for every option and keybinding.

## Documentation & License

- **User Manual (Read the Docs)**: [xml-visual-editor.readthedocs.io](https://xml-visual-editor.readthedocs.io/)
- **Changelog**: [CHANGELOG.md](https://github.com/IvoMil/xml-visual-editor/blob/main/docs/CHANGELOG.md)
- **Issues & Feature Requests**: [GitHub Issues](https://github.com/IvoMil/xml-visual-editor/issues)
- **License**: [MIT License](https://github.com/IvoMil/xml-visual-editor/blob/main/LICENSE) · [Third-Party Licenses](https://github.com/IvoMil/xml-visual-editor/blob/main/vscode-extension/THIRD_PARTY_LICENSES.md)
