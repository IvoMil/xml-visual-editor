# XML Visual Editor

[![Documentation Status](https://readthedocs.org/projects/xml-visual-editor/badge/?version=latest)](https://xml-visual-editor.readthedocs.io/en/latest/?badge=latest)

VS Code extension and C++23 toolkit for advanced XSD schema-aware XML editing, featuring an interactive XMLSpy-style **Grid Editor**, an **Interactive XSD Schema Viewer**, real-time XSD validation, schema-aware completions, and live helper panels.

## Overview

XML Visual Editor is a VS Code extension backed by a shared C++23 core engine (plus a standalone CLI validator) that provides:
- **Interactive Grid Editor Pro**: Full XMLSpy-style visual XML editor with auto-detected hybrid tables, complete section selection (parent & repeated group headers), Pin Headers & opaque Freeze ID, Compact/Comfortable density, persisted widths & Dirty markers, Excel-style `Ctrl` + `+` Series Auto-Fill, inline color swatches & base64 image thumbnails, XPath Calculated Columns, `Ctrl+H` Regex/Scoped/Lookup-Table Replace, dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` Excel paste), Markdown Table & CSV export, inline `<!--` comment columns (`Ctrl+K`), drag-and-drop reordering, live Helper Panel sync, and zero-prompt in-place Text ↔ Grid switching.
- **Synchronized Split View (Text + Grid)**: Side-by-side raw XML and visual Grid with exact `attr="value"` / `<tag>value</tag>` span highlighting, flicker-free live refresh, and unified Undo/Redo.
- **XSD Multi-View Inspection Suite & Sample XML Generation**: Inspect any `.xsd` schema across four in-place views — **Text Editor** (default, configurable via `xmlVisualEditor.xsd.defaultView`), **XSD Diagram View** (dynamic XMLSpy-style SVG diagram with arbitrary-depth nested compositors & `<group ref>` pills), **XSD List View** (file-order declaration table with kind filters & direct `xs:include` jump), and **Read-Only XSD Grid View** — plus offline HTML documentation export (single & batch portal) and an XMLSpy-style **Generate Sample XML File** dialog opening valid generated XML directly in a new `Untitled-*.xml` tab.
- **Text View with Schema-Aware Editing & Grouped Menus**: Context- and schema-aware IntelliSense completions, "Insert Required" mode, Tag Autoclose, `Ctrl+K` comment insertion, Pretty-Print / Linearize / Strip Whitespace, Copy XPath, and clean 1-level grouped Tools, Text Editor, and Explorer menus.
- **Real-Time Validation, Standards & Conversions**: Strict XML 1.0 well-formedness & XSD 1.0 / targeted XSD 1.1 validation, **ISO Schematron (`.sch`)**, **XInclude 1.0** expansion & read-only preview, `Ctrl+.` Smart Fixes & `Fix All Safe XML Issues`, **XPath 1.0 & 2.0/3.1** (single-file, open tabs, & folder + Saved Query Library), **schema-aware XML ↔ JSON / YAML conversion**, **XML & Folder Semantic Compare & Synchronize**, and folder/workspace **Batch Operations**.
- **Interactive Helper Panels**: Real-time **Elements**, **Attributes**, and **Info** panels synchronized across Text View, Grid View, and XSD views — with double-click element insertion and 250 ms delayed hover annotation pop-ups when the Documentation column is hidden.

All platforms share a **C++ core engine** (C++23 target in `core/CMakeLists.txt`) built with `pugixml` and `nlohmann_json`, delivered as:
- **VS Code Extension** — TypeScript host + `esbuild`-bundled Preact webviews communicating with `xve-engine` over JSON-RPC (stdin/stdout)
- **CLI Tools** — Command-line XML well-formedness & XSD validation (`xve-validate`)

## Current Features (v2.3.0)

### C++ Core Engine (`core/`)
- `pugixml`-based Document/Element model with round-trip fidelity and built-in XPath 1.0 evaluation (`document.evaluateXPath`)
- Recursive multi-file **XSD 1.0 & targeted XSD 1.1** schema parser (`xs:include` / `xs:import` / `xs:override` with cycle guard, `xs:openContent` / `xs:defaultOpenContent`, unbounded `xs:all`, `xs:alternative`, `xs:assert` / `xs:assertion`, `xs:attributeGroup`, `xs:group ref`, `xs:union`, wildcards, source file/line provenance, OASIS XML Catalog v1.1 & offline schema mappings)
- Strict XML 1.0 well-formedness audit (`well_formedness_checker`), XSD sequence auto-reorder (`helper.reorderSequenceChildren`), recursive local XInclude 1.0 resolution (`document.resolveXInclude`), and schema conversion hints (`schema.getConversionHints`)
- Service layer via `ServiceContainer`: `DocumentService`, `FileService`, `ValidationService`, `SchemaService`, `HelperDataService`, `GridViewService`, `GridEditService`, `SchemaGraphService`, `CompareService`, and `CanonicalizerService`
- Atomic `IGridEditService` mutations (`gridEdit.*` JSON-RPC methods): cell edits, node/column renames with schema hints, schema-ordered element/row/comment insertion, multi-node/column/cell-block deletion, XML/CSV/TSV/column paste, drag-and-drop moves, multi-column sorting (`gridEdit.sortTableColumns`), bulk Regex/Scoped/Lookup-Table Find & Replace (`gridEdit.replaceValues`, `gridEdit.lookupReplace`), XPath Calculated & Batch-Populated columns (`gridEdit.populateByXPath`), and cell schema hints
- `ISchemaGraphService` (`schema.getGraphOverview`, `schema.expandGraphNode`, `schema.searchGraphSymbols`, `schema.generateSampleXml`) with arbitrary-depth nested compositors, `<group ref>` pills, file-order declaration list entries, and schema-conformant Sample XML generation
- XML-aware structural diff & atomic merge (`xml.compare`, `xml.mergeDiff`, `document.canonicalize`)
- Direct-to-string JSON serialization for fast Grid View tree generation on large XML files (`>20,000` lines)
- Catch2 unit test suite (**192 test cases, 2,778 assertions**)

### VS Code Extension (`vscode-extension/`)
- **Interactive Grid Editor & Synchronized Split View** (`dist/webviews/grid-view.js` — Preact + `esbuild`):
  - Per-URI session isolation (`GridSessionRegistry`), typed host-webview message contracts (`shared-protocol/`), and live bidirectional **Text + Grid Split View** (`xmlVisualEditor.openSplitView`)
  - Auto-detected hybrid tables with XML-document-order columns, inline `<!--` comment columns, column-scoped chevron drill-down, per-section Table Mode (`F12`) and Flip (`⇆`) toggles
  - Direct-typing inline editing, floating XSD enumeration/boolean pop-ups, double-click header rename with schema autocomplete
  - Multi-column sorting (`▲1`, `▼2`), non-destructive per-column filter popovers, **Pin Headers & Freeze ID**, **Compact / Comfortable** density, persisted column widths, **Dirty (N)** since-save markers, Excel-style **`Ctrl` + `+` Series Auto-Fill**, inline **color swatches & base64 image thumbnails**, **XPath Calculated & Batch-Populated Columns**, inline `Ctrl+H` **Regex / Tag-Scoped / Lookup-Table Replace**, and one-click **CSV / Markdown Table** export
  - Spreadsheet selection (`Click`, `Shift+Click`, `Ctrl+Click`, `Ctrl+Shift+Arrow`, `Ctrl+A`), **complete section selection** (Altova XMLSpy style on parent & `#group` headers), dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` XML/CSV/Excel), XMLSpy Insert/Comment/Move shortcuts, drag-and-drop, and inline validation badges
  - Atomic `WorkspaceEdit` updates (`Ctrl+Z` / `Ctrl+Y` undo/redo) and zero-prompt in-place Text ↔ Grid switching preserving unsaved edits and cursor focus
- **XSD Multi-View Inspection Suite, Offline HTML Docs & Sample XML Generator** (`dist/webviews/schema-viewer.js`, `dist/webviews/sample-xml-dialog.js`, `dist/webviews/html-docs-dialog.js` — Preact + SVG):
  - Clean separation between `*.xml` viewers and `*.xsd` viewers (defaulting `.xsd` files to **Text Editor**, configurable via `xmlVisualEditor.xsd.defaultView`)
  - **XSD Diagram View**: Selectable color themes (`auto` VS Code Theme, `Delft-FEWS / XMLSpy Classic`, `Light`, `Dark`, `High Contrast`), arbitrary-depth nested compositors, chamfered `<group ref>` pills, dashed complexType enclosures, attributes box, inline docs, keyboard navigation, search, and SVG export
  - **Standalone Offline HTML Documentation Export**: Dedicated pop-up options dialog supporting full schema or selected element subtree scope, inline SVG diagrams, child diagrams, selectable color themes, sticky sidebar (**Document Outline** + **Components Overview**), and `Expand All / Collapse All / Expand to Level 2`
  - **XSD List View** & **Read-Only XSD Grid View**: Filterable document-order declaration table with direct `xs:include` navigation and structured read-only `.xsd` Grid inspection
  - **Generate Sample XML File & New XML Wizard**: XMLSpy-style options dialog opening valid generated XML directly in a new `Untitled-*.xml` tab
- **Schema-Aware Text View, Helper Panels, XPath 1.0 & 2.0/3.1, Compare, Standards & Conversions**:
  - **Text View IDE Superpowers & Grouped Menus**: Nested compositor IntelliSense, Insert Required mode, Schema Hover Docs with `Open in XSD Diagram`, Linked Tag Rename, `F12` Go to Schema Definition, Breadcrumbs/Outline, formatting, and compact 1-level grouped Tools, Text Editor, and Explorer menus
  - **Helper Panels**: Compact **Elements**, **Attributes**, and **Info** panels with double-click insertion and `250 ms` hover annotation tooltips
  - **Interactive XPath 1.0 & 2.0/3.1 Evaluator (`XVE XPath`)**: Dual `Auto / 1.0 / 3.1` engines (`fontoxpath` + C++ `pugixml`), **File / Open Tabs / Folder** scopes, **Saved Query Library** (`.vscode/xve-queries.json`), live match highlighting across Text & Grid, click-to-jump, and Copy XML / CSV / JSON
  - **XML-Aware Compare, Merge & Folder Semantic Compare**: Side-by-side real Grid & Text diff against Git HEAD or files with **inline character-level cell diffs**, offline **HTML / CSV diff reports**, Compare Settings, read-only browsing by default, **Edit mode** block/multi-selection merge with Undo, and Total Commander-style **Folder Semantic Compare & Synchronize** (`dist/webviews/folder-compare.js`)
  - **Real-Time Validation, Smart Fixes, Schematron, XSD 1.1, XInclude & XML ↔ JSON/YAML**: Live re-validation, `Ctrl+.` Smart Fixes, **ISO Schematron (`.sch`)**, **targeted XSD 1.1** (`xs:assert`, `xs:openContent`, `xs:override`, unbounded `xs:all`, `xs:alternative`), **XInclude 1.0** (`xi:include` + preview), **schema-aware XML ↔ JSON/YAML conversion**, folder/workspace batch validation, `xmlVisualEditor.xmlCatalogs`, and `xmlVisualEditor.schemaMappings`
- **Multi-Platform Native VSIXs & Autonomous Test Suite**:
  - Automated GitHub Actions release builds for `win32-x64`, `linux-x64`, `darwin-arm64`, and `darwin-x64`
  - L1: C++ Catch2 (`192` test cases / `2,778` assertions, Windows + Ubuntu + macOS CI)
  - L2: Node Mocha BDD + Grid View TDD + Suite tests (`579` unit tests)
  - L3: Playwright headless Chromium real-DOM, geometry, interaction, and Dark/Light WCAG contrast invariants (`66` tests across `15` specs)
  - Static gates: ESLint (`0` errors / `0` warnings), strict `<= 500`-line file-size ceiling, and annotation gate

## Project Status

| Phase | Description | Status |
|-------|-------------|--------|
| 0–7 | Core C++23 Engine, XSD Parser/Validator, Helper Panels, Preact/esbuild Webviews & XSD Schema Viewer | ✅ Complete |
| 8 | Interactive Schema-Aware Grid Editor, Helper Panel Sync & Excel Copy/Paste (**v1.0.0**) | ✅ Complete |
| 9–10 | XSD Multi-View Inspection Suite, Helper Panel UX & Sample XML Generator (**v1.1.1**) | ✅ Complete |
| 11 | Architecture Hardening, Preact Helper Panels, CLI Validator, Visual QA & Tooling Modernization (**v1.2.1**) | ✅ Complete |
| 12 | Text View Toolbar Redesign, Multi-Column Table Sort, Validation Smart Fix & Multi-Platform CI VSIXs | ✅ Complete |
| 13 | Text View IDE Superpowers (Hover Docs, Linked Tag Rename, F12 Go to XSD, Outline/Breadcrumbs) & New XML Wizard | ✅ Complete |
| 14 | Interactive XPath 1.0 Evaluator (`XVE XPath`), Grid Per-Column Filters & `Ctrl+H` Find/Replace | ✅ Complete |
| 15 | Folder Batch Validation, OASIS XML Catalogs & XML-Aware Grid/Text Compare & Merge | ✅ Complete |
| 16 | Synchronized Split View, Grid CSV Export, Offline XSD HTML Docs Dialog, Large-XML Perf & User Manual (**v2.0.0**) | ✅ Complete |
| 17 | Batch Format & Batch XSD HTML Docs Portal, Style A SVG Icon System, Strict XML 1.0 Audit & Grid Smart Fix, QoL Polish (**v2.1.0**) | ✅ Complete |
| 18 | Grid Pro (Pin/Freeze, Density, Auto-Fill, Swatches/Base64, XPath Columns, Markdown Export), Regex & Lookup Replace, Exact Split Sync, Char Diffs, HTML/CSV Diff Reports & Folder Semantic Compare (**v2.2.0**) | ✅ Complete |
| 19 | XPath 2.0/3.1 + Folder Query + Saved Library, ISO Schematron (`.sch`), Targeted XSD 1.1 & XInclude 1.0, Schema-Aware XML ↔ JSON/YAML, Grouped Menus & Complete Grid Section Selection (**v2.3.0**) | ✅ Complete |

## Prerequisites

- **C++23 compiler**: MSVC 17.8+ (Visual Studio 2022+), GCC 13+, or Clang 17+
- **CMake 3.21+**
- **vcpkg** (package manager)
- **Node.js 20.19+ / 22 LTS** and **npm** (for VS Code extension)

## Quick Start

```bash
# Clone
git clone https://github.com/IvoMil/xml-visual-editor.git
cd xml-visual-editor

# Configure (requires VCPKG_ROOT environment variable)
cmake --preset debug

# Build & run C++ tests
cmake --build build/debug --config Debug
ctest --test-dir build/debug -C Debug -V

# Build & test VS Code extension (including Playwright Chromium UI suite)
cd vscode-extension
npm install
npm run compile
npm run test:all
```

## Project Structure

```
xml-visual-editor/
├── core/                    → C++23 core engine (static library + JSON-RPC server)
│   ├── include/             → Public headers
│   ├── src/                 → Implementation
│   └── tests/               → Catch2 unit tests
├── vscode-extension/        → VS Code extension (TypeScript + 10 Preact/esbuild webviews)
├── cli/                     → CLI tools (`xve-validate`)
├── docs/                    → Public documentation (ARCHITECTURE, CHANGELOG, CODING_STANDARDS)
├── scripts/                 → Quality check & VSIX packaging scripts
├── .github/                 → CI workflows, Dependabot, issue templates
├── SECURITY.md              → Security & vulnerability disclosure policy
├── CMakeLists.txt           → Root build configuration
├── vcpkg.json               → Package dependencies
└── CMakePresets.json        → Build presets
```

## Documentation

- **[User Manual (Read the Docs)](https://xml-visual-editor.readthedocs.io/)** — Complete illustrated guide (source Markdown in [docs/wiki/Home.md](docs/wiki/Home.md))
- [VS Code Marketplace README](vscode-extension/README.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Coding Standards](docs/CODING_STANDARDS.md)
- [Changelog](docs/CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

## Quality Checks

```bash
# Run all quality checks (C++ Catch2, TS/esbuild, ESLint, Mocha, Playwright, file-size & annotation gates)
./scripts/quality_check.sh    # Linux/macOS
.\scripts\quality_check.ps1   # Windows
```

## License

MIT License — see [LICENSE](LICENSE) for details.

Dependencies use compatible permissive licenses: pugixml (MIT), nlohmann_json (MIT), Preact (MIT), fontoxpath (MIT), slimdom (MIT), saxes (ISC), yaml (ISC), Catch2 (BSL-1.0), Google Benchmark (Apache-2.0).
