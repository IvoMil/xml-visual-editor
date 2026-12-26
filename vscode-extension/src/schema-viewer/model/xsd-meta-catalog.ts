/**
 * Pure TypeScript W3C XML Schema 1.0 construct metadata catalog.
 *
 * Powers contextual read-only Helper Panels (Elements, Attributes, Info)
 * when inspecting `.xsd` files in XSD Grid View or XSD Text View.
 */

export interface XsdAttributeMeta {
  name: string;
  type: string;
  use: 'required' | 'optional';
  description: string;
}

export interface XsdConstructMeta {
  tag: string;
  summary: string;
  allowedChildren: string[];
  attributes: XsdAttributeMeta[];
}

export interface XsdHelperSnapshot {
  localTag: string;
  construct: XsdConstructMeta;
  currentAttributes: Record<string, string>;
  declaredName?: string;
  declaredKind?: 'element' | 'complexType' | 'simpleType' | 'group' | 'attribute' | 'attributeGroup';
}

const ATTR_ID: XsdAttributeMeta = { name: 'id', type: 'xs:ID', use: 'optional', description: 'Unique identifier for this schema component' };
const ATTR_NAME_OPT: XsdAttributeMeta = { name: 'name', type: 'xs:NCName', use: 'optional', description: 'Component name' };
const ATTR_NAME_REQ: XsdAttributeMeta = { name: 'name', type: 'xs:NCName', use: 'required', description: 'Component name' };
const ATTR_MIN_OCCURS: XsdAttributeMeta = { name: 'minOccurs', type: 'xs:nonNegativeInteger', use: 'optional', description: 'Minimum number of occurrences (default 1)' };
const ATTR_MAX_OCCURS: XsdAttributeMeta = { name: 'maxOccurs', type: 'xs:nonNegativeInteger | unbounded', use: 'optional', description: 'Maximum number of occurrences (default 1)' };
const ATTR_REF: XsdAttributeMeta = { name: 'ref', type: 'xs:QName', use: 'optional', description: 'Reference to a global declaration' };
const ATTR_TYPE: XsdAttributeMeta = { name: 'type', type: 'xs:QName', use: 'optional', description: 'Built-in or user-defined type name' };
const ATTR_VALUE_REQ: XsdAttributeMeta = { name: 'value', type: 'xs:string', use: 'required', description: 'Facet constraint value' };
const ATTR_FIXED_BOOL: XsdAttributeMeta = { name: 'fixed', type: 'xs:boolean', use: 'optional', description: 'Prevent derived types from overriding this facet' };

const CATALOG: Record<string, XsdConstructMeta> = {
  schema: {
    tag: 'schema',
    summary: 'Root element of a W3C XML Schema 1.0 document defining namespaces, imports, elements, and types.',
    allowedChildren: ['include', 'import', 'redefine', 'annotation', 'simpleType', 'complexType', 'group', 'attributeGroup', 'element', 'attribute', 'notation'],
    attributes: [
      { name: 'targetNamespace', type: 'xs:anyURI', use: 'optional', description: 'URI of the namespace defined by this schema' },
      { name: 'version', type: 'xs:token', use: 'optional', description: 'Schema version identifier' },
      { name: 'elementFormDefault', type: 'qualified | unqualified', use: 'optional', description: 'Namespace qualification default for local elements' },
      { name: 'attributeFormDefault', type: 'qualified | unqualified', use: 'optional', description: 'Namespace qualification default for local attributes' },
      { name: 'blockDefault', type: 'xs:string', use: 'optional', description: 'Default block value for elements and complexTypes' },
      { name: 'finalDefault', type: 'xs:string', use: 'optional', description: 'Default final value for elements and types' },
      ATTR_ID,
    ],
  },
  element: {
    tag: 'element',
    summary: 'Declares an XML element (globally or locally within a content model) or references a global element.',
    allowedChildren: ['annotation', 'simpleType', 'complexType', 'unique', 'key', 'keyref'],
    attributes: [
      ATTR_NAME_OPT,
      ATTR_TYPE,
      ATTR_REF,
      ATTR_MIN_OCCURS,
      ATTR_MAX_OCCURS,
      { name: 'default', type: 'xs:string', use: 'optional', description: 'Default value when element is empty' },
      { name: 'fixed', type: 'xs:string', use: 'optional', description: 'Fixed value required for this element' },
      { name: 'nillable', type: 'xs:boolean', use: 'optional', description: 'Allows xsi:nil="true" in instance documents' },
      { name: 'substitutionGroup', type: 'xs:QName', use: 'optional', description: 'Head element for substitution groups' },
      { name: 'abstract', type: 'xs:boolean', use: 'optional', description: 'Cannot appear directly in instance documents' },
      { name: 'form', type: 'qualified | unqualified', use: 'optional', description: 'Overrides elementFormDefault for this element' },
      ATTR_ID,
    ],
  },
  complexType: {
    tag: 'complexType',
    summary: 'Defines a complex type containing child elements, attributes, and/or mixed text content.',
    allowedChildren: ['annotation', 'simpleContent', 'complexContent', 'group', 'all', 'choice', 'sequence', 'attribute', 'attributeGroup', 'anyAttribute'],
    attributes: [
      ATTR_NAME_OPT,
      { name: 'mixed', type: 'xs:boolean', use: 'optional', description: 'Allows character data interspersed with child elements' },
      { name: 'abstract', type: 'xs:boolean', use: 'optional', description: 'Must be extended or restricted before use' },
      { name: 'block', type: 'xs:string', use: 'optional', description: 'Prevents type substitution via xsi:type' },
      { name: 'final', type: 'xs:string', use: 'optional', description: 'Prevents derivation by extension/restriction' },
      ATTR_ID,
    ],
  },
  simpleType: {
    tag: 'simpleType',
    summary: 'Defines a simple (text-only) datatype via restriction, list, or union.',
    allowedChildren: ['annotation', 'restriction', 'list', 'union'],
    attributes: [
      ATTR_NAME_OPT,
      { name: 'final', type: 'xs:string', use: 'optional', description: 'Prevents further derivation (list, union, restriction)' },
      ATTR_ID,
    ],
  },
  sequence: {
    tag: 'sequence',
    summary: 'Compositor requiring child elements to appear in the declared order.',
    allowedChildren: ['annotation', 'element', 'group', 'choice', 'sequence', 'any'],
    attributes: [ATTR_MIN_OCCURS, ATTR_MAX_OCCURS, ATTR_ID],
  },
  choice: {
    tag: 'choice',
    summary: 'Compositor allowing one of the listed child branches to appear.',
    allowedChildren: ['annotation', 'element', 'group', 'choice', 'sequence', 'any'],
    attributes: [ATTR_MIN_OCCURS, ATTR_MAX_OCCURS, ATTR_ID],
  },
  all: {
    tag: 'all',
    summary: 'Compositor allowing child elements to appear in any order (at most once each).',
    allowedChildren: ['annotation', 'element'],
    attributes: [
      { name: 'minOccurs', type: '0 | 1', use: 'optional', description: '0 (optional) or 1 (required)' },
      { name: 'maxOccurs', type: '1', use: 'optional', description: 'Must be 1 in XSD 1.0' },
      ATTR_ID,
    ],
  },
  group: {
    tag: 'group',
    summary: 'Defines or references a reusable named group of elements (model group).',
    allowedChildren: ['annotation', 'all', 'choice', 'sequence'],
    attributes: [ATTR_NAME_OPT, ATTR_REF, ATTR_MIN_OCCURS, ATTR_MAX_OCCURS, ATTR_ID],
  },
  attribute: {
    tag: 'attribute',
    summary: 'Declares an XML attribute or references a global attribute declaration.',
    allowedChildren: ['annotation', 'simpleType'],
    attributes: [
      ATTR_NAME_OPT,
      ATTR_TYPE,
      ATTR_REF,
      { name: 'use', type: 'optional | prohibited | required', use: 'optional', description: 'Whether attribute is optional, required, or prohibited' },
      { name: 'default', type: 'xs:string', use: 'optional', description: 'Default attribute value when omitted' },
      { name: 'fixed', type: 'xs:string', use: 'optional', description: 'Fixed attribute value' },
      { name: 'form', type: 'qualified | unqualified', use: 'optional', description: 'Overrides attributeFormDefault' },
      ATTR_ID,
    ],
  },
  attributeGroup: {
    tag: 'attributeGroup',
    summary: 'Defines or references a reusable group of attribute declarations.',
    allowedChildren: ['annotation', 'attribute', 'attributeGroup', 'anyAttribute'],
    attributes: [ATTR_NAME_OPT, ATTR_REF, ATTR_ID],
  },
  complexContent: {
    tag: 'complexContent',
    summary: 'Derives a complex type by extending or restricting another complex type.',
    allowedChildren: ['annotation', 'restriction', 'extension'],
    attributes: [
      { name: 'mixed', type: 'xs:boolean', use: 'optional', description: 'Overrides mixed flag of enclosing complexType' },
      ATTR_ID,
    ],
  },
  simpleContent: {
    tag: 'simpleContent',
    summary: 'Defines a complex type with text content and attributes (no child elements).',
    allowedChildren: ['annotation', 'restriction', 'extension'],
    attributes: [ATTR_ID],
  },
  restriction: {
    tag: 'restriction',
    summary: 'Restricts a base simpleType or complexType using facets or narrowed content models.',
    allowedChildren: ['annotation', 'simpleType', 'minExclusive', 'minInclusive', 'maxExclusive', 'maxInclusive', 'totalDigits', 'fractionDigits', 'length', 'minLength', 'maxLength', 'enumeration', 'whiteSpace', 'pattern', 'group', 'all', 'choice', 'sequence', 'attribute', 'attributeGroup', 'anyAttribute'],
    attributes: [{ name: 'base', type: 'xs:QName', use: 'required', description: 'Base type being restricted' }, ATTR_ID],
  },
  extension: {
    tag: 'extension',
    summary: 'Extends a base type by adding child elements and/or attributes.',
    allowedChildren: ['annotation', 'group', 'all', 'choice', 'sequence', 'attribute', 'attributeGroup', 'anyAttribute'],
    attributes: [{ name: 'base', type: 'xs:QName', use: 'required', description: 'Base type being extended' }, ATTR_ID],
  },
  union: {
    tag: 'union',
    summary: 'Defines a simpleType whose value space is the union of multiple member simpleTypes.',
    allowedChildren: ['annotation', 'simpleType'],
    attributes: [{ name: 'memberTypes', type: 'list of xs:QName', use: 'optional', description: 'Space-separated list of member simpleType names' }, ATTR_ID],
  },
  list: {
    tag: 'list',
    summary: 'Defines a simpleType consisting of whitespace-separated values of an itemType.',
    allowedChildren: ['annotation', 'simpleType'],
    attributes: [{ name: 'itemType', type: 'xs:QName', use: 'optional', description: 'SimpleType of each item in the list' }, ATTR_ID],
  },
  enumeration: {
    tag: 'enumeration',
    summary: 'Constrains a simpleType value space to a specific allowed literal value.',
    allowedChildren: ['annotation'],
    attributes: [ATTR_VALUE_REQ, ATTR_ID],
  },
  pattern: {
    tag: 'pattern',
    summary: 'Constrains a simpleType lexical space using an XML Schema regular expression.',
    allowedChildren: ['annotation'],
    attributes: [ATTR_VALUE_REQ, ATTR_ID],
  },
  minInclusive: { tag: 'minInclusive', summary: 'Minimum inclusive numeric or date/time bound.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  maxInclusive: { tag: 'maxInclusive', summary: 'Maximum inclusive numeric or date/time bound.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  minExclusive: { tag: 'minExclusive', summary: 'Minimum exclusive numeric or date/time bound.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  maxExclusive: { tag: 'maxExclusive', summary: 'Maximum exclusive numeric or date/time bound.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  minLength: { tag: 'minLength', summary: 'Minimum string/list length in characters or items.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  maxLength: { tag: 'maxLength', summary: 'Maximum string/list length in characters or items.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  length: { tag: 'length', summary: 'Exact string/list length in characters or items.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  whiteSpace: { tag: 'whiteSpace', summary: 'Controls whitespace normalization (preserve, replace, collapse).', allowedChildren: ['annotation'], attributes: [{ name: 'value', type: 'preserve | replace | collapse', use: 'required', description: 'Whitespace handling rule' }, ATTR_FIXED_BOOL, ATTR_ID] },
  fractionDigits: { tag: 'fractionDigits', summary: 'Maximum number of decimal digits after the decimal point.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  totalDigits: { tag: 'totalDigits', summary: 'Maximum total number of digits in a decimal value.', allowedChildren: ['annotation'], attributes: [ATTR_VALUE_REQ, ATTR_FIXED_BOOL, ATTR_ID] },
  annotation: {
    tag: 'annotation',
    summary: 'Attaches human-readable documentation or machine-readable appinfo metadata to a schema component.',
    allowedChildren: ['documentation', 'appinfo'],
    attributes: [ATTR_ID],
  },
  documentation: {
    tag: 'documentation',
    summary: 'Human-readable documentation for the enclosing schema component.',
    allowedChildren: [],
    attributes: [
      { name: 'source', type: 'xs:anyURI', use: 'optional', description: 'URI reference to external documentation' },
      { name: 'xml:lang', type: 'xs:language', use: 'optional', description: 'Language code (e.g. en)' },
    ],
  },
  appinfo: {
    tag: 'appinfo',
    summary: 'Application-specific metadata embedded inside an annotation.',
    allowedChildren: [],
    attributes: [{ name: 'source', type: 'xs:anyURI', use: 'optional', description: 'URI reference for application tooling' }],
  },
  include: {
    tag: 'include',
    summary: 'Includes another XSD schema file sharing the same targetNamespace.',
    allowedChildren: ['annotation'],
    attributes: [{ name: 'schemaLocation', type: 'xs:anyURI', use: 'required', description: 'Relative path or URI to the included XSD file' }, ATTR_ID],
  },
  import: {
    tag: 'import',
    summary: 'Imports schema components from a different targetNamespace.',
    allowedChildren: ['annotation'],
    attributes: [
      { name: 'namespace', type: 'xs:anyURI', use: 'optional', description: 'Target namespace of the imported schema' },
      { name: 'schemaLocation', type: 'xs:anyURI', use: 'optional', description: 'Hint location of the imported XSD file' },
      ATTR_ID,
    ],
  },
  redefine: {
    tag: 'redefine',
    summary: 'Includes and redefines types or groups from another schema in the same namespace.',
    allowedChildren: ['annotation', 'simpleType', 'complexType', 'group', 'attributeGroup'],
    attributes: [{ name: 'schemaLocation', type: 'xs:anyURI', use: 'required', description: 'Location of the redefined XSD file' }, ATTR_ID],
  },
  any: {
    tag: 'any',
    summary: 'Wildcard allowing arbitrary elements matching a namespace constraint.',
    allowedChildren: ['annotation'],
    attributes: [
      { name: 'namespace', type: '##any | ##other | ...', use: 'optional', description: 'Allowed namespaces for matching elements' },
      { name: 'processContents', type: 'strict | lax | skip', use: 'optional', description: 'Validation mode for matched elements' },
      ATTR_MIN_OCCURS,
      ATTR_MAX_OCCURS,
      ATTR_ID,
    ],
  },
  anyAttribute: {
    tag: 'anyAttribute',
    summary: 'Wildcard allowing arbitrary attributes matching a namespace constraint.',
    allowedChildren: ['annotation'],
    attributes: [
      { name: 'namespace', type: '##any | ##other | ...', use: 'optional', description: 'Allowed namespaces for matching attributes' },
      { name: 'processContents', type: 'strict | lax | skip', use: 'optional', description: 'Validation mode for matched attributes' },
      ATTR_ID,
    ],
  },
  key: { tag: 'key', summary: 'Defines an identity constraint requiring unique non-null key values.', allowedChildren: ['annotation', 'selector', 'field'], attributes: [ATTR_NAME_REQ, ATTR_ID] },
  keyref: { tag: 'keyref', summary: 'Defines a foreign-key reference to a declared key or unique constraint.', allowedChildren: ['annotation', 'selector', 'field'], attributes: [ATTR_NAME_REQ, { name: 'refer', type: 'xs:QName', use: 'required', description: 'Referenced key or unique constraint' }, ATTR_ID] },
  unique: { tag: 'unique', summary: 'Defines an identity constraint requiring unique values where present.', allowedChildren: ['annotation', 'selector', 'field'], attributes: [ATTR_NAME_REQ, ATTR_ID] },
  selector: { tag: 'selector', summary: 'XPath subset selecting elements to which an identity constraint applies.', allowedChildren: ['annotation'], attributes: [{ name: 'xpath', type: 'XPath', use: 'required', description: 'Restricted XPath expression' }, ATTR_ID] },
  field: { tag: 'field', summary: 'XPath subset selecting the key/unique value within each selected element.', allowedChildren: ['annotation'], attributes: [{ name: 'xpath', type: 'XPath', use: 'required', description: 'Restricted XPath expression' }, ATTR_ID] },
};

export function stripNamespacePrefix(name: string): string {
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

/** Look up W3C XML Schema 1.0 construct metadata for any XSD tag (with or without `xs:`/`xsd:` prefix). */
export function lookupXsdConstructMeta(tagName: string): XsdConstructMeta | undefined {
  if (!tagName) return undefined;
  return CATALOG[stripNamespacePrefix(tagName.trim())];
}

/** Extract attribute name/value pairs from the opening XML tag enclosing or starting at `offset`. */
export function extractAttributesFromOpeningTag(
  xmlText: string,
  offset: number,
  expectedLocalTag?: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!xmlText) return out;
  const clamped = Math.max(0, Math.min(offset, xmlText.length));

  // Walk backward to locate the nearest opening tag `<name ...>` (skipping closing `</...>` and comments `<!--`)
  let tagStart = -1;
  let cursor = clamped;
  while (cursor >= 0) {
    const lt = xmlText.lastIndexOf('<', cursor);
    if (lt < 0) break;
    const nextCh = xmlText[lt + 1];
    if (nextCh && nextCh !== '/' && nextCh !== '!' && nextCh !== '?') {
      const m = /^<([A-Za-z_][\w:.-]*)/.exec(xmlText.slice(lt));
      if (m) {
        const local = stripNamespacePrefix(m[1]);
        if (!expectedLocalTag || local === expectedLocalTag) {
          tagStart = lt;
          break;
        }
      }
    }
    cursor = lt - 1;
  }
  if (tagStart < 0) return out;

  const gt = xmlText.indexOf('>', tagStart);
  if (gt < 0) return out;
  const tagText = xmlText.slice(tagStart, gt + 1);
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(tagText)) !== null) {
    out[match[1]] = match[2] ?? match[3] ?? '';
  }
  return out;
}

const DECL_KINDS = new Set([
  'element',
  'complexType',
  'simpleType',
  'group',
  'attribute',
  'attributeGroup',
]);

/** Build a contextual XSD inspection snapshot for the tag at `offset` in an `.xsd` document. */
export function buildXsdHelperSnapshot(
  xmlText: string,
  offset: number,
  elementName: string,
): XsdHelperSnapshot | undefined {
  const localTag = stripNamespacePrefix(elementName || '');
  const construct = lookupXsdConstructMeta(localTag);
  if (!construct) return undefined;

  const currentAttributes = extractAttributesFromOpeningTag(xmlText, offset, localTag);
  const declaredName = DECL_KINDS.has(localTag) ? currentAttributes.name : undefined;
  const declaredKind =
    declaredName && DECL_KINDS.has(localTag)
      ? (localTag as XsdHelperSnapshot['declaredKind'])
      : undefined;

  return {
    localTag,
    construct,
    currentAttributes,
    declaredName,
    declaredKind,
  };
}
