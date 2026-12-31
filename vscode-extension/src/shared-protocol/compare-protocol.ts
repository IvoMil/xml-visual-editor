import type { GridTreeNodeData } from '../grid-view/grid-view-types';

export type CompareViewMode = 'grid' | 'text';
export type CompareWhitespaceMode = 'as-is' | 'normalize' | 'strip';

export interface XmlCompareSettings {
  viewMode: CompareViewMode;
  detailedDiff: boolean;
  textualOnly: boolean;
  whitespaceMode: CompareWhitespaceMode;
  ignoreCase: boolean;
  preserveNodeNameCase: boolean;
  ignoreNamespace: boolean;
  ignorePrefixes: boolean;
  ignoreChildOrder: boolean;
  ignoreAttributeOrder: boolean;
  resolveEntities: boolean;
  ignoreText: boolean;
  ignoreDepth: boolean;
  ignoreAttributes: boolean;
  ignoreCData: boolean;
  ignoreComments: boolean;
  ignorePI: boolean;
  ignoreDoctype: boolean;
  ignoreXmlDeclaration: boolean;
  showSettingsBeforeCompare: boolean;
}

export const DEFAULT_XML_COMPARE_SETTINGS: XmlCompareSettings = {
  viewMode: 'grid',
  detailedDiff: true,
  textualOnly: false,
  whitespaceMode: 'normalize',
  ignoreCase: false,
  preserveNodeNameCase: true,
  ignoreNamespace: false,
  ignorePrefixes: true,
  ignoreChildOrder: false,
  ignoreAttributeOrder: true,
  resolveEntities: true,
  ignoreText: false,
  ignoreDepth: false,
  ignoreAttributes: false,
  ignoreCData: false,
  ignoreComments: true,
  ignorePI: true,
  ignoreDoctype: false,
  ignoreXmlDeclaration: false,
  showSettingsBeforeCompare: true,
};

export interface CompareGridRow {
  rowIndex: number;
  depth: number;
  kind: 'element' | 'attribute' | 'comment' | 'pi' | 'text';
  status: 'equal' | 'modified' | 'added' | 'removed';
  diffIndex: number;
  leftName: string;
  leftValue: string;
  leftNodeId: string;
  leftLine: number;
  rightName: string;
  rightValue: string;
  rightNodeId: string;
  rightLine: number;
}

export interface CompareDiffItem {
  diffIndex: number;
  kind: 'modified' | 'added' | 'removed';
  nodeKind: 'element' | 'attribute' | 'comment' | 'pi';
  path: string;
  leftNodeId: string;
  rightNodeId: string;
  leftParentId: string;
  rightParentId: string;
  attrName: string;
  leftInsertPos: number;
  rightInsertPos: number;
  leftValue: string;
  rightValue: string;
  leftXml: string;
  rightXml: string;
  leftLine: number;
  rightLine: number;
  gridRowIndex: number;
}

export interface CompareSessionState {
  leftLabel: string;
  rightLabel: string;
  leftPath: string;
  rightPath: string;
  leftReadOnly: boolean;
  rightReadOnly: boolean;
  canUndo: boolean;
  settings: XmlCompareSettings;
  showSettingsModal: boolean;
  isInitialSetup: boolean;
  loading: boolean;
  error?: string;
  gridRows: CompareGridRow[];
  leftGridTree?: GridTreeNodeData;
  rightGridTree?: GridTreeNodeData;
  diffs: CompareDiffItem[];
  leftText: string;
  rightText: string;
  activeDiffIndex: number;
}

export type HostToCompareMessage =
  | { type: 'setState'; state: CompareSessionState }
  | { type: 'openSettings' }
  | { type: 'setError'; error: string };

export type CompareToHostMessage =
  | { type: 'ready' }
  | { type: 'refreshCompare' }
  | { type: 'selectFile'; side: 'left' | 'right' }
  | { type: 'swapSides' }
  | { type: 'applySettings'; settings: XmlCompareSettings; restartCompare: boolean }
  | { type: 'cancelInitialSettings' }
  | { type: 'mergeDiff'; diffIndex: number; direction: 'leftToRight' | 'rightToLeft' }
  | { type: 'mergeDiffBatch'; diffIndices: number[]; direction: 'leftToRight' | 'rightToLeft' }
  | { type: 'applyTextContent'; targetSide: 'left' | 'right'; content: string }
  | { type: 'undoMerge' }
  | { type: 'exportReport'; format: 'html' | 'csv' }
  | { type: 'done' };
