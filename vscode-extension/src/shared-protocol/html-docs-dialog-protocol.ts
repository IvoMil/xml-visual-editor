import type { DiagramThemeId } from '../schema-viewer/model/diagram-theme-palette';

export type HtmlDocsDensity = 'comfortable' | 'compact';

export interface HtmlDocsPartialContext {
  elementName: string;
  elementPath: string[];
  typeName?: string;
  sourceFile?: string;
  sourceLine?: number;
}

export interface HtmlDocsBatchModeInfo {
  schemaCount: number;
  sourceFileCount: number;
  defaultOutputDir: string;
  schemaNames?: string[];
  skippedXmlFiles?: Array<{ fileName: string; reason: string }>;
}

export interface HtmlDocsDialogInitData {
  schemaFileName: string;
  schemaBaseName: string;
  schemaFilePath: string;
  partialContext?: HtmlDocsPartialContext;
  batchMode?: HtmlDocsBatchModeInfo;
  defaultDiagramTheme: DiagramThemeId;
  activeVsCodeThemeKind: 'light' | 'dark' | 'highContrast' | 'highContrastLight';
  defaultScope: 'full' | 'subtree';
  defaultIncludeDiagrams: boolean;
  defaultIncludeChildDiagrams: boolean;
  defaultLayoutDensity?: HtmlDocsDensity;
}

export interface HtmlDocsDialogSelection {
  scope: 'full' | 'subtree';
  includeDiagrams: boolean;
  includeChildDiagrams: boolean;
  diagramTheme: DiagramThemeId;
  layoutDensity?: HtmlDocsDensity;
  outputDir?: string;
  generateIndex?: boolean;
}

export type HostToHtmlDocsDialogMessage =
  | { type: 'init'; data: HtmlDocsDialogInitData }
  | { type: 'outputDirSelected'; path: string }
  | { type: 'error'; message: string };

export type HtmlDocsDialogToHostMessage =
  | { type: 'ready' }
  | { type: 'browseOutputDir' }
  | { type: 'submit'; selection: HtmlDocsDialogSelection }
  | { type: 'cancel' };

/**
 * Computes a descriptive default filename reflecting user choices + `-xve` postfix
 * (e.g. `grids-docs-diagrams-xve.html`, `grids-firstCellCenter-docs-nodiagrams-xve.html`).
 */
export function buildSuggestedHtmlFilename(
  schemaBaseName: string,
  options: {
    includeDiagrams: boolean;
    includeChildDiagrams: boolean;
    scope: 'full' | 'subtree';
  },
  subElementName?: string,
): string {
  const safeBase = (schemaBaseName || 'schema').replace(/[^\w.-]/g, '_');
  const scopePart =
    options.scope === 'subtree' && subElementName
      ? `-${subElementName.replace(/[^\w.-]/g, '_')}`
      : '';
  const diagPart = !options.includeDiagrams
    ? '-nodiagrams'
    : options.includeChildDiagrams
      ? '-diagrams'
      : '-root-diagram';
  return `${safeBase}${scopePart}-docs${diagPart}-xve.html`;
}
