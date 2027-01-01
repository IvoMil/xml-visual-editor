[Home](Home.md) › Getting Started

# Getting Started

## Opening XML and XSD Files

- **`.xml` files** open in **Text View** by default. Switch to **XML Grid Editor**, **Synchronized Split View**, or open the linked schema in **XSD Diagram View (new tab)** from the editor tab header, the right-click context menu, or VS Code's `Text Editor ▾` switcher (where you can also set a default editor for `*.xml`).
- **`.xsd` files** open in **Text Editor** by default. Switch between **Text Editor**, **XSD Diagram View**, **XSD List View**, and **XSD Grid View** via the same `Text Editor ▾` switcher, or set `xmlVisualEditor.xsd.defaultView` (`text` | `diagram` | `list` | `grid`) in Settings.

| Opening `*.xml` files | Opening `*.xsd` files |
|---|---|
| ![Editor view switcher for *.xml files](../../vscode-extension/resources/screenshots/view-switcher-dropdown-light.png) | ![Editor view switcher for *.xsd files](../../vscode-extension/resources/screenshots/view-switcher-xsd-dropdown-light.png) |

> Unsaved edits and the active element/attribute selection are preserved automatically when switching between **Text View** and **Grid Editor** without prompting to save.

## Switching Views

| File Type | Available Views | How to Switch |
|---|---|---|
| `.xml` | **Text View**, **XML Grid Editor**, **Split View (Text + Grid)**, **XSD Diagram View (new tab)** | Tab header icons · Right-click → **XML Visual Editor** · `Text Editor ▾` dropdown · Command Palette (`XVE: ...`) |
| `.xsd` | **Text View**, **XSD Diagram View**, **XSD List View**, **XSD Grid View** (read-only) | Tab header icons · Schema toolbar (`Diagram` / `List` / `Grid`) · Right-click menu · `Text Editor ▾` dropdown |

## Automatic Schema Detection

When an `.xml` file opens, XVE resolves its XSD schema automatically in priority order:

1. **OASIS XML Catalogs** (`xmlVisualEditor.xmlCatalogs`)
2. **Offline Schema Mappings** (`xmlVisualEditor.schemaMappings`)
3. Local relative/absolute paths in `xsi:schemaLocation` or `xsi:noNamespaceSchemaLocation`
4. Cached or downloaded HTTP/HTTPS schemas (including recursive `xs:include` and `xs:import` files)
5. Manual override via **XVE: Load XSD Schema**

> ISO Schematron business rules (`<?xml-model?>` or `xmlVisualEditor.schematron.mappings`) and local XInclude 1.0 directives (`xmlVisualEditor.validation.resolveXInclude`) are also resolved automatically during validation.

## Status Bar & Activity Bar

- **Activity Bar → XML Visual Editor**: Opens the **Elements**, **Attributes**, and **Info** helper panels (auto-revealed when an XML file opens if `xmlVisualEditor.panels.autoReveal` is enabled).
- **Bottom Panel → XVE XPath**: Interactive XPath 1.0 & 2.0/3.1 evaluator for the active file, open tabs, or folders + Saved Query Library (toggleable via `xmlVisualEditor.xpath.enabled`).
- **Status Bar**: Displays live validation status (`✓ Valid` / `! N issues`) and the active schema filename. Click the validation pill to re-validate immediately or open **Problems**; click the schema pill to open the **`XVE: Schema Quick Actions...`** menu (Diagram, List, Grid, Text Source, Export HTML Docs, Generate Sample XML, or Load Different Schema).

---
Previous: **[← Home](Home.md)** · Next: **[Text View →](Text-View.md)**
