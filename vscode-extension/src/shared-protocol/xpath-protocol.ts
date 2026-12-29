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
}

export interface XPathEvalResponse {
  success: boolean;
  resultType: 'nodeset' | 'string' | 'number' | 'boolean' | '';
  scalarValue: string;
  matches: XPathMatchItem[];
  totalMatches: number;
  truncated: boolean;
  error: string;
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
    };

export type XPathToHostMessage =
  | { type: 'ready' }
  | { type: 'evaluate'; expression: string; highlight: boolean }
  | { type: 'toggleHighlight'; highlight: boolean }
  | { type: 'clearHighlights' }
  | {
      type: 'jumpToMatch';
      line: number;
      column: number;
      nodeId: string;
      attrName?: string;
    }
  | {
      type: 'copyResults';
      mode: 'xml' | 'csv';
      text: string;
    };
