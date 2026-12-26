import { render } from 'preact';
import {
  HostToSchemaViewerMessage,
  SchemaViewerToHostMessage,
} from '../../shared-protocol/schema-viewer-protocol';
import {
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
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
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveMountSchemaViewer?: typeof mountSchemaViewer;
  }
}

window.__xveMountSchemaViewer = mountSchemaViewer;

if (typeof window.acquireVsCodeApi === 'function') {
  const root = document.getElementById('schema-viewer-root') ?? document.body;
  mountSchemaViewer(
    root,
    createVsCodeTransport<SchemaViewerToHostMessage, HostToSchemaViewerMessage>(
      window.acquireVsCodeApi(),
    ),
  );
}
