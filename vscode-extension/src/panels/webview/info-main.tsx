import { render } from 'preact';
import {
  HostToInfoMessage,
  InfoToHostMessage,
} from '../../shared-protocol/helper-panels-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { InfoPanelApp } from './InfoPanelApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveInfoPanelHarness?: {
      deliver: (msg: HostToInfoMessage) => void;
      getOutgoingMessages: () => InfoToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('info-panel-root');
  if (!root) return;

  let transport: WebviewTransport<InfoToHostMessage, HostToInfoMessage>;
  if (typeof window.acquireVsCodeApi === 'function') {
    transport = createVsCodeTransport<InfoToHostMessage, HostToInfoMessage>(
      window.acquireVsCodeApi(),
    );
  } else {
    const pair = createMemoryTransport<InfoToHostMessage, HostToInfoMessage>();
    transport = pair.webviewTransport;
    window.__xveInfoPanelHarness = {
      deliver: (msg): void => pair.deliverFromHost(msg),
      getOutgoingMessages: (): InfoToHostMessage[] => pair.sentToHost.slice(),
    };
  }
  render(<InfoPanelApp transport={transport} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
