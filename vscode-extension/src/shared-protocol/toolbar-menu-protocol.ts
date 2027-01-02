export interface DisableFeaturePayload {
  label: string;
  settingKey: string;
  actionKind: 'disableSetting' | 'hideButton';
  buttonId?: string;
}
