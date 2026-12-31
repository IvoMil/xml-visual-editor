# Architecture — XML Visual Editor

## Overview

XML Visual Editor is a VS Code XML/XSD editing toolkit backed by a shared,
platform-independent **C++23 core engine**. All XML parsing, XSD 1.0 schema
validation, XPath 1.0 evaluation, structural diff/merge, Grid tree/mutation
operations, and Sample XML generation live in `core/` and are exposed to:

1. **VS Code Extension** (`vscode-extension/`) via JSON-RPC 2.0 over stdin/stdout
2. **CLI Validator** (`cli/`, `xve-validate`) via direct static C++ linking

## Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────────┐
│                              Frontends                               │
│                                                                      │
│  ┌────────────────────────────────────┐  ┌────────────────────────┐  │
│  │  VS Code Extension                 │  │  CLI Validator         │  │
│  │  Bundled Host (dist/extension.js)  │  │  (xve-validate)        │  │
│  │  9 Bundled Preact Webviews         │  │  Static Link           │  │
│  │  JSON-RPC Client                   │  │                        │  │
│  └─────────────────┬──────────────────┘  └───────────┬────────────┘  │
│                    │ JSON-RPC 2.0                    │ C++ API       │
│                    │ stdin/stdout                    │               │
│  ┌─────────────────┴─────────────────────────────────┴────────────┐  │
│  │                      C++23 Core Engine                         │  │
│  │  ┌──────────────────────────────────────────────────────────┐  │  │
│  │  │                      Service Layer                       │  │  │
│  │  │  DocumentService   │ SchemaService    │ ValidationSvc    │  │  │
│  │  │  FileService       │ HelperDataSvc    │ XPathEvaluator   │  │  │
│  │  │  GridViewService   │ GridEditService  │ SchemaGraphSvc   │  │  │
│  │  │  CompareService    │ CanonicalizerSvc │                  │  │  │
│  │  └──────────────────────────┬───────────────────────────────┘  │  │
│  │                             │                                  │  │
│  │  ┌──────────────────────────┴───────────────────────────────┐  │  │
│  │  │                    Core Processing                       │  │  │
│  │  │  XML Document Model (pugixml) │ Recursive XSD 1.0 Parser │  │  │
│  │  │  Content Model & Validator    │ XPath 1.0 & Diff Engine  │  │  │
│  │  └──────────────────────────────────────────────────────────┘  │  │
│  │                                                                │  │
│  │  Dependencies: pugixml │ nlohmann_json │ <filesystem>          │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

## Layers

### 1. C++23 Core Engine (`core/`)

Platform-independent static library (`xve-core`) and JSON-RPC executable (`xve-engine`).

**Public headers** (`core/include/xmlvisualeditor/`):
- `core/document.h` — XML document model with round-trip fidelity
- `schema/schema_parser.h`, `schema/schema_types.h`, `schema/schema_doc_view.h`, `schema/schema_validator.h` — recursive multi-file XSD 1.0 parser (`xs:include` / `xs:import`, `xs:group`, `xs:attributeGroup`, `xs:union`, wildcards), shared-ownership parsed-DOM views, and content-model validator
- `services/service_container.h` — Service façade (DI container)
- `services/document_service.h` — Document lifecycle, formatting, canonicalization, and XPath 1.0 evaluation
- `services/schema_service.h` — Schema loading, cached DOM views, and element/attribute/enum queries
- `services/validation_service.h` — XML well-formedness & XSD validation
- `services/file_service.h` — File I/O abstraction
- `services/helper_data_service.h` — Cursor-context-aware panel data and schema-ordered insertion
- `services/grid_view_service.h` — Direct-to-string JSON Grid tree/table computation
- `services/grid_edit_service.h` — Atomic Grid mutations (cell edits, renames, comments, paste, drag-move, multi-column sort, bulk Find/Replace, schema hints)
- `services/schema_graph_service.h` — Interactive XSD diagram graph, file-order declaration list, symbol search, and Sample XML generation
- `services/xml_compare_types.h` — XML-aware structural diff & atomic merge types (`CompareService`)
- `jsonrpc/jsonrpc_server.h` — JSON-RPC 2.0 server (stdin/stdout)
- `version.h` — Semantic version constant

### 2. JSON-RPC 2.0 Server (`core/src/jsonrpc/`)

The bundled native `xve-engine` binary runs as a child process communicating via
newline-delimited JSON-RPC 2.0 over stdin/stdout:
- **Document & XPath**: `document.open`, `openFromString`, `close`, `getContent`, `update`, `prettyPrint`, `linearize`, `stripWhitespace`, `canonicalize`, `evaluateXPath`
- **Schema & Graph**: `schema.load`, `loadFromString`, `unload`, `getRootElements`, `getElementInfo`, `getAllowedChildren`, `getAllowedAttributes`, `getEnumerationValues`, `getGraphOverview`, `expandGraphNode`, `searchGraphSymbols`, `getSampleXmlInitData`, `generateSampleXml`
- **Validation**: `validation.validateWellFormedness`, `validation.validateSchema`
- **Helper Panels**: `helper.getElementsPanelData`, `getAttributesPanelData`, `getNodeDetails`, `insertElement`, `insertRequiredChildren`
- **Grid Editor (`gridView.*`, `gridEdit.*`)**: `getTreeData`, `setCellValue`, `renameNode`, `insertElement`, `setAttribute`, `insertRow`, `insertComment`, `deleteNodes`, `pasteXml`, `pasteTsv`, `pasteColumns`, `moveNodes`, `moveColumns`, `moveCellBlock`, `sortTableColumns`, `replaceValues`, `getCellSchemaHints`, `getRenameSchemaHints`
- **XML Compare & Merge (`xml.*`)**: `xml.compare`, `xml.mergeDiff`

### 3. VS Code Extension (`vscode-extension/`)

Bundled with `esbuild` into a single extension host entry (`dist/extension.js`) and
**9 Preact webviews** (`dist/webviews/*.js` + `*.css`), each protected by strict
cryptographic script-nonce CSP (`script-src 'nonce-...'`, zero `'unsafe-inline'`):

- **Interactive Grid Editor** (`dist/webviews/grid-view.js`) — Custom Editors (`xmlVisualEditor.gridView` for `*.xml`, read-only `xmlVisualEditor.xsdGridView` for `*.xsd`) backed by `GridWebviewStore`, per-URI session isolation (`GridSessionRegistry`), typed JSON contracts (`shared-protocol/`), multi-column sorting, per-column filters, `Ctrl+H` Find & Replace, CSV export, and atomic `WorkspaceEdit` undo/redo.
- **Synchronized Split View** (`src/services/split-view-sync-service.ts`) — Opens Text View and Grid Editor side-by-side on the same `TextDocument` with live non-focus-stealing bidirectional cursor ↔ cell highlight sync.
- **XSD Multi-View Schema Viewer & Offline HTML Docs** (`dist/webviews/schema-viewer.js`, `dist/webviews/html-docs-dialog.js`) — 4-way in-place XSD inspection (`Text`, `Diagram`, `List`, `Read-Only Grid`), selectable diagram/HTML color themes, SVG export, and single-file self-contained offline HTML documentation export (complete schema or selected element subtree).
- **Sample XML Generator & New XML Wizard** (`dist/webviews/sample-xml-dialog.js`) — XMLSpy-style generation dialog opening valid generated XML directly in a new `Untitled-*.xml` tab.
- **Live Sidebar Helper Panels** (`dist/webviews/{elements,attributes,info}-panel.js`) — Synchronized **Elements**, **Attributes**, and **Info** panels with compact status strip, tree connectors, double-click insertion, and `250 ms` delayed hover annotation pop-ups (`DocTooltip.tsx`).
- **Schema-Aware Text View Providers** (`src/providers/`) — Hierarchical completions, Schema Hover Docs with `Open in XSD Diagram`, Linked Tag Rename, `F12` Go to Schema Definition, Outline & Breadcrumbs, Formatting, and Smart Quick Fixes (`XmlFixProvider`).
- **Interactive XPath 1.0 Evaluator** (`dist/webviews/xpath-panel.js`) — Bottom-panel evaluator with history combobox, live match highlighting across Text & Grid, click-to-jump, and Copy XML / CSV.
- **XML-Aware Compare & Merge** (`dist/webviews/compare-view.js`) — Side-by-side real Grid View & Text View diff against Git HEAD, open tabs, or disk files, with Compare Settings, read-only browsing by default, and **Edit mode** block/multi-selection merging with Undo.
- **Batch Validation & Offline Catalogs** (`src/services/batch-validation-service.ts`, `xml-catalog-service.ts`) — Workspace/folder batch validation with CSV report export, OASIS XML Catalog v1.1 (`catalog.xml`), and local `schemaMappings`.

### 4. CLI Validator (`cli/`)

Standalone native binary statically linked against `xve-core`:
- `xve-validate <file.xml> [--schema <file.xsd>] [--json]` — returns `0` (valid), `1` (validation errors), or `2` (usage/I/O error).

## Build, Packaging, Testing & Documentation

- **CMake 3.21+** with `CMakePresets.json` (`debug`, `release`, `release-linux`, `release-macos-arm64`, `release-macos-x64`, `ci`, `ci-linux`, `ci-macos`) and **C++23** (`cxx_std_23`)
- **vcpkg** manifest mode (`pugixml`, `nlohmann-json`, `catch2`)
- **Multi-Platform Release CI** (`.github/workflows/release.yml`): Builds, smoke-tests, packages lean 38-file VSIXs (`win32-x64`, `linux-x64`, `darwin-arm64`, `darwin-x64`), attaches them to GitHub Releases, and publishes automatically to VS Code Marketplace via OIDC Trusted Publishing
- **4-Layer Autonomous Tests** (`scripts/quality_check.ps1` / `.sh`): C++ Catch2 (`183` cases / `2,633` assertions) → Node Mocha unit tests → Playwright headless Chromium real-DOM/contrast/layout invariants (`52` tests) → ESLint 10, `<= 500`-line file ceiling, and annotation gate
- **User Manual**: Source Markdown in `docs/wiki/` built automatically by Read the Docs (`.readthedocs.yaml` + `mkdocs.yml` + `docs/prepare_rtd.py`) at https://xml-visual-editor.readthedocs.io/

## Layer Rules

1. `core/` has **zero platform-specific code** (no Win32, GTK, Qt, or VS Code APIs).
2. `vscode-extension/` communicates with `xve-engine` **strictly via JSON-RPC 2.0**.
3. All cross-layer payloads are **JSON-serializable** and typed in `shared-protocol/`.
4. Core business logic is accessed through **`ServiceContainer`**.
