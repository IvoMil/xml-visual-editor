import { strict as assert } from 'assert';
import {
  GridColumnWidthStore,
  computeDirtyGridKeys,
} from '../../grid-view/grid-ergonomics-controller';
import { extrapolateSeries } from '../../grid-view/model/grid-series-autofill';
import { buildGridTableMarkdown } from '../../services/table-markdown-export';
import { parseLookupTableText } from '../../shared-protocol/lookup-table-parser';
import {
  findLastReferencedColumn,
  formatPickedColor,
  isCellDirty,
  parseBase64Image,
  parseColorValue,
  validateRegexSyntax,
} from '../../grid-view/model/grid-cell-parsers';

describe('Grid Pro Ergonomics, Power Editing & Scoped Replace', () => {
  it('computes dirty cell keys against a saved XML snapshot', () => {
    const baseline =
      '<grids><regular locationId="A1"><rows>10</rows><columns>20</columns></regular></grids>';
    const edited =
      '<grids><regular locationId="A2"><rows>10</rows><columns>25</columns></regular></grids>';

    const dirty = new Set(computeDirtyGridKeys(baseline, edited));
    assert.ok(isCellDirty(dirty, '/grids/regular[1]', 'locationId', true));
    assert.ok(
      isCellDirty(dirty, '/grids/regular[1]', 'columns', false, '/grids/regular[1]/columns[1]'),
    );
    assert.ok(
      !isCellDirty(dirty, '/grids/regular[1]', 'rows', false, '/grids/regular[1]/rows[1]'),
    );
    assert.deepStrictEqual(computeDirtyGridKeys(baseline, baseline), []);
  });

  it('persists column widths per URI with LRU eviction capped at 50 entries', async () => {
    const backing = new Map<string, unknown>();
    const fakeMemento = {
      keys: (): readonly string[] => Array.from(backing.keys()),
      get: <T>(k: string, def?: T): T => (backing.has(k) ? (backing.get(k) as T) : (def as T)),
      update: (k: string, v: unknown): Promise<void> => {
        backing.set(k, v);
        return Promise.resolve();
      },
    };
    const store = new GridColumnWidthStore(fakeMemento);
    for (let i = 0; i < 55; i++) {
      await store.set(`file:///doc_${i}.xml`, { colA: 120 + i });
    }
    assert.deepStrictEqual(store.get('file:///doc_0.xml'), {});
    assert.deepStrictEqual(store.get('file:///doc_54.xml'), { colA: 174 });
    await store.set('file:///doc_54.xml', {});
    assert.deepStrictEqual(store.get('file:///doc_54.xml'), {});
  });

  it('extrapolates numeric, float, zero-padded ID, and ISO date series', () => {
    assert.deepStrictEqual(extrapolateSeries(['10', '20'], 3), ['30', '40', '50']);
    assert.deepStrictEqual(extrapolateSeries(['0.5', '1.0'], 2), ['1.5', '2.0']);
    assert.deepStrictEqual(
      extrapolateSeries(['station_01', 'station_02'], 3),
      ['station_03', 'station_04', 'station_05'],
    );
    assert.deepStrictEqual(
      extrapolateSeries(['2026-01-01', '2026-01-02'], 2),
      ['2026-01-03', '2026-01-04'],
    );
    assert.deepStrictEqual(extrapolateSeries(['A', 'B'], 3), ['A', 'B', 'A']);
  });

  it('parses colors, formats picked colors, and validates safe base64 images only', () => {
    const hex = parseColorValue('#1A8CFF');
    assert.ok(hex);
    assert.strictEqual(formatPickedColor(hex, '#00ff88'), '#00FF88');

    const rgba = parseColorValue('rgba(16, 32, 48, 0.75)');
    assert.ok(rgba);
    assert.strictEqual(formatPickedColor(rgba, '#010203'), 'rgba(1, 2, 3, 0.75)');
    assert.strictEqual(parseColorValue('not-a-color'), null);

    const pngUri =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const parsedImg = parseBase64Image(pngUri);
    assert.ok(parsedImg);
    assert.strictEqual(parsedImg.mimeLabel, 'PNG');

    const svgUri =
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxzY3JpcHQ+YWxlcnQoMSk8L3NjcmlwdD48L3N2Zz4=';
    assert.strictEqual(parseBase64Image(svgUri), null);
  });

  it('formats aligned GitHub-Flavored Markdown tables with pipe escaping and right-aligned numbers', () => {
    const md = buildGridTableMarkdown(
      ['= id', '<> name', '<> rows'],
      [
        ['S1', 'Alpha | North', '10'],
        ['S2', 'Beta\nLine2', '250'],
      ],
    );
    const lines = md.split('\n');
    assert.strictEqual(lines.length, 4);
    assert.ok(lines[0].includes('= id') && lines[0].includes('<> rows'));
    assert.ok(lines[1].includes('---:'), 'Numeric column must be right-aligned');
    assert.ok(lines[2].includes('Alpha \\| North'));
    assert.ok(lines[3].includes('Beta<br>Line2'));
  });

  it('parses TSV/CSV lookup tables, flags duplicates, and validates regex syntax', () => {
    const parsed = parseLookupTableText('OLD_1\tNEW_1\nOLD_2,NEW_2\nOLD_1;OVERRIDE_1\n');
    assert.strictEqual(parsed.mappings.length, 3);
    assert.deepStrictEqual(parsed.duplicateKeys, ['OLD_1']);
    assert.strictEqual(validateRegexSyntax('^station_(\\d+)$'), null);
    assert.ok(validateRegexSyntax('([unclosed') !== null);
    assert.strictEqual(
      findLastReferencedColumn('rows * columns', ['@id', 'rows', 'columns', 'notes']),
      'columns',
    );
    assert.strictEqual(
      findLastReferencedColumn("concat('FEWS_', @id)", ['@id', 'rows', 'columns']),
      '@id',
    );
  });
});
