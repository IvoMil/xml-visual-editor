import * as vscode from 'vscode';

export interface ElementSpan {
  fullStart: number;
  fullEnd: number;
  openNameStart: number;
  openNameEnd: number;
  closeNameStart?: number;
  closeNameEnd?: number;
  contentStart?: number;
  contentEnd?: number;
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseBracketList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function rankClosestCandidates(
  input: string,
  allowed: string[],
  maxCount: number,
): string[] {
  const maxDist = Math.max(2, Math.ceil(input.length * 0.6));
  const lower = input.toLowerCase();
  return allowed
    .filter((c) => c !== input)
    .map((c) => ({ c, d: levenshteinDistance(lower, c.toLowerCase()) }))
    .filter((x) => x.d <= maxDist)
    .sort((a, b) => a.d - b.d)
    .slice(0, maxCount)
    .map((x) => x.c);
}

export function findOpeningTagCloseOffset(
  document: vscode.TextDocument,
  line: number,
): { insertOffset: number; selfClosing: boolean; tagEnd: number } | null {
  const text = document.getText();
  const lineStart = document.offsetAt(new vscode.Position(line, 0));
  const lt = text.indexOf('<', lineStart);
  if (lt < 0) return null;
  let inQuote: string | null = null;
  for (let i = lt + 1; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '>') {
      const selfClosing = i > lt + 1 && text[i - 1] === '/';
      return {
        insertOffset: selfClosing ? i - 1 : i,
        selfClosing,
        tagEnd: i + 1,
      };
    }
  }
  return null;
}

export function buildInsertChildEdit(
  document: vscode.TextDocument,
  parentLine: number,
  childName: string,
): vscode.WorkspaceEdit | null {
  const openInfo = findOpeningTagCloseOffset(document, parentLine);
  if (!openInfo) return null;

  const lineText = document.lineAt(parentLine).text;
  const parentIndent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const childIndent = `${parentIndent}  `;
  const edit = new vscode.WorkspaceEdit();

  if (openInfo.selfClosing) {
    const text = document.getText();
    const lineStart = document.offsetAt(new vscode.Position(parentLine, 0));
    const lt = text.indexOf('<', lineStart);
    const nameMatch = text.slice(lt + 1).match(/^([\w:.-]+)/);
    if (!nameMatch) return null;
    const parentRawName = nameMatch[1];
    edit.replace(
      document.uri,
      new vscode.Range(
        document.positionAt(openInfo.insertOffset),
        document.positionAt(openInfo.tagEnd),
      ),
      `>\n${childIndent}<${childName}></${childName}>\n${parentIndent}</${parentRawName}>`,
    );
  } else {
    edit.insert(
      document.uri,
      document.positionAt(openInfo.tagEnd),
      `\n${childIndent}<${childName}></${childName}>`,
    );
  }
  return edit;
}

export function findAttributeSpan(
  document: vscode.TextDocument,
  line: number,
  attrName: string,
): { fullStart: number; fullEnd: number; nameStart: number; nameEnd: number } | null {
  const openInfo = findOpeningTagCloseOffset(document, line);
  if (!openInfo) return null;
  const text = document.getText();
  const lineStart = document.offsetAt(new vscode.Position(line, 0));
  const lt = text.indexOf('<', lineStart);
  if (lt < 0) return null;
  const tagText = text.slice(lt, openInfo.tagEnd);
  const escaped = escapeRegex(attrName);
  const re = new RegExp(`(\\s+)(${escaped})\\s*=\\s*(?:"[^"]*"|'[^']*')`);
  const m = re.exec(tagText);
  if (!m) return null;
  const fullStart = lt + m.index;
  const nameStart = fullStart + m[1].length;
  return {
    fullStart,
    fullEnd: fullStart + m[0].length,
    nameStart,
    nameEnd: nameStart + m[2].length,
  };
}

export function findElementSpan(
  document: vscode.TextDocument,
  line: number,
  localName: string,
): ElementSpan | null {
  const text = document.getText();
  const lineStart = document.offsetAt(new vscode.Position(line, 0));
  const escaped = escapeRegex(localName);
  const openRe = new RegExp(`<((?:[\\w.-]+:)?${escaped})(?=[\\s/>])`);
  const openMatch = openRe.exec(text.slice(lineStart));
  if (!openMatch) return null;

  const fullStart = lineStart + openMatch.index;
  const rawName = openMatch[1];
  const prefixLen = rawName.includes(':') ? rawName.indexOf(':') + 1 : 0;
  const openNameStart = fullStart + 1 + prefixLen;
  const openNameEnd = fullStart + 1 + rawName.length;

  let inQuote: string | null = null;
  let openEnd = -1;
  let selfClosing = false;
  for (let i = openNameEnd; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") inQuote = ch;
    else if (ch === '>') {
      selfClosing = text[i - 1] === '/';
      openEnd = i + 1;
      break;
    }
  }
  if (openEnd < 0) return null;
  if (selfClosing) {
    return { fullStart, fullEnd: openEnd, openNameStart, openNameEnd };
  }

  const tagScan = new RegExp(`<(/?)${escapeRegex(rawName)}(?=[\\s/>])`, 'g');
  tagScan.lastIndex = openEnd;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = tagScan.exec(text)) !== null) {
    const isClose = m[1] === '/';
    const gt = text.indexOf('>', m.index);
    if (gt < 0) break;
    const isSelf = !isClose && text[gt - 1] === '/';
    if (isClose) {
      depth--;
      if (depth === 0) {
        const closeNameStart = m.index + 2 + prefixLen;
        const closeNameEnd = m.index + 2 + rawName.length;
        return {
          fullStart,
          fullEnd: gt + 1,
          openNameStart,
          openNameEnd,
          closeNameStart,
          closeNameEnd,
          contentStart: openEnd,
          contentEnd: m.index,
        };
      }
    } else if (!isSelf) {
      depth++;
    }
  }
  return { fullStart, fullEnd: openEnd, openNameStart, openNameEnd };
}

export function expandToFullLineRange(
  document: vscode.TextDocument,
  startOffset: number,
  endOffset: number,
): vscode.Range {
  const startPos = document.positionAt(startOffset);
  const endPos = document.positionAt(endOffset);
  const startLineText = document.lineAt(startPos.line).text;
  const endLineText = document.lineAt(endPos.line).text;
  const onlyBefore = startLineText.slice(0, startPos.character).trim() === '';
  const onlyAfter = endLineText.slice(endPos.character).trim() === '';
  if (onlyBefore && onlyAfter && endPos.line + 1 < document.lineCount) {
    return new vscode.Range(
      new vscode.Position(startPos.line, 0),
      new vscode.Position(endPos.line + 1, 0),
    );
  }
  return new vscode.Range(startPos, endPos);
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0) as number[]);

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }

  return dp[m][n];
}
