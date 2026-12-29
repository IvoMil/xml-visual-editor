import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { GridNode } from '../../grid-view/model/grid-node';
import {
  clearTableFiltersForKey,
  collectDistinctColumnValues,
  countActiveColumnFilters,
  isColumnFilterActive,
  rowMatchesTableFilters,
  updateTableFilterMap,
} from '../../grid-view/model/grid-column-filter';
import { HybridColumn } from '../../grid-view/model/hybrid-columns';

function makeRow(nodeId: string, code: string, label: string, score: string): GridNode {
  return new GridNode({
    nodeId,
    name: 'item',
    type: 'element',
    value: '',
    attributes: [{ name: 'code', value: code }],
    children: [
      {
        nodeId: `${nodeId}/label[1]`,
        name: 'label',
        type: 'element',
        value: label,
        attributes: [],
        children: [],
        childCount: 0,
        isTableCandidate: false,
        isHybridTableCandidate: false,
        siblingIndex: 1,
        siblingCount: 1,
        line: 1,
        column: 1,
      },
      {
        nodeId: `${nodeId}/score[1]`,
        name: 'score',
        type: 'element',
        value: score,
        attributes: [],
        children: [],
        childCount: 0,
        isTableCandidate: false,
        isHybridTableCandidate: false,
        siblingIndex: 1,
        siblingCount: 1,
        line: 2,
        column: 1,
      },
    ],
    childCount: 2,
    isTableCandidate: true,
    isHybridTableCandidate: true,
    siblingIndex: 1,
    siblingCount: 3,
    line: 1,
    column: 1,
  });
}

describe('Grid View per-column filtering & XPath manifest invariants', () => {
  const parentId = '/root[1]/items[1]';
  const tableKey = `${parentId}|item`;
  const cols: HybridColumn[] = [
    { kind: 'attr', name: 'code' },
    { kind: 'elem-scalar', name: 'label' },
    { kind: 'elem-scalar', name: 'score' },
  ];
  const rows = [
    makeRow(`${parentId}/item[1]`, 'A1', 'Alpha', '20'),
    makeRow(`${parentId}/item[2]`, 'B2', 'Beta', '100'),
    makeRow(`${parentId}/item[3]`, 'A2', 'Alpha', '5'),
  ];

  it('collects distinct sorted column values with accurate occurrence counts', () => {
    const distinct = collectDistinctColumnValues(rows, cols[1], false);
    assert.deepStrictEqual(distinct, [
      { value: 'Alpha', count: 2 },
      { value: 'Beta', count: 1 },
    ]);
  });

  it('filters rows non-destructively by excluded checkboxes, text contains, and multi-column AND', () => {
    const labelColId = `${parentId}#col/label`;
    const codeColId = `${parentId}#col/@code`;

    let map = new Map();
    map = updateTableFilterMap(map, tableKey, labelColId, {
      text: '',
      excludedValues: new Set(['Beta']),
    });
    assert.strictEqual(countActiveColumnFilters(map), 1);
    assert.strictEqual(isColumnFilterActive(map.get(tableKey)?.get(labelColId)), true);

    const afterLabel = rows.filter((r) =>
      rowMatchesTableFilters(r, cols, false, parentId, map.get(tableKey)),
    );
    assert.deepStrictEqual(
      afterLabel.map((r) => r.nodeId),
      [`${parentId}/item[1]`, `${parentId}/item[3]`],
    );

    // Combine with a second column text filter
    map = updateTableFilterMap(map, tableKey, codeColId, {
      text: 'a2',
      excludedValues: new Set(),
    });
    assert.strictEqual(countActiveColumnFilters(map), 2);
    const afterBoth = rows.filter((r) =>
      rowMatchesTableFilters(r, cols, false, parentId, map.get(tableKey)),
    );
    assert.deepStrictEqual(
      afterBoth.map((r) => r.nodeId),
      [`${parentId}/item[3]`],
    );

    map = clearTableFiltersForKey(map, tableKey);
    assert.strictEqual(countActiveColumnFilters(map), 0);
  });

  it('declares xmlVisualEditor.xpath.enabled toggle and XVE XPath panel view in package.json', () => {
    const pkgPath = path.resolve(__dirname, '../../../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      contributes: {
        viewsContainers: { panel?: Array<{ id: string; title: string }> };
        views: Record<string, Array<{ id: string; when?: string }>>;
        configuration: Array<{ properties: Record<string, { default?: unknown }> }>;
      };
    };

    const panelContainer = pkg.contributes.viewsContainers.panel?.find(
      (p) => p.id === 'xmlvisualeditor-xpath',
    );
    assert.strictEqual(panelContainer?.title, 'XVE XPath');

    const xpathViews = pkg.contributes.views['xmlvisualeditor-xpath'] ?? [];
    assert.strictEqual(xpathViews.length, 1);
    assert.strictEqual(xpathViews[0].id, 'xmlvisualeditor.xpathPanel');
    assert.strictEqual(xpathViews[0].when, 'xmlvisualeditor.xpathEnabled');

    const allProps = Object.assign({}, ...pkg.contributes.configuration.map((c) => c.properties));
    assert.strictEqual(allProps['xmlVisualEditor.xpath.enabled']?.default, true);
  });
});
