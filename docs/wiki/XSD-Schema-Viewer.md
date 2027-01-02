[Home](Home.md) › XSD Schema Viewer

# XSD Schema Viewer

Inspect any `.xsd` file — or jump directly to the schema referenced by an open `.xml` document — across four synchronized views (**Text**, **Diagram**, **List**, and **Read-Only Grid**), preserving your selected component when switching views.

> Opening an `.xml` file's schema opens the `.xsd` in its own dedicated tab (`*.xsd`) focused on your active XML element. Switch views anytime via the `Text Editor ▾` dropdown or configure the default view for `.xsd` files via `xmlVisualEditor.xsd.defaultView` (default: `text`).

![Editor view switcher dropdown for *.xsd files](../../vscode-extension/resources/screenshots/view-switcher-xsd-dropdown-light.png)

## XSD Diagram View

Interactive XMLSpy-style SVG diagram supporting multi-file `xs:include`, `xs:import`, and XSD 1.1 `xs:override` schemas, arbitrary-depth nested `sequence`/`choice`/`all` compositors, chamfered `<group ref>` pills, dashed complexType enclosures, attribute drawers, and inline documentation.

### XMLSpy Classic Theme (with Inline Docs & Attributes)

![XSD Diagram View in XMLSpy Classic theme with inline Docs and Attributes](../../vscode-extension/resources/screenshots/schema-diagram-docs-attrs-classic.png)

### Compact Structure View (XMLSpy Classic & Theme: VS Code Light)

![XSD Diagram View compact structure in XMLSpy Classic theme](../../vscode-extension/resources/screenshots/schema-diagram-classic.png)

![XSD Diagram View in Theme: VS Code Light](../../vscode-extension/resources/screenshots/schema-diagram-vscode-light.png)

- **Navigation**: Click any element, compositor, or attributes drawer; use **Arrow Keys** to traverse the diagram (including collapsed nodes and attributes), and `+` / `-` to expand or collapse at the cursor (the toggled node stays anchored in view).
- **Toolbar**: Switch consistently between **`List`**, **`Diagram`**, **`Grid`**, and **`Text`** (matching the Read-Only XSD Grid View and `.xsd` tab icons); choose any global `Component` (elements, complexTypes, groups); search elements/types/docs; toggle `Docs` and `Attrs`; zoom (`-`, `+`, `Fit`, `100%`); run `Sample XML`, `SVG`, or `HTML Docs`; select the Diagram Color Theme (`Theme: VS Code`, `XMLSpy Classic`, `Light (Visual Studio)`, `Dark (Visual Studio)`, `High Contrast`); navigate via the live path breadcrumb. Right-click any optional toolbar button or toggle to hide/disable it and jump to its setting.
- **Right-Click Context Menu**: Copy XPath, jump to XSD source line in Text View, switch to List/Grid/Text View, Generate Sample XML, or Export HTML Docs.

## XSD List View

Full-height declaration table in exact XSD file order (`include`, `import`, `element`, `complexType`, `simpleType`, `group`, `attributeGroup`, `attribute`) with kind filter chips, instant search, direct `↗` opening of included `.xsd` files, and 1-click diagram jump.

![XSD List View in Visual Studio Light theme](../../vscode-extension/resources/screenshots/schema-list-light.png)

## Read-Only XSD Grid View

Displays the raw `.xsd` file in structured Grid layout with all mutations safely disabled and W3C XSD 1.0 construct reference details in the Helper Panels.

![Read-Only XSD Grid View in Visual Studio Light theme](../../vscode-extension/resources/screenshots/xsd-grid-readonly-light.png)

## Standalone Offline HTML Documentation Export

Click **HTML Docs** in the Schema Viewer toolbar (or right-click any `.xsd` → **XML Visual Editor → Export XSD Documentation (HTML)…**) to open the export options dialog:

![Export XSD HTML Documentation pop-up dialog](../../vscode-extension/resources/screenshots/html-docs-dialog-light.png)

- **Documentation Scope**: Export either the **Selected element subtree** (including Parent Schema XPath and source `file.xsd:line`) or the **Complete schema**.
- **Structure Diagrams**: Toggle embedded inline SVG structure diagrams and nested child element diagrams.
- **Layout Density**: Choose **`Comfortable`** (generous vertical spacing) or **`Compact`** (tighter line height, compact inline SVG diagrams with reduced block spacing, and minimal borders for dense reference sheets). The exported HTML page also includes a live **Compact / Comfortable Spacing** toggle button in its toolbar so readers can switch anytime offline. Default configurable via `xmlVisualEditor.schemaViewer.htmlDocsDensity`.
- **HTML & Diagram Color Theme**: Choose any color theme with live visual swatches (pre-selected to your active Diagram View theme). Styles both the HTML page and all embedded SVGs.
- **Suggested Filename Preview**: Reflects your selections with an `-xve.html` suffix (e.g., `schema-element-docs-diagrams-xve.html`). The save dialog remembers your last chosen export directory across sessions (and never defaults to the extension's internal `schema-cache` folder).

![Exported standalone offline HTML documentation in XMLSpy Classic theme](../../vscode-extension/resources/screenshots/html-docs-output-classic.png)

![Side-by-side comparison of Comfortable versus Compact HTML schema documentation showing tighter SVG diagrams and minimal borders](../../vscode-extension/resources/screenshots/html-docs-comfortable-vs-compact-light.png)

The generated single-file `.html` works 100% offline with zero external dependencies, featuring a sticky left sidebar (**Document Outline** + **Components Overview**), filter box, **Expand All / Collapse All / Expand to Level 2** controls, direct element cross-reference links with highlight-on-jump, and crisp inline SVG diagrams.

### Batch Export XSD HTML Documentation & Portal `index.html`

Need to export documentation for multiple `.xsd` or `.xml` files at once with a searchable `index.html` portal? See **[Batch & Workspace Operations → Batch Export XSD HTML Documentation](Batch-Operations.md#batch-export-xsd-html-documentation--portal-indexhtml)**.

Press `?` (or click `?` in the toolbar) at any time in the Schema Viewer to open the Keyboard Shortcuts overlay.

---
Previous: **[← Helper Panels](Helper-Panels.md)** · Next: **[XML Compare & Merge →](XML-Compare-and-Merge.md)**
