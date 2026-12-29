export interface XmlTokenAtOffset {
  kind: 'element' | 'attribute';
  elementLocalName: string;
  elementRawName: string;
  attributeName?: string;
  rangeStart: number;
  rangeEnd: number;
  elementPath: string[];
}

export interface LinkedTagPair {
  openNameStart: number;
  openNameEnd: number;
  closeNameStart: number;
  closeNameEnd: number;
}

const NAME_CHAR_RE = /[\w:.-]/;

function stripPrefix(raw: string): string {
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1) : raw;
}

/** Skip comments, CDATA, and PIs while computing the element path up to `tagStart`. */
function computeElementPathToTag(text: string, tagStart: number, targetLocalName: string): string[] {
  const stack: string[] = [];
  let i = 0;
  while (i < tagStart) {
    if (text[i] !== '<') {
      i++;
      continue;
    }
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      i = end < 0 ? tagStart : end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', i)) {
      const end = text.indexOf(']]>', i + 9);
      i = end < 0 ? tagStart : end + 3;
      continue;
    }
    if (text.startsWith('<?', i) || text.startsWith('<!', i)) {
      const end = text.indexOf('>', i + 2);
      i = end < 0 ? tagStart : end + 1;
      continue;
    }
    const isClose = text[i + 1] === '/';
    const nameStart = isClose ? i + 2 : i + 1;
    let j = nameStart;
    while (j < tagStart && NAME_CHAR_RE.test(text[j])) j++;
    const rawName = text.slice(nameStart, j);
    let inQuote: string | null = null;
    let gt = j;
    while (gt < text.length) {
      const ch = text[gt];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        break;
      }
      gt++;
    }
    if (gt >= text.length) break;
    const selfClosing = !isClose && gt > nameStart && text[gt - 1] === '/';
    if (rawName) {
      const local = stripPrefix(rawName);
      if (isClose) {
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s] === local) {
            stack.splice(s);
            break;
          }
        }
      } else if (!selfClosing) {
        stack.push(local);
      }
    }
    i = gt + 1;
  }
  return [...stack, targetLocalName];
}

/**
 * Inspects whether `offset` lies on an XML element tag name (opening or closing)
 * or on an attribute name inside an opening tag.
 */
export function getXmlTokenAtOffset(text: string, offset: number): XmlTokenAtOffset | null {
  if (offset < 0 || offset > text.length) return null;

  // Locate enclosing `< ... >` without crossing another `>`
  let lt = -1;
  let inQuoteScan: string | null = null;
  for (let i = Math.min(offset, text.length - 1); i >= 0; i--) {
    const ch = text[i];
    if (ch === '>' && i < offset) return null;
    if (ch === '<') {
      lt = i;
      break;
    }
  }
  if (lt < 0) return null;
  if (text.startsWith('<!--', lt) || text.startsWith('<?', lt) || text.startsWith('<!', lt)) {
    return null;
  }

  let gt = -1;
  for (let i = lt + 1; i < text.length; i++) {
    const ch = text[i];
    if (inQuoteScan) {
      if (ch === inQuoteScan) inQuoteScan = null;
    } else if (ch === '"' || ch === "'") {
      inQuoteScan = ch;
    } else if (ch === '>') {
      gt = i;
      break;
    }
  }
  if (gt < 0 || offset > gt) return null;

  const isClose = text[lt + 1] === '/';
  const nameStart = isClose ? lt + 2 : lt + 1;
  let nameEnd = nameStart;
  while (nameEnd < gt && NAME_CHAR_RE.test(text[nameEnd])) nameEnd++;
  if (nameEnd === nameStart) return null;

  const rawName = text.slice(nameStart, nameEnd);
  const localName = stripPrefix(rawName);

  // Cursor on opening or closing tag name
  if (offset >= nameStart && offset <= nameEnd) {
    const path = isClose
      ? computeElementPathToTag(text, lt, localName).slice(0, -1)
      : computeElementPathToTag(text, lt, localName);
    const fixedPath = path.length > 0 && path[path.length - 1] === localName ? path : [...path, localName];
    return {
      kind: 'element',
      elementLocalName: localName,
      elementRawName: rawName,
      rangeStart: nameStart,
      rangeEnd: nameEnd,
      elementPath: fixedPath,
    };
  }

  if (isClose) return null;

  // Scan attributes inside `<tag ... >`
  let i = nameEnd;
  while (i < gt) {
    while (i < gt && /\s/.test(text[i])) i++;
    if (i >= gt || text[i] === '/') break;
    const attrStart = i;
    while (i < gt && NAME_CHAR_RE.test(text[i])) i++;
    const attrEnd = i;
    if (attrEnd === attrStart) {
      i++;
      continue;
    }
    const attrRaw = text.slice(attrStart, attrEnd);
    while (i < gt && /\s/.test(text[i])) i++;
    if (text[i] === '=') {
      i++;
      while (i < gt && /\s/.test(text[i])) i++;
      const q = text[i];
      if (q === '"' || q === "'") {
        i++;
        while (i < gt && text[i] !== q) i++;
        if (i < gt) i++;
      }
    }
    if (offset >= attrStart && offset <= attrEnd) {
      const attrLocal = stripPrefix(attrRaw);
      if (attrRaw === 'xmlns' || attrRaw.startsWith('xmlns:') || attrRaw.startsWith('xsi:')) {
        return null;
      }
      return {
        kind: 'attribute',
        elementLocalName: localName,
        elementRawName: rawName,
        attributeName: attrLocal,
        rangeStart: attrStart,
        rangeEnd: attrEnd,
        elementPath: computeElementPathToTag(text, lt, localName),
      };
    }
  }
  return null;
}

/**
 * Finds the matching opening/closing tag name offsets when the cursor is inside
 * either the opening tag name or closing tag name of a non-self-closing XML element.
 */
export function findMatchingTagPair(text: string, offset: number): LinkedTagPair | null {
  if (offset < 0 || offset > text.length) return null;

  let lt = -1;
  for (let i = Math.min(offset, text.length - 1); i >= 0; i--) {
    if (text[i] === '>' && i < offset) return null;
    if (text[i] === '<') {
      lt = i;
      break;
    }
  }
  if (lt < 0) return null;
  if (text.startsWith('<!--', lt) || text.startsWith('<?', lt) || text.startsWith('<!', lt)) {
    return null;
  }

  const isClose = text[lt + 1] === '/';
  const nameStart = isClose ? lt + 2 : lt + 1;
  let nameEnd = nameStart;
  while (nameEnd < text.length && NAME_CHAR_RE.test(text[nameEnd])) nameEnd++;
  if (nameEnd === nameStart || offset < nameStart || offset > nameEnd) return null;

  const rawName = text.slice(nameStart, nameEnd);
  const tagEnd = findTagClose(text, nameEnd);
  if (tagEnd < 0) return null;
  if (!isClose && text[tagEnd - 1] === '/') return null; // self-closing

  const escaped = rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!isClose) {
    // Scan forward for matching `</rawName>`
    const re = new RegExp(`<!--[\\s\\S]*?-->|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<(/?)${escaped}(?=[\\s/>])`, 'g');
    re.lastIndex = tagEnd + 1;
    let depth = 1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (!m[0].startsWith('<') || m[0].startsWith('<!--') || m[0].startsWith('<![CDATA[')) continue;
      const closeGt = findTagClose(text, m.index + m[0].length);
      if (closeGt < 0) break;
      if (m[1] === '/') {
        depth--;
        if (depth === 0) {
          return {
            openNameStart: nameStart,
            openNameEnd: nameEnd,
            closeNameStart: m.index + 2,
            closeNameEnd: m.index + 2 + rawName.length,
          };
        }
      } else if (text[closeGt - 1] !== '/') {
        depth++;
      }
    }
    return null;
  }

  // Scan backward for matching `<rawName ...>`
  const tokens: Array<{ idx: number; isClose: boolean; selfClosing: boolean }> = [];
  const scan = new RegExp(`<!--[\\s\\S]*?-->|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<(/?)${escaped}(?=[\\s/>])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = scan.exec(text)) !== null && m.index < lt) {
    if (m[0].startsWith('<!--') || m[0].startsWith('<![CDATA[')) continue;
    const closeGt = findTagClose(text, m.index + m[0].length);
    if (closeGt < 0) break;
    tokens.push({
      idx: m.index,
      isClose: m[1] === '/',
      selfClosing: m[1] !== '/' && text[closeGt - 1] === '/',
    });
  }
  let depth = 1;
  for (let k = tokens.length - 1; k >= 0; k--) {
    const t = tokens[k];
    if (t.selfClosing) continue;
    if (t.isClose) {
      depth++;
    } else {
      depth--;
      if (depth === 0) {
        return {
          openNameStart: t.idx + 1,
          openNameEnd: t.idx + 1 + rawName.length,
          closeNameStart: nameStart,
          closeNameEnd: nameEnd,
        };
      }
    }
  }
  return null;
}

function findTagClose(text: string, start: number): number {
  let inQuote: string | null = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}
