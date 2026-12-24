import { strict as assert } from 'assert';
import { GridSessionRegistry } from '../../grid-view/grid-session';
import {
  GridToHostMessage,
  HostToGridMessage,
} from '../../shared-protocol/grid-protocol';
import { createMemoryTransport } from '../../shared-protocol/webview-transport';

suite('GridSessionRegistry — per-URI multi-tab isolation', () => {
  test('two open XML tabs maintain independent revisions and selection snapshots', () => {
    const reg = new GridSessionRegistry();
    const uriA = 'file:///workspace/a.xml';
    const uriB = 'file:///workspace/b.xml';

    const sA = reg.createOrReplace(uriA);
    const sB = reg.createOrReplace(uriB);
    assert.equal(reg.size, 2);
    assert.notEqual(sA, sB);

    assert.equal(reg.nextRevision(uriA), 1);
    assert.equal(reg.nextRevision(uriA), 2);
    assert.equal(reg.nextRevision(uriB), 1);

    reg.updateSelection(uriA, {
      nodeIds: ['/root[1]/a[1]'],
      anchor: '/root[1]/a[1]',
      activeCursor: '/root[1]/a[1]',
      columnIds: [],
      columnAnchor: null,
      columnActiveCursor: null,
    });
    reg.updateSelection(uriB, {
      nodeIds: ['/root[1]/b[2]'],
      anchor: '/root[1]/b[2]',
      activeCursor: '/root[1]/b[2]',
      columnIds: [],
      columnAnchor: null,
      columnActiveCursor: null,
    });

    assert.deepEqual(reg.getLastSelection(uriA)?.nodeIds, ['/root[1]/a[1]']);
    assert.deepEqual(reg.getLastSelection(uriB)?.nodeIds, ['/root[1]/b[2]']);

    reg.dispose(uriA);
    assert.equal(reg.size, 1);
    assert.equal(reg.has(uriA), false);
    assert.deepEqual(reg.getLastSelection(uriB)?.nodeIds, ['/root[1]/b[2]']);
  });

  test('disposing a session clears any pending live-edit debounce timer', () => {
    const reg = new GridSessionRegistry();
    const uri = 'file:///workspace/timer.xml';
    const session = reg.createOrReplace(uri);
    let fired = false;
    session.liveEditTimer = setTimeout(() => {
      fired = true;
    }, 50);

    reg.dispose(uri);
    assert.equal(session.liveEditTimer, undefined);
    assert.equal(fired, false);
  });
});

suite('WebviewTransport — in-memory transport adapter', () => {
  test('delivers host messages and records outbound webview messages', () => {
    const pair = createMemoryTransport<GridToHostMessage, HostToGridMessage>();
    const received: HostToGridMessage[] = [];
    const unsub = pair.webviewTransport.onMessage((m) => received.push(m));

    pair.deliverFromHost({ type: 'selectNode', nodeId: '/root[1]' });
    pair.webviewTransport.postMessage({ type: 'ready' });
    unsub();
    pair.deliverFromHost({ type: 'clearTree' });

    assert.equal(received.length, 1);
    assert.equal(received[0].type, 'selectNode');
    assert.equal(pair.sentToHost.length, 1);
    assert.equal(pair.sentToHost[0].type, 'ready');
  });
});
