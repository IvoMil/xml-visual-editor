[Home](Home.md) › Schema-Aware XML ↔ JSON / YAML Conversion

# XML ↔ JSON / YAML Conversion

Convert XML documents to clean **JSON** or **YAML** — and convert JSON or YAML back into formatted **XML** — while preserving arrays and data types whenever an XSD schema is attached.

## Commands

| Command | Input | Output |
|---|---|---|
| **`XVE: Convert XML to JSON...`** | Active `.xml` file (**Tools → Convert (JSON / YAML)** or Explorer **XML Visual Editor → Standards & Convert**) | Opens formatted JSON in a new side-by-side tab |
| **`XVE: Convert XML to YAML...`** | Active `.xml` file (**Tools → Convert (JSON / YAML)** or Explorer **XML Visual Editor → Standards & Convert**) | Opens formatted YAML in a new side-by-side tab |
| **`XVE: Convert JSON / YAML to XML...`** | Active `.json` / `.yaml` / `.yml` file (Explorer **XML Visual Editor** or Command Palette) | Opens formatted XML in a new side-by-side tab |

![XML Visual Editor Tools → Convert (JSON / YAML) submenu](../../vscode-extension/resources/screenshots/tools-convert-menu-light.png)

## Why Schema-Aware Conversion Matters (`stations.xml` Example)

Without a schema, XML containing only **one** `<station>` element looks indistinguishable from a single object:

```xml
<stations xmlns="https://example.com/stations" version="1.0">
  <station id="STN_01">
    <name>North Harbor</name>
    <elevation>12</elevation>
    <cellSize>0.15</cellSize>
    <enabled>true</enabled>
  </station>
</stations>
```

When the XSD schema (`stations.xsd`) is loaded, XVE automatically:

1. **Keeps repeatable elements as arrays** (`maxOccurs > 1` or `unbounded`), even when only one item appears in the XML.
2. **Converts XSD primitive types** (`xs:boolean`, `xs:integer`, `xs:decimal`, `xs:double`, `xs:float`) into native JSON/YAML booleans and numbers — while safely keeping leading-zero IDs (like `"0042"`) as strings.
3. **Preserves attributes and mixed text** using configurable keys (`@` prefix and `#text` by default).

### Resulting JSON Output

```json
{
  "stations": {
    "@version": 1,
    "station": [
      {
        "@id": "STN_01",
        "name": "North Harbor",
        "elevation": 12,
        "cellSize": 0.15,
        "enabled": true
      }
    ]
  }
}
```

### Resulting YAML Output

```yaml
stations:
  "@version": 1
  station:
    - "@id": STN_01
      name: North Harbor
      elevation: 12
      cellSize: 0.15
      enabled: true
```

> **Round-Trip Safe**: Running **`XVE: Convert JSON / YAML to XML...`** on either output restores attributes (`@id` → `id="..."`), repeated arrays, mixed leaf text (`#text`), and escaped XML entities cleanly using your `xmlVisualEditor.indentation` setting.

## Settings

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.conversion.attributePrefix` | `"@"` | Prefix used for XML attribute keys in JSON/YAML. |
| `xmlVisualEditor.conversion.textKey` | `"#text"` | Key used for text inside elements that also carry attributes or child elements. |
| `xmlVisualEditor.conversion.typedPrimitives` | `true` | Convert XSD booleans and numbers into native JSON/YAML booleans and numbers when a schema is loaded. |

---
Previous: **[← Batch & Workspace Operations](Batch-Operations.md)** · Next: **[Settings, Commands & Shortcuts →](Settings-and-Shortcuts.md)**
