[Home](Home.md) › CLI Validator

# CLI Validator (`xve-validate`)

`xve-validate` is a standalone native C++23 command-line validator statically linked against the same `xve-core` validation engine as the VS Code extension. Use it in shell scripts, pre-commit hooks, and CI pipelines.

## Basic Usage

```bash
# Check strict XML 1.0 well-formedness
xve-validate path/to/file.xml

# Validate against an explicit XSD 1.0 or targeted XSD 1.1 schema
xve-validate path/to/file.xml --schema path/to/schema.xsd
```

Diagnostics are written to `stderr` as `<file>:<line>:<col>: <severity>: <message>`. Valid documents print `OK: <file>` to `stdout`.

> **Roadmap Note**: Expanded CLI subcommands (batch folder validation, JSON/SARIF output, ISO Schematron, XInclude, XPath, formatting, and semantic diff) are planned for a future release.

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
