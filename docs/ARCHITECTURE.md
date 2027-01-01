# Architecture — XML Visual Editor

## Overview

XML Visual Editor is a VS Code XML/XSD editing toolkit backed by a shared,
platform-independent **C++23 core engine**. All XML parsing, strict XML 1.0
well-formedness checks, XSD 1.0 & targeted XSD 1.1 schema validation, XInclude 1.0
expansion, XPath 1.0 evaluation, structural diff/merge, Grid tree/mutation
operations, XSD sequence auto-reorder, and Sample XML generation live in `core/`
and are exposed to:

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
│  │  10 Bundled Preact Webviews        │  │  Static Link           │  │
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
│  │  │  XML Document Model (pugixml) │ XSD 1.0/1.1 & XInclude   │  │  │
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
- `schema/schema_parser.h`, `schema/schema_types.h`, `schema/schema_doc_view.h`, `schema/schema_validator.h` — recursive multi-file XSD 1.0 & targeted XSD 1.1 parser (`xs:include` / `xs:import` / `xs:override`, `xs:openContent`, unbounded `xs:all`, `xs:alternative`, `xs:assert` / `xs:assertion`, `xs:group`, `xs:attributeGroup`, `xs:union`, wildcards), shared-ownership parsed-DOM views, and content-model validator
- `src/schema/schema_xsd11.{h,cpp}`, `src/services/well_formedness_checker.{h,cpp}`, `src/services/sequence_reorder_service.cpp`, `src/services/xinclude_resolver.{h,cpp}` — XSD 1.1 metadata extraction, strict XML 1.0 well-formedness audit, XSD sequence auto-reorder (supporting nested `xs:choice`), and recursive local XInclude 1.0 resolution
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
- **Document, XInclude & XPath**: `document.open`, `openFromString`, `close`, `getContent`, `update`, `prettyPrint`, `linearize`, `stripWhitespace`, `canonicalize`, `resolveXInclude`, `evaluateXPath`
- **Schema & Graph**: `schema.load`, `loadFromString`, `unload`, `getRootElements`, `getElementInfo`, `getAllowedChildren`, `getAllowedAttributes`, `getEnumerationValues`, `getXsd11Metadata`, `getConversionHints`, `getGraphOverview`, `expandGraphNode`, `searchGraphSymbols`, `getSampleXmlInitData`, `generateSampleXml`
- **Validation**: `validation.validateWellFormedness`, `validation.validateSchema`
- **Helper Panels**: `helper.getElementsPanelData`, `getAttributesPanelData`, `getNodeDetails`, `insertElement`, `insertRequiredChildren`, `reorderSequenceChildren`
- **Grid Editor (`gridView.*`, `gridEdit.*`)**: `getTreeData`, `setCellValue`, `renameNode`, `insertElement`, `setAttribute`, `insertRow`, `insertComment`, `deleteNodes`, `pasteXml`, `pasteTsv`, `pasteColumns`, `moveNodes`, `moveColumns`, `moveCellBlock`, `sortTableColumns`, `replaceValues`, `lookupReplace`, `populateByXPath`, `getCellSchemaHints`, `getRenameSchemaHints`
- **XML Compare & Merge (`xml.*`)**: `xml.compare`, `xml.mergeDiff`

### 3. VS Code Extension (`vscode-extension/`)

Bundled with `esbuild` into a single extension host entry (`dist/extension.js`) and
**10 Preact webviews** (`dist/webviews/*.js` + `*.css`), each protected by strict
cryptographic script-nonce CSP (`script-src 'nonce-...'`, zero `'unsafe-inline'`):

- **Interactive Grid Editor Pro** (`dist/webviews/grid-view.js`) — Custom Editors (`xmlVisualEditor.gridView` for `*.xml`, read-only `xmlVisualEditor.xsdGridView` for `*.xsd`) backed by `GridWebviewStore`, per-URI session isolation (`GridSessionRegistry`), typed JSON contracts (`shared-protocol/`), Pin Headers & opaque Freeze ID, Compact/Comfortable density, Dirty markers, Excel-style `Ctrl` + `+` Series Auto-Fill, Color Swatches & Base64 previews, XPath Calculated Columns, Regex/Scoped/Lookup-Table Replace, Markdown Table & CSV export, complete section selection, inline validation banner & Smart Fix (`Ctrl+.`), `?` Shortcuts Overlay, and atomic `WorkspaceEdit` undo/redo.
- **Synchronized Split View** (`src/services/split-view-sync-service.ts`) — Opens Text View and Grid Editor side-by-side on the same `TextDocument` with exact `attr="value"` / `<tag>value</tag>` span highlighting and 220 ms debounced flicker-free live refresh.
- **XSD Multi-View Schema Viewer & Offline HTML Docs** (`dist/webviews/schema-viewer.js`, `dist/webviews/html-docs-dialog.js`) — 4-way in-place XSD inspection (`Text`, `Diagram`, `List`, `Read-Only Grid`), selectable diagram/HTML color themes, SVG export, single-file & batch offline HTML documentation export (with searchable `index.html` portal), and `?` Shortcuts Overlay.
- **Sample XML Generator & New XML Wizard** (`dist/webviews/sample-xml-dialog.js`) — XMLSpy-style generation dialog opening valid generated XML directly in a new `Untitled-*.xml` tab.
- **Live Sidebar Helper Panels** (`dist/webviews/{elements,attributes,info}-panel.js`) — Synchronized **Elements**, **Attributes**, and **Info** panels with compact status strip, tree connectors, double-click insertion, and `250 ms` delayed hover annotation pop-ups (`DocTooltip.tsx`).
- **Schema-Aware Text View Providers & QoL** (`src/providers/`, `src/commands/`) — Hierarchical completions, Schema Hover Docs with `Open in XSD Diagram`, Linked Tag Rename, `F12` Go to Schema Definition, Outline & Breadcrumbs, Formatting, Smart Quick Fixes (`XmlFixProvider` & `xml-fix-all-service.ts`), Status Bar Schema Quick-Menu, Style A Light/Dark SVG icon system, compact 1-level grouped menus, and Graceful Engine Auto-Recovery + `XVE: Copy Diagnostics Info`.
- **Interactive XPath 1.0 & 2.0/3.1 Evaluator** (`dist/webviews/xpath-panel.js`, `src/xpath/`) — Dual `Auto / 1.0 / 3.1` engines (C++ `pugixml` + bundled `fontoxpath` / `slimdom` / `saxes`), `File / Open Tabs / Folder` scopes, Saved Query Library (`.vscode/xve-queries.json`), live match highlighting across Text & Grid, click-to-jump, and Copy XML / CSV / JSON.
- **XML-Aware Compare & Merge** (`dist/webviews/compare-view.js`) — Side-by-side real Grid View & Text View diff against Git HEAD, open tabs, or disk files, with inline character-level cell diffs, offline HTML/CSV diff reports, Compare Settings, read-only browsing by default, and **Edit mode** block/multi-selection merging with Undo.
- **Folder Semantic Compare & Synchronize** (`dist/webviews/folder-compare.js`) — Total Commander-style directory comparison with manual Compare + Stop abort, bold SVG sync arrows, XML semantic toggles, Compare mode selector (`Grid` vs `Text`), full context menu, Synchronize modal, and HTML/CSV reports.
- **Standards, Conversions & Batch Services** (`src/schematron/`, `src/services/`) — ISO Schematron (`.sch`) validation, XSD 1.1 assertion runner (`xsd11-assertion-service.ts`), XInclude 1.0 read-only preview (`xinclude-preview-provider.ts`), schema-aware XML ↔ JSON/YAML conversion (`xml-data-converter.ts` + `yaml`), Batch Format / Batch HTML Docs / Batch Lookup-Table Replace / Batch Validation, OASIS XML Catalog v1.1 (`catalog.xml`), and local `schemaMappings`.

### 4. CLI Validator (`cli/`)

Standalone native binary statically linked against `xve-core`:
- `xve-validate <file.xml> [--schema <file.xsd>]` — checks strict XML 1.0 well-formedness (and validates against XSD 1.0 / targeted XSD 1.1 when `--schema` is supplied), printing `<file>:<line>:<col>: <severity>: <message>` diagnostics or `OK: <file>`, and returning `0` (valid), `1` (validation errors), or `2` (usage/I/O error).

## Build, Packaging, Testing & Documentation

- **CMake 3.21+** with `CMakePresets.json` (`debug`, `release`, `release-linux`, `release-macos-arm64`, `release-macos-x64`, `ci`, `ci-linux`, `ci-macos`) and **C++23** (`cxx_std_23`)
- **vcpkg** manifest mode (`pugixml`, `nlohmann-json`, `catch2`)
- **Multi-Platform Release CI** (`.github/workflows/release.yml`): Builds, smoke-tests, packages lean, self-contained platform VSIXs (`win32-x64`, `linux-x64`, `darwin-arm64`, `darwin-x64`), attaches them to GitHub Releases, and publishes automatically to VS Code Marketplace via OIDC Trusted Publishing
- **4-Layer Autonomous Tests** (`scripts/quality_check.ps1` / `.sh`): C++ Catch2 (`192` cases / `2,778` assertions) → Node Mocha unit tests (`579` passing) → Playwright headless Chromium real-DOM/contrast/layout invariants (`66` tests across `15` specs) → ESLint, `<= 500`-line file ceiling, and annotation gate
- **User Manual**: Source Markdown in `docs/wiki/` built automatically by Read the Docs (`.readthedocs.yaml` + `mkdocs.yml` + `docs/prepare_rtd.py`) at https://xml-visual-editor.readthedocs.io/

## Layer Rules

1. `core/` has **zero platform-specific code** (no Win32, GTK, Qt, or VS Code APIs).
2. `vscode-extension/` communicates with `xve-engine` **strictly via JSON-RPC 2.0**.
3. All cross-layer payloads are **JSON-serializable** and typed in `shared-protocol/`.
4. Core business logic is accessed through **`ServiceContainer`**.
