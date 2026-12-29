/**
 * Document lifecycle helpers — open handling and status-bar updates.
 * Extracted from extension.ts to keep that file under the 500-line limit.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { type EngineClient } from '../engine/engine-client';
import { type ValidationService } from '../services/validation-service';
import { type SchemaService } from '../services/schema-service';
import { type CursorTrackingService } from '../services/cursor-tracking-service';
import { type XmlStatusBarController } from '../services/xml-status-bar';

export interface DocumentHandlerDeps {
  schemaService: SchemaService | undefined;
  statusBar: XmlStatusBarController | undefined;
  engineClient: EngineClient | undefined;
  cursorTrackingService: CursorTrackingService | undefined;
  validationService: ValidationService | undefined;
}

export async function handleDocumentOpen(
  document: vscode.TextDocument,
  deps: DocumentHandlerDeps,
): Promise<void> {
  if (document.languageId !== 'xml') {
    return;
  }

  const { schemaService, statusBar, engineClient, cursorTrackingService, validationService } = deps;
  const docUri = document.uri.toString();

  // Sync document content to engine FIRST so Grid Editor can fetch tree immediately
  if (engineClient?.isReady()) {
    await engineClient
      .sendRequest('document.update', { doc_id: docUri, content: document.getText() }, 60000)
      .catch(() => {
        /* Engine may not support document.update yet */
      });
  }

  // Try to auto-load schema
  const schemaLoadResult = (await schemaService?.loadSchemaForDocument(document)) ?? 'no-reference';

  const isCurrentActiveDoc = (): boolean => {
    const activeUri = vscode.window.activeTextEditor?.document.uri.toString();
    return !activeUri || activeUri === document.uri.toString();
  };

  // Update status bar with human-readable schema filename (only if this document is still active)
  const schemaId = schemaService?.getSchemaIdForDocument(docUri);
  const schemaPath = schemaService?.getSchemaFilePathForDocument(docUri);
  if (isCurrentActiveDoc()) {
    const displayName = schemaPath ? path.basename(schemaPath) : (schemaId ?? '');
    statusBar?.setSchema(displayName, schemaPath);
  }

  // Refresh panels in case schema was just loaded
  if (isCurrentActiveDoc()) {
    cursorTrackingService?.forceRefresh();
  }

  // Brief yield before heavy full-document validation so an opening Grid Editor can render first
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Validate
  await validationService?.validateFull(document);

  // Update status bar with validation status
  if (isCurrentActiveDoc()) {
    const diagnosticCount = vscode.languages.getDiagnostics(document.uri).length;
    if (schemaLoadResult === 'load-failed' && diagnosticCount === 0) {
      // Schema reference found but couldn't be loaded — don't show misleading "Valid"
      statusBar?.setValidationStatus(-2);
    } else {
      statusBar?.setValidationStatus(diagnosticCount);
    }
  }
}

export function updateStatusBar(
  statusBarItem: vscode.StatusBarItem | undefined,
  state: 'ready' | 'starting' | 'error',
): void {
  if (!statusBarItem) {
    return;
  }

  switch (state) {
    case 'ready':
      statusBarItem.text = '$(check) XVE: Ready';
      statusBarItem.tooltip = 'XML Visual Editor engine is running';
      statusBarItem.backgroundColor = undefined;
      break;
    case 'starting':
      statusBarItem.text = '$(loading~spin) XVE: Starting...';
      statusBarItem.tooltip = 'XML Visual Editor engine is starting';
      statusBarItem.backgroundColor = undefined;
      break;
    case 'error':
      statusBarItem.text = '$(error) XVE: Error';
      statusBarItem.tooltip = 'XML Visual Editor engine encountered an error';
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      break;
  }
}
