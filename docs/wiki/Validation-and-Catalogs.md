[Home](Home.md) › Validation & OASIS Catalogs

# Validation & OASIS Catalogs

XVE validates XML documents for strict XML 1.0 well-formedness, W3C XSD 1.0 & targeted XSD 1.1 compliance, ISO Schematron (`.sch`) business rules, and XInclude 1.0 expansion using the bundled C++ engine and `fontoxpath`.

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

![Text View well-formedness error and lightbulb Quick Fix removing a duplicate attribute](../../vscode-extension/resources/screenshots/validation-wellformed-quickfix-light.png)

![Grid Editor validation banner and inline error badge](../../vscode-extension/resources/screenshots/grid-validation-banner-light.png)

![Grid Editor Smart Fix popover](../../vscode-extension/resources/screenshots/grid-smart-fix-popover-light.png)

## ISO Schematron (`.sch`), Targeted XSD 1.1 & XInclude 1.0

![XML Visual Editor Tools → Validation & Standards submenu](../../vscode-extension/resources/screenshots/tools-validation-standards-menu-light.png)

### ISO Schematron Business Rules (`.sch`)

Validate naming conventions, cross-element invariants, and domain-specific rules (such as Delft-FEWS configuration checks) using standard **ISO Schematron** with full **XPath 2.0 / 3.1** expressions (`matches()`, `number()`, `<sch:let>`, `<sch:phase>`, `<sch:include>` with cycle guard, abstract rules, `<sch:name/>`, and `<sch:value-of/>`):

- **Automatic via `<?xml-model?>`**:
  ```xml
  <?xml-model href="fews_rules.sch" schematypens="http://purl.oclc.org/dsdl/schematron"?>
  ```
- **Automatic via Workspace Setting (`xmlVisualEditor.schematron.mappings`)**:
  ```json
  {
    "xmlVisualEditor.schematron.mappings": {
      "**/RegionConfigFiles/*.xml": "${workspaceFolder}/rules/fews_rules.sch"
    }
  }
  ```
- **On Demand**: Run **`XVE: Validate Against Schematron (.sch)...`** from **XML Visual Editor Tools → Validation & Standards** or Explorer right-click → **XML Visual Editor → Standards & Convert**.
- **Severity Mapping**: `role="fatal"|"error"` → Error, `role="warn"|"warning"` → Warning, `role="info"|"advice"` → Information. Diagnostics appear directly in **Problems**, **Text View**, **Grid Editor** (top banner + inline badges), and **Batch Validation** CSV reports:

![Grid Editor displaying ISO Schematron errors and advisory warnings from fews_rules.sch](../../vscode-extension/resources/screenshots/schematron-grid-diagnostics-light.png)

### Targeted XSD 1.1 Support

XVE detects `vc:minVersion="1.1"` (or XSD 1.1 constructs) automatically with zero extra native dependencies:

- **`<xs:assert>` & `<xs:assertion>`**: Evaluated via XPath 3.1 (`$value` supported on simple types), reporting violations in **Problems** and **Grid Editor**.
- **`<xs:openContent>` & `<xs:defaultOpenContent>`**: Supports `interleave`, `suffix` (flags unknown elements before the last declared child), and `none`.
- **Unbounded `<xs:all>`**: Allows `maxOccurs > 1` / `"unbounded"` on unordered `<xs:all>` children.
- **`<xs:override>`**: Loads and overrides global declarations recursively with cycle protection.
- **`<xs:alternative>`**: Extracts conditional type assignments cleanly.

### XInclude 1.0 (`xi:include`)

- **Auto-Expansion During Validation** (`xmlVisualEditor.validation.resolveXInclude`, default `true`): Resolves local `<xi:include href="..." parse="xml|text" xpointer="..."/>` directives recursively (depth cap `16`, cycle detection, `<xi:fallback>` substitution, remote `http://` / `https://` blocked for safety) before running XSD and Schematron validation.
- **Read-Only Preview**: Run **`XVE: Preview Resolved XInclude Document`** (from **Tools → Validation & Standards**, Explorer **XML Visual Editor → Standards & Convert**, or Command Palette) to inspect the fully expanded XML side-by-side. The preview banner is inserted **after** any `<?xml ...?>` declaration so the preview tab stays valid XML 1.0 with zero red squiggles.

![Side-by-side XInclude source and valid resolved XML preview with fallback expansion](../../vscode-extension/resources/screenshots/xinclude-resolved-preview-light.png)

## Batch Validation & Formatting

To validate or format an entire folder, workspace, or multi-selected `.xml` files at once (with cached XSD reuse, malformed-XML skip protection, and CSV summary reports), see **[Batch & Workspace Operations](Batch-Operations.md)**.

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
