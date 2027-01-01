import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildSlimdomWithProvenance } from '../../xpath/xml-slimdom-builder';
import { evaluateXPath31, looksLikeXPath31 } from '../../xpath/xpath3-evaluator';
import {
  buildXPathJson,
  collectXmlFilesForQuery,
  runMultiFileXPathQuery,
} from '../../xpath/xpath-folder-runner';
import {
  parseSavedQueriesJson,
  removeSavedQuery,
  serializeSavedQueriesJson,
  upsertSavedQuery,
} from '../../xpath/xpath-query-library';

const SAMPLE_FEWS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews" version="1.0">
  <regular locationId="AWRA">
    <description>AWRA Grid</description>
    <rows>61</rows>
    <columns>62</columns>
    <geoDatum>WGS 1984</geoDatum>
  </regular>
  <regular locationId="low_grid">
    <description>Lowercase ID</description>
    <rows>10</rows>
    <columns>20</columns>
    <geoDatum>EPSG:3577</geoDatum>
  </regular>
  <regular locationId="STEPS_BriM">
    <description>Radar</description>
    <rows>256</rows>
    <columns>256</columns>
    <geoDatum>WGS 1984</geoDatum>
  </regular>
</grids>
`;

describe('XPath 2.0/3.1 Evaluator, Folder Runner & Saved Query Library', () => {
  describe('buildSlimdomWithProvenance', () => {
    it('tracks 1-based lines, canonical nodeIds matching C++ convention, and namespaces', () => {
      const res = buildSlimdomWithProvenance(SAMPLE_FEWS_XML);
      assert.strictEqual(res.ok, true);
      if (!res.ok) return;
      assert.strictEqual(res.value.defaultNamespace, 'http://www.wldelft.nl/fews');
      const evalRes = evaluateXPath31(SAMPLE_FEWS_XML, '//regular[2]/@locationId');
      assert.strictEqual(evalRes.success, true);
      assert.strictEqual(evalRes.matches.length, 1);
      assert.strictEqual(evalRes.matches[0].value, 'low_grid');
      assert.strictEqual(evalRes.matches[0].nodeId, '/grids[1]/regular[2]');
      assert.strictEqual(evalRes.matches[0].xpath, '/grids[1]/regular[2]/@locationId');
      assert.ok(evalRes.matches[0].line >= 8 && evalRes.matches[0].line <= 10);
    });

    it('returns clean parse error for malformed XML', () => {
      const res = buildSlimdomWithProvenance('<root><unclosed></root>');
      assert.strictEqual(res.ok, false);
      if (res.ok) return;
      assert.ok(res.error.line >= 1);
      assert.ok(res.error.error.length > 0);
    });
  });

  describe('evaluateXPath31 & looksLikeXPath31', () => {
    it('detects XPath 2.0/3.1 syntax accurately', () => {
      assert.strictEqual(looksLikeXPath31('//regular[@locationId]'), false);
      assert.strictEqual(looksLikeXPath31('count(//regular)'), false);
      assert.strictEqual(looksLikeXPath31("matches(@id, '^A')"), true);
      assert.strictEqual(looksLikeXPath31('distinct-values(//geoDatum)'), true);
      assert.strictEqual(looksLikeXPath31('for $r in //regular return $r/rows'), true);
      assert.strictEqual(looksLikeXPath31('if (count(//regular) > 1) then "many" else "one"'), true);
    });

    it('evaluates matches(), lower-case(), string-join(), avg(), and conditional expressions', () => {
      const rx = evaluateXPath31(SAMPLE_FEWS_XML, "//regular[matches(@locationId, '^[A-Z]+')]/@locationId");
      assert.strictEqual(rx.success, true);
      assert.strictEqual(rx.engineUsed, '3.1');
      assert.deepStrictEqual(rx.matches.map((m) => m.value), ['AWRA', 'STEPS_BriM']);

      const lower = evaluateXPath31(SAMPLE_FEWS_XML, 'lower-case(//regular[1]/@locationId)');
      assert.strictEqual(lower.success, true);
      assert.strictEqual(lower.resultType, 'string');
      assert.strictEqual(lower.scalarValue, 'awra');

      const joined = evaluateXPath31(SAMPLE_FEWS_XML, "string-join(distinct-values(//geoDatum), ', ')");
      assert.strictEqual(joined.success, true);
      assert.strictEqual(joined.scalarValue, 'WGS 1984, EPSG:3577');

      const avg = evaluateXPath31(SAMPLE_FEWS_XML, 'avg(//rows)');
      assert.strictEqual(avg.success, true);
      assert.strictEqual(avg.resultType, 'number');
      assert.strictEqual(Number(avg.scalarValue), 109);

      const cond = evaluateXPath31(SAMPLE_FEWS_XML, 'if (count(//regular) >= 3) then "multi" else "small"');
      assert.strictEqual(cond.success, true);
      assert.strictEqual(cond.scalarValue, 'multi');
    });

    it('returns distinct-values() sequence as inspectable rows', () => {
      const res = evaluateXPath31(SAMPLE_FEWS_XML, 'distinct-values(//geoDatum)');
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.resultType, 'nodeset');
      assert.deepStrictEqual(res.scalarItems, ['WGS 1984', 'EPSG:3577']);
      assert.strictEqual(res.matches.length, 2);
    });

    it('returns explicit failure for invalid XPath syntax', () => {
      const res = evaluateXPath31(SAMPLE_FEWS_XML, '//regular[unclosed');
      assert.strictEqual(res.success, false);
      assert.ok(res.error.length > 0);
    });
  });

  describe('xpath-query-library', () => {
    it('parses, upserts, removes, and serializes saved queries safely', () => {
      const initial = upsertSavedQuery([], {
        name: 'Uppercase IDs',
        expression: "//regular[matches(@locationId, '^[A-Z]+')]",
        engine: '3.1',
        scope: 'folder',
        glob: '**/*.xml',
        description: 'Finds uppercase IDs',
        source: 'workspace',
      });
      assert.strictEqual(initial.length, 1);

      const json = serializeSavedQueriesJson(initial);
      const parsed = parseSavedQueriesJson(json, 'workspace');
      assert.strictEqual(parsed.error, undefined);
      assert.strictEqual(parsed.queries.length, 1);
      assert.strictEqual(parsed.queries[0].name, 'Uppercase IDs');
      assert.strictEqual(parsed.queries[0].glob, '**/*.xml');

      const updated = upsertSavedQuery(parsed.queries, {
        name: 'uppercase ids',
        expression: '//regular',
        engine: 'auto',
        scope: 'file',
        source: 'workspace',
      });
      assert.strictEqual(updated.length, 1);
      assert.strictEqual(updated[0].expression, '//regular');

      const afterDelete = removeSavedQuery(updated, updated[0].id);
      assert.strictEqual(afterDelete.length, 0);

      const bad = parseSavedQueriesJson('{not valid json', 'workspace');
      assert.ok(bad.error && bad.error.length > 0);
      assert.strictEqual(bad.queries.length, 0);
    });
  });

  describe('xpath-folder-runner', () => {
    it('discovers matching XML files, runs cross-file XPath, skips malformed XML, and supports cancellation', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-xpath-'));
      try {
        fs.writeFileSync(path.join(tmp, 'a.xml'), SAMPLE_FEWS_XML, 'utf-8');
        fs.writeFileSync(path.join(tmp, 'b.xml'), '<root><regular locationId="BETA"><rows>5</rows></regular></root>', 'utf-8');
        fs.writeFileSync(path.join(tmp, 'broken.xml'), '<root><bad></root>', 'utf-8');
        fs.writeFileSync(path.join(tmp, 'ignore.txt'), 'not xml', 'utf-8');

        const files = collectXmlFilesForQuery(tmp, '**/*.xml');
        assert.strictEqual(files.length, 3);

        const targets = files.map((filePath) => ({
          filePath,
          relativePath: path.relative(tmp, filePath).replace(/\\/g, '/'),
          content: fs.readFileSync(filePath, 'utf-8'),
        }));

        const res = await runMultiFileXPathQuery({
          targets,
          expression: "//regular[matches(@locationId, '^[A-Z]+')]/@locationId",
          engine: '3.1',
          scope: 'folder',
        });
        assert.strictEqual(res.success, true);
        assert.strictEqual(res.filesScanned, 3);
        assert.strictEqual(res.filesMatched, 2);
        assert.strictEqual(res.skippedFiles, 1);
        assert.strictEqual(res.totalMatches, 3);
        assert.ok(res.matches.some((m) => m.relativePath === 'a.xml' && m.value === 'AWRA'));
        assert.ok(res.matches.some((m) => m.relativePath === 'b.xml' && m.value === 'BETA'));

        const jsonOut = JSON.parse(buildXPathJson(res.matches)) as Array<{ file?: string; value: string }>;
        assert.strictEqual(jsonOut.length, 3);
        assert.strictEqual(jsonOut[0].file, 'a.xml');

        let count = 0;
        const cancelled = await runMultiFileXPathQuery({
          targets,
          expression: '//regular',
          engine: '3.1',
          scope: 'folder',
          isCancelled: () => ++count > 1,
        });
        assert.strictEqual(cancelled.filesScanned, 1);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });
  });
});
