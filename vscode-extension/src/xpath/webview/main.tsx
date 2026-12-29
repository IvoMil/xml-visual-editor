import { render } from 'preact';
import { HostToXPathMessage, XPathToHostMessage } from '../../shared-protocol/xpath-protocol';
import { XPathPanelApp, XPathTransport } from './XPathPanelApp';

declare function acquireVsCodeApi(): {
  postMessage(msg: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

interface XPathHarnessWindow extends Window {
  __xveXPathHarness?: {
    deliver: (msg: HostToXPathMessage) => void;
    getOutgoingMessages: () => XPathToHostMessage[];
    clearOutgoingMessages: () => void;
  };
}

function createTransport(): XPathTransport {
  if (typeof acquireVsCodeApi === 'function') {
    const api = acquireVsCodeApi();
    return {
      postMessage: (msg) => api.postMessage(msg),
      onMessage: (handler) => {
        const listener = (ev: MessageEvent): void => {
          if (ev.data && typeof ev.data === 'object' && 'type' in ev.data) {
            handler(ev.data as HostToXPathMessage);
          }
        };
        window.addEventListener('message', listener);
        return () => window.removeEventListener('message', listener);
      },
    };
  }

  const handlers = new Set<(msg: HostToXPathMessage) => void>();
  const outgoing: XPathToHostMessage[] = [];
  (window as XPathHarnessWindow).__xveXPathHarness = {
    deliver: (msg): void => {
      for (const h of handlers) h(msg);
    },
    getOutgoingMessages: (): XPathToHostMessage[] => outgoing.slice(),
    clearOutgoingMessages: (): void => {
      outgoing.length = 0;
    },
  };
  return {
    postMessage: (msg) => outgoing.push(msg),
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}

const rootEl = document.getElementById('xpath-panel-root') ?? document.body;
render(<XPathPanelApp transport={createTransport()} />, rootEl);
