import type { GameSetting, SettingValue } from '@freepotato/protocol';

/** Human-readable value of a lobby setting. */
export function settingValueText(setting: GameSetting, value: SettingValue | undefined): string {
  const current = value ?? setting.default;
  switch (setting.type) {
    case 'select':
      return setting.options.find((option) => option.value === current)?.label ?? String(current);
    case 'number':
      return setting.unit ? `${String(current)} ${setting.unit}` : String(current);
    case 'toggle':
      return current ? 'вкл' : 'выкл';
  }
}
