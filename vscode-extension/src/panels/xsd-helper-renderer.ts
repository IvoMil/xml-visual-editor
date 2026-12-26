import { XsdHelperSnapshot } from '../schema-viewer/model/xsd-meta-catalog';

export interface ReadOnlyAttributeRow {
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

/** Build read-only Attributes Panel payload showing XSD 1.0 attributes + current values on the tag. */
export function buildXsdAttributesPayload(snapshot: XsdHelperSnapshot): {
  elementName: string;
  attributes: ReadOnlyAttributeRow[];
} {
  const { construct, currentAttributes } = snapshot;
  const seen = new Set<string>();
  const rows: ReadOnlyAttributeRow[] = construct.attributes.map((a) => {
    seen.add(a.name);
    const val = currentAttributes[a.name] ?? '';
    return {
      name: a.name,
      type_name: a.type,
      use: a.use,
      is_set: Object.prototype.hasOwnProperty.call(currentAttributes, a.name),
      current_value: val,
      default_value: '',
      fixed_value: '',
      enum_values: [],
      documentation: a.description,
    };
  });

  // Also include extra attributes present on the tag (e.g. xmlns:fews on <xs:schema>)
  for (const [k, v] of Object.entries(currentAttributes)) {
    if (seen.has(k)) continue;
    rows.push({
      name: k,
      type_name: k.startsWith('xmlns') ? 'namespace' : 'xs:string',
      use: 'optional',
      is_set: true,
      current_value: v,
      default_value: '',
      fixed_value: '',
      enum_values: [],
      documentation: k.startsWith('xmlns') ? 'XML namespace declaration' : '',
    });
  }

  return {
    elementName: `xs:${construct.tag}`,
    attributes: rows,
  };
}

/** Build read-only Info Panel details for a W3C XSD 1.0 construct in XSD Text/Grid View. */
export function buildXsdInfoDetails(
  snapshot: XsdHelperSnapshot,
  declaredDoc?: string,
  declaredEnums?: string[],
): Record<string, unknown> {
  const { construct, currentAttributes, declaredName, declaredKind } = snapshot;
  const docParts: string[] = [construct.summary];
  if (declaredName) {
    const typeAttr = currentAttributes.type ? ` (type: ${currentAttributes.type})` : '';
    docParts.push(`Current declaration: ${declaredKind ?? construct.tag} "${declaredName}"${typeAttr}`);
  }
  if (declaredDoc) {
    docParts.push(declaredDoc);
  }

  return {
    name: `xs:${construct.tag}`,
    type_name: 'W3C XML Schema 1.0',
    documentation: docParts.join('\n\n'),
    xpath: declaredName ? `/xs:${construct.tag}[@name="${declaredName}"]` : `/xs:${construct.tag}`,
    min_occurs: currentAttributes.minOccurs ? Number(currentAttributes.minOccurs) || 0 : 1,
    max_occurs:
      currentAttributes.maxOccurs === 'unbounded'
        ? 'unbounded'
        : currentAttributes.maxOccurs
          ? Number(currentAttributes.maxOccurs) || 1
          : 1,
    ...(declaredEnums && declaredEnums.length > 0 ? { enum_values: declaredEnums } : {}),
  };
}
