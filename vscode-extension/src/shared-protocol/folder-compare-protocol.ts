import type { CompareViewMode, CompareWhitespaceMode } from './compare-protocol';

export type FolderEntryStatus =
  | 'different'
  | 'unique-left'
  | 'unique-right'
  | 'format-only'
  | 'identical';

export type FolderSyncMark = 'l2r' | 'r2l' | 'delete-right' | 'none';

export interface FolderCompareOptions {
  fileFilter: string;
  compareMode: CompareViewMode;
  asymmetric: boolean;
  subdirs: boolean;
  byContent: boolean;
  ignoreDate: boolean;
  emptyDirs: boolean;
  ignoreComments: boolean;
  ignoreAttributeOrder: boolean;
  compareAsText: boolean;
  whitespaceMode: CompareWhitespaceMode;
}

export const DEFAULT_FOLDER_COMPARE_OPTIONS: FolderCompareOptions = {
  fileFilter: '*.xml',
  compareMode: 'grid',
  asymmetric: false,
  subdirs: true,
  byContent: true,
  ignoreDate: true,
  emptyDirs: false,
  ignoreComments: true,
  ignoreAttributeOrder: true,
  compareAsText: false,
  whitespaceMode: 'normalize',
};

export interface FolderCompareEntry {
  relPath: string;
  dirPath: string;
  fileName: string;
  isDirectory?: boolean;
  status: FolderEntryStatus;
  diffCount: number;
  summary: string;
  leftPath?: string;
  leftSize?: number;
  leftMtime?: string;
  rightPath?: string;
  rightSize?: number;
  rightMtime?: string;
}

export interface FolderCompareState {
  leftDir: string;
  rightDir: string;
  options: FolderCompareOptions;
  scanning: boolean;
  aborted?: boolean;
  progressText?: string;
  error?: string;
  entries: FolderCompareEntry[];
  totalScanned: number;
}

export interface FolderSyncPlanItem {
  relPath: string;
  action: Exclude<FolderSyncMark, 'none'>;
}

export type HostToFolderCompareMessage =
  | { type: 'setState'; state: FolderCompareState }
  | { type: 'setProgress'; text: string };

export type FolderCompareToHostMessage =
  | { type: 'ready' }
  | { type: 'browseDir'; side: 'left' | 'right' }
  | { type: 'swapDirs' }
  | { type: 'runCompare'; leftDir: string; rightDir: string; options: FolderCompareOptions }
  | { type: 'abortCompare' }
  | { type: 'updateOptions'; options: FolderCompareOptions }
  | { type: 'openFileCompare'; relPath: string; mode: CompareViewMode }
  | { type: 'viewFile'; side: 'left' | 'right'; relPath: string }
  | { type: 'editFile'; side: 'left' | 'right'; relPath: string }
  | { type: 'renameFile'; side: 'left' | 'right'; relPath: string }
  | { type: 'revealFile'; side: 'left' | 'right'; relPath: string }
  | { type: 'deleteFiles'; side: 'left' | 'right' | 'both'; relPaths: string[] }
  | { type: 'copySingle'; relPath: string; direction: 'leftToRight' | 'rightToLeft' }
  | { type: 'synchronize'; plan: FolderSyncPlanItem[] }
  | { type: 'exportReport'; format: 'html' | 'csv' };
