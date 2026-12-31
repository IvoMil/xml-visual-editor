[Home](Home.md) › Validation & OASIS Catalogs

# Validation & OASIS Catalogs

XVE validates XML documents for both well-formedness and W3C XSD 1.0 compliance using the bundled C++ engine.

## Real-Time & On-Demand Validation

- **Triggers**: Validates automatically on open (`xmlVisualEditor.validateOnOpen`) and on save (`xmlVisualEditor.validateOnSave`), with optional debounced validation while typing (`xmlVisualEditor.validateOnType` + `xmlVisualEditor.validationDelay`).
- **Live Re-Validation (Before Save)**: Clicking the validation icon in the editor tab header, the Elements status strip, or the Status Bar immediately re-validates the unsaved editor buffer — clearing fixed diagnostics immediately without needing to save first.
- **Visual Indicators**: Inline editor squiggles, gutter icons, Grid Editor cell badges, Status Bar pill (`✓ Valid` / `! N issues`), and VS Code **Problems** panel entries with exact line/column links.

## Validation Quick Fixes (Smart Fix) & Fix All Safe Issues

When `xmlVisualEditor.validation.showFixSuggestions` is enabled (default `true`), press `Ctrl+.` or click the lightbulb in **Text View** or **Grid Editor** to apply automatic repairs:

- **Strict XML 1.0 Well-Formedness**: Remove duplicate attributes, fix invalid `--` / trailing `-` inside comments, and escape bare `&` characters (engine also flags illegal control characters, misplaced `<?xml?>`, multiple root elements, and undeclared prefixes)
- **XSD Sequence Auto-Reorder**: Reorder out-of-sequence child elements (`XVE: Reorder Children to Match XSD Sequence`, including sequences containing nested `<xs:choice>` groups) while preserving adjacent comments and whitespace
- Insert missing required child elements (expanding self-closing tags cleanly) or a missing choice branch option
- Add missing required attributes, rename misspelled elements/attributes using schema `Allowed` lists, replace invalid enum values, or remove unknown/extra nodes
- **Fix All Safe Issues**: Run **`XVE: Fix All Safe XML Issues`** (Command Palette, Tools menu, editor context menu, Grid Smart Fix menu, or `source.fixAll.xmlVisualEditor`) to apply all deterministic, non-destructive fixes in one sweep

![Grid Editor validation banner and inline error badge](../../vscode-extension/resources/screenshots/grid-validation-banner-light.png)

![Grid Editor Smart Fix popover](../../vscode-extension/resources/screenshots/grid-smart-fix-popover-light.png)

## Batch Validation & Batch Formatting

Process an entire folder, workspace, or multi-selected files at once:

- **Batch Validation**: Right-click any folder in Explorer → **XVE: Validate All XML Files in Folder / Workspace** (or run from Command Palette / **XML Visual Editor Tools**). Reuses cached XSD schemas across files, skips empty XML files cleanly, populates VS Code's **Problems** panel for every file, and offers one-click **CSV summary report** export.
- **Batch Format XML**: Right-click any folder or multi-selected `.xml` files in Explorer → **XVE: Batch Format XML Files...** and pick **Pretty-Print**, **Linearize (Single Line)**, or **Strip Whitespace**. Malformed XML files are safely skipped and reported in the `XVE Batch Format` output channel.

## OASIS XML Catalogs & Offline Schema Mappings

For air-gapped networks or local schema overrides, configure offline resolution before any network download occurs:

### OASIS XML Catalogs (`xmlVisualEditor.xmlCatalogs`)

Point to one or more OASIS XML Catalog v1.1 `catalog.xml` files (supports `<uri>`, `<rewriteURI>`, `<system>`, `<rewriteSystem>`, `xml:base`, recursive `<nextCatalog>`, and `${workspaceFolder}`):

```json
{
  "xmlVisualEditor.xmlCatalogs": [
    "${workspaceFolder}/schemas/catalog.xml"
  ]
}
```

### Offline Schema Mappings (`xmlVisualEditor.schemaMappings`)

Map exact schema URIs, URI prefixes, target namespaces, or filename globs directly to a local `.xsd` file or directory:

```json
{
  "xmlVisualEditor.schemaMappings": {
    "http://fews.wldelft.nl/schemas/version1.0/": "${workspaceFolder}/schemas/",
    "**/Grids*.xml": "${workspaceFolder}/schemas/grids.xsd"
  }
}
```

---
Previous: **[← Sample XML Generator](Sample-XML-Generator.md)** · Next: **[XPath Evaluator →](XPath-Evaluator.md)**
