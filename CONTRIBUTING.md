# Contributing to XML Visual Editor

Thank you for your interest in contributing to XML Visual Editor! This document provides guidelines for contributing to the project.

## How to Report Bugs

Please use [GitHub Issues](https://github.com/IvoMil/xml-visual-editor/issues) with the **Bug Report** template. Include:

- **VS Code version** and **Extension version**
- **Operating system** (Windows/Linux/macOS)
- **Steps to reproduce** the issue
- **Expected vs. actual behavior**
- **XML/XSD snippets** that trigger the bug (if applicable)
- **Screenshots** if the issue is visual

For security vulnerabilities, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## How to Suggest Features

Open a [GitHub Issue](https://github.com/IvoMil/xml-visual-editor/issues) using the **Feature Request** template. Describe the problem you're trying to solve and your proposed solution.

## How to Contribute Code

### Getting Started

1. **Fork** the repository
2. **Clone** your fork: `git clone https://github.com/<your-username>/xml-visual-editor.git`
3. **Create a feature branch**: `git checkout -b feature/my-feature` or `bugfix/my-fix`

### Build Prerequisites

- **CMake** 3.21+
- **vcpkg** (manifest mode — dependencies are auto-installed via `VCPKG_ROOT`)
- **C++23 compiler**: MSVC 17.8+ (Visual Studio 2022+), GCC 13+, or Clang 17+
- **Node.js** 20+ and **npm** (for the VS Code extension and Playwright UI tests)

### Building & Testing

**C++ core engine & Catch2 tests:**
```bash
# Windows
cmake --preset ci
cmake --build build/ci --config Release
ctest --test-dir build/ci -C Release --output-on-failure

# Linux / macOS
cmake --preset ci-linux
cmake --build build/ci-linux
ctest --test-dir build/ci-linux --output-on-failure
```

**VS Code extension, Mocha L2 unit tests & Playwright Chromium L3 UI tests:**
```bash
cd vscode-extension
npm install
npm run compile
npm run lint
npm run test:unit
npm run test:webview
```

**Full quality gate (recommended before opening a PR):**
```bash
./scripts/quality_check.sh    # Linux / macOS
.\scripts\quality_check.ps1   # Windows
```

### Coding Standards

See [docs/CODING_STANDARDS.md](docs/CODING_STANDARDS.md) for the full guide:

- **C++**: C++23, Google style, 120-character line limit, 4-space indent, `xve::` namespace
- **TypeScript**: Strict mode, `@typescript-eslint/recommended`, Prettier
- **Webviews**: Bundled Preact + `esbuild` under `dist/webviews/` with strict nonce CSP (zero `'unsafe-inline'` scripts)
- **File size limit**: Keep individual production source files under 500 lines
- **Tests**: Catch2 (C++), Mocha (TS unit/suite), and Playwright headless Chromium (webview DOM/layout/theme invariants) — all changes must include regression tests

### Submitting a Pull Request

1. Ensure `scripts/quality_check.ps1` / `scripts/quality_check.sh` passes cleanly
2. Keep diffs focused and update documentation/changelog as appropriate
3. Submit a PR against `main` with a descriptive title and description
4. Reference any related issues in the PR description

## Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the project architecture. Key rules:

- The **core engine** (`core/`) must be platform-independent (no Win32, GTK, Qt, VS Code API)
- The **VS Code extension** communicates with the engine via **JSON-RPC over stdin/stdout**
- All cross-layer data must be **JSON-serializable**

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). Please read it before participating.
