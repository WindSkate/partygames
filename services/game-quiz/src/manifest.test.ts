import { describe, expect, it } from 'vitest';
import { GameManifestSchema, QuizSettingIds } from '@freepotato/protocol';
import { buildManifest, questionsText } from './manifest.ts';

describe('questionsText', () => {
  it('picks the Russian plural form', () => {
    expect([1, 2, 5, 11, 12, 21, 24, 111, 122].map(questionsText)).toEqual([
      '1 вопрос',
      '2 вопроса',
      '5 вопросов',
      '11 вопросов',
      '12 вопросов',
      '21 вопрос',
      '24 вопроса',
      '111 вопросов',
      '122 вопроса',
    ]);
  });
});

describe('buildManifest', () => {
  it('offers packs as cards with a description and a question count', () => {
    const manifest = GameManifestSchema.parse(
      buildManifest([
        { slug: 'films', title: 'Кино', description: 'Фильмы 90-х', questionCount: 24 },
        { slug: 'misc', title: 'Разное', description: '', questionCount: 1 },
      ]),
    );
    const pack = manifest.settings.find((setting) => setting.id === QuizSettingIds.pack);
    expect(pack).toMatchObject({
      type: 'select',
      display: 'cards',
      default: 'films',
      options: [
        { value: 'films', label: 'Кино', description: 'Фильмы 90-х', badge: '24 вопроса' },
        { value: 'misc', label: 'Разное', badge: '1 вопрос' },
      ],
    });
  });

  it('passes the music on to the screen', () => {
    const track = { id: '1', title: 'Вальс', key: `uploads/${'c'.repeat(64)}.mp3`, bpm: 96 };
    const manifest = GameManifestSchema.parse(buildManifest([], { lobby: [track], game: [] }));
    expect(manifest.music).toEqual({ lobby: [track], game: [] });
  });

  it('has no pack setting without playable packs', () => {
    const manifest = buildManifest([]);
    expect(manifest.settings.map((setting) => setting.id)).not.toContain(QuizSettingIds.pack);
  });
});
