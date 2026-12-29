import { strict as assert } from 'assert';
import * as vscode from 'vscode';
import { XmlFixProvider } from '../../providers/xml-fix-provider';

interface TextEditRecord {
  type: 'insert' | 'replace' | 'delete';
  position?: vscode.Position;
  range?: vscode.Range;
  text?: string;
}

function makeDocument(content: string): vscode.TextDocument {
  const lines = content.split('\n');
  const lineStarts: number[] = [];
  let acc = 0;
  for (const line of lines) {
    lineStarts.push(acc);
    acc += line.length + 1;
  }
  const offsetAt = (pos: vscode.Position): number => lineStarts[pos.line] + pos.character;
  const positionAt = (offset: number): vscode.Position => {
    for (let i = lineStarts.length - 1; i >= 0; i--) {
      if (offset >= lineStarts[i]) {
        return new vscode.Position(i, offset - lineStarts[i]);
      }
    }
    return new vscode.Position(0, 0);
  };
  return {
    uri: vscode.Uri.file('/workspace/test.xml'),
    languageId: 'xml',
    lineCount: lines.length,
    getText: () => content,
    offsetAt,
    positionAt,
    lineAt: (line: number) => ({
      text: lines[line] ?? '',
      range: new vscode.Range(line, 0, line, (lines[line] ?? '').length),
    }),
  } as unknown as vscode.TextDocument;
}

function applyWorkspaceEdit(content: string, edit: vscode.WorkspaceEdit): string {
  const doc = makeDocument(content);
  const records = (edit as unknown as { _edits?: TextEditRecord[] })._edits ?? [];
  const ops = records
    .map((r) => ({
      start: doc.offsetAt(r.type === 'insert' ? r.position! : r.range!.start),
      end: doc.offsetAt(r.type === 'insert' ? r.position! : r.range!.end),
      text: r.type === 'delete' ? '' : (r.text ?? ''),
    }))
    .sort((a, b) => b.start - a.start);
  let out = content;
  for (const op of ops) {
    out = out.slice(0, op.start) + op.text + out.slice(op.end);
  }
  return out;
}

describe('XmlFixProvider (Smart Fix Quick Actions)', () => {
  let origGetConfig: typeof vscode.workspace.getConfiguration;

  beforeEach(() => {
    origGetConfig = vscode.workspace.getConfiguration;
    (vscode.workspace as unknown as { getConfiguration: unknown }).getConfiguration = () => ({
      get: (_key: string, def: unknown) => def,
    });
  });

  afterEach(() => {
    (vscode.workspace as unknown as { getConfiguration: unknown }).getConfiguration = origGetConfig;
  });

  function makeDiag(line: number, message: string): vscode.Diagnostic {
    const diag = new vscode.Diagnostic(new vscode.Range(line, 0, line, 10), message);
    diag.source = 'XML Visual Editor';
    return diag;
  }

  it('inserts missing required child element with indentation (and expands self-closing parents)', () => {
    const provider = new XmlFixProvider();
    const xml = '<grids>\n  <regular locationId="A"/>\n</grids>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(1, 0, 1, 5),
      { diagnostics: [makeDiag(1, "Element 'rows' is required in 'regular' (minOccurs=1, found=0)")] } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.strictEqual(actions.length, 1);
    assert.ok(actions[0].title.includes('<rows>'));
    const updated = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.ok(updated.includes('<regular locationId="A">\n    <rows></rows>\n  </regular>'));
  });

  it('offers one quick fix per branch for missing required choice diagnostics', () => {
    const provider = new XmlFixProvider();
    const xml = '<grid>\n  <rows>10</rows>\n</grid>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(0, 0, 0, 5),
      { diagnostics: [makeDiag(0, "Missing required choice in 'grid': expected one of [center, corners]")] } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.strictEqual(actions.length, 2);
    assert.ok(actions[0].title.includes('<center>'));
    assert.ok(actions[1].title.includes('<corners>'));
    const updated = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.ok(updated.includes('<grid>\n  <center></center>\n  <rows>10</rows>'));
  });

  it('adds missing required attribute inside opening or self-closing tags', () => {
    const provider = new XmlFixProvider();
    const xml = '<grids>\n  <regular/>\n</grids>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(1, 0, 1, 5),
      { diagnostics: [makeDiag(1, "Missing required attribute 'locationId' on element 'regular'")] } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.strictEqual(actions.length, 1);
    const updated = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.strictEqual(updated, '<grids>\n  <regular locationId=""/>\n</grids>');
  });

  it('renames misspelled unknown attribute using schema Allowed list and offers removal', () => {
    const provider = new XmlFixProvider();
    const xml = '<grids>\n  <regular locatonId="A"/>\n</grids>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(1, 0, 1, 5),
      {
        diagnostics: [
          makeDiag(1, "Unknown attribute 'locatonId' on element 'regular'. Allowed: [locationId, name]"),
        ],
      } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.ok(actions.some((a) => a.title.includes("Rename attribute 'locatonId' to 'locationId'")));
    assert.ok(actions.some((a) => a.title.includes("Remove unknown attribute 'locatonId'")));
    const renamed = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.strictEqual(renamed, '<grids>\n  <regular locationId="A"/>\n</grids>');
    const removed = applyWorkspaceEdit(xml, actions[actions.length - 1].edit!);
    assert.strictEqual(removed, '<grids>\n  <regular/>\n</grids>');
  });

  it('renames both opening and closing tags for disallowed child elements and offers removal', () => {
    const provider = new XmlFixProvider();
    const xml = '<regular>\n  <rowz>10</rowz>\n</regular>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(1, 0, 1, 5),
      {
        diagnostics: [
          makeDiag(1, "Element 'rowz' is not allowed as child of 'regular'. Allowed: [rows, columns]"),
        ],
      } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.ok(actions[0].title.includes("Rename '<rowz>' to '<rows>'"));
    const renamed = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.strictEqual(renamed, '<regular>\n  <rows>10</rows>\n</regular>');
    const removed = applyWorkspaceEdit(xml, actions[actions.length - 1].edit!);
    assert.strictEqual(removed, '<regular>\n</regular>');
  });

  it('offers closest allowed enum values for invalid element text content', () => {
    const provider = new XmlFixProvider();
    const xml = '<regular>\n  <geoDatum>WGS 198</geoDatum>\n</regular>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(1, 0, 1, 5),
      {
        diagnostics: [
          makeDiag(1, "Value 'WGS 198' is not allowed for element 'geoDatum'. Allowed values: [LOCAL, WGS 1984, EPSG:3577]"),
        ],
      } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.strictEqual(actions.length, 3);
    assert.ok(actions[0].title.includes("Replace 'WGS 198' with 'WGS 1984'"));
    const updated = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.strictEqual(updated, '<regular>\n  <geoDatum>WGS 1984</geoDatum>\n</regular>');
  });

  it('removes extra occurrence for Too many elements diagnostic', () => {
    const provider = new XmlFixProvider();
    const xml = '<regular>\n  <rows>10</rows>\n  <rows>20</rows>\n</regular>';
    const doc = makeDocument(xml);
    const actions = provider.provideCodeActions(
      doc,
      new vscode.Range(0, 0, 0, 5),
      { diagnostics: [makeDiag(0, "Too many 'rows' elements in 'regular' (maxOccurs=1, found=2)")] } as unknown as vscode.CodeActionContext,
      {} as vscode.CancellationToken,
    );
    assert.strictEqual(actions.length, 1);
    const updated = applyWorkspaceEdit(xml, actions[0].edit!);
    assert.strictEqual(updated, '<regular>\n  <rows>10</rows>\n</regular>');
  });
});
