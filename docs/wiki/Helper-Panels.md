[Home](Home.md) › Helper Panels

# Helper Panels

The **XML Visual Editor** Activity Bar sidebar hosts three synchronized panels — **Elements**, **Attributes**, and **Info** — that update live as you move the cursor in Text View, Grid Editor, or any XSD Schema Viewer mode.

## Elements Panel

Displays the XSD content model for the currently selected element, including nested `sequence`, `choice`, and `all` compositors connected by solid (required) and dotted (optional) structural lines, with a compact `✓ Valid | schema.xsd` status strip pinned at the top.

### Compact Mode (Documentation & Type Columns Toggled Off)

Use the panel header toggles (**Filter**, **Documentation**, **Type**) to switch between a compact schema tree and full inline columns:

![Elements Panel compact view with header toggles](../../vscode-extension/resources/screenshots/elements-panel-compact-light.png)

### Insert & 250 ms Delayed Hover Documentation

- **Insert Elements**: Click the hover **Insert** button or **double-click** any insertable element row to insert it at the schema-valid position (works in both Text View and Grid Editor).
- **Delayed Hover Documentation**: When the Documentation column is hidden, hovering over a documented element for `250 ms` displays its full annotation in a floating pop-up:

![Elements Panel Insert button and 250 ms hover documentation pop-up](../../vscode-extension/resources/screenshots/elements-panel-hover-doc-light.png)

### Full Columns Mode (Documentation & Type Visible)

![Elements Panel with Documentation and Type columns visible](../../vscode-extension/resources/screenshots/elements-panel-light.png)

## Attributes Panel

Displays an editable form for all schema-defined and present attributes on the selected element, synced live with the active XML element or attribute in Text View and Grid Editor:

![Attributes Panel synced live with Text View](../../vscode-extension/resources/screenshots/attributes-panel-sync-light.png)

- Required attributes display solid green indicators; optional attributes display open circle indicators.
- Enumerated and boolean attributes render inline dropdown pickers; `fixed` attributes display a lock icon.
- When the Documentation column is hidden, hovering over a documented attribute for `250 ms` reveals its full annotation pop-up:

![Attributes Panel with enum dropdown and 250 ms hover annotation pop-up](../../vscode-extension/resources/screenshots/attributes-panel-hover-doc-light.png)

## Info Panel

Shows read-only schema reference details for the focused element: **Documentation**, **General** (type name, XPath, occurrence), **Compositor Context** (parent compositor and allowed preceding/following siblings), **Instance State** (count, satisfied, insertable), and **Allowed Values** for enumerations:

![Info Panel synced with Text View showing General, Compositor Context, and Instance State](../../vscode-extension/resources/screenshots/info-panel-sync-light.png)

![Info Panel showing Allowed Values for an enumerated element](../../vscode-extension/resources/screenshots/info-panel-light.png)

## Behavior in XSD Views

- **XSD Diagram View & XSD List View**: Panels switch to read-only inspection mode and display the schema component's own children, attributes, facets, and documentation.
- **XSD Text View & XSD Grid View**: Panels display pure W3C XSD 1.0 element/attribute metadata (for example, allowed attributes of `<xs:element>` or `<xs:complexType>`).

## Settings

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.panels.autoReveal` | `true` | Automatically open the XVE sidebar when an XML file opens. |
| `xmlVisualEditor.panels.showElements` / `showAttributes` / `showInfo` | `true` | Control visibility of each sidebar panel on activation. |
| `xmlVisualEditor.panels.fontSize` / `fontFamily` | `0` / `""` | Custom font size (`0` = inherit editor) and font family for all helper panels. |

---
Previous: **[← Grid Pro: Auto-Fill, XPath & Replace](Grid-Pro-Editing.md)** · Next: **[XSD Schema Viewer →](XSD-Schema-Viewer.md)**
