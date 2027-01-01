[Home](Home.md) › Batch & Workspace Operations

# Batch & Workspace Operations

Process entire folders, workspaces, or multi-selected files in one operation — with cancellable progress, cached XSD schema reuse, and safe handling of malformed XML.

## Quick Overview

| Operation | Command | Supported Selection | Output / Safety |
|---|---|---|---|
| **Batch Validate** | `XVE: Validate All XML Files in Folder / Workspace` | Folder or workspace | Populates **Problems** panel + optional **CSV summary report** |
| **Batch Format** | `XVE: Batch Format XML Files...` | Folder or multi-selected `.xml` | `Pretty-Print`, `Linearize`, or `Strip Whitespace`; skips malformed XML |
| **Batch XSD HTML Docs** | `XVE: Batch Export XSD Documentation (HTML)...` | Folder or multi-selected `.xsd` / `.xml` | Deduplicated offline `*-xve.html` docs + searchable `index.html` portal |
| **Batch Lookup Replace** | `XVE: Batch Lookup-Table Replace in Folder...` | Folder or workspace | Single-pass non-chaining value replacement across `.xml` files |

![XML Visual Editor Tools → Batch Operations submenu](../../vscode-extension/resources/screenshots/tools-batch-operations-menu-light.png)

---

## Batch Validation (Folder / Workspace)

Right-click any folder in Explorer → **XML Visual Editor → Validate All XML Files in Folder / Workspace** (or run from **XML Visual Editor Tools → Batch Operations** / Command Palette):

- Recursively discovers `.xml` files, automatically skipping empty files.
- Reuses parsed XSD schemas (including OASIS XML Catalogs and offline `schemaMappings`) across files for fast throughput.
- Populates VS Code's **Problems** panel with exact file, line, and column diagnostics and offers one-click **CSV summary report** export.

See **[Validation & OASIS Catalogs](Validation-and-Catalogs.md)** for single-file validation, Smart Fix, and offline catalog configuration.

## Batch Format XML Files

Right-click any folder or multi-selected `.xml` files in Explorer → **XML Visual Editor → Batch Operations → Batch Format XML Files...** (or run from **XML Visual Editor Tools → Batch Operations** / Command Palette):

1. Choose the formatting mode: **Pretty-Print** (respects `xmlVisualEditor.indentation`), **Linearize (Single Line)**, or **Strip Whitespace**.
2. Each file is checked for strict XML 1.0 well-formedness **before** formatting — malformed files are never corrupted; they are safely skipped and listed in the `XVE Batch Format` output channel.
3. Byte-identical files are skipped without modifying timestamps, and currently open tabs update cleanly via VS Code `WorkspaceEdit` so you can undo with `Ctrl+Z`.

## Batch Export XSD HTML Documentation & Portal `index.html`

Right-click a folder or multi-selected `.xsd` and/or `.xml` files in Explorer → **XML Visual Editor → Batch Operations → Batch Export XSD Documentation (HTML)...**:

- Automatically resolves schemas referenced by selected `.xml` files, deduplicates unique `.xsd` schemas, and clearly flags any `.xml` files without a resolvable schema.
- Opens a unified options dialog locked to **Complete schema**, with a target output directory browser, diagram toggles, color theme selector, and a toggle to generate a **searchable offline `index.html` portal** linking every exported schema.
- Generates self-contained `<schema>-docs-*-xve.html` files that work 100% offline with zero external dependencies.

![Batch Export XSD HTML Documentation options dialog with deduplicated schema chips, skipped-XML summary, target directory browser, and index.html portal toggle](../../vscode-extension/resources/screenshots/batch-html-docs-dialog-light.png)

See **[XSD Schema Viewer → Standalone Offline HTML Documentation Export](XSD-Schema-Viewer.md#standalone-offline-html-documentation-export)** for single-schema and selected-subtree exports.

## Batch Lookup-Table Replace in Folder

Run **`XVE: Batch Lookup-Table Replace in Folder...`** from Explorer (**XML Visual Editor → Batch Operations**), **XML Visual Editor Tools → Batch Operations**, or Command Palette to apply a 2-column TSV/CSV lookup mapping (`oldValue → newValue`) across all `.xml` files in a folder:

- Uses the same **single-pass, non-chaining** replacement engine as Grid Editor's Lookup-Table modal (`A → B` and `B → C` execute simultaneously without double-replacing).
- Supports optional tag / `@attribute` scoping, skips malformed XML files safely, and reports exact per-file replacement counts.

See **[Grid Pro → Regex, Tag-Scoped & Lookup-Table Replace](Grid-Pro-Editing.md#regex-tag-scoped--lookup-table-replace-ctrlh)** for single-file interactive lookup replacement.

---
Previous: **[← Folder Semantic Compare](Folder-Semantic-Compare.md)** · Next: **[XML ↔ JSON / YAML Conversion →](Conversions.md)**
