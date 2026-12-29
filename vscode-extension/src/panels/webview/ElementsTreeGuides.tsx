import { JSX } from 'preact';
import { FlatElementRow } from './elements-rows';

export const TREE_INDENT_PX = 16;

export interface TreeGuideColumn {
  level: number;
  solid: boolean;
}

export interface RowTreeGuide {
  /** Ancestor trunk lines continuing straight from top to bottom (levels 0..depth-2). */
  ancestors: TreeGuideColumn[];
  /** Whether this row has a following visible sibling under the same parent. */
  hasNextSibling: boolean;
  /** Solid = required & active; dotted = optional or inactive choice alternative. */
  branchSolid: boolean;
  /** Whether the continuing trunk below this row is solid (any remaining sibling is required & active). */
  trunkDownSolid: boolean;
  /** Whether an expanded parent row should draw a short downward stem into its first visible child. */
  hasVisibleChildren: boolean;
  childrenStemSolid: boolean;
}

/**
 * Computes exact SVG tree connector geometry over the currently visible rows
 * (so collapsed/filtered branches never leave dangling vertical lines).
 */
export function computeRowTreeGuides(
  visibleRows: readonly FlatElementRow[],
  allById: ReadonlyMap<number, FlatElementRow>,
): Map<number, RowTreeGuide> {
  const result = new Map<number, RowTreeGuide>();
  const visibleChildrenByParent = new Map<number, FlatElementRow[]>();

  for (const row of visibleRows) {
    if (row.parentId !== null) {
      let list = visibleChildrenByParent.get(row.parentId);
      if (!list) {
        list = [];
        visibleChildrenByParent.set(row.parentId, list);
      }
      list.push(row);
    }
  }

  const isRowSolid = (r: FlatElementRow): boolean => r.isRequired && !r.isInactiveBranch;

  for (const row of visibleRows) {
    const siblings = row.parentId !== null ? (visibleChildrenByParent.get(row.parentId) ?? []) : [];
    const sibIdx = siblings.findIndex((s) => s.id === row.id);
    const remainingSibs = sibIdx >= 0 ? siblings.slice(sibIdx + 1) : [];
    const hasNextSibling = remainingSibs.length > 0;
    const branchSolid = isRowSolid(row);
    const trunkDownSolid = remainingSibs.some(isRowSolid);

    const ancestors: TreeGuideColumn[] = [];
    let curId = row.parentId;
    while (curId !== null) {
      const anc = allById.get(curId);
      if (!anc) break;
      if (anc.parentId !== null) {
        const ancSibs = visibleChildrenByParent.get(anc.parentId) ?? [];
        const ancIdx = ancSibs.findIndex((s) => s.id === anc.id);
        const ancRemaining = ancIdx >= 0 ? ancSibs.slice(ancIdx + 1) : [];
        if (ancRemaining.length > 0) {
          ancestors.push({
            level: anc.depth - 1,
            solid: ancRemaining.some(isRowSolid),
          });
        }
      }
      curId = anc.parentId;
    }

    const ownVisibleChildren = visibleChildrenByParent.get(row.id) ?? [];
    result.set(row.id, {
      ancestors,
      hasNextSibling,
      branchSolid,
      trunkDownSolid,
      hasVisibleChildren: ownVisibleChildren.length > 0,
      childrenStemSolid: ownVisibleChildren.some(isRowSolid),
    });
  }

  return result;
}

export function ElementsTreeGuides({
  depth,
  guide,
}: {
  depth: number;
  guide: RowTreeGuide | undefined;
}): JSX.Element | null {
  if (!guide || (depth === 0 && !guide.hasVisibleChildren)) return null;

  const width = (depth + 1) * TREE_INDENT_PX + 4;
  const cx = (lvl: number): number => lvl * TREE_INDENT_PX + 10.5;
  const ownX = depth > 0 ? cx(depth - 1) : 0;
  const stemX = cx(depth);

  return (
    <svg
      class="tree-guides-svg"
      width={width}
      height="100%"
      aria-hidden="true"
      data-guide-style={depth > 0 ? (guide.branchSolid ? 'solid' : 'dotted') : 'root'}
    >
      {guide.ancestors.map((a) => {
        const x = cx(a.level);
        return (
          <line
            key={`anc-${a.level}`}
            class={`tree-guide-line ${a.solid ? 'guide-solid' : 'guide-dotted'}`}
            x1={x}
            y1="0%"
            x2={x}
            y2="100%"
          />
        );
      })}
      {depth > 0 && (
        <>
          <line
            class={`tree-guide-line ${guide.branchSolid || guide.trunkDownSolid ? 'guide-solid' : 'guide-dotted'}`}
            x1={ownX}
            y1="0%"
            x2={ownX}
            y2="50%"
          />
          {guide.hasNextSibling && (
            <line
              class={`tree-guide-line ${guide.trunkDownSolid ? 'guide-solid' : 'guide-dotted'}`}
              x1={ownX}
              y1="50%"
              x2={ownX}
              y2="100%"
            />
          )}
          <line
            class={`tree-guide-line ${guide.branchSolid ? 'guide-solid' : 'guide-dotted'}`}
            x1={ownX}
            y1="50%"
            x2={ownX + TREE_INDENT_PX - 5}
            y2="50%"
          />
        </>
      )}
      {guide.hasVisibleChildren && (
        <line
          class={`tree-guide-line ${guide.childrenStemSolid ? 'guide-solid' : 'guide-dotted'}`}
          x1={stemX}
          y1="78%"
          x2={stemX}
          y2="100%"
        />
      )}
    </svg>
  );
}
