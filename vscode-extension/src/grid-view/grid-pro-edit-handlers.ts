import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import type {
  GridToHostMessage,
  GridXPathPopulateResponse,
  HostToGridMessage,
} from '../shared-protocol/grid-protocol';

async function syncAndApply(
  engineClient: EngineClient,
  document: vscode.TextDocument,
  nextContent: string,
): Promise<boolean> {
  if (document.getText() === nextContent) return true;
  const fullRange = new vscode.Range(
    document.positionAt(0),
    document.positionAt(document.getText().length),
  );
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, fullRange, nextContent);
  const applied = await vscode.workspace.applyEdit(edit);
  if (applied) {
    try {
      await engineClient.sendRequest('document.update', {
        doc_id: document.uri.toString(),
        content: document.getText(),
      });
    } catch {
      // Best-effort sync after edit
    }
  }
  return applied;
}

export async function handleGridLookupReplace(
  engineClient: EngineClient,
  webview: vscode.Webview,
  document: vscode.TextDocument,
  msg: Extract<GridToHostMessage, { type: 'lookupReplace' }>,
): Promise<void> {
  if (!engineClient.isReady()) return;
  try {
    await engineClient.sendRequest('document.update', {
      doc_id: document.uri.toString(),
      content: document.getText(),
    });
    const res = (await engineClient.sendRequest('gridEdit.lookupReplace', {
      documentId: document.uri.toString(),
      targets: msg.targets,
      mappings: msg.mappings,
      caseSensitive: msg.caseSensitive,
      wholeCell: msg.wholeCell,
      scopeTag: msg.scopeTag ?? '',
      scopeAttr: msg.scopeAttr ?? '',
      dryRun: msg.dryRun,
    })) as { success?: boolean; replacedCount?: number; content?: string; error?: string } | null;

    const count = res?.replacedCount ?? 0;
    const reply: HostToGridMessage = {
      type: 'lookupReplaceResult',
      dryRun: msg.dryRun,
      replacedCount: count,
      error: res?.success ? undefined : (res?.error ?? 'Lookup replace failed'),
    };
    void webview.postMessage(reply);

    if (!msg.dryRun && res?.success && count > 0 && res.content != null) {
      const ok = await syncAndApply(engineClient, document, res.content);
      if (ok) {
        void vscode.window.setStatusBarMessage(
          `Grid Editor: Lookup replaced ${count} cell${count === 1 ? '' : 's'}`,
          3000,
        );
      }
    }
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    void webview.postMessage({
      type: 'lookupReplaceResult',
      dryRun: msg.dryRun,
      replacedCount: 0,
      error: text,
    } satisfies HostToGridMessage);
  }
}

export async function handleGridPopulateByXPath(
  engineClient: EngineClient,
  webview: vscode.Webview,
  document: vscode.TextDocument,
  msg: Extract<GridToHostMessage, { type: 'populateByXPath' }>,
): Promise<void> {
  if (!engineClient.isReady()) return;
  try {
    await engineClient.sendRequest('document.update', {
      doc_id: document.uri.toString(),
      content: document.getText(),
    });
    const res = (await engineClient.sendRequest('gridEdit.populateByXPath', {
      documentId: document.uri.toString(),
      tableParentId: msg.tableParentId,
      rowTagName: msg.rowTagName,
      targetColumnSuffix: msg.targetColumnSuffix,
      xpathExpr: msg.xpathExpr,
      dryRun: msg.dryRun,
      insertAfterCol: msg.insertAfterCol ?? '',
    })) as (GridXPathPopulateResponse & { content?: string }) | null;

    const payload: GridXPathPopulateResponse = res
      ? {
          success: Boolean(res.success),
          affectedCount: res.affectedCount ?? 0,
          rows: res.rows ?? [],
          numericCount: res.numericCount ?? 0,
          sum: res.sum ?? 0,
          avg: res.avg ?? 0,
          min: res.min ?? 0,
          max: res.max ?? 0,
          error: res.error,
        }
      : {
          success: false,
          affectedCount: 0,
          rows: [],
          numericCount: 0,
          sum: 0,
          avg: 0,
          min: 0,
          max: 0,
          error: 'No response from engine',
        };

    void webview.postMessage({
      type: 'xpathPopulateResult',
      result: payload,
    } satisfies HostToGridMessage);

    if (!msg.dryRun && res?.success && res.content != null && (res.affectedCount ?? 0) > 0) {
      const ok = await syncAndApply(engineClient, document, res.content);
      if (ok) {
        void vscode.window.setStatusBarMessage(
          `Grid Editor: Populated ${res.affectedCount} cell(s) via XPath`,
          3000,
        );
      }
    }
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    void webview.postMessage({
      type: 'xpathPopulateResult',
      result: {
        success: false,
        affectedCount: 0,
        rows: [],
        numericCount: 0,
        sum: 0,
        avg: 0,
        min: 0,
        max: 0,
        error: text,
      },
    } satisfies HostToGridMessage);
  }
}
