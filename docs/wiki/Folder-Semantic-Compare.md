[Home](Home.md) › Folder Semantic Compare

# Folder Semantic Compare

Compare entire directory trees of XML (and non-XML) files semantically in a compact **Total Commander "Synchronize Directories"**-style workspace — distinguishing true XML differences from pure formatting or comment changes.

## Launching Folder Semantic Compare

- **Explorer Context Menu**: Select **1 or 2 folders** in VS Code Explorer → right-click → **XML Visual Editor → Compare Folders Semantically...**
- **Tools Menu / Command Palette**: Open **XML Visual Editor Tools → Compare & Views → Compare Folders Semantically...**, or run **`XVE: Compare Folders Semantically...`** from the Command Palette.

> **Manual Start & Safe Abort**: Opening Folder Semantic Compare populates the left and right folder paths without scanning automatically. Review your file mask and options first, then click **Compare**. Long directory scans can be stopped at any time with the red **Stop** button while keeping all results scanned so far.

## Options, Filters & Compare Mode

![Total Commander-style Folder Semantic Compare with compact rows, bold sync arrows, Compare mode selector, and full context menu](../../vscode-extension/resources/screenshots/folder-semantic-compare-light.png)

### Directory & File Controls
- **Path Inputs, Browse (`>>`) & Swap**: Edit paths directly, pick folders via `>>`, or swap left and right directories.
- **File Mask**: Filter included files using glob patterns such as `*.xml`, `*.xml;*.xsd`, or `*.*`.
- **Total Commander Checkboxes**:
  - **Asymmetric**: Treat the left folder as source and mark extra right-side files for deletion (`×`) during sync.
  - **Subdirs**: Recurse into nested subdirectories (grouped under clickable subdirectory header rows).
  - **By content**: Perform content/XML semantic comparison instead of relying only on file sizes and timestamps.
  - **Ignore date**: Ignore modification timestamp differences when contents match.
  - **Empty dirs**: Include empty subdirectories in the listing.

### XML Semantic Options
- **Ignore comments**: Ignore `<!-- ... -->` differences when classifying XML files.
- **Ignore attr order**: Treat reordered XML attributes as semantically identical.
- **Compare as text**: Switch from XML semantic comparison to plain text comparison.
- **WS (Whitespace)**: Choose `Normalize`, `Collapse`, `Trim`, or `As is`.

### Show Filter Pills & Bold Status Icons
Toggle each status pill in the **Show** bar to focus on specific differences:
- **`≠` (Different)**: Semantic XML differences found (shows exact diff count, e.g., `3 XML diffs`).
- **`≈` (`fmt` — Formatting-only)**: Files differ byte-for-byte (indentation, whitespace, or comments) with **0 semantic XML diffs**.
- **`→` (Unique left)** / **`←` (Unique right)**: File exists on only one side.
- **`=` (Identical)**: Semantically and textually identical.

### Compare Mode Selector
Choose **Grid Compare** or **Text Compare** in the **Compare mode** dropdown — **double-clicking any row** opens that file pair directly in the selected mode:

![Folder Compare mode selector dropdown (Grid Compare vs Text Compare)](../../vscode-extension/resources/screenshots/folder-compare-mode-dropdown-light.png)

## Multi-Selection, Context Menu & Synchronize

Select single or multiple rows with `Click`, `Ctrl+Click`, `Shift+Click`, `Ctrl+A`, or by clicking a directory group header to select all rows in that folder. Right-click any selection for full file and sync operations:

- **Sync Direction Marking**: Mark default direction (`Ctrl+D`), Unmark (`Ctrl+M`), Mark → Left-to-Right (`Alt+Right`), Mark ← Right-to-Left (`Alt+Left`), or Reverse direction (`Ctrl+W`).
- **Inspect & Edit**: **Compare Left & Right** (`Ctrl+F3`), **View Left / Right** (`F3` / `Shift+F3`), **Edit Left / Right in Grid View** (`F4` / `Shift+F4`), **Rename Left / Right** (`F6` / `Shift+F6`), **Reveal in Explorer** (`Alt+Enter` / `Alt+Shift+Enter`), and **Delete Left / Right / Both** (moves safely to the OS Recycle Bin / Trash).
- **Synchronize (`N`)…**: Click **Synchronize (N)…** to review exact Left→Right and Right→Left copy (and asymmetric delete) counts before executing:

![Folder Semantic Compare Synchronize Directories confirmation modal](../../vscode-extension/resources/screenshots/folder-compare-sync-modal-light.png)

- **Export HTML / CSV Reports**: Click **HTML** or **CSV** on the toolbar to export a standalone summary report of the current directory comparison.

## Keyboard Shortcuts (Folder Compare)

| Shortcut | Action |
|---|---|
| `Ctrl+D` / `Ctrl+M` | Mark selected rows for default copy direction / Unmark |
| `Alt+Right` / `Alt+Left` | Mark selected rows → (Left to Right) / ← (Right to Left) |
| `Ctrl+W` | Reverse copy direction on selected rows |
| `Ctrl+F3` / Double-Click | Open pair in Compare View (using selected **Compare mode**) |
| `F3` / `Shift+F3` | View Left / Right file in Text Editor |
| `F4` / `Shift+F4` | Edit Left / Right file in XML Grid Editor |
| `F6` / `Shift+F6` | Rename Left / Right file |
| `Alt+Enter` / `Alt+Shift+Enter` | Reveal Left / Right file in OS Explorer / Finder |
| `Ctrl+A` | Select all visible file rows |

---
Previous: **[← XML Compare & Merge](XML-Compare-and-Merge.md)** · Next: **[Batch & Workspace Operations →](Batch-Operations.md)**
