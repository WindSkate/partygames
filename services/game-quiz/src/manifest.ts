import { QuizSettingIds, type GameManifest, type GameMusic } from '@freepotato/protocol';
import type { PlayablePack } from './packs.ts';

export const QUESTION_COUNTS = [5, 10, 15, 20] as const;

/** "1 вопрос", "3 вопроса", "24 вопроса", "11 вопросов". */
export function questionsText(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? 'вопрос'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'вопроса'
        : 'вопросов';
  return `${String(count)} ${word}`;
}

/** The manifest carries the current packs and music, so it is rebuilt on every heartbeat. */
export function buildManifest(
  packs: PlayablePack[],
  music: GameMusic = { lobby: [], game: [] },
): GameManifest {
  const firstPack = packs[0];
  return {
    id: 'quiz',
    title: 'Квиз',
    description: 'Вопросы с четырьмя вариантами ответа на время',
    minPlayers: 1,
    maxPlayers: 12,
    version: '0.5.0',
    music,
    settings: [
      ...(firstPack
        ? [
            {
              type: 'select' as const,
              id: QuizSettingIds.pack,
              label: 'Набор вопросов',
              options: packs.map((pack) => ({
                value: pack.slug,
                label: pack.title,
                ...(pack.description ? { description: pack.description } : {}),
                badge: questionsText(pack.questionCount),
              })),
              default: firstPack.slug,
              display: 'cards' as const,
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
