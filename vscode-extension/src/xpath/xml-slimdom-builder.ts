import { SaxesParser } from 'saxes';
import * as slimdom from 'slimdom';

export interface XmlNodeProvenance {
  line: number;
  column: number;
  canonicalXPath: string;
  nodeId: string;
  attrName?: string;
}

export interface ParsedXmlDocument {
  document: slimdom.Document;
  provenance: WeakMap<slimdom.Node, XmlNodeProvenance>;
  defaultNamespace: string;
  namespaces: Map<string, string>;
}

export interface XmlParseErrorResult {
  error: string;
  line: number;
  column: number;
}

export type XmlBuildResult =
  | { ok: true; value: ParsedXmlDocument }
  | { ok: false; error: XmlParseErrorResult };

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

interface ElementFrame {
  element: slimdom.Element;
  path: string;
  childCounts: Map<string, number>;
  textCount: number;
  commentCount: number;
}

/**
 * Parses XML via `saxes` into a `slimdom.Document` while tracking 1-based line,
 * column, and canonical XPath/nodeId (`/root[1]/child[2]`) matching the C++
 * engine convention so Grid View focus and Text View highlights stay unified.
 */
export function buildSlimdomWithProvenance(xmlContent: string): XmlBuildResult {
  const doc = new slimdom.Document();
  const provenance = new WeakMap<slimdom.Node, XmlNodeProvenance>();
  const namespaces = new Map<string, string>();
  let defaultNamespace = '';
  let rootSeen = false;
  let parseErr: XmlParseErrorResult | undefined;

  const stack: ElementFrame[] = [];
  let rootTextCount = 0;
  let rootCommentCount = 0;

  const parser = new SaxesParser({ xmlns: true, position: true });

  const recordProv = (
    node: slimdom.Node,
    line: number,
    column: number,
    canonicalXPath: string,
    nodeId: string,
    attrName?: string,
  ): void => {
    provenance.set(node, { line, column, canonicalXPath, nodeId, attrName });
  };

  parser.on('error', (err) => {
    if (!parseErr) {
      parseErr = {
        error: err.message,
        line: Math.max(1, parser.line),
        column: Math.max(1, parser.column),
      };
    }
  });

  parser.on('opentagstart', () => {
    // Capture start tag line/column on opentag below via parser position approximation.
  });

  parser.on('opentag', (tag) => {
    if (parseErr) return;
    const line = Math.max(1, parser.line);
    const column = Math.max(1, parser.column);
    const isRoot = !rootSeen;
    rootSeen = true;

    const nsUri = tag.uri && tag.uri.length > 0 ? tag.uri : null;
    const elem = nsUri ? doc.createElementNS(nsUri, tag.name) : doc.createElement(tag.name);

    const parentFrame = stack[stack.length - 1];
    const parentPath = parentFrame ? parentFrame.path : '';
    const countMap = parentFrame ? parentFrame.childCounts : new Map<string, number>();
    const idx = (countMap.get(tag.name) ?? 0) + 1;
    countMap.set(tag.name, idx);
    const elemPath = `${parentPath}/${tag.name}[${idx}]`;

    recordProv(elem, line, column, elemPath, elemPath);

    for (const [attrName, attrInfo] of Object.entries(tag.attributes)) {
      if (attrName === 'xmlns') {
        if (isRoot) defaultNamespace = attrInfo.value;
        elem.setAttributeNS(XMLNS_NS, 'xmlns', attrInfo.value);
        continue;
      }
      if (attrName.startsWith('xmlns:')) {
        const prefix = attrName.slice(6);
        if (!namespaces.has(prefix) && attrInfo.value) {
          namespaces.set(prefix, attrInfo.value);
        }
        elem.setAttributeNS(XMLNS_NS, attrName, attrInfo.value);
        continue;
      }

      const attrNs =
        attrInfo.uri && attrInfo.uri.length > 0
          ? attrInfo.uri
          : attrInfo.prefix === 'xml'
            ? XML_NS
            : null;
      const attrNode = attrNs
        ? doc.createAttributeNS(attrNs, attrName)
        : doc.createAttribute(attrName);
      attrNode.value = attrInfo.value;
      elem.setAttributeNode(attrNode);

      const attrPath = `${elemPath}/@${attrName}`;
      recordProv(attrNode, line, column, attrPath, elemPath, attrName);
    }

    if (parentFrame) {
      parentFrame.element.appendChild(elem);
    } else {
      doc.appendChild(elem);
    }

    stack.push({
      element: elem,
      path: elemPath,
      childCounts: new Map<string, number>(),
      textCount: 0,
      commentCount: 0,
    });
  });

  parser.on('closetag', () => {
    if (parseErr) return;
    stack.pop();
  });

  parser.on('text', (text) => {
    if (parseErr || stack.length === 0) return;
    const frame = stack[stack.length - 1];
    frame.textCount += 1;
    const node = doc.createTextNode(text);
    const line = Math.max(1, parser.line);
    const col = Math.max(1, parser.column);
    recordProv(node, line, col, `${frame.path}/text()[${frame.textCount}]`, frame.path);
    frame.element.appendChild(node);
  });

  parser.on('cdata', (cdata) => {
    if (parseErr || stack.length === 0) return;
    const frame = stack[stack.length - 1];
    frame.textCount += 1;
    const node = doc.createTextNode(cdata);
    const line = Math.max(1, parser.line);
    const col = Math.max(1, parser.column);
    recordProv(node, line, col, `${frame.path}/text()[${frame.textCount}]`, frame.path);
    frame.element.appendChild(node);
  });

  parser.on('comment', (comment) => {
    if (parseErr) return;
    const line = Math.max(1, parser.line);
    const col = Math.max(1, parser.column);
    const node = doc.createComment(comment);
    const frame = stack[stack.length - 1];
    if (frame) {
      frame.commentCount += 1;
      recordProv(node, line, col, `${frame.path}/comment()[${frame.commentCount}]`, frame.path);
      frame.element.appendChild(node);
    } else {
      rootCommentCount += 1;
      recordProv(node, line, col, `/comment()[${rootCommentCount}]`, '/');
      doc.appendChild(node);
    }
  });

  parser.on('processinginstruction', (pi) => {
    if (parseErr) return;
    const line = Math.max(1, parser.line);
    const col = Math.max(1, parser.column);
    const node = doc.createProcessingInstruction(pi.target, pi.body);
    const frame = stack[stack.length - 1];
    if (frame) {
      recordProv(node, line, col, `${frame.path}/processing-instruction('${pi.target}')`, frame.path);
      frame.element.appendChild(node);
    } else {
      rootTextCount += 1;
      recordProv(node, line, col, `/processing-instruction('${pi.target}')[${rootTextCount}]`, '/');
      doc.appendChild(node);
    }
  });

  try {
    parser.write(xmlContent).close();
  } catch (err) {
    return {
      ok: false,
      error: {
        error: err instanceof Error ? err.message : String(err),
        line: Math.max(1, parser.line),
        column: Math.max(1, parser.column),
      },
    };
  }

  if (parseErr) {
    return { ok: false, error: parseErr };
  }
  if (!doc.documentElement) {
    return {
      ok: false,
      error: { error: 'Document has no root element.', line: 1, column: 1 },
    };
  }

  return {
    ok: true,
    value: {
      document: doc,
      provenance,
      defaultNamespace,
      namespaces,
    },
  };
}
