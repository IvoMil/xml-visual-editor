import { render } from 'preact';
import {
  HostToSchemaViewerMessage,
  SchemaViewerToHostMessage,
} from '../../shared-protocol/schema-viewer-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';
import { SchemaViewerStore } from '../model/schema-store';
import { SchemaViewerApp } from './SchemaViewerApp';

export interface MountedSchemaViewer {
  store: SchemaViewerStore;
  dispose(): void;
}

export function mountSchemaViewer(
  container: HTMLElement,
  transport: WebviewTransport<SchemaViewerToHostMessage, HostToSchemaViewerMessage>,
): MountedSchemaViewer {
  const store = new SchemaViewerStore(transport);
  const unsub = transport.onMessage((msg) => store.handleHostMessage(msg));

  render(<SchemaViewerApp store={store} />, container);
  transport.postMessage({ type: 'ready' });

  return {
    store,
    dispose(): void {
      unsub();
      render(null, container);
    },
  };
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => {
      postMessage(msg: unknown): void;
      getState(): unknown;
      setState(state: unknown): void;
    };
    __xveMountSchemaViewer?: typeof mountSchemaViewer;
  }
}

window.__xveMountSchemaViewer = mountSchemaViewer;

if (typeof window.acquireVsCodeApi === 'function') {
  const vscode = window.acquireVsCodeApi();
  const root = document.getElementById('schema-viewer-root') ?? document.body;
  const transport: WebviewTransport<SchemaViewerToHostMessage, HostToSchemaViewerMessage> = {
    postMessage(msg): void {
      vscode.postMessage(msg);
    },
    onMessage(handler): () => void {
      const listener = (event: MessageEvent<HostToSchemaViewerMessage>): void => {
        if (event.data && typeof event.data === 'object' && 'type' in event.data) {
          handler(event.data);
        }
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    },
  };
  mountSchemaViewer(root, transport);
}
