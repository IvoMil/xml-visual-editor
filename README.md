# XML Visual Editor

Multi-platform toolkit for advanced XSD schema-aware XML editing, featuring an interactive XMLSpy-style **Grid Editor**, an **Interactive XSD Schema Viewer**, real-time XSD validation, schema-aware completions, and live helper panels.

## Overview

XML Visual Editor is a VS Code extension (with shared C++23 core engine, CLI validator, and planned Notepad++ plugin) that provides:
- **Interactive Grid View**: Full XMLSpy-style visual XML editor with auto-detected hybrid tables, inline editing, schema-aware header autocomplete & floating enum pickers, 2D spreadsheet selection, dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` Excel paste with automatic row/column creation), inline `<!--` comment columns (`Ctrl+K`), drag-and-drop reordering, Expand Fully / Collapse Unselected, live Helper Panel sync, and zero-prompt in-place Text ↔ Grid switching.
- **XSD Multi-View Inspection Suite & Sample XML Generation**: Inspect any `.xsd` schema across four in-place views — **Text Editor** (default, configurable via `xmlVisualEditor.xsd.defaultView`), **XSD Diagram View** (dynamic XMLSpy-style SVG diagram with arbitrary-depth nested compositors & `<group ref>` pills), **XSD List View** (file-order declaration table with kind filters & direct `xs:include` jump), and **Read-Only XSD Grid View** — plus an XMLSpy-style **Generate Sample XML File** dialog opening valid generated XML directly in a new `Untitled-*.xml` tab.
- **Text View with Schema-Aware Editing**: Context- and schema-aware IntelliSense completions, "Insert Required" mode, Tag Autoclose, `Ctrl+K` comment insertion, Pretty-Print / Linearize / Strip Whitespace, and Copy XPath.
- **Real-Time XSD Validation**: Validation on open, save, and optionally on type (500ms debounce) with inline markers, gutter icons, Grid View cell borders, and Problems panel integration.
- **Interactive Helper Panels**: Real-time **Elements**, **Attributes**, and **Info** panels synchronized across Text View, Grid View, and XSD views — with double-click element insertion and 250 ms delayed hover annotation pop-ups when the Documentation column is hidden.

All platforms share a **C++ core engine** (C++23 target in `core/CMakeLists.txt`) built with `pugixml` and `nlohmann_json`, delivered as:
- **VS Code Extension** — TypeScript host + `esbuild`-bundled Preact webviews communicating with `xve-engine` over JSON-RPC (stdin/stdout)
- **CLI Tools** — Command-line XML well-formedness & XSD validation (`xve-validate`)
- **Notepad++ Plugin** — C++ DLL with direct core engine integration (Windows, backlog)

## Current Features (v1.2.0)

### C++ Core Engine (`core/`)
- `pugixml`-based Document/Element model with round-trip fidelity
- Recursive multi-file XSD 1.0 schema parser (`xs:include` / `xs:import` with cycle guard, `xs:attributeGroup`, `xs:group ref`, `xs:union`, wildcards, source file/line provenance)
- Service layer via `ServiceContainer`: `DocumentService`, `FileService`, `ValidationService`, `SchemaService`, `HelperDataService`, `GridViewService`, `GridEditService`, and `SchemaGraphService`
- Atomic `IGridEditService` mutations (`gridEdit.*` JSON-RPC methods): cell edits, node/column renames with schema hints, schema-ordered element/row/comment insertion, multi-node/column/cell-block deletion, XML/CSV/TSV/column paste, drag-and-drop moves, and cell schema hints
- `ISchemaGraphService` (`schema.getGraphOverview`, `schema.expandGraphNode`, `schema.searchGraphSymbols`, `schema.generateSampleXml`) with arbitrary-depth nested compositors, `<group ref>` pills, file-order declaration list entries, and schema-conformant Sample XML generation
- Direct-to-string JSON serialization for fast Grid View tree generation
- Catch2 unit test suite (**179 test cases, 2,530 assertions**)

### VS Code Extension (`vscode-extension/`)
- **Interactive Grid Editor** (`dist/webviews/grid-view.js` — Preact + `esbuild`):
  - Per-URI session isolation (`GridSessionRegistry`) and typed host-webview message contracts (`shared-protocol/`)
  - Auto-detected hybrid tables with XML-document-order columns, inline `<!--` comment columns, column-scoped chevron drill-down, per-section Table Mode (`F12`) and Flip (`⇆`) toggles
  - Direct-typing inline editing, floating XSD enumeration/boolean pop-ups, double-click header rename with schema autocomplete
  - Spreadsheet selection (`Click`, `Shift+Click`, `Ctrl+Click`, `Ctrl+Shift+Arrow`, `Ctrl+A`), dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` XML/CSV/Excel), XMLSpy Insert/Comment/Move shortcuts, drag-and-drop for rows/columns/cell-blocks, toolbar (`Ctrl+F`, Expand Fully, Collapse Unselected, Optimal Widths, Validate), and inline validation badges
  - Atomic `WorkspaceEdit` updates (`Ctrl+Z` / `Ctrl+Y` undo/redo) and zero-prompt in-place Text ↔ Grid switching preserving unsaved edits and cursor focus
- **XSD Multi-View Inspection Suite & Sample XML Generator** (`dist/webviews/schema-viewer.js`, `dist/webviews/sample-xml-dialog.js` — Preact + SVG):
  - Clean separation between `*.xml` viewers and `*.xsd` viewers (defaulting `.xsd` files to **Text Editor**, configurable via `xmlVisualEditor.xsd.defaultView`)
  - **XSD Diagram View**: VS Code native theme SVG diagrams with arbitrary-depth nested `sequence`/`choice`/`all` compositors, chamfered `<group ref>` pills, dashed complexType enclosures, solid/dashed/stacked cards, attributes box, inline docs, keyboard navigation, search, and SVG export
  - **XSD List View**: Filterable document-order table of all top-level XSD declarations (`include`, `import`, `element`, `complexType`, `simpleType`, `group`, `attributeGroup`, `attribute`, `comment`) with direct `xs:include` navigation and 1-click diagram jump
  - **Read-Only XSD Grid View**: Structured tree/table inspection of `.xsd` files with all mutations blocked and pure W3C XSD 1.0 construct metadata in Helper Panels
  - **Generate Sample XML File**: XMLSpy-style options dialog (choice strategy, repeat count, optional elements/depth, optional attributes, sample data fill, `xsi:nil`, abstract `xsi:type`, relative/absolute schema binding, root picker) opening valid generated XML directly in a new `Untitled-*.xml` tab
- **Helper Panels & Schema-Aware Text Editing**:
  - **Elements**, **Attributes**, and **Info** panels live-synced with Text View, Grid View, and XSD views (including indexed sibling row tracking, double-click element insertion, and 250 ms delayed hover annotation pop-ups when Documentation is hidden)
  - Schema-aware completions, Insert Required mode, Pretty-Print / Linearize / Strip Whitespace, Tag Autoclose, Copy XPath, and real-time XSD validation
- **Autonomous Test Suite**:
  - L1: C++ Catch2 (`179` test cases / `2,530` assertions, tested on Windows + Ubuntu Linux CI)
  - L2: Node Mocha BDD + Grid View TDD + Suite tests (`530` unit tests)
  - L3: Playwright headless Chromium real-DOM, geometry, interaction, and Dark/Light WCAG contrast & narrow-sidebar overflow invariants (`43` tests across `9` specs)
  - Static gates: ESLint (`0` errors / `0` warnings), strict `<= 500`-line file-size ceiling, and annotation gate

## Project Status

| Phase | Description | Status |
|-------|-------------|--------|
| 0 | Project Initialization & CI/CD | ✅ Complete |
| 1 | Core Engine Foundation | ✅ Complete |
| 2 | XSD Schema Support & Validation | ✅ Complete |
| 3 | VS Code Extension, V2 Helper Panels & Completions | ✅ Complete |
| 4 | Validation Settings, Formatting, Wildcards, Compositors & Marketplace Prep | ✅ Complete |
| 5 | Open-Source Dual-Repo Setup & Grid View Read-Only (v0.6.0) | ✅ Complete |
| 6 | Preact + `esbuild` Webview Groundwork & Playwright Autonomous UI Testing | ✅ Complete |
| 7 | Interactive XMLSpy-Style XSD Schema Viewer | ✅ Complete |
| 8 | Interactive Schema-Aware Grid Editor, Helper Panel Sync & Excel Copy/Paste (**v1.0.0**) | ✅ Complete |
| 9 | XSD Multi-View Inspection Suite (Diagram, List, Read-Only Grid & Nested Compositors) | ✅ Complete |
| 10 | Helper Panel UX (Double-Click Insert, Hover Tooltips) & Generate Sample XML File (**v1.1.1**) | ✅ Complete |
| 11 | Architecture Hardening, Preact Helper Panels, CLI Validator & Visual QA Suite (**v1.2.0**) | ✅ Complete |
| Backlog | Notepad++ Plugin & Multi-Platform CI VSIX Releases | 📋 Backlog |

## Prerequisites

- **C++23 compiler**: MSVC 17.8+ (Visual Studio 2022+), GCC 13+, or Clang 17+
- **CMake 3.21+**
- **vcpkg** (package manager)
- **Node.js 20+** and **npm** (for VS Code extension)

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
├── vscode-extension/        → VS Code extension (TypeScript + 7 Preact/esbuild webviews)
├── notepad-plus-plus/       → Notepad++ plugin (C++ DLL, Windows — backlog)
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

- [Extension User Guide](vscode-extension/README.md)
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

Dependencies use compatible permissive licenses: pugixml (MIT), nlohmann_json (MIT), Preact (MIT), Catch2 (BSL-1.0), Google Benchmark (Apache-2.0).
