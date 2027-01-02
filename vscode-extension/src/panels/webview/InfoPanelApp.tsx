import { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  HostToInfoMessage,
  InfoNodeDetails,
  InfoToHostMessage,
} from '../../shared-protocol/helper-panels-protocol';
import { WebviewTransport } from '../../shared-protocol/webview-transport';
import { ToolbarContextMenu, buildToolbarDisableTarget, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';

interface Props {
  transport: WebviewTransport<InfoToHostMessage, HostToInfoMessage>;
}

type ViewState =
  | { kind: 'empty'; message: string }
  | { kind: 'info'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'details'; details: InfoNodeDetails; isPreview: boolean };

export function InfoPanelApp({ transport }: Props): JSX.Element {
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const [view, setView] = useState<ViewState>({
    kind: 'empty',
    message: 'Move the cursor into an XML element to see schema details.',
  });

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      switch (msg.type) {
        case 'updateInfo':
          setView({ kind: 'details', details: msg.details, isPreview: Boolean(msg.isPreview) });
          break;
        case 'clear':
          setView({
            kind: 'empty',
            message: 'Move the cursor into an XML element to see schema details.',
          });
          break;
        case 'noSchema':
          setView({ kind: 'empty', message: 'No schema available for this document.' });
          break;
        case 'loading':
        case 'info':
          setView({ kind: 'info', message: msg.message });
          break;
        case 'error':
          setView({ kind: 'error', message: `Failed to load details: ${msg.message}` });
          break;
        case 'updateColors':
          document.documentElement.style.setProperty('--xve-tag-color', msg.tagColor);
          document.documentElement.style.setProperty('--xve-attr-color', msg.attrColor);
          break;
      }
    });
    transport.postMessage({ type: 'ready' });
    return unsub;
  }, [transport]);

  if (view.kind === 'empty') return <p class="empty">{view.message}</p>;
  if (view.kind === 'info') return <p class="info-msg">{view.message}</p>;
  if (view.kind === 'error') return <p class="error-msg">{view.message}</p>;

  const d = view.details;
  const min = d.min_occurs ?? 0;
  const max = d.max_occurs ?? 1;
  const isRequired = min >= 1;
  const occ = `${min}..${max === 'unbounded' ? '*' : max}`;
  const r = d.restrictions;
  const hasRestrictions = Boolean(r && Object.keys(r).length > 0);
  const cc = d.compositor_context;
  const ist = d.instance_state;

  return (
    <div
      id="content"
      onContextMenu={(ev) => {
        if ((ev.target as HTMLElement | null)?.closest('h1, h2, summary')) {
          setToolbarMenu(buildToolbarDisableTarget(ev, 'Info Panel', 'xmlVisualEditor.panels.showInfo', 'disableSetting'));
        }
      }}
    >
      <h1 class={isRequired ? 'required' : ''}>
        {`<${d.name || ''}>`}{' '}
        <span class="badge badge-type">{d.type_name || 'element'}</span>{' '}
        <span class={`badge ${isRequired ? 'badge-required' : 'badge-optional'}`}>
          {isRequired ? 'Required' : 'Optional'}
        </span>
        {view.isPreview && <span class="badge badge-preview">preview</span>}
      </h1>

      {d.documentation && (
        <>
          <h2>Documentation</h2>
          <div class="doc-text">{d.documentation}</div>
        </>
      )}

      {d.appinfo && (
        <>
          <h2>App Info</h2>
          <div class="doc-text">{d.appinfo}</div>
        </>
      )}

      {d.enum_values && d.enum_values.length > 0 && (
        <>
          <h2>Allowed Values ({d.enum_values.length})</h2>
          <div class="enum-chip-list">
            {d.enum_values.map((v) => (
              <span key={v} class="badge badge-type enum-chip">
                {v}
              </span>
            ))}
          </div>
        </>
      )}

      {hasRestrictions && r && (
        <>
          <h2>Value Constraints</h2>
          <div class="info-grid">
            {r.min_inclusive != null && (
              <>
                <span class="info-label">Min (inclusive)</span>
                <span class="info-value">{r.min_inclusive}</span>
              </>
            )}
            {r.max_inclusive != null && (
              <>
                <span class="info-label">Max (inclusive)</span>
                <span class="info-value">{r.max_inclusive}</span>
              </>
            )}
            {r.min_exclusive != null && (
              <>
                <span class="info-label">Min (exclusive)</span>
                <span class="info-value">{`> ${r.min_exclusive}`}</span>
              </>
            )}
            {r.max_exclusive != null && (
              <>
                <span class="info-label">Max (exclusive)</span>
                <span class="info-value">{`< ${r.max_exclusive}`}</span>
              </>
            )}
            {r.min_length != null && (
              <>
                <span class="info-label">Min length</span>
                <span class="info-value">{r.min_length}</span>
              </>
            )}
            {r.max_length != null && (
              <>
                <span class="info-label">Max length</span>
                <span class="info-value">{r.max_length}</span>
              </>
            )}
            {r.pattern != null && (
              <>
                <span class="info-label">Pattern</span>
                <span class="info-value mono">{r.pattern}</span>
              </>
            )}
          </div>
        </>
      )}

      <h2>General</h2>
      <div class="info-grid">
        <span class="info-label">Type name</span>
        <span class="info-value">{d.type_name || <span class="muted">{'\u2014'}</span>}</span>
        {d.base_type && (
          <>
            <span class="info-label">Base type</span>
            <span class="info-value">{d.base_type}</span>
          </>
        )}
        {d.namespace_constraint && (
          <>
            <span class="info-label">Namespace</span>
            <span class="info-value">{d.namespace_constraint}</span>
          </>
        )}
        {d.process_contents && (
          <>
            <span class="info-label">Process contents</span>
            <span class="info-value">{d.process_contents}</span>
          </>
        )}
        <span class="info-label">XPath</span>
        <span class="info-value xpath">{d.xpath || <span class="muted">{'\u2014'}</span>}</span>
        <span class="info-label">Occurrence</span>
        <span class="info-value">
          {ist ? `${occ} (currently ${ist.current_count} present)` : occ}
        </span>
      </div>

      {cc && cc.parent_compositor && (
        <details>
          <summary>
            <h2>Compositor Context</h2>
          </summary>
          <div class="info-grid">
            <span class="info-label">In</span>
            <span class="info-value">{`${cc.parent_compositor} (under <${cc.parent_element || ''}>)`}</span>
            {cc.preceding_siblings && cc.preceding_siblings.length > 0 && (
              <>
                <span class="info-label">After</span>
                <span class="info-value">{cc.preceding_siblings.join(', ')}</span>
              </>
            )}
            {cc.following_siblings && cc.following_siblings.length > 0 && (
              <>
                <span class="info-label">Before</span>
                <span class="info-value">{cc.following_siblings.join(', ')}</span>
              </>
            )}
            {cc.choice_alternatives && cc.choice_alternatives.length > 0 && (
              <>
                <span class="info-label">Alternatives</span>
                <span class="info-value">{cc.choice_alternatives.join(', ')}</span>
              </>
            )}
          </div>
        </details>
      )}

      {ist && (
        <details>
          <summary>
            <h2>
              Instance State
              {!ist.content_complete && (
                <span title={`Missing: ${(ist.missing_required ?? []).join(', ')}`}>
                  {' \u26A0\uFE0F'}
                </span>
              )}
            </h2>
          </summary>
          <div class="info-grid">
            <span class="info-label">Count</span>
            <span class="info-value">{`${ist.current_count} of ${occ}`}</span>
            <span class="info-label">Satisfied</span>
            <span class="info-value">{ist.is_satisfied ? '\u2713 yes' : '\u2717 no'}</span>
            <span class="info-label">Can insert</span>
            <span class="info-value">{ist.can_insert ? '\u2713 yes' : '\u2717 no'}</span>
            <span class="info-label">Content complete</span>
            <span class="info-value">{ist.content_complete ? '\u2713 yes' : '\u2717 no'}</span>
            {ist.missing_required && ist.missing_required.length > 0 && (
              <>
                <span class="info-label">Missing required</span>
                <span class="info-value">{ist.missing_required.join(', ')}</span>
              </>
            )}
          </div>
        </details>
      )}
      <ToolbarContextMenu
        target={toolbarMenu}
        onDisable={(payload) => transport.postMessage({ type: 'disableFeature', payload })}
        onOpenSettings={(query) => transport.postMessage({ type: 'openSettings', query })}
        onClose={() => setToolbarMenu(null)}
      />
    </div>
  );
}
