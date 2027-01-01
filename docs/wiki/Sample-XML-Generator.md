[Home](Home.md) › Sample XML Generator

# Sample XML Generator

Generate schema-conformant sample XML documents directly from any `.xsd` schema into a new `Untitled-*.xml` editor tab.

## Launching the Generator

- **From an open `.xsd` file**: Click **Sample XML** in the Schema Viewer toolbar, the editor tab header icon, or right-click → **XVE: Generate Sample XML File…**.
- **From Explorer / Workspace**: Right-click any `.xsd` file → **XML Visual Editor → Generate Sample XML File…**, or right-click any folder → **XML Visual Editor → Batch Operations → New XML File from XSD Schema…** to pick from recent schemas, workspace `.xsd` files, or browse disk.

![Generate Sample XML File dialog](../../vscode-extension/resources/screenshots/sample-xml-dialog-live-light.png)

## Dialog Options

| Option | Description |
|---|---|
| **Choice branch strategy** | Choose **First branch of choice**, **All branches of choice** (for inspection), or **Branch with the smallest number of elements**. |
| **Repeatable element count** | Number of instances (`1`–`20`) generated when `maxOccurs > 1` or `unbounded`. |
| **Generate non-mandatory elements** | Include optional elements (`minOccurs="0"`) up to a configurable maximum nesting depth (`1`–`30`). |
| **Generate non-mandatory attributes** | Include optional attributes alongside required ones. |
| **Fill elements / attributes with data** | Populate sample values matching XSD built-in types, patterns, and enumerations. |
| **Treat nillable content as non-mandatory** | Skip filling content on `nillable="true"` elements unless optional elements are enabled. |
| **Abstract type `xsi:type` substitution** | Automatically resolve a concrete subtype and emit `xsi:type="..."` for abstract complex types. |
| **Assign schema to generated document** | Emit `xsi:schemaLocation` or `xsi:noNamespaceSchemaLocation` with a **relative** or **absolute** path. |
| **Enumeration & sample value selection** | Pick values via **Use first**, **Cycle through**, or **Randomize**. |
| **Please select root** | Choose the global root element (double-clicking a root element generates immediately). |

## Generated Output

Press **OK** (or `Enter`) to open the generated document directly in a new `Untitled-*.xml` tab — already bound to the schema and ready for Text View, Grid Editor, or validation:

![Generated sample XML opened in a new Untitled-1.xml tab](../../vscode-extension/resources/screenshots/sample-xml-untitled-output-light.png)

---
Previous: **[← XSD Schema Viewer](XSD-Schema-Viewer.md)** · Next: **[Validation & OASIS Catalogs →](Validation-and-Catalogs.md)**
