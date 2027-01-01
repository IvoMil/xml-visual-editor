import * as slimdom from 'slimdom';
import * as yaml from 'yaml';
import { buildSlimdomWithProvenance } from '../xpath/xml-slimdom-builder';

export interface ConversionOptions {
  attributePrefix: string;
  textKey: string;
  typedPrimitives: boolean;
  indent: string;
}

export interface SchemaConversionHints {
  repeatableElements: Array<{ parent: string; child: string }>;
  elementTypes: Record<string, string>;
  attributeTypes: Record<string, string>;
}

export const DEFAULT_CONVERSION_OPTIONS: ConversionOptions = {
  attributePrefix: '@',
  textKey: '#text',
  typedPrimitives: true,
  indent: '  ',
};

const BOOLEAN_TYPES = new Set(['boolean']);
const NUMBER_TYPES = new Set([
  'integer',
  'int',
  'long',
  'short',
  'byte',
  'nonNegativeInteger',
  'positiveInteger',
  'nonPositiveInteger',
  'negativeInteger',
  'unsignedLong',
  'unsignedInt',
  'unsignedShort',
  'unsignedByte',
  'decimal',
  'double',
  'float',
]);

function castValue(raw: string, typeName: string | undefined, typed: boolean): string | number | boolean {
  if (!typed) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const base = typeName ? typeName.replace(/^.*:/, '') : '';
  if (BOOLEAN_TYPES.has(base)) {
    if (trimmed === 'true' || trimmed === '1') return true;
    if (trimmed === 'false' || trimmed === '0') return false;
  }
  if (NUMBER_TYPES.has(base) && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    // Preserve leading-zero identifiers (e.g. "0042") if somehow tagged loosely
    if (!/^-?0\d/.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num)) return num;
    }
  }
  return raw;
}

function buildRepeatableSet(hints?: SchemaConversionHints): Set<string> {
  const set = new Set<string>();
  if (!hints) return set;
  for (const pair of hints.repeatableElements) {
    set.add(`${pair.parent}::${pair.child}`);
    set.add(`*::${pair.child}`);
  }
  return set;
}

function isRepeatable(parentName: string, childName: string, repSet: Set<string>): boolean {
  return repSet.has(`${parentName}::${childName}`) || repSet.has(`*::${childName}`);
}

function elementToValue(
  el: slimdom.Element,
  opts: ConversionOptions,
  repSet: Set<string>,
  hints?: SchemaConversionHints,
): unknown {
  const obj: Record<string, unknown> = {};
  let hasAttrs = false;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) continue;
    hasAttrs = true;
    const attrType = hints?.attributeTypes[attr.localName] ?? hints?.attributeTypes[attr.name];
    obj[`${opts.attributePrefix}${attr.name}`] = castValue(attr.value, attrType, opts.typedPrimitives);
  }

  const childElements: slimdom.Element[] = [];
  const textParts: string[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType === 1) {
      childElements.push(node as slimdom.Element);
    } else if (node.nodeType === 3) {
      const val = node.nodeValue ?? '';
      if (val.trim().length > 0) textParts.push(val.trim());
    }
  }

  const elemType = hints?.elementTypes[el.localName] ?? hints?.elementTypes[el.tagName];
  if (childElements.length === 0) {
    const textVal = textParts.join(' ');
    if (!hasAttrs) {
      return castValue(textVal, elemType, opts.typedPrimitives);
    }
    if (textVal.length > 0) {
      obj[opts.textKey] = castValue(textVal, elemType, opts.typedPrimitives);
    }
    return obj;
  }

  const counts = new Map<string, number>();
  for (const ch of childElements) {
    counts.set(ch.tagName, (counts.get(ch.tagName) ?? 0) + 1);
  }

  for (const ch of childElements) {
    const childVal = elementToValue(ch, opts, repSet, hints);
    const forceArray =
      (counts.get(ch.tagName) ?? 0) > 1 || isRepeatable(el.localName, ch.localName, repSet);
    const existing = obj[ch.tagName];
    if (existing === undefined) {
      obj[ch.tagName] = forceArray ? [childVal] : childVal;
    } else if (Array.isArray(existing)) {
      existing.push(childVal);
    } else {
      obj[ch.tagName] = [existing, childVal];
    }
  }

  if (textParts.length > 0) {
    obj[opts.textKey] = textParts.join(' ');
  }
  return obj;
}

/** Converts XML content into a schema-aware plain JS object. */
export function convertXmlToObject(
  xmlContent: string,
  opts: Partial<ConversionOptions> = {},
  hints?: SchemaConversionHints,
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  const merged = { ...DEFAULT_CONVERSION_OPTIONS, ...opts };
  const built = buildSlimdomWithProvenance(xmlContent);
  if (!built.ok || !built.value.document.documentElement) {
    const err = built.ok
      ? 'Document has no root element.'
      : `XML parse error (line ${built.error.line}, col ${built.error.column}): ${built.error.error}`;
    return { ok: false, error: err };
  }
  const root = built.value.document.documentElement;
  const repSet = buildRepeatableSet(hints);
  const rootVal = elementToValue(root, merged, repSet, hints);
  return { ok: true, data: { [root.tagName]: rootVal } };
}

export function convertXmlToJson(
  xmlContent: string,
  opts: Partial<ConversionOptions> = {},
  hints?: SchemaConversionHints,
): { ok: true; output: string } | { ok: false; error: string } {
  const res = convertXmlToObject(xmlContent, opts, hints);
  if (!res.ok) return res;
  const indent = opts.indent ?? DEFAULT_CONVERSION_OPTIONS.indent;
  return { ok: true, output: `${JSON.stringify(res.data, null, indent || 2)}\n` };
}

export function convertXmlToYaml(
  xmlContent: string,
  opts: Partial<ConversionOptions> = {},
  hints?: SchemaConversionHints,
): { ok: true; output: string } | { ok: false; error: string } {
  const res = convertXmlToObject(xmlContent, opts, hints);
  if (!res.ok) return res;
  return { ok: true, output: yaml.stringify(res.data, { indent: 2 }) };
}

function escapeXmlText(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(raw: string): string {
  return escapeXmlText(raw).replace(/"/g, '&quot;');
}

function sanitizeTagName(name: string): string {
  const cleaned = name.trim().replace(/[^0-9A-Za-z_.:-]/g, '_');
  if (!cleaned || /^[0-9.-]/.test(cleaned)) return `item_${cleaned || 'node'}`;
  return cleaned;
}

function formatScalar(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return String(val);
  }
  return JSON.stringify(val);
}

function emitXmlNode(
  tagName: string,
  value: unknown,
  depth: number,
  opts: ConversionOptions,
): string {
  const pad = opts.indent.repeat(depth);
  const tag = sanitizeTagName(tagName);
  if (value === null || value === undefined) {
    return `${pad}<${tag}/>`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => emitXmlNode(tag, item, depth, opts)).join('\n');
  }
  if (typeof value !== 'object') {
    return `${pad}<${tag}>${escapeXmlText(formatScalar(value))}</${tag}>`;
  }

  const rec = value as Record<string, unknown>;
  const attrs: string[] = [];
  const children: string[] = [];
  let textVal = '';

  for (const [k, v] of Object.entries(rec)) {
    if (k.startsWith(opts.attributePrefix) && k.length > opts.attributePrefix.length) {
      const attrName = sanitizeTagName(k.slice(opts.attributePrefix.length));
      attrs.push(`${attrName}="${escapeXmlAttr(formatScalar(v))}"`);
    } else if (k === opts.textKey) {
      textVal = formatScalar(v);
    } else {
      children.push(emitXmlNode(k, v, depth + 1, opts));
    }
  }

  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  if (children.length === 0) {
    return textVal.length > 0
      ? `${pad}<${tag}${attrStr}>${escapeXmlText(textVal)}</${tag}>`
      : `${pad}<${tag}${attrStr}/>`;
  }
  const inner = [...children];
  if (textVal.length > 0) inner.push(`${opts.indent.repeat(depth + 1)}${escapeXmlText(textVal)}`);
  return `${pad}<${tag}${attrStr}>\n${inner.join('\n')}\n${pad}</${tag}>`;
}

/** Converts JSON or YAML text back into formatted XML. */
export function convertDataToXml(
  rawText: string,
  format: 'json' | 'yaml',
  opts: Partial<ConversionOptions> = {},
): { ok: true; output: string } | { ok: false; error: string } {
  const merged = { ...DEFAULT_CONVERSION_OPTIONS, ...opts };
  let parsed: unknown;
  try {
    parsed = format === 'json' ? JSON.parse(rawText) : yaml.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid ${format.toUpperCase()}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: true,
      output: `<?xml version="1.0" encoding="UTF-8"?>\n${emitXmlNode('root', parsed, 0, merged)}\n`,
    };
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 1 && !entries[0][0].startsWith(merged.attributePrefix)) {
    return {
      ok: true,
      output: `<?xml version="1.0" encoding="UTF-8"?>\n${emitXmlNode(entries[0][0], entries[0][1], 0, merged)}\n`,
    };
  }
  return {
    ok: true,
    output: `<?xml version="1.0" encoding="UTF-8"?>\n${emitXmlNode('root', parsed, 0, merged)}\n`,
  };
}
