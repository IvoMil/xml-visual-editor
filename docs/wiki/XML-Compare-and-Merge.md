[Home](Home.md) › XML Compare & Merge

# XML Compare & Merge

Compare two XML files structurally — ignoring formatting noise when desired — in side-by-side **Grid View** or **Text View**, with safe read-only browsing by default and block or manual selection merging in **Edit mode**.

## Starting a Comparison

- **Against Another XML File**: Run **XVE: Semantic Diff With Another XML File…** (from Explorer — supports selecting 2 XML files at once — Grid Editor tab header, **XML Visual Editor Tools**, or Command Palette) to choose an open XML window, browse disk, compare against **Git HEAD**, or pick from recent compare files:

![Compare file picker showing open XML windows, disk browse, Git HEAD, and recent files](../../vscode-extension/resources/screenshots/compare-file-picker-light.png)

- **Compare Settings Dialog**: Opens before comparing when `xmlVisualEditor.compare.showSettingsBeforeCompare` is enabled (or anytime via **Settings…**). Choose **Grid view** or **Text view**, whitespace handling, namespace/prefix rules, attribute/child order rules, entity resolution, case sensitivity, and ignored node types:

![Compare Settings dialog with full XMLSpy-style options](../../vscode-extension/resources/screenshots/compare-settings-dialog-light.png)

> The chosen view mode (**Grid View** or **Text View**) stays locked during an active comparison session.

## Grid View Compare

Displays real side-by-side **Grid Editor** tables with synchronized scrolling, synchronized expand/collapse, connected difference blocks, inline quick-toggle compare settings, and `Edit mode` merge controls:

![XML Compare and Merge in Grid View mode](../../vscode-extension/resources/screenshots/compare-grid-light.png)

## Text View Compare & Whitespace Normalization

Inline compare controls let you toggle options live without leaving the diff view. Switching **`WS:` (Whitespace)** from **As is** to **Normalize** eliminates indentation noise and isolates actual XML content differences:

![Text Compare with WS (Whitespace): As is showing indentation differences](../../vscode-extension/resources/screenshots/compare-text-ws-asis-light.png)

![Text Compare with WS (Whitespace): Normalize isolating true XML value changes](../../vscode-extension/resources/screenshots/compare-text-ws-normalize-light.png)

## File Controls & Edit Mode Merging

- **Switch or Swap Files**: Use **`>>`** next to either file path to load a different file in place, or click **`<<>>`** to swap the Left and Right files:

![Swap Left and Right files button close-up](../../vscode-extension/resources/screenshots/compare-swap-files-light.png)

- **Navigation**: Step across connected difference blocks with **Next difference**, **Previous difference**, **First**, and **Last** (`Diff M / N`).
- **Read-Only by Default → Edit Mode**: Comparisons open read-only. Click **Edit mode** to expose **`Copy ->`** (`Alt+Right`), **`Copy <-`** (`Alt+Left`), and **`Undo`**:
  - Copy an entire active difference block in one click, or manually select an arbitrary multi-line range (`Shift+Click` / drag in Text Compare) or custom multi-cell subset (`Shift+Click` / `Ctrl+Click` in Grid Compare) and merge it directly:

![Edit mode active with Copy -> over a manual multi-line selection](../../vscode-extension/resources/screenshots/compare-edit-mode-copy-light.png)

---
Previous: **[← XPath Evaluator](XPath-Evaluator.md)** · Next: **[Settings, Commands & Shortcuts →](Settings-and-Shortcuts.md)**
