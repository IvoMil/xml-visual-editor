# Architecture — XML Visual Editor (C++ Multi-Platform)

## Overview

XML Visual Editor is a multi-platform XML editing toolkit with XSD schema awareness.
A shared C++ core engine provides XML/XSD processing, exposed through platform-specific
frontends for VS Code, Notepad++, and command-line use.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Platform Frontends                         │
│                                                               │
│  ┌──────────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │  VS Code Extension│  │ Notepad++    │  │  CLI Tools    │  │
│  │  (TypeScript)     │  │ Plugin (C++) │  │  (C++)        │  │
│  │  JSON-RPC Client  │  │ Static Link  │  │  Static Link  │  │
│  └────────┬─────────┘  └──────┬───────┘  └───────┬───────┘  │
│           │ JSON-RPC           │ Direct C++ API    │ C++ API  │
│           │ stdin/stdout       │                   │          │
│  ┌────────┴────────────────────┴───────────────────┴───────┐ │
│  │                  C++ Core Engine                         │ │
│  │  ┌─────────────────────────────────────────────────┐    │ │
│  │  │              Service Layer                       │    │ │
│  │  │  DocumentService │ SchemaService │ ValidationSvc │    │ │
│  │  │  FileService     │ HelperDataService             │    │ │
│  │  │  GridViewService │ GridEditService │ SchemaGraph │    │ │
│  │  └──────────────┬──────────────────────────────────┘    │ │
│  │                  │                                       │ │
│  │  ┌───────────────┴──────────────────────────────────┐   │ │
│  │  │           Core Processing                         │   │ │
│  │  │  XML Document Model │ XSD Schema Parser          │   │ │
│  │  │  Content Model      │ Validation Engine          │   │ │
│  │  └──────────────────────────────────────────────────┘   │ │
│  │                                                          │ │
│  │  Dependencies: pugixml │ nlohmann_json │ <filesystem>   │ │
│  └──────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

## Layers

### 1. C++ Core Engine (`core/`)

Platform-independent shared library providing all XML/XSD processing logic.

**Public headers** (`core/include/xmlvisualeditor/`):
- `core/document.h` — XML document model and operations
- `schema/schema_parser.h`, `schema/schema_types.h`, `schema/schema_doc_view.h`, `schema/schema_validator.h` — XSD 1.0 schema parser, types, shared-ownership parsed-DOM views, and content-model validator
- `services/service_container.h` — Service façade (DI container)
- `services/document_service.h` — Document lifecycle management
- `services/schema_service.h` — Schema loading and queries (including `GetLoadedDocViews()`)
- `services/validation_service.h` — XML well-formedness & XSD validation
- `services/file_service.h` — File I/O abstraction
- `services/helper_data_service.h` — Cursor-context-aware panel data and schema-ordered insertion
- `services/grid_view_service.h` — Grid view tree/table data computation (direct-to-string JSON)
- `services/grid_edit_service.h` — Atomic Grid View mutations (cell edits, renames, comments, paste, drag-move, schema hints)
- `services/schema_graph_service.h` — Interactive XSD schema diagram graph, file-order declaration list, symbol search, and Sample XML generation
- `jsonrpc/jsonrpc_server.h` — JSON-RPC 2.0 server (stdin/stdout)
- `export.h` & `version.h` — Shared library export macros and semantic version constants

**Key types** (namespace `xve`):
- `Document` — parsed XML document handle
- `Element` — XML element reference with navigation
- `SchemaInfo` — loaded schema with type/element definitions
- `ContentModelInfo` — compositor structure (sequence/choice/all) with nested elements
- `ContentModelState` — allowed children at a position
- `ElementsPanelData` — content model tree annotated with instance state for UI
- `AttributesPanelData` — attributes with is_set, current_value, enum_values for UI
- `NodeDetailsV2` — enriched element info with compositor context + instance state
- `Diagnostic` — validation error/warning with location
- `GridTreeNode` — hierarchical grid view node with table mode and flip state
- `GridTableData` — tabular representation of repeated child elements

### 2. JSON-RPC Server (`core/src/jsonrpc/`)

The engine binary (`xve-engine`) runs as a subprocess, communicating via JSON-RPC 2.0
over stdin/stdout. Methods mirror the Service Layer API.

**Method categories:**
- **Document**: `document.open`, `document.openFromString`, `document.close`, `document.getContent`, `document.update`, `document.prettyPrint`, `document.linearize`, `document.stripWhitespace`
- **Schema**: `schema.load`, `schema.loadFromString`, `schema.unload`, `schema.getRootElements`, `schema.getElementInfo`, `schema.getAllowedChildren`, `schema.getAllowedAttributes`, `schema.getEnumerationValues`
- **Validation**: `validation.validateWellFormedness`, `validation.validateSchema`
- **Helper**: `helper.getElementsPanelData`, `helper.getAttributesPanelData`, `helper.getNodeDetails`, `helper.insertElement`, `helper.insertRequiredChildren` — combines schema + document state for panel-ready data, schema-aware insertion, and recursive required subtree generation
- **Grid View & Grid Edit (`gridView.*`, `gridEdit.*`)**: `gridView.getTreeData`, `gridEdit.setCellValue`, `renameNode`, `insertElement`, `setAttribute`, `insertRow`, `insertComment`, `deleteNodes`, `pasteXml`, `pasteTsv`, `pasteColumns`, `moveNodes`, `moveColumns`, `moveCellBlock`, `sortTableColumn`, `getCellSchemaHints`, `getRenameSchemaHints`
- **Schema Graph & Sample XML (`schema.*`)**: `schema.getGraphOverview`, `schema.expandGraphNode`, `schema.searchGraphSymbols`, `schema.getSampleXmlInitData`, `schema.generateSampleXml`

### 3. VS Code Extension (`vscode-extension/`)

TypeScript extension spawning the engine binary and providing **7 `esbuild`-bundled Preact webviews** (`dist/webviews/*.js` + `*.css`) with per-load cryptographic script nonces (`script-src 'nonce-...'`) and zero `'unsafe-inline'` scripts:
- **Sidebar Helper Panels** (`Elements`, `Attributes`, `Info`, `XML Actions`) — bundled Preact webviews (`dist/webviews/{elements,attributes,info,xml-actions}-panel.js`) live-synced across XML Text View, XML Grid View, and XSD inspection views, with double-click element insertion and 250 ms delayed hover annotation pop-ups (`DocTooltip.tsx`) when the Documentation column is hidden
- Panel auto-activation: panels auto-reveal on XML file open/switch via focus+refocus pattern
- Cursor tracking and context detection (client-side, 9 contexts A–I)
- Schema auto-detection and loading (local + HTTP download with recursive resolution)
- Insert Required mode (toggle, recursive children + attributes insertion)
- Schema-aware completion provider: element completions with choice/sequence headers, attribute name/value completions, text content enum completions, `resolveCompletionItem` with rich documentation popup
- Activity Bar view container with **XML Actions** webview panel (always-visible toolbar + file, schema, and validation status)
- Multi-category settings (General, Helper Panels, Validation — including `xmlVisualEditor.xsd.defaultView`, defaulting to `"text"`)
- Gutter decorations (error/warning icons) with CodeActionProvider fix suggestions
- **Interactive Grid View** (`vscode-extension/src/grid-view/`) — Custom Editors (`xmlVisualEditor.gridView` for `*.xml`, read-only `xmlVisualEditor.xsdGridView` for `*.xsd`) bundled with Preact + `esbuild` (`dist/webviews/grid-view.js`), per-URI session isolation (`GridSessionRegistry`), typed JSON contracts (`shared-protocol/`), and atomic `WorkspaceEdit` mutations via `IGridEditService`
- **XSD Multi-View Inspection Suite** (`vscode-extension/src/schema-viewer/`) — Custom Editors (`xmlVisualEditor.schemaDiagramView`, `xmlVisualEditor.schemaListView`, `xmlVisualEditor.xsdGridView` for `*.xsd`; `xmlVisualEditor.schemaViewer` redirect on `*.xml`) rendering `esbuild`-bundled Preact SVG diagrams (`dist/webviews/schema-viewer.js`) with arbitrary-depth nested compositors, XMLSpy-style `<group ref>` pills, file-order declaration List View, 4-way in-place view switching with focus persistence, and read-only Helper Panel inspection
- **Generate Sample XML File Dialog** (`vscode-extension/src/sample-xml/`) — `esbuild`-bundled Preact webview (`dist/webviews/sample-xml-dialog.js`) invoking C++ `schema.generateSampleXml` and opening the generated document directly in a new `Untitled-*.xml` tab
- Commands (validate, insert element, format, Copy XPath, Generate Sample XML, view switching)

**Cursor context classification stays client-side** in TypeScript — it is pure text
parsing (not schema-dependent) and avoids per-keystroke content transfer to engine.
Notepad++ will implement cursor context via Scintilla API.

#### 3.1 Document Grid View (`vscode-extension/src/grid-view/`)

A **Custom Editor** (`CustomTextEditorProvider`) that renders XML as a hierarchical
tree+table grid, toggling with the native text editor. The user switches between
Text View and Grid View — only one is visible at a time. Both views operate on the
same `TextDocument`, so edits in either view are immediately available when switching.

**Key design decisions:**
- **Custom Editor API** (toggle view) — user switches between Text and Grid View via a
  command; Custom Editor shares the underlying `TextDocument` for native undo/redo
- **Bundled Preact + `GridWebviewStore` renderer** — the XMLSpy-style tree+table hybrid is not well-served by off-the-shelf MIT grid libraries (ag-grid Tree Data is Enterprise-only; Tabulator doesn't support dynamic tree↔table toggle); a pure TypeScript `GridWebviewStore` model paired with `esbuild`-bundled Preact components (`GridApp.tsx`, `GridTreeView.tsx`, `GridTableRegion.tsx`, `GridTableFlipped.tsx`) keeps rendering fast, typed, and independently testable in headless Chromium
- **Grid edits translate to WorkspaceEdit** — all grid edits go through the C++ engine,
  which returns updated XML; the extension applies `WorkspaceEdit` to the `TextDocument`,
  reusing native undo/redo and validation triggers
- **Helper panels reuse same code paths** — grid node selection maps to the same cursor
  contexts (A-I) that drive Elements/Attributes/Info panels in Text View

**Capabilities:**
- Tree view: elements as collapsible nodes, attributes as leaf items
- Table mode: repeated elements rendered as table rows (auto-detected, user-toggleable)
- Flip rows/columns: transpose table orientation
- Cell editing: inline value editing with Enter/Escape
- Row/column selection and Excel-style copy/paste
- Expand/collapse with `+`/`-` keyboard shortcuts
- Focus preservation when switching between Text and Grid views
- Helper panels (Elements, Attributes, Info) work identically in both views
- Theme-aware styling using VS Code CSS variables
- Schema validation highlighting in grid cells

**Data flow:**
```
Toggle: Text View ←──→ Grid View (Custom Editor) — same TextDocument

Text Editor ──onDidChangeTextDocument──→ document.update ──→ C++ Engine
                                                                │
Grid View  ←──gridView.getTreeData────←────────────────────────┘
    │
    └──gridEdit.*──────────────→ C++ Engine ──→ returns XML ──→ WorkspaceEdit ──→ TextDocument
```

**C++ Services:** `GridViewService` (direct-to-string JSON tree/table data with hybrid table-run detection) and `GridEditService` (`gridEdit.*` atomic mutation engine) in the service layer.

### 4. Notepad++ Plugin (`notepad-plus-plus/`)

Windows-only C++ DLL linking core as a static library:
- Plugin menu commands
- Dockable panels for schema/validation info
- Scintilla messaging for editor operations

### 5. CLI Tools (`cli/`)

Standalone command-line binary linked against `xve-core`:
- `xve-validate <file.xml> [--schema <file.xsd>]` — XML well-formedness and XSD schema validation with file:line:column diagnostics (`0` = valid, `1` = validation errors, `2` = usage/I/O error)

## Build System

- **CMake 3.21+** with `CMakePresets.json` (`debug`, `release`, `release-unix`, `ci`, `ci-linux`) and **C++23** (`cxx_std_23`)
- **vcpkg** manifest mode for dependencies (`pugixml`, `nlohmann-json`, `catch2`)
- **Targets**: `xve-core` (STATIC), `xve-engine` (EXE), `xve-validate` (EXE), `xve-tests` (EXE), `xve-bench-grid` (EXE), `xve-npp-plugin` (DLL, backlog)

## Layer Rules

1. Core engine has **no platform-specific code** (no Win32, GTK, Qt, VS Code API)
2. VS Code extension communicates with engine **only via JSON-RPC**
3. Notepad++ plugin may use Win32 API; links core statically
4. All data crossing layer boundaries is **JSON-serializable**
5. Services accessed through **ServiceContainer** (singleton)

