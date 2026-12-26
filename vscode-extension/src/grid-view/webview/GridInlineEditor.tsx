import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface InlineEditSession {
  kind: 'value' | 'rename' | 'insert';
  insertPosition?: 'child' | 'before' | 'after';
  rowNodeId: string;
  columnId?: string;
  initialValue: string;
  /** Optional first character typed to immediately begin editing (Excel/XMLSpy style) */
  seedText?: string;
  enumValues?: string[];
  /** When true (rename/insert autocomplete), free-typing a custom name commits on Enter unless user navigates the popup. */
  allowFreeText?: boolean;
  rect: { left: number; top: number; width: number; height: number };
}

interface GridInlineEditorProps {
  session: InlineEditSession;
  onCommit: (nextValue: string, advance?: 'next' | 'prev') => void;
  onCancel: () => void;
}

/**
 * Floating inline editor overlay positioned directly over the active Grid View cell
 * or element/column header.
 *
 * - Typing/double-clicking opens an immediately focused `<input>` so you can start typing.
 * - When XSD enumerations (or `xs:boolean`) apply, an open floating pop-up list appears
 *   right below the input (filterable by typing, navigable with ArrowUp/ArrowDown + Enter,
 *   or clickable with mouse).
 */
function findMatchingEnumIndex(
  enumValues: readonly string[] | undefined,
  initialValue: string,
): number {
  if (!enumValues || enumValues.length === 0) return -1;
  const exact = enumValues.indexOf(initialValue);
  if (exact >= 0) return exact;
  const needle = initialValue.trim().toLowerCase();
  if (!needle) return -1;
  return enumValues.findIndex((opt) => opt.trim().toLowerCase() === needle);
}

export function GridInlineEditor({
  session,
  onCommit,
  onCancel,
}: GridInlineEditorProps): JSX.Element {
  const [val, setVal] = useState(session.seedText ?? session.initialValue);
  const [activeIdx, setActiveIdx] = useState(() =>
    findMatchingEnumIndex(session.enumValues, session.seedText ?? session.initialValue),
  );
  const committedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const hasEnums = Boolean(session.enumValues && session.enumValues.length > 0);

  const filteredEnums = hasEnums
    ? session.enumValues!.filter((opt) =>
        session.seedText !== undefined || val !== session.initialValue
          ? opt.toLowerCase().includes(val.trim().toLowerCase())
          : true,
      )
    : [];

  const commitOnce = (next: string, advance?: 'next' | 'prev'): void => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommit(next, advance);
  };

  useLayoutEffect(() => {
    const inp = inputRef.current;
    if (!inp) return;
    inp.focus();
    if (session.seedText !== undefined) {
      inp.setSelectionRange(inp.value.length, inp.value.length);
      return;
    }
    inp.select();
    // Re-apply selection on next animation frame so browser dblclick mouseup never clears it
    const raf = window.requestAnimationFrame(() => {
      if (inputRef.current && document.activeElement === inputRef.current) {
        inputRef.current.select();
      }
    });
    return (): void => window.cancelAnimationFrame(raf);
  }, [session.seedText]);

  useEffect(() => {
    if (hasEnums && session.enumValues) {
      didInitialScrollRef.current = false;
      setActiveIdx(findMatchingEnumIndex(session.enumValues, session.seedText ?? session.initialValue));
    }
  }, [hasEnums, session.enumValues, session.initialValue, session.seedText]);

  useLayoutEffect(() => {
    if (activeIdx < 0) return undefined;
    const popup = popupRef.current;
    const activeBtn = popup?.querySelector<HTMLElement>('.g-enum-option.active');
    if (!popup || !activeBtn) return undefined;
    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      const centerActive = (): void => {
        const p = popupRef.current;
        const btn = p?.querySelector<HTMLElement>('.g-enum-option.active');
        if (!p || !btn) return;
        const targetTop = btn.offsetTop - Math.max(0, (p.clientHeight - btn.offsetHeight) / 2);
        p.scrollTop = Math.max(0, targetTop);
      };
      centerActive();
      const raf = window.requestAnimationFrame(centerActive);
      return (): void => window.cancelAnimationFrame(raf);
    }
    // On keyboard navigation keep item visible without jumping under mouse hover
    const btnTop = activeBtn.offsetTop;
    const btnBot = btnTop + activeBtn.offsetHeight;
    if (btnTop < popup.scrollTop) {
      popup.scrollTop = btnTop;
    } else if (btnBot > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = btnBot - popup.clientHeight;
    }
    return undefined;
  }, [activeIdx, filteredEnums.length]);

  const handleKeyDown = (ev: KeyboardEvent): void => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      committedRef.current = true;
      onCancel();
      return;
    }
    if (hasEnums && filteredEnums.length > 0) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        setActiveIdx((i) => Math.min(filteredEnums.length - 1, i + 1));
        return;
      }
      if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        setActiveIdx((i) => Math.max(-1, i - 1));
        return;
      }
    } else {
      const inp = inputRef.current;
      if (inp) {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
          const allSelected =
            inp.selectionStart === 0 && inp.selectionEnd === inp.value.length && inp.value.length > 0;
          if (allSelected || ev.key === 'ArrowDown') {
            ev.preventDefault();
            inp.setSelectionRange(inp.value.length, inp.value.length);
            return;
          }
        }
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
          const allSelected =
            inp.selectionStart === 0 && inp.selectionEnd === inp.value.length && inp.value.length > 0;
          if (allSelected || ev.key === 'ArrowUp') {
            ev.preventDefault();
            inp.setSelectionRange(0, 0);
            return;
          }
        }
      }
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (hasEnums && filteredEnums.length > 0 && activeIdx >= 0 && activeIdx < filteredEnums.length) {
        const picked = filteredEnums[activeIdx];
        // If user typed a value not matching the highlighted option exactly, commit the highlighted option
        // when navigating or filtering enums; if user cleared/typed custom text with no match, commit val.
        commitOnce(picked);
      } else {
        commitOnce(val);
      }
      return;
    }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      commitOnce(val, ev.shiftKey ? 'prev' : 'next');
    }
  };

  const width = Math.max(110, session.rect.width);
  const height = Math.max(22, session.rect.height);

  return (
    <div
      class="g-inline-editor-wrap"
      style={{
        left: `${session.rect.left}px`,
        top: `${session.rect.top}px`,
        width: `${width}px`,
      }}
      onClick={(ev) => ev.stopPropagation()}
    >
      <input
        ref={inputRef}
        type="text"
        class="g-inline-editor g-inline-input"
        style={{ width: `${width}px`, height: `${height}px` }}
        value={val}
        onInput={(ev) => {
          const next = ev.currentTarget.value;
          setVal(next);
          if (!session.enumValues) {
            setActiveIdx(-1);
          } else {
            const nextFiltered = session.enumValues.filter((opt) =>
              opt.toLowerCase().includes(next.trim().toLowerCase()),
            );
            setActiveIdx(findMatchingEnumIndex(nextFiltered, next));
          }
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => commitOnce(val)}
      />
      {hasEnums ? (
        <div
          ref={popupRef}
          class="g-enum-popup"
          role="listbox"
          aria-label="Allowed schema values"
          style={{ minWidth: `${width}px` }}
          onMouseDown={(ev) => {
            // Keep input from blurring before click fires
            ev.preventDefault();
          }}
        >
          {filteredEnums.length > 0 ? (
            filteredEnums.map((opt, idx) => (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                class={`g-enum-option${idx === activeIdx ? ' active' : ''}`}
                data-enum-value={opt}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => commitOnce(opt)}
              >
                {opt}
              </button>
            ))
          ) : (
            <div class="g-enum-empty">No matching schema value</div>
          )}
        </div>
      ) : null}
    </div>
  );
}
