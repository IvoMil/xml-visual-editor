import { render } from 'preact';
import {
  AttributesToHostMessage,
  HostToAttributesMessage,
} from '../../shared-protocol/helper-panels-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { AttributesPanelApp } from './AttributesPanelApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveAttributesHarness?: {
      deliver: (msg: HostToAttributesMessage) => void;
      getOutgoingMessages: () => AttributesToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('attributes-panel-root');
  if (!root) return;

  let transport: WebviewTransport<AttributesToHostMessage, HostToAttributesMessage>;
  let api: VsCodeWebviewApi | undefined;
  if (typeof window.acquireVsCodeApi === 'function') {
    api = window.acquireVsCodeApi();
    transport = createVsCodeTransport<AttributesToHostMessage, HostToAttributesMessage>(api);
  } else {
    const pair = createMemoryTransport<AttributesToHostMessage, HostToAttributesMessage>();
    transport = pair.webviewTransport;
    window.__xveAttributesHarness = {
      deliver: (msg): void => pair.deliverFromHost(msg),
      getOutgoingMessages: (): AttributesToHostMessage[] => pair.sentToHost.slice(),
    };
  }
  render(<AttributesPanelApp transport={transport} vscodeApi={api} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
