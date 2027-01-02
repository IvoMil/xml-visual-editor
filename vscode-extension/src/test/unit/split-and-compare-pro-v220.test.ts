import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  findXmlExactTokenSpan,
  resolveGridCellTargetNodeId,
} from '../../utils/xml-node-locator';
import { computeInlineCharDiff } from '../../compare/compare-char-diff';
import {
  buildCompareCsvReport,
  buildCompareHtmlReport,
} from '../../compare/compare-report-exporter';
import {
  buildFolderCompareCsvReport,
  buildFolderCompareHtmlReport,
  matchesFileFilter,
  scanFolderComparison,
} from '../../compare/folder-compare-scanner';
import { DEFAULT_FOLDER_COMPARE_OPTIONS } from '../../shared-protocol/folder-compare-protocol';
import type { CompareDiffItem } from '../../shared-protocol/compare-protocol';

describe('Split View Sync Precision, Compare Pro & Folder Semantic Compare', () => {
  it('resolves exact attribute="value" and compact leaf <tag>val</tag> spans for Split View', () => {
    const xml =
      '<stations><station id="station_01" region="North"><rows>25</rows><empty/></station></stations>';

    const attrTarget = resolveGridCellTargetNodeId('/stations[1]/station[1]', '/stations[1]#col/@region');
    assert.strictEqual(attrTarget, '/stations[1]/station[1]/@region');
    const attrSpan = findXmlExactTokenSpan(xml, attrTarget);
    assert.ok(attrSpan);
    assert.strictEqual(xml.slice(attrSpan.startOffset, attrSpan.endOffset), 'region="North"');

    const elemTarget = resolveGridCellTargetNodeId('/stations[1]/station[1]', '/stations[1]#col/rows');
    const elemSpan = findXmlExactTokenSpan(xml, elemTarget);
    assert.ok(elemSpan);
    assert.strictEqual(xml.slice(elemSpan.startOffset, elemSpan.endOffset), '<rows>25</rows>');

    const selfSpan = findXmlExactTokenSpan(xml, '/stations[1]/station[1]/empty[1]');
    assert.ok(selfSpan);
    assert.strictEqual(xml.slice(selfSpan.startOffset, selfSpan.endOffset), '<empty/>');
  });

  it('computes minimal character-level inline diffs for modified Grid Compare cells', () => {
    const diff = computeInlineCharDiff('WGS 1984 UTM', 'WGS 1984 Mercator');
    assert.strictEqual(diff.leftSegs.map((s) => s.text).join(''), 'WGS 1984 UTM');
    assert.strictEqual(diff.rightSegs.map((s) => s.text).join(''), 'WGS 1984 Mercator');
    assert.strictEqual(diff.leftSegs[0].changed, false);
    assert.strictEqual(diff.leftSegs[0].text, 'WGS 1984 ');
    assert.ok(diff.leftSegs.some((s) => s.changed && s.text.includes('UT')));
    assert.ok(diff.rightSegs.some((s) => s.changed && s.text.includes('ercator')));
  });

  it('exports standalone offline HTML and RFC 4180 CSV diff reports with inline char marks', () => {
    const sampleDiffs: CompareDiffItem[] = [
      {
        diffIndex: 0,
        kind: 'modified',
        nodeKind: 'element',
        path: '/grids/regular[1]/rows',
        leftNodeId: '/grids[1]/regular[1]/rows[1]',
        rightNodeId: '/grids[1]/regular[1]/rows[1]',
        leftParentId: '/grids[1]/regular[1]',
        rightParentId: '/grids[1]/regular[1]',
        attrName: '',
        leftInsertPos: 0,
        rightInsertPos: 0,
        leftValue: '100',
        rightValue: '125',
        leftXml: '<rows>100</rows>',
        rightXml: '<rows>125</rows>',
        leftLine: 4,
        rightLine: 4,
        gridRowIndex: 3,
      },
    ];
    const meta = {
      leftLabel: 'Grids.xml',
      rightLabel: 'Grids2.xml',
      leftPath: 'C:\\a\\Grids.xml',
      rightPath: 'C:\\b\\Grids2.xml',
      generatedAtIso: '2026-12-31T12:00:00Z',
    };

    const csv = buildCompareCsvReport(meta, sampleDiffs);
    const csvLines = csv.replace(/^\uFEFF/, '').split('\r\n');
    assert.strictEqual(csvLines[0], '# Left:,C:\\a\\Grids.xml');
    assert.strictEqual(csvLines[1], '# Right:,C:\\b\\Grids2.xml');
    assert.strictEqual(csvLines[2], '# Generated:,2026-12-31T12:00:00Z');
    assert.ok(csvLines[3].startsWith('Diff#,Kind,NodeKind,XPath'));
    assert.ok(csv.includes('/grids/regular[1]/rows'));

    const html = buildCompareHtmlReport(meta, sampleDiffs, 'dark');
    assert.ok(html.includes('<!DOCTYPE html>'));
    assert.ok(html.includes('class="mk-del"'));
    assert.ok(html.includes('class="mk-ins"'));
    assert.ok(!html.includes('https://'), 'Offline HTML report must not reference external CDNs');
  });

  it('scans two folders with Total Commander semantics and XML semantic classification', async () => {
    assert.strictEqual(matchesFileFilter('Grids.xml', '*.xml;*.xsd'), true);
    assert.strictEqual(matchesFileFilter('notes.txt', '*.xml;*.xsd'), false);
    assert.strictEqual(matchesFileFilter('notes.txt', '*.*'), true);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-fc-'));
    const leftDir = path.join(tmp, 'left');
    const rightDir = path.join(tmp, 'right');
    fs.mkdirSync(path.join(leftDir, 'sub'), { recursive: true });
    fs.mkdirSync(path.join(rightDir, 'sub'), { recursive: true });

    try {
      fs.writeFileSync(path.join(leftDir, 'same.xml'), '<a/>', 'utf8');
      fs.writeFileSync(path.join(rightDir, 'same.xml'), '<a/>', 'utf8');

      fs.writeFileSync(path.join(leftDir, 'fmt.xml'), '<a x="1" />', 'utf8');
      fs.writeFileSync(path.join(rightDir, 'fmt.xml'), '<a   x="1"/>', 'utf8');

      fs.writeFileSync(path.join(leftDir, 'sub', 'diff.xml'), '<a>1</a>', 'utf8');
      fs.writeFileSync(path.join(rightDir, 'sub', 'diff.xml'), '<a>2</a>', 'utf8');

      fs.writeFileSync(path.join(leftDir, 'onlyL.xml'), '<l/>', 'utf8');
      fs.writeFileSync(path.join(rightDir, 'onlyR.xml'), '<r/>', 'utf8');

      const entries = await scanFolderComparison(
        leftDir,
        rightDir,
        DEFAULT_FOLDER_COMPARE_OPTIONS,
        (l, r) => Promise.resolve({ success: true, diffCount: l.includes('1') && r.includes('2') ? 1 : 0 }),
      );

      const byName = new Map(entries.map((e) => [e.fileName, e]));
      assert.strictEqual(byName.get('same.xml')?.status, 'identical');
      assert.strictEqual(byName.get('fmt.xml')?.status, 'format-only');
      assert.strictEqual(byName.get('diff.xml')?.status, 'different');
      assert.strictEqual(byName.get('diff.xml')?.diffCount, 1);
      assert.strictEqual(byName.get('onlyL.xml')?.status, 'unique-left');
      assert.strictEqual(byName.get('onlyR.xml')?.status, 'unique-right');

      const csv = buildFolderCompareCsvReport(leftDir, rightDir, entries);
      const fcLines = csv.replace(/^\uFEFF/, '').split('\r\n');
      assert.ok(fcLines[0].startsWith('# Left:,'));
      assert.ok(fcLines[1].startsWith('# Right:,'));
      assert.ok(fcLines[2].startsWith('# Generated:,'));
      assert.ok(fcLines[3].startsWith('RelativePath,Status,DiffCount'));
      assert.ok(csv.includes('onlyL.xml'));
      const html = buildFolderCompareHtmlReport(leftDir, rightDir, entries, 'light');
      assert.ok(html.includes('Folder Semantic Compare Report'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
