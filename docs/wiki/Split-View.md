[Home](Home.md) › Synchronized Split View

# Synchronized Split View (Text + Grid)

Synchronized Split View opens the same XML document side-by-side in **Text View** and **XML Grid Editor** so you can inspect raw markup while editing visually.

## Opening Split View

- Click the **XVE: Open Synchronized Split View (Text + Grid)** icon in either the **Text View** or **Grid Editor** tab header:

![Open Synchronized Split View toolbar icon](../../vscode-extension/resources/screenshots/split-view-toolbar-icon-light.png)

- Or open it from the **XML Visual Editor Tools** dropdown (or the right-click context menu / Command Palette):

![Open Synchronized Split View from XML Visual Editor Tools dropdown](../../vscode-extension/resources/screenshots/split-view-tools-menu-light.png)

## Bidirectional Synchronization

![Synchronized Split View showing live selection sync between Text View and Grid Editor](../../vscode-extension/resources/screenshots/split-view-side-by-side-light.png)

- **Text → Grid**: Moving the cursor in Text View expands ancestors in Grid Editor as needed and highlights the matching element or attribute cell without stealing keyboard focus.
- **Grid → Text**: Selecting a cell, row, or attribute in Grid Editor reveals and highlights the corresponding XML line in Text View without stealing focus.
- **Live Shared Buffer**: Both panes share the same VS Code document model — unsaved edits made in either pane appear immediately in the other with unified `Ctrl+Z` / `Ctrl+Y` undo history.

## Settings

| Setting | Default | Description |
|---|---|---|
| `xmlVisualEditor.splitView.syncSelection` | `true` | Synchronize cursor and selected element/cell highlights live between side-by-side Text View and Grid Editor. |

---
Previous: **[← Grid Editor](Grid-Editor.md)** · Next: **[Helper Panels →](Helper-Panels.md)**
