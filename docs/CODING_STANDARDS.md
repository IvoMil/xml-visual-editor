# Coding Standards

## C++ Standards

### Language

- **C++23** standard (`CMAKE_CXX_STANDARD 23` / `cxx_std_23`)
- Use concepts, ranges, structured bindings, and `std::expected`
- RAII and value semantics by default

### Style (Google C++ with modifications)

- **ColumnLimit**: 120
- **IndentWidth**: 4
- **Naming**:
  - `PascalCase` — types, classes, enums, concepts
  - `PascalCase` — public/member functions & methods
  - `snake_case` — variables and parameters
  - `kPascalCase` — constants (`constexpr`, `const`)
  - `UPPER_CASE` — macros only
  - `snake_case_` — private member variables (trailing underscore)
- **Namespaces**: `xve::` (root), `xve::grid_edit::`, `xve::schema_graph::`
- **Headers**: `#pragma once`, include what you use, forward-declare when possible
- **Strings**: `std::string` and `std::string_view`, no C-style strings

### Error Handling

- `std::expected<T, Error>` for recoverable errors (or `std::optional<T>`)
- Exceptions only at system boundaries (JSON-RPC parameter validation, file I/O)
- No raw `new` / `delete` — use `std::make_unique`, `std::make_shared`, or value types

### Dependencies

- XML: **pugixml** only
- JSON: **nlohmann_json** only
- Testing: **Catch2** only
- No other XML/JSON/test libraries

## TypeScript & Webview Standards

- **Strict mode**: `strict: true` in `tsconfig.json` and `tsconfig.webview.json`
- **ESLint**: `@typescript-eslint/recommended`, `@typescript-eslint/recommended-requiring-type-checking`, and `prettier` (`0` errors, `0` warnings)
- **Prettier**: 2-space indent, single quotes, trailing commas (`vscode-extension/.prettierrc`)
- **Webview architecture**: All webviews (all 10 Preact webviews: Grid View, Schema Viewer, Sample XML Dialog, HTML Docs Dialog, Elements/Attributes/Info Helper Panels, XPath Panel, Compare View, and Folder Compare) are `esbuild`-bundled Preact TypeScript applications with per-load cryptographic CSP script nonces (`script-src 'nonce-...'`) and zero `'unsafe-inline'` scripts
- **VS Code API patterns**: Always push disposables into `context.subscriptions`, guard async responses with generation counters, and validate command arguments before casting

## Formatting & Static Analysis Tools

| Language | Tool | Config |
|----------|------|--------|
| C++ | `clang-format` | `.clang-format` (Google + 120 chars, C++23) |
| C++ | `clang-tidy` | `.clang-tidy` (modernize, cppcoreguidelines, readability) |
| TypeScript | `Prettier` | `vscode-extension/.prettierrc` |
| TypeScript | `ESLint` | `vscode-extension/eslint.config.mjs` |

## Documentation

- **Document as-is**: describe current code accurately; never leave process-historical tokens in source files
- Doxygen-style doc comments for public C++ APIs (`///` or `/** */`)
- JSDoc for public TypeScript APIs
- Historical context belongs only in `docs/CHANGELOG.md` and ADRs

## File Size Limits

- Every production source file (`.cpp`, `.h`, `.ts`, `.tsx`) must stay under **500 lines** (counted by actual lines).
- Refactor into focused cohesive modules before crossing the limit.
- Enforced automatically by `scripts/quality_check.ps1`, `scripts/quality_check.sh`, and `.github/workflows/ci.yml`.

## Automated Quality Gates

All code merged to `main` must pass:

1. **C++ Build & Catch2 Unit Tests** (Windows `ci` + Linux `ci-linux` + macOS `ci-macos`)
2. **TypeScript Compile + Webview Typecheck + `esbuild` Bundle** (`npm run compile`)
3. **ESLint** (`npm run lint` — `0` errors, `0` warnings)
4. **Node Mocha Unit & Suite Tests** (`npm run test:unit`)
5. **Playwright Headless Chromium DOM, Geometry, Theme & Contrast Suite** (`npm run test:webview`)
6. **Production File Size Ceiling (`<= 500` lines)** & **Annotation Hygiene Gate**

## References

- [Architecture](ARCHITECTURE.md)
- [Contributing Guide](../CONTRIBUTING.md)
- [Security Policy](../SECURITY.md)
- [Changelog](CHANGELOG.md)
