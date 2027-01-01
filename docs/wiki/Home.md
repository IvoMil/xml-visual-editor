# XML Visual Editor — User Manual

**XML Visual Editor (XVE)** is a Visual Studio Code extension for XSD schema-aware XML editing, visual table editing, XSD schema inspection, XPath 1.0 & 2.0/3.1 querying, ISO Schematron & targeted XSD 1.1/XInclude validation, schema-aware XML ↔ JSON/YAML conversion, and XML & folder semantic comparison — powered by a bundled C++ engine.

![XML Visual Editor overview](../../vscode-extension/resources/screenshots/xve-overview.gif)

## Simple When You Want It — Powerful When You Need It

- **Quick everyday XML editing**: Open any XML file to pretty-print, linearize, strip whitespace, check well-formedness, browse Outline/Breadcrumbs, or copy XPath paths right away.
- **Full schema & data workflows**: Step up whenever needed to visual Grid tables, synchronized Split View, interactive XSD diagrams & offline HTML docs, Sample XML generation, XPath 2.0/3.1 folder queries, ISO Schematron, and semantic file/folder comparison.
- **Keep the interface minimal**: Every optional surface — helper panels, hover docs, linked tag rename, inline badges, the XPath bottom panel, and Grid visual overlays — can be toggled off anytime in **[Settings](Settings-and-Shortcuts.md)** so the editor stays clean and uncluttered.

## Manual Sections

| Section | Summary |
|---|---|
| **[Getting Started](Getting-Started.md)** | Requirements, opening XML/XSD files, switching views, and Status Bar indicators |
| **[Text View](Text-View.md)** | Tab toolbar, schema completions, Insert Required, hover docs, linked tag rename, `F12` Go to Definition, Outline/Breadcrumbs, and formatting |
| **[Grid Editor](Grid-Editor.md)** | Visual tree/table editing (`F12`), Flip Axes (`⇆`), inline editing & enum pickers, Excel clipboard, multi-column sort, per-column filters, and inline Smart Fix |
| **[Grid Pro: Auto-Fill, XPath & Replace](Grid-Pro-Editing.md)** | Pin Headers & Freeze ID, Compact/Comfortable density, Dirty markers, `Ctrl` + `+` Series Auto-Fill, color swatches & base64 previews, XPath calculated columns, Markdown export, and Regex/Lookup-Table Replace |
| **[Helper Panels](Helper-Panels.md)** | Live **Elements**, **Attributes**, and **Info** sidebar panels with double-click insert and hover tooltips |
| **[XSD Schema Viewer](XSD-Schema-Viewer.md)** | 4-way XSD inspection (`Text`, `Diagram`, `List`, `Grid`), color themes, multi-file includes, SVG export, and standalone offline HTML docs |
| **[XML Compare & Merge](XML-Compare-and-Merge.md)** | Side-by-side Grid and Text file comparison with inline character diffs, offline HTML/CSV diff reports, and Edit mode merging |
| **[Folder Semantic Compare](Folder-Semantic-Compare.md)** | Total Commander-style directory comparison with bold sync arrows, Compare mode selector, XML semantic toggles, Synchronize modal, and HTML/CSV reports |
| **[Synchronized Split View](Split-View.md)** | Side-by-side Text View + Grid Editor with exact `attr="value"` / `<tag>value</tag>` token highlighting and flicker-free live sync |
| **[Sample XML Generator](Sample-XML-Generator.md)** | Generate schema-valid `Untitled-*.xml` files from any `.xsd` via options dialog or New XML Wizard |
| **[Validation & OASIS Catalogs](Validation-and-Catalogs.md)** | Real-time validation, strict XML 1.0 audit, Smart Fix, **ISO Schematron (`.sch`)**, **targeted XSD 1.1**, **XInclude 1.0**, OASIS `catalog.xml`, and offline schema mappings |
| **[XPath Evaluator](XPath-Evaluator.md)** | Interactive **XVE XPath** bottom panel with **XPath 1.0 & 2.0/3.1**, **Folder** & Open-Tabs scopes, **Saved Query Library** (`.vscode/xve-queries.json`), live highlights, and XML/CSV/JSON export |
| **[Batch & Workspace Operations](Batch-Operations.md)** | Folder and multi-file Batch Validation, Batch Format XML, Batch XSD HTML Docs Portal (`index.html`), and Batch Lookup-Table Replace |
| **[XML ↔ JSON / YAML Conversion](Conversions.md)** | Schema-aware XML ↔ JSON and XML ↔ YAML conversion preserving repeatable arrays and XSD primitive types |
| **[Settings, Commands & Shortcuts](Settings-and-Shortcuts.md)** | Complete reference of all `xmlVisualEditor.*` settings, `XVE:` commands, and keyboard shortcuts |
| **[CLI Validator (`xve-validate`)](CLI-Validator.md)** | Standalone command-line XML/XSD validator for scripts and CI pipelines |
| **[Feature Comparison](Feature-Comparison.md)** | Objective capability matrix comparing XVE with Red Hat XML, XML Tools, Altova XMLSpy, and Oxygen XML |

## Requirements

- **Visual Studio Code**: `1.85.0` or higher
- **Supported Platforms**: Windows (`x64`), Linux (`x64`), macOS (`arm64` / `x64`)
- **Dependencies**: None — the native C++ `xve-engine` binary is bundled with the extension

---
Next: **[Getting Started →](Getting-Started.md)**
