[Home](Home.md) › XML Compare & Merge

# XML Compare & Merge

Compare two XML files structurally — ignoring formatting noise when desired — in side-by-side **Grid View** or **Text View**, with safe read-only browsing by default and block or manual selection merging in **Edit mode**.

## Starting a Comparison

- **Against Another XML File**: Run **XVE: Semantic Diff With Another XML File…** (from Explorer → **XML Visual Editor** — supports selecting 2 XML files at once — Grid Editor tab header, **XML Visual Editor Tools → Compare & Views**, or Command Palette) to choose an open XML window, browse disk, compare against **Git HEAD**, or pick from recent compare files:

![Compare file picker showing open XML windows, disk browse, Git HEAD, and recent files](../../vscode-extension/resources/screenshots/compare-file-picker-light.png)

- **Compare Settings Dialog**: Opens before comparing when `xmlVisualEditor.compare.showSettingsBeforeCompare` is enabled (or anytime via **Settings…**). Choose **Grid view** or **Text view**, whitespace handling, namespace/prefix rules, attribute/child order rules, entity resolution, case sensitivity, and ignored node types:

![Compare Settings dialog with full XMLSpy-style options](../../vscode-extension/resources/screenshots/compare-settings-dialog-light.png)

> The chosen view mode (**Grid View** or **Text View**) stays locked during an active comparison session.

## Grid View Compare, Inline Character Diffs & HTML/CSV Reports

Displays real side-by-side **Grid Editor** tables with synchronized scrolling, synchronized expand/collapse, connected difference blocks, **inline character-level diff highlights** inside modified cells (red deletions on the left, green insertions on the right), inline quick-toggle compare settings, and `Edit mode` merge controls.

Click **HTML** or **CSV** on the toolbar to export a standalone offline semantic diff report (with interactive `All / Modified / Added / Removed` filters, live search, and inline character highlights) or an Excel-ready RFC 4180 CSV summary:

![XML Compare and Merge in Grid View showing inline character-level diff highlights and HTML/CSV report export buttons](../../vscode-extension/resources/screenshots/compare-inline-char-diff-light.png)

Toggle **Ignore comments** directly in the inline toolbar to filter out XML comment differences without leaving the comparison:

![Grid Compare with Ignore comments enabled filtering out XML comment differences](../../vscode-extension/resources/screenshots/compare-grid-ignore-comments-light.png)

![Exported standalone offline HTML semantic diff report with interactive filter pills and inline character highlights](../../vscode-extension/resources/screenshots/compare-html-report-light.png)

> Need to compare and synchronize entire folders of XML files? See **[Folder Semantic Compare](Folder-Semantic-Compare.md)**.

## Text View Compare & Whitespace Normalization

Inline compare controls let you toggle options live without leaving the diff view. Switching **`WS:` (Whitespace)** from **As is** to **Normalize** eliminates indentation noise and isolates actual XML content differences:

![Text Compare with WS (Whitespace): As is showing indentation differences](../../vscode-extension/resources/screenshots/compare-text-ws-asis-light.png)

![Text Compare with WS (Whitespace): Normalize isolating true XML value changes](../../vscode-extension/resources/screenshots/compare-text-ws-normalize-light.png)

- **Show only differences**: Enable **`Show only differences`** in the toolbar to collapse matching lines and focus exclusively on changed blocks (and surrounding context):

![Text Compare with Show only differences enabled isolating modified lines and comments](../../vscode-extension/resources/screenshots/compare-text-only-diffs-light.png)

## File Controls & Edit Mode Merging

- **Switch or Swap Files**: Use the **folder browse button** next to either file path to load a different file in place, or click the **Swap Left/Right (`⇄`) button** to swap the Left and Right files. Long overflowing file paths automatically stay right-aligned so the filename remains visible:

![Right-aligned file paths with folder browse and Swap Left and Right files buttons](../../vscode-extension/resources/screenshots/compare-swap-files-light.png)

- **Navigation**: Step across connected difference blocks with **Next difference**, **Previous difference**, **First**, and **Last** (`Diff M / N`).
- **Read-Only by Default → Edit Mode**: Comparisons open read-only. Click **Edit mode** to expose **`Copy ->`** (`Alt+Right`), **`Copy <-`** (`Alt+Left`), and **`Undo`**:
  - Copy an entire active difference block in one click, or manually select an arbitrary multi-line range (`Shift+Click` / drag in Text Compare) or custom multi-cell subset (`Shift+Click` / `Ctrl+Click` in Grid Compare) and merge it directly:

![Edit mode active with Copy -> over a manual multi-line selection](../../vscode-extension/resources/screenshots/compare-edit-mode-copy-light.png)

---
Previous: **[← XSD Schema Viewer](XSD-Schema-Viewer.md)** · Next: **[Folder Semantic Compare →](Folder-Semantic-Compare.md)**
