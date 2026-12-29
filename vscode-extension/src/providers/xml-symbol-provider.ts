import * as vscode from 'vscode';

export interface OutlineElementNode {
  name: string;
  detail: string;
  openStart: number;
  openNameStart: number;
  openNameEnd: number;
  openEnd: number;
  fullEnd: number;
  children: OutlineElementNode[];
}

export interface FoldSpan {
  startOffset: number;
  endOffset: number;
  kind: 'element' | 'comment';
}

const PRIORITY_ATTRS = [
  'locationId',
  'id',
  'name',
  'key',
  'code',
  'parameterId',
  'moduleInstanceId',
  'ref',
  'type',
];
const MAX_SYMBOLS = 4000;
const MAX_TEXT_PREVIEW = 32;

function extractDetailFromAttrs(attrSlice: string): string {
  if (!attrSlice.trim()) return '';
  const attrs = new Map<string, string>();
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrSlice)) !== null) {
    const rawKey = m[1];
    if (rawKey === 'xmlns' || rawKey.startsWith('xmlns:') || rawKey.startsWith('xsi:')) continue;
    const key = rawKey.includes(':') ? rawKey.slice(rawKey.indexOf(':') + 1) : rawKey;
    attrs.set(key, m[2] ?? m[3] ?? '');
  }
  for (const pref of PRIORITY_ATTRS) {
    const val = attrs.get(pref);
    if (val) return `${pref}="${val}"`;
  }
  const first = attrs.entries().next();
  if (!first.done && first.value[1]) {
    const val = first.value[1];
    return `${first.value[0]}="${val.length > MAX_TEXT_PREVIEW ? `${val.slice(0, MAX_TEXT_PREVIEW)}…` : val}"`;
  }
  return '';
}

/**
 * Single-pass structural XML scanner producing an outline tree + folding spans
 * (comments and multiline elements), resilient to unclosed or malformed tags.
 */
export function parseXmlOutline(text: string): {
  roots: OutlineElementNode[];
  folds: FoldSpan[];
} {
  const roots: OutlineElementNode[] = [];
  const folds: FoldSpan[] = [];
  const stack: OutlineElementNode[] = [];
  let symbolCount = 0;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;

    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      const commentEnd = end < 0 ? len : end + 3;
      folds.push({ startOffset: lt, endOffset: commentEnd, kind: 'comment' });
      i = commentEnd;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      i = end < 0 ? len : end + 3;
      continue;
    }
    if (text.startsWith('<?', lt) || text.startsWith('<!', lt)) {
      const end = text.indexOf('>', lt + 2);
      i = end < 0 ? len : end + 1;
      continue;
    }

    const isClose = text[lt + 1] === '/';
    const nameStart = isClose ? lt + 2 : lt + 1;
    let nameEnd = nameStart;
    while (nameEnd < len && /[\w:.-]/.test(text[nameEnd])) nameEnd++;

    let inQuote: string | null = null;
    let gt = nameEnd;
    while (gt < len) {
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
    if (gt >= len) break;

    const rawName = text.slice(nameStart, nameEnd);
    const localName = rawName.includes(':') ? rawName.slice(rawName.indexOf(':') + 1) : rawName;

    if (!rawName) {
      i = gt + 1;
      continue;
    }

    if (isClose) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].name === localName) {
          const popped = stack.splice(s)[0];
          popped.fullEnd = gt + 1;
          if (!popped.detail && popped.children.length === 0) {
            const inner = text.slice(popped.openEnd, lt).trim();
            if (inner && !inner.includes('<') && !inner.includes('\n')) {
              popped.detail =
                inner.length > MAX_TEXT_PREVIEW ? `${inner.slice(0, MAX_TEXT_PREVIEW)}…` : inner;
            }
          }
          folds.push({ startOffset: popped.openStart, endOffset: popped.fullEnd, kind: 'element' });
          break;
        }
      }
      i = gt + 1;
      continue;
    }

    const selfClosing = text[gt - 1] === '/';
    const attrSlice = text.slice(nameEnd, selfClosing ? gt - 1 : gt);

    if (symbolCount < MAX_SYMBOLS) {
      const node: OutlineElementNode = {
        name: localName,
        detail: extractDetailFromAttrs(attrSlice),
        openStart: lt,
        openNameStart: nameStart,
        openNameEnd: nameEnd,
        openEnd: gt + 1,
        fullEnd: gt + 1,
        children: [],
      };
      symbolCount++;
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(node);
      } else {
        roots.push(node);
      }
      if (!selfClosing) {
        stack.push(node);
      } else {
        folds.push({ startOffset: lt, endOffset: gt + 1, kind: 'element' });
      }
    }
    i = gt + 1;
  }

  for (const unclosed of stack) {
    unclosed.fullEnd = len;
  }
  return { roots, folds };
}

function toDocumentSymbol(
  node: OutlineElementNode,
  doc: vscode.TextDocument,
): vscode.DocumentSymbol {
  const fullRange = new vscode.Range(doc.positionAt(node.openStart), doc.positionAt(node.fullEnd));
  const selRange = new vscode.Range(
    doc.positionAt(node.openNameStart),
    doc.positionAt(node.openNameEnd),
  );
  const kind =
    node.children.length > 0 ? vscode.SymbolKind.Struct : vscode.SymbolKind.Field;
  const sym = new vscode.DocumentSymbol(node.name, node.detail, kind, fullRange, selRange);
  sym.children = node.children.map((ch) => toDocumentSymbol(ch, doc));
  return sym;
}

/**
 * Provides VS Code Document Outline, top-of-editor Breadcrumbs, and `Ctrl+Shift+O`
 * navigation (toggleable via `xmlVisualEditor.editor.enableOutlineAndBreadcrumbs`).
 */
export class XmlDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken,
  ): vscode.DocumentSymbol[] {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('editor.enableOutlineAndBreadcrumbs', true)) return [];

    const { roots } = parseXmlOutline(document.getText());
    return roots.map((r) => toDocumentSymbol(r, document));
  }
}

/**
 * Provides XML element and comment block folding ranges
 * (toggleable via `xmlVisualEditor.editor.enableOutlineAndBreadcrumbs`).
 */
export class XmlFoldingRangeProvider implements vscode.FoldingRangeProvider {
  provideFoldingRanges(
    document: vscode.TextDocument,
    _context: vscode.FoldingContext,
    _token: vscode.CancellationToken,
  ): vscode.FoldingRange[] {
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    if (!cfg.get<boolean>('editor.enableOutlineAndBreadcrumbs', true)) return [];

    const { folds } = parseXmlOutline(document.getText());
    const out: vscode.FoldingRange[] = [];
    for (const f of folds) {
      const startLine = document.positionAt(f.startOffset).line;
      const endLine = document.positionAt(f.endOffset).line;
      if (endLine > startLine) {
        out.push(
          new vscode.FoldingRange(
            startLine,
            endLine,
            f.kind === 'comment' ? vscode.FoldingRangeKind.Comment : undefined,
          ),
        );
      }
    }
    return out;
  }
}
