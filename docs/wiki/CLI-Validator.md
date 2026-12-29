[Home](Home.md) › CLI Validator

# CLI Validator (`xve-validate`)

`xve-validate` is a standalone native C++ command-line validator sharing the same XSD validation engine as the VS Code extension. Use it in shell scripts, pre-commit hooks, and CI pipelines.

## Basic Usage

```bash
# Check XML well-formedness (auto-detects schema if referenced)
xve-validate path/to/file.xml

# Validate against an explicit XSD schema
xve-validate path/to/file.xml --schema path/to/schema.xsd

# Output machine-readable JSON diagnostics
xve-validate path/to/file.xml --schema path/to/schema.xsd --json
```

## Exit Codes

| Exit Code | Meaning |
|---|---|
| `0` | XML is well-formed and valid against the schema |
| `1` | One or more well-formedness or XSD validation errors found |
| `2` | Invalid arguments or file/schema could not be read |

## Building from Source

```bash
cmake --preset release
cmake --build build/release --target xve-validate
```

Binary output: `build/release/cli/xve-validate` (or `xve-validate.exe` on Windows).

---
Previous: **[← Settings, Commands & Shortcuts](Settings-and-Shortcuts.md)** · Next: **[Feature Comparison →](Feature-Comparison.md)**
