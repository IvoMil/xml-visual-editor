import type { DisableFeaturePayload } from './toolbar-menu-protocol';

export type XPathEngineMode = 'auto' | '1.0' | '3.1';
export type XPathScopeMode = 'file' | 'open' | 'folder';

export interface SavedXPathQuery {
  id: string;
  name: string;
  expression: string;
  engine: XPathEngineMode;
  scope: XPathScopeMode;
  glob?: string;
  description?: string;
  source: 'workspace' | 'user';
}

export interface XPathMatchItem {
  kind: 'element' | 'attribute' | 'text' | 'comment' | 'other';
  nodeId: string;
  xpath: string;
  name: string;
  value: string;
  xmlSnippet: string;
  line: number;
  column: number;
  attrName?: string;
  filePath?: string;
  relativePath?: string;
}

export interface XPathEvalResponse {
  success: boolean;
  resultType: 'nodeset' | 'string' | 'number' | 'boolean' | '';
  scalarValue: string;
  matches: XPathMatchItem[];
  totalMatches: number;
  truncated: boolean;
  error: string;
  engineUsed?: '1.0' | '3.1';
  scopeUsed?: XPathScopeMode;
  filesScanned?: number;
  filesMatched?: number;
  skippedFiles?: number;
  scalarItems?: string[];
}

export type HostToXPathMessage =
  | {
      type: 'activeDocument';
      fileName: string;
      uri: string;
      isGrid: boolean;
      hasDocument: boolean;
    }
  | {
      type: 'evalResult';
      expression: string;
      result: XPathEvalResponse;
    }
  | {
      type: 'history';
      items: string[];
    }
  | {
      type: 'config';
      engine: XPathEngineMode;
      scope: XPathScopeMode;
      folderPath: string;
      folderGlob: string;
      hiddenToolbarButtons?: string[];
    }
  | {
      type: 'savedQueries';
      queries: SavedXPathQuery[];
      queriesFilePath: string;
    }
  | {
      type: 'progress';
      running: boolean;
      message: string;
    };

export type XPathToHostMessage =
  | { type: 'ready' }
  | {
      type: 'evaluate';
      expression: string;
      highlight: boolean;
      engine?: XPathEngineMode;
      scope?: XPathScopeMode;
      folderGlob?: string;
    }
  | { type: 'toggleHighlight'; highlight: boolean }
  | { type: 'clearHighlights' }
  | { type: 'setEngine'; engine: XPathEngineMode }
  | { type: 'setScope'; scope: XPathScopeMode; folderGlob?: string }
  | { type: 'pickFolder' }
  | { type: 'cancelQuery' }
  | { type: 'saveQuery'; query: Omit<SavedXPathQuery, 'id'> }
  | { type: 'deleteQuery'; id: string; source: 'workspace' | 'user' }
  | { type: 'exportResults'; format: 'csv' | 'json'; text: string }
  | {
      type: 'jumpToMatch';
      line: number;
      column: number;
      nodeId: string;
      attrName?: string;
      filePath?: string;
    }
  | {
      type: 'copyResults';
      mode: 'xml' | 'csv' | 'json';
      text: string;
    }
  | { type: 'disableFeature'; payload: DisableFeaturePayload }
  | { type: 'openSettings'; query?: string };
