import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GridWebviewStore } from '../model/grid-store';
import { PasteIcon, SampleXmlIcon } from '../../shared-ui/action-icons';
import { TextViewIcon } from '../../shared-protocol/view-icons';

export interface GridEmptyStateProps {
  store: GridWebviewStore;
  readOnly: boolean;
  emptyState: { reason: 'empty' | 'invalid'; message?: string };
}

const VALID_XML_NAME_RE = /^[A-Za-z_][\w:.-]*$/;

export function GridEmptyState({ store, readOnly, emptyState }: GridEmptyStateProps): JSX.Element {
  const [rootName, setRootName] = useState('');
  const [includeXmlDecl, setIncludeXmlDecl] = useState(true);
  const [errorText, setErrorText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!readOnly && emptyState.reason === 'empty') {
      inputRef.current?.focus();
    }
  }, [readOnly, emptyState.reason]);

  useEffect(() => {
    if (readOnly || emptyState.reason !== 'empty') return;
    const onWindowPaste = (ev: ClipboardEvent): void => {
      const text = ev.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      ev.preventDefault();
      store.pasteText(text);
    };
    document.addEventListener('paste', onWindowPaste);
    return (): void => document.removeEventListener('paste', onWindowPaste);
  }, [store, readOnly, emptyState.reason]);

  const handleCreate = (ev?: Event): void => {
    ev?.preventDefault();
    const trimmed = rootName.trim();
    if (!trimmed) {
      setErrorText('Enter a root element name (for example: root, config, or stations).');
      return;
    }
    if (trimmed.startsWith('<')) {
      store.pasteText(trimmed);
      return;
    }
    if (!VALID_XML_NAME_RE.test(trimmed)) {
      setErrorText('Invalid XML element name. Start with a letter or underscore.');
      return;
    }
    setErrorText('');
    store.createRootElement(trimmed, includeXmlDecl);
  };

  const handlePasteButton = (): void => {
    void navigator.clipboard
      ?.readText()
      .then((text) => {
        if (text.trim()) store.pasteText(text);
      })
      .catch(() => {});
  };

  if (readOnly) {
    return (
      <div class="g-empty-panel" data-testid="grid-empty-state">
        <h2>{emptyState.reason === 'invalid' ? 'Unable to parse XSD file' : 'Empty XSD file'}</h2>
        <p>{emptyState.message ?? 'Switch to Text View to edit this schema file.'}</p>
        <div class="g-empty-actions">
          <button type="button" class="g-tb-btn" onClick={() => store.requestSwitchToTextView(null)}>
            <TextViewIcon size={14} /> Switch to Text View
          </button>
        </div>
      </div>
    );
  }

  if (emptyState.reason === 'invalid') {
    return (
      <div class="g-empty-panel" data-testid="grid-empty-state">
        <h2>Unable to display XML in Grid View</h2>
        <p>{emptyState.message ?? 'Fix the XML syntax issue in Text View, then switch back to Grid View.'}</p>
        <div class="g-empty-actions">
          <button type="button" class="g-tb-btn" onClick={() => store.requestSwitchToTextView(null)}>
            <TextViewIcon size={14} /> Switch to Text View
          </button>
        </div>
      </div>
    );
  }

  return (
    <form class="g-empty-panel" data-testid="grid-empty-state" onSubmit={handleCreate}>
      <h2>Empty XML document</h2>
      <p>Start typing a root element name, paste XML or tabular data (Ctrl+V), or generate from an XSD schema.</p>
      <div class="g-empty-input-row">
        <input
          ref={inputRef}
          type="text"
          class="g-empty-root-input"
          data-testid="empty-root-input"
          aria-label="Root element name"
          placeholder="Type a root element name (e.g. root) and press Enter..."
          value={rootName}
          onInput={(e) => {
            setRootName(e.currentTarget.value);
            if (errorText) setErrorText('');
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData('text/plain') ?? '';
            if (pasted.trim().startsWith('<') || /[\t\r\n]/.test(pasted)) {
              e.preventDefault();
              e.stopPropagation();
              store.pasteText(pasted);
            }
          }}
        />
        <button type="submit" class="g-tb-btn g-empty-primary" data-testid="empty-create-root-btn">
          Create Root Element
        </button>
      </div>
      {errorText ? <div class="g-empty-error" role="alert">{errorText}</div> : null}
      <label class="g-empty-check">
        <input
          type="checkbox"
          checked={includeXmlDecl}
          onChange={(e) => setIncludeXmlDecl(e.currentTarget.checked)}
        />
        Include <code>{'<?xml version="1.0" encoding="UTF-8"?>'}</code>
      </label>
      <div class="g-empty-actions">
        <button type="button" class="g-tb-btn" data-testid="empty-paste-btn" onClick={handlePasteButton}>
          <PasteIcon size={14} /> Paste XML (Ctrl+V)
        </button>
        <button type="button" class="g-tb-btn" onClick={() => store.requestGenerateSampleXml()}>
          <SampleXmlIcon size={14} /> Generate from XSD...
        </button>
        <button type="button" class="g-tb-btn" onClick={() => store.requestSwitchToTextView(null)}>
          <TextViewIcon size={14} /> Switch to Text View
        </button>
      </div>
    </form>
  );
}
