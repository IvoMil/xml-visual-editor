import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import {
  GridToHostMessage,
  HostToGridMessage,
} from '../shared-protocol/grid-protocol';

interface GridEditResponse {
  success?: boolean;
  content?: string;
  error?: string;
}

interface CellHintsResponse {
  typeName?: string;
  enumValues?: string[];
  isBoolean?: boolean;
  defaultValue?: string;
}

function looksLikeXmlFragment(text: string): boolean {
  const t = text.trim();
  return t.startsWith('<') && t.endsWith('>') && /^<[A-Za-z_:]/.test(t);
}

/**
 * Executes atomic XML document mutations for Grid View and Helper Panel actions
 * via the C++ `IGridEditService` JSON-RPC endpoints, applying every mutation as
 * a single VS Code `WorkspaceEdit` for native Undo/Redo and live Split View sync.
 */
export class GridViewEditController {
  constructor(
    private readonly engineClient: EngineClient,
    private readonly schemaService?: SchemaService,
  ) {}

  async syncDocument(document: vscode.TextDocument): Promise<void> {
    if (!this.engineClient.isReady()) return;
    await this.engineClient
      .sendRequest('document.update', {
        doc_id: document.uri.toString(),
        content: document.getText(),
      })
      .catch(() => {});
  }

  async applyAtomicXmlUpdate(
    document: vscode.TextDocument,
    newContent: string,
  ): Promise<boolean> {
    if (newContent === document.getText()) return true;
    const lastLine = Math.max(0, document.lineCount - 1);
    const fullRange = new vscode.Range(
      new vscode.Position(0, 0),
      document.lineAt(lastLine).range.end,
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, fullRange, newContent);
    const applied = await vscode.workspace.applyEdit(edit);
    if (applied) {
      await this.syncDocument(document);
    }
    return applied;
  }

  private async runEditRpc(
    document: vscode.TextDocument,
    method: string,
    params: Record<string, unknown>,
  ): Promise<boolean> {
    if (!this.engineClient.isReady()) return false;
    await this.syncDocument(document);
    try {
      const res = (await this.engineClient.sendRequest(method, {
        documentId: document.uri.toString(),
        ...params,
      })) as GridEditResponse | null;
      if (!res?.success || res.content == null) {
        if (res?.error) {
          void vscode.window.showWarningMessage(`Grid Editor: ${res.error}`);
        }
        return false;
      }
      return await this.applyAtomicXmlUpdate(document, res.content);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      void vscode.window.showWarningMessage(`Grid View edit failed: ${msg}`);
      return false;
    }
  }

  async handleCommitCellEdit(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'commitCellEdit' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.setCellValue', {
      rowNodeId: msg.rowNodeId,
      columnId: msg.columnId ?? '',
      value: msg.value,
    });
  }

  async handleReplaceValues(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'replaceValues' }>,
  ): Promise<boolean> {
    if (!this.engineClient.isReady()) return false;
    await this.syncDocument(document);
    try {
      const res = (await this.engineClient.sendRequest('gridEdit.replaceValues', {
        documentId: document.uri.toString(),
        targets: msg.targets,
        findText: msg.findText,
        replaceText: msg.replaceText,
        caseSensitive: msg.caseSensitive,
        wholeCell: msg.wholeCell,
        useRegex: Boolean(msg.useRegex),
        scopeTag: msg.scopeTag ?? '',
        scopeAttr: msg.scopeAttr ?? '',
      })) as (GridEditResponse & { replacedCount?: number }) | null;
      if (!res?.success) {
        if (res?.error) void vscode.window.showWarningMessage(`Grid Editor: ${res.error}`);
        return false;
      }
      const count = res.replacedCount ?? 0;
      if (count === 0) {
        void vscode.window.setStatusBarMessage('Grid Editor: No matching values to replace', 2500);
        return true;
      }
      const applied = res.content != null ? await this.applyAtomicXmlUpdate(document, res.content) : false;
      if (applied) {
        void vscode.window.setStatusBarMessage(
          `Grid Editor: Replaced ${count} value${count === 1 ? '' : 's'}`,
          2500,
        );
      }
      return applied;
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      void vscode.window.showWarningMessage(`Grid View replace failed: ${text}`);
      return false;
    }
  }

  async handleRenameNode(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'renameNode' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.renameNode', {
      rowNodeId: msg.rowNodeId,
      columnId: msg.columnId ?? '',
      oldName: msg.oldName,
      newName: msg.newName,
    });
  }

  async handleDeleteSelection(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'deleteSelection' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.deleteNodes', {
      rowNodeIds: msg.rowNodeIds,
      columnIds: msg.columnIds,
      cellRange: msg.cellRange ?? undefined,
    });
  }

  async handleInsertRow(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'insertRow' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.insertRow', {
      referenceRowNodeId: msg.referenceRowNodeId,
      position: msg.position,
    });
  }

  async handleInsertComment(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'insertComment' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.insertComment', {
      targetRowNodeId: msg.targetRowNodeId,
      targetColumnId: msg.targetColumnId ?? '',
      text: msg.text ?? 'comment',
    });
  }

  async handleSortTableColumn(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'sortTableColumn' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.sortTableColumn', {
      tableParentId: msg.tableParentId,
      columnId: msg.columnId,
      direction: msg.direction,
      rowTagName: msg.rowTagName ?? '',
      sortSpecs: msg.sortSpecs,
    });
  }

  async handleCreateRootElement(
    document: vscode.TextDocument,
    rootName: string,
    includeXmlDecl = true,
  ): Promise<boolean> {
    const clean = rootName.trim();
    if (!/^[A-Za-z_][\w:.-]*$/.test(clean)) {
      void vscode.window.showWarningMessage(`Grid Editor: Invalid root element name "${clean}".`);
      return false;
    }
    const existing = document.getText().trim();
    const xmlDecl = existing.match(/^<\?xml[^?]*\?>/)?.[0] ?? (includeXmlDecl ? '<?xml version="1.0" encoding="UTF-8"?>' : '');
    const content = xmlDecl ? `${xmlDecl}\n<${clean}>\n</${clean}>\n` : `<${clean}>\n</${clean}>\n`;
    return this.applyAtomicXmlUpdate(document, content);
  }

  async handlePasteRequest(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'pasteRequest' }>,
  ): Promise<boolean> {
    const rawTrimmed = msg.text.trim();
    if (document.getText().trim().length === 0 && rawTrimmed.length > 0) {
      if (rawTrimmed.startsWith('<')) {
        return this.applyAtomicXmlUpdate(document, msg.text);
      }
      if (/^[A-Za-z_][\w:.-]*$/.test(rawTrimmed)) {
        return this.handleCreateRootElement(document, rawTrimmed, true);
      }
      const escXml = (s: string): string =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (/[\t\r\n]/.test(rawTrimmed)) {
        const rows = rawTrimmed
          .split(/\r?\n/)
          .filter((l) => l.length > 0)
          .map((line) => {
            const cells = line.split('\t').map((c, i) => `    <col${i + 1}>${escXml(c.trim())}</col${i + 1}>`).join('\n');
            return `  <row>\n${cells}\n  </row>`;
          })
          .join('\n');
        return this.applyAtomicXmlUpdate(document, `<?xml version="1.0" encoding="UTF-8"?>\n<root>\n${rows}\n</root>\n`);
      }
      return this.applyAtomicXmlUpdate(document, `<?xml version="1.0" encoding="UTF-8"?>\n<root>${escXml(rawTrimmed)}</root>\n`);
    }

    const position = msg.position ?? 'before';
    const targetRow = msg.target.rowNodeId ?? msg.target.rowNodeIds[0] ?? '';
    const targetCol = msg.target.columnId ?? msg.target.columnIds[0] ?? '';
    const colIdx = targetCol.indexOf('#col/');
    const tableParentId =
      msg.target.cellRange?.tableParentId ??
      (colIdx > 0 ? targetCol.slice(0, colIdx) : '');
    const columnOrder =
      msg.target.columnOrder && msg.target.columnOrder.length > 0
        ? msg.target.columnOrder
        : msg.target.cellRange?.columnIds ?? [];

    // 1. Internal column copy pasted onto a table column -> paste full column(s) with header before/after!
    if (msg.internalColumns && msg.internalColumns.length > 0 && tableParentId && targetCol) {
      return this.runEditRpc(document, 'gridEdit.pasteColumns', {
        tableParentId,
        targetColumnId: targetCol,
        position,
        columns: msg.internalColumns,
      });
    }

    // 2. Internal cell-block Ctrl+C pasted onto a table cell -> paste 2D matrix directly (Excel-style)!
    if (msg.internalCellTsv && targetRow && targetCol) {
      return this.runEditRpc(document, 'gridEdit.pasteTsv', {
        tsvText: msg.internalCellTsv,
        tableParentId,
        anchorRowNodeId: targetRow,
        anchorColumnId: targetCol,
        columnOrder,
      });
    }

    // 3. XML fragment paste (full elements, #group sections, or scalar cells from external XML)
    if (looksLikeXmlFragment(msg.text)) {
      return this.runEditRpc(document, 'gridEdit.pasteXml', {
        xmlText: msg.text,
        targetRowNodeId: targetRow,
        targetColumnId: targetCol,
        position,
      });
    }

    // 4. Plain text / Excel TSV paste
    return this.runEditRpc(document, 'gridEdit.pasteTsv', {
      tsvText: msg.text,
      tableParentId,
      anchorRowNodeId: targetRow,
      anchorColumnId: targetCol,
      columnOrder,
    });
  }

  async handleMoveNodes(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'moveNodes' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.moveNodes', {
      sourceNodeIds: msg.sourceNodeIds,
      targetNodeId: msg.targetNodeId,
      position: msg.position,
      copyMode: msg.copyMode,
    });
  }

  async handleMoveColumns(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'moveColumns' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.moveColumns', {
      tableParentId: msg.tableParentId,
      sourceColumnIds: msg.sourceColumnIds,
      targetColumnId: msg.targetColumnId,
      position: msg.position,
      copyMode: msg.copyMode,
    });
  }

  async handleMoveCellBlock(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'moveCellBlock' }>,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.moveCellBlock', {
      tableParentId: msg.tableParentId,
      srcRowIds: msg.srcRowIds,
      srcColIds: msg.srcColIds,
      dstRowId: msg.dstRowId,
      dstColId: msg.dstColId,
      columnOrder: msg.columnOrder,
      copyMode: msg.copyMode,
    });
  }

  async handleInsertElement(
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'insertElement' }>,
  ): Promise<boolean> {
    const schemaId = this.schemaService?.getSchemaIdForDocument(document.uri.toString()) ?? '';
    return this.runEditRpc(document, 'gridEdit.insertElement', {
      schemaId,
      parentNodeId: msg.parentNodeId,
      elementName: msg.elementName,
      position: msg.position,
      insertRequired: true,
    });
  }

  async handleRequestRenameHints(
    webview: vscode.Webview,
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'requestRenameHints' }>,
  ): Promise<void> {
    if (!this.engineClient.isReady() || !this.schemaService) return;
    const schemaId = this.schemaService.getSchemaIdForDocument(document.uri.toString());
    if (!schemaId) return;
    try {
      const res = (await this.engineClient.sendRequest('gridEdit.getRenameSchemaHints', {
        schemaId,
        parentPath: msg.parentPath,
        isAttr: msg.isAttr,
      })) as { suggestions?: string[] } | null;
      if (res?.suggestions && res.suggestions.length > 0) {
        const reply: HostToGridMessage = {
          type: 'renameSchemaHints',
          rowNodeId: msg.rowNodeId,
          columnId: msg.columnId,
          suggestions: res.suggestions,
        };
        void webview.postMessage(reply);
      }
    } catch {
      // Best-effort schema autocomplete hints
    }
  }

  async handleRequestCellHints(
    webview: vscode.Webview,
    document: vscode.TextDocument,
    msg: Extract<GridToHostMessage, { type: 'requestCellHints' }>,
  ): Promise<void> {
    if (!this.engineClient.isReady() || !this.schemaService) return;
    const schemaId = this.schemaService.getSchemaIdForDocument(document.uri.toString());
    if (!schemaId || msg.elementPath.length === 0) return;

    let attrName = '';
    let elementPath = msg.elementPath;
    const colIdx = msg.columnId?.indexOf('#col/') ?? -1;
    if (colIdx >= 0 && msg.columnId) {
      const suffix = msg.columnId.slice(colIdx + 5);
      if (suffix.startsWith('@')) {
        attrName = suffix.slice(1);
        if (elementPath.length > 1 && elementPath[elementPath.length - 1] === suffix) {
          elementPath = elementPath.slice(0, -1);
        }
      }
    } else {
      const rowAttrIdx = msg.rowNodeId.lastIndexOf('/@');
      if (rowAttrIdx > 0) {
        attrName = msg.rowNodeId.slice(rowAttrIdx + 2);
      }
    }

    try {
      const hints = (await this.engineClient.sendRequest('gridEdit.getCellSchemaHints', {
        schemaId,
        elementPath,
        attrName,
      })) as CellHintsResponse | null;
      if (!hints) return;
      const enums = hints.enumValues ?? [];
      if (enums.length > 0 || hints.typeName) {
        const reply: HostToGridMessage = {
          type: 'cellSchemaHints',
          rowNodeId: msg.rowNodeId,
          columnId: msg.columnId,
          enumValues: enums,
          typeName: hints.typeName,
        };
        void webview.postMessage(reply);
      }
    } catch {
      // Schema hints are best-effort; ignore transient lookup errors.
    }
  }

  async insertElementFromHelper(
    document: vscode.TextDocument,
    parentNodeId: string,
    elementName: string,
    insertRequired: boolean,
  ): Promise<boolean> {
    const schemaId = this.schemaService?.getSchemaIdForDocument(document.uri.toString()) ?? '';
    return this.runEditRpc(document, 'gridEdit.insertElement', {
      schemaId,
      parentNodeId,
      elementName,
      position: 'child',
      insertRequired,
    });
  }

  async setAttributeFromHelper(
    document: vscode.TextDocument,
    nodeId: string,
    attrName: string,
    value: string,
    remove: boolean,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.setAttribute', {
      nodeId,
      attrName,
      value,
      remove,
    });
  }

  async setValueFromHelper(
    document: vscode.TextDocument,
    rowNodeId: string,
    columnId: string | undefined,
    value: string,
  ): Promise<boolean> {
    return this.runEditRpc(document, 'gridEdit.setCellValue', {
      rowNodeId,
      columnId: columnId ?? '',
      value,
    });
  }
}
