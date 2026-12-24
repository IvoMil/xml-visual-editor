import { XsdCursorTarget } from '../schema-viewer/model/xsd-cursor-resolver';

/**
 * Tracks the most recently focused XML element path (from Text View or Grid View)
 * and XSD declaration target (from XSD Text View) per document URI so switching
 * into the Schema Viewer opens directly expanded & focused at that exact level.
 */
export class ActiveElementTracker {
  private readonly pathByUri = new Map<string, string[]>();
  private readonly xsdTargetByUri = new Map<string, XsdCursorTarget>();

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

  consumeXsdTarget(xsdUri: string): XsdCursorTarget | undefined {
    const val = this.xsdTargetByUri.get(xsdUri);
    if (val) this.xsdTargetByUri.delete(xsdUri);
    return val;
  }

  clear(documentUri: string): void {
    this.pathByUri.delete(documentUri);
    this.xsdTargetByUri.delete(documentUri);
  }
}
