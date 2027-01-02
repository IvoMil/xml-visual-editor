import * as vscode from 'vscode';
import type { DisableFeaturePayload } from '../shared-protocol/toolbar-menu-protocol';

export const HIDDEN_TOOLBAR_BUTTONS_KEY = 'ui.hiddenToolbarButtons';

export const FEATURE_SETTING_TO_BUTTON_ID: ReadonlyArray<readonly [string, string]> = [
  ['xmlVisualEditor.grid.stickyHeaders', 'grid.pinHeaders'],
  ['xmlVisualEditor.grid.freezeFirstColumn', 'grid.freezeId'],
  ['xmlVisualEditor.grid.showDirtyMarkers', 'grid.dirtyMarkers'],
  ['xmlVisualEditor.schemaViewer.showInlineDocs', 'schemaViewer.docs'],
  ['xmlVisualEditor.schemaViewer.showAttributes', 'schemaViewer.attrs'],
];

export function getHiddenToolbarButtons(): string[] {
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
  const raw = cfg.get<string[]>(HIDDEN_TOOLBAR_BUTTONS_KEY, []);
  return Array.isArray(raw) ? raw.filter((s) => typeof s === 'string' && s.length > 0) : [];
}

export async function openXveSettings(query?: string): Promise<void> {
  await vscode.commands.executeCommand(
    'workbench.action.openSettings',
    query && query.trim().length > 0 ? query.trim() : '@ext:IvoSoft.xml-visual-editor',
  );
}

interface ScopedSnapshot {
  subKey: string;
  globalPrev: unknown;
  workspacePrev: unknown;
  hasWorkspaceOverride: boolean;
}

async function updateConfigEverywhere(
  cfg: vscode.WorkspaceConfiguration,
  subKey: string,
  value: unknown,
): Promise<ScopedSnapshot> {
  const inspected = cfg.inspect?.(subKey);
  const hasWorkspaceOverride =
    inspected !== undefined &&
    (inspected.workspaceValue !== undefined || inspected.workspaceFolderValue !== undefined);
  const snap: ScopedSnapshot = {
    subKey,
    globalPrev: inspected ? inspected.globalValue : cfg.get(subKey),
    workspacePrev: inspected?.workspaceValue,
    hasWorkspaceOverride,
  };
  await cfg.update(subKey, value, vscode.ConfigurationTarget.Global);
  if (hasWorkspaceOverride) {
    await cfg.update(subKey, value, vscode.ConfigurationTarget.Workspace);
  }
  return snap;
}

async function restoreConfigSnapshot(
  cfg: vscode.WorkspaceConfiguration,
  snap: ScopedSnapshot,
): Promise<void> {
  await cfg.update(snap.subKey, snap.globalPrev, vscode.ConfigurationTarget.Global);
  if (snap.hasWorkspaceOverride) {
    await cfg.update(snap.subKey, snap.workspacePrev, vscode.ConfigurationTarget.Workspace);
  }
}

export async function handleDisableXveFeature(payload: DisableFeaturePayload): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
  const snapshots: ScopedSnapshot[] = [];
  let msg: string;

  if (payload.actionKind === 'hideButton' && payload.buttonId) {
    const current = getHiddenToolbarButtons();
    const next = current.includes(payload.buttonId) ? current : [...current, payload.buttonId];
    snapshots.push(await updateConfigEverywhere(cfg, HIDDEN_TOOLBAR_BUTTONS_KEY, next));
    msg = `Hidden "${payload.label}" from toolbar. Re-enable it in Settings: ${payload.settingKey}`;
  } else {
    const subKey = payload.settingKey.replace(/^xmlVisualEditor\./, '');
    snapshots.push(await updateConfigEverywhere(cfg, subKey, false));
    if (payload.buttonId) {
      const current = getHiddenToolbarButtons();
      const next = current.includes(payload.buttonId) ? current : [...current, payload.buttonId];
      snapshots.push(await updateConfigEverywhere(cfg, HIDDEN_TOOLBAR_BUTTONS_KEY, next));
      msg = `Turned off and hid "${payload.label}". Turn it back on in Settings: ${payload.settingKey}`;
    } else {
      msg = `Turned off "${payload.label}". This function can be activated again in Settings: ${payload.settingKey}`;
    }
  }

  const choice = await vscode.window.showInformationMessage(msg, 'Open Settings', 'Undo');
  if (choice === 'Open Settings') {
    await openXveSettings(payload.settingKey);
  } else if (choice === 'Undo') {
    const freshCfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
    for (const snap of snapshots) {
      await restoreConfigSnapshot(freshCfg, snap);
    }
  }
}

/**
 * Automatically remove a feature button's ID from `ui.hiddenToolbarButtons` when
 * the user re-enables its backing boolean setting in VS Code Settings.
 */
export async function syncUnhiddenButtonsOnSettingEnable(
  e: vscode.ConfigurationChangeEvent,
): Promise<void> {
  const current = getHiddenToolbarButtons();
  if (current.length === 0) return;

  const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', null);
  const toRemove = new Set<string>();
  for (const [fullKey, buttonId] of FEATURE_SETTING_TO_BUTTON_ID) {
    if (!e.affectsConfiguration(fullKey) || !current.includes(buttonId)) continue;
    const subKey = fullKey.replace(/^xmlVisualEditor\./, '');
    if (cfg.get<boolean>(subKey, true) === true) {
      toRemove.add(buttonId);
    }
  }
  if (toRemove.size === 0) return;

  const next = current.filter((id) => !toRemove.has(id));
  await updateConfigEverywhere(cfg, HIDDEN_TOOLBAR_BUTTONS_KEY, next);
}
