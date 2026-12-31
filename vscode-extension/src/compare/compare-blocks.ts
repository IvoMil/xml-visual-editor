import type { CompareDiffItem } from '../shared-protocol/compare-protocol';

export interface AlignedTextRow {
  rowIndex: number;
  leftLine: number | null;
  leftContent: string;
  rightLine: number | null;
  rightContent: string;
  status: 'equal' | 'modified' | 'added' | 'removed';
  blockIndex: number;
}

export interface TextDiffBlock {
  blockIndex: number;
  startRow: number;
  endRow: number;
  kind: 'modified' | 'added' | 'removed';
  leftLineStart: number | null;
  leftLineEnd: number | null;
  rightLineStart: number | null;
  rightLineEnd: number | null;
}

export interface GridDiffBlock {
  blockIndex: number;
  kind: 'modified' | 'added' | 'removed';
  groupKey: string;
  path: string;
  diffIndices: number[];
  leftNodeIds: string[];
  rightNodeIds: string[];
  leftCellKeys: string[];
  rightCellKeys: string[];
}

export interface InlineSpan {
  text: string;
  changed: boolean;
}

export function computeInlineDiff(a: string, b: string): { left: InlineSpan[]; right: InlineSpan[] } {
  if (a === b) {
    return { left: [{ text: a, changed: false }], right: [{ text: b, changed: false }] };
  }
  let prefix = 0;
  const maxPrefix = Math.min(a.length, b.length);
  while (prefix < maxPrefix && a[prefix] === b[prefix]) prefix++;

  let suffix = 0;
  const maxSuffix = Math.min(a.length - prefix, b.length - prefix);
  while (suffix < maxSuffix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;

  const build = (str: string): InlineSpan[] => {
    const out: InlineSpan[] = [];
    if (prefix > 0) out.push({ text: str.slice(0, prefix), changed: false });
    const mid = str.slice(prefix, str.length - suffix);
    if (mid.length > 0) out.push({ text: mid, changed: true });
    if (suffix > 0) out.push({ text: str.slice(str.length - suffix), changed: false });
    return out;
  };
  return { left: build(a), right: build(b) };
}

export function alignTextLines(
  leftText: string,
  rightText: string,
  ignoreCase = false,
  normalizeSpaces = false,
): { rows: AlignedTextRow[]; blocks: TextDiffBlock[] } {
  const leftLines = leftText.length === 0 ? [] : leftText.replace(/\r\n/g, '\n').split('\n');
  const rightLines = rightText.length === 0 ? [] : rightText.replace(/\r\n/g, '\n').split('\n');

  const normLine = (line: string): string => {
    let s = line;
    if (normalizeSpaces) s = s.trim().replace(/\s+/g, ' ');
    if (ignoreCase) s = s.toLowerCase();
    return s;
  };

  const lNorm = leftLines.map(normLine);
  const rNorm = rightLines.map(normLine);
  const m = leftLines.length;
  const n = rightLines.length;
  const rows: AlignedTextRow[] = [];

  if (m * n <= 2_500_000) {
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (lNorm[i] === rNorm[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m || j < n) {
      if (i < m && j < n && lNorm[i] === rNorm[j]) {
        rows.push({
          rowIndex: rows.length,
          leftLine: i + 1,
          leftContent: leftLines[i],
          rightLine: j + 1,
          rightContent: rightLines[j],
          status: 'equal',
          blockIndex: -1,
        });
        i++;
        j++;
      } else {
        const remStart = i;
        const addStart = j;
        while (i < m && (j >= n || dp[i + 1][j] >= dp[i][j + 1]) && (j >= n || lNorm[i] !== rNorm[j])) {
          i++;
        }
        while (j < n && (i >= m || dp[i][j + 1] > dp[i + 1][j]) && (i >= m || lNorm[i] !== rNorm[j])) {
          j++;
        }
        const remCount = i - remStart;
        const addCount = j - addStart;
        const paired = Math.max(remCount, addCount);
        for (let k = 0; k < paired; k++) {
          const hasL = k < remCount;
          const hasR = k < addCount;
          rows.push({
            rowIndex: rows.length,
            leftLine: hasL ? remStart + k + 1 : null,
            leftContent: hasL ? leftLines[remStart + k] : '',
            rightLine: hasR ? addStart + k + 1 : null,
            rightContent: hasR ? rightLines[addStart + k] : '',
            status: hasL && hasR ? 'modified' : hasL ? 'removed' : 'added',
            blockIndex: -1,
          });
        }
      }
    }
  } else {
    const maxLen = Math.max(m, n);
    for (let idx = 0; idx < maxLen; idx++) {
      const hasL = idx < m;
      const hasR = idx < n;
      const eq = hasL && hasR && lNorm[idx] === rNorm[idx];
      rows.push({
        rowIndex: rows.length,
        leftLine: hasL ? idx + 1 : null,
        leftContent: hasL ? leftLines[idx] : '',
        rightLine: hasR ? idx + 1 : null,
        rightContent: hasR ? rightLines[idx] : '',
        status: eq ? 'equal' : hasL && hasR ? 'modified' : hasL ? 'removed' : 'added',
        blockIndex: -1,
      });
    }
  }

  const blocks: TextDiffBlock[] = [];
  let r = 0;
  while (r < rows.length) {
    if (rows[r].status === 'equal') {
      r++;
      continue;
    }
    const startRow = r;
    let hasLeft = false;
    let hasRight = false;
    let leftStart: number | null = null;
    let leftEnd: number | null = null;
    let rightStart: number | null = null;
    let rightEnd: number | null = null;
    const bIdx = blocks.length;
    while (r < rows.length && rows[r].status !== 'equal') {
      rows[r].blockIndex = bIdx;
      if (rows[r].leftLine !== null) {
        hasLeft = true;
        if (leftStart === null) leftStart = rows[r].leftLine;
        leftEnd = rows[r].leftLine;
      }
      if (rows[r].rightLine !== null) {
        hasRight = true;
        if (rightStart === null) rightStart = rows[r].rightLine;
        rightEnd = rows[r].rightLine;
      }
      r++;
    }
    blocks.push({
      blockIndex: bIdx,
      startRow,
      endRow: r - 1,
      kind: hasLeft && hasRight ? 'modified' : hasLeft ? 'removed' : 'added',
      leftLineStart: leftStart,
      leftLineEnd: leftEnd,
      rightLineStart: rightStart,
      rightLineEnd: rightEnd,
    });
  }

  return { rows, blocks };
}

/**
 * Applies a Left->Right or Right->Left merge for ANY arbitrary aligned row span
 * [startRow..endRow] (either a full connected diff block or a manual multi-line selection).
 */
export function applyTextSelectionMerge(
  leftText: string,
  rightText: string,
  rows: readonly AlignedTextRow[],
  startRow: number,
  endRow: number,
  direction: 'leftToRight' | 'rightToLeft',
): string {
  const lo = Math.max(0, Math.min(startRow, endRow));
  const hi = Math.min(rows.length - 1, Math.max(startRow, endRow));
  const targetRaw = direction === 'leftToRight' ? rightText : leftText;
  const eol = targetRaw.includes('\r\n') ? '\r\n' : '\n';
  const targetLines = targetRaw.length === 0 ? [] : targetRaw.replace(/\r\n/g, '\n').split('\n');

  const sourceSlice: string[] = [];
  let targetFirstLine: number | null = null;
  let targetLastLine: number | null = null;

  for (let i = lo; i <= hi; i++) {
    const row = rows[i];
    const srcLine = direction === 'leftToRight' ? row.leftLine : row.rightLine;
    const srcContent = direction === 'leftToRight' ? row.leftContent : row.rightContent;
    const tgtLine = direction === 'leftToRight' ? row.rightLine : row.leftLine;
    if (srcLine !== null) sourceSlice.push(srcContent);
    if (tgtLine !== null) {
      if (targetFirstLine === null) targetFirstLine = tgtLine;
      targetLastLine = tgtLine;
    }
  }

  if (targetFirstLine !== null && targetLastLine !== null) {
    targetLines.splice(targetFirstLine - 1, targetLastLine - targetFirstLine + 1, ...sourceSlice);
  } else {
    // Target had only missing placeholder rows in [lo..hi]: insert right after nearest preceding target line
    let insertAt = 0;
    for (let i = lo - 1; i >= 0; i--) {
      const prevTgt = direction === 'leftToRight' ? rows[i].rightLine : rows[i].leftLine;
      if (prevTgt !== null) {
        insertAt = prevTgt;
        break;
      }
    }
    targetLines.splice(insertAt, 0, ...sourceSlice);
  }

  return targetLines.join(eol);
}

function parentPathOf(nodeId: string): string {
  if (!nodeId) return '';
  const slash = nodeId.lastIndexOf('/');
  return slash > 0 ? nodeId.slice(0, slash) : nodeId;
}

function makeCellKey(nodeId: string, attrName: string): string {
  if (!nodeId) return '';
  return attrName ? `${nodeId}/@${attrName}` : nodeId;
}

/**
 * Groups connected XML diffs into logical blocks (e.g. multiple changed fields
 * within the same parent element or table row become one navigable & copyable block).
 */
export function buildGridDiffBlocks(diffs: readonly CompareDiffItem[]): GridDiffBlock[] {
  const blocks: GridDiffBlock[] = [];
  const byKey = new Map<string, GridDiffBlock>();

  for (const d of diffs) {
    let groupKey: string;
    if (d.nodeKind === 'attribute') {
      groupKey = `elem:${d.leftNodeId || d.rightNodeId}`;
    } else if (d.kind === 'added' || d.kind === 'removed') {
      // Whole added/removed subtree is its own cohesive block; keep sibling adds under same parent distinct unless same node
      const isDocComment = d.leftParentId === '/' || d.rightParentId === '/';
      const posSuffix = isDocComment ? `:${d.kind === 'removed' ? d.leftInsertPos : d.rightInsertPos}` : '';
      groupKey = `node:${d.kind}:${d.leftNodeId || d.rightNodeId}${posSuffix}`;
    } else {
      // Modified scalar children under the same parent element (e.g. rows + columns in <regular[1]>) group together
      const lp = d.leftParentId || parentPathOf(d.leftNodeId);
      const rp = d.rightParentId || parentPathOf(d.rightNodeId);
      const isDocComment = lp === '/' || rp === '/';
      groupKey = isDocComment
        ? `doc-comment:${d.leftNodeId || d.rightNodeId}:${d.leftInsertPos}`
        : `elem:${lp || rp}`;
    }

    let block = byKey.get(groupKey);
    if (!block) {
      block = {
        blockIndex: blocks.length,
        kind: d.kind,
        groupKey,
        path: d.nodeKind === 'attribute' ? parentPathOf(d.path) : d.kind === 'modified' ? parentPathOf(d.path) : d.path,
        diffIndices: [],
        leftNodeIds: [],
        rightNodeIds: [],
        leftCellKeys: [],
        rightCellKeys: [],
      };
      byKey.set(groupKey, block);
      blocks.push(block);
    }

    block.diffIndices.push(d.diffIndex);
    if (block.kind !== d.kind) block.kind = 'modified';
    if (d.leftNodeId && !block.leftNodeIds.includes(d.leftNodeId)) block.leftNodeIds.push(d.leftNodeId);
    if (d.rightNodeId && !block.rightNodeIds.includes(d.rightNodeId)) block.rightNodeIds.push(d.rightNodeId);
    const lKey = makeCellKey(d.leftNodeId, d.attrName);
    const rKey = makeCellKey(d.rightNodeId, d.attrName);
    if (lKey && !block.leftCellKeys.includes(lKey)) block.leftCellKeys.push(lKey);
    if (rKey && !block.rightCellKeys.includes(rKey)) block.rightCellKeys.push(rKey);
  }

  return blocks;
}
