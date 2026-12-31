import { render } from 'preact';
import {
  HostToHtmlDocsDialogMessage,
  HtmlDocsDialogInitData,
  HtmlDocsDialogToHostMessage,
} from '../../shared-protocol/html-docs-dialog-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { HtmlDocsDialogApp } from './HtmlDocsDialogApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __htmlDocsDialogHarness?: {
      init: (data: HtmlDocsDialogInitData) => void;
      deliverMessage: (msg: HostToHtmlDocsDialogMessage) => void;
      getOutgoingMessages: () => HtmlDocsDialogToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('html-docs-dialog-root');
  if (!root) return;

  let transport: WebviewTransport<HtmlDocsDialogToHostMessage, HostToHtmlDocsDialogMessage>;
  if (typeof window.acquireVsCodeApi === 'function') {
    transport = createVsCodeTransport<HtmlDocsDialogToHostMessage, HostToHtmlDocsDialogMessage>(
      window.acquireVsCodeApi(),
    );
  } else {
    const pair = createMemoryTransport<HtmlDocsDialogToHostMessage, HostToHtmlDocsDialogMessage>();
    transport = pair.webviewTransport;
    window.__htmlDocsDialogHarness = {
      init: (data: HtmlDocsDialogInitData): void => {
        pair.deliverFromHost({ type: 'init', data });
      },
      deliverMessage: (msg: HostToHtmlDocsDialogMessage): void => {
        pair.deliverFromHost(msg);
      },
      getOutgoingMessages: (): HtmlDocsDialogToHostMessage[] => pair.sentToHost.slice(),
    };
  }

  render(<HtmlDocsDialogApp transport={transport} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
