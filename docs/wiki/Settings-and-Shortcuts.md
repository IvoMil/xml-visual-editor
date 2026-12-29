[Home](Home.md) › Settings, Commands & Shortcuts

# Settings, Commands & Shortcuts

## Extension Settings (`xmlVisualEditor.*`)

### General

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.enginePath` | `""` | Custom path to `xve-engine` binary. Empty uses the bundled binary. |
| `xmlVisualEditor.xsd.defaultView` | `"text"` | Default view when opening `.xsd` files: `text`, `diagram`, `list`, or `grid`. |
| `xmlVisualEditor.autoCloseTag` | `true` | Automatically insert closing tag when typing `>`. |
| `xmlVisualEditor.indentation` | `"editor"` | Indentation style for Pretty-Print: `editor`, `2`, `4`, or `tab`. |
| `xmlVisualEditor.panels.autoReveal` | `true` | Automatically open the XVE sidebar when an XML file opens. |
| `xmlVisualEditor.panels.showElements` / `showAttributes` / `showInfo` | `true` | Show each sidebar panel on activation. |
| `xmlVisualEditor.completion.fontSize` / `fontFamily` | `0` / `""` | Completion dropdown font size (`0` = inherit) and family. |

### Helper Panels

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.panels.fontSize` | `0` | Font size in px for Elements, Attributes, and Info panels (`0` = inherit editor). |
| `xmlVisualEditor.panels.fontFamily` | `""` | Font family for helper panels (empty = inherit editor). |

### Validation, Catalogs & Compare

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
| `xmlVisualEditor.xmlCatalogs` | `[]` | Array of OASIS XML Catalog (`catalog.xml`) paths for offline XSD resolution. |
| `xmlVisualEditor.schemaMappings` | `{}` | Map of schema URI / prefix / namespace / glob to local `.xsd` file or folder. |
| `xmlVisualEditor.diff.ignoreComments` | `false` | Ignore XML comments in canonical XML diff. |
| `xmlVisualEditor.compare.defaultView` | `"grid"` | Default XML Compare results view (`grid` or `text`). |
| `xmlVisualEditor.compare.showSettingsBeforeCompare` | `true` | Show Compare Settings before launching a comparison session. |

### Text Editor, XPath, Split View & Schema Viewer

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.editor.enableHoverDocs` | `true` | Schema hover documentation popups in Text View. |
| `xmlVisualEditor.editor.enableLinkedTagRename` | `true` | Simultaneous opening/closing tag rename. |
| `xmlVisualEditor.editor.enableGoToDefinition` | `true` | `F12` / `Ctrl+Click` Go to XSD Schema Definition. |
| `xmlVisualEditor.editor.enableOutlineAndBreadcrumbs` | `true` | Outline symbols, top Breadcrumbs, `Ctrl+Shift+O`, and folding. |
| `xmlVisualEditor.xpath.enabled` | `true` | Enable **XVE XPath** bottom panel and live highlighting. |
| `xmlVisualEditor.splitView.syncSelection` | `true` | Live bidirectional cursor/selection sync in Split View. |
| `xmlVisualEditor.schemaViewer.diagramTheme` | `"auto"` | Diagram & HTML doc color theme: `auto`, `delftFewsClassic`, `visualStudioLight`, `visualStudioDark`, `highContrast`. |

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
| `+` / `-` | Grid Editor & XSD Diagram | Expand / collapse focused node |

## Command Palette (`XVE: ...`)

| Category | Commands |
|---|---|
| **Views** | `XVE: Toggle Grid Editor` · `XVE: Open Synchronized Split View (Text + Grid)` · `XVE: Text View` · `XVE: XSD Diagram View (new tab)` · `XVE: XSD Diagram View` · `XVE: XSD List View` · `XVE: XSD Grid View` |
| **Validation & Schemas** | `XVE: Validate Document` · `XVE: Check Well-Formedness` · `XVE: Validate Against Schema` · `XVE: Validate All XML Files in Folder / Workspace` · `XVE: Load XSD Schema` |
| **Generation & Docs** | `XVE: Generate Sample XML File...` · `XVE: New XML File from XSD Schema...` · `XVE: Export XSD Documentation (HTML)...` |
| **Query & Compare** | `XVE: Evaluate XPath...` · `XVE: Semantic Diff Against Git HEAD` · `XVE: Semantic Diff With Another XML File...` |
| **Editing & Formatting** | `XVE: Pretty-Print` · `XVE: Linearize` · `XVE: Strip Whitespace` · `XVE: Insert Comment` · `XVE: Copy XML Path` · `XVE: Copy XML Path with Predicates` · `XVE: Select Current Element` · `XVE: Go to Matching Tag` · `XVE: Expand Self-Closing Tag` · `XVE: Open Settings` |

---
Previous: **[← XML Compare & Merge](XML-Compare-and-Merge.md)** · Next: **[CLI Validator →](CLI-Validator.md)**
