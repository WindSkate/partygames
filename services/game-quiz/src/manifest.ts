import { QuizSettingIds, type GameManifest } from '@freepotato/protocol';
import type { PlayablePack } from './packs.ts';

export const QUESTION_COUNTS = [5, 10, 15, 20] as const;

/** The manifest carries the current pack list, so it is rebuilt on every heartbeat. */
export function buildManifest(packs: PlayablePack[]): GameManifest {
  const firstPack = packs[0];
  return {
    id: 'quiz',
    title: 'Квиз',
    description: 'Вопросы с четырьмя вариантами ответа на время',
    minPlayers: 1,
    maxPlayers: 12,
    version: '0.3.0',
    settings: [
      ...(firstPack
        ? [
            {
              type: 'select' as const,
              id: QuizSettingIds.pack,
              label: 'Набор вопросов',
              options: packs.map((pack) => ({
                value: pack.slug,
                label: `${pack.title} (${pack.questionCount})`,
              })),
              default: firstPack.slug,
            },
          ]
        : []),
      {
        type: 'select',
        id: QuizSettingIds.questionCount,
        label: 'Вопросов в игре',
        options: QUESTION_COUNTS.map((count) => ({ value: String(count), label: String(count) })),
        default: '10',
      },
      {
        type: 'number',
        id: QuizSettingIds.questionDuration,
        label: 'Время на ответ',
        min: 10,
        max: 60,
        step: 5,
        unit: 'сек',
        default: 30,
      },
      {
        type: 'toggle',
        id: QuizSettingIds.speedBonus,
        label: 'Бонус за скорость',
        default: true,
      },
    ],
  };
}
