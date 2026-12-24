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
