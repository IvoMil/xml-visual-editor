import { render } from 'preact';
import {
  HostToSampleXmlDialogMessage,
  SampleXmlDialogInitData,
  SampleXmlDialogToHostMessage,
} from '../../shared-protocol/sample-xml-protocol';
import { createMemoryTransport, WebviewTransport } from '../../shared-protocol/webview-transport';
import { SampleXmlDialogApp } from './SampleXmlDialogApp';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
    __sampleXmlHarness?: {
      init: (data: SampleXmlDialogInitData) => void;
      getOutgoingMessages: () => SampleXmlDialogToHostMessage[];
    };
  }
}

function createVsCodeTransport(
  api: VsCodeApi,
): WebviewTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage> {
  return {
    postMessage(message: SampleXmlDialogToHostMessage): void {
      api.postMessage(message);
    },
    onMessage(handler: (message: HostToSampleXmlDialogMessage) => void): () => void {
      const listener = (ev: MessageEvent): void => {
        if (ev.data && typeof ev.data === 'object' && 'type' in ev.data) {
          handler(ev.data as HostToSampleXmlDialogMessage);
        }
      };
      window.addEventListener('message', listener);
      return (): void => window.removeEventListener('message', listener);
    },
  };
}

function mount(): void {
  const root = document.getElementById('sample-xml-root');
  if (!root) return;

  let transport: WebviewTransport<SampleXmlDialogToHostMessage, HostToSampleXmlDialogMessage>;
  if (typeof window.acquireVsCodeApi === 'function') {
    transport = createVsCodeTransport(window.acquireVsCodeApi());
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
