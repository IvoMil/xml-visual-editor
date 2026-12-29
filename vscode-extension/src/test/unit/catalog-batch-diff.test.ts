import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  parseOasisCatalogXml,
  resolveSchemaOffline,
} from '../../services/xml-catalog-service';
import {
  BatchFileValidationRow,
  formatBatchValidationCsv,
} from '../../services/batch-validation-service';
import { CanonicalXmlContentProvider } from '../../services/semantic-diff-service';
import { DEFAULT_XML_COMPARE_SETTINGS } from '../../shared-protocol/compare-protocol';
import {
  alignTextLines,
  applyTextSelectionMerge,
  buildGridDiffBlocks,
} from '../../compare/compare-blocks';

describe('OASIS XML Catalogs, Offline Schema Mappings, Batch Validation CSV & Semantic Diff', () => {
  describe('OASIS XML Catalog parser & offline schema resolver', () => {
    it('parses uri, rewriteURI, system, rewriteSystem, xml:base, and nextCatalog entries', () => {
      const xml = `<?xml version="1.0"?>
<catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog" xml:base="./schemas/">
  <uri name="http://example.org/a.xsd" uri="local-a.xsd"/>
  <group xml:base="fews/">
    <rewriteURI uriStartString="http://fews.wldelft.nl/schemas/version1.0/" rewritePrefix="./"/>
    <system systemId="urn:sys:b" uri="sys-b.xsd"/>
  </group>
  <nextCatalog catalog="sub-catalog.xml"/>
</catalog>`;
      const parsed = parseOasisCatalogXml(xml, '/repo');
      assert.strictEqual(parsed.rules.length, 3);
      assert.strictEqual(parsed.rules[0].kind, 'uri');
      assert.strictEqual(parsed.rules[0].target, path.resolve('/repo', 'schemas', 'local-a.xsd'));
      assert.strictEqual(parsed.rules[1].kind, 'rewriteURI');
      assert.strictEqual(parsed.rules[1].target, path.resolve('/repo', 'schemas', 'fews'));
      assert.strictEqual(parsed.rules[2].kind, 'system');
      assert.strictEqual(parsed.rules[2].target, path.resolve('/repo', 'schemas', 'fews', 'sys-b.xsd'));
      assert.strictEqual(parsed.nextCatalogs.length, 1);
    });

    it('resolves offline schemaMappings (exact, prefix, glob, ${workspaceFolder}) and recursive OASIS catalogs', () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-catalog-'));
      try {
        const schemaDir = path.join(tmp, 'local-schemas');
        fs.mkdirSync(schemaDir, { recursive: true });
        const gridsXsd = path.join(schemaDir, 'grids.xsd');
        fs.writeFileSync(gridsXsd, '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>', 'utf8');

        const subCat = path.join(tmp, 'sub-catalog.xml');
        fs.writeFileSync(
          subCat,
          `<catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
            <rewriteURI uriStartString="http://fews.wldelft.nl/schemas/version1.0/" rewritePrefix="./local-schemas/"/>
          </catalog>`,
          'utf8',
        );
        const rootCat = path.join(tmp, 'catalog.xml');
        fs.writeFileSync(
          rootCat,
          `<catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
            <nextCatalog catalog="sub-catalog.xml"/>
          </catalog>`,
          'utf8',
        );

        // 1. OASIS recursive catalog rewriteURI resolution
        const fromCat = resolveSchemaOffline({
          schemaRef: 'http://fews.wldelft.nl/schemas/version1.0/grids.xsd',
          schemaMappings: {},
          catalogPaths: ['${workspaceFolder}/catalog.xml'],
          workspaceRoot: tmp,
        });
        assert.strictEqual(fromCat, gridsXsd);

        // 2. schemaMappings prefix -> directory join
        const fromPrefix = resolveSchemaOffline({
          schemaRef: 'http://fews.wldelft.nl/schemas/version1.0/grids.xsd',
          schemaMappings: {
            'http://fews.wldelft.nl/schemas/version1.0/': '${workspaceFolder}/local-schemas',
          },
          catalogPaths: [],
          workspaceRoot: tmp,
        });
        assert.strictEqual(fromPrefix, gridsXsd);

        // 3. schemaMappings glob matching filename when document has no xsi:schemaLocation
        const fromGlob = resolveSchemaOffline({
          documentFsPath: path.join(tmp, 'configs', 'Grids.xml'),
          schemaMappings: {
            '**/Grids*.xml': '${workspaceFolder}/local-schemas/grids.xsd',
          },
          catalogPaths: [],
          workspaceRoot: tmp,
        });
        assert.strictEqual(fromGlob, gridsXsd);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });
  });

  describe('Batch validation CSV formatting & Canonical diff content provider', () => {
    it('escapes commas and quotes cleanly in batch validation CSV reports', () => {
      const rows: BatchFileValidationRow[] = [
        {
          filePath: '/w/Grids.xml',
          relativePath: 'Grids.xml',
          schema: 'grids.xsd',
          status: 'valid',
          errors: 0,
          warnings: 0,
          firstMessage: '',
        },
        {
          filePath: '/w/sub/Broken.xml',
          relativePath: 'sub/Broken.xml',
          schema: 'grids.xsd',
          status: 'invalid',
          errors: 2,
          warnings: 0,
          firstMessage: 'Unexpected element "foo", expected "rows"',
        },
      ];
      const csv = formatBatchValidationCsv(rows);
      const lines = csv.split('\n');
      assert.strictEqual(lines[0], 'File,Status,Errors,Warnings,Schema,First Issue');
      assert.strictEqual(lines[1], 'Grids.xml,valid,0,0,grids.xsd,');
      assert.strictEqual(
        lines[2],
        'sub/Broken.xml,invalid,2,0,grids.xsd,"Unexpected element ""foo"", expected ""rows"""',
      );
    });

    it('registers and serves virtual canonical XML documents for native diff editor', () => {
      const provider = new CanonicalXmlContentProvider();
      const uri = provider.registerContent('Grids.HEAD.xml', '<grids/>\n');
      assert.strictEqual(uri.scheme, 'xve-canonical');
      assert.strictEqual(provider.provideTextDocumentContent(uri), '<grids/>\n');
      provider.dispose();
    });

    it('matches XMLSpy Compare Settings defaults and ensures all manifest command titles are non-empty', () => {
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.viewMode, 'grid');
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.detailedDiff, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.whitespaceMode, 'normalize');
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignoreCase, false);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.preserveNodeNameCase, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignoreNamespace, false);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignorePrefixes, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignoreChildOrder, false);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignoreAttributeOrder, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.resolveEntities, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignoreComments, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.ignorePI, true);
      assert.strictEqual(DEFAULT_XML_COMPARE_SETTINGS.showSettingsBeforeCompare, true);

      const pkgPath = path.resolve(__dirname, '../../../package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        contributes: { commands: Array<{ command: string; title?: unknown }> };
      };
      for (const cmd of pkg.contributes.commands) {
        assert.strictEqual(
          typeof cmd.title === 'string' && cmd.title.trim().length > 0,
          true,
          `Command ${cmd.command} must have a non-empty string title`,
        );
      }
    });

    it('groups connected text diffs into blocks and merges full blocks or manual multi-line selections', () => {
      const left = ['<grids>', '  <a/>', '  <b/>', '  <c/>', '  <same/>', '</grids>'].join('\n');
      const right = ['<grids>', '  <x/>', '  <same/>', '</grids>'].join('\n');
      const { rows, blocks } = alignTextLines(left, right);
      assert.strictEqual(blocks.length, 1, 'contiguous differing lines must form a single block');
      assert.strictEqual(blocks[0].startRow, 1);
      assert.strictEqual(blocks[0].endRow, 3);

      // Copy entire connected block Left -> Right
      const fullMerged = applyTextSelectionMerge(
        left,
        right,
        rows,
        blocks[0].startRow,
        blocks[0].endRow,
        'leftToRight',
      );
      assert.strictEqual(fullMerged, left);

      // Copy ONLY a manual 2-line sub-selection (rows 1..2: <a/> and <b/>) Left -> Right
      const partialMerged = applyTextSelectionMerge(left, right, rows, 1, 2, 'leftToRight');
      assert.strictEqual(
        partialMerged,
        ['<grids>', '  <a/>', '  <b/>', '  <same/>', '</grids>'].join('\n'),
      );
    });

    it('groups connected XML Grid diffs within the same parent element into a single block', () => {
      const blocks = buildGridDiffBlocks([
        {
          diffIndex: 0,
          kind: 'modified',
          nodeKind: 'attribute',
          path: '/grids/regular[1]/@locationId',
          leftNodeId: '/grids/regular[1]',
          rightNodeId: '/grids/regular[1]',
          leftParentId: '/grids',
          rightParentId: '/grids',
          attrName: 'locationId',
          leftInsertPos: -1,
          rightInsertPos: -1,
          leftValue: 'a',
          rightValue: 'b',
          leftXml: '',
          rightXml: '',
          leftLine: 5,
          rightLine: 5,
          gridRowIndex: 1,
        },
        {
          diffIndex: 1,
          kind: 'modified',
          nodeKind: 'element',
          path: '/grids/regular[1]/rows',
          leftNodeId: '/grids/regular[1]/rows',
          rightNodeId: '/grids/regular[1]/rows',
          leftParentId: '/grids/regular[1]',
          rightParentId: '/grids/regular[1]',
          attrName: '',
          leftInsertPos: -1,
          rightInsertPos: -1,
          leftValue: '0',
          rightValue: '12',
          leftXml: '<rows>0</rows>',
          rightXml: '<rows>12</rows>',
          leftLine: 6,
          rightLine: 6,
          gridRowIndex: 2,
        },
      ]);
      assert.strictEqual(blocks.length, 1);
      assert.deepStrictEqual(blocks[0].diffIndices, [0, 1]);
    });
  });
});
