[Home](Home.md) › Feature Comparison

# Feature Comparison

**XML Visual Editor (XVE)** brings the everyday visual XML editing, Grid/Table, XSD schema inspection, XPath 1.0, and XML-aware Compare workflows of desktop XML IDEs natively into Visual Studio Code.

The table below compares XML Visual Editor against the most widely used VS Code XML extensions and commercial desktop XML IDEs.

## Capability Matrix

| Capability | XML Visual Editor | Red Hat XML *(VS Code)* | XML Tools *(VS Code)* | Altova XMLSpy *(Desktop)* | Oxygen XML *(Desktop)* |
|---|:---:|:---:|:---:|:---:|:---:|
| **Environment & License** | VS Code · Free (MIT) | VS Code · Free (EPL) | VS Code · Free (MIT) | Windows · Commercial | Desktop · Commercial |
| **Interactive Grid Editor** *(tables, pin/freeze, auto-fill, XPath cols, regex/lookup replace, swatches)* | ✓ | — | — | ✓ | ✓ |
| **Synchronized Split View** *(Text + Grid)* | ✓ | — | — | ✓ | ✓ |
| **Schema-Aware Text View** *(completions, hover, F12, outline)* | ✓ | ✓ | Partial | ✓ | ✓ |
| **Live Entry Helper Panels** *(Elements, Attributes, Info)* | ✓ | — | Read-only tree | ✓ | ✓ |
| **XSD Schema Viewer** *(Diagram, List, Grid + HTML Docs)* | ✓ | — | — | ✓ | ✓ |
| **Generate Sample XML from XSD** | ✓ | — | — | ✓ | ✓ |
| **Real-Time Validation, Smart Fix & Batch Validate** | ✓ | Text + single-file | Syntax only | ✓ | ✓ |
| **OASIS XML Catalogs & Offline Mappings** | ✓ | ✓ | — | ✓ | ✓ |
| **Interactive XPath Evaluator** | XPath 1.0 & 2.0/3.1 *(+ Folder & Saved Library)* | — | XPath 1.0 | XPath 1–3.1 | XPath 1–3.1 |
| **XML-Aware Compare & Merge** *(Grid, Text, char diffs, HTML/CSV reports & Folder Semantic Sync)* | ✓ | — | — | ✓ *(DiffDog)* | ✓ |
| **XSD 1.1 / Schematron / XInclude** | XSD 1.0/1.1 *(targeted)*, Schematron, XInclude | XSD 1.1 / DTD / RelaxNG | — | ✓ | ✓ |
| **Schema-Aware XML ↔ JSON / YAML** | ✓ | — | — | ✓ | ✓ |
| **Visual XSD Editing & XSLT/XQuery Debugging** | — *(read-only XSD)* | — | XQuery *(basic)* | ✓ | ✓ |

## Choosing the Right Tool

- **XML Visual Editor (XVE)** — Best fit when you want an all-in-one visual and schema-aware XML/XSD workflow inside VS Code (Grid/Table editing, Split View, Entry Helper panels, XSD Diagrams & offline HTML docs, Sample XML generation, XPath 1.0 & 2.0/3.1 with Folder queries & Saved Library, ISO Schematron, targeted XSD 1.1, XInclude 1.0, Schema-Aware XML ↔ JSON/YAML, Batch Validation, and XML-aware Compare & Merge) with zero external runtime dependencies.
- **Red Hat XML (`redhat.vscode-xml`)** — Best fit if your projects rely heavily on **DTD**, **RelaxNG**, **XSD 1.1**, or `XInclude` in pure Text View.
- **XML Tools (`DotJoshJohnson.xml`)** — Lightweight utility extension for quick pretty-printing, minification, basic XQuery evaluation, and a read-only sidebar tree.
- **Altova XMLSpy / Oxygen XML Editor** — Commercial desktop suites best suited when you specifically need a **visual XSD schema designer**, **XSLT / XQuery step-through debugging**, **XPath 2.0–3.1**, or **DITA / DocBook** publishing pipelines.

---
Previous: **[← CLI Validator](CLI-Validator.md)** · Back to **[Home](Home.md)**
