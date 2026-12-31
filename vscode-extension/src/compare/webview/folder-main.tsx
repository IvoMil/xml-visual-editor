import { render } from 'preact';
import type {
  FolderCompareToHostMessage,
  HostToFolderCompareMessage,
} from '../../shared-protocol/folder-compare-protocol';
import { createVsCodeTransport, type VsCodeWebviewApi } from '../../shared-protocol/webview-transport';
import { FolderCompareApp, type FolderCompareTransport } from './FolderCompareApp';

export function mountFolderCompare(
  container: HTMLElement,
  transport: FolderCompareTransport,
): () => void {
  render(<FolderCompareApp transport={transport} />, container);
  return (): void => render(null, container);
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
    __xveMountFolderCompare?: typeof mountFolderCompare;
  }
}

window.__xveMountFolderCompare = mountFolderCompare;

if (typeof window.acquireVsCodeApi === 'function') {
  const mountEl = document.getElementById('root');
  if (mountEl) {
    const transport = createVsCodeTransport<FolderCompareToHostMessage, HostToFolderCompareMessage>(
      window.acquireVsCodeApi(),
    );
    mountFolderCompare(mountEl, transport);
  }
}
