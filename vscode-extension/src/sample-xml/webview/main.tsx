import { render } from 'preact';
import {
  HostToSampleXmlDialogMessage,
  SampleXmlDialogInitData,
  SampleXmlDialogToHostMessage,
} from '../../shared-protocol/sample-xml-protocol';
import {
  createMemoryTransport,
  createVsCodeTransport,
  VsCodeWebviewApi,
  WebviewTransport,
} from '../../shared-protocol/webview-transport';
import { SampleXmlDialogApp } from './SampleXmlDialogApp';

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __sampleXmlHarness?: {
      init: (data: SampleXmlDialogInitData) => void;
      getOutgoingMessages: () => SampleXmlDialogToHostMessage[];
    };
  }
}

function mount(): void {
  const root = document.getElementById('sample-xml-root');
  if (!root) return;

  let transport: WebviewTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage>;
  if (typeof window.acquireVsCodeApi === 'function') {
    transport = createVsCodeTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage>(
      window.acquireVsCodeApi(),
    );
  } else {
    const pair = createMemoryTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage>();
    transport = pair.webviewTransport;
    window.__sampleXmlHarness = {
      init: (data: SampleXmlDialogInitData): void => {
        pair.deliverFromHost({ type: 'init', data });
      },
      getOutgoingMessages: (): SampleXmlDialogToHostMessage[] => pair.sentToHost.slice(),
    };
  }

  render(<SampleXmlDialogApp transport={transport} />, root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
