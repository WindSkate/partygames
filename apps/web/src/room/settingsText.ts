import type { GameSetting, SettingValue } from '@freepotato/protocol';

/** A `select` setting the game asked to show as cards (e.g. the quiz's question pack). */
export type CardsSetting = Extract<GameSetting, { type: 'select' }> & { display: 'cards' };

export function isCardsSetting(setting: GameSetting): setting is CardsSetting {
  return setting.type === 'select' && setting.display === 'cards';
}

/** The setting the screen shows as a carousel of cards: the first `cards` one, if any. */
export function carouselSetting(settings: GameSetting[]): CardsSetting | undefined {
  return settings.find(isCardsSetting);
}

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
