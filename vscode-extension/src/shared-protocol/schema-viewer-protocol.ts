/**
 * Typed JSON protocol between Extension Host (or standalone harness)
 * and the Interactive XSD Schema Viewer webview.
 */

import type { DiagramThemeId } from '../schema-viewer/model/diagram-theme-palette';
import type { DisableFeaturePayload } from './toolbar-menu-protocol';

export type CompositorKind = 'sequence' | 'choice' | 'all' | 'group';
export type SchemaViewMode = 'diagram' | 'list';

export type SchemaListEntryKind =
  | 'include'
  | 'import'
  | 'element'
  | 'complexType'
  | 'simpleType'
  | 'group'
  | 'attributeGroup'
  | 'attribute'
  | 'comment';

export interface SchemaListEntry {
  id: string;
  kind: SchemaListEntryKind;
  name: string;
  typeName?: string;
  location?: string;
  namespaceUri?: string;
  documentation?: string;
  source?: SchemaSourceLocation;
  /** True when the entry can open a content-model diagram (element, complexType, group, simpleType). */
  canOpenDiagram?: boolean;
}

export interface SchemaSourceLocation {
  file: string;
  line: number;
  fullPath?: string;
}

export interface SchemaAttributeInfo {
  name: string;
  type: string;
  use: 'required' | 'optional' | 'prohibited';
  defaultValue?: string;
  fixedValue?: string;
  documentation?: string;
  source?: SchemaSourceLocation;
}

export interface SchemaFacetsInfo {
  baseType?: string;
  enumerations?: string[];
  pattern?: string;
  minInclusive?: string;
  maxInclusive?: string;
  minLength?: number;
  maxLength?: number;
}

export interface SchemaCompositorNode {
  id: string;
  kind: CompositorKind;
  label?: string;
  minOccurs: number;
  maxOccurs: number | null; // null = unbounded
  children: SchemaChildItem[];
}

export interface SchemaElementNode {
  id: string;
  name: string;
  prefix?: string;
  typeName?: string;
  typePrefix?: string;
  isSimpleContent: boolean;
  minOccurs: number;
  maxOccurs: number | null; // null = unbounded
  defaultValue?: string;
  fixedValue?: string;
  documentation?: string;
  appinfo?: string;
  hasChildren: boolean;
  isRecursive?: boolean;
  attributes?: SchemaAttributeInfo[];
  compositor?: SchemaCompositorNode;
  facets?: SchemaFacetsInfo;
  source?: SchemaSourceLocation;
  /** Optional named complexType label rendered on the XMLSpy dashed enclosure */
  enclosureTypeName?: string;
}

export type SchemaChildItem =
  | { itemKind: 'element'; element: SchemaElementNode }
  | { itemKind: 'compositor'; compositor: SchemaCompositorNode };

export interface SchemaGlobalSymbol {
  id: string;
  name: string;
  prefix?: string;
  kind: 'element' | 'complexType' | 'simpleType' | 'group' | 'attributeGroup';
  documentation?: string;
  source?: SchemaSourceLocation;
}

export interface SchemaOverview {
  schemaId: string;
  title: string;
  targetNamespace?: string;
  defaultPrefix?: string;
  files: string[];
  rootElements: SchemaGlobalSymbol[];
  complexTypes: SchemaGlobalSymbol[];
  simpleTypes: SchemaGlobalSymbol[];
  groups?: SchemaGlobalSymbol[];
  listEntries?: SchemaListEntry[];
}

export type HostToSchemaViewerMessage =
  | {
      type: 'loadSchema';
      overview: SchemaOverview;
      rootNode: SchemaElementNode;
      initialExpandedIds?: string[];
      selectedNodeId?: string;
      initialViewMode?: SchemaViewMode;
    }
  | {
      type: 'setViewMode';
      mode: SchemaViewMode;
    }
  | {
      type: 'setDiagramTheme';
      theme: DiagramThemeId;
    }
  | {
      type: 'uiConfig';
      hiddenToolbarButtons: string[];
      showInlineDocs: boolean;
      showAttributes: boolean;
    }
  | {
      type: 'expandNodeResult';
      nodeId: string;
      compositor?: SchemaCompositorNode;
      attributes?: SchemaAttributeInfo[];
      enclosureTypeName?: string;
    }
  | {
      type: 'showMessage';
      message: string;
      canLoadSchema?: boolean;
    };

export type SchemaViewerToHostMessage =
  | { type: 'ready' }
  | {
      type: 'elementSelected';
      nodeId: string;
      elementName: string;
      typeName?: string;
      elementPath: string[];
      source?: SchemaSourceLocation;
    }
  | {
      type: 'requestExpand';
      nodeId: string;
      elementName: string;
      typeName?: string;
      ancestorTypes?: string[];
    }
  | { type: 'selectRootSymbol'; symbolId: string; kind: SchemaGlobalSymbol['kind'] }
  | { type: 'copyXPath'; xpath: string }
  | { type: 'openSourceLocation'; file: string; line: number; fullPath?: string }
  | { type: 'switchToTextView'; file?: string; line?: number; fullPath?: string }
  | { type: 'switchXsdView'; targetView: 'diagram' | 'list' | 'grid' | 'text'; symbolName?: string; line?: number }
  | { type: 'openIncludeFile'; location: string }
  | { type: 'requestLoadSchema' }
  | { type: 'exportSvg'; svgContent: string; suggestedFilename: string }
  | { type: 'exportHtmlDocs' }
  | { type: 'setDiagramTheme'; theme: DiagramThemeId }
  | { type: 'generateSampleXml'; rootElement?: string }
  | { type: 'disableFeature'; payload: DisableFeaturePayload }
  | { type: 'openSettings'; query?: string };
