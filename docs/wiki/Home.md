# XML Visual Editor — User Manual

**XML Visual Editor (XVE)** is a Visual Studio Code extension for XSD schema-aware XML editing, visual table editing, XSD schema inspection, XPath 1.0 querying, XML-aware comparison, and validation — powered by a bundled C++ engine.

![XML Visual Editor overview](../../vscode-extension/resources/screenshots/xve-overview.gif)

## Manual Sections

| Section | Summary |
|---|---|
| **[Getting Started](Getting-Started.md)** | Requirements, opening XML/XSD files, switching views, and Status Bar indicators |
| **[Text View](Text-View.md)** | Tab toolbar, schema completions, Insert Required, hover docs, linked tag rename, `F12` Go to Definition, Outline/Breadcrumbs, and formatting |
| **[Grid Editor](Grid-Editor.md)** | Visual tree/table editing (`F12`), enum pickers, Excel/CSV/XML clipboard, drag-and-drop, multi-column sorting, per-column filters, `Ctrl+H` replace, and CSV export |
| **[Synchronized Split View](Split-View.md)** | Side-by-side Text View + Grid Editor with live bidirectional focus synchronization |
| **[Helper Panels](Helper-Panels.md)** | Live **Elements**, **Attributes**, and **Info** sidebar panels with double-click insert and hover tooltips |
| **[XSD Schema Viewer](XSD-Schema-Viewer.md)** | 4-way XSD inspection (`Text`, `Diagram`, `List`, `Grid`), color themes, multi-file includes, SVG export, and standalone offline HTML docs |
| **[Sample XML Generator](Sample-XML-Generator.md)** | Generate schema-valid `Untitled-*.xml` files from any `.xsd` via options dialog or New XML Wizard |
| **[Validation & OASIS Catalogs](Validation-and-Catalogs.md)** | Real-time validation, Smart Quick Fixes, folder/workspace batch validation, OASIS `catalog.xml`, and offline schema mappings |
| **[XPath Evaluator](XPath-Evaluator.md)** | Interactive **XVE XPath** bottom panel with history dropdown, live Text/Grid highlights, jump-to-match, and XML/CSV export |
| **[XML Compare & Merge](XML-Compare-and-Merge.md)** | Side-by-side Grid and Text XML comparison against Git HEAD or files, Compare Settings, Edit mode, and block/multi-selection merge |
| **[Settings, Commands & Shortcuts](Settings-and-Shortcuts.md)** | Complete reference of all `xmlVisualEditor.*` settings, `XVE:` commands, and keyboard shortcuts |
| **[CLI Validator (`xve-validate`)](CLI-Validator.md)** | Standalone command-line XML/XSD validator for scripts and CI pipelines |
| **[Feature Comparison](Feature-Comparison.md)** | Objective capability matrix comparing XVE with Red Hat XML, XML Tools, Altova XMLSpy, and Oxygen XML |

## Requirements

- **Visual Studio Code**: `1.85.0` or higher
- **Supported Platforms**: Windows (`x64`), Linux (`x64`), macOS (`arm64` / `x64`)
- **Dependencies**: None — the native C++ `xve-engine` binary is bundled with the extension

---
Next: **[Getting Started →](Getting-Started.md)**
