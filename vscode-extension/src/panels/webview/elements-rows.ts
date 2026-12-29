import { HelperContentModelNode } from '../../shared-protocol/helper-panels-protocol';

export interface FlatElementRow {
  id: number;
  parentId: number | null;
  depth: number;
  name: string;
  displayName: string;
  nodeType: string;
  icon: string;
  isCompositor: boolean;
  isWildcard: boolean;
  hasChildren: boolean;
  defaultExpanded: boolean;
  canInsert: boolean;
  isSatisfied: boolean;
  isExhausted: boolean;
  isRequired: boolean;
  beforeCursor: boolean;
  cursorAdjacent: boolean;
  isFocusedChild: boolean;
  isInactiveBranch: boolean;
  activeBranchIndicator: boolean;
  exhaustedTitle?: string;
  presentTitle?: string;
  wildcardBadge?: string;
  compositorBadge?: string;
  cardinalityChip?: string;
  insertName?: string;
  compositorInsert: boolean;
  documentation: string;
  typeName: string;
}

const ICON_MAP: Record<string, string> = {
  element: '<>',
  choice: '\u25C7',
  sequence: '\u25B7',
  all: '\u2295',
};

function findFirstInsertable(node: HelperContentModelNode): string | undefined {
  for (const ch of node.children ?? []) {
    if (ch.is_wildcard) continue;
    if (ch.node_type === 'element' && ch.name) return ch.name;
    if (ch.node_type === 'sequence' || ch.node_type === 'choice' || ch.node_type === 'all') {
      const found = findFirstInsertable(ch);
      if (found) return found;
    }
  }
  return undefined;
}

export function flattenContentModel(
  nodes: readonly HelperContentModelNode[],
  focusedChild?: string,
  readOnly = false,
  collapseThreshold = 10,
): FlatElementRow[] {
  const rows: FlatElementRow[] = [];
  let nextId = 0;

  const visit = (
    entry: HelperContentModelNode,
    depth: number,
    parentId: number | null,
    activeBranchCtx: string | undefined,
  ): void => {
    const children = entry.children ?? [];
    const hasChildren = children.length > 0;
    const nodeType = entry.node_type ?? 'element';
    const isCompositor = nodeType === 'choice' || nodeType === 'sequence' || nodeType === 'all';
    const isWildcard = entry.is_wildcard === true;
    const name = entry.name ?? '';
    const displayName = isWildcard ? '(any)' : isCompositor ? name || `(${nodeType})` : name;
    const icon = isWildcard ? '\u2298' : (ICON_MAP[nodeType] ?? '\u2022');

    const min = entry.min_occurs ?? 1;
    const max = entry.max_occurs ?? 1;
    const currentCount = entry.current_count ?? 0;
    const maxDisplay = max === 'unbounded' ? '\u221E' : String(max);
    let cardinalityChip: string | undefined;
    if (isCompositor) {
      if (min === 1 && max === 1) {
        cardinalityChip = `${min}..${maxDisplay} (required)`;
      } else {
        const rem = max === 'unbounded' ? '\u221E' : Math.max(0, Number(max) - currentCount);
        cardinalityChip = `${min}..${maxDisplay} (${rem} left)`;
      }
    } else if (!(min === 1 && max === 1)) {
      const rem = max === 'unbounded' ? '\u221E' : Math.max(0, Number(max) - currentCount);
      cardinalityChip = `${min}..${maxDisplay} (${rem} left)`;
    }

    const wildcardBadge =
      isWildcard && entry.namespace_constraint ? `(${entry.namespace_constraint})` : undefined;
    let compositorBadge: string | undefined;
    if (isCompositor) {
      const countLabel = hasChildren ? ` \u00B7 ${children.length}` : '';
      const activeLabel =
        nodeType === 'choice' && entry.active_branch
          ? ` \u00B7 active: ${entry.active_branch}`
          : '';
      compositorBadge = `(${nodeType}${countLabel}${activeLabel})`;
    }

    const isSatisfied = entry.is_satisfied !== false;
    const isExhausted = entry.is_exhausted === true;
    const canInsert = entry.can_insert === true;
    const isInactiveBranch =
      activeBranchCtx !== undefined && nodeType === 'element' && name !== activeBranchCtx;
    const activeBranchIndicator =
      activeBranchCtx !== undefined && nodeType === 'element' && name === activeBranchCtx;

    let exhaustedTitle: string | undefined;
    let presentTitle: string | undefined;
    if (isExhausted && !activeBranchIndicator) {
      exhaustedTitle = 'Maximum occurrences reached';
    } else if (currentCount > 0 && nodeType === 'element' && !activeBranchIndicator) {
      presentTitle = `Present in document (${currentCount} instance${currentCount > 1 ? 's' : ''})`;
    }

    const isLargeChoice = nodeType === 'choice' && children.length > collapseThreshold;
    const defaultExpanded =
      (depth === 0 && !isLargeChoice) ||
      (depth > 0 && isCompositor && !isLargeChoice && (!isSatisfied || Boolean(entry.active_branch)));

    const showElementInsert =
      !readOnly &&
      nodeType === 'element' &&
      !isInactiveBranch &&
      !isWildcard &&
      (canInsert || entry.cursor_adjacent === true || (entry.before_cursor !== true && !isExhausted));
    const compositorInsertName =
      !readOnly && isCompositor && !isExhausted && canInsert ? findFirstInsertable(entry) : undefined;
    const insertName = compositorInsertName ?? (showElementInsert ? name : undefined);

    const id = nextId++;
    rows.push({
      id,
      parentId,
      depth,
      name,
      displayName,
      nodeType,
      icon,
      isCompositor,
      isWildcard,
      hasChildren,
      defaultExpanded,
      canInsert,
      isSatisfied,
      isExhausted,
      isRequired: min >= 1,
      beforeCursor: entry.before_cursor === true,
      cursorAdjacent: entry.cursor_adjacent === true,
      isFocusedChild: Boolean(focusedChild && nodeType === 'element' && name === focusedChild),
      isInactiveBranch,
      activeBranchIndicator,
      exhaustedTitle,
      presentTitle,
      wildcardBadge,
      compositorBadge,
      cardinalityChip,
      insertName,
      compositorInsert: Boolean(compositorInsertName),
      documentation: entry.documentation ?? '',
      typeName: entry.type_name ?? '',
    });

    const childActiveBranch =
      nodeType === 'choice' && entry.active_branch && entry.max_occurs === 1
        ? String(entry.active_branch)
        : undefined;
    for (const ch of children) {
      visit(ch, depth + 1, id, childActiveBranch);
    }
  };

  for (const root of nodes) visit(root, 0, null, undefined);
  return rows;
}

export function buildInitialExpanded(rows: readonly FlatElementRow[]): Set<number> {
  const expanded = new Set<number>();
  for (const r of rows) {
    if (r.hasChildren && r.defaultExpanded) expanded.add(r.id);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const target =
    rows.find((r) => r.isFocusedChild) ??
    rows.find((r) => !r.beforeCursor && r.nodeType === 'element' && r.canInsert) ??
    rows.find((r) => !r.beforeCursor && r.nodeType === 'element');
  if (target) {
    let cur = target.parentId;
    while (cur !== null) {
      expanded.add(cur);
      cur = byId.get(cur)?.parentId ?? null;
    }
  }
  return expanded;
}

export function computeFilterVisibility(rows: readonly FlatElementRow[], query: string): Set<number> | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const visible = new Set<number>();
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const r of rows) {
    if (!r.isCompositor && r.name.toLowerCase().includes(q)) {
      visible.add(r.id);
      let pid = r.parentId;
      while (pid !== null) {
        visible.add(pid);
        pid = byId.get(pid)?.parentId ?? null;
      }
    }
  }
  return visible;
}
