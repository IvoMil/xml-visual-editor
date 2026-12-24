# XML Visual Editor

Multi-platform toolkit for advanced XSD schema-aware XML editing, featuring an interactive XMLSpy-style **Grid Editor**, an **Interactive XSD Schema Viewer**, real-time XSD validation, schema-aware completions, and live helper panels.

## Overview

XML Visual Editor is a VS Code extension (with shared C++20 core engine, CLI tools, and planned Notepad++ plugin) that provides:
- **Interactive Grid View**: Full XMLSpy-style visual XML editor with auto-detected hybrid tables, inline editing, schema-aware header autocomplete & floating enum pickers, 2D spreadsheet selection, dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` Excel paste with automatic row/column creation), inline `<!--` comment columns (`Ctrl+K`), drag-and-drop reordering, Expand Fully / Collapse Unselected, live Helper Panel sync, and zero-prompt in-place Text ↔ Grid switching.
- **Interactive XSD Schema Viewer**: Dynamic, navigable XMLSpy-style SVG diagram for `.xsd` schemas (or opened directly at any selected XML element), with recursive multi-file `xs:include`/`xs:import` resolution, live expand/collapse, keyboard navigation, symbol search, SVG export, and live read-only Helper Panel inspection.
- **Text View with Schema-Aware Editing**: Context- and schema-aware IntelliSense completions, "Insert Required" mode, Tag Autoclose, `Ctrl+K` comment insertion, Pretty-Print / Linearize / Strip Whitespace, and Copy XPath.
- **Real-Time XSD Validation**: Validation on open, save, and optionally on type (500ms debounce) with inline markers, gutter icons, Grid View cell borders, and Problems panel integration.
- **Interactive Helper Panels**: Real-time **Elements**, **Attributes**, and **Info** panels that stay synchronized across Text View, Grid View, and Schema Viewer.

All platforms share a **C++20 core engine** built with `pugixml` and `nlohmann_json`, delivered as:
- **VS Code Extension** — TypeScript host + `esbuild`-bundled Preact webviews communicating with `xve-engine` over JSON-RPC (stdin/stdout)
- **CLI Tools** — Command-line XML validation and schema introspection
- **Notepad++ Plugin** — C++ DLL with direct core engine integration (Windows, backlog)

## Current Features (v1.0.0)

### C++20 Core Engine (`core/`)
- `pugixml`-based Document/Element model with round-trip fidelity
- Recursive multi-file XSD 1.0 schema parser (`xs:include` / `xs:import` with cycle guard, `xs:attributeGroup`, `xs:group ref`, `xs:union`, wildcards, source file/line provenance)
- Service layer via `ServiceContainer`: `DocumentService`, `FileService`, `ValidationService`, `SchemaService`, `HelperDataService`, `GridViewService`, `GridEditService`, and `SchemaGraphService`
- Atomic `IGridEditService` mutations (`gridEdit.*` JSON-RPC methods): cell edits, node/column renames with schema hints, schema-ordered element/row/comment insertion, multi-node/column/cell-block deletion, XML/CSV/TSV/column paste, drag-and-drop moves, and cell schema hints
- Lazy `ISchemaGraphService` (`schema.getGraphOverview`, `schema.expandGraphNode`, `schema.searchGraphSymbols`) for large multi-file schemas
- Direct-to-string JSON serialization for fast Grid View tree generation
- Catch2 unit test suite (**173 test cases, 2,380 assertions**)

### VS Code Extension (`vscode-extension/`)
- **Interactive Grid Editor** (`dist/webviews/grid-view.js` — Preact + `esbuild`):
  - Per-URI session isolation (`GridSessionRegistry`) and typed host-webview message contracts (`shared-protocol/`)
  - Auto-detected hybrid tables with XML-document-order columns, inline `<!--` comment columns, column-scoped chevron drill-down, per-section Table Mode (`F12`) and Flip (`⇆`) toggles
  - Direct-typing inline editing, floating XSD enumeration/boolean pop-ups, double-click header rename with schema autocomplete
  - Spreadsheet selection (`Click`, `Shift+Click`, `Ctrl+Click`, `Ctrl+Shift+Arrow`, `Ctrl+A`), dual clipboard (`Ctrl+C` XML / `Ctrl+Shift+C` CSV / `Ctrl+V` XML/CSV/Excel), XMLSpy Insert/Comment/Move shortcuts, drag-and-drop for rows/columns/cell-blocks, toolbar (`Ctrl+F`, Expand Fully, Collapse Unselected, Optimal Widths, Validate), and inline validation badges
  - Atomic `WorkspaceEdit` updates (`Ctrl+Z` / `Ctrl+Y` undo/redo) and zero-prompt in-place Text ↔ Grid switching preserving unsaved edits and cursor focus
- **Interactive XSD Schema Viewer** (`dist/webviews/schema-viewer.js` — Preact + SVG):
  - VS Code native theme SVG diagrams (dashed complexType enclosures, solid/dashed/stacked repeatable cards, sequence/choice/all octagons, attached attributes box, inline docs)
  - Opens directly from Text View or Grid View focused on the selected XML element, with arrow/`+`/`-` navigation, symbol search, SVG export, right-click `Copy XPath` / `Open XSD Source` / `Switch to Text View`, and read-only Helper Panel sync
- **Helper Panels & Schema-Aware Text Editing**:
  - **Elements**, **Attributes**, and **Info** panels live-synced with Text View, Grid View, and Schema Viewer
  - Schema-aware completions, Insert Required mode, Pretty-Print / Linearize / Strip Whitespace, Tag Autoclose, Copy XPath, and real-time XSD validation
- **4-Layer Autonomous Test Suite**:
  - L1: C++ Catch2 (`173` test cases / `2,380` assertions)
  - L2: Node Mocha BDD + Grid View TDD (`435+` unit tests)
  - L3: Playwright headless Chromium real-DOM, geometry & interaction tests (`24` specs)
  - Static gates: ESLint (`0` errors / `0` warnings), 500-line production file-size ceiling, and annotation gate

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
| 9 | Notepad++ Plugin | 📋 Backlog |
| 10 | CLI Tools & Additional Polish | 📋 Backlog |

## Prerequisites

- **C++20 compiler**: MSVC 17+ (Visual Studio 2022+), GCC 12+, or Clang 15+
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
cmake --build build/debug
ctest --test-dir build/debug -V

# Build & test VS Code extension (including Playwright Chromium UI suite)
cd vscode-extension
npm install
npm run compile
npm run test:all
```

## Project Structure

```
xml-visual-editor/
├── core/                    → C++20 core engine (static library + JSON-RPC server)
│   ├── include/             → Public headers
│   ├── src/                 → Implementation
│   └── tests/               → Catch2 unit tests
├── vscode-extension/        → VS Code extension (TypeScript + Preact/esbuild webviews)
├── notepad-plus-plus/       → Notepad++ plugin (C++ DLL, Windows — backlog)
├── cli/                     → CLI tools (standalone binaries)
├── docs/                    → Public documentation (ARCHITECTURE, CHANGELOG, CODING_STANDARDS)
├── scripts/                 → Quality check & VSIX packaging scripts
├── .github/                 → CI workflows, issue templates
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

## Quality Checks

```bash
# Run all quality checks (C++ Catch2, TS/esbuild, ESLint, Mocha, Playwright, file-size & annotation gates)
./scripts/quality_check.sh    # Linux/macOS
.\scripts\quality_check.ps1   # Windows
```

## License

MIT License — see [LICENSE](LICENSE) for details.

Dependencies use compatible permissive licenses: pugixml (MIT), nlohmann_json (MIT), Preact (MIT), Catch2 (BSL-1.0), Google Benchmark (Apache-2.0).
