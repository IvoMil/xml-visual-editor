import { XsdCursorTarget } from '../schema-viewer/model/xsd-cursor-resolver';

/**
 * Tracks the most recently focused XML element path (from Text View or Grid View)
 * and XSD declaration target (from XSD Text View) per document URI so switching
 * into the Schema Viewer opens directly expanded & focused at that exact level.
 */
export interface IncludedAnchor {
  elementPath: string[];
  localLine: number;
  localGridNodeId?: string;
  sourceFile?: string;
  sourceLine?: number;
}

export class ActiveElementTracker {
  private readonly pathByUri = new Map<string, string[]>();
  private readonly xsdTargetByUri = new Map<string, XsdCursorTarget>();
  private readonly gridNodeIdByUri = new Map<string, string>();
  private readonly xsdLineByUri = new Map<string, number>();
  private readonly includedAnchorByUri = new Map<string, IncludedAnchor>();

  setPath(documentUri: string, elementPath: readonly string[]): void {
    if (!documentUri) return;
    const clean = elementPath.map((s) => s.trim()).filter((s) => s.length > 0);
    if (clean.length > 0) {
      this.pathByUri.set(documentUri, clean);
      this.xsdTargetByUri.delete(documentUri);
    }
  }

  getPath(documentUri: string): string[] {
    return this.pathByUri.get(documentUri)?.slice() ?? [];
  }

  setXsdTarget(xsdUri: string, target: XsdCursorTarget): void {
    if (!xsdUri) return;
    if (target.typeName || target.elementName) {
      this.xsdTargetByUri.set(xsdUri, { ...target });
      this.pathByUri.delete(xsdUri);
    }
  }

  getXsdTarget(xsdUri: string): XsdCursorTarget | undefined {
    const val = this.xsdTargetByUri.get(xsdUri);
    return val ? { ...val } : undefined;
  }

  consumeXsdTarget(xsdUri: string): XsdCursorTarget | undefined {
    const val = this.xsdTargetByUri.get(xsdUri);
    if (val) this.xsdTargetByUri.delete(xsdUri);
    return val;
  }

  setGridNodeId(documentUri: string, nodeId: string): void {
    if (documentUri && nodeId) this.gridNodeIdByUri.set(documentUri, nodeId);
  }

  getGridNodeId(documentUri: string): string | undefined {
    return this.gridNodeIdByUri.get(documentUri);
  }

  setXsdLine(xsdUri: string, line: number): void {
    if (xsdUri && line > 0) this.xsdLineByUri.set(xsdUri, line);
  }

  getXsdLine(xsdUri: string): number | undefined {
    return this.xsdLineByUri.get(xsdUri);
  }

  setIncludedAnchor(xsdUri: string, anchor: IncludedAnchor | undefined): void {
    if (!xsdUri) return;
    if (anchor) this.includedAnchorByUri.set(xsdUri, { ...anchor, elementPath: anchor.elementPath.slice() });
    else this.includedAnchorByUri.delete(xsdUri);
  }

  getIncludedAnchor(xsdUri: string): IncludedAnchor | undefined {
    return this.includedAnchorByUri.get(xsdUri);
  }

  /** True if the current Text line or Grid node still matches the stored included-element anchor. */
  matchesIncludedAnchor(xsdUri: string, line?: number, gridNodeId?: string): boolean {
    const anchor = this.includedAnchorByUri.get(xsdUri);
    if (!anchor) return false;
    if (line !== undefined && line === anchor.localLine) return true;
    if (gridNodeId && anchor.localGridNodeId) {
      const norm = (s: string): string => s.replace(/\[1\]/g, '');
      if (norm(gridNodeId) === norm(anchor.localGridNodeId)) return true;
    }
    return false;
  }

  clear(documentUri: string): void {
    this.pathByUri.delete(documentUri);
    this.xsdTargetByUri.delete(documentUri);
    this.gridNodeIdByUri.delete(documentUri);
    this.xsdLineByUri.delete(documentUri);
    this.includedAnchorByUri.delete(documentUri);
  }
}
