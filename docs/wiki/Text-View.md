[Home](Home.md) › Text View

# Text View

Text View enhances VS Code's native XML editor with schema-aware completions, hover documentation, live validation, linked tag editing, structural navigation, and formatting tools.

## Editor Tab Header Toolbar & Tools Menu

When editing an `.xml` document in Text View, the tab header groups controls into three consistent sections separated by dividers:

![Text View tab header toolbar icons](../../vscode-extension/resources/screenshots/text-view-toolbar-light.png)

| Group | Controls (left to right) |
|---|---|
| **View Switchers** | **Toggle Grid Editor** · **XSD Diagram View (new tab)** |
| **Split & Compare** | **Open Synchronized Split View (Text + Grid)** · **Semantic Diff With Another XML File…** |
| **Validation, Editing & Settings** | **Validation Status** (`✓` green / `!` red — click to re-validate unsaved edits) · **Pretty-Print** · **Insert Required** toggle (lightning bolt) · **XML Visual Editor Tools** dropdown (mirrors the `…` More Actions overflow menu in identical order) · **XVE Settings** (gear icon) |

Click the sliders icon to open the **XML Visual Editor Tools** menu — it puts the **6 most common everyday actions** right on top, followed by **6 focused 1-level subgroups** (`Format & Edit`, `Validation & Standards`, `XPath & Copy Path`, `Compare & Views`, `Convert (JSON / YAML)`, `Batch Operations`) and **Settings / Diagnostics** at the bottom — or use VS Code's `Text Editor ▾` dropdown to switch editor views:

![XML Visual Editor Tools dropdown menu](../../vscode-extension/resources/screenshots/text-view-tools-menu-light.png)

![Text Editor view switcher dropdown](../../vscode-extension/resources/screenshots/view-switcher-dropdown-light.png)

## Schema-Aware Completions

Typing `<`, attribute spaces, or element values opens schema-driven IntelliSense with an inline documentation panel:

![Schema-aware completion dropdown with nested compositors and documentation](../../vscode-extension/resources/screenshots/text-view-completions-light.png)

- **Visual Hierarchy**: Required elements (`● name`, `1..1 req`), optional elements (`○ name`), already-present elements (muted `✓ name`, still insertable for in-place edits), and compositor headers (`◇ choice`, `▷ sequence`) are rendered with nested tree connectors (`│`, `├`, `└`).
- **Insert Required Mode**: Toggle the lightning-bolt icon in the tab header to automatically expand newly inserted elements with all mandatory child elements and attributes.
- **Attribute & Value Completions**: Lists allowed attributes (marking required ones first), XSD enumerations, and `xs:boolean` values with inline documentation.
- **Double-Click Auto-Suggest**: Double-click an existing element tag name, attribute name, enumerated/boolean attribute value, or enumerated/boolean leaf text value to automatically open schema suggestions with the current value preselected (renaming an element tag updates its matching closing/opening tag automatically; free-text non-enum values stay ready to type with no popup). Toggle via `xmlVisualEditor.editor.suggestOnDoubleClick`.

| Element Tag | Attribute Name | Enum / Boolean Value |
| :---: | :---: | :---: |
| ![Double-click element tag auto-suggest](../../vscode-extension/resources/screenshots/text-view-double-click-element-light.png) | ![Double-click attribute name auto-suggest](../../vscode-extension/resources/screenshots/text-view-double-click-attr-light.png) | ![Double-click boolean/enum value auto-suggest](../../vscode-extension/resources/screenshots/text-view-double-click-value-light.png) |
- **Inspecting Documentation in the Dropdown**: VS Code's IntelliSense popup updates its right-hand documentation panel when navigating with `↑` / `↓` (press `Ctrl+Space` once to keep it expanded automatically). To browse schema docs using mouse hover without inserting, hover items in the **Elements** or **Attributes** sidebar panels.
- **Font Customization**: Adjust via `xmlVisualEditor.completion.fontSize` and `xmlVisualEditor.completion.fontFamily`.

## Schema Hover Documentation

Hover over any XML element or attribute to inspect its XSD type, cardinality, documentation, and allowed values — with direct links to **Open in XSD Diagram** or jump to the exact declaration line in the `.xsd` file:

![Schema hover documentation popup](../../vscode-extension/resources/screenshots/text-view-hover-docs-light.png)

## Breadcrumbs, Outline & Linked Tag Rename

XVE provides native XML document symbols for VS Code's Outline view, top-of-editor **Breadcrumbs** (with attribute and leaf-value previews), `Ctrl+Shift+O` fuzzy jump, multiline folding, and simultaneous **Linked Tag Rename** when editing opening or closing tags:

![Breadcrumbs, Document Outline dropdown, and linked tag highlight](../../vscode-extension/resources/screenshots/text-view-breadcrumbs-outline-light.png)

| Feature | Setting (Default) |
|---|---|
| **Schema Hover Docs** | `xmlVisualEditor.editor.enableHoverDocs` (`true`) |
| **Linked Tag Rename** | `xmlVisualEditor.editor.enableLinkedTagRename` (`true`) |
| **Go to Schema Definition (`F12` / `Ctrl+Click`)** | `xmlVisualEditor.editor.enableGoToDefinition` (`true`) |
| **Outline, Breadcrumbs & Folding** | `xmlVisualEditor.editor.enableOutlineAndBreadcrumbs` (`true`) |
| **Double-Click Auto-Suggest** | `xmlVisualEditor.editor.suggestOnDoubleClick` (`true`) |
| **Tag Autoclose** | `xmlVisualEditor.autoCloseTag` (`true`) |

## Context Menu, Formatting & Navigation

Right-click inside an XML document → **XML Visual Editor** for the most common actions on top (**Validate Document**, **Pretty-Print**, **Copy XML Path**, **Copy XML Path with Predicates**, **Toggle Grid Editor** / **Open in XSD Diagram View**), grouped neatly with 4 one-level subgroups (**Format & Edit**, **Validation & Standards**, **Views & Compare**, **Convert (JSON / YAML)**):

![Right-click XML Visual Editor context menu](../../vscode-extension/resources/screenshots/text-view-context-menu-light.png)

- **XVE: Pretty-Print** — Reformat XML using `xmlVisualEditor.indentation` (`editor`, `2`, `4`, or `tab`).
- **XVE: Linearize** / **Strip Whitespace** — Compact to a single line or strip non-significant whitespace.
- **XVE: Insert Comment (`Ctrl+K`)** — Insert `<!-- -->` before the current element.
- **XVE: Copy XML Path** / **Copy XML Path with Predicates** — Copy `/root/item` or `/root/item[2]`.
- **XVE: Select Current Element** · **Go to Matching Tag** · **Expand Self-Closing Tag**.

![XML Visual Editor Tools → Format & Edit submenu](../../vscode-extension/resources/screenshots/tools-format-edit-menu-light.png)

---
Previous: **[← Getting Started](Getting-Started.md)** · Next: **[Grid Editor →](Grid-Editor.md)**
