/**
 * Minimal bidirectional message transport between Extension Host and Webview.
 *
 * Production webviews adapt `acquireVsCodeApi()` + `window.addEventListener('message')`
 * to this interface. Unit tests and Playwright standalone harnesses inject a
 * memory or window-bridged transport so the EXACT compiled bundle runs without
 * VS Code.
 */
export interface WebviewTransport<TOut, TIn> {
  postMessage(message: TOut): void;
  onMessage(handler: (message: TIn) => void): () => void;
}

export interface MemoryTransportPair<TToHost, TToWebview> {
  /** Transport passed into the webview entrypoint (`mountGridView`). */
  webviewTransport: WebviewTransport<TToHost, TToWebview>;
  /** All messages posted by the webview toward the host. */
  sentToHost: TToHost[];
  /** Simulate the host posting a message into the webview. */
  deliverFromHost(message: TToWebview): void;
}

export interface VsCodeWebviewApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

interface MessageEventTargetLike {
  addEventListener(type: 'message', listener: (ev: { data?: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (ev: { data?: unknown }) => void): void;
}

/** Browser-side adapter wrapping VS Code's `acquireVsCodeApi()` into `WebviewTransport`. */
export function createVsCodeTransport<TToHost, TToWebview>(
  api: VsCodeWebviewApi,
  eventTarget: MessageEventTargetLike = globalThis as unknown as MessageEventTargetLike,
): WebviewTransport<TToHost, TToWebview> {
  return {
    postMessage(message: TToHost): void {
      api.postMessage(message);
    },
    onMessage(handler: (message: TToWebview) => void): () => void {
      const listener = (event: { data?: unknown }): void => {
        if (event.data && typeof event.data === 'object' && 'type' in event.data) {
          handler(event.data as TToWebview);
        }
      };
      eventTarget.addEventListener('message', listener);
      return (): void => eventTarget.removeEventListener('message', listener);
    },
  };
}

/** Pure in-memory transport pair for deterministic Node & Playwright tests. */
export function createMemoryTransport<TToHost, TToWebview>(): MemoryTransportPair<
  TToHost,
  TToWebview
> {
  const sentToHost: TToHost[] = [];
  const handlers = new Set<(message: TToWebview) => void>();

  return {
    sentToHost,
    webviewTransport: {
      postMessage(message: TToHost): void {
        sentToHost.push(message);
      },
      onMessage(handler: (message: TToWebview) => void): () => void {
        handlers.add(handler);
        return () => {
          handlers.delete(handler);
        };
      },
    },
    deliverFromHost(message: TToWebview): void {
      for (const handler of Array.from(handlers)) {
        handler(message);
      }
    },
  };
}
