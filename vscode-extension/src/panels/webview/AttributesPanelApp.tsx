import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AttributesToHostMessage,
  HelperAttributeRow,
  HostToAttributesMessage,
} from '../../shared-protocol/helper-panels-protocol';
import { VsCodeWebviewApi, WebviewTransport } from '../../shared-protocol/webview-transport';
import { DocTooltip, useDocTooltip } from './DocTooltip';
import { ToolbarContextMenu, buildToolbarDisableTarget, type ToolbarMenuTarget } from '../../shared-ui/ToolbarContextMenu';

interface Props {
  transport: WebviewTransport<AttributesToHostMessage, HostToAttributesMessage>;
  vscodeApi?: VsCodeWebviewApi;
}

interface PersistedState {
  typeVisible?: boolean;
  docVisible?: boolean;
}

type PanelView =
  | { kind: 'empty'; message: string }
  | { kind: 'info'; message: string }
  | { kind: 'error'; message: string }
  | {
      kind: 'attributes';
      elementName: string;
      attributes: HelperAttributeRow[];
      minOccurs: number;
      readOnly: boolean;
      focusedAttr: string | null;
    };

function readPersisted(api?: VsCodeWebviewApi): { showType: boolean; showDoc: boolean } {
  const st = (api?.getState() as PersistedState | undefined) ?? {};
  return { showType: st.typeVisible !== false, showDoc: st.docVisible !== false };
}

export function AttributesPanelApp({ transport, vscodeApi }: Props): JSX.Element {
  const initial = readPersisted(vscodeApi);
  const [showType, setShowType] = useState(initial.showType);
  const [showDoc, setShowDoc] = useState(initial.showDoc);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenuTarget | null>(null);
  const [view, setView] = useState<PanelView>({
    kind: 'empty',
    message: 'Move the cursor into an XML element to see its attributes.',
  });
  const focusedRowRef = useRef<HTMLTableRowElement>(null);
  const tip = useDocTooltip(!showDoc, 250);

  useEffect(() => {
    const unsub = transport.onMessage((msg) => {
      switch (msg.type) {
        case 'updateAttributes':
          tip.hide();
          setView({
            kind: 'attributes',
            elementName: msg.elementName,
            attributes: msg.attributes,
            minOccurs: msg.minOccurs,
            readOnly: Boolean(msg.readOnly),
            focusedAttr:
              (msg.cursorContext === 'C' || msg.cursorContext === 'D') && msg.currentAttribute
                ? msg.currentAttribute
                : null,
          });
          break;
        case 'clear':
          tip.hide();
          setView({
            kind: 'empty',
            message: 'Move the cursor into an XML element to see its attributes.',
          });
          break;
        case 'loading':
        case 'info':
          tip.hide();
          setView({ kind: 'info', message: msg.message });
          break;
        case 'error':
          tip.hide();
          setView({ kind: 'error', message: `Error: ${msg.message}` });
          break;
        case 'updateColors':
          document.documentElement.style.setProperty('--xve-tag-color', msg.tagColor);
          document.documentElement.style.setProperty('--xve-attr-color', msg.attrColor);
          if (msg.attrValueColor) {
            document.documentElement.style.setProperty('--xve-attr-value-color', msg.attrValueColor);
          }
          break;
        case 'toggleTypeColumn':
          setShowType((prev) => {
            const next = !prev;
            const cur = (vscodeApi?.getState() as PersistedState | undefined) ?? {};
            vscodeApi?.setState({ ...cur, typeVisible: next });
            return next;
          });
          break;
        case 'toggleDocColumn':
          tip.hide();
          setShowDoc((prev) => {
            const next = !prev;
            const cur = (vscodeApi?.getState() as PersistedState | undefined) ?? {};
            vscodeApi?.setState({ ...cur, docVisible: next });
            return next;
          });
          break;
      }
    });
    transport.postMessage({ type: 'ready' });
    return unsub;
  }, [transport, vscodeApi, tip.hide]);

  useEffect(() => {
    if (view.kind === 'attributes' && view.focusedAttr && focusedRowRef.current) {
      focusedRowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [view]);

  const sendAttrChange = (name: string, value: string): void => {
    transport.postMessage({ type: 'updateAttribute', name, value });
  };

  if (view.kind === 'empty') {
    return (
      <>
        <p class="empty">{view.message}</p>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }
  if (view.kind === 'info') {
    return (
      <>
        <p class="info-msg">{view.message}</p>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }
  if (view.kind === 'error') {
    return (
      <>
        <p class="error-msg">{view.message}</p>
        <DocTooltip state={tip.tooltip} />
      </>
    );
  }

  const missingRequired = view.attributes.filter((a) => a.use === 'required' && !a.is_set);

  return (
    <>
      <div
        class={`element-header${view.minOccurs >= 1 ? ' required' : ''}`}
        onContextMenu={(ev) =>
          setToolbarMenu(buildToolbarDisableTarget(ev, 'Attributes Panel', 'xmlVisualEditor.panels.showAttributes', 'disableSetting'))
        }
      >
        {`<${view.elementName}>`}
        {missingRequired.length > 0 && (
          <span
            class="warning-icon"
            title={`Missing required: ${missingRequired.map((a) => a.name).join(', ')}`}
          >
            {' \u26A0\uFE0F'}
          </span>
        )}
      </div>

      {view.attributes.length === 0 ? (
        <p class="empty">No attributes defined for this element.</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th class="col-ind" title="required / optional" />
                <th>Name</th>
                <th class="col-doc-ind" />
                <th>Value</th>
                {showType && <th>Type</th>}
                {showDoc && <th>Doc</th>}
              </tr>
            </thead>
            <tbody>
              {view.attributes.map((attr) => {
                const isFocused = view.focusedAttr === attr.name;
                const nameClass =
                  attr.use === 'required'
                    ? attr.is_set
                      ? 'attr-name req'
                      : 'attr-name req unsatisfied'
                    : 'attr-name';
                const curVal =
                  attr.current_value != null && attr.current_value !== ''
                    ? String(attr.current_value)
                    : '';
                const placeholder =
                  curVal !== ''
                    ? ''
                    : attr.default_value
                      ? `${attr.default_value} (default)`
                      : attr.is_set
                        ? ''
                        : '(not set)';

                return (
                  <tr
                    key={attr.name}
                    ref={isFocused ? focusedRowRef : undefined}
                    class={`attr-row${isFocused ? ' focused-attr' : ''}`}
                    title={showDoc && attr.documentation ? attr.documentation : undefined}
                    onMouseEnter={(e): void =>
                      tip.schedule(`@${attr.name}`, attr.documentation ?? '', e.clientX, e.clientY)
                    }
                    onMouseMove={(e): void => tip.move(e.clientX, e.clientY)}
                    onMouseLeave={(): void => tip.hide()}
                  >
                    <td>
                      {attr.use === 'required' ? (
                        attr.is_set ? (
                          <span class="req-ind-set" title="Required (set)">
                            {'\u25CF'}
                          </span>
                        ) : (
                          <span class="req-ind-unset" title="Required (not set)">
                            {'\u25CF'}
                          </span>
                        )
                      ) : (
                        <span class="opt-ind" title="Optional">
                          {'\u25CB'}
                        </span>
                      )}
                    </td>
                    <td class={nameClass}>
                      {attr.name}
                      {attr.fixed_value && (
                        <span class="fixed-icon" title={`Fixed: ${attr.fixed_value}`}>
                          {' \uD83D\uDD12'}
                        </span>
                      )}
                    </td>
                    <td class="col-doc-ind-cell">
                      {attr.documentation && <span class="doc-indicator">i</span>}
                    </td>
                    <td class="attr-value">
                      {view.readOnly ? (
                        curVal || attr.fixed_value || attr.default_value ? (
                          <span class="fixed-value">
                            {curVal || attr.fixed_value || attr.default_value}
                          </span>
                        ) : (
                          <span class="attr-type">{'\u2014'}</span>
                        )
                      ) : attr.fixed_value ? (
                        <span class="fixed-value">{attr.fixed_value}</span>
                      ) : attr.enum_values && attr.enum_values.length > 0 ? (
                        <select
                          data-attr={attr.name}
                          value={attr.is_set ? curVal : ''}
                          onChange={(e): void => sendAttrChange(attr.name, e.currentTarget.value)}
                        >
                          {!attr.is_set && (
                            <option value="">
                              {attr.default_value
                                ? `(default: ${attr.default_value})`
                                : '(not set)'}
                            </option>
                          )}
                          {attr.enum_values.map((ev) => (
                            <option key={ev} value={ev}>
                              {ev}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          data-attr={attr.name}
                          value={curVal}
                          placeholder={placeholder}
                          onChange={(e): void => sendAttrChange(attr.name, e.currentTarget.value)}
                        />
                      )}
                    </td>
                    {showType && <td class="attr-type">{attr.type_name || ''}</td>}
                    {showDoc && <td class="attr-doc">{attr.documentation || ''}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p class="legend">{'\u25CF required \u00A0\u00A0 \u25CB optional'}</p>
        </>
      )}
      <DocTooltip state={tip.tooltip} />
      <ToolbarContextMenu
        target={toolbarMenu}
        onDisable={(payload) => transport.postMessage({ type: 'disableFeature', payload })}
        onOpenSettings={(query) => transport.postMessage({ type: 'openSettings', query })}
        onClose={() => setToolbarMenu(null)}
      />
    </>
  );
}
