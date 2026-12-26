# XML Visual Editor

Multi-platform toolkit for advanced XSD schema-aware XML editing, featuring an interactive XMLSpy-style **Grid View**, an **Interactive XSD Schema Viewer**, real-time XSD validation, schema-aware completions, and live helper panels.

![XML Visual Editor overview](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/schema-aware-editing.gif)

## Features

### Core Features

- **Interactive Grid View** — Full XMLSpy-style visual XML editor with auto-detected tables, inline editing, schema-aware autocomplete & enum pickers, Excel/CSV/XML clipboard, drag-and-drop, and live Helper Panel sync
- **XSD Multi-View Inspection Suite** — Inspect any `.xsd` schema across **Text Editor** (default, configurable), **XSD Diagram View** (dynamic XMLSpy-style SVG diagram with nested compositors & `<group ref>` pills), **XSD List View** (file-order declaration table), and **Read-Only XSD Grid View**, with 4-way in-place switching and live Helper Panel inspection
- **Generate Sample XML File** — XMLSpy-style options dialog to generate schema-conformant sample XML from any `.xsd` directly into a new `Untitled-*.xml` tab
- **Pretty-Print** — Reformat XML with configurable indentation (2/4 spaces, tab, or editor setting)
- **Linearize** — Compact XML to a single line, removing unnecessary whitespace
- **Strip Whitespace** — Remove all non-significant whitespace from the document
- **Tag Autoclose** — Automatically insert `</tag>` when you type `>`
- **Insert Comment (`Ctrl+K`)** — Insert XML comments in both Text View and Grid View
- **Copy XML Path** — Copy the XPath of the element at the cursor (plain or with index predicates, e.g. `/root/item[2]`)
- **Context Menu & Navigation** — Select Current Element, Go to Matching Tag, Expand Self-Closing Tag, and in-place view switching between Text View, Grid View, and Schema Viewer (preserving unsaved edits and cursor position)

### Schema-Aware Features

- **Real-Time XSD Validation** — Validates on open, on save, and optionally as you type (500ms debounce); inline markers, gutter icons, Grid View cell badges, and Problems panel integration
- **Interactive Helper Panels** — All four sidebar panels (**XML Actions**, **Elements**, **Attributes**, **Info**) run as lightweight bundled Preact webviews with strict nonce CSP and live multi-pane sync across Text View, Grid View, and XSD views
- **Interactive Elements Panel** — Content model tree with compositor badges (sequence/choice/all), cardinality display, instance state styling, insert buttons + **double-click to insert**, 250 ms hover annotation tooltips when Docs are hidden, and focus algorithm (works in both Text View and Grid View)
- **Interactive Attributes Panel** — Editable form with enum dropdowns, fixed-value locks, required/optional indicators, add/remove buttons, and 250 ms hover documentation pop-ups when Docs are hidden
- **Interactive Info Panel** — Collapsible sections with type info, documentation, compositor context, instance state, and enumeration values
- **Schema-Aware Completions** — Context- and schema-aware element, attribute name, attribute value, and text content completions with rich documentation popups and "Insert Required" mode
- **Schema Management** — Auto-detection from `xsi:schemaLocation` / `xsi:noNamespaceSchemaLocation`, HTTP/HTTPS downloading with recursive `xs:include`/`xs:import` resolution, persistent local caching, and manual loading via file picker

## Interactive Grid View

The **Grid View** lets you view and edit any XML document visually as an expandable hierarchical tree and spreadsheet-like tables — inspired by Altova XMLSpy's Grid View. Switch seamlessly between Text View and Grid View via the editor titlebar toggle, the right-click context menu, or **Reopen Editor With…** — unsaved edits and your focused element/attribute selection are preserved in both directions with no save prompt.

- **Hierarchical & Hybrid Table Modes**: Repeated-sibling groups are auto-detected as tables with columns in XML document order (including inline green `<!--` comment columns). Toggle any container between Tree and Table mode (`F12` or `⊞`/`⊟`), flip rows↔columns (`⇆`), or drill down into nested complex cells in place.
- **Schema-Aware Editing & Autocomplete**: Double-click any cell (or start typing directly on a focused cell) to edit; cells backed by XSD enumerations or `xs:boolean` open a filterable floating picker. Double-click any element/attribute name or column header to rename with schema autocomplete suggestions.
- **Spreadsheet Selection, Clipboard & Drag-and-Drop**: Select individual cells, 2D cell blocks, full rows, or full columns (`Click`, `Shift+Click`, `Ctrl+Click`, `Ctrl+Shift+Arrow`, `Ctrl+A`). Copy full XML (`Ctrl+C`) or plain CSV values (`Ctrl+Shift+C`), paste from Excel/CSV/XML (`Ctrl+V` auto-creating rows/columns as needed), insert comments (`Ctrl+K`), insert/append/move rows & columns (`Ctrl+Enter`, `Ctrl+Shift+Enter`, `Ctrl+Alt+A`, `Ctrl+Alt+Enter`, `Alt+Arrows`), or drag-and-drop rows, columns, and cell blocks (`Ctrl+Drag` to copy).
- **Toolbar & Live Helper Panel Sync**: Built-in toolbar with Find (`Ctrl+F`), Insert/Delete, Copy/Paste, **Expand Fully**, **Collapse Unselected**, **Optimal Widths** (plus draggable column borders), and inline validation badges. Selecting any cell syncs the Elements, Attributes, and Info sidebar panels live — and inserting elements or editing attributes from the Helper Panels updates the XML atomically with full `Ctrl+Z` / `Ctrl+Y` undo/redo.

![Interactive Grid View](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/grid-view.png)

## XSD Multi-View Inspection & Sample XML Generation

Inspect any `.xsd` schema — or open the schema associated with your `.xml` document — across four synchronized views (**Text Editor** by default, **XSD Diagram View**, **XSD List View**, and **Read-Only XSD Grid View**), switchable in-place with preserved element focus via the editor titlebar icons, toolbar buttons, right-click context menu, or **Reopen Editor With…**. Configure your preferred default `.xsd` view via `xmlVisualEditor.xsd.defaultView`.

- **XSD Diagram View**: Renders a clean, navigable XMLSpy-style SVG diagram styled automatically to your active VS Code theme — preserving arbitrary-depth nested `sequence`/`choice`/`all` compositors, chamfered `<group ref>` pills, dashed complexType enclosures, attributes boxes, and inline documentation. Opening from an XML element in Text View or Grid View jumps straight to that element across multi-file `xs:include`/`xs:import` graphs.
- **XSD List View**: Full-height, searchable declaration table in exact file order (`include`, `import`, `element`, `complexType`, `simpleType`, `group`, `attributeGroup`, `attribute`, and comments) with kind filter chips, direct `↗` navigation into included `.xsd` files, and 1-click diagram jump.
- **Read-Only XSD Grid View**: Inspect raw `.xsd` structure in the Grid View tree/table with all mutations safely blocked and pure W3C XSD 1.0 construct metadata in the sidebar Helper Panels.
- **Generate Sample XML File**: Trigger **Sample XML** from any XSD toolbar, right-click context menu, titlebar icon, Explorer menu, or Command Palette to configure choice branch strategy (`First` / `All` / `Smallest`), repeat counts, optional elements & nesting depth, optional attributes, sample data generation, nillable & abstract `xsi:type` handling, schema path binding, and root element — opening the generated XML directly as a new `Untitled-*.xml` tab.

![Interactive XSD Schema Viewer](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/schema-viewer.png)

## Schema-Aware Editing

When an XSD schema is loaded — either auto-detected from the document or loaded manually — the extension unlocks a full suite of schema-aware features. The C++ engine parses the schema and provides real-time content model information, validation, and completions as you edit. All schema-dependent panels and completions update live as you move the cursor.

![Schema-aware editing](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/schema-aware-completions.gif)

## Interactive Helper Panels

Three interactive sidebar panels provide contextual information and editing capabilities based on the cursor position in either Text View or Grid View (and in read-only inspection mode for the Schema Viewer).

### Elements Panel

Displays a content model tree for the element at the cursor. Shows allowed child elements with compositor structure (sequence, choice, all), cardinality constraints, and instance state. Click the hover **Insert** button or **double-click** any insertable row to add elements at the correct position. Filter, expand/collapse, and toggle documentation/type columns from the toolbar; when Documentation is toggled off, hovering over any documented row for 250 ms reveals its annotation in a floating pop-up.

![Elements Panel](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/elements-panel.png)

### Attributes Panel

Displays an editable form for the attributes of the element at the cursor. Enum attributes show dropdown selectors, fixed attributes show a lock icon, and required attributes are clearly indicated. Add missing attributes or remove optional ones with a single click; when the Documentation column is toggled off, hovering over a documented attribute for 250 ms displays its annotation pop-up.

![Attributes Panel](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/attributes-panel.png)

### Info Panel

Displays detailed schema information for the element at the cursor. Includes collapsible sections for type information, documentation, compositor context, instance state, and enumeration values. Useful for understanding schema constraints without leaving the editor.

![Info Panel](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/info-panel.png)

## Schema-Aware Completions

Context- and schema-aware completions appear as you type inside XML elements and attributes. Element completions show the content model tree with compositor structure. Attribute name completions list allowed attributes with required/optional indicators. Attribute value completions offer enum values and documentation. The "Insert Required" mode recursively inserts all required children and attributes in one action.

![Schema-Aware Completions](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/completions.png)

## Validation

Real-time XSD validation reports errors and warnings on open, on save, and optionally as you type (with a configurable debounce delay). Results appear as inline squiggly underlines, gutter icons, Grid View cell outlines, and entries in the Problems panel with line/column positions and descriptive messages.

![Validation](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/validation.png)

## Formatting & Productivity

Format XML documents with Pretty-Print (configurable indentation), Linearize (compact single-line), or Strip Whitespace. Tag Autoclose inserts closing tags automatically. Copy the XPath of any element to the clipboard. Access all commands from the right-click context menu or the Command Palette.

![Formatting](https://raw.githubusercontent.com/IvoMil/xml-visual-editor/main/vscode-extension/resources/screenshots/formatting.png)

## Requirements

- Visual Studio Code **1.85.0** or higher
- No additional dependencies — the C++ engine binary is bundled with the extension

## Extension Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `xmlVisualEditor.enginePath` | `""` | Path to xve-engine binary. Leave empty to use bundled binary. |
| `xmlVisualEditor.validateOnSave` | `true` | Validate XML documents when saving. |
| `xmlVisualEditor.validateOnOpen` | `true` | Validate XML documents when opening. |
| `xmlVisualEditor.validateOnType` | `false` | Validate XML automatically as you type (debounced). |
| `xmlVisualEditor.validationDelay` | `500` | Delay in milliseconds before validation runs after typing stops. |
| `xmlVisualEditor.validation.showInlineDecorations` | `true` | Show inline error/warning decorations in the editor. |
| `xmlVisualEditor.validation.showGutterWarnings` | `true` | Show warning/error icons in the editor gutter. |
| `xmlVisualEditor.validation.maxProblems` | `100` | Maximum number of validation problems reported per document. |
| `xmlVisualEditor.autoCloseTag` | `true` | Automatically insert closing tag when typing `>`. |
| `xmlVisualEditor.indentation` | `"editor"` | Indentation style for Pretty-Print: `editor`, `2`, `4`, or `tab`. |
| `xmlVisualEditor.xsd.defaultView` | `"text"` | Default view when opening `.xsd` files: `text`, `diagram`, `list`, or `grid`. |
| `xmlVisualEditor.panels.autoReveal` | `true` | Automatically show the sidebar when an XML file is opened. |
| `xmlVisualEditor.panels.showElements` | `true` | Show the Elements helper panel in the sidebar. |
| `xmlVisualEditor.panels.showAttributes` | `true` | Show the Attributes helper panel in the sidebar. |
| `xmlVisualEditor.panels.showInfo` | `true` | Show the Info helper panel in the sidebar. |
| `xmlVisualEditor.panels.fontSize` | `0` | Font size for helper panels (0 = inherit from editor). |
| `xmlVisualEditor.panels.fontFamily` | `""` | Font family for helper panels (empty = inherit from editor). |
| `xmlVisualEditor.completion.fontSize` | `0` | Font size for the completion dropdown (0 = inherit from editor). |
| `xmlVisualEditor.completion.fontFamily` | `""` | Font family for the completion dropdown (empty = inherit from editor). |
| `xmlVisualEditor.validation.showFixSuggestions` | `false` | Show lightbulb fix suggestions for fixable validation issues (experimental). |

## Known Limitations

- **Platform support**: Windows x64 bundled VSIX supported out of the box; Linux x64 and macOS can be built from source via CMake/vcpkg.
- **Schema support**: W3C XML Schema 1.0 (XSD) only. RelaxNG and DTD are not supported.
- **Validation quick fixes**: Automated code-action quick fixes for validation errors are planned for a future release.

## License

[MIT License](https://github.com/IvoMil/xml-visual-editor/blob/main/LICENSE)

## Third-Party Notices

This extension uses [pugixml](https://pugixml.org/), [nlohmann/json](https://github.com/nlohmann/json), and [Preact](https://preactjs.com/), all under the MIT License. See [THIRD_PARTY_LICENSES.md](https://github.com/IvoMil/xml-visual-editor/blob/main/vscode-extension/THIRD_PARTY_LICENSES.md) for full license texts.
