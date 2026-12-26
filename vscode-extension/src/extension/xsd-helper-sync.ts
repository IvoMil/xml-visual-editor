import * as vscode from 'vscode';
import { EngineClient } from '../engine/engine-client';
import { SchemaService } from '../services/schema-service';
import { ElementsPanelProvider } from '../panels/elements-panel';
import { AttributesPanelProvider } from '../panels/attributes-panel';
import { InfoPanelProvider } from '../panels/info-panel';
import { XmlActionsProvider } from '../panels/xml-actions-provider';
import { ActiveElementTracker } from '../services/active-element-tracker';
import { resolveXsdCursorTarget } from '../schema-viewer/model/xsd-cursor-resolver';
import { findXmlNodeIdAtOffset, findXmlNodeOffset } from '../utils/xml-node-locator';
import { buildXsdHelperSnapshot } from '../schema-viewer/model/xsd-meta-catalog';
import {
  buildXsdAttributesPayload,
  buildXsdInfoDetails,
} from '../panels/xsd-helper-renderer';

export interface XsdHelperSyncDeps {
  engineClient: EngineClient;
  schemaService: SchemaService;
  elementsPanelProvider: ElementsPanelProvider;
  attributesPanelProvider: AttributesPanelProvider;
  infoPanelProvider: InfoPanelProvider;
  xmlActionsProvider: XmlActionsProvider;
  activeElementTracker?: ActiveElementTracker;
}

export function isXsdDocumentUri(uriStr: string | undefined): boolean {
  return Boolean(uriStr && uriStr.toLowerCase().endsWith('.xsd'));
}

/** Record an XSD Grid View selection into ActiveElementTracker for Diagram/List/Text round-trips. */
export function recordReadOnlyXsdGridSelection(
  tracker: ActiveElementTracker | undefined,
  document: vscode.TextDocument,
  nodeId: string,
  elementPath: string[],
): void {
  if (!tracker || !nodeId) return;
  const uriKey = document.uri.toString();
  tracker.setGridNodeId(uriKey, nodeId);
  const text = document.getText();
  const span = findXmlNodeOffset(text, nodeId, elementPath);
  if (!span) return;
  const line = document.positionAt(span.startOffset).line + 1;
  tracker.setXsdLine(uriKey, line);
  // If user is still on the local reference for an included element (e.g. <group ref="GridProjection"/>),
  // preserve the exact included Diagram elementPath instead of clobbering it!
  if (tracker.matchesIncludedAnchor(uriKey, line, nodeId)) {
    const anchor = tracker.getIncludedAnchor(uriKey);
    if (anchor) tracker.setPath(uriKey, anchor.elementPath);
    return;
  }
  tracker.setIncludedAnchor(uriKey, undefined);
  const target = resolveXsdCursorTarget(text, span.startOffset + 1);
  if (target.typeName || target.elementName) {
    tracker.setXsdTarget(uriKey, target);
  }
}

/**
 * Sync the 3 Helper Panels (Elements, Attributes, Info) in read-only mode
 * when inspecting an `.xsd` file in XSD Text View or XSD Grid View.
 *
 * Displays pure W3C XML Schema 1.0 construct metadata for the selected XSD tag
 * (never mixed with target-XML component trees, which belong in Diagram/List View).
 */
export function syncXsdHelperPanels(
  docUri: vscode.Uri,
  docText: string,
  offset: number,
  elementName: string,
  deps: XsdHelperSyncDeps,
): Promise<void> {
  const {
    elementsPanelProvider,
    attributesPanelProvider,
    infoPanelProvider,
    xmlActionsProvider,
    activeElementTracker,
  } = deps;

  if (activeElementTracker) {
    const uriKey = docUri.toString();
    const nid = findXmlNodeIdAtOffset(docText, offset);
    if (nid) activeElementTracker.setGridNodeId(uriKey, nid);
    const lineNum = docText.slice(0, Math.max(0, offset)).split('\n').length;
    activeElementTracker.setXsdLine(uriKey, lineNum);
    if (activeElementTracker.matchesIncludedAnchor(uriKey, lineNum, nid ?? undefined)) {
      const anchor = activeElementTracker.getIncludedAnchor(uriKey);
      if (anchor) activeElementTracker.setPath(uriKey, anchor.elementPath);
    } else {
      activeElementTracker.setIncludedAnchor(uriKey, undefined);
      const xsdTarget = resolveXsdCursorTarget(docText, offset);
      if (xsdTarget.typeName || xsdTarget.elementName) {
        activeElementTracker.setXsdTarget(uriKey, xsdTarget);
      }
    }
  }

  void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.isXmlFileOpen', true);
  xmlActionsProvider.setActiveFile(docUri.fsPath);
  const fileName = docUri.fsPath.split(/[\\/]/).pop() ?? docUri.fsPath;
  xmlActionsProvider.setSchema(fileName, docUri.fsPath);

  const snapshot = buildXsdHelperSnapshot(docText, offset, elementName);
  if (!snapshot) return Promise.resolve();

  elementsPanelProvider.showReadOnlyXsdMeta(
    snapshot.construct.tag,
    snapshot.construct.allowedChildren,
  );
  const attrPayload = buildXsdAttributesPayload(snapshot);
  attributesPanelProvider.showReadOnlyAttributes(attrPayload.elementName, attrPayload.attributes);
  infoPanelProvider.showReadOnlyDetails(buildXsdInfoDetails(snapshot));
  return Promise.resolve();
}
