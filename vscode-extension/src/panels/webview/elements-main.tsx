import { render } from 'preact';
import {
  ElementsToHostMessage,
  HostToElementsMessage,
} from '../../shared-protocol/helper-panels-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { ElementsPanelApp } from './ElementsPanelApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveElementsHarness?: {
      deliver: (msg: HostToElementsMessage) => void;
      getOutgoingMessages: () => ElementsToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('elements-panel-root');
  if (!root) return;

  let transport: WebviewTransport<ElementsToHostMessage, HostToElementsMessage>;
  let api: VsCodeWebviewApi | undefined;
  if (typeof window.acquireVsCodeApi === 'function') {
    api = window.acquireVsCodeApi();
    transport = createVsCodeTransport<ElementsToHostMessage, HostToElementsMessage>(api);
  } else {
    const pair = createMemoryTransport<ElementsToHostMessage, HostToElementsMessage>();
    transport = pair.webviewTransport;
    window.__xveElementsHarness = {
      deliver: (msg): void => pair.deliverFromHost(msg),
      getOutgoingMessages: (): ElementsToHostMessage[] => pair.sentToHost.slice(),
    };
  }
  render(<ElementsPanelApp transport={transport} vscodeApi={api} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
