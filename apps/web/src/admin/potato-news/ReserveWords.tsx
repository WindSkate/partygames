import { useCallback, useEffect, useState } from 'react';
import { NEWS_LIMITS } from '@freepotato/protocol';
import { adminErrorMessage, newsAdmin } from '../api.ts';
import { card, field, primaryButton, secondaryButton } from '../ui.ts';
import { parseWords } from './parseWords.ts';

/** Reserve words of Potato News, edited as one text and saved whole. */
export function ReserveWords() {
  const [saved, setSaved] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(() => {
    newsAdmin('reserve.get', {})
      .then((result) => {
        setSaved(result.words);
        setText(result.words.join(' '));
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const { words, invalid } = parseWords(text);
  const changed = saved !== null && words.join(' ') !== saved.join(' ');
  const tooMany = words.length > NEWS_LIMITS.reserveWords;

  const save = async () => {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const result = await newsAdmin('reserve.save', { words });
      setSaved(result.words);
      setText(result.words.join(' '));
      setDone(true);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Запасные слова</h1>
        <p className="mt-1 max-w-2xl text-ink/70">
          Добирают руку до 12 слов, когда игроки ответили слишком коротко. Лучше всего работают
          смешные существительные и глаголы: «пельмень», «депутат», «улетел». По одному слову, через
          пробел, запятую или с новой строки; при сохранении слова переводятся в нижний регистр и
          сортируются.
        </p>
      </div>

      {saved === null && !error && <p className="text-ink/60">Загрузка…</p>}
      {saved !== null && (
        <section className={`${card} flex flex-col gap-3`}>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Слова</span>
            <textarea
              className={`${field} min-h-48`}
              value={text}
              rows={8}
              onChange={(event) => {
                setText(event.target.value);
                setDone(false);
              }}
              aria-invalid={invalid.length > 0 || tooMany}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={primaryButton}
              disabled={busy || !changed || invalid.length > 0 || tooMany}
              onClick={() => void save()}
            >
              Сохранить
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={busy || !changed}
              onClick={() => setText(saved.join(' '))}
            >
              Отменить
            </button>
            <span className="text-sm text-ink/60 tabular-nums">
              Слов: {words.length}/{NEWS_LIMITS.reserveWords}
            </span>
            {done && !changed && <span className="text-sm font-semibold">Сохранено</span>}
          </div>
          {invalid.length > 0 && (
            <p className="text-sm font-semibold text-radish">
              Не слово (только буквы, цифры и дефис внутри, до {NEWS_LIMITS.wordLength} символов):{' '}
              {invalid.map((entry) => `«${entry}»`).join(', ')}
            </p>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
    </div>
  );
}
