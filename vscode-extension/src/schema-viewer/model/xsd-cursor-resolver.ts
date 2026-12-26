/**
 * Lightweight client-side parser that inspects an XSD text document at a cursor
 * offset and identifies the enclosing XSD complexType/simpleType/element declaration
 * so switching from XSD Text View to Visual Schema Viewer jumps directly to it.
 */

export interface XsdCursorTarget {
  typeName?: string;
  elementName?: string;
  symbolKind?: 'element' | 'complexType' | 'simpleType' | 'group';
}

/** Return the byte offset of the first `<` (or first non-whitespace char) on a 1-based line. */
export function resolveXsdLineOffset(xsdText: string, oneBasedLine: number): number {
  if (!xsdText || oneBasedLine <= 1) {
    const firstLt = xsdText.indexOf('<');
    return firstLt >= 0 ? firstLt + 1 : 0;
  }
  let line = 1;
  let pos = 0;
  while (line < oneBasedLine && pos < xsdText.length) {
    const nl = xsdText.indexOf('\n', pos);
    if (nl === -1) break;
    pos = nl + 1;
    line++;
  }
  while (pos < xsdText.length && (xsdText[pos] === ' ' || xsdText[pos] === '\t' || xsdText[pos] === '\r')) {
    pos++;
  }
  return xsdText[pos] === '<' && pos + 1 < xsdText.length ? pos + 1 : pos;
}

interface XsdTagEntry {
  localTag: string;
  nameAttr?: string;
  refAttr?: string;
}

const NAME_ATTR_RE = /\bname\s*=\s*["']([^"']+)["']/;
const REF_ATTR_RE = /\bref\s*=\s*["']([^"']+)["']/;

function parseOpenTag(rawTag: string): XsdTagEntry | null {
  const m = /^<\s*([A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)/.exec(rawTag);
  if (!m) return null;
  const localTag = m[2];
  const nameMatch = NAME_ATTR_RE.exec(rawTag);
  const refMatch = REF_ATTR_RE.exec(rawTag);
  const rawRef = refMatch ? refMatch[1] : undefined;
  const refLocal = rawRef && rawRef.includes(':') ? rawRef.slice(rawRef.indexOf(':') + 1) : rawRef;
  return {
    localTag,
    nameAttr: nameMatch ? nameMatch[1] : undefined,
    refAttr: refLocal,
  };
}

export function resolveXsdCursorTarget(xsdText: string, offset: number): XsdCursorTarget {
  let clamped = Math.max(0, Math.min(offset, xsdText.length));
  // If cursor sits on leading indentation before `<tag` on the same line, advance into `<tag`
  const lineEnd = xsdText.indexOf('\n', clamped);
  const restOfLine = xsdText.slice(clamped, lineEnd === -1 ? xsdText.length : lineEnd);
  const leadingMatch = /^[ \t\r]*<(?!\/|!|\?)/.exec(restOfLine);
  if (leadingMatch) {
    clamped = Math.min(xsdText.length, clamped + leadingMatch[0].length);
  }
  const stack: XsdTagEntry[] = [];
  let i = 0;

  while (i < clamped) {
    if (xsdText.startsWith('<!--', i)) {
      const end = xsdText.indexOf('-->', i + 4);
      i = end === -1 ? xsdText.length : end + 3;
      continue;
    }
    if (xsdText.startsWith('<?', i)) {
      const end = xsdText.indexOf('?>', i + 2);
      i = end === -1 ? xsdText.length : end + 2;
      continue;
    }
    if (xsdText.startsWith('</', i)) {
      const gt = xsdText.indexOf('>', i + 2);
      if (gt === -1 || gt >= clamped) break;
      const closeRaw = xsdText.slice(i + 2, gt).trim();
      const colon = closeRaw.indexOf(':');
      const localClose = colon !== -1 ? closeRaw.slice(colon + 1) : closeRaw;
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].localTag === localClose) {
          stack.splice(s);
          break;
        }
      }
      i = gt + 1;
      continue;
    }
    if (xsdText[i] === '<') {
      const gt = xsdText.indexOf('>', i + 1);
      if (gt === -1) break;
      const rawTag = xsdText.slice(i, gt + 1);
      const selfClosing = rawTag.endsWith('/>');
      const entry = parseOpenTag(rawTag);

      // Cursor sits INSIDE this opening or self-closing tag!
      if (gt >= clamped) {
        if (entry) stack.push(entry);
        break;
      }

      if (entry && !selfClosing) {
        stack.push(entry);
      }
      i = gt + 1;
      continue;
    }
    const nextLt = xsdText.indexOf('<', i + 1);
    if (nextLt === -1 || nextLt >= clamped) break;
    i = nextLt;
  }

  let enclosingComplexType: string | undefined;
  let enclosingSimpleType: string | undefined;
  let enclosingGroup: string | undefined;
  let nearestElement: string | undefined;
  let nearestGroupRef: string | undefined;
  let topLevelElement: string | undefined;

  for (let s = stack.length - 1; s >= 0; s--) {
    const item = stack[s];
    if (item.localTag === 'group' && item.refAttr && !nearestGroupRef) {
      nearestGroupRef = item.refAttr;
    }
    if (!item.nameAttr) continue;
    if (item.localTag === 'element') {
      if (!nearestElement) nearestElement = item.nameAttr;
      if (s === 1 && stack[0]?.localTag === 'schema') {
        topLevelElement = item.nameAttr;
      }
    } else if (item.localTag === 'complexType' && !enclosingComplexType) {
      enclosingComplexType = item.nameAttr;
    } else if (item.localTag === 'simpleType' && !enclosingSimpleType) {
      enclosingSimpleType = item.nameAttr;
    } else if (item.localTag === 'group' && !enclosingGroup) {
      enclosingGroup = item.nameAttr;
    }
  }

  if (enclosingComplexType) {
    return {
      typeName: enclosingComplexType,
      elementName: nearestElement ?? (nearestGroupRef ? `group:${nearestGroupRef}` : undefined),
      symbolKind: 'complexType',
    };
  }
  if (enclosingGroup) {
    return {
      typeName: enclosingGroup,
      elementName: nearestElement,
      symbolKind: 'group',
    };
  }
  if (topLevelElement) {
    return {
      elementName: topLevelElement,
      symbolKind: 'element',
    };
  }
  if (nearestElement) {
    return {
      elementName: nearestElement,
      symbolKind: 'element',
    };
  }
  if (enclosingSimpleType) {
    return {
      typeName: enclosingSimpleType,
      symbolKind: 'simpleType',
    };
  }
  return {};
}
