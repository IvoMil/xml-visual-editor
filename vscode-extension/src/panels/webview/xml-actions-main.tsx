import { render } from 'preact';
import {
  HostToXmlActionsMessage,
  XmlActionsToHostMessage,
} from '../../shared-protocol/helper-panels-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { XmlActionsApp } from './XmlActionsApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveXmlActionsHarness?: {
      deliver: (msg: HostToXmlActionsMessage) => void;
      getOutgoingMessages: () => XmlActionsToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('xml-actions-root');
  if (!root) return;

  let transport: WebviewTransport<XmlActionsToHostMessage, HostToXmlActionsMessage>;
  if (typeof window.acquireVsCodeApi === 'function') {
    transport = createVsCodeTransport<XmlActionsToHostMessage, HostToXmlActionsMessage>(
      window.acquireVsCodeApi(),
    );
  } else {
    const pair = createMemoryTransport<XmlActionsToHostMessage, HostToXmlActionsMessage>();
    transport = pair.webviewTransport;
    window.__xveXmlActionsHarness = {
      deliver: (msg): void => pair.deliverFromHost(msg),
      getOutgoingMessages: (): XmlActionsToHostMessage[] => pair.sentToHost.slice(),
    };
  }
  render(<XmlActionsApp transport={transport} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
