import { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { DisableFeaturePayload } from '../shared-protocol/toolbar-menu-protocol';

export type { DisableFeaturePayload };

export interface ToolbarMenuTarget extends DisableFeaturePayload {
  x: number;
  y: number;
}

export interface ToolbarContextMenuProps {
  target: ToolbarMenuTarget | null;
  onDisable: (payload: DisableFeaturePayload) => void;
  onOpenSettings: (settingKey?: string) => void;
  onClose: () => void;
}

export function buildToolbarDisableTarget(
  ev: MouseEvent,
  label: string,
  settingKey: string,
  actionKind: 'disableSetting' | 'hideButton',
  buttonId?: string,
): ToolbarMenuTarget {
  ev.preventDefault();
  ev.stopPropagation();
  return {
    x: ev.clientX,
    y: ev.clientY,
    label,
    settingKey,
    actionKind,
    ...(buttonId ? { buttonId } : {}),
  };
}

export function ToolbarContextMenu({
  target,
  onDisable,
  onOpenSettings,
  onClose,
}: ToolbarContextMenuProps): JSX.Element | null {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!target) return;
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 280;
    const h = el?.offsetHeight ?? 92;
    const maxLeft = Math.max(8, window.innerWidth - w - 8);
    const maxTop = Math.max(8, window.innerHeight - h - 8);
    setPos({
      left: Math.min(Math.max(8, target.x), maxLeft),
      top: Math.min(Math.max(8, target.y), maxTop),
    });
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    const onClickAway = (): void => onClose();
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('click', onClickAway);
    return (): void => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('click', onClickAway);
    };
  }, [target, onClose]);

  if (!target) return null;

  const title =
    target.actionKind === 'hideButton'
      ? `Hide "${target.label}" from toolbar`
      : target.buttonId
        ? `Turn off & hide "${target.label}"`
        : `Turn off "${target.label}"`;

  return (
    <div
      ref={menuRef}
      class="xve-tb-context-menu"
      role="menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onClick={(ev) => ev.stopPropagation()}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      <button
        type="button"
        class="xve-tb-ctx-item"
        role="menuitem"
        data-action="disable-xve-feature"
        onClick={() => {
          onDisable({
            label: target.label,
            settingKey: target.settingKey,
            actionKind: target.actionKind,
            ...(target.buttonId ? { buttonId: target.buttonId } : {}),
          });
          onClose();
        }}
      >
        <span class="xve-tb-ctx-title">{title}</span>
        <span class="xve-tb-ctx-sub">
          This function can be activated again in Settings: <code>{target.settingKey}</code>
        </span>
      </button>
      <div class="xve-tb-ctx-sep" />
      <button
        type="button"
        class="xve-tb-ctx-item xve-tb-ctx-compact"
        role="menuitem"
        data-action="open-xve-settings"
        onClick={() => {
          onOpenSettings(target.settingKey);
          onClose();
        }}
      >
        <span>Open XVE Settings…</span>
      </button>
    </div>
  );
}
