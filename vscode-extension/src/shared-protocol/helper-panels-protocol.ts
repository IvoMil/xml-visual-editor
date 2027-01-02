import type { DisableFeaturePayload } from './toolbar-menu-protocol';

export interface InfoNodeDetails {
  name: string;
  type_name: string;
  documentation: string;
  xpath: string;
  min_occurs: number;
  max_occurs: number | 'unbounded';
  enum_values?: string[];
  base_type?: string;
  namespace_constraint?: string;
  process_contents?: string;
  compositor_context?: {
    parent_compositor: string;
    parent_element: string;
    preceding_siblings: string[];
    following_siblings: string[];
    choice_alternatives: string[];
  };
  instance_state?: {
    current_count: number;
    is_satisfied: boolean;
    is_exhausted: boolean;
    can_insert: boolean;
    content_complete: boolean;
    missing_required: string[];
  };
  restrictions?: {
    min_inclusive?: string;
    max_inclusive?: string;
    min_exclusive?: string;
    max_exclusive?: string;
    min_length?: number;
    max_length?: number;
    pattern?: string;
  };
  appinfo?: string;
}

export type HostToInfoMessage =
  | { type: 'updateInfo'; details: InfoNodeDetails; isPreview?: boolean }
  | { type: 'clear' }
  | { type: 'noSchema' }
  | { type: 'loading'; message: string }
  | { type: 'info'; message: string }
  | { type: 'error'; message: string }
  | { type: 'updateColors'; tagColor: string; attrColor: string };

export type InfoToHostMessage =
  | { type: 'ready' }
  | { type: 'disableFeature'; payload: DisableFeaturePayload }
  | { type: 'openSettings'; query?: string };

export interface HelperAttributeRow {
  name: string;
  type_name: string;
  use: string;
  is_set: boolean;
  current_value: string;
  default_value: string;
  fixed_value: string;
  enum_values: string[];
  documentation: string;
}

export type HostToAttributesMessage =
  | {
      type: 'updateAttributes';
      elementName: string;
      attributes: HelperAttributeRow[];
      minOccurs: number;
      readOnly?: boolean;
      cursorContext?: string | null;
      currentAttribute?: string | null;
    }
  | { type: 'clear' }
  | { type: 'loading'; message: string }
  | { type: 'info'; message: string }
  | { type: 'error'; message: string }
  | { type: 'updateColors'; tagColor: string; attrColor: string; attrValueColor?: string }
  | { type: 'toggleTypeColumn' }
  | { type: 'toggleDocColumn' };

export type AttributesToHostMessage =
  | { type: 'ready' }
  | { type: 'updateAttribute'; name: string; value: string }
  | { type: 'removeAttribute'; name: string; value: string }
  | { type: 'disableFeature'; payload: DisableFeaturePayload }
  | { type: 'openSettings'; query?: string };

export interface HelperContentModelNode {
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
  children: HelperContentModelNode[];
  before_cursor?: boolean;
  cursor_adjacent?: boolean;
  is_wildcard?: boolean;
  namespace_constraint?: string;
}

export interface ElementsPanelStatus {
  hasFile: boolean;
  isXsd: boolean;
  schemaName: string;
  schemaPath: string;
  validationIssueCount: number;
}

export type HostToElementsMessage =
  | {
      type: 'updateModel';
      contentModel: HelperContentModelNode[];
      focusedChild?: string;
      readOnly?: boolean;
    }
  | {
      type: 'updateEnums';
      elementName: string;
      values: string[];
      currentValue: string;
      readOnly?: boolean;
    }
  | {
      type: 'updateXsdMeta';
      tag: string;
      allowedChildren: string[];
    }
  | { type: 'updateStatus'; status: ElementsPanelStatus }
  | { type: 'status'; kind: 'empty' | 'loading' | 'error'; message: string }
  | { type: 'toggleFilter' }
  | { type: 'toggleDocColumn' }
  | { type: 'toggleTypeColumn' }
  | { type: 'expandAll' }
  | { type: 'collapseAll' }
  | { type: 'updateColors'; tagColor: string; attrColor: string };

export type ElementsToHostMessage =
  | { type: 'ready' }
  | { type: 'selectNode'; name: string; nodeType: string }
  | { type: 'insertElement'; name: string; compositorInsert: boolean }
  | { type: 'selectEnumValue'; value: string }
  | { type: 'runCommand'; command: string }
  | { type: 'disableFeature'; payload: DisableFeaturePayload }
  | { type: 'openSettings'; query?: string };
