import { NEWS_GAME_ID, NewsSettingIds, type GameManifest } from '@freepotato/protocol';

export const MANIFEST: GameManifest = {
  id: NEWS_GAME_ID,
  title: 'Потато ньюз',
  description: 'Заголовки жёлтой прессы из чужих слов',
  minPlayers: 3,
  maxPlayers: 8,
  version: '0.3.0',
  settings: [
    {
      type: 'number',
      id: NewsSettingIds.rounds,
      label: 'Раунды',
      min: 2,
      max: 4,
      step: 1,
      default: 3,
    },
    {
      type: 'number',
      id: NewsSettingIds.interviewDuration,
      label: 'Время на интервью',
      min: 30,
      max: 120,
      step: 15,
      unit: 'сек',
      default: 60,
    },
    {
      type: 'number',
      id: NewsSettingIds.layoutDuration,
      label: 'Время на вёрстку',
      min: 60,
      max: 150,
      step: 15,
      unit: 'сек',
      default: 90,
    },
    { type: 'toggle', id: NewsSettingIds.voice, label: 'Озвучка', default: true },
    { type: 'toggle', id: NewsSettingIds.tutorial, label: 'Обучение', default: true },
  ],
};
