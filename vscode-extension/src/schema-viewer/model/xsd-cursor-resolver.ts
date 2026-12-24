/**
 * Lightweight client-side parser that inspects an XSD text document at a cursor
 * offset and identifies the enclosing XSD complexType/simpleType/element declaration
 * so switching from XSD Text View to Visual Schema Viewer jumps directly to it.
 */

export interface XsdCursorTarget {
  typeName?: string;
  elementName?: string;
  symbolKind?: 'element' | 'complexType' | 'simpleType';
}

interface XsdTagEntry {
  localTag: string;
  nameAttr?: string;
}

const NAME_ATTR_RE = /\bname\s*=\s*["']([^"']+)["']/;

function parseOpenTag(rawTag: string): XsdTagEntry | null {
  const m = /^<\s*([A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)/.exec(rawTag);
  if (!m) return null;
  const localTag = m[2];
  const nameMatch = NAME_ATTR_RE.exec(rawTag);
  return {
    localTag,
    nameAttr: nameMatch ? nameMatch[1] : undefined,
  };
}

export function resolveXsdCursorTarget(xsdText: string, offset: number): XsdCursorTarget {
  const clamped = Math.max(0, Math.min(offset, xsdText.length));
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
  let nearestElement: string | undefined;
  let topLevelElement: string | undefined;

  for (let s = stack.length - 1; s >= 0; s--) {
    const item = stack[s];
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
    }
  }

  if (enclosingComplexType) {
    return {
      typeName: enclosingComplexType,
      elementName: nearestElement,
      symbolKind: 'complexType',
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
