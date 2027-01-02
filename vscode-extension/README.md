# XML Visual Editor

**A full-featured XML & XSD Editor and Viewer for Visual Studio Code — combining the clarity of a lightweight formatter with the visual depth of commercial desktop XML suites.**

Powered by a fast, bundled native C++ engine with zero external runtime dependencies, XML Visual Editor brings visual Grid editing, XSD schema visualization, real-time validation, XPath querying, and semantic comparison directly into VS Code — completely free and open-source (MIT).

![XML Visual Editor overview](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xve-overview.gif)

> Full Illustrated User Manual: **[xml-visual-editor.readthedocs.io](https://xml-visual-editor.readthedocs.io/)**

---

## Simple When You Want It — Powerful When You Need It

- **Just need quick XML editing?** Open any file to format (pretty-print, linearize, or strip whitespace), check well-formedness, browse Outline/Breadcrumbs, or copy XPath paths immediately.
- **Working with complex schemas or large configs?** Unlock visual Grid tables, synchronized Split View, interactive XSD diagrams, offline HTML documentation, Sample XML generation, XPath 2.0/3.1 folder queries, ISO Schematron, and semantic file/folder comparison.
- **Prefer a minimal interface?** Every optional surface — helper panels, hover docs, linked tag rename, inline decorations, XPath bottom panel, and Grid visual overlays — can be toggled off anytime in Settings so the editor never feels overwhelming.

---

## Core Capabilities

### Schema-Aware Text View & Everyday Editing

Fast pretty-print, linearize, and whitespace cleanup paired with hierarchical XSD completions, hover documentation, linked tag rename, Go to Schema Definition, Breadcrumbs/Outline, and cleanly grouped Tools, Editor, and Explorer menus.

![Schema-Aware Completions in Text View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/text-view-completions-light.png)

### Visual Grid Editor & Synchronized Split View

Edit XML documents as expandable trees and auto-detected spreadsheet tables — switching seamlessly with Text View while preserving unsaved edits and cursor focus. Includes inline editing and enum pickers, Excel copy/paste, complete section selection, frozen headers and ID columns, row density toggles, series auto-fill, XPath calculated columns, regex and lookup-table replace, and side-by-side **Synchronized Split View** with exact token highlighting.

![XML Grid Editor with pinned headers, frozen ID column, dirty markers, and an inline XPath calculated column](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-pro-ergonomics-xpath-light.png)

![Synchronized Split View (Text + Grid)](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/split-view-side-by-side-light.png)

### XSD Schema Viewer, Offline HTML Docs & Sample XML

Inspect any `.xsd` schema across **List**, **Diagram**, **Grid** (read-only), and **Text** views with selectable themes (`VS Code`, `XMLSpy Classic`, `Light`, `Dark`, `High Contrast`). Export crisp SVG diagrams, generate self-contained offline HTML documentation (single schema, subtree, or batch portal with search), and create schema-valid Sample XML directly into a new editor tab.

![Interactive XSD Diagram View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/schema-diagram-docs-attrs-classic.png)

![Standalone Offline HTML Schema Documentation](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/html-docs-output-classic.png)

![Generate Sample XML File Dialog](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/sample-xml-dialog-live-light.png)

### Real-Time Validation, Smart Fix & Standards Support

Validates strict XML 1.0 well-formedness alongside **W3C XSD 1.0**, **targeted XSD 1.1** (`xs:assert`, `xs:openContent`, `xs:override`, unbounded `xs:all`, `xs:alternative`), **ISO Schematron (`.sch`)** business rules, and **XInclude 1.0** expansion with side-by-side preview. Includes deterministic **Smart Fixes** (`Fix All Safe XML Issues`, XSD sequence auto-reorder), **OASIS XML Catalogs**, and offline `schemaMappings` for air-gapped environments.

![Grid Editor Validation Banner and Inline Error Badges](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-validation-banner-light.png)

### Interactive XPath 1.0 & 2.0/3.1 Evaluator

Evaluate XPath 1.0 (native C++) or XPath 2.0/3.1 (`matches()`, `distinct-values()`, `avg()`, `string-join()`, `if/then/else`) across the active file, open tabs, or an entire folder. Save reusable team queries in `.vscode/xve-queries.json`, highlight matches live, jump straight to results, and export as XML, CSV, or JSON.

![XVE XPath Evaluator with engine selector, folder scope, and Saved Query Library](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/xpath-engine-folder-library-light.png)

### XML-Aware Compare, Merge & Folder Semantic Compare

Compare XML files against Git HEAD, open tabs, or disk files in **Grid View** or **Text View**, ignoring formatting or comment noise with inline character-level diff highlights, safe read-only browsing, Edit-mode merging, and offline HTML/CSV diff reports. Compare and synchronize entire directories in a Total Commander-style **Folder Semantic Compare** workspace.

![XML Compare and Merge in Grid View with inline character-level diffs](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/compare-inline-char-diff-light.png)

![Folder Semantic Compare and Synchronize](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/folder-semantic-compare-light.png)

### Batch Operations & XML ↔ JSON / YAML Conversion

- **Batch Operations**: Validate folders/workspaces with CSV reports, batch format XML files safely (skipping malformed files), run folder-wide lookup-table replacements, and batch export searchable offline XSD HTML documentation portals.
- **Schema-Aware XML ↔ JSON / YAML**: Convert XML to JSON or YAML (and back) while preserving repeatable XSD arrays even for single occurrences and casting booleans/numbers accurately without stripping leading-zero IDs.

### Live Sidebar Helper Panels

Stay oriented with synchronized **Elements**, **Attributes**, and **Info** panels that update live as you move through Text View, Grid Editor, or XSD Schema Viewer — complete with double-click insertion and delayed hover documentation tooltips.

![Elements Helper Panel](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/elements-panel-compact-light.png)

---

## Feature Comparison

XML Visual Editor brings commercial desktop XML workflows natively into VS Code alongside focused text-based language servers like Red Hat XML.

| Capability | XML Visual Editor | Red Hat XML *(VS Code)* | XML Tools *(VS Code)* | Altova XMLSpy *(Desktop)* | Oxygen XML *(Desktop)* |
| --- | :---: | :---: | :---: | :---: | :---: |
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

See **[Feature Comparison](https://xml-visual-editor.readthedocs.io/en/latest/Feature-Comparison/)** for guidance on choosing the right tool for DTD/RelaxNG, visual XSD authoring, or XSLT debugging workflows.

---

## Requirements

- **Visual Studio Code**: `1.85.0` or higher
- **Platforms**: Windows (`x64`), Linux (`x64`), macOS (`arm64` / `x64`)
- **Dependencies**: None — the native C++ engine is bundled

## Key Settings

| Setting | Default | Description |
| --- | --- | --- |
| `xmlVisualEditor.xsd.defaultView` | `"text"` | Default view for `.xsd` files (`text`, `diagram`, `list`, `grid`) |
| `xmlVisualEditor.schemaViewer.diagramTheme` | `"auto"` | Diagram & HTML doc theme (`auto`, `xmlspyClassic`, `visualStudioLight`, `visualStudioDark`, `highContrast`) |
| `xmlVisualEditor.validateOnOpen` / `validateOnSave` / `validateOnType` | `true` / `true` / `false` | Automatic XSD validation triggers |
| `xmlVisualEditor.validation.showFixSuggestions` | `true` | Enable Smart Quick Fix suggestions |
| `xmlVisualEditor.validation.resolveXInclude` | `true` | Expand local W3C XInclude 1.0 (`<xi:include>`) directives before validating |
| `xmlVisualEditor.schematron.enabled` / `mappings` | `true` / `{}` | Enable ISO Schematron (`.sch`) validation and map globs to `.sch` rule files |
| `xmlVisualEditor.xmlCatalogs` / `schemaMappings` | `[]` / `{}` | Offline OASIS `catalog.xml` and local schema path overrides |
| `xmlVisualEditor.editor.enableHoverDocs` / `enableLinkedTagRename` / `enableGoToDefinition` / `enableOutlineAndBreadcrumbs` | `true` | Toggle individual Text View IDE features |
| `xmlVisualEditor.panels.autoReveal` | `true` | Automatically reveal Helper Panels sidebar when an XML file opens |
| `xmlVisualEditor.xpath.enabled` / `engine` / `queriesFile` | `true` / `"auto"` / `".vscode/xve-queries.json"` | Toggle **XVE XPath**, default engine (`auto`, `1.0`, `3.1`), and Saved Query Library file |
| `xmlVisualEditor.grid.stickyHeaders` / `freezeFirstColumn` / `rowDensity` | `true` / `true` / `"compact"` | Grid Editor Pin Headers, Freeze ID column, and row density |
| `xmlVisualEditor.grid.showDirtyMarkers` / `showColorSwatches` / `showBase64Previews` | `true` | Grid Editor since-save markers, color pickers, and base64 image hover previews |
| `xmlVisualEditor.splitView.syncSelection` | `true` | Live bidirectional Text ↔ Grid selection sync |
| `xmlVisualEditor.compare.defaultView` / `showSettingsBeforeCompare` | `"grid"` / `true` | XML Compare default mode & launch settings dialog |
| `xmlVisualEditor.conversion.attributePrefix` / `textKey` / `typedPrimitives` | `"@"` / `"#text"` / `true` | Configure XML ↔ JSON/YAML attribute prefix, mixed-text key, and XSD primitive typing |

See the full **[Settings, Commands & Shortcuts Reference](https://xml-visual-editor.readthedocs.io/en/latest/Settings-and-Shortcuts/)** for every option and keybinding.

## Documentation, References & License

- **User Manual (Read the Docs)**: [xml-visual-editor.readthedocs.io](https://xml-visual-editor.readthedocs.io/)
- **Source Repository**: [github.com/IvoMil/xml-visual-editor](https://github.com/IvoMil/xml-visual-editor)
- **Changelog**: [CHANGELOG.md](https://github.com/IvoMil/xml-visual-editor/blob/main/docs/CHANGELOG.md)
- **Issues & Feature Requests**: [GitHub Issues](https://github.com/IvoMil/xml-visual-editor/issues)
- **License**: [MIT License](https://github.com/IvoMil/xml-visual-editor/blob/main/LICENSE) · [Third-Party Licenses](https://github.com/IvoMil/xml-visual-editor/blob/main/vscode-extension/THIRD_PARTY_LICENSES.md)
