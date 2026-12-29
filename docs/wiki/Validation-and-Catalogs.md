[Home](Home.md) › Validation & OASIS Catalogs

# Validation & OASIS Catalogs

XVE validates XML documents for both well-formedness and W3C XSD 1.0 compliance using the bundled C++ engine.

## Real-Time & On-Demand Validation

- **Triggers**: Validates automatically on open (`xmlVisualEditor.validateOnOpen`) and on save (`xmlVisualEditor.validateOnSave`), with optional debounced validation while typing (`xmlVisualEditor.validateOnType` + `xmlVisualEditor.validationDelay`).
- **Live Re-Validation (Before Save)**: Clicking the validation icon in the editor tab header, the Elements status strip, or the Status Bar immediately re-validates the unsaved editor buffer — clearing fixed diagnostics immediately without needing to save first.
- **Visual Indicators**: Inline editor squiggles, gutter icons, Grid Editor cell badges, Status Bar pill (`✓ Valid` / `! N issues`), and VS Code **Problems** panel entries with exact line/column links.

## Validation Quick Fixes (Smart Fix)

When `xmlVisualEditor.validation.showFixSuggestions` is enabled (default `true`), press `Ctrl+.` or click the lightbulb on validation diagnostics to apply automatic repairs:

- Insert missing required child elements (expanding self-closing tags cleanly)
- Insert a missing choice branch option
- Add missing required attributes
- Rename misspelled element names (updating both opening and closing tags) or attribute names using schema `Allowed` lists
- Replace invalid enumeration values with the closest allowed value
- Remove unknown, disallowed, or extra elements/attributes

## Folder & Workspace Batch Validation

Validate an entire folder or workspace of XML files at once:

- Right-click any folder in Explorer → **XVE: Validate All XML Files in Folder / Workspace** (or run from Command Palette / **XML Visual Editor Tools**).
- Reuses cached XSD schemas across files, skips empty XML files cleanly, populates VS Code's **Problems** panel for every file, and offers one-click **CSV summary report** export.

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
