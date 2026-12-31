/**
 * Pure XML node-ID <-> character-offset resolver (zero VS Code imports, unit-tested).
 *
 * Supports Grid View `nodeId` paths such as:
 * - `/grids/regular[2]/description`
 * - `/grids/regular[2]/@locationId`
 * - `/grids/regular[2]/#comment[1]`
 * - `/grids/regular[2]#group`
 * - `/grids/regular[2]/#text`
 * as well as plain tag-name `elementPath` arrays (e.g. `['grids', 'regular', 'description']`).
 */

export interface XmlNodeSpan {
  startOffset: number;
  endOffset: number;
}

interface ParsedSegment {
  name: string;
  ordinal: number; // 1-based
}

interface StackFrame {
  tag: string;
  ordinal: number;
  childCounts: Map<string, number>;
  commentCount: number;
}

function parseNodeIdPath(rawId: string): {
  segments: ParsedSegment[];
  attrName: string | null;
} {
  let clean = rawId.trim();
  if (clean.endsWith('#group')) clean = clean.slice(0, -'#group'.length);
  if (clean.endsWith('/#text')) clean = clean.slice(0, -'/#text'.length);
  let attrName: string | null = null;
  const attrPos = clean.lastIndexOf('/@');
  if (attrPos > 0) {
    attrName = clean.slice(attrPos + 2);
    clean = clean.slice(0, attrPos);
  }
  const parts = clean.split('/').filter(Boolean);
  const segments: ParsedSegment[] = parts.map((seg) => {
    const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(seg);
    return {
      name: m ? m[1] : seg,
      ordinal: m && m[2] ? Math.max(1, parseInt(m[2], 10)) : 1,
    };
  });
  return { segments, attrName };
}

function findAttrSpanInOpenTag(
  xml: string,
  tagStart: number,
  tagEnd: number,
  attrName: string,
): XmlNodeSpan | null {
  const header = xml.slice(tagStart, tagEnd);
  const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:\\s)(${escaped})\\s*=`);
  const m = re.exec(header);
  if (!m) return null;
  const start = tagStart + m.index + (m[0].indexOf(m[1]));
  return { startOffset: start, endOffset: start + attrName.length };
}

function stackMatches(
  stack: readonly StackFrame[],
  segments: readonly ParsedSegment[],
  ignoreOrdinals: boolean,
): boolean {
  if (stack.length !== segments.length) return false;
  for (let i = 0; i < segments.length; i++) {
    if (stack[i].tag !== segments[i].name) return false;
    if (!ignoreOrdinals && stack[i].ordinal !== segments[i].ordinal) return false;
  }
  return true;
}

function scanTagEnd(xml: string, start: number): number {
  let quote = '';
  for (let i = start; i < xml.length; i++) {
    const ch = xml[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return xml.length - 1;
}

function findWithSegments(
  xml: string,
  segments: readonly ParsedSegment[],
  attrName: string | null,
  ignoreOrdinals: boolean,
): XmlNodeSpan | null {
  if (segments.length === 0) return null;
  const wantComment = segments[segments.length - 1].name === '#comment';
  const parentSegs = wantComment ? segments.slice(0, -1) : segments;
  const targetCommentOrd = wantComment ? segments[segments.length - 1].ordinal : 0;

  const stack: StackFrame[] = [];
  let rootCounts = new Map<string, number>();
  let docCommentCount = 0;

  let i = 0;
  const len = xml.length;
  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;

    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      const endPos = end >= 0 ? end + 3 : len;
      if (stack.length === 0) {
        docCommentCount += 1;
        if (wantComment && parentSegs.length === 0 && docCommentCount === targetCommentOrd) {
          return { startOffset: lt, endOffset: endPos };
        }
      } else {
        const top = stack[stack.length - 1];
        top.commentCount += 1;
        if (
          wantComment &&
          stackMatches(stack, parentSegs, ignoreOrdinals) &&
          (ignoreOrdinals || top.commentCount === targetCommentOrd)
        ) {
          return { startOffset: lt, endOffset: endPos };
        }
      }
      i = endPos;
      continue;
    }

    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      i = end >= 0 ? end + 3 : len;
      continue;
    }

    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      i = end >= 0 ? end + 2 : len;
      continue;
    }

    if (xml.startsWith('<!', lt)) {
      const end = scanTagEnd(xml, lt + 2);
      i = end + 1;
      continue;
    }

    if (xml[lt + 1] === '/') {
      const end = scanTagEnd(xml, lt + 2);
      if (stack.length > 0) stack.pop();
      i = end + 1;
      continue;
    }

    const tagEnd = scanTagEnd(xml, lt + 1);
    const nameMatch = /^<([A-Za-z_][\w:.-]*)/.exec(xml.slice(lt, tagEnd + 1));
    if (!nameMatch) {
      i = tagEnd + 1;
      continue;
    }
    const tag = nameMatch[1];
    const selfClosing = tagEnd > lt && xml[tagEnd - 1] === '/';

    const counts = stack.length > 0 ? stack[stack.length - 1].childCounts : rootCounts;
    const ord = (counts.get(tag) ?? 0) + 1;
    counts.set(tag, ord);

    stack.push({ tag, ordinal: ord, childCounts: new Map(), commentCount: 0 });

    if (!wantComment && stackMatches(stack, segments, ignoreOrdinals)) {
      if (attrName) {
        const attrSpan = findAttrSpanInOpenTag(xml, lt, tagEnd + 1, attrName);
        if (attrSpan) return attrSpan;
      }
      return { startOffset: lt + 1, endOffset: lt + 1 + tag.length };
    }

    if (selfClosing) {
      stack.pop();
    }
    i = tagEnd + 1;
  }
  rootCounts = new Map();
  return null;
}

/**
 * Locate the character offset span of a Grid View `nodeId` (or fallback `elementPath`)
 * inside raw XML text so Text Editor focuses and reveals the exact element/attribute.
 */
export function findXmlNodeOffset(
  xmlText: string,
  nodeId?: string,
  fallbackPath?: readonly string[],
): XmlNodeSpan | null {
  if (typeof nodeId === 'string' && nodeId.trim()) {
    const { segments, attrName } = parseNodeIdPath(nodeId);
    const exact = findWithSegments(xmlText, segments, attrName, false);
    if (exact) return exact;
    const relaxed = findWithSegments(xmlText, segments, attrName, true);
    if (relaxed) return relaxed;
  }
  if (fallbackPath && fallbackPath.length > 0) {
    let attrName: string | null = null;
    const cleanPath = fallbackPath.slice();
    if (cleanPath[cleanPath.length - 1]?.startsWith('@')) {
      attrName = cleanPath.pop()!.slice(1);
    }
    const segs: ParsedSegment[] = cleanPath.map((name) => ({ name, ordinal: 1 }));
    return findWithSegments(xmlText, segs, attrName, true);
  }
  return null;
}

function buildIndexedPath(stack: readonly StackFrame[]): string {
  return '/' + stack.map((f) => `${f.tag}[${f.ordinal}]`).join('/');
}

function findAttrAtOffsetInTag(
  xml: string,
  tagStart: number,
  tagEnd: number,
  offset: number,
): string | null {
  const header = xml.slice(tagStart, tagEnd + 1);
  const rel = offset - tagStart;
  const re = /\s([A-Za-z_][\w:.-]*)\s*=\s*(?:"[^"]*"|'[^']*')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(header)) !== null) {
    const start = m.index + 1;
    const end = m.index + m[0].length;
    if (rel >= start && rel <= end) {
      return m[1];
    }
  }
  return null;
}

/**
 * Reverse resolver: given a character offset in raw XML text, compute the exact
 * indexed Grid View node ID (e.g. `/grids[1]/regular[2]/description[1]`,
 * `/grids[1]/regular[2]/@locationId`, or `/grids[1]/regular[2]/#comment[1]`).
 */
export function findXmlNodeIdAtOffset(xmlText: string, rawOffset: number): string | null {
  const len = xmlText.length;
  const offset = Math.max(0, Math.min(rawOffset, len));
  const stack: StackFrame[] = [];
  const rootCounts = new Map<string, number>();
  let docCommentCount = 0;

  let i = 0;
  while (i < len) {
    const lt = xmlText.indexOf('<', i);
    if (lt < 0 || lt > offset) {
      return stack.length > 0 ? buildIndexedPath(stack) : null;
    }

    if (xmlText.startsWith('<!--', lt)) {
      const end = xmlText.indexOf('-->', lt + 4);
      const endPos = end >= 0 ? end + 3 : len;
      let ord: number;
      if (stack.length === 0) {
        docCommentCount += 1;
        ord = docCommentCount;
      } else {
        stack[stack.length - 1].commentCount += 1;
        ord = stack[stack.length - 1].commentCount;
      }
      if (offset >= lt && offset <= endPos) {
        const prefix = stack.length > 0 ? buildIndexedPath(stack) : '';
        return `${prefix}/#comment[${ord}]`;
      }
      i = endPos;
      continue;
    }

    if (xmlText.startsWith('<![CDATA[', lt)) {
      const end = xmlText.indexOf(']]>', lt + 9);
      const endPos = end >= 0 ? end + 3 : len;
      if (offset >= lt && offset <= endPos) {
        return stack.length > 0 ? buildIndexedPath(stack) : null;
      }
      i = endPos;
      continue;
    }

    if (xmlText.startsWith('<?', lt)) {
      const end = xmlText.indexOf('?>', lt + 2);
      i = end >= 0 ? end + 2 : len;
      continue;
    }

    if (xmlText.startsWith('<!', lt)) {
      const end = scanTagEnd(xmlText, lt + 2);
      i = end + 1;
      continue;
    }

    if (xmlText[lt + 1] === '/') {
      const end = scanTagEnd(xmlText, lt + 2);
      if (offset >= lt && offset <= end + 1) {
        return stack.length > 0 ? buildIndexedPath(stack) : null;
      }
      if (stack.length > 0) stack.pop();
      i = end + 1;
      continue;
    }

    const tagEnd = scanTagEnd(xmlText, lt + 1);
    const nameMatch = /^<([A-Za-z_][\w:.-]*)/.exec(xmlText.slice(lt, tagEnd + 1));
    if (!nameMatch) {
      i = tagEnd + 1;
      continue;
    }
    const tag = nameMatch[1];
    const selfClosing = tagEnd > lt && xmlText[tagEnd - 1] === '/';

    const counts = stack.length > 0 ? stack[stack.length - 1].childCounts : rootCounts;
    const ord = (counts.get(tag) ?? 0) + 1;
    counts.set(tag, ord);
    stack.push({ tag, ordinal: ord, childCounts: new Map(), commentCount: 0 });

    if (offset >= lt && offset <= tagEnd) {
      const basePath = buildIndexedPath(stack);
      const attr = findAttrAtOffsetInTag(xmlText, lt, tagEnd, offset);
      return attr ? `${basePath}/@${attr}` : basePath;
    }

    if (selfClosing) {
      stack.pop();
    }
    i = tagEnd + 1;
  }

  return stack.length > 0 ? buildIndexedPath(stack) : null;
}

/** Combine a Grid table row `nodeId` + `#col/...` `columnId` into an exact target node ID. */
export function resolveGridCellTargetNodeId(nodeId: string, columnId?: string): string {
  const cleanRow = (nodeId || '').replace(/#group$/, '');
  if (!cleanRow || !columnId || !columnId.includes('#col/')) return cleanRow;
  const suf = columnId.slice(columnId.indexOf('#col/') + 5);
  if (suf === '#comment' || suf.startsWith('#comment@')) return `${cleanRow}/#comment[1]`;
  if (suf.startsWith('@')) return `${cleanRow}/${suf}`;
  if (suf && suf !== 'Abc' && suf !== '(value)') return `${cleanRow}/${suf}`;
  return cleanRow;
}

function findFullAttrValueSpan(
  xml: string,
  tagStart: number,
  tagEnd: number,
  attrName: string,
): XmlNodeSpan | null {
  const header = xml.slice(tagStart, tagEnd + 1);
  const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:\\s)(${escaped}\\s*=\\s*(?:"[^"]*"|'[^']*'))`);
  const m = re.exec(header);
  if (!m) return null;
  const start = tagStart + m.index + m[0].indexOf(m[1]);
  return { startOffset: start, endOffset: start + m[1].length };
}

/**
 * Exact token span for Split View Grid -> Text highlighting:
 * - Attribute: full `name="value"` span
 * - Leaf element: full `<tag>value</tag>` (or `<tag/>`) span when compact (<= 240 chars)
 * - Container element: opening `<tag ...>` span
 * - Comment: full `<!-- ... -->` span
 */
export function findXmlExactTokenSpan(
  xmlText: string,
  nodeId?: string,
  fallbackPath?: readonly string[],
): XmlNodeSpan | null {
  const base = findXmlNodeOffset(xmlText, nodeId, fallbackPath);
  if (!base) return null;
  const cleanId = (nodeId ?? '').trim();
  const isComment = cleanId.includes('/#comment');
  if (isComment) return base;

  const attrPos = cleanId.lastIndexOf('/@');
  if (attrPos > 0) {
    const attrName = cleanId.slice(attrPos + 2);
    const lt = xmlText.lastIndexOf('<', base.startOffset);
    if (lt >= 0) {
      const gt = scanTagEnd(xmlText, lt + 1);
      const fullAttr = findFullAttrValueSpan(xmlText, lt, gt, attrName);
      if (fullAttr) return fullAttr;
    }
    return base;
  }

  const lt = xmlText.lastIndexOf('<', base.startOffset);
  if (lt < 0) return base;
  const tagEnd = scanTagEnd(xmlText, lt + 1);
  const tagName = xmlText.slice(base.startOffset, base.endOffset);
  const selfClosing = tagEnd > lt && xmlText[tagEnd - 1] === '/';
  if (selfClosing) return { startOffset: lt, endOffset: tagEnd + 1 };

  const closeToken = `</${tagName}>`;
  const closeIdx = xmlText.indexOf(closeToken, tagEnd + 1);
  if (closeIdx > tagEnd && closeIdx - lt <= 240) {
    const inner = xmlText.slice(tagEnd + 1, closeIdx);
    if (!inner.includes('<')) {
      return { startOffset: lt, endOffset: closeIdx + closeToken.length };
    }
  }
  return { startOffset: lt, endOffset: tagEnd + 1 };
}
