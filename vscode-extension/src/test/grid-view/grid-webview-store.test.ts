import { strict as assert } from 'assert';
import { GridWebviewStore } from '../../grid-view/model/grid-store';
import { GridToHostMessage } from '../../shared-protocol/grid-protocol';
import { makeNodeData } from './grid-renderer.test-helpers';

suite('GridWebviewStore — pure reactive webview state', () => {
  function sampleTree() {
    return makeNodeData({
      nodeId: '/root[1]',
      name: 'root',
      childCount: 2,
      children: [
        makeNodeData({
          nodeId: '/root[1]/section[1]',
          name: 'section',
          childCount: 2,
          isTableCandidate: true,
          children: [
            makeNodeData({
              nodeId: '/root[1]/section[1]/item[1]',
              name: 'item',
              siblingIndex: 1,
              siblingCount: 2,
              attributes: [{ name: 'id', value: 'a' }],
            }),
            makeNodeData({
              nodeId: '/root[1]/section[1]/item[2]',
              name: 'item',
              siblingIndex: 2,
              siblingCount: 2,
              attributes: [{ name: 'id', value: 'b' }],
            }),
          ],
        }),
        makeNodeData({
          nodeId: '/root[1]/leaf[1]',
          name: 'leaf',
          value: 'hello',
        }),
      ],
    });
  }

  test('preserves expansion across same-document setTreeData updates', () => {
    const store = new GridWebviewStore();
    store.setTreeData(sampleTree(), 'file:///doc.xml');

    assert.equal(store.model.findNode('/root[1]')?.isExpanded, false);
    assert.equal(store.toggleExpand('/root[1]'), true);
    assert.equal(store.model.findNode('/root[1]')?.isExpanded, true);

    // Simulate live edit update for the same URI
    store.setTreeData(sampleTree(), 'file:///doc.xml');
    assert.equal(
      store.model.findNode('/root[1]')?.isExpanded,
      true,
      'expansion state must survive same-document tree refresh',
    );
  });

  test('resets expansion when switching to a different document URI', () => {
    const store = new GridWebviewStore();
    store.setTreeData(sampleTree(), 'file:///a.xml');
    store.toggleExpand('/root[1]');
    assert.equal(store.model.findNode('/root[1]')?.isExpanded, true);

    store.setTreeData(sampleTree(), 'file:///b.xml');
    assert.equal(store.model.findNode('/root[1]')?.isExpanded, false);
  });

  test('row and column clicks maintain mutual exclusion and emit typed host messages', () => {
    const outbound: GridToHostMessage[] = [];
    const store = new GridWebviewStore((m) => outbound.push(m));
    store.setTreeData(sampleTree(), 'file:///doc.xml');
    outbound.length = 0;

    store.onRowClick('/root[1]', ['/root[1]', '/root[1]/leaf[1]'], false);
    assert.deepEqual(store.getSelectionSnapshot().nodeIds, ['/root[1]']);
    assert.deepEqual(store.getSelectionSnapshot().columnIds, []);
    assert.ok(outbound.some((m) => m.type === 'selectionChanged'));
    assert.ok(outbound.some((m) => m.type === 'nodeSelected' && m.nodeId === '/root[1]'));

    const colId = '/root[1]/section[1]#col/@id';
    store.onColumnClick(colId, [colId]);
    assert.deepEqual(store.getSelectionSnapshot().nodeIds, []);
    assert.deepEqual(store.getSelectionSnapshot().columnIds, [colId]);
  });

  test('batch + expands selected parent and grows selection into revealed children', () => {
    const store = new GridWebviewStore();
    store.setTreeData(sampleTree(), 'file:///doc.xml');
    store.selectSingle('/root[1]');

    const changed = store.batchExpandOrCollapse('+', [
      { id: '/root[1]', depth: 0, isExpanded: false, isTableRow: false },
    ]);
    assert.equal(changed, true);
    assert.equal(store.model.findNode('/root[1]')?.isExpanded, true);
    const ids = store.getSelectionSnapshot().nodeIds;
    assert.ok(ids.includes('/root[1]'));
    assert.ok(ids.includes('/root[1]/section[1]'));
    assert.ok(ids.includes('/root[1]/leaf[1]'));
  });

  test('tableMode and flip toggles update toggleState and notify subscribers', () => {
    const outbound: GridToHostMessage[] = [];
    const store = new GridWebviewStore((m) => outbound.push(m));
    let ticks = 0;
    store.subscribe(() => {
      ticks += 1;
    });

    store.setToggleState('/root[1]/section[1]', 'tableMode', false);
    store.setToggleState('/root[1]/section[1]', 'flip', true);

    assert.equal(store.toggleState.isTableModeOn('/root[1]/section[1]', true), false);
    assert.equal(store.toggleState.isFlipped('/root[1]/section[1]'), true);
    assert.equal(ticks, 2);
    assert.equal(outbound.filter((m) => m.type === 'toggleStateChanged').length, 2);
  });
});
