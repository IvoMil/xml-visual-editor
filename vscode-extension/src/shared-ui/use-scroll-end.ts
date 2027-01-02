import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';

/** Keeps overflowing read-only/unfocused path inputs scrolled to the right end so filenames stay visible. */
export function useScrollInputToEnd(ref: RefObject<HTMLInputElement | null>, value: string): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const scrollToEnd = (): void => {
      if (!el.readOnly && document.activeElement === el) return;
      el.scrollLeft = el.scrollWidth;
    };

    scrollToEnd();
    const rafId = requestAnimationFrame(scrollToEnd);
    el.addEventListener('blur', scrollToEnd);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(scrollToEnd);
      observer.observe(el);
    }

    return (): void => {
      cancelAnimationFrame(rafId);
      el.removeEventListener('blur', scrollToEnd);
      observer?.disconnect();
    };
  }, [ref, value]);
}
