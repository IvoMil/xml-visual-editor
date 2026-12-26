import { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  HostToXmlActionsMessage,
  XmlActionsState,
  XmlActionsToHostMessage,
} from '../../shared-protocol/helper-panels-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';

interface Props {
  transport: WebviewTransport<XmlActionsToHostMessage, HostToXmlActionsMessage>;
}

const DEFAULT_STATE: XmlActionsState = {
  activeFileName: '',
  schemaName: '',
  schemaPath: '',
  validationIssueCount: -1,
  groups: [],
};

export function XmlActionsApp({ transport }: Props): JSX.Element {
  const [state, setState] = useState<XmlActionsState>(DEFAULT_STATE);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      if (msg.type === 'updateState') {
        setState(msg.state);
      }
    });
    transport.postMessage({ type: 'ready' });
    return unsub;
  }, [transport]);

  const fileDisplay = state.activeFileName || 'No file open';
  const schemaDisplay = state.schemaName || 'No schema loaded';

  let validationText = 'Not validated';
  let validationClass = 'neutral';
  let validationIcon = '\u25CB';
  if (state.validationIssueCount === -2) {
    validationIcon = '\u26A0';
    validationText = 'Schema unavailable';
    validationClass = 'invalid';
  } else if (state.validationIssueCount === 0) {
    validationIcon = '\u2714';
    validationText = 'Valid';
    validationClass = 'valid';
  } else if (state.validationIssueCount > 0) {
    validationIcon = '\u26A0';
    validationText = `${state.validationIssueCount} issue${state.validationIssueCount !== 1 ? 's' : ''}`;
    validationClass = 'invalid';
  }

  return (
    <div class="xml-actions-root">
      <div class="toolbar">
        {state.groups.map((group, gi) => (
          <>
            {gi > 0 && <span class="toolbar-sep" key={`sep-${gi}`} />}
            <span class="toolbar-group" key={`grp-${gi}`}>
              {group.map((btn) => (
                <button
                  key={btn.command}
                  type="button"
                  data-command={btn.command}
                  title={btn.title}
                  class={btn.active ? 'active' : ''}
                  onClick={(): void =>
                    transport.postMessage({ type: 'runCommand', command: btn.command })
                  }
                >
                  <span>{btn.icon}</span>
                </button>
              ))}
            </span>
          </>
        ))}
      </div>
      <div class="status-section">
        <div class="status-row">
          <span class="status-icon">{'\uD83D\uDCC4'}</span>
          <span class="status-value">{fileDisplay}</span>
        </div>
        <div class="status-row">
          <span class="status-icon">{'\uD83D\uDCD6'}</span>
          <span class="status-value" title={state.schemaPath}>
            {schemaDisplay}
          </span>
        </div>
        <div class="status-row">
          <span class="status-icon">{validationIcon}</span>
          <span class={`status-value ${validationClass}`}>{validationText}</span>
        </div>
      </div>
    </div>
  );
}
