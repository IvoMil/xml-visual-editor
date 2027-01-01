import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { EngineClient } from '../../engine/engine-client';
import {
  collectFilesRecursively,
  resolveBatchInputFiles,
} from '../../services/batch-file-discovery';
import {
  resolveBatchIndentString,
  runBatchXmlFormat,
} from '../../services/batch-format-service';
import { resolveUniqueSchemasFromFiles } from '../../schema-viewer/batch-html-docs-command';
import { renderBatchHtmlDocsIndex } from '../../schema-viewer/xsd-html-index-builder';
import { SchemaService } from '../../services/schema-service';
import { applyDeterministicWellFormednessFixes } from '../../providers/xml-fix-all-service';
import { XmlFixProvider } from '../../providers/xml-fix-provider';
import { buildGridDiagnosticsPayload } from '../../grid-view/grid-smart-fix-bridge';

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
    uri: vscode.Uri.file('/workspace/sample.xml'),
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

describe('Batch Formatting, Batch XSD HTML Docs & Smart Well-Formedness Fixes', () => {
  describe('Batch file discovery (collectFilesRecursively & resolveBatchInputFiles)', () => {
    it('recursively collects matching extensions, ignores excluded dirs, and deduplicates multi-selection', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-batch-disc-'));
      try {
        const sub = path.join(tmp, 'nested');
        const ignored = path.join(tmp, 'node_modules');
        fs.mkdirSync(sub, { recursive: true });
        fs.mkdirSync(ignored, { recursive: true });

        const aXml = path.join(tmp, 'a.xml');
        const bXml = path.join(sub, 'b.xml');
        const cXsd = path.join(sub, 'c.xsd');
        const skippedXml = path.join(ignored, 'skip.xml');
        fs.writeFileSync(aXml, '<a/>', 'utf8');
        fs.writeFileSync(bXml, '<b/>', 'utf8');
        fs.writeFileSync(cXsd, '<xs:schema/>', 'utf8');
        fs.writeFileSync(skippedXml, '<skip/>', 'utf8');

        const recursiveXml = collectFilesRecursively(tmp, ['.xml']);
        assert.deepStrictEqual(recursiveXml.sort(), [aXml, bXml].sort());

        const resolved = await resolveBatchInputFiles(
          vscode.Uri.file(tmp),
          [vscode.Uri.file(tmp), vscode.Uri.file(aXml), vscode.Uri.file(cXsd)],
          ['.xml', '.xsd'],
          'Select folder',
        );
        assert.ok(resolved);
        assert.deepStrictEqual(
          resolved.files.map((u) => u.fsPath),
          [aXml, bXml, cXsd].sort((x, y) => x.localeCompare(y)),
        );
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });
  });

  describe('Batch XML formatting (runBatchXmlFormat & indentation)', () => {
    it('formats valid XML, skips malformed XML safely, and leaves unchanged files untouched', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-batch-fmt-'));
      const origShowInfo = vscode.window.showInformationMessage;
      const origShowWarn = vscode.window.showWarningMessage;
      (vscode.window as unknown as { showInformationMessage: unknown }).showInformationMessage =
        () => Promise.resolve(undefined);
      (vscode.window as unknown as { showWarningMessage: unknown }).showWarningMessage = () =>
        Promise.resolve(undefined);

      try {
        const dirtyFile = path.join(tmp, 'dirty.xml');
        const cleanFile = path.join(tmp, 'clean.xml');
        const brokenFile = path.join(tmp, 'broken.xml');
        fs.writeFileSync(dirtyFile, '<root><child/></root>', 'utf8');
        fs.writeFileSync(cleanFile, '<root>\n  <child/>\n</root>\n', 'utf8');
        fs.writeFileSync(brokenFile, '<root><unclosed></root>', 'utf8');

        let lastContent = '';
        const fakeEngine = {
          isReady: () => true,
          sendRequest: (method: string, params: Record<string, unknown>) => {
            const paramContent = typeof params.content === 'string' ? params.content : '';
            if (method === 'validation.validateWellFormedness') {
              if (paramContent.includes('<unclosed>')) {
                return Promise.resolve({
                  diagnostics: [
                    { line: 1, column: 7, message: 'Mismatched tag', severity: 'error' },
                  ],
                });
              }
              return Promise.resolve({ diagnostics: [] });
            }
            if (method === 'document.update') {
              lastContent = paramContent;
              return Promise.resolve({ ok: true });
            }
            if (method === 'document.prettyPrint') {
              return Promise.resolve({
                content:
                  lastContent === '<root><child/></root>'
                    ? '<root>\n  <child/>\n</root>\n'
                    : lastContent,
              });
            }
            return Promise.resolve(null);
          },
        } as unknown as EngineClient;

        const summary = await runBatchXmlFormat(
          fakeEngine,
          vscode.Uri.file(tmp),
          undefined,
          'prettyPrint',
        );
        assert.ok(summary);
        assert.strictEqual(summary.formattedCount, 1);
        assert.strictEqual(summary.unchangedCount, 1);
        assert.strictEqual(summary.skippedCount, 1);
        assert.strictEqual(summary.errorCount, 0);
        assert.strictEqual(fs.readFileSync(dirtyFile, 'utf8'), '<root>\n  <child/>\n</root>\n');
        assert.strictEqual(fs.readFileSync(brokenFile, 'utf8'), '<root><unclosed></root>');

        const stripSummary = await runBatchXmlFormat(
          fakeEngine,
          vscode.Uri.file(dirtyFile),
          undefined,
          'stripWhitespace',
        );
        assert.ok(stripSummary);
        assert.strictEqual(stripSummary.unchangedCount, 1);
        assert.ok(resolveBatchIndentString().length >= 1);
      } finally {
        (vscode.window as unknown as { showInformationMessage: unknown }).showInformationMessage =
          origShowInfo;
        (vscode.window as unknown as { showWarningMessage: unknown }).showWarningMessage =
          origShowWarn;
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });
  });

  describe('Batch XSD HTML Docs deduplication & searchable index.html builder', () => {
    it('deduplicates schemas resolved from mixed .xsd and .xml selections', async () => {
      const origOpenDoc = vscode.workspace.openTextDocument;
      (vscode.workspace as unknown as { openTextDocument: unknown }).openTextDocument = (
        uri: vscode.Uri,
      ) => Promise.resolve({ uri });

      try {
        const fakeSchemaService = {
          resolveSchemaFilePathForDocument: (doc: { uri: vscode.Uri }) =>
            Promise.resolve(
              doc.uri.fsPath.includes('noSchema') ? undefined : '/schemas/grids.xsd',
            ),
        } as unknown as SchemaService;

        const res = await resolveUniqueSchemasFromFiles(
          [
            vscode.Uri.file('/schemas/grids.xsd'),
            vscode.Uri.file('/xml/Grids1.xml'),
            vscode.Uri.file('/xml/Grids2.xml'),
            vscode.Uri.file('/xml/noSchema.xml'),
            vscode.Uri.file('/schemas/alpha.xsd'),
          ],
          fakeSchemaService,
        );
        assert.strictEqual(res.skippedXml, 1);
        assert.strictEqual(res.skippedDetails.length, 1);
        assert.strictEqual(res.skippedDetails[0].fileName, 'noSchema.xml');
        assert.strictEqual(res.schemas.length, 2);
        assert.strictEqual(res.schemas[0].schemaFileName, 'alpha.xsd');
        assert.strictEqual(res.schemas[1].schemaFileName, 'grids.xsd');
        assert.strictEqual(res.schemas[1].sourceXmlCount, 2);
      } finally {
        (vscode.workspace as unknown as { openTextDocument: unknown }).openTextDocument =
          origOpenDoc;
      }
    });

    it('renders themed offline index.html portal with escaped attributes and live search script', () => {
      const html = renderBatchHtmlDocsIndex(
        [
          {
            schemaFileName: 'grids.xsd',
            outputFileName: 'grids-docs-diagrams-xve.html',
            title: 'Grids <v1>',
            targetNamespace: 'http://example.org/grids',
            elementCount: 14,
            typeCount: 6,
            sourceXmlCount: 3,
          },
          {
            schemaFileName: 'alpha.xsd',
            outputFileName: 'alpha-docs-diagrams-xve.html',
            title: 'Alpha Schema',
            targetNamespace: '',
            elementCount: 4,
            typeCount: 2,
            sourceXmlCount: 0,
          },
        ],
        'delftFewsClassic',
      );
      assert.ok(html.includes('id="schemaFilter"'));
      assert.ok(html.includes('Grids &lt;v1&gt;'));
      assert.ok(html.includes('3 XML files'));
      assert.ok(html.indexOf('alpha.xsd') < html.indexOf('grids.xsd'), 'Cards should be sorted');
      assert.ok(!html.includes('https://'), 'Offline portal must not reference external CDNs');
    });
  });

  describe('Strict Well-Formedness quick fixes & Fix All Safe Issues', () => {
    it('deterministically fixes bare ampersands and invalid comment hyphens while preserving CDATA', () => {
      const input =
        '<root><!-- a -- b ---><text>A & B &amp; <![CDATA[raw & -- text]]></text></root>';
      const res = applyDeterministicWellFormednessFixes(input);
      assert.ok(res.fixCount >= 2);
      assert.ok(res.text.includes('<!-- a - - b - -->'));
      assert.ok(res.text.includes('A &amp; B &amp; <![CDATA[raw & -- text]]>'));
    });

    it('offers duplicate-attribute, comment-hyphen, sequence-reorder, and SourceFixAll code actions', () => {
      const provider = new XmlFixProvider();
      const xml = '<item id="1" id="2">\n  <!-- bad -- note -->\n  <gamma/>\n  <alpha/>\n</item>';
      const doc = makeDocument(xml);

      const makeDiag = (line: number, message: string): vscode.Diagnostic => {
        const d = new vscode.Diagnostic(new vscode.Range(line, 0, line, 10), message);
        d.source = 'XML Visual Editor';
        return d;
      };

      const quickFixes = provider.provideCodeActions(
        doc,
        new vscode.Range(0, 0, 3, 5),
        {
          diagnostics: [
            makeDiag(0, "Duplicate attribute 'id' on element 'item'"),
            makeDiag(1, "Comment must not contain '--'"),
            makeDiag(3, "Element 'alpha' is out of sequence order in 'item'"),
          ],
        } as unknown as vscode.CodeActionContext,
        {} as vscode.CancellationToken,
      );
      assert.ok(quickFixes.some((a) => a.title.includes("Remove duplicate attribute 'id'")));
      assert.ok(quickFixes.some((a) => a.title.includes("Fix invalid '--' inside XML comment")));
      assert.ok(
        quickFixes.some(
          (a) =>
            a.title.includes("Reorder children of '<item>'") &&
            a.command?.command === 'xmlVisualEditor.reorderSequenceChildren',
        ),
      );

      const fixAllActions = provider.provideCodeActions(
        doc,
        new vscode.Range(0, 0, 0, 1),
        {
          diagnostics: [],
          only: vscode.CodeActionKind.SourceFixAll,
        } as unknown as vscode.CodeActionContext,
        {} as vscode.CancellationToken,
      );
      assert.strictEqual(fixAllActions.length, 1);
      assert.strictEqual(fixAllActions[0].command?.command, 'xmlVisualEditor.fixAllSafeIssues');

      const gridDiags = buildGridDiagnosticsPayload(doc, [
        makeDiag(3, "Element 'alpha' is out of sequence order in 'item'"),
      ]);
      assert.strictEqual(gridDiags.length, 1);
      assert.strictEqual(gridDiags[0].hasFix, true);
      assert.strictEqual(gridDiags[0].severity, 'error');
    });

    it('registers batch and fix-all commands in package.json commands and menus', () => {
      const pkgPath = path.resolve(__dirname, '../../../package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        contributes: {
          commands: Array<{ command: string }>;
          menus: {
            'explorer/context': Array<{ command?: string; submenu?: string }>;
            'xmlVisualEditor.explorerBatchSubmenu': Array<{ command?: string }>;
            'xmlVisualEditor.toolsBatchSubmenu': Array<{ command?: string }>;
          };
        };
      };
      const cmdIds = new Set(pkg.contributes.commands.map((c) => c.command));
      for (const expected of [
        'xmlVisualEditor.batchFormatXml',
        'xmlVisualEditor.batchExportXsdHtmlDocs',
        'xmlVisualEditor.reorderSequenceChildren',
        'xmlVisualEditor.fixAllSafeIssues',
      ]) {
        assert.ok(cmdIds.has(expected), `Missing command in package.json: ${expected}`);
      }
      assert.ok(
        pkg.contributes.menus['explorer/context'].some(
          (m) => m.submenu === 'xmlVisualEditor.explorerMenu',
        ),
        'explorer/context must expose xmlVisualEditor.explorerMenu submenu',
      );
      const explorerBatchCmds = new Set(
        pkg.contributes.menus['xmlVisualEditor.explorerBatchSubmenu'].map((m) => m.command),
      );
      const toolsBatchCmds = new Set(
        pkg.contributes.menus['xmlVisualEditor.toolsBatchSubmenu'].map((m) => m.command),
      );
      assert.ok(explorerBatchCmds.has('xmlVisualEditor.batchFormatXml'));
      assert.ok(explorerBatchCmds.has('xmlVisualEditor.batchExportXsdHtmlDocs'));
      assert.ok(toolsBatchCmds.has('xmlVisualEditor.batchFormatXml'));
      assert.ok(toolsBatchCmds.has('xmlVisualEditor.batchExportXsdHtmlDocs'));
    });
  });
});
