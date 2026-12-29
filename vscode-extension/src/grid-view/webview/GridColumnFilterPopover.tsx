import { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GridColumnFilter } from '../model/grid-column-filter';

export interface ActiveColumnFilterPopover {
  tableKey: string;
  columnId: string;
  colName: string;
  left: number;
  top: number;
  distinctValues: Array<{ value: string; count: number }>;
}

export interface GridColumnFilterPopoverProps {
  popover: ActiveColumnFilterPopover;
  currentFilter?: GridColumnFilter;
  onChangeFilter: (next: GridColumnFilter | null) => void;
  onClose: () => void;
}

export function GridColumnFilterPopover({
  popover,
  currentFilter,
  onChangeFilter,
  onClose,
}: GridColumnFilterPopoverProps): JSX.Element {
  const [text, setText] = useState(currentFilter?.text ?? '');
  const [excluded, setExcluded] = useState<Set<string>>(
    () => new Set(currentFilter?.excludedValues ?? []),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(currentFilter?.text ?? '');
    setExcluded(new Set(currentFilter?.excludedValues ?? []));
  }, [popover.tableKey, popover.columnId]);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    const onDown = (ev: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    return (): void => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown, true);
    };
  }, [onClose]);

  const apply = (nextText: string, nextExcluded: Set<string>): void => {
    if (!nextText.trim() && nextExcluded.size === 0) {
      onChangeFilter(null);
    } else {
      onChangeFilter({ text: nextText, excludedValues: nextExcluded });
    }
  };

  const needle = text.trim().toLowerCase();
  const visibleItems = popover.distinctValues.filter(
    (d) => !needle || d.value.toLowerCase().includes(needle),
  );
  const clampedLeft = Math.max(8, Math.min(popover.left, Math.max(8, window.innerWidth - 260)));
  const clampedTop = Math.max(8, Math.min(popover.top, Math.max(8, window.innerHeight - 280)));

  return (
    <div
      ref={rootRef}
      class="g-filter-popover"
      role="dialog"
      aria-label={`Filter column ${popover.colName}`}
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      onClick={(ev): void => ev.stopPropagation()}
      onMouseDown={(ev): void => ev.stopPropagation()}
    >
      <div class="g-fp-header">
        <span class="g-fp-title">Filter: {popover.colName}</span>
        <button type="button" class="g-fp-close" title="Close" onClick={onClose}>
          {'\u00d7'}
        </button>
      </div>
      <input
        ref={inputRef}
        type="text"
        class="g-fp-search"
        placeholder="Contains text..."
        aria-label="Filter values"
        value={text}
        onInput={(ev): void => {
          const val = ev.currentTarget.value;
          setText(val);
          apply(val, excluded);
        }}
      />
      <div class="g-fp-actions">
        <button
          type="button"
          class="g-fp-link"
          data-fp-action="select-all"
          onClick={(): void => {
            const next = new Set<string>();
            setExcluded(next);
            apply(text, next);
          }}
        >
          Select All
        </button>
        <button
          type="button"
          class="g-fp-link"
          data-fp-action="select-none"
          onClick={(): void => {
            const next = new Set(popover.distinctValues.map((d) => d.value));
            setExcluded(next);
            apply(text, next);
          }}
        >
          Clear All
        </button>
        <button
          type="button"
          class="g-fp-link g-fp-reset"
          data-fp-action="reset"
          onClick={(): void => {
            setText('');
            setExcluded(new Set());
            onChangeFilter(null);
            onClose();
          }}
        >
          Reset Filter
        </button>
      </div>
      <div class="g-fp-list">
        {visibleItems.map((item) => {
          const checked = !excluded.has(item.value);
          return (
            <label key={item.value} class="g-fp-item">
              <input
                type="checkbox"
                checked={checked}
                onChange={(): void => {
                  const next = new Set(excluded);
                  if (next.has(item.value)) next.delete(item.value);
                  else next.add(item.value);
                  setExcluded(next);
                  apply(text, next);
                }}
              />
              <span class="g-fp-val" title={item.value || '(empty)'}>
                {item.value || '(empty)'}
              </span>
              <span class="g-fp-cnt">{item.count}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
