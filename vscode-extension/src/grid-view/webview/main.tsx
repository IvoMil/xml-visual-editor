import { render } from 'preact';
import {
  GridToHostMessage,
  HostToGridMessage,
} from '../../shared-protocol/grid-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';
import { GridWebviewStore } from '../model/grid-store';
import { GridApp } from './GridApp';

export interface MountedGridView {
  store: GridWebviewStore;
  dispose(): void;
}

/**
 * Mount the interactive Grid View Preact app into `container` wired to `transport`.
 * Used both by the VS Code webview runtime and by Playwright standalone test harnesses.
 */
export function mountGridView(
  container: HTMLElement,
  transport: WebviewTransport<GridToHostMessage, HostToGridMessage>,
): MountedGridView {
  const store = new GridWebviewStore((msg) => transport.postMessage(msg));

  const unsubscribe = transport.onMessage((message) => {
    switch (message.type) {
      case 'setTreeData':
        store.setTreeData(message.tree, message.documentUri, message.readOnly);
        break;
      case 'clearTree':
        store.clearTree();
        break;
      case 'selectNode':
        store.focusNodeById(message.nodeId);
        break;
      case 'cellSchemaHints':
        if (message.enumValues && message.enumValues.length > 0) {
          store.setCellHints(message.rowNodeId, message.columnId, message.enumValues);
        }
        break;
      case 'renameSchemaHints':
        store.setRenameHints(message.rowNodeId, message.columnId, message.suggestions);
        break;
      case 'triggerAction':
        store.dispatchAction(message.action);
        break;
      case 'validationDiagnostics':
        store.setDiagnostics(message.diagnostics);
        break;
    }
  });

  render(<GridApp store={store} />, container);
  transport.postMessage({ type: 'ready' });

  return {
    store,
    dispose(): void {
      unsubscribe();
      render(null, container);
    },
  };
}

// Expose standalone mount hook on `window` for Playwright harnesses.
declare global {
  interface Window {
    acquireVsCodeApi?: () => {
      postMessage(msg: unknown): void;
      getState(): unknown;
      setState(state: unknown): void;
    };
    __xveMountGridView?: typeof mountGridView;
  }
}

window.__xveMountGridView = mountGridView;

// Auto-mount when running inside a real VS Code webview.
if (typeof window.acquireVsCodeApi === 'function') {
  const vscode = window.acquireVsCodeApi();
  const rootEl = document.getElementById('grid-root-mount') ?? document.body;
  const transport: WebviewTransport<GridToHostMessage, HostToGridMessage> = {
    postMessage(msg): void {
      vscode.postMessage(msg);
    },
    onMessage(handler): () => void {
      const listener = (event: MessageEvent<HostToGridMessage>): void => {
        if (event.data && typeof event.data === 'object' && 'type' in event.data) {
          handler(event.data);
        }
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    },
  };
  mountGridView(rootEl, transport);
}
