import * as assert from 'assert';
import { GridModel } from '../../grid-view/model/grid-model';
import {
  parseTsvMatrix,
  serializeSelectionAsTsv,
  serializeSelectionAsXml,
} from '../../grid-view/model/grid-clipboard';
import { GridTreeNodeData } from '../../grid-view/grid-view-types';

function mkNode(
  partial: Partial<GridTreeNodeData> & { nodeId: string; name: string },
): GridTreeNodeData {
  const children = partial.children ?? [];
  return {
    type: 'element',
    value: '',
    line: 1,
    column: 1,
    attributes: [],
    children,
    childCount: children.length,
    isTableCandidate: false,
    isHybridTableCandidate: false,
    siblingIndex: 1,
    siblingCount: 1,
    ...partial,
  };
}

const SAMPLE_TREE: GridTreeNodeData = mkNode({
  nodeId: '/root[1]',
  name: 'root',
  children: [
    mkNode({
      nodeId: '/root[1]/items[1]',
      name: 'items',
      isTableCandidate: true,
      isHybridTableCandidate: true,
      children: [
        mkNode({
          nodeId: '/root[1]/items[1]/item[1]',
          name: 'item',
          siblingIndex: 1,
          siblingCount: 2,
          attributes: [{ name: 'code', value: 'A1' }],
          children: [
            mkNode({
              nodeId: '/root[1]/items[1]/item[1]/label[1]',
              name: 'label',
              value: 'Alpha',
            }),
          ],
        }),
        mkNode({
          nodeId: '/root[1]/items[1]/item[2]',
          name: 'item',
          siblingIndex: 2,
          siblingCount: 2,
          attributes: [{ name: 'code', value: 'B2' }],
          children: [
            mkNode({
              nodeId: '/root[1]/items[1]/item[2]/label[1]',
              name: 'label',
              value: 'Beta',
            }),
          ],
        }),
      ],
    }),
  ],
});

describe('GridClipboard — XMLSpy Ctrl+C (XML) vs Ctrl+Shift+C (TSV Values)', () => {
  it('serializes selected rows as full XML on Ctrl+C and TSV values on Ctrl+Shift+C', () => {
    const model = new GridModel();
    model.setTreeData(SAMPLE_TREE);

    const xml = serializeSelectionAsXml(model, {
      cellRange: null,
      rowNodeIds: ['/root[1]/items[1]/item[1]', '/root[1]/items[1]/item[2]'],
      columnIds: [],
    });
    assert.ok(xml.includes('<item code="A1">'));
    assert.ok(xml.includes('<label>Alpha</label>'));
    assert.ok(xml.includes('<item code="B2">'));

    const tsv = serializeSelectionAsTsv(model, {
      cellRange: null,
      rowNodeIds: ['/root[1]/items[1]/item[1]', '/root[1]/items[1]/item[2]'],
      columnIds: [],
    });
    assert.strictEqual(tsv, 'A1\tAlpha\nB2\tBeta');
  });

  it('serializes a 2D cell block as XML elements (Ctrl+C) and Excel TSV matrix (Ctrl+Shift+C)', () => {
    const model = new GridModel();
    model.setTreeData(SAMPLE_TREE);

    const cellRange = {
      tableParentId: '/root[1]/items[1]',
      rowNodeIds: ['/root[1]/items[1]/item[1]', '/root[1]/items[1]/item[2]'],
      columnIds: ['/root[1]/items[1]#col/@code', '/root[1]/items[1]#col/label'],
      anchor: {
        tableParentId: '/root[1]/items[1]',
        rowNodeId: '/root[1]/items[1]/item[1]',
        columnId: '/root[1]/items[1]#col/@code',
      },
      active: {
        tableParentId: '/root[1]/items[1]',
        rowNodeId: '/root[1]/items[1]/item[2]',
        columnId: '/root[1]/items[1]#col/label',
      },
    };

    const xml = serializeSelectionAsXml(model, { cellRange, rowNodeIds: [], columnIds: [] });
    assert.strictEqual(xml, 'code="A1"\n<label>Alpha</label>\ncode="B2"\n<label>Beta</label>');

    const tsv = serializeSelectionAsTsv(model, { cellRange, rowNodeIds: [], columnIds: [] });
    assert.strictEqual(tsv, 'A1\tAlpha\nB2\tBeta');
    assert.deepStrictEqual(parseTsvMatrix(tsv), [
      ['A1', 'Alpha'],
      ['B2', 'Beta'],
    ]);
  });
});
