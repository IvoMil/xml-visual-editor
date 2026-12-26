/**
 * Shared content-model node contract and compositor traversal helpers.
 *
 * All Helper Panel UI rendering lives in esbuild-bundled Preact apps under
 * `src/panels/webview/`. This module holds only the pure TypeScript data model
 * shared between the Elements panel, cursor utilities, and XML completion helpers.
 */

export interface ContentModelNode {
  name: string | null;
  node_type: string;
  min_occurs: number;
  max_occurs: number | 'unbounded';
  current_count: number;
  is_satisfied: boolean;
  is_exhausted: boolean;
  can_insert: boolean;
  active_branch?: string;
  type_name: string;
  documentation: string;
  children: ContentModelNode[];
  before_cursor?: boolean;
  cursor_adjacent?: boolean;
  is_wildcard?: boolean;
  namespace_constraint?: string;
}

/**
 * Walk a compositor's children to find the first non-wildcard element name.
 * For sequence/all: returns the first child element name, recursing into child compositors.
 * For choice: returns the first element of the first alternative.
 */
export function getFirstInsertableElement(node: ContentModelNode): string | undefined {
  for (const child of node.children ?? []) {
    if (child.is_wildcard) continue;
    if (child.node_type === 'element') {
      if (child.name) return child.name;
    } else if (
      child.node_type === 'sequence' ||
      child.node_type === 'choice' ||
      child.node_type === 'all'
    ) {
      const found = getFirstInsertableElement(child);
      if (found) return found;
    }
  }
  return undefined;
}
