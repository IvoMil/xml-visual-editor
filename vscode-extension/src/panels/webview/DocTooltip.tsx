import { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export interface DocTooltipState {
  visible: boolean;
  title: string;
  text: string;
  x: number;
  y: number;
}

export interface DocTooltipController {
  tooltip: DocTooltipState;
  schedule: (title: string, text: string, x: number, y: number) => void;
  move: (x: number, y: number) => void;
  hide: () => void;
}

const INITIAL: DocTooltipState = { visible: false, title: '', text: '', x: 0, y: 0 };

/**
 * Shared 250ms delayed hover annotation tooltip controller for Helper Panels.
 * Only displays when `enabled` is true (i.e. when the Documentation column is hidden).
 */
export function useDocTooltip(enabled: boolean, delayMs = 250): DocTooltipController {
  const [tooltip, setTooltip] = useState<DocTooltipState>(INITIAL);
  const timerRef = useRef<number | null>(null);
  const posRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pendingKeyRef = useRef<string | null>(null);

  const hide = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingKeyRef.current = null;
    setTooltip((prev) => (prev.visible ? INITIAL : prev));
  }, []);

  useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);

  useEffect(() => {
    const onHide = (): void => hide();
    window.addEventListener('scroll', onHide, true);
    window.addEventListener('mousedown', onHide);
    return (): void => {
      window.removeEventListener('scroll', onHide, true);
      window.removeEventListener('mousedown', onHide);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [hide]);

  const schedule = useCallback(
    (title: string, text: string, x: number, y: number): void => {
      if (!enabled) {
        hide();
        return;
      }
      const trimmed = text.trim();
      if (!trimmed) {
        hide();
        return;
      }
      const key = `${title}\0${trimmed}`;
      posRef.current = { x, y };
      if (pendingKeyRef.current === key) return;
      hide();
      pendingKeyRef.current = key;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (pendingKeyRef.current !== key) return;
        setTooltip({
          visible: true,
          title,
          text: trimmed,
          x: posRef.current.x,
          y: posRef.current.y,
        });
      }, delayMs);
    },
    [enabled, delayMs, hide],
  );

  const move = useCallback((x: number, y: number): void => {
    posRef.current = { x, y };
  }, []);

  return { tooltip, schedule, move, hide };
}

export function DocTooltip({ state }: { state: DocTooltipState }): JSX.Element {
  const tipRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 });

  useEffect(() => {
    if (!state.visible || !tipRef.current) return;
    const rect = tipRef.current.getBoundingClientRect();
    const left = Math.min(Math.max(6, state.x + 12), Math.max(6, window.innerWidth - rect.width - 8));
    let top = state.y + 16;
    if (top + rect.height + 8 > window.innerHeight) {
      top = Math.max(6, state.y - rect.height - 10);
    }
    setCoords({ left, top });
  }, [state.visible, state.x, state.y, state.title, state.text]);

  return (
    <div
      id="docTooltip"
      ref={tipRef}
      role="tooltip"
      class={`doc-tooltip${state.visible ? ' visible' : ''}`}
      style={state.visible ? { left: `${coords.left}px`, top: `${coords.top}px` } : undefined}
    >
      {state.visible && (
        <>
          <div class="doc-tooltip-title">{state.title}</div>
          <div>{state.text}</div>
        </>
      )}
    </div>
  );
}
