[Home](Home.md) › Settings, Commands & Shortcuts

# Settings, Commands & Shortcuts

## Extension Settings (`xmlVisualEditor.*`)

### General

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.enginePath` | `""` | Custom path to `xve-engine` binary. Empty uses the bundled binary. |
| `xmlVisualEditor.xsd.defaultView` | `"text"` | Default view when opening `.xsd` files: `text`, `diagram`, `list`, or `grid`. |
| `xmlVisualEditor.schemaViewer.diagramTheme` | `"auto"` | Diagram & HTML doc color theme: `auto`, `xmlspyClassic`, `visualStudioLight`, `visualStudioDark`, `highContrast` (legacy `delftFewsClassic` maps to `xmlspyClassic`). |
| `xmlVisualEditor.schemaViewer.showInlineDocs` / `showAttributes` | `true` / `true` | Show inline documentation text and attribute boxes in the XSD Diagram View. |
| `xmlVisualEditor.schemaViewer.htmlDocsDensity` | `"comfortable"` | Default spacing density for exported standalone XSD HTML docs (`comfortable` or `compact`). |
| `xmlVisualEditor.ui.hiddenToolbarButtons` | `[]` | Array of optional toolbar button IDs hidden via right-click (remove an ID to show it again). |

> **Tip — Quickly Turning Off / Hiding Toolbar Controls**: Right-click any optional button or toggle in the Grid Editor, XSD Schema Viewer, XPath Evaluator, or Helper Panels and choose **Turn off & hide** (or **Hide from toolbar**). A confirmation notification lets you jump directly to **Open Settings** or click **Undo** to restore it immediately — and toggling the backing feature setting back **ON** in Settings automatically restores its toolbar icon.

![Right-click toolbar context menu to hide or turn off a control](../../vscode-extension/resources/screenshots/toolbar-right-click-disable-light.png)
| `xmlVisualEditor.splitView.syncSelection` | `true` | Live bidirectional cursor/selection sync in Split View. |
| `xmlVisualEditor.xpath.enabled` | `true` | Enable **XVE XPath** bottom panel and live highlighting. |
| `xmlVisualEditor.xpath.engine` | `"auto"` | Default XPath engine: `auto` (C++ 1.0 with 3.1 fallback), `1.0`, or `3.1`. |
| `xmlVisualEditor.xpath.maxFolderFiles` | `2000` | Maximum XML files scanned during cross-file Folder XPath queries. |
| `xmlVisualEditor.xpath.queriesFile` | `".vscode/xve-queries.json"` | Workspace-relative path for the Saved XPath Query Library. |

### Formatting & Editing

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.indentation` | `"editor"` | Indentation style for Pretty-Print and Batch Format XML: `editor`, `2`, `4`, or `tab`. |
| `xmlVisualEditor.autoCloseTag` | `true` | Automatically insert closing tag when typing `>`. |
| `xmlVisualEditor.editor.enableHoverDocs` | `true` | Schema hover documentation popups in Text View. |
| `xmlVisualEditor.editor.enableLinkedTagRename` | `true` | Simultaneous opening/closing tag rename. |
| `xmlVisualEditor.editor.enableGoToDefinition` | `true` | `F12` / `Ctrl+Click` Go to XSD Schema Definition. |
| `xmlVisualEditor.editor.enableOutlineAndBreadcrumbs` | `true` | Outline symbols, top Breadcrumbs, `Ctrl+Shift+O`, and folding. |
| `xmlVisualEditor.editor.suggestOnDoubleClick` | `true` | Auto-open schema completions when double-clicking tag names, attribute names, or enumerated/boolean values in Text View. |
| `xmlVisualEditor.completion.fontSize` / `fontFamily` | `0` / `""` | Completion dropdown font size (`0` = inherit) and family. |
| `xmlVisualEditor.grid.stickyHeaders` | `true` | Pin Grid Editor table headers vertically while scrolling. |
| `xmlVisualEditor.grid.freezeFirstColumn` | `true` | Freeze row-index (`#`) and first ID column horizontally when scrolling wide tables. |
| `xmlVisualEditor.grid.rowDensity` | `"compact"` | Grid Editor vertical row density: `compact` or `comfortable`. |
| `xmlVisualEditor.grid.showDirtyMarkers` | `true` | Show left accent markers on cells modified since the last save. |
| `xmlVisualEditor.grid.showColorSwatches` / `showBase64Previews` | `true` / `true` | Show inline color pickers for `#HEX`/`rgb()` values and 250 ms hover previews for base64 images. |
| `xmlVisualEditor.conversion.attributePrefix` | `"@"` | Key prefix for XML attributes during XML ↔ JSON/YAML conversion. |
| `xmlVisualEditor.conversion.textKey` | `"#text"` | Key name for text content on elements with attributes or children during conversion. |
| `xmlVisualEditor.conversion.typedPrimitives` | `true` | Convert XSD booleans and numbers to native JSON/YAML types when a schema is loaded. |

### Validation

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.validateOnOpen` | `true` | Validate XML documents when opened. |
| `xmlVisualEditor.validateOnSave` | `true` | Validate XML documents when saved. |
| `xmlVisualEditor.validateOnType` | `false` | Validate XML automatically as you type (debounced). |
| `xmlVisualEditor.validationDelay` | `500` | Debounce delay in milliseconds (`100`–`5000`) for validate-on-type. |
| `xmlVisualEditor.validation.showInlineDecorations` | `true` | Show inline error/warning underlines. |
| `xmlVisualEditor.validation.showGutterWarnings` | `true` | Show error/warning icons in the editor gutter. |
| `xmlVisualEditor.validation.showFixSuggestions` | `true` | Show lightbulb Smart Fix quick-fix suggestions. |
| `xmlVisualEditor.validation.maxProblems` | `100` | Maximum diagnostics reported per document (`1`–`1000`). |
| `xmlVisualEditor.schematron.enabled` | `true` | Run ISO Schematron (`.sch`) rules automatically when referenced or mapped. |
| `xmlVisualEditor.schematron.mappings` | `{}` | Map filename globs to local `.sch` rule file(s) (`${workspaceFolder}` supported). |
| `xmlVisualEditor.schematron.defaultPhase` | `""` | Default ISO Schematron phase ID (empty uses schema `defaultPhase` or `#ALL`). |
| `xmlVisualEditor.validation.resolveXInclude` | `true` | Expand local W3C XInclude 1.0 (`<xi:include>`) directives before validating. |

### Schemas & OASIS Catalogs

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.xmlCatalogs` | `[]` | Array of OASIS XML Catalog (`catalog.xml`) paths for offline XSD resolution. |
| `xmlVisualEditor.schemaMappings` | `{}` | Map of schema URI / prefix / namespace / glob to local `.xsd` file or folder. |

### Compare & Diff

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.compare.defaultView` | `"grid"` | Default XML Compare results view (`grid` or `text`). |
| `xmlVisualEditor.compare.showSettingsBeforeCompare` | `true` | Show Compare Settings before launching a comparison session. |
| `xmlVisualEditor.diff.ignoreComments` | `false` | Ignore XML comments in canonical XML diff. |

### Helper Panels

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.panels.autoReveal` | `true` | Automatically open the XVE sidebar when an XML file opens. |
| `xmlVisualEditor.panels.showElements` / `showAttributes` / `showInfo` | `true` | Show each sidebar panel on activation. |
| `xmlVisualEditor.panels.fontSize` | `0` | Font size in px for Elements, Attributes, and Info panels (`0` = inherit editor). |
| `xmlVisualEditor.panels.fontFamily` | `""` | Font family for helper panels (empty = inherit editor). |

## Keyboard Shortcuts

| Shortcut (macOS) | Scope | Action |
|---|---|---|
| `Ctrl+K` (`Cmd+K`) | Text View & Grid Editor | Insert XML comment |
| `F12` | Text View / Grid Editor | Go to XSD Definition (Text) / Toggle Table Mode (Grid) |
| `Ctrl+Shift+C` (`Cmd+Shift+C`) | Grid Editor / XSD Grid | Copy Values (CSV) |
| `Ctrl+Enter` (`Cmd+Enter`) | Grid Editor | Insert sibling After |
| `Ctrl+Shift+Enter` (`Cmd+Shift+Enter`) | Grid Editor | Insert sibling Before |
| `Ctrl+Alt+A` (`Cmd+Alt+A`) | Grid Editor | Append sibling |
| `Ctrl+Alt+Enter` (`Cmd+Alt+Enter`) | Grid Editor | Add child element |
| `Alt+Up` / `Alt+Down` / `Alt+Left` / `Alt+Right` | Grid Editor | Move selected row(s) or column(s) |
| `Ctrl+F` / `Ctrl+H` | Grid Editor | Find / Find & Replace |
| `Ctrl+.` | Text View & Grid Editor | Open Smart Fix / Quick Fix menu |
| `?` | Grid Editor & XSD Schema Viewer | Toggle in-app Keyboard Shortcuts reference overlay |
| `Ctrl` + Drag `+` / Double-Click `+` | Grid Editor | Series auto-fill down (or fill remaining rows) |
| `Ctrl+D` / `Ctrl+M` / `Alt+Right` / `Alt+Left` / `Ctrl+W` | Folder Compare | Mark default / Unmark / Mark → / Mark ← / Reverse sync direction |
| `Ctrl+F3` / `F3` / `F4` / `F6` | Folder Compare | Compare / View (`Shift`=Right) / Edit in Grid (`Shift`=Right) / Rename (`Shift`=Right) |
| `+` / `-` | Grid Editor & XSD Diagram | Expand / collapse focused node |

## Command Palette (`XVE: ...`)

| Category | Commands |
|---|---|
| **Views & Status Bar** | `XVE: Toggle Grid Editor` · `XVE: Open Synchronized Split View (Text + Grid)` · `XVE: Text View` · `XVE: XSD Diagram View (new tab)` · `XVE: XSD Diagram View` · `XVE: XSD List View` · `XVE: XSD Grid View` · `XVE: Schema Quick Actions...` |
| **Validation, Smart Fix & Schemas** | `XVE: Validate Document` · `XVE: Check Well-Formedness` · `XVE: Validate Against Schema` · `XVE: Validate Against Schematron (.sch)...` · `XVE: Preview Resolved XInclude Document` · `XVE: Validate All XML Files in Folder / Workspace` · `XVE: Fix All Safe XML Issues` · `XVE: Reorder Children to Match XSD Sequence` · `XVE: Load XSD Schema` |
| **Generation & Docs** | `XVE: Generate Sample XML File...` · `XVE: New XML File from XSD Schema...` · `XVE: Export XSD Documentation (HTML)...` · `XVE: Batch Export XSD Documentation (HTML)...` |
| **Query, Conversion & Compare** | `XVE: Evaluate XPath...` · `XVE: Query XPath Across Folder...` · `XVE: Save Current XPath Query...` · `XVE: Convert XML to JSON...` · `XVE: Convert XML to YAML...` · `XVE: Convert JSON / YAML to XML...` · `XVE: Semantic Diff Against Git HEAD` · `XVE: Semantic Diff With Another XML File...` · `XVE: Compare Folders Semantically...` |
| **Editing, Formatting & Diagnostics** | `XVE: Pretty-Print` · `XVE: Linearize` · `XVE: Strip Whitespace` · `XVE: Batch Format XML Files...` · `XVE: Batch Lookup-Table Replace in Folder...` · `XVE: Insert Comment` · `XVE: Copy XML Path` · `XVE: Copy XML Path with Predicates` · `XVE: Select Current Element` · `XVE: Go to Matching Tag` · `XVE: Expand Self-Closing Tag` · `XVE: Open Settings` · `XVE: Copy Diagnostics Info` |

---
Previous: **[← XML ↔ JSON / YAML Conversion](Conversions.md)** · Next: **[CLI Validator →](CLI-Validator.md)**
