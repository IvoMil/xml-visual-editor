# Security Policy

## Supported Versions

Security fixes are provided for the latest released minor version of XML Visual Editor on the VS Code Marketplace and GitHub Releases:

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
| < 1.0   | No        |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report vulnerabilities privately via GitHub Security Advisories on the public repository:
- https://github.com/IvoMil/xml-visual-editor/security/advisories/new

Include as much of the following as possible:
- Extension version and VS Code version
- Operating system and architecture
- Reproduction steps or a minimal sample XML/XSD input
- Expected vs. actual behavior and security impact

You should receive an acknowledgement within 5 business days and a status update once the issue is reproduced and scheduled for a fix.

## Security Architecture Highlights

- **Strict Webview CSP**: All 7 webviews (Grid Editor, Schema Viewer, Sample XML Dialog, and 4 Sidebar Helper Panels) run as `esbuild`-bundled Preact applications with per-load cryptographic script nonces (`script-src 'nonce-...'`) and zero `'unsafe-inline'` scripts.
- **No Arbitrary Command Execution**: Webview-to-host messages are validated against explicit typed contracts and command allowlists.
- **Local Native Engine**: XML/XSD parsing and validation run locally in the `xve-engine` C++23 process over stdin/stdout JSON-RPC with bounded schema redirects and sanitized CSS theme tokens.
