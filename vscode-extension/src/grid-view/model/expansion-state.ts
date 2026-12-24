import { GridNode } from './grid-node';

/** Capture `isExpanded` for every node in a tree so expansion survives live edits. */
export function snapshotExpansionState(root: GridNode): Map<string, boolean> {
  const out = new Map<string, boolean>();
  const walk = (n: GridNode): void => {
    out.set(n.nodeId, n.isExpanded);
    for (const c of n.children) walk(c);
  };
  walk(root);
  return out;
}

/** Re-apply a captured expansion map onto a freshly built tree. */
export function applyExpansionState(root: GridNode, snap: Map<string, boolean>): void {
  const walk = (n: GridNode): void => {
    const saved = snap.get(n.nodeId);
    if (saved !== undefined) n.isExpanded = saved;
    for (const c of n.children) walk(c);
  };
  walk(root);
}
