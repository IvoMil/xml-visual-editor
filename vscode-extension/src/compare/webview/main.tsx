import { render } from 'preact';
import type {
  CompareToHostMessage,
  HostToCompareMessage,
} from '../../shared-protocol/compare-protocol';
import { CompareApp, type CompareTransport } from './CompareApp';

interface CompareHarnessHandle {
  deliver(msg: HostToCompareMessage): void;
  getOutgoingMessages(): CompareToHostMessage[];
  clearMessages(): void;
}

declare global {
  interface Window {
    __xveCompareHarness?: CompareHarnessHandle;
  }
}

function getAcquireVsCodeApi(): (() => { postMessage(msg: unknown): void }) | undefined {
  return (window as unknown as { acquireVsCodeApi?: () => { postMessage(msg: unknown): void } })
    .acquireVsCodeApi;
}

function createVsCodeTransport(): CompareTransport {
  const api = getAcquireVsCodeApi()?.();
  return {
    postMessage(msg: CompareToHostMessage): void {
      api?.postMessage(msg);
    },
    onMessage(handler: (msg: HostToCompareMessage) => void): () => void {
      const listener = (event: MessageEvent): void => {
        const data = event.data as HostToCompareMessage | undefined;
        if (data && typeof data === 'object' && 'type' in data) {
          handler(data);
        }
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    },
  };
}

function createHarnessTransport(): { transport: CompareTransport; handle: CompareHarnessHandle } {
  const outgoing: CompareToHostMessage[] = [];
  const listeners: Array<(msg: HostToCompareMessage) => void> = [];
  const transport: CompareTransport = {
    postMessage(msg) {
      outgoing.push(msg);
    },
    onMessage(handler) {
      listeners.push(handler);
      return () => {
        const idx = listeners.indexOf(handler);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },
  };
  const handle: CompareHarnessHandle = {
    deliver(msg) {
      for (const fn of [...listeners]) fn(msg);
    },
    getOutgoingMessages() {
      return [...outgoing];
    },
    clearMessages() {
      outgoing.length = 0;
    },
  };
  return { transport, handle };
}

function bootstrap(): void {
  const root = document.getElementById('root');
  if (!root) return;
  if (typeof window !== 'undefined' && getAcquireVsCodeApi()) {
    render(<CompareApp transport={createVsCodeTransport()} />, root);
  } else {
    const { transport, handle } = createHarnessTransport();
    window.__xveCompareHarness = handle;
    render(<CompareApp transport={transport} />, root);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
